import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFile, chmod, lstat, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const REPOSITORY = "ip7z/7zip";
const DOCUMENTS = ["License.txt"];
const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");

// The release number where 7-Zip stopped shipping the universal macOS archive. The same file
// name is arm64-only from this version on, so reusing it for Intel would install the wrong CPU.
const MAC_SPLIT_RELEASE = 2606;

export const TARGETS = [
  ...["x64", "ia32", "arm64", "arm"].map((arch) => ({
    directory: `win/${arch}`,
    pattern: new RegExp(`^7z\\d+${arch === "ia32" ? "" : `-${arch}`}\\.exe$`),
    files: ["7z.exe", "7z.dll", ...DOCUMENTS],
    type: "exe",
  })),
  ...["x64", "arm64"].map((arch) => ({
    directory: `mac/${arch}`,
    // 26.06 split the macOS archive: arm64 keeps `7zNNNN-mac.tar.xz`, Intel is `7zNNNN-mac-x64.tar.xz`.
    pattern: new RegExp(`^7z\\d+-mac${arch === "arm64" ? "" : `-${arch}`}\\.tar\\.xz$`),
    // Before 26.06 that plain name was the universal archive for both architectures, so the Intel
    // folder may reuse it; planRelease stops allowing this once the split happened.
    fallback: arch === "x64" ? /^7z\d+-mac\.tar\.xz$/ : undefined,
    files: ["7zz", ...DOCUMENTS],
    type: "tar",
  })),
  ...["x64", "ia32", "arm64", "arm"].map((arch) => ({
    directory: `linux/${arch}`,
    pattern: new RegExp(`^7z\\d+-linux-${arch === "ia32" ? "x86" : arch}\\.tar\\.xz$`),
    files: ["7zz", "7zzs", ...DOCUMENTS],
    type: "tar",
  })),
];

function selectAsset(assets, target, allowFallback) {
  const patterns = (allowFallback ? [target.pattern, target.fallback] : [target.pattern]).filter(Boolean);
  for (const pattern of patterns) {
    const matches = assets.filter((asset) => pattern.test(asset.name));
    if (matches.length > 1) {
      throw new Error(`Expected exactly one asset for ${target.directory}, found ${matches.length}: ` +
        matches.map((asset) => asset.name).join(", "));
    }
    if (matches.length === 1) return matches[0];
  }
  throw new Error(`Expected exactly one asset for ${target.directory} matching ` +
    patterns.map((pattern) => pattern.source).join(" or "));
}

// Platform archives we must claim; sources, extra tools and installers are not platform targets.
const NON_PLATFORM_ASSET = /-(?:src|extra)\./;

function isPlatformAsset(name, versionDigits) {
  return name.startsWith(`7z${versionDigits}`) &&
    /\.(?:exe|tar\.xz)$/.test(name) &&
    !NON_PLATFORM_ASSET.test(name);
}

export function planRelease(release) {
  if (release.draft || release.prerelease || !/^\d{2}\.\d{2}$/.test(release.tag_name)) {
    throw new Error("Expected a stable 7-Zip release with a YY.NN tag");
  }
  if (!Array.isArray(release.assets)) throw new Error("Release assets are missing");
  const versionDigits = release.tag_name.replace(".", "");
  // Reusing the universal macOS archive for Intel is only correct before the 26.06 split.
  const allowUniversalMac = Number(versionDigits) < MAC_SPLIT_RELEASE;
  const plan = TARGETS.map((target) => {
    const asset = selectAsset(release.assets, target, allowUniversalMac);
    if (!asset.name.startsWith(`7z${versionDigits}`)) throw new Error(`Asset version mismatch: ${asset.name}`);
    const url = new URL(asset.browser_download_url);
    if (url.origin !== "https://github.com" ||
        url.pathname !== `/${REPOSITORY}/releases/download/${release.tag_name}/${asset.name}`) {
      throw new Error(`Unexpected asset URL: ${asset.name}`);
    }
    if (!Number.isSafeInteger(asset.size) || asset.size <= 0) throw new Error(`Invalid asset size: ${asset.name}`);
    if (asset.digest != null && !/^sha256:[a-f0-9]{64}$/.test(asset.digest)) {
      throw new Error(`Unsupported asset digest: ${asset.name}`);
    }
    return { ...target, asset };
  });
  // Fail loudly when upstream adds an architecture archive we do not map yet, instead of silently ignoring it.
  const claimed = new Set(plan.map((item) => item.asset.name));
  const orphans = release.assets.filter((asset) => isPlatformAsset(asset.name, versionDigits) && !claimed.has(asset.name));
  if (orphans.length > 0) {
    throw new Error(`Unclaimed release assets: ${orphans.map((asset) => asset.name).join(", ")}`);
  }
  return plan;
}

// A 4xx response (missing asset, bad token) cannot become a success by retrying, so fail at once.
// Throttling, server errors, timeouts and socket failures are worth another attempt.
function isRetryable(error) {
  if (Number.isInteger(error.status)) return error.status === 429 || error.status >= 500;
  return true;
}

export async function request(url, { token, fetchImpl = fetch, retryDelay = (attempt) => 1000 * (attempt + 1) } = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const headers = { "User-Agent": "7z-bin-updater" };
      if (token) {
        headers.Accept = "application/vnd.github+json";
        headers.Authorization = "Bearer " + token;
      }
      const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(120_000) });
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status}: ${url}`);
        error.status = response.status;
        throw error;
      }
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (attempt === 2 || !isRetryable(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, retryDelay(attempt)));
    }
  }
}

export function verifyAsset(asset, content) {
  if (content.length !== asset.size) throw new Error(`Download size mismatch: ${asset.name}`);
  const digest = sha256(content);
  if (asset.digest && asset.digest !== `sha256:${digest}`) {
    throw new Error(`Download checksum mismatch: ${asset.name}`);
  }
  return digest;
}

export async function extractArchive(archive, directory, target) {
  await mkdir(directory, { recursive: true });
  const options = { timeout: 120_000, maxBuffer: 8 * 1024 * 1024 };
  if (target.type === "exe") {
    await exec(process.env.SEVEN_ZIP || "7zz", ["x", archive, `-o${directory}`, "-y", "-bd", ...target.files], options);
  } else {
    await exec("tar", ["-xJf", archive, "-C", directory, "--", ...target.files], options);
  }
}

export async function collectFiles(directory, target) {
  const files = [];
  for (const name of target.files) {
    const path = join(directory, name);
    const info = await lstat(path);
    if (!info.isFile() || info.size === 0) throw new Error(`Missing or invalid file: ${target.directory}/${name}`);
    files.push({ path: `${target.directory}/${name}`, content: await readFile(path),
      executable: name === "7zz" || name === "7zzs" });
  }
  return files;
}

export function getPackageVersion(version) {
  if (!/^\d{2}\.\d{2}$/.test(version)) throw new Error("Expected a YY.NN release version");
  return version.split(".").map(Number).join(".") + ".0";
}

// The upstream version owns major.minor; the patch number belongs to this package. A published
// 26.6.1 keeps shipping 26.06 until the upstream release line moves, so refreshing an unchanged
// bundle must not rewrite package.json back to 26.6.0 (which would also collide with the version
// already on npm). Only a different release line resets the patch to zero.
export function resolvePackageVersion(current, version) {
  const base = getPackageVersion(version);
  const line = base.split(".").slice(0, 2).join(".");
  const match = /^(\d+\.\d+)\.\d+$/.exec(typeof current === "string" ? current : "");
  return match && match[1] === line ? current : base;
}

// Release numbers are comparable only inside one major digit pair: 26.04 -> 2604, 26.06 -> 2606.
export function releaseNumber(version) {
  if (typeof version !== "string" || !/^\d{2}\.\d{2}$/.test(version)) return null;
  return Number(version.replace(".", ""));
}

// bin/version.json is the only record of which upstream release is currently installed.
async function readInstalledVersion(root) {
  let content;
  try {
    content = await readFile(join(root, "bin", "version.json"), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  const manifest = JSON.parse(content);
  if (typeof manifest.version !== "string") throw new Error("bin/version.json has no version field");
  if (releaseNumber(manifest.version) === null) throw new Error(`bin/version.json has an invalid version: ${manifest.version}`);
  return manifest.version;
}

export function getReleaseDate(release) {
  if (typeof release.published_at !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T/.test(release.published_at) ||
      !Number.isFinite(Date.parse(release.published_at))) {
    throw new Error("Invalid GitHub Release publication date");
  }
  return new Date(release.published_at).toISOString().slice(0, 10);
}

export async function writeIfChanged(path, content, executable = false) {
  let existing;
  let info;
  try {
    info = await lstat(path);
    if (!info.isFile()) throw new Error(`Expected a regular file: ${path}`);
    existing = await readFile(path);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  let changed = !existing?.equals(content);
  if (changed) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  }
  if (executable) {
    if (process.platform !== "win32" && (info?.mode & 0o777) !== 0o755) changed = true;
    await chmod(path, 0o755);
  }
  return changed;
}

// The Chinese README keeps the same table layout so both files stay in sync.
const PACKAGE_VERSION_HEADING = /^## (?:Package Version|包版本)[ \t]*\r?\n/m;

export function updateReadme(content, version, date, packageVersion = getPackageVersion(version)) {
  const heading = PACKAGE_VERSION_HEADING.exec(content);
  if (!heading) throw new Error("README Package Version section was not found");
  const start = heading.index + heading[0].length;
  const rest = content.slice(start);
  const nextSection = /^#{1,2}[ \t]+/m.exec(rest);
  const section = rest.slice(0, nextSection?.index ?? rest.length);
  const rows = [...section.matchAll(/^\|[ \t]*7z-bin@([^|\r\n]+)\|[ \t]*7-Zip@[^|\r\n]+\|[^\r\n]*/gm)];
  if (!rows.length) throw new Error("README package version table was not found");
  if (rows.some((row) => row[1].trim() === packageVersion)) return content;
  const position = start + rows[0].index;
  const newline = heading[0].endsWith("\r\n") ? "\r\n" : "\n";
  const row = `| 7z-bin@${packageVersion} | 7-Zip@${version} (${date}) |${newline}`;
  return content.slice(0, position) + row + content.slice(position);
}

export async function updateBinaries({ root = ROOT, release, download = request, extract = extractArchive,
  force = false } = {}) {
  const plan = planRelease(release);
  // `releases/latest` is ordered by publication time, not by version number: a late hotfix or a
  // re-published older build can win that query. Rewriting every binary backwards would then ship
  // an older (possibly vulnerable) 7-Zip as a normal "update" pull request.
  //
  // `force` is the manual override: the recorded version is not even read, so a downgrade and a
  // corrupt bin/version.json both proceed. Asset, digest and file validation still run.
  const installed = force ? null : await readInstalledVersion(root);
  const current = installed === null ? null : releaseNumber(installed);
  if (!force && current !== null && releaseNumber(release.tag_name) < current) {
    throw new Error(`Refusing to downgrade from ${installed} to ${release.tag_name}; ` +
      "re-run with --force to install it anyway");
  }
  const date = getReleaseDate(release);
  const packagePath = join(root, "package.json");
  const packageContent = await readFile(packagePath, "utf8");
  const pkg = JSON.parse(packageContent);
  const packageVersion = resolvePackageVersion(pkg.version, release.tag_name);
  pkg.version = packageVersion;
  const nextPackageContent = JSON.stringify(pkg, null, 2) + "\n";
  const work = await mkdtemp(join(tmpdir(), "7z-bin-update-"));
  try {
    const files = [];
    const assets = new Map();
    for (const target of plan) {
      let cached = assets.get(target.asset.name);
      if (!cached) {
        console.log(`Downloading ${target.asset.name}`);
        const content = await download(target.asset.browser_download_url);
        const digest = verifyAsset(target.asset, content);
        const archive = join(work, target.asset.name);
        const directory = join(work, `${target.asset.name}-extracted`);
        await writeFile(archive, content);
        await extract(archive, directory, target);
        cached = { directory, digest };
        assets.set(target.asset.name, cached);
      }
      files.push(...await collectFiles(cached.directory, target));
    }
    const readmes = [];
    for (const name of ["README.md", "README.zh-CN.md"]) {
      let content;
      try {
        content = await readFile(join(root, name), "utf8");
      } catch (error) {
        if (error.code === "ENOENT" && name !== "README.md") continue;
        throw error;
      }
      readmes.push({ path: join(root, name), content: updateReadme(content, release.tag_name, date, packageVersion) });
    }
    const manifest = {
      version: release.tag_name,
      // The release line these binaries came from, not the current package patch: a patch release
      // ships the same bundle, and the publish scripts only compare major.minor.
      packageVersion: getPackageVersion(release.tag_name),
      date,
      releaseUrl: `https://github.com/${REPOSITORY}/releases/tag/${release.tag_name}`,
      assets: [...assets].map(([name, { digest }]) => ({ name, sha256: digest })),
      files: files.map((file) => ({ path: file.path, sha256: sha256(file.content) })),
    };
    // Do not touch the repository until every archive, mapped file and metadata has passed validation.
    let changed = false;
    for (const file of files) {
      changed = await writeIfChanged(join(root, "bin", file.path), file.content, file.executable) || changed;
    }
    for (const legacy of ["mac/7zz", "mac/License.txt", "linux/License.txt", "win/License.txt",
      ...TARGETS.flatMap((target) => ["History.txt", "readme.txt"].map((name) => `${target.directory}/${name}`))]) {
      const path = join(root, "bin", legacy);
      try {
        await lstat(path);
        await rm(path);
        changed = true;
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
    if (JSON.parse(packageContent).version !== packageVersion) {
      changed = await writeIfChanged(packagePath, Buffer.from(nextPackageContent)) || changed;
    }
    for (const readme of readmes) {
      changed = await writeIfChanged(readme.path, Buffer.from(readme.content)) || changed;
    }
    changed = await writeIfChanged(join(root, "bin", "version.json"), Buffer.from(JSON.stringify(manifest, null, 2) + "\n")) || changed;
    return { changed, version: release.tag_name, packageVersion, date, releaseUrl: manifest.releaseUrl };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

async function main() {
  const force = process.argv.includes("--force");
  if (force) {
    console.error("--force: skipping the version check, bin/version.json is not consulted");
  }
  const release = JSON.parse((await request(`https://api.github.com/repos/${REPOSITORY}/releases/latest`,
    { token: process.env.GITHUB_TOKEN })).toString("utf8"));
  const result = await updateBinaries({ release, force });
  console.log(JSON.stringify(result, null, 2));
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, Object.entries(result).map(([key, value]) => `${key}=${value}\n`).join(""));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => { console.error(error); process.exitCode = 1; });
}
