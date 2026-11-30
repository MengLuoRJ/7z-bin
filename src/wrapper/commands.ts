import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { PassThrough, type Readable } from "node:stream";
import {
  createSevenZipError,
  SevenZipError,
  SevenZipPathError,
  SevenZipTimeoutError,
} from "./errors";
import { assertPathExists, parseTechnicalList, SevenZipRunner } from "./runner";
import { reportSevenZipWarning } from "./warnings";
import type {
  SevenZipAddOptions,
  SevenZipCmdOptions,
  SevenZipCommonOptions,
  SevenZipCreateOptions,
  SevenZipCreateStreamOptions,
  SevenZipExtractOptions,
  SevenZipHashAlgorithm,
  SevenZipListOptions,
  SevenZipListResult,
  SevenZipReadFileOptions,
  SevenZipRenamePair,
  SevenZipResult,
  SevenZipStreamAddOptions,
  SevenZipTreeNode,
  SevenZipUpdateOptions,
} from "./types";

export function createCommands(runner: SevenZipRunner) {
  return {
    create: (archive: string, files: string | string[], options?: SevenZipCreateOptions) =>
      create(runner, archive, files, options),
    add: (archive: string, files: string | string[], options?: SevenZipAddOptions) =>
      add(runner, archive, files, options),
    update: (archive: string, files: string | string[], options?: SevenZipUpdateOptions) =>
      update(runner, archive, files, options),
    createFromStream: (
      archive: string,
      input: Readable | Buffer | string,
      options?: SevenZipCreateStreamOptions,
    ) => createFromStream(runner, archive, input, options),
    addFromStream: (
      archive: string,
      input: Readable | Buffer | string,
      options?: SevenZipStreamAddOptions,
    ) => addFromStream(runner, archive, input, options),
    move: (files: string | string[], archive: string, options?: SevenZipAddOptions) =>
      move(runner, files, archive, options),
    extract: (archive: string, options?: SevenZipExtractOptions) =>
      extract(runner, archive, options),
    extractExact: (
      archive: string,
      files: string[],
      outputDir: string,
      options?: SevenZipCommonOptions,
    ) => extractExact(runner, archive, files, outputDir, options),
    list: (archive: string, options?: SevenZipListOptions) => list(runner, archive, options),
    listTree: (archive: string, options?: SevenZipListOptions) =>
      listTree(runner, archive, options),
    test: (archive: string, options?: SevenZipCommonOptions) => test(runner, archive, options),
    remove: (archive: string, files: string | string[], options?: SevenZipCommonOptions) =>
      remove(runner, archive, files, options),
    rename: (
      archive: string,
      pairs: ReadonlyArray<SevenZipRenamePair>,
      options?: SevenZipCommonOptions,
    ) => rename(runner, archive, pairs, options),
    hash: (
      files: string | string[],
      algorithm?: SevenZipHashAlgorithm,
      options?: SevenZipCommonOptions,
    ) => hash(runner, files, algorithm, options),
    extractToStream: (archive: string, file: string, options?: SevenZipCommonOptions) =>
      extractToStream(runner, archive, file, options),
    extractToBuffer: (archive: string, file: string, options?: SevenZipCommonOptions) =>
      extractToBuffer(runner, archive, file, options),
    readFile: (archive: string, file: string, options?: SevenZipReadFileOptions) =>
      readFile(runner, archive, file, options),
    readTextFile: (
      archive: string,
      file: string,
      encoding?: BufferEncoding,
      options?: SevenZipReadFileOptions,
    ) => readTextFile(runner, archive, file, encoding, options),
    cmd: (args: string[], options?: SevenZipCmdOptions) => cmd(runner, args, options),
  };
}

/**
 * Adds or updates entries in `archive`. Existing entries with different names
 * are kept, so the result is the archive plus this call, never a rebuild; use
 * `create()` when the archive should only hold the given files.
 */
export async function add(
  runner: SevenZipRunner,
  archive: string,
  files: string | string[],
  options: SevenZipAddOptions = {},
): Promise<SevenZipResult> {
  return runner.run(archiveArgs("a", archive, toArray(files), options), options);
}

/**
 * Adds entries 7-Zip considers newer than the archived copy and leaves the
 * rest untouched (`u`). Only the modification time is compared, so a file with
 * changed content but an older timestamp is skipped; use `add()` to overwrite
 * unconditionally.
 */
export async function update(
  runner: SevenZipRunner,
  archive: string,
  files: string | string[],
  options: SevenZipUpdateOptions = {},
): Promise<SevenZipResult> {
  const args = archiveArgs("u", archive, toArray(files), options);
  if (options.deleteMissing) args.push("-uq0");
  return runner.run(args, options);
}

/** Builds `archive` from scratch so it only contains `files`. */
export async function create(
  runner: SevenZipRunner,
  archive: string,
  files: string | string[],
  options: SevenZipCreateOptions = {},
): Promise<SevenZipResult> {
  await prepareCreate(archive, options.ifExists);
  return runner.run(archiveArgs("a", archive, toArray(files), options), options);
}

/** Adds a single entry read from a stream or buffer (`-si`). */
export async function addFromStream(
  runner: SevenZipRunner,
  archive: string,
  input: Readable | Buffer | string,
  options: SevenZipStreamAddOptions = {},
): Promise<SevenZipResult> {
  return runner.run(archiveArgs("a", archive, [streamSelector(options)], options), options, input);
}

/** Like `create()`, but the content comes from a stream or buffer. */
export async function createFromStream(
  runner: SevenZipRunner,
  archive: string,
  input: Readable | Buffer | string,
  options: SevenZipCreateStreamOptions = {},
): Promise<SevenZipResult> {
  await prepareCreate(archive, options.ifExists);
  return runner.run(archiveArgs("a", archive, [streamSelector(options)], options), options, input);
}

/** Packs `files` and deletes them from disk afterwards (`-sdel`). */
export async function move(
  runner: SevenZipRunner,
  files: string | string[],
  archive: string,
  options: SevenZipAddOptions = {},
): Promise<SevenZipResult> {
  return runner.run([...archiveArgs("a", archive, toArray(files), options), "-sdel"], options);
}

export async function extract(
  runner: SevenZipRunner,
  archive: string,
  options: SevenZipExtractOptions = {},
): Promise<SevenZipResult> {
  await assertPathExists(archive);
  const args = [
    options.preservePaths === false ? "e" : "x",
    archive,
    ...commonSwitches(options),
    "-y",
  ];
  if (options.outputDir) args.push(`-o${options.outputDir}`);
  args.push(overwriteSwitch(options.overwrite));
  appendPatterns(args, "-i!", options.files);
  appendPatterns(args, "-x!", options.exclude);
  return runner.run(args, options);
}

/**
 * Extracts exactly the listed entries and nothing else: the names go through a
 * UTF-8 selection list with wildcard matching and recursion disabled.
 */
export async function extractExact(
  runner: SevenZipRunner,
  archive: string,
  files: string[],
  outputDir: string,
  options: SevenZipCommonOptions = {},
): Promise<SevenZipResult> {
  if (!files.length || files.some((name) => !isSafeEntryName(name))) {
    throw new SevenZipError("Invalid exact extraction paths");
  }
  await assertPathExists(archive);

  const workDir = await mkdtemp(join(tmpdir(), "7z-bin-"));
  const listPath = join(workDir, "files.txt");
  try {
    await writeFile(listPath, files.join("\n"), { encoding: "utf8", flag: "wx" });
    return await runner.run(
      [
        "x",
        ...commonSwitches(options),
        "-y",
        "-aoa",
        "-spd",
        "-r-",
        "-scsUTF-8",
        `-o${resolve(outputDir)}`,
        `-i@${listPath}`,
        "--",
        resolve(archive),
      ],
      options,
    );
  } finally {
    // Best effort: the scratch directory lives in the OS temp dir, so a failed
    // cleanup must not mask the extraction result.
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function list(
  runner: SevenZipRunner,
  archive: string,
  options: SevenZipListOptions = {},
): Promise<SevenZipListResult> {
  await assertPathExists(archive);
  const args = ["l", "-slt", ...commonSwitches(options)];
  appendPatterns(args, "-i!", options.files);
  args.push("--", resolve(archive));
  const result = await runner.run(args, options);
  return { ...result, entries: parseTechnicalList(result.stdout) };
}

export async function listTree(
  runner: SevenZipRunner,
  archive: string,
  options: SevenZipListOptions = {},
): Promise<SevenZipTreeNode> {
  const { entries } = await list(runner, archive, options);
  return buildTree(archive, entries);
}

export async function test(
  runner: SevenZipRunner,
  archive: string,
  options: SevenZipCommonOptions = {},
): Promise<SevenZipResult> {
  await assertPathExists(archive);
  return runner.run(["t", archive, ...commonSwitches(options)], options);
}

export async function remove(
  runner: SevenZipRunner,
  archive: string,
  files: string | string[],
  options: SevenZipCommonOptions = {},
): Promise<SevenZipResult> {
  await assertPathExists(archive);
  return runner.run(["d", archive, ...toArray(files), ...commonSwitches(options)], options);
}

export async function rename(
  runner: SevenZipRunner,
  archive: string,
  pairs: ReadonlyArray<SevenZipRenamePair>,
  options: SevenZipCommonOptions = {},
): Promise<SevenZipResult> {
  await assertPathExists(archive);
  if (!pairs.length) throw new SevenZipError("At least one rename pair is required");
  const names = pairs.flatMap(([source, destination]) => [source, destination]);
  return runner.run(["rn", archive, ...names, ...commonSwitches(options)], options);
}

export function hash(
  runner: SevenZipRunner,
  files: string | string[],
  algorithm: SevenZipHashAlgorithm = "SHA256",
  options: SevenZipCommonOptions = {},
): Promise<SevenZipResult> {
  return runner.run(
    ["h", ...toArray(files), `-scrc${algorithm}`, ...commonSwitches(options)],
    options,
  );
}

/**
 * Pipes the extracted entry to a readable stream. The archive and the entry
 * name are validated up front, so path problems throw synchronously.
 */
export function extractToStream(
  runner: SevenZipRunner,
  archive: string,
  file: string,
  options: SevenZipCommonOptions = {},
): Readable {
  const archivePath = resolve(archive);
  if (!existsSync(archivePath)) throw new SevenZipPathError(archive);

  const args = [
    "x",
    `-i!${file}`,
    "-so",
    "-spd",
    "-r-",
    "-sccUTF-8",
    "-bso2",
    "-bsp2",
    "-bse2",
    ...(options.password ? [`-p${options.password}`] : []),
    "--",
    archivePath,
  ];
  const child = runner.spawn(args, options);
  const output = new PassThrough();
  const stderr: Buffer[] = [];
  let timedOut = false;
  let settled = false;
  let abortError: Error | undefined;
  let processError: Error | undefined;

  const stop = () => {
    try {
      child.kill();
    } catch (error) {
      processError ??= error as Error;
    }
  };
  const timeout = options.timeout
    ? setTimeout(() => {
        timedOut = true;
        stop();
      }, options.timeout)
    : undefined;

  const result = (exitCode: number): SevenZipResult => ({
    command: "x",
    args: [...args],
    exitCode,
    stdout: "",
    stderr: Buffer.concat(stderr).toString("utf8"),
  });

  child.stdout.pipe(output, { end: false });
  child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
  const recordError = (error: Error) => {
    if (error.name === "AbortError") abortError ??= error;
    else processError ??= error;
    stop();
  };
  child.stdout.on("error", recordError);
  child.stderr.on("error", recordError);
  child.on("error", (error) => {
    if (error.name === "AbortError") abortError ??= error;
    else processError ??= error;
  });
  child.on("close", (exitCode) => {
    if (settled) return;
    settled = true;
    if (timeout) clearTimeout(timeout);

    if (timedOut) {
      output.destroy(new SevenZipTimeoutError(options.timeout ?? 0, result(exitCode ?? -1)));
    } else if (abortError) {
      output.destroy(abortError);
    } else if (processError) {
      output.destroy(
        new SevenZipError(`7-Zip process failed: ${processError.message}`, result(exitCode ?? -1)),
      );
    } else if (exitCode === 0 || exitCode === 1) {
      const finished = result(exitCode);
      if (exitCode === 1) reportSevenZipWarning(finished, options);
      output.end();
    } else {
      output.destroy(createSevenZipError(result(exitCode ?? -1)));
    }
  });
  // A consumer that stops reading early must not leave 7-Zip running.
  output.on("close", () => {
    if (child.exitCode === null && !child.killed) stop();
  });

  return output;
}

export async function extractToBuffer(
  runner: SevenZipRunner,
  archive: string,
  file: string,
  options: SevenZipCommonOptions = {},
): Promise<Buffer> {
  return readFile(runner, archive, file, options);
}

export async function readFile(
  runner: SevenZipRunner,
  archive: string,
  file: string,
  options: SevenZipReadFileOptions = {},
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  // `extractToStream` validates both paths before spawning, and breaking out of
  // the loop destroys the stream, which kills the child process.
  for await (const chunk of extractToStream(runner, archive, file, options)) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (options.maxBytes !== undefined && size > options.maxBytes) {
      throw new SevenZipError(
        `Archive file exceeds the ${options.maxBytes} byte read limit: ${file}`,
      );
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

export async function readTextFile(
  runner: SevenZipRunner,
  archive: string,
  file: string,
  encoding: BufferEncoding = "utf8",
  options: SevenZipReadFileOptions = {},
): Promise<string> {
  return (await readFile(runner, archive, file, options)).toString(encoding);
}

/**
 * Escape hatch: hands `args` to the binary verbatim, so anything the typed
 * methods do not cover (`i`, `b`, `-v`, `-sfx`, `-u` rules, …) is reachable.
 * Nothing is parsed, validated or escaped — the caller owns the argv.
 *
 * Two switches are added when the caller has not chosen them already:
 * `-sccUTF-8`, so `stdout`/`stderr` stay decodable as UTF-8, and `-bsp1` when
 * `onProgress` is set. `options.password` becomes `-p` unless a password switch
 * is already present. Injected switches go right behind the verb, never after
 * `--`, where 7-Zip would read them as file names.
 */
export async function cmd(
  runner: SevenZipRunner,
  args: string[],
  options: SevenZipCmdOptions = {},
): Promise<SevenZipResult> {
  if (!args.length || args.some((arg) => typeof arg !== "string")) {
    throw new SevenZipError("cmd() needs at least one string argument, e.g. cmd([\"l\", archive])");
  }
  const argv = [...args];
  // Only the part before `--` holds switches; anything after it is a file name,
  // so an injected switch must sit right behind the verb.
  const stop = argv.indexOf("--");
  const switches = stop === -1 ? argv : argv.slice(0, stop);
  const injected: string[] = [];
  if (!switches.some((arg) => arg.startsWith("-scc"))) injected.push("-sccUTF-8");
  if (options.onProgress && !switches.some((arg) => arg.startsWith("-bsp"))) {
    injected.push("-bsp1");
  }
  if (options.password && !switches.some((arg) => arg.startsWith("-p"))) {
    injected.push(`-p${options.password}`);
  }
  argv.splice(1, 0, ...injected);
  return runner.run(argv, options, options.input);
}

/**
 * Switches shared by every command. `-sccUTF-8` keeps the console messages
 * UTF-8 so `stdout` can be decoded as UTF-8 on Windows; `-bsp1` is only added
 * when the caller actually wants progress, because it mixes progress ticks
 * into `stdout`.
 */
function commonSwitches(options: SevenZipCommonOptions): string[] {
  const switches = ["-sccUTF-8"];
  if (options.onProgress) switches.push("-bsp1");
  if (options.password) switches.push(`-p${options.password}`);
  return switches;
}

/**
 * Argument vector shared by every archiving command (`a`, `u`). `inputs` holds
 * file paths, or the `-si` selector for streamed input.
 */
function archiveArgs(
  verb: "a" | "u",
  archive: string,
  inputs: string[],
  options: SevenZipAddOptions,
): string[] {
  const args = [verb, archive, ...inputs, ...commonSwitches(options)];
  if (options.archiveType) args.push(`-t${options.archiveType}`);
  if (options.compressionLevel !== undefined) args.push(`-mx=${options.compressionLevel}`);
  if (options.compressionMethod) args.push(`-m0=${options.compressionMethod}`);
  if (options.encryptFileNames) args.push("-mhe=on");
  // Opt-in only: the bare 7-Zip command line does not recurse into
  // subdirectories for wildcard inputs, and neither do we.
  if (options.recursive === true) args.push("-r");
  if (options.solid !== undefined) args.push(`-ms=${options.solid ? "on" : "off"}`);
  if (options.threads !== undefined) args.push(`-mmt=${options.threads}`);
  if (options.volumeSize !== undefined) args.push(`-v${formatVolumeSize(options.volumeSize)}`);
  appendPatterns(args, "-x!", options.exclude);
  return args;
}

function streamSelector(options: SevenZipStreamAddOptions): string {
  return `-si${options.entryName ?? ""}`;
}

function formatVolumeSize(size: number | string): string {
  if (typeof size === "number") {
    if (!Number.isFinite(size) || size <= 0) {
      throw new SevenZipError(`Invalid volume size: ${size}`);
    }
    return String(Math.trunc(size));
  }
  if (!/^\d+[bkmg]?$/i.test(size)) throw new SevenZipError(`Invalid volume size: ${size}`);
  return size;
}

/**
 * `create()` must not silently merge into an existing archive, so the file is
 * either rejected or removed before 7-Zip runs.
 */
async function prepareCreate(
  archive: string,
  ifExists: SevenZipCreateOptions["ifExists"] = "fail",
): Promise<void> {
  if (!existsSync(archive)) return;
  if (ifExists === "replace") {
    await rm(archive, { force: true });
    return;
  }
  throw new SevenZipError(`Archive already exists: ${archive}`);
}

function appendPatterns(args: string[], prefix: "-i!" | "-x!", patterns?: string[]) {
  for (const pattern of patterns ?? []) args.push(`${prefix}${pattern}`);
}

function overwriteSwitch(mode: SevenZipExtractOptions["overwrite"]): string {
  switch (mode) {
    case "skip":
      return "-aos";
    case "rename":
      return "-aou";
    case "rename-existing":
      return "-aot";
    default:
      return "-aoa";
  }
}

function toArray(value: string | string[]): string[] {
  return Array.isArray(value) ? value : [value];
}

/**
 * Rejects names that could escape the output directory or address an
 * alternate data stream when handed to 7-Zip as an exact selection.
 */
function isSafeEntryName(name: string): boolean {
  if (!name) return false;
  if ([...name].some((character) => character.charCodeAt(0) < 32)) return false;
  if (name.includes(":")) return false;
  if (/^[\\/]/.test(name)) return false;
  return name
    .replaceAll("\\", "/")
    .split("/")
    .every((part) => part !== "" && part !== "." && part !== "..");
}

function buildTree(archive: string, entries: SevenZipListResult["entries"]): SevenZipTreeNode {
  const root: SevenZipTreeNode = {
    name: basename(archive),
    path: "",
    type: "directory",
    children: [],
  };
  const directories = new Map<string, SevenZipTreeNode>([["", root]]);

  for (const entry of entries) {
    const path = entry.path.replaceAll("\\", "/").replace(/^\.\//, "");
    const parts = path.split("/").filter(Boolean);
    if (!parts.length) continue;
    let parent = root;
    let parentPath = "";

    for (let index = 0; index < parts.length - 1; index += 1) {
      parentPath = parentPath ? `${parentPath}/${parts[index]}` : parts[index];
      let directory = directories.get(parentPath);
      if (!directory) {
        directory = {
          name: parts[index],
          path: parentPath,
          type: "directory",
          children: [],
        };
        parent.children?.push(directory);
        directories.set(parentPath, directory);
      }
      parent = directory;
    }

    if (entry.isDirectory) {
      const existingDirectory = directories.get(path);
      if (existingDirectory) {
        existingDirectory.size = entry.size;
        existingDirectory.packedSize = entry.packedSize;
        existingDirectory.modified = entry.modified;
        continue;
      }
    }

    const node: SevenZipTreeNode = {
      name: parts.at(-1)!,
      path,
      type: entry.isDirectory ? "directory" : "file",
      size: entry.size,
      packedSize: entry.packedSize,
      modified: entry.modified,
      children: entry.isDirectory ? [] : undefined,
    };
    parent.children?.push(node);
    if (entry.isDirectory) directories.set(path, node);
  }

  sortTree(root);
  return root;
}

function sortTree(node: SevenZipTreeNode) {
  node.children?.sort(
    (left, right) =>
      Number(right.type === "directory") - Number(left.type === "directory") ||
      left.name.localeCompare(right.name),
  );
  node.children?.forEach(sortTree);
}
