import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import {
  createSevenZip,
  path7z,
  SevenZipPathError,
  SevenZipWrapper,
  sevenZip,
} from "../dist/index.mjs";

/** @type {string} */
let root;
/** @type {string} */
let source;
/** @type {string} */
let work;

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** Builds a throwaway zip from the shared source tree. */
async function freshArchive(name, files = ["a.txt", "nested"]) {
  const archive = join(work, name);
  await sevenZip.add(archive, files.map((file) => join(source, file)), {
    archiveType: "zip",
    cwd: source,
  });
  return archive;
}

before(async () => {
  root = await mkdtemp(join(tmpdir(), "7z-bin-test-"));
  source = join(root, "source");
  work = join(root, "work");
  await mkdir(join(source, "nested", "deep"), { recursive: true });
  await mkdir(work, { recursive: true });
  await writeFile(join(source, "a.txt"), "hello");
  await writeFile(join(source, "nested", "b.txt"), "world");
  await writeFile(join(source, "nested", "deep", "c.txt"), "deep");
});

after(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("entry points", () => {
  it("resolves the bundled binary on this platform", () => {
    assert.ok(path7z.endsWith(".exe") || path7z.endsWith("7zz") || path7z.endsWith("7zzs"));
    assert.equal(sevenZip.binaryPath, path7z);
    assert.ok(createSevenZip() instanceof SevenZipWrapper);
  });

  it("accepts an explicit binary path", async () => {
    const custom = createSevenZip({ binaryPath: path7z });
    const archive = await freshArchive("custom.zip");
    const result = await custom.test(archive);
    assert.equal(result.exitCode, 0);
  });
});

describe("add / list", () => {
  it("archives files and reports the command verb", async () => {
    const archive = await freshArchive("basic.zip");
    const result = await sevenZip.list(archive);
    assert.equal(result.command, "l");
    assert.equal(result.exitCode, 0);
    assert.deepEqual(
      result.entries.map((entry) => entry.path.replaceAll("\\", "/")).sort(),
      ["a.txt", "nested", "nested/b.txt", "nested/deep", "nested/deep/c.txt"],
    );
  });

  it("does not recurse into subdirectories by default", async () => {
    const archive = join(work, "flat.zip");
    await sevenZip.add(archive, "*.txt", { archiveType: "zip", cwd: source });
    const { entries } = await sevenZip.list(archive);
    assert.deepEqual(entries.map((entry) => entry.path), ["a.txt"]);

    const recursive = join(work, "recursive.zip");
    await sevenZip.add(recursive, "*.txt", {
      archiveType: "zip",
      cwd: source,
      recursive: true,
    });
    assert.equal((await sevenZip.list(recursive)).entries.length, 3);
  });

  it("keeps progress ticks out of stdout unless requested", async () => {
    const archive = join(work, "quiet.zip");
    const result = await sevenZip.add(archive, [join(source, "a.txt")], { archiveType: "zip" });
    assert.doesNotMatch(result.stdout, /^\s*\d+%/m);
  });

  it("builds a normalized tree", async () => {
    const archive = await freshArchive("tree.zip");
    const tree = await sevenZip.listTree(archive);
    assert.equal(tree.type, "directory");
    assert.deepEqual(
      tree.children.map((child) => [child.name, child.type]),
      [
        ["nested", "directory"],
        ["a.txt", "file"],
      ],
    );
    const nested = tree.children[0];
    assert.equal(nested.path, "nested");
    assert.deepEqual(nested.children.map((child) => child.path), [
      "nested/deep",
      "nested/b.txt",
    ]);
  });
});

describe("reading entries", () => {
  it("reads a text entry", async () => {
    const archive = await freshArchive("read.zip");
    assert.equal(await sevenZip.readTextFile(archive, "nested/b.txt"), "world");
  });

  it("reads binary entries and honours maxBytes", async () => {
    const archive = await freshArchive("buffer.zip");
    const buffer = await sevenZip.extractToBuffer(archive, "a.txt");
    assert.ok(buffer.equals(Buffer.from("hello")));
    await assert.rejects(sevenZip.readFile(archive, "a.txt", { maxBytes: 2 }), /read limit/);
  });
});

describe("extract", () => {
  it("extracts into an output directory", async () => {
    const archive = await freshArchive("extract.zip");
    const outDir = join(work, "out");
    await sevenZip.extract(archive, { outputDir: outDir });
    assert.equal(await readFile(join(outDir, "nested", "b.txt"), "utf8"), "world");
  });

  it("extracts exactly the listed entries and leaves no scratch files behind", async () => {
    const archive = await freshArchive("exact.zip");
    const outDir = join(work, "exact");
    await sevenZip.extractExact(archive, ["nested/b.txt"], outDir);

    assert.deepEqual(await readdir(outDir, { recursive: true }), ["nested", join("nested", "b.txt")]);
    const parentEntries = await readdir(work);
    assert.deepEqual(parentEntries.filter((name) => name.startsWith("7z-bin-")), []);
  });

  it("rejects traversal and wildcard names before spawning", async () => {
    const archive = await freshArchive("unsafe.zip");
    for (const name of ["../escape.txt", "/abs.txt", "C:/abs.txt", "a/../../b.txt", ""]) {
      await assert.rejects(
        sevenZip.extractExact(archive, [name], join(work, "unsafe")),
        /Invalid exact extraction paths/,
      );
    }
  });

  it("throws synchronously for a missing archive when streaming", () => {
    assert.throws(() => sevenZip.extractToStream(join(work, "nope.zip"), "a.txt"), SevenZipPathError);
  });

  it("rejects a missing archive with a path error", async () => {
    await assert.rejects(sevenZip.list(join(work, "missing.zip")), SevenZipPathError);
  });
});

describe("hash / delete / rename / test", () => {
  it("hashes files", async () => {
    const result = await sevenZip.hash(join(source, "a.txt"), "SHA256");
    assert.match(result.stdout, /[0-9A-Fa-f]{64}/);
  });

  it("deletes an entry", async () => {
    const archive = await freshArchive("delete.zip");
    await sevenZip.delete(archive, "a.txt");
    const { entries } = await sevenZip.list(archive);
    assert.deepEqual(
      entries.map((entry) => entry.path.replaceAll("\\", "/")).sort(),
      ["nested", "nested/b.txt", "nested/deep", "nested/deep/c.txt"],
    );
  });

  it("renames an entry", async () => {
    const archive = await freshArchive("rename.zip");
    await sevenZip.rename(archive, [["a.txt", "z.txt"]]);
    const { entries } = await sevenZip.list(archive);
    assert.ok(entries.some((entry) => entry.path === "z.txt"));
  });

  it("tests archive integrity", async () => {
    const archive = await freshArchive("test.zip");
    assert.equal((await sevenZip.test(archive)).exitCode, 0);
  });
});

describe("abort", () => {
  it("rejects with the abort reason without spawning", async () => {
    const archive = await freshArchive("abort.zip");
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(sevenZip.list(archive, { signal: controller.signal }), { name: "AbortError" });
  });
});

describe("optional capabilities", () => {
  it("skips exact extraction when nothing is listed", async () => {
    const archive = await freshArchive("empty.zip");
    await assert.rejects(sevenZip.extractExact(archive, [], join(work, "empty")), /Invalid/);
  });

  it("keeps directories in the working tree", async () => {
    assert.ok(await exists(join(source, "nested", "deep")));
  });
});
