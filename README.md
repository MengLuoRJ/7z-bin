# 7z-bin ![NPM Version](https://img.shields.io/npm/v/7z-bin?link=https%3A%2F%2Fwww.npmjs.com%2Fpackage%2F7z-bin)

English | [简体中文](./README.zh-CN.md)

7z-bin contains full featured 7-Zip precompiled binaries, which means `7z.exe` and `7zz`.

As this package will contain `7z.exe`, `7z.dll` and `7zz`, it means its size is larger than any other packages containing `7za`, please refer to the [Differences](#differences-between-7zz-and-7za) section below before using, to consider to choose this package or other packages like [`7zip-bin`](https://github.com/develar/7zip-bin) within smaller size `7za` binaries.

## Environment Variables

The package reads only `USE_SYSTEM_7Z`, compared with strict equality: `process.env.USE_SYSTEM_7Z === "true"`.

| Variable | Type | Default | Effective value | Effect |
| :--- | :--- | :--- | :--- | :--- |
| `USE_SYSTEM_7Z` | string | unset (`undefined`) | `"true"` | `path7z` returns `"7z"`; anything else returns the absolute path of the bundled binary |

- Evaluated once at module load (`export const path7z = getPath()`); changing `process.env` afterwards does not affect an already imported `path7z`.
- When it applies, `path7z` is a command name rather than an absolute path, so `PATH` must resolve `7z`; `path7x` is unaffected.

The `SZ_` variables used by `7x.sh` play no part in this check; see [7x.sh](#7xsh).

## Package Version

| `7z-bin` package version | `7-Zip` binaries version |
| :----------------------- | :----------------------- |
| 7z-bin@26.7.0 | 7-Zip@26.07 (2026-12-30) |
| 7z-bin@26.6.1            | 7-Zip@26.06 (2026-11-07) |
| 7z-bin@26.6.0            | 7-Zip@26.06 (2026-11-07) |
| 7z-bin@26.4.0            | 7-Zip@26.04 (2026-10-06) |
| 7z-bin@0.0.8             | 7-Zip@24.09 (2024-11-29) |
| 7z-bin@0.0.3             | 7-Zip@24.08 (2024-08-11) |
| 7z-bin@0.0.2             | 7-Zip@24.05 (2024-05-14) |

The changelogs of `7-Zip`, please refer to [7-Zip ChangeLog / History](https://www.7-zip.org/history.txt) and also [7-Zip](https://www.7-zip.org/) website.

## Differences between `7zz` and `7za`

These information are based on [7-Zip](https://www.7-zip.org/) website and `readme.txt` file in `7-Zip` distribution files.

### `7z.exe` / `7zz`

`7z.exe` (with `7z.dll` 7-Zip engine module) and `7zz` are the command line version of 7-Zip, having full features of 7-Zip.

Supported formats:

- Packing / unpacking: 7z, XZ, BZIP2, GZIP, TAR, ZIP and WIM.
- Unpacking only: APFS, AR, ARJ, Base64, CAB, CHM, CPIO, CramFS, DMG, EXT, FAT, GPT, HFS, IHEX, ISO, LZH, LZMA, MBR, MSI, NSIS, NTFS, QCOW2, RAR, RPM, SquashFS, UDF, UEFI, VDI, VHD, VHDX, VMDK, XAR, Z and ZSTD.

### `7za.exe` / `7za`

`7za.exe` and `7za` (a = alone) are standalone version of 7-Zip, supporting only 7z, xz, lzma, cab, zip, gzip, bzip2 and tar formats, and it doesn't use external modules.

Supported formats:

- Packing / unpacking: 7z, xz, ZIP, GZIP, BZIP2 and TAR
- Unpacking only: lzma, CAB, ZSTD.

## `path7z`

`path7z` is the absolute path of the executable shipped for the running platform, the counterpart of `path7za` in `7zip-bin`. The shared `sevenZip` instance spawns it.

```js
import { path7z, getPath, getBinDir, path7x } from "7z-bin";

path7z;      // …/node_modules/7z-bin/bin/win/x64/7z.exe
getPath();   // resolves again, so USE_SYSTEM_7Z is applied at call time
getBinDir(); // …/node_modules/7z-bin/bin
path7x;      // …/node_modules/7z-bin/dist/7x.sh
```

| `process.platform` | `process.arch` | `path7z` points at |
| :--- | :--- | :--- |
| `win32` | `x64`, `arm64`, `ia32`, `arm` | `bin/win/<arch>/7z.exe` |
| `darwin` | `x64`, `arm64` | `bin/mac/<arch>/7zz` |
| `linux` | `x64`, `arm64`, `ia32`, `arm` | `bin/linux/<arch>/7zzs` |

On Windows `7z.exe` loads `7z.dll` from its own directory, so the whole `bin/win/<arch>` folder has to be copied; the executable alone is not enough. On Linux the same directory holds two binaries: `7zzs`, which is statically linked, and `7zz`, which links against the system glibc and libstdc++. On macOS `7zz` is a single file.

The path is not checked against the filesystem. A platform the package does not ship, or a directory stripped by a bundler, fails when the process is spawned, with `ENOENT`.

`path7z` is computed once, when the module is imported, so setting `USE_SYSTEM_7Z` afterwards has no effect on it. `getPath()` reads `process.env` on every call and returns the bare command `7z` when `USE_SYSTEM_7Z === "true"`.

To use another binary — a system 7-Zip, a local build, the unpacked copy in a packaged Electron app — pass `createSevenZip({ binaryPath })`; see [Electron Usage](#electron-usage).

## Programmatic API

Besides `path7z`, the package ships a promise based wrapper around the bundled binary. It has no additional dependency and works in both the ESM and CJS entry points.

```js
import { sevenZip } from "7z-bin";

const result = await sevenZip.create("out.zip", ["src", "package.json"], {
  archiveType: "zip",
  compressionLevel: 9,
  onProgress: ({ percent }) => process.stdout.write(`${percent}% `),
});

const { entries } = await sevenZip.list("out.zip");
const tree = await sevenZip.listTree("out.zip");
await sevenZip.extract("out.zip", { outputDir: "dist", overwrite: "skip" });
const text = await sevenZip.readTextFile("out.zip", "package.json");
const raw = await sevenZip.cmd(["l", "-ba", "--", "out.zip"]);
```

`sevenZip` is a shared instance bound to `path7z`; `createSevenZip({ binaryPath })` returns an independent one. Both are `SevenZipWrapper` instances, and the class is exported, so it can be used as a type or with `instanceof`.

```js
import { createSevenZip, SevenZipPathError } from "7z-bin";

const custom = createSevenZip({ binaryPath: "/opt/7zip/7zz" }); // or wherever your 7-Zip lives

try {
  await custom.list("missing.7z"); // archive does not exist
} catch (error) {
  if (error instanceof SevenZipPathError) console.error(error.path); // "missing.7z"
}
```

| Method | 7-Zip command | Notes |
| :--- | :--- | :--- |
| `create(archive, files, options)` | `a` after removing the target | Full rebuild: the result only holds `files`. `ifExists: "fail"` (default) refuses to overwrite, `"replace"` deletes the archive first |
| `add(archive, files, options)` | `a` | Incremental: adds and updates entries, entries not passed again are kept |
| `update(archive, files, options)` | `u` | Rewrites only the entries whose modification time is newer than the archived copy; creates the archive when it does not exist. `deleteMissing: true` adds `-uq0` |
| `addFromStream(archive, input, options)` | `a -si<name>` | Packs one entry from a `Readable`, `Buffer` or string, named by `entryName` |
| `createFromStream(archive, input, options)` | `a -si<name>` | Same, but rebuilds the archive first |
| `move(files, archive, options)` | `a -sdel` | Packs the files and deletes them from disk |
| `extract(archive, options)` | `x` / `e` | `outputDir`, `files`, `exclude`, `overwrite`, `preservePaths` |
| `extractExact(archive, files, outputDir)` | `x -i@list` | Exact names only, no wildcards, no recursion |
| `list` / `listTree` | `l -slt` | Raw entries / normalized tree with `/` separators |
| `test(archive)` | `t` | Verifies archive integrity |
| `remove(archive, files)` | `d` | Deletes entries from inside the archive |
| `rename(archive, pairs)` | `rn` | `pairs` is `[source, destination][]` |
| `hash(files, algorithm)` | `h` | `CRC32`, `CRC64`, `SHA1` or `SHA256` |
| `extractToStream` / `extractToBuffer` / `readFile` / `readTextFile` | `x -so` | Read one entry without touching the disk |
| `cmd(args, options)` | any | Escape hatch: `args` goes to the binary verbatim, nothing is validated or parsed |

`create` / `add` / `update` / `move` share the same compression options: `archiveType`, `compressionLevel`, `compressionMethod`, `encryptFileNames`, `recursive`, `solid`, `threads`, `exclude` and `volumeSize`.

Behaviour worth knowing:

- `add` is incremental and never removes entries, so files deleted from disk stay in the archive as orphans. Use `create` when the archive should mirror the file list exactly.
- `list` reports `path` with `/` separators on every platform, so a listing is identical on Windows and Unix; the raw string 7-Zip printed is kept in `properties.Path`.
- `update` compares modification times only, so a file with changed content but an older timestamp is skipped; pass it to `add` to force the write. `deleteMissing: true` drops entries that vanished from disk, but only for names matched by the input patterns — entries outside the selection are reported as "in archive, not matched" and stay.
- `overwrite` defaults to `"overwrite"` (`-aoa`), so extraction replaces existing files without asking. Pass `"skip"`, `"rename"` or `"rename-existing"` when that matters.
- `recursive` defaults to `false` and only then adds `-r`, matching the bare 7-Zip command line for wildcard inputs.
- `volumeSize` (`-v`) changes the output name: `archive.7z` becomes `archive.7z.001`, `archive.7z.002`, … and no plain archive is written.
- Progress ticks are only collected when `onProgress` is set; otherwise `stdout` stays free of `-bsp1` progress lines.
- Exit code 1 (non-fatal warnings) resolves the promise and is reported through `onWarning`, defaulting to `process.emitWarning`.
- `password`, `timeout`, `cwd` and `signal` work on every method. The password is passed as `-p` on the command line, so it is visible in the process list.
- `cmd` is the raw escape hatch (`i`, `b`, `-u` rules, `-sfx`, `-v`…). It validates nothing and parses nothing, so the argument vector is yours; put `--` before names that may start with `-`. It injects `-sccUTF-8` right after the verb unless you pass your own `-scc` switch, adds `-bsp1` when `onProgress` is set, and writes `options.input` to stdin for `-si`.
- Failures reject with `SevenZipError`, `SevenZipTimeoutError` or `SevenZipPathError`; each carries the `result` (`command`, `args`, `exitCode`, `stdout`, `stderr`) when a process ran.

## Migrating from 7zip-bin

This repository is forked from [`7zip-bin`](https://github.com/develar/7zip-bin), but the two packages do not ship the same binary: `7zip-bin` contains the standalone `7za`, while this package contains the full featured `7z` / `7zz`. It is larger (about 36 MB unpacked for all platforms, against about 12 MB for `7zip-bin`), but supports more formats and features.

Migration only requires changing the dependency name and the import name; call sites stay the same:

```diff
- const { path7za } = require("7zip-bin")
+ const { path7z } = require("7z-bin")
```

Names and environment variables:

| `7zip-bin` | `7z-bin` | Notes |
| :--- | :--- | :--- |
| `path7za` | `path7z` | only the new name is exported, no alias is kept |
| `path7x` | `path7x` | unchanged, still points at `7x.sh` |
| `USE_SYSTEM_7ZA` | `USE_SYSTEM_7Z` | use the system `7z` from `PATH` |
| `SZA_PATH` | `SZ_PATH` | the 7-Zip program `7x.sh` runs |
| `SZA_ARCHIVE_TYPE` | `SZ_ARCHIVE_TYPE` | defaults to `xz` |
| `SZA_COMPRESSION_LEVEL` | `SZ_COMPRESSION_LEVEL` | defaults to `9` |

### 7x.sh

`7x.sh` is a script file inherited from `7zip-bin` that uses 7-Zip as a pipe filter: no intermediate file, stdin in, stdout out. Without arguments it compresses stdin (xz by default); with `-d` it decompresses stdin to stdout. It is an early leftover from `7zip-bin`, kept only for compatibility, and is not recommended.

```bash
# compress: directory → tar stream → xz stream
tar -cf - ./app | SZ_PATH=/abs/path/to/7zz ./node_modules/7z-bin/dist/7x.sh > app.tar.xz

# decompress: xz stream → tar stream → directory
SZ_PATH=/abs/path/to/7zz ./node_modules/7z-bin/dist/7x.sh -d < app.tar.xz | tar -xf -
```

It reads three environment variables:

| Variable | Default | Effect |
| :--- | :--- | :--- |
| `SZ_PATH` | `7z` | the 7-Zip program to run; an absolute path is recommended, because it does not fall back to this package's `path7z` |
| `SZ_ARCHIVE_TYPE` | `xz` | output container type, passed as `-t` |
| `SZ_COMPRESSION_LEVEL` | `9` | compression level, passed as `-mx` |

These three variables only affect `7x.sh` and have no effect on archives created by calling `path7z` directly — pass `-mx` yourself in that case.

The script runs only on Unix-like systems (bash required), recognizes only `-d` as a switch, and discards stderr, so a failure is visible only through the exit code. The source is `src/7x.sh`; it is copied to `dist/7x.sh` at build time and exported as `path7x`.

## Electron Usage

Two things need attention in a packaged app. `bin/` lives inside `app.asar`, which `child_process.spawn` cannot execute, and the package carries every platform — 36 MB unpacked, of which one application needs a few megabytes.

### Unpack `bin/` from the asar

Electron patches `fs`, so `existsSync` reports the binary as present even inside the archive, but spawning it fails with `ENOENT`. In electron-builder, in `electron-builder.json` or the `build` field of `package.json`:

```json
{
  "asar": {
    "unpack": "**/node_modules/7z-bin/bin/**"
  }
}
```

`asarUnpack` is the same setting up to v26; from v27 only `asar.unpack` is read. In electron-forge, in `forge.config.js`:

```js
module.exports = {
  packagerConfig: {
    asar: { unpack: "**/node_modules/7z-bin/bin/**" },
  },
};
```

`@electron-forge/plugin-auto-unpack-natives` does not help here, because it unpacks `.node` addons only.

### Resolve the path at runtime

`getPath()` and `path7z` are evaluated when the module is imported, relative to `dist/index.mjs`. In a packaged app that file sits at `…/resources/app.asar/node_modules/7z-bin/dist/index.mjs`, so the resolved binary path points inside the archive. Resolve it once at startup:

```ts
import { app } from "electron";
import { existsSync } from "node:fs";
import { join, relative } from "node:path";
import { createSevenZip, getPath } from "7z-bin";

const BINARY = process.platform === "win32" ? "7z.exe" : process.platform === "darwin" ? "7zz" : "7zzs";

function binaryPath(): string {
  // Layout produced by the extraResources recipe below.
  const inResources = join(process.resourcesPath, "7z-bin", BINARY);
  if (app.isPackaged && existsSync(inResources)) return inResources;

  // asar.unpack: …/app.asar/node_modules/… -> …/app.asar.unpacked/node_modules/…
  const resolved = getPath();
  const appPath = app.getAppPath();
  if (!appPath.endsWith(".asar")) return resolved;
  return join(`${appPath}.unpacked`, relative(appPath, resolved));
}

export const sevenZip = createSevenZip({ binaryPath: binaryPath() });
```

`sevenZip` and `path7z` are bound when the module is imported and cannot be repointed, so a dedicated instance is needed. Every method spawns a process, so run the wrapper in the main process or a utility process and pass results to renderers over IPC; a sandboxed renderer has no `child_process`.

### Ship only the target platform

With `asar.unpack` every platform is packaged and unpacked, which works everywhere and costs the full 36 MB. To ship one directory, copy it outside the archive with `extraResources`, which expands `${os}` and `${arch}`:

```json
{
  "files": [
    "dist/**/*",
    "package.json",
    "!node_modules/7z-bin/bin${/*}"
  ],
  "extraResources": [
    { "from": "node_modules/7z-bin/bin/${os}/${arch}", "to": "7z-bin" }
  ]
}
```

`${os}` expands to `mac`, `linux` or `win`, exactly the directory names, and `${arch}` is the architecture being built rather than the one of the build machine, so cross-compiling picks the right directory. The binary lands in `resources/7z-bin`, outside the archive, which is the first path checked by the resolver above.

Only negations reach dependency files. electron-builder copies production dependencies with `**/*` plus the `!` patterns from `files`, and ignores positive `node_modules/...` patterns for them. The frequent pair `!node_modules/x/bin/**` followed by `node_modules/x/bin/${os}/${arch}/**` therefore removes the binaries instead of trimming them; the build succeeds and the first archive operation fails.

| Build target | Directory to keep | Note |
| :--- | :--- | :--- |
| Windows x64 / arm64 / ia32 | `bin/win/<arch>` | `7z.exe` together with the `7z.dll` next to it |
| macOS x64 / arm64 | `bin/mac/<arch>` | `7zz` |
| macOS universal | `bin/mac/x64` and `bin/mac/arm64` | `${arch}` is `universal`, which names no directory, so `extraResources` copies nothing; use `asar.unpack` or two entries |
| Linux x64 / arm64 | `bin/linux/<arch>` | `7zzs` |
| Linux 32-bit ARM | `bin/linux/arm` | `${arch}` expands to `armv7l`; write `arm` literally |

electron-forge has no macros in `packagerConfig`, so the tree has to be pruned in a hook. `packageAfterCopy` runs inside Electron Packager's `afterCopy` and therefore before the asar is written:

```js
const { readdir, rm } = require("node:fs/promises");
const { join } = require("node:path");

const DIRECTORY = { win32: "win", darwin: "mac", linux: "linux" };

module.exports = {
  packagerConfig: {
    asar: { unpack: "**/node_modules/7z-bin/bin/**" },
  },
  hooks: {
    packageAfterCopy: async (_config, buildPath, _version, platform, arch) => {
      const bin = join(buildPath, "node_modules", "7z-bin", "bin");
      const keepOs = DIRECTORY[platform];
      const keepArch = arch === "armv7l" ? "arm" : arch;
      for (const entry of await readdir(bin)) {
        if (entry !== keepOs && entry !== "version.json") {
          await rm(join(bin, entry), { recursive: true, force: true });
        }
      }
      for (const entry of await readdir(join(bin, keepOs))) {
        if (entry !== keepArch) {
          await rm(join(bin, keepOs, entry), { recursive: true, force: true });
        }
      }
    },
  },
};
```

Trimming is optional. Shipping every platform is correct and keeps the build configuration unchanged when the target architecture changes; it only makes the package larger.

## Automated binary updates

The **Update 7-Zip binaries** GitHub Actions workflow runs daily at 00:00 UTC and can also be started manually from the Actions tab. It always checks out the default branch and creates or updates a single `automation/update-7zip` pull request; it never pushes updates directly to the default branch.

The workflow uses Node.js 26 and Ubuntu archive tools to retrieve the latest stable release from [ip7z/7zip](https://github.com/ip7z/7zip/releases). All ten Windows, macOS and Linux architecture targets must be present, and every platform archive in the release must be claimed by a target: an unrecognized architecture archive fails the run instead of being silently ignored. Since 7-Zip 26.06 macOS is published as two archives, Apple Silicon (`7zNNNN-mac.tar.xz`) and Intel (`7zNNNN-mac-x64.tar.xz`), and each one is installed into its own architecture folder. Older releases that ship a single universal `7zNNNN-mac.tar.xz` are still supported: both macOS folders receive that same archive. That reuse is limited to releases before 26.06, where the name really was universal; a 26.06 or later release without the Intel archive fails the run instead of installing the Apple Silicon build for Intel users. Each archive's size and upstream SHA-256 digest (when provided) are checked, and all mapped binaries and License.txt files must be nonempty regular files before any repository files are updated. History.txt and readme.txt are not extracted or retained; previously installed copies are removed. Archives still need to be downloaded in full. Dates in the version metadata and table are GitHub Release publication dates, not necessarily the upstream software's release dates.

The updater compares file contents, restores Unix executable permissions and records asset/file SHA-256 hashes in `bin/version.json`. Every run revalidates the assets and repairs incomplete installations, even for an unchanged version. Because `releases/latest` is ordered by publication time rather than by version, a release older than the one recorded in `bin/version.json` is rejected. Start the workflow manually with the **force** input ticked (or run `node scripts/update-bin.mjs --force` locally) to skip that comparison entirely: the recorded version is then not read at all, so a deliberate rollback and a corrupt `bin/version.json` both go through. Forcing bypasses only the version check — asset sizes, upstream digests and extracted files are still validated. The workflow rebuilds `dist` and checks the Linux x64 binary and both package entry points before creating the PR. It synchronizes package.json and the README package version with the upstream version: `26.04` becomes `26.4.0` (the two upstream components become semver major/minor and patch starts at zero). The README version table prepends each new package version while retaining all historical rows; rerunning an existing version does not add a duplicate row. `README.md` and `README.zh-CN.md` are both updated; the translated file is only written when it exists. The package.json change is included in the update PR. It does not publish to npm; publish the package separately after reviewing and merging the update. A release that only ships fixes can take a patch version on the same line — `26.6.1` still bundles `26.06` — and both publish scripts accept any patch number while rejecting a different major or minor. The patch number belongs to the package, so the updater preserves it: as long as the bundled release stays on the same line, `package.json` is left at `26.6.1` and no pull request is created for an unchanged bundle. Only a different upstream release line resets the patch to zero.

Run updater unit tests with `node --test scripts/update-bin.test.mjs`. The updater itself is intended for this Ubuntu workflow and requires `tar`, xz support and a 7-Zip extractor. The workflow detects `7zz` or `7z` after installation and passes its absolute path through `SEVEN_ZIP`; the script otherwise defaults to `7zz`.

## License

This repository is licensed under the [MIT License](LICENSE).

This repository is based on [7zip-bin](https://github.com/develar/7zip-bin), also licensed under the [MIT License](https://github.com/develar/7zip-bin/blob/master/LICENSE.txt).

This repository contains 7-Zip binaries from [7-Zip](https://www.7-zip.org/), licensed under [7-Zip License for use and distribution](https://www.7-zip.org/license.txt).
