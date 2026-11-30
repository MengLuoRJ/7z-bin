import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { access } from "node:fs/promises";
import { StringDecoder } from "node:string_decoder";
import type { Readable } from "node:stream";
import { path7z } from "../paths";
import {
  createSevenZipError,
  SevenZipError,
  SevenZipPathError,
  SevenZipTimeoutError,
} from "./errors";
import { invokeSafely, reportSevenZipWarning } from "./warnings";
import type { SevenZipCommonOptions, SevenZipEntry, SevenZipResult } from "./types";

/**
 * Absolute path of the bundled 7-Zip binary, or `"7z"` when `USE_SYSTEM_7Z`
 * is `"true"`. Resolved once at module load, like `path7z`.
 */
export function resolveBinaryPath(): string {
  return path7z;
}

export class SevenZipRunner {
  readonly binaryPath: string;

  constructor(binaryPath = resolveBinaryPath()) {
    this.binaryPath = binaryPath;
  }

  spawn(args: string[], options: SevenZipCommonOptions = {}): ChildProcessWithoutNullStreams {
    return spawn(this.binaryPath, args, {
      cwd: options.cwd,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
      signal: options.signal,
    });
  }

  run(
    args: string[],
    options: SevenZipCommonOptions = {},
    input?: Readable | Buffer | string,
  ): Promise<SevenZipResult> {
    return new Promise((resolve, reject) => {
      if (options.signal?.aborted) {
        reject(abortReason(options));
        return;
      }

      // A synchronous spawn failure (invalid cwd, bad binary path) rejects the
      // promise through the executor, so no local try/catch is needed here.
      const child = this.spawn(args, options);
      const stdout: Buffer[] = [];
      const stderr: Buffer[] = [];
      const progress = progressReader(options.onProgress);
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

      child.stdout.on("data", (chunk: Buffer) => {
        stdout.push(chunk);
        progress.write(chunk);
      });
      child.stderr.on("data", (chunk: Buffer) => {
        stderr.push(chunk);
      });
      const recordError = (error: Error) => {
        if (error.name === "AbortError") abortError ??= error;
        else processError ??= error;
        stop();
      };
      child.stdout.on("error", recordError);
      child.stderr.on("error", recordError);
      // A broken pipe means 7-Zip stopped reading; anything else is a real
      // write failure and must fail the call instead of silently truncating
      // the streamed payload.
      child.stdin.on("error", (error: NodeJS.ErrnoException) => {
        if (error.code === "EPIPE") return;
        recordError(error);
      });
      feedStdin(child, input, recordError);
      child.on("error", (error) => {
        if (error.name === "AbortError") abortError ??= error;
        else processError ??= error;
      });
      child.on("close", (exitCode) => {
        if (settled) return;
        settled = true;
        if (timeout) clearTimeout(timeout);
        progress.end();
        if (isReadable(input) && !input.destroyed) input.destroy();

        const result: SevenZipResult = {
          command: args[0] ?? "",
          args: [...args],
          exitCode: exitCode ?? -1,
          stdout: Buffer.concat(stdout).toString("utf8"),
          stderr: Buffer.concat(stderr).toString("utf8"),
        };

        if (timedOut) {
          reject(new SevenZipTimeoutError(options.timeout ?? 0, result));
        } else if (abortError) {
          reject(abortError);
        } else if (processError) {
          reject(new SevenZipError(`7-Zip process failed: ${processError.message}`, result));
        } else if (result.exitCode === 0 || result.exitCode === 1) {
          if (result.exitCode === 1) reportSevenZipWarning(result, options);
          resolve(result);
        } else {
          reject(createSevenZipError(result));
        }
      });
    });
  }
}

export async function assertPathExists(path: string): Promise<void> {
  try {
    await access(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new SevenZipPathError(path);
    throw error;
  }
}

export function parseTechnicalList(output: string): SevenZipEntry[] {
  const entries: SevenZipEntry[] = [];
  for (const block of output.split(/\r?\n\r?\n/)) {
    const properties = Object.fromEntries(
      block
        .split(/\r?\n/)
        .map((line) => line.match(/^([^=]+?) = (.*)$/))
        .filter((match): match is RegExpMatchArray => match !== null)
        .map((match) => [match[1].trim(), match[2]]),
    );
    const path = properties.Path;
    // The archive header block carries `Type`; every real entry has a path.
    if (!path || properties.Type) continue;
    entries.push({
      // Normalized to `/` so the same archive reports the same paths on every
      // platform; the raw string stays available in `properties.Path`.
      path: path.replaceAll("\\", "/"),
      size: parseOptionalNumber(properties.Size),
      packedSize: parseOptionalNumber(properties["Packed Size"]),
      modified: parseOptionalDate(properties.Modified),
      attributes: properties.Attributes,
      crc: properties.CRC,
      method: properties.Method,
      isDirectory: properties.Folder === "+" || properties.Attributes?.startsWith("D") === true,
      properties,
    });
  }
  return entries;
}

function abortReason(options: SevenZipCommonOptions): Error {
  const reason = options.signal?.reason as unknown;
  if (reason instanceof Error) return reason;
  return new SevenZipError("7-Zip run aborted");
}

/**
 * Sends `input` to the child stdin. Without input stdin is still closed, so a
 * `-si` read or an interactive password prompt fails fast instead of hanging.
 */
function feedStdin(
  child: ChildProcessWithoutNullStreams,
  input: Readable | Buffer | string | undefined,
  recordError: (error: Error) => void,
): void {
  if (input === undefined) {
    child.stdin.end();
    return;
  }
  if (typeof input === "string" || Buffer.isBuffer(input)) {
    child.stdin.end(input);
    return;
  }
  input.on("error", recordError);
  input.pipe(child.stdin);
}

function isReadable(value: unknown): value is Readable {
  return typeof (value as Readable | undefined)?.pipe === "function";
}

/**
 * Parses the `-bsp1` progress stream. 7-Zip separates ticks with `\r`, `\n` or
 * `\b`, so a chunk may end in the middle of a line; the tail is buffered until
 * the next chunk or `end()`.
 */
function progressReader(callback: SevenZipCommonOptions["onProgress"]) {
  const decoder = new StringDecoder("utf8");
  let pending = "";

  return {
    write(chunk: Buffer) {
      if (!callback) return;
      const lines = (pending + decoder.write(chunk)).split(/[\r\n\b]+/);
      pending = lines.pop() ?? "";
      for (const line of lines) parseProgress(line, callback);
    },
    end() {
      if (callback) parseProgress(pending + decoder.end(), callback);
    },
  };
}

function parseProgress(
  output: string,
  callback: NonNullable<SevenZipCommonOptions["onProgress"]>,
) {
  const match = output.match(/^\s*(\d{1,3})%(?:\s+(.*))?$/);
  if (!match || Number(match[1]) > 100) return;
  const progress = { percent: Number(match[1]), file: match[2]?.trim() };
  invokeSafely(() => callback(progress));
}

function parseOptionalNumber(value?: string): number | undefined {
  if (value === undefined || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseOptionalDate(value?: string): Date | undefined {
  if (!value) return undefined;
  const parsed = new Date(value.replace(" ", "T"));
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}
