import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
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

  it("keeps internals out of the public entry", async () => {
    const api = await import("../dist/index.mjs");
    for (const name of ["SevenZipRunner", "parseTechnicalList", "resolveBinaryPath"]) {
      assert.equal(api[name], undefined, `${name} should stay internal`);
    }
    assert.equal(typeof api.SevenZipWrapper, "function");
  });
});

describe("add / list", () => {
  it("archives files and reports the command verb", async () => {
    const archive = await freshArchive("basic.zip");
    const result = await sevenZip.list(archive);
    assert.equal(result.command, "l");
    assert.equal(result.exitCode, 0);
    assert.deepEqual(
      result.entries.map((entry) => entry.path).sort(),
      ["a.txt", "nested", "nested/b.txt", "nested/deep", "nested/deep/c.txt"],
    );
  });

  it("normalizes separators to / and keeps the raw path in properties", async () => {
    const archive = await freshArchive("paths.zip");
    const { entries } = await sevenZip.list(archive);
    assert.ok(entries.every((entry) => !entry.path.includes("\\")));
    const nested = entries.find((entry) => entry.path === "nested/b.txt");
    assert.ok(nested, "nested/b.txt should be listed with a forward slash");
    assert.equal(
      nested.properties.Path,
      process.platform === "win32" ? "nested\\b.txt" : "nested/b.txt",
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

describe("hash / remove / rename / test", () => {
  it("hashes files", async () => {
    const result = await sevenZip.hash(join(source, "a.txt"), "SHA256");
    assert.match(result.stdout, /[0-9A-Fa-f]{64}/);
  });

  it("removes an entry", async () => {
    const archive = await freshArchive("remove.zip");
    const result = await sevenZip.remove(archive, "a.txt");
    assert.equal(result.command, "d");
    const { entries } = await sevenZip.list(archive);
    assert.deepEqual(
      entries.map((entry) => entry.path).sort(),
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

describe("create vs add", () => {
  it("create rebuilds the archive so orphans disappear", async () => {
    const archive = join(work, "rebuild.zip");
    await sevenZip.create(archive, [join(source, "a.txt"), join(source, "nested")], {
      archiveType: "zip",
    });
    await sevenZip.create(archive, [join(source, "a.txt")], {
      archiveType: "zip",
      ifExists: "replace",
    });
    assert.deepEqual((await sevenZip.list(archive)).entries.map((entry) => entry.path), ["a.txt"]);
  });

  it("refuses to overwrite an existing archive by default", async () => {
    const archive = await freshArchive("exists.zip");
    await assert.rejects(sevenZip.create(archive, [join(source, "a.txt")]), /already exists/);
  });

  it("add keeps entries that are no longer on disk", async () => {
    const archive = await freshArchive("upsert.zip");
    await sevenZip.add(archive, [join(source, "a.txt")], { archiveType: "zip" });
    const { entries } = await sevenZip.list(archive);
    assert.deepEqual(
      entries.map((entry) => entry.path).sort(),
      ["a.txt", "nested", "nested/b.txt", "nested/deep", "nested/deep/c.txt"],
    );
  });

  it("quick.zip rebuilds instead of merging", async () => {
    const archive = join(work, "quick.zip");
    await sevenZip.create(archive, [join(source, "a.txt"), join(source, "nested", "b.txt")], {
      archiveType: "zip",
    });
    const { quick } = await import("../dist/index.mjs");
    await quick.zip([join(source, "a.txt")], archive);
    assert.deepEqual((await sevenZip.list(archive)).entries.map((entry) => entry.path), ["a.txt"]);
  });

  it("rejects an invalid volume size", async () => {
    await assert.rejects(
      sevenZip.add(join(work, "bad-volume.zip"), [join(source, "a.txt")], { volumeSize: "1z" }),
      /Invalid volume size/,
    );
  });
});

/** Builds `a.txt` + `b.txt` in a fresh directory and archives both of them. */
async function updateFixture(name) {
  const dir = join(work, `update-${name}`);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "a.txt"), "old");
  await writeFile(join(dir, "b.txt"), "keep");
  const archive = join(work, `update-${name}.zip`);
  await sevenZip.create(archive, "*", { archiveType: "zip", cwd: dir });
  return { dir, archive };
}

describe("update", () => {
  it("only replaces entries whose mtime is newer", async () => {
    const { dir, archive } = await updateFixture("mtime");
    const file = join(dir, "a.txt");
    await writeFile(file, "CHANGED");

    const past = new Date("2020-01-01T00:00:00Z");
    await utimes(file, past, past);
    const skipped = await sevenZip.update(archive, "a.txt", { cwd: dir });
    assert.equal(skipped.command, "u");
    assert.equal(await sevenZip.readTextFile(archive, "a.txt"), "old");

    const future = new Date("2035-01-01T00:00:00Z");
    await utimes(file, future, future);
    await sevenZip.update(archive, "a.txt", { cwd: dir });
    assert.equal(await sevenZip.readTextFile(archive, "a.txt"), "CHANGED");
  });

  it("keeps orphans unless deleteMissing is set", async () => {
    const { dir, archive } = await updateFixture("orphans");
    await rm(join(dir, "b.txt"));
    const future = new Date("2035-01-01T00:00:00Z");
    await writeFile(join(dir, "a.txt"), "v2");
    await utimes(join(dir, "a.txt"), future, future);

    await sevenZip.update(archive, "*", { cwd: dir });
    assert.ok((await sevenZip.list(archive)).entries.some((entry) => entry.path === "b.txt"));

    await sevenZip.update(archive, "*", { cwd: dir, deleteMissing: true });
    const paths = (await sevenZip.list(archive)).entries.map((entry) => entry.path).sort();
    assert.deepEqual(paths, ["a.txt"]);
  });

  it("creates the archive when it does not exist yet", async () => {
    const archive = join(work, "update-fresh.zip");
    const result = await sevenZip.update(archive, [join(source, "a.txt")], { archiveType: "zip" });
    assert.equal(result.exitCode, 0);
    assert.equal(await sevenZip.readTextFile(archive, "a.txt"), "hello");
  });

  it("resolves with a warning when a listed file is missing on disk", async () => {
    const { dir, archive } = await updateFixture("missing");
    let warnings = 0;
    const result = await sevenZip.update(archive, "missing.txt", {
      cwd: dir,
      onWarning: () => {
        warnings += 1;
      },
    });
    assert.equal(result.exitCode, 1);
    assert.equal(warnings, 1);
  });
});

describe("stream input", () => {
  it("adds a buffer entry", async () => {
    const archive = join(work, "stream-addzz.zip");
    await sevenZip.addFromStream(archive, "piped text", {
      archiveType: "zip",
      entryName: "note.txt",
    });
    assert.equal(await sevenZip.readTextFile(archive, "note.txt"), "piped text");
  });

  it("creates an archive from a readable stream", async () => {
    const archive = join(work, "stream-create.zip");
    await sevenZip.createFromStream(archive, Readable.from([Buffer.from("hello "), Buffer.from("stream")]), {
      archiveType: "zip",
      entryName: "data.txt",
    });
    assert.equal(await sevenZip.readTextFile(archive, "data.txt"), "hello stream");
  });

  it("respects ifExists for streamed creates", async () => {
    const archive = join(work, "stream-exists.zip");
    await sevenZip.createFromStream(archive, "first", { archiveType: "zip", entryName: "a.txt" });
    await assert.rejects(
      sevenZip.createFromStream(archive, "second", { archiveType: "zip", entryName: "b.txt" }),
      /already exists/,
    );
  });
});

describe("move / volumes", () => {
  it("moves sources into the archive", async () => {
    const archive = join(work, "moved.zip");
    const file = join(root, "to-move.txt");
    await writeFile(file, "moving");
    await sevenZip.move(file, archive, { archiveType: "zip" });
    assert.equal(await exists(file), false);
    assert.equal(await sevenZip.readTextFile(archive, "to-move.txt"), "moving");
  });

  it("splits the archive into volumes", async () => {
    const archive = join(work, "vol.7z");
    await sevenZip.create(archive, [join(source, "a.txt")], { archiveType: "7z", volumeSize: "1m" });
    assert.equal(await exists(`${archive}.001`), true);
    assert.equal(await exists(archive), false);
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

describe("cmd", () => {
  it("passes arguments through verbatim and returns the raw result", async () => {
    const archive = await freshArchive("cmd-raw.zip");
    const result = await sevenZip.cmd(["l", "--", archive]);
    assert.equal(result.command, "l");
    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /a\.txt/);
    assert.equal(result.entries, undefined);
  });

  it("injects -sccUTF-8 once, before --, and only when absent", async () => {
    const archive = await freshArchive("cmd-charset.zip");
    const injected = await sevenZip.cmd(["l", "--", archive]);
    assert.equal(injected.args.filter((arg) => arg === "-sccUTF-8").length, 1);
    assert.equal(injected.args[1], "-sccUTF-8");
    assert.ok(injected.args.indexOf("-sccUTF-8") < injected.args.indexOf("--"));

    const explicit = await sevenZip.cmd(["l", "-sccUTF-8", "--", archive]);
    assert.equal(explicit.args.filter((arg) => arg === "-sccUTF-8").length, 1);
  });

  it("reaches switches the typed methods do not expose", async () => {
    const archive = await freshArchive("cmd-ba.zip");
    const result = await sevenZip.cmd(["l", "-ba", "--", archive]);
    assert.doesNotMatch(result.stdout, /^Path = /m);
    assert.match(result.stdout, /a\.txt/);
  });

  it("adds -bsp1 only when progress is requested", async () => {
    const archive = await freshArchive("cmd-progress.zip");
    const quiet = await sevenZip.cmd(["l", "--", archive]);
    assert.equal(quiet.args.includes("-bsp1"), false);

    const measured = await sevenZip.cmd(["t", "--", archive], { onProgress: () => {} });
    assert.equal(measured.args.includes("-bsp1"), true);
  });

  it("feeds stdin through options.input", async () => {
    const archive = join(work, "cmd-stdin.zip");
    await sevenZip.cmd(["a", archive, "-tzip", "-sinote.txt"], { input: Buffer.from("from cmd") });
    assert.equal(await sevenZip.readTextFile(archive, "note.txt"), "from cmd");
  });

  it("rejects an empty argument list", async () => {
    await assert.rejects(sevenZip.cmd([]), /at least one string argument/);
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
