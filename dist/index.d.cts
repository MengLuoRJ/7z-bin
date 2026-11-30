import { Readable } from "node:stream";
/**
 * Directory holding the bundled binaries.
 *
 * It is resolved from the built entry point (`dist/index.mjs` → `../bin`), so
 * this module must stay bundled into a file that lives directly in `dist`;
 * `tsdown` rewrites `import.meta.dirname` to `__dirname` for the CJS build.
 */
export declare function getBinDir(): string;
export declare function getPath(): string;
export declare const path7z: string;
export declare const path7x: string;
/** Compression level accepted by the `-mx` switch. */
type SevenZipCompressionLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
/** Hash algorithms accepted by the `-scrc` switch. */
type SevenZipHashAlgorithm = "CRC32" | "CRC64" | "SHA1" | "SHA256";
/** Progress tick parsed from the `-bsp1` progress stream. */
type SevenZipProgress = {
  percent: number;
  file?: string;
};
type SevenZipResult = {
  /** The 7-Zip command verb, e.g. `"a"`, `"x"` or `"l"`. */
  command: string;
  /** Full argument vector passed to the binary, verb included. */
  args: string[];
  exitCode: number;
  stdout: string;
  stderr: string;
};
type SevenZipEntry = {
  /**
   * Path inside the archive, always `/` separated so a listing is identical on
   * every platform. The raw string 7-Zip printed (native separator) is kept in
   * `properties.Path` when you need it.
   */
  path: string;
  size?: number;
  packedSize?: number;
  modified?: Date;
  attributes?: string;
  crc?: string;
  method?: string;
  isDirectory: boolean;
  properties: Record<string, string>;
};
type SevenZipListResult = SevenZipResult & {
  entries: SevenZipEntry[];
};
type SevenZipTreeNode = {
  name: string;
  /** Path relative to the archive root, always `/` separated. */
  path: string;
  type: "file" | "directory";
  size?: number;
  packedSize?: number;
  modified?: Date;
  children?: SevenZipTreeNode[];
};
type SevenZipCommonOptions = {
  password?: string;
  /** Milliseconds before the child process is killed and the call rejects. */
  timeout?: number;
  cwd?: string;
  onProgress?: (progress: SevenZipProgress) => void;
  /** Called when 7-Zip exits with code 1 (non-fatal warnings). */
  onWarning?: (result: SevenZipResult) => void;
  signal?: AbortSignal;
};
type SevenZipAddOptions = SevenZipCommonOptions & {
  archiveType?: string;
  compressionLevel?: SevenZipCompressionLevel;
  compressionMethod?: string;
  encryptFileNames?: boolean;
  /** Passes `-r`. Defaults to `false`, matching the 7-Zip command line. */
  recursive?: boolean;
  solid?: boolean;
  threads?: number;
  exclude?: string[];
  /**
   * Passes `-v`, e.g. `"100m"` or a byte count. The output is then
   * `archive.001`, `archive.002`, … instead of `archive`.
   */
  volumeSize?: number | string;
};
type SevenZipCreateOptions = SevenZipAddOptions & {
  /**
   * What to do when the archive already exists. `"fail"` (default) refuses to
   * touch it, `"replace"` deletes it first so the result only holds the files
   * of this call.
   */
  ifExists?: "fail" | "replace";
};
type SevenZipStreamAddOptions = SevenZipAddOptions & {
  /**
   * Entry name passed through `-si<name>`. 7-Zip falls back to the archive
   * base name when omitted, which is rarely what you want.
   */
  entryName?: string;
};
type SevenZipCreateStreamOptions = SevenZipStreamAddOptions & {
  ifExists?: "fail" | "replace";
};
type SevenZipUpdateOptions = SevenZipAddOptions & {
  /**
   * Passes `-uq0`, which drops entries that no longer exist on disk. Only the
   * names covered by the input patterns are considered: archive entries outside
   * the selection are left alone, because 7-Zip reports them as state `p`
   * ("in archive, not matched") rather than state `q` ("in archive, missing on
   * disk").
   */
  deleteMissing?: boolean;
};
type SevenZipExtractOptions = SevenZipCommonOptions & {
  outputDir?: string;
  files?: string[];
  exclude?: string[];
  /** Maps to `-ao`. Defaults to `"overwrite"` (`-aoa`). */
  overwrite?: "overwrite" | "skip" | "rename" | "rename-existing";
  /** Pass `false` to extract with `e` instead of `x`. */
  preservePaths?: boolean;
};
type SevenZipListOptions = SevenZipCommonOptions & {
  files?: string[];
};
type SevenZipReadFileOptions = SevenZipCommonOptions & {
  maxBytes?: number;
};
type SevenZipCmdOptions = SevenZipCommonOptions & {
  /** Written to the child process stdin, which is what `-si` consumes. */
  input?: Readable | Buffer | string;
};
type SevenZipWrapperOptions = {
  binaryPath?: string;
};
type SevenZipRenamePair = readonly [source: string, destination: string];
type SevenZipCommandApi = {
  create(archive: string, files: string | string[], options?: SevenZipCreateOptions): Promise<SevenZipResult>;
  add(archive: string, files: string | string[], options?: SevenZipAddOptions): Promise<SevenZipResult>;
  update(archive: string, files: string | string[], options?: SevenZipUpdateOptions): Promise<SevenZipResult>;
  createFromStream(archive: string, input: Readable | Buffer | string, options?: SevenZipCreateStreamOptions): Promise<SevenZipResult>;
  addFromStream(archive: string, input: Readable | Buffer | string, options?: SevenZipStreamAddOptions): Promise<SevenZipResult>;
  move(files: string | string[], archive: string, options?: SevenZipAddOptions): Promise<SevenZipResult>;
  extract(archive: string, options?: SevenZipExtractOptions): Promise<SevenZipResult>;
  extractExact(archive: string, files: string[], outputDir: string, options?: SevenZipCommonOptions): Promise<SevenZipResult>;
  list(archive: string, options?: SevenZipListOptions): Promise<SevenZipListResult>;
  listTree(archive: string, options?: SevenZipListOptions): Promise<SevenZipTreeNode>;
  test(archive: string, options?: SevenZipCommonOptions): Promise<SevenZipResult>;
  remove(archive: string, files: string | string[], options?: SevenZipCommonOptions): Promise<SevenZipResult>;
  rename(archive: string, pairs: ReadonlyArray<SevenZipRenamePair>, options?: SevenZipCommonOptions): Promise<SevenZipResult>;
  hash(files: string | string[], algorithm?: SevenZipHashAlgorithm, options?: SevenZipCommonOptions): Promise<SevenZipResult>;
  extractToStream(archive: string, file: string, options?: SevenZipCommonOptions): Readable;
  extractToBuffer(archive: string, file: string, options?: SevenZipCommonOptions): Promise<Buffer>;
  readFile(archive: string, file: string, options?: SevenZipReadFileOptions): Promise<Buffer>;
  readTextFile(archive: string, file: string, encoding?: BufferEncoding, options?: SevenZipReadFileOptions): Promise<string>;
  /**
   * Escape hatch for anything the typed methods do not cover: `args` is handed
   * to the binary as is. No path is validated, no pattern is escaped and no
   * output is parsed, so the caller owns the argument vector.
   */
  cmd(args: string[], options?: SevenZipCmdOptions): Promise<SevenZipResult>;
};
/** Any non-zero, non-warning exit code. */
export declare class SevenZipError extends Error {
  readonly result?: SevenZipResult;
  constructor(message: string, result?: SevenZipResult);
}
export declare class SevenZipTimeoutError extends SevenZipError {
  readonly timeout: number;
  constructor(timeout: number, result?: SevenZipResult);
}
export declare class SevenZipPathError extends SevenZipError {
  readonly path: string;
  constructor(path: string);
}
export declare function createSevenZipError(result: SevenZipResult): SevenZipError;
/**
 * Promise based facade over the bundled 7-Zip binary.
 *
 * The default exports below (`sevenZip`, `quick`) share one instance bound to
 * `path7z`; create your own when you need another binary or another env.
 */
export declare class SevenZipWrapper implements SevenZipCommandApi {
  readonly binaryPath: string;
  private readonly commands;
  constructor(options?: SevenZipWrapperOptions);
  create(archive: string, files: string | string[], options?: SevenZipCreateOptions): Promise<SevenZipResult>;
  add(archive: string, files: string | string[], options?: SevenZipAddOptions): Promise<SevenZipResult>;
  update(archive: string, files: string | string[], options?: SevenZipUpdateOptions): Promise<SevenZipResult>;
  createFromStream(archive: string, input: Readable | Buffer | string, options?: SevenZipCreateStreamOptions): Promise<SevenZipResult>;
  addFromStream(archive: string, input: Readable | Buffer | string, options?: SevenZipStreamAddOptions): Promise<SevenZipResult>;
  move(files: string | string[], archive: string, options?: SevenZipAddOptions): Promise<SevenZipResult>;
  extract(archive: string, options?: SevenZipExtractOptions): Promise<SevenZipResult>;
  extractExact(archive: string, files: string[], outputDir: string, options?: SevenZipCommonOptions): Promise<SevenZipResult>;
  list(archive: string, options?: SevenZipListOptions): Promise<SevenZipListResult>;
  listTree(archive: string, options?: SevenZipListOptions): Promise<SevenZipTreeNode>;
  test(archive: string, options?: SevenZipCommonOptions): Promise<SevenZipResult>;
  remove(archive: string, files: string | string[], options?: SevenZipCommonOptions): Promise<SevenZipResult>;
  rename(archive: string, pairs: ReadonlyArray<SevenZipRenamePair>, options?: SevenZipCommonOptions): Promise<SevenZipResult>;
  hash(files: string | string[], algorithm?: SevenZipHashAlgorithm, options?: SevenZipCommonOptions): Promise<SevenZipResult>;
  extractToStream(archive: string, file: string, options?: SevenZipCommonOptions): Readable;
  extractToBuffer(archive: string, file: string, options?: SevenZipCommonOptions): Promise<Buffer<ArrayBufferLike>>;
  readFile(archive: string, file: string, options?: SevenZipReadFileOptions): Promise<Buffer>;
  readTextFile(archive: string, file: string, encoding?: BufferEncoding, options?: SevenZipReadFileOptions): Promise<string>;
  cmd(args: string[], options?: SevenZipCmdOptions): Promise<SevenZipResult>;
}
export declare function createSevenZip(options?: SevenZipWrapperOptions): SevenZipWrapper;
export declare const sevenZip: SevenZipWrapper;
/**
 * One liners for the common cases, on top of the shared `sevenZip` instance.
 * `zip` / `sevenz` rebuild the target archive instead of merging into it.
 */
export declare const quick: {
  zip: (files: string | string[], output: string) => Promise<SevenZipResult>;
  sevenz: (files: string | string[], output: string) => Promise<SevenZipResult>;
  extract: (archive: string, outputDir?: string) => Promise<SevenZipResult>;
  list: (archive: string) => Promise<SevenZipListResult>;
  test: (archive: string) => Promise<SevenZipResult>;
};
export type { SevenZipAddOptions, SevenZipCmdOptions, SevenZipCommandApi, SevenZipCommonOptions, SevenZipCompressionLevel, SevenZipCreateOptions, SevenZipCreateStreamOptions, SevenZipEntry, SevenZipExtractOptions, SevenZipHashAlgorithm, SevenZipListOptions, SevenZipListResult, SevenZipProgress, SevenZipReadFileOptions, SevenZipRenamePair, SevenZipResult, SevenZipStreamAddOptions, SevenZipTreeNode, SevenZipUpdateOptions, SevenZipWrapperOptions };