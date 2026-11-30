import { createCommands } from "./commands";
import { SevenZipRunner } from "./runner";
import type { Readable } from "node:stream";
import type {
  SevenZipAddOptions,
  SevenZipCmdOptions,
  SevenZipCommandApi,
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
  SevenZipWrapperOptions,
} from "./types";

type SevenZipCommands = ReturnType<typeof createCommands>;

export type {
  SevenZipAddOptions,
  SevenZipCmdOptions,
  SevenZipCommandApi,
  SevenZipCommonOptions,
  SevenZipCompressionLevel,
  SevenZipCreateOptions,
  SevenZipCreateStreamOptions,
  SevenZipEntry,
  SevenZipExtractOptions,
  SevenZipHashAlgorithm,
  SevenZipListOptions,
  SevenZipListResult,
  SevenZipProgress,
  SevenZipReadFileOptions,
  SevenZipRenamePair,
  SevenZipResult,
  SevenZipStreamAddOptions,
  SevenZipTreeNode,
  SevenZipUpdateOptions,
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

  create(
    archive: string,
    files: string | string[],
    options?: SevenZipCreateOptions,
  ): Promise<SevenZipResult> {
    return this.commands.create(archive, files, options);
  }

  add(
    archive: string,
    files: string | string[],
    options?: SevenZipAddOptions,
  ): Promise<SevenZipResult> {
    return this.commands.add(archive, files, options);
  }

  update(
    archive: string,
    files: string | string[],
    options?: SevenZipUpdateOptions,
  ): Promise<SevenZipResult> {
    return this.commands.update(archive, files, options);
  }

  createFromStream(
    archive: string,
    input: Readable | Buffer | string,
    options?: SevenZipCreateStreamOptions,
  ): Promise<SevenZipResult> {
    return this.commands.createFromStream(archive, input, options);
  }

  addFromStream(
    archive: string,
    input: Readable | Buffer | string,
    options?: SevenZipStreamAddOptions,
  ): Promise<SevenZipResult> {
    return this.commands.addFromStream(archive, input, options);
  }

  move(
    files: string | string[],
    archive: string,
    options?: SevenZipAddOptions,
  ): Promise<SevenZipResult> {
    return this.commands.move(files, archive, options);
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

  remove(
    archive: string,
    files: string | string[],
    options?: SevenZipCommonOptions,
  ): Promise<SevenZipResult> {
    return this.commands.remove(archive, files, options);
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

  cmd(args: string[], options?: SevenZipCmdOptions): Promise<SevenZipResult> {
    return this.commands.cmd(args, options);
  }
}

export function createSevenZip(options?: SevenZipWrapperOptions): SevenZipWrapper {
  return new SevenZipWrapper(options);
}

export const sevenZip = createSevenZip();

/**
 * One liners for the common cases, on top of the shared `sevenZip` instance.
 * `zip` / `sevenz` rebuild the target archive instead of merging into it.
 */
export const quick = {
  zip: (files: string | string[], output: string): Promise<SevenZipResult> =>
    sevenZip.create(output, files, {
      archiveType: "zip",
      compressionLevel: 9,
      ifExists: "replace",
    }),
  sevenz: (files: string | string[], output: string): Promise<SevenZipResult> =>
    sevenZip.create(output, files, {
      archiveType: "7z",
      compressionLevel: 9,
      ifExists: "replace",
    }),
  extract: (archive: string, outputDir?: string): Promise<SevenZipResult> =>
    sevenZip.extract(archive, { outputDir }),
  list: (archive: string): Promise<SevenZipListResult> => sevenZip.list(archive),
  test: (archive: string): Promise<SevenZipResult> => sevenZip.test(archive),
};

export default sevenZip;
