import type { Readable } from "node:stream";

/** Compression level accepted by the `-mx` switch. */
export type SevenZipCompressionLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

/** Hash algorithms accepted by the `-scrc` switch. */
export type SevenZipHashAlgorithm = "CRC32" | "CRC64" | "SHA1" | "SHA256";

/** Progress tick parsed from the `-bsp1` progress stream. */
export type SevenZipProgress = {
  percent: number;
  file?: string;
};

export type SevenZipResult = {
  /** The 7-Zip command verb, e.g. `"a"`, `"x"` or `"l"`. */
  command: string;
  /** Full argument vector passed to the binary, verb included. */
  args: string[];
  exitCode: number;
  stdout: string;
  stderr: string;
};

export type SevenZipEntry = {
  /**
   * Path as reported by 7-Zip, using the platform separator (`\` on Windows).
   * Use `listTree()` when you want normalized `/` separated paths instead.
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

export type SevenZipListResult = SevenZipResult & {
  entries: SevenZipEntry[];
};

export type SevenZipTreeNode = {
  name: string;
  /** Path relative to the archive root, always `/` separated. */
  path: string;
  type: "file" | "directory";
  size?: number;
  packedSize?: number;
  modified?: Date;
  children?: SevenZipTreeNode[];
};

export type SevenZipCommonOptions = {
  password?: string;
  /** Milliseconds before the child process is killed and the call rejects. */
  timeout?: number;
  cwd?: string;
  onProgress?: (progress: SevenZipProgress) => void;
  /** Called when 7-Zip exits with code 1 (non-fatal warnings). */
  onWarning?: (result: SevenZipResult) => void;
  signal?: AbortSignal;
};

export type SevenZipAddOptions = SevenZipCommonOptions & {
  archiveType?: string;
  compressionLevel?: SevenZipCompressionLevel;
  compressionMethod?: string;
  encryptFileNames?: boolean;
  /** Passes `-r`. Defaults to `false`, matching the 7-Zip command line. */
  recursive?: boolean;
  solid?: boolean;
  threads?: number;
  exclude?: string[];
};

export type SevenZipExtractOptions = SevenZipCommonOptions & {
  outputDir?: string;
  files?: string[];
  exclude?: string[];
  /** Maps to `-ao`. Defaults to `"overwrite"` (`-aoa`). */
  overwrite?: "overwrite" | "skip" | "rename" | "rename-existing";
  /** Pass `false` to extract with `e` instead of `x`. */
  preservePaths?: boolean;
};

export type SevenZipListOptions = SevenZipCommonOptions & {
  files?: string[];
};

export type SevenZipReadFileOptions = SevenZipCommonOptions & {
  maxBytes?: number;
};

export type SevenZipWrapperOptions = {
  binaryPath?: string;
};

export type SevenZipRenamePair = readonly [source: string, destination: string];

export type SevenZipCommandApi = {
  add(
    archive: string,
    files: string | string[],
    options?: SevenZipAddOptions,
  ): Promise<SevenZipResult>;
  extract(archive: string, options?: SevenZipExtractOptions): Promise<SevenZipResult>;
  extractExact(
    archive: string,
    files: string[],
    outputDir: string,
    options?: SevenZipCommonOptions,
  ): Promise<SevenZipResult>;
  list(archive: string, options?: SevenZipListOptions): Promise<SevenZipListResult>;
  listTree(archive: string, options?: SevenZipListOptions): Promise<SevenZipTreeNode>;
  test(archive: string, options?: SevenZipCommonOptions): Promise<SevenZipResult>;
  delete(
    archive: string,
    files: string | string[],
    options?: SevenZipCommonOptions,
  ): Promise<SevenZipResult>;
  rename(
    archive: string,
    pairs: ReadonlyArray<SevenZipRenamePair>,
    options?: SevenZipCommonOptions,
  ): Promise<SevenZipResult>;
  hash(
    files: string | string[],
    algorithm?: SevenZipHashAlgorithm,
    options?: SevenZipCommonOptions,
  ): Promise<SevenZipResult>;
  extractToStream(archive: string, file: string, options?: SevenZipCommonOptions): Readable;
  extractToBuffer(archive: string, file: string, options?: SevenZipCommonOptions): Promise<Buffer>;
  readFile(archive: string, file: string, options?: SevenZipReadFileOptions): Promise<Buffer>;
  readTextFile(
    archive: string,
    file: string,
    encoding?: BufferEncoding,
    options?: SevenZipReadFileOptions,
  ): Promise<string>;
};
