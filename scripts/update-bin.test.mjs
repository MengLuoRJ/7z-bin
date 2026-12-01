import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile, chmod, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TARGETS, planRelease, verifyAsset, updateBinaries, getPackageVersion, resolvePackageVersion,
  updateReadme, request, releaseNumber } from "./update-bin.mjs";

import { verifyBinaryVersion } from "./verify-package.mjs";

test("version check accepts Linux and Windows banners and rejects mismatches", () => {
  for (const banner of [
    "\n7-Zip (z) 26.04 (x64) : Copyright (c) 1999-2026 Igor Pavlov\n",
    "\n7-Zip 26.04 (x64) : Copyright (c) 1999-2026 Igor Pavlov\n",
  ]) {
    assert.doesNotThrow(() => verifyBinaryVersion(banner, "26.04", "binary"));
    assert.throws(() => verifyBinaryVersion(banner, "25.01", "binary"), /Binary version mismatch/);
  }
  assert.throws(() => verifyBinaryVersion("7-Zip (z) 26.040 (x64)", "26.04", "binary"));
  assert.throws(() => verifyBinaryVersion("unrecognized header", "26.04", "binary"));
  assert.throws(() => verifyBinaryVersion("7-Zip 26.04", undefined, "binary"));
});

const assetFor = (tag) => (name) => ({
  name,
  size: 4,
  browser_download_url: `https://github.com/ip7z/7zip/releases/download/${tag}/${name}`,
});
const names = ["7z2604-x64.exe", "7z2604.exe", "7z2604-arm64.exe", "7z2604-arm.exe",
  "7z2604-mac.tar.xz", ...["x64", "x86", "arm64", "arm"].map((arch) => `7z2604-linux-${arch}.tar.xz`)];
const release = () => ({ tag_name: "26.04", published_at: "2026-10-06T07:55:39Z", assets: names.map(assetFor("26.04")) });
// 7-Zip 26.06 split the universal macOS archive into separate arm64 and Intel archives.
const splitNames = ["7z2606-x64.exe", "7z2606.exe", "7z2606-arm64.exe", "7z2606-arm.exe",
  "7z2606-mac.tar.xz", "7z2606-mac-x64.tar.xz",
  ...["x64", "x86", "arm64", "arm"].map((arch) => `7z2606-linux-${arch}.tar.xz`)];
const splitRelease = () => ({ tag_name: "26.06", published_at: "2026-11-07T11:44:00Z", assets: splitNames.map(assetFor("26.06")) });
const assetsByDirectory = (plan) => Object.fromEntries(plan.map((item) => [item.directory, item.asset.name]));

async function fixture(fn) {
  const root = await mkdtemp(join(tmpdir(), "7z-bin-test-"));
  try {
    await writeFile(join(root, "README.md"), "## Package Version\n\n| Package | Binary |\n| :--- | :--- |\n| 7z-bin@0.0.8 | 7-Zip@24.09 (2024-11-29) |\n");
    await writeFile(join(root, "package.json"), JSON.stringify({ name: "7z-bin", version: "0.0.8", scripts: { build: "tsdown" } }, null, 2) + "\n");
    await mkdir(join(root, "bin", "mac"), { recursive: true });
    await writeFile(join(root, "bin", "mac", "7zz"), "legacy");
    await fn(root);
  } finally { await rm(root, { recursive: true, force: true }); }
}

function dependencies(overrides = {}) {
  let downloads = 0;
  return {
    release: release(),
    download: async () => { downloads++; return Buffer.from("data"); },
    extract: async (_archive, directory, target) => {
      await mkdir(directory, { recursive: true });
      for (const name of target.files) {
        await writeFile(join(directory, name), "NEW!");
      }
    },
    count: () => downloads,
    ...overrides,
  };
}

test("all ten targets resolve; a universal Mac archive serves both architectures", () => {
  const plan = planRelease(release());
  assert.equal(plan.length, 10);
  assert.equal(new Set(plan.map((item) => item.asset.name)).size, 9);
  const byDirectory = assetsByDirectory(plan);
  assert.equal(byDirectory["mac/arm64"], "7z2604-mac.tar.xz");
  assert.equal(byDirectory["mac/x64"], "7z2604-mac.tar.xz");
});

test("split Mac archives are mapped to their own architecture", () => {
  const plan = planRelease(splitRelease());
  assert.equal(plan.length, 10);
  assert.equal(new Set(plan.map((item) => item.asset.name)).size, 10);
  const byDirectory = assetsByDirectory(plan);
  assert.equal(byDirectory["mac/arm64"], "7z2606-mac.tar.xz");
  assert.equal(byDirectory["mac/x64"], "7z2606-mac-x64.tar.xz");
});

test("an unclaimed platform archive fails instead of being ignored", () => {
  const r = release();
  r.assets.push(assetFor("26.04")("7z2604-mac-arm64.tar.xz"));
  assert.throws(() => planRelease(r), /Unclaimed release assets: 7z2604-mac-arm64\.tar\.xz/);
});

test("a split-era release without the Intel archive fails instead of reusing the arm64 build", () => {
  const r = splitRelease();
  r.assets = r.assets.filter((asset) => asset.name !== "7z2606-mac-x64.tar.xz");
  assert.throws(() => planRelease(r), /Expected exactly one asset for mac\/x64/);
});

test("the universal macOS archive is only reused before the 26.06 split", () => {
  const legacy = release();
  assert.equal(assetsByDirectory(planRelease(legacy))["mac/x64"], "7z2604-mac.tar.xz");
  const next = release();
  next.tag_name = "26.10";
  next.assets = names.map((name) => assetFor("26.10")(name.replace("2604", "2610")));
  assert.throws(() => planRelease(next), /Expected exactly one asset for mac\/x64/);
});

test("sources, extra tools and installers are not unclaimed platform archives", () => {
  const r = release();
  for (const name of ["7z2604-src.7z", "7z2604-src.tar.xz", "7z2604-extra.7z", "7z2604.msi", "7zr.exe", "lzma2604.7z"]) {
    r.assets.push(assetFor("26.04")(name));
  }
  assert.doesNotThrow(() => planRelease(r));
});

test("missing, duplicate, mismatched and nonstable assets are rejected", () => {
  for (const change of [
    (r) => r.assets.pop(),
    (r) => r.assets.push(r.assets[0]),
    (r) => { r.assets[0].browser_download_url = "https://example.com/file"; },
    (r) => { r.tag_name = "25.01"; },
    (r) => { r.prerelease = true; },
  ]) {
    const r = release(); change(r);
    assert.throws(() => planRelease(r));
  }
});

test("download size and available checksum must match", () => {
  assert.throws(() => verifyAsset({ name: "asset", size: 5 }, Buffer.from("data")));
  assert.throws(() => verifyAsset({ name: "asset", size: 4, digest: `sha256:${"0".repeat(64)}` }, Buffer.from("data")));
});

test("updates same-sized files, writes stable metadata, repairs corruption and permissions", () => fixture(async (root) => {
  await mkdir(join(root, "bin", "win", "x64"), { recursive: true });
  const binary = join(root, "bin", "win", "x64", "7z.exe");
  await writeFile(binary, "OLD!");
  const deps = dependencies();
  assert.equal((await updateBinaries({ root, ...deps })).changed, true);
  assert.equal(deps.count(), 9);
  assert.equal(await readFile(binary, "utf8"), "NEW!");
  await assert.rejects(stat(join(root, "bin", "mac", "7zz")), { code: "ENOENT" });
  const version = await readFile(join(root, "bin", "version.json"), "utf8");
  assert.equal(JSON.parse(version).files.length, TARGETS.reduce((n, t) => n + t.files.length, 0));
  assert.equal(JSON.parse(version).date, "2026-10-06");
  assert.equal((await updateBinaries({ root, ...dependencies() })).changed, false);
  assert.equal(await readFile(join(root, "bin", "version.json"), "utf8"), version);
  await writeFile(binary, "BAD!");
  const executable = join(root, "bin", "linux", "x64", "7zzs");
  await chmod(executable, 0o644);
  assert.equal((await updateBinaries({ root, ...dependencies() })).changed, true);
  assert.equal(await readFile(binary, "utf8"), "NEW!");
  if (process.platform !== "win32") assert.equal((await stat(executable)).mode & 0o777, 0o755);
  await rm(join(root, "bin", "version.json"));
  assert.equal((await updateBinaries({ root, ...dependencies() })).changed, true);
}));

test("missing mapped file leaves the repository untouched", () => fixture(async (root) => {
  const deps = dependencies();
  const original = deps.extract;
  deps.extract = async (archive, directory, target) => {
    await original(archive, directory, target);
    if (target.directory === "linux/arm") await rm(join(directory, "7zzs"));
  };
  await assert.rejects(updateBinaries({ root, ...deps }));
  assert.equal(await readFile(join(root, "bin", "mac", "7zz"), "utf8"), "legacy");
  await assert.rejects(stat(join(root, "bin", "win")), { code: "ENOENT" });
  await assert.rejects(stat(join(root, "bin", "version.json")), { code: "ENOENT" });
}));

test("failed downloads and invalid release dates leave the repository untouched", () => fixture(async (root) => {
  await assert.rejects(updateBinaries({ root, ...dependencies({ download: async () => { throw new Error("offline"); } }) }));
  const deps = dependencies();
  deps.release.published_at = "invalid date";
  await assert.rejects(updateBinaries({ root, ...deps }));
  assert.equal(await readFile(join(root, "bin", "mac", "7zz"), "utf8"), "legacy");
}));

test("package versions normalize leading zeros", () => {
  assert.equal(getPackageVersion("26.04"), "26.4.0");
  assert.equal(getPackageVersion("24.00"), "24.0.0");
  assert.throws(() => getPackageVersion("26.4"));
});

test("a published patch version survives a refresh of the same release line", () => {
  assert.equal(resolvePackageVersion("26.6.1", "26.06"), "26.6.1");
  assert.equal(resolvePackageVersion("26.6.0", "26.06"), "26.6.0");
  assert.equal(resolvePackageVersion("26.6.9", "26.06"), "26.6.9");
  // A different release line starts at patch zero, whatever the previous patch was.
  assert.equal(resolvePackageVersion("26.6.1", "26.08"), "26.8.0");
  assert.equal(resolvePackageVersion("0.0.8", "26.04"), "26.4.0");
  // Anything that is not a plain semver triple is rebuilt from the release.
  assert.equal(resolvePackageVersion("26.6", "26.06"), "26.6.0");
  assert.equal(resolvePackageVersion(undefined, "26.04"), "26.4.0");
});

test("an unchanged bundle does not revert a published patch version", () => fixture(async (root) => {
  await updateBinaries({ root, ...dependencies() });
  const readme = join(root, "README.md");
  const table = await readFile(readme, "utf8");
  await writeFile(readme, table.replace("| 7z-bin@26.4.0", "| 7z-bin@26.4.1 | 7-Zip@26.04 (2026-10-06) |\n| 7z-bin@26.4.0"));
  await writeFile(join(root, "package.json"), JSON.stringify({ name: "7z-bin", version: "26.4.1" }, null, 2) + "\n");
  const manifest = await readFile(join(root, "bin", "version.json"), "utf8");

  const rerun = await updateBinaries({ root, ...dependencies() });
  assert.equal(rerun.changed, false);
  assert.equal(rerun.packageVersion, "26.4.1");
  assert.equal(JSON.parse(await readFile(join(root, "package.json"), "utf8")).version, "26.4.1");
  assert.equal(await readFile(join(root, "bin", "version.json"), "utf8"), manifest);
  assert.match(await readFile(readme, "utf8"), /7z-bin@26\.4\.1/);

  const next = await updateBinaries({ root, ...dependencies({ release: splitRelease() }) });
  assert.equal(next.changed, true);
  assert.equal(next.packageVersion, "26.6.0");
  assert.equal(JSON.parse(await readFile(join(root, "package.json"), "utf8")).version, "26.6.0");
}));

test("updates package metadata and removes previously installed documentation", () => fixture(async (root) => {
  for (const target of TARGETS) {
    assert.ok(!target.files.includes("History.txt"));
    assert.ok(!target.files.includes("readme.txt"));
    const directory = join(root, "bin", target.directory);
    await mkdir(directory, { recursive: true });
    for (const name of ["History.txt", "readme.txt"]) await writeFile(join(directory, name), "old");
  }
  const result = await updateBinaries({ root, ...dependencies() });
  assert.equal(result.packageVersion, "26.4.0");
  const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  assert.equal(pkg.version, "26.4.0");
  assert.deepEqual(pkg.scripts, { build: "tsdown" });
  assert.match(await readFile(join(root, "README.md"), "utf8"), /7z-bin@26\.4\.0/);
  for (const target of TARGETS) {
    for (const name of ["History.txt", "readme.txt"]) {
      await assert.rejects(stat(join(root, "bin", target.directory, name)), { code: "ENOENT" });
    }
    assert.equal(await readFile(join(root, "bin", target.directory, "License.txt"), "utf8"), "NEW!");
  }
  await writeFile(join(root, "package.json"), JSON.stringify({ ...pkg, version: "0.0.8" }));
  assert.equal((await updateBinaries({ root, ...dependencies() })).changed, true);
  assert.equal(JSON.parse(await readFile(join(root, "package.json"), "utf8")).version, "26.4.0");
}));

test("README version updates prepend a row and preserve history and surrounding sections", () => {
  for (const newline of ["\n", "\r\n"]) {
    const history = [
      "| 7z-bin@0.0.8 | 7-Zip@24.09 (2024-11-29) |",
      "| 7z-bin@0.0.3 | 7-Zip@24.08 (2024-08-11) |",
    ].join(newline);
    const prefix = ["# Package", "", "## Package Version", "", "| Package | Binary |", "| :--- | :--- |", ""].join(newline);
    const suffix = newline + newline + "## License" + newline + "Unchanged content" + newline;
    const original = prefix + history + suffix;
    const row = "| 7z-bin@26.4.0 | 7-Zip@26.04 (2026-10-06) |";
    const updated = updateReadme(original, "26.04", "2026-10-06");
    assert.equal(updated, prefix + row + newline + history + suffix);
    assert.equal(updateReadme(updated, "26.04", "2026-10-07"), updated);
    assert.throws(() => updateReadme("## License" + newline + history, "26.04", "2026-10-06"));
    assert.throws(() => updateReadme("## Package Version" + newline + "## License" + newline + history, "26.04", "2026-10-06"));
  }
});

test("README does not duplicate an existing version below a newer row", () => {
  const content = "## Package Version\n\n| Package | Binary |\n| --- | --- |\n" +
    "| 7z-bin@26.5.0 | 7-Zip@26.05 (2026-11-01) |\n" +
    "| 7z-bin@26.4.0 | 7-Zip@26.04 (2026-10-06) |\n";
  assert.equal(updateReadme(content, "26.04", "2026-10-06"), content);
});

test("split Mac archives install a different binary per architecture", () => fixture(async (root) => {
  const deps = dependencies({
    release: splitRelease(),
    extract: async (_archive, directory, target) => {
      await mkdir(directory, { recursive: true });
      for (const name of target.files) await writeFile(join(directory, name), target.asset.name);
    },
  });
  await updateBinaries({ root, ...deps });
  assert.equal(deps.count(), 10);
  assert.equal(await readFile(join(root, "bin", "mac", "x64", "7zz"), "utf8"), "7z2606-mac-x64.tar.xz");
  assert.equal(await readFile(join(root, "bin", "mac", "arm64", "7zz"), "utf8"), "7z2606-mac.tar.xz");
}));

test("translated README keeps its version table in sync", () => fixture(async (root) => {
  const chinese = join(root, "README.zh-CN.md");
  await writeFile(chinese, "# 7z-bin\n\n## 包版本\n\n| 包版本 | 二进制版本 |\n| --- | --- |\n" +
    "| 7z-bin@0.0.8 | 7-Zip@24.09 (2024-11-29) |\n\n## 许可证\n\nMIT\n");
  await updateBinaries({ root, ...dependencies() });
  const updated = await readFile(chinese, "utf8");
  assert.match(updated, /\| 7z-bin@26\.4\.0 \| 7-Zip@26\.04 \(2026-10-06\) \|/);
  assert.match(updated, /## 许可证\n\nMIT\n$/);
}));

test("refuses to downgrade below the release recorded in bin/version.json", () => fixture(async (root) => {
  await writeFile(join(root, "bin", "version.json"), JSON.stringify({ version: "26.06", files: [] }));
  const deps = dependencies();
  await assert.rejects(updateBinaries({ root, ...deps }), /Refusing to downgrade from 26\.06 to 26\.04/);
  assert.equal(deps.count(), 0);
  assert.equal(await readFile(join(root, "bin", "mac", "7zz"), "utf8"), "legacy");
  await assert.rejects(stat(join(root, "bin", "win")), { code: "ENOENT" });
  assert.equal((await updateBinaries({ root, ...dependencies(), force: true })).changed, true);
}));

test("force skips the version check but still validates downloads", () => fixture(async (root) => {
  await writeFile(join(root, "bin", "version.json"), JSON.stringify({ version: "26.06", files: [] }));
  const bad = dependencies({ download: async () => Buffer.from("x") });
  await assert.rejects(updateBinaries({ root, ...bad, force: true }), /Download size mismatch/);
  assert.equal(await readFile(join(root, "bin", "mac", "7zz"), "utf8"), "legacy");
  assert.equal(JSON.parse(await readFile(join(root, "bin", "version.json"), "utf8")).version, "26.06");
}));

test("force recovers from a corrupt installed manifest", () => fixture(async (root) => {
  await writeFile(join(root, "bin", "version.json"), "not json");
  await assert.rejects(updateBinaries({ root, ...dependencies() }), SyntaxError);
  const result = await updateBinaries({ root, ...dependencies(), force: true });
  assert.equal(result.version, "26.04");
  assert.equal(JSON.parse(await readFile(join(root, "bin", "version.json"), "utf8")).version, "26.04");
}));

test("a forced rerun still repairs files that drifted from the current version", () => fixture(async (root) => {
  await mkdir(join(root, "bin", "win", "x64"), { recursive: true });
  const binary = join(root, "bin", "win", "x64", "7z.exe");
  await writeFile(binary, "OLD!");
  await updateBinaries({ root, ...dependencies() });
  await writeFile(binary, "DRIFTED");
  const changed = await updateBinaries({ root, ...dependencies(), force: true });
  assert.equal(changed.changed, true);
  assert.equal(await readFile(binary, "utf8"), "NEW!");
}));

test("a corrupt installed manifest fails instead of skipping the downgrade check", () => fixture(async (root) => {
  await writeFile(join(root, "bin", "version.json"), "not json");
  await assert.rejects(updateBinaries({ root, ...dependencies() }), SyntaxError);
}));

test("release numbers compare only inside the same major version", () => {
  assert.equal(releaseNumber("26.04"), 2604);
  assert.equal(releaseNumber("26.06"), 2606);
  assert.equal(releaseNumber("26.6"), null);
  assert.equal(releaseNumber(undefined), null);
});

test("request retries transient failures but not client errors", async () => {
  const calls = [];
  const failing = (status) => async (url) => { calls.push(url); return { ok: false, status }; };
  await assert.rejects(request("https://example.com/a", { fetchImpl: failing(404), retryDelay: () => 0 }), /HTTP 404/);
  assert.equal(calls.length, 1, "a 404 must not be retried");
  calls.length = 0;
  await assert.rejects(request("https://example.com/b", { fetchImpl: failing(503), retryDelay: () => 0 }), /HTTP 503/);
  assert.equal(calls.length, 3, "a 503 must be retried");
  calls.length = 0;
  let attempts = 0;
  const offline = async () => { attempts++; throw new Error("offline"); };
  await assert.rejects(request("https://example.com/c", { fetchImpl: offline, retryDelay: () => 0 }), /offline/);
  assert.equal(attempts, 3, "network failures must be retried");
  const ok = async () => ({ ok: true, arrayBuffer: async () => Buffer.from("payload") });
  assert.equal((await request("https://example.com/d", { fetchImpl: ok })).toString(), "payload");
});
