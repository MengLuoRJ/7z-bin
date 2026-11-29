import { createCommands } from "./commands";
import { SevenZipRunner } from "./runner";
import type {
  SevenZipAddOptions,
  SevenZipCommandApi,
  SevenZipCommonOptions,
  SevenZipExtractOptions,
  SevenZipHashAlgorithm,
  SevenZipListOptions,
  SevenZipListResult,
  SevenZipReadFileOptions,
  SevenZipRenamePair,
  SevenZipResult,
  SevenZipTreeNode,
  SevenZipWrapperOptions,
} from "./types";

type SevenZipCommands = ReturnType<typeof createCommands>;

export type {
  SevenZipAddOptions,
  SevenZipCommandApi,
  SevenZipCommonOptions,
  SevenZipCompressionLevel,
  SevenZipEntry,
  SevenZipExtractOptions,
  SevenZipHashAlgorithm,
  SevenZipListOptions,
  SevenZipListResult,
  SevenZipProgress,
  SevenZipReadFileOptions,
  SevenZipRenamePair,
  SevenZipResult,
  SevenZipTreeNode,
  SevenZipWrapperOptions,
} from "./types";
export {
  createSevenZipError,
  SevenZipError,
  SevenZipPathError,
  SevenZipTimeoutError,
} from "./errors";
export { parseTechnicalList, resolveBinaryPath, SevenZipRunner } from "./runner";

/**
 * Promise based facade over the bundled 7-Zip binary.
 *
 * The default exports below (`sevenZip`, `quick`) share one instance bound to
 * `path7z`; create your own when you need another binary or another env.
 */
export class SevenZipWrapper implements SevenZipCommandApi {
  readonly binaryPath: string;
  private readonly commands: SevenZipCommands;

  constructor(options: SevenZipWrapperOptions = {}) {
    const runner = new SevenZipRunner(options.binaryPath);
    this.binaryPath = runner.binaryPath;
    this.commands = createCommands(runner);
  }

  add(
    archive: string,
    files: string | string[],
    options?: SevenZipAddOptions,
  ): Promise<SevenZipResult> {
    return this.commands.add(archive, files, options);
  }

  extract(archive: string, options?: SevenZipExtractOptions): Promise<SevenZipResult> {
    return this.commands.extract(archive, options);
  }

  extractExact(
    archive: string,
    files: string[],
    outputDir: string,
    options?: SevenZipCommonOptions,
  ): Promise<SevenZipResult> {
    return this.commands.extractExact(archive, files, outputDir, options);
  }

  list(archive: string, options?: SevenZipListOptions): Promise<SevenZipListResult> {
    return this.commands.list(archive, options);
  }

  listTree(archive: string, options?: SevenZipListOptions): Promise<SevenZipTreeNode> {
    return this.commands.listTree(archive, options);
  }

  test(archive: string, options?: SevenZipCommonOptions): Promise<SevenZipResult> {
    return this.commands.test(archive, options);
  }

  delete(
    archive: string,
    files: string | string[],
    options?: SevenZipCommonOptions,
  ): Promise<SevenZipResult> {
    return this.commands.delete(archive, files, options);
  }

  rename(
    archive: string,
    pairs: ReadonlyArray<SevenZipRenamePair>,
    options?: SevenZipCommonOptions,
  ): Promise<SevenZipResult> {
    return this.commands.rename(archive, pairs, options);
  }

  hash(
    files: string | string[],
    algorithm?: SevenZipHashAlgorithm,
    options?: SevenZipCommonOptions,
  ): Promise<SevenZipResult> {
    return this.commands.hash(files, algorithm, options);
  }

  extractToStream(archive: string, file: string, options?: SevenZipCommonOptions) {
    return this.commands.extractToStream(archive, file, options);
  }

  extractToBuffer(archive: string, file: string, options?: SevenZipCommonOptions) {
    return this.commands.extractToBuffer(archive, file, options);
  }

  readFile(archive: string, file: string, options?: SevenZipReadFileOptions): Promise<Buffer> {
    return this.commands.readFile(archive, file, options);
  }

  readTextFile(
    archive: string,
    file: string,
    encoding?: BufferEncoding,
    options?: SevenZipReadFileOptions,
  ): Promise<string> {
    return this.commands.readTextFile(archive, file, encoding, options);
  }
}

export function createSevenZip(options?: SevenZipWrapperOptions): SevenZipWrapper {
  return new SevenZipWrapper(options);
}

export const sevenZip = createSevenZip();

/** One liners for the common cases, on top of the shared `sevenZip` instance. */
export const quick = {
  zip: (files: string | string[], output: string): Promise<SevenZipResult> =>
    sevenZip.add(output, files, { archiveType: "zip", compressionLevel: 9 }),
  sevenz: (files: string | string[], output: string): Promise<SevenZipResult> =>
    sevenZip.add(output, files, { archiveType: "7z", compressionLevel: 9 }),
  extract: (archive: string, outputDir?: string): Promise<SevenZipResult> =>
    sevenZip.extract(archive, { outputDir }),
  list: (archive: string): Promise<SevenZipListResult> => sevenZip.list(archive),
  test: (archive: string): Promise<SevenZipResult> => sevenZip.test(archive),
};

export default sevenZip;
