# 7z-bin ![NPM Version](https://img.shields.io/npm/v/7z-bin?link=https%3A%2F%2Fwww.npmjs.com%2Fpackage%2F7z-bin)

[English](./README.md) | 简体中文

7z-bin 提供全功能的 7-Zip 预编译二进制，即 `7z.exe` 与 `7zz`。

由于本包会包含 `7z.exe`、`7z.dll` 和 `7zz`，它的体积会比其他只包含 `7za` 的包更大。使用前请先阅读下方的 [7zz 与 7za 的区别](#7zz-与-7za-的区别)一节，再决定是选用本包，或是选用 [`7zip-bin`](https://github.com/develar/7zip-bin) 这类仅包含较小体积 `7za` 二进制的包。

## 环境变量

包本身只读取 `USE_SYSTEM_7Z`，判定为严格相等比较：`process.env.USE_SYSTEM_7Z === "true"`。

| 变量 | 类型 | 默认值 | 生效值 | 作用 |
| :--- | :--- | :--- | :--- | :--- |
| `USE_SYSTEM_7Z` | string | 未设置（`undefined`） | `"true"` | `path7z` 返回 `"7z"`；其余情况返回包内二进制的绝对路径 |

- 只在模块加载时求值一次（`export const path7z = getPath()`），之后修改 `process.env` 不影响已导入的 `path7z`。
- 生效时 `path7z` 是命令名而非绝对路径，需要 `PATH` 能解析到 `7z`；`path7x` 不受影响。

`7x.sh` 使用的 `SZ_` 变量不参与上述判断，见 [7x.sh](#7xsh)。

## 包版本

| `7z-bin` 包版本 | `7-Zip` 二进制版本 |
| :--- | :--- |
| 7z-bin@26.7.0 | 7-Zip@26.07 (2026-12-30) |
| 7z-bin@26.6.1 | 7-Zip@26.06 (2026-11-07) |
| 7z-bin@26.6.0 | 7-Zip@26.06 (2026-11-07) |
| 7z-bin@26.4.0 | 7-Zip@26.04 (2026-10-06) |
| 7z-bin@0.0.8 | 7-Zip@24.09 (2024-11-29) |
| 7z-bin@0.0.3 | 7-Zip@24.08 (2024-08-11) |
| 7z-bin@0.0.2 | 7-Zip@24.05 (2024-05-14) |

`7-Zip` 的更新日志请参阅 [7-Zip ChangeLog / History](https://www.7-zip.org/history.txt) 以及 [7-Zip](https://www.7-zip.org/) 官网。

## 7zz 与 7za 的区别

以下信息基于 [7-Zip](https://www.7-zip.org/) 官网以及 `7-Zip` 发行包内的 `readme.txt` 文件。

### `7z.exe` / `7zz`

`7z.exe`（配合 7-Zip 引擎模块 `7z.dll`）与 `7zz` 是 7-Zip 的命令行版本，具备 7-Zip 的全部功能。

支持的格式：

- 压缩 / 解压：7z、XZ、BZIP2、GZIP、TAR、ZIP 和 WIM。
- 仅解压：APFS、AR、ARJ、Base64、CAB、CHM、CPIO、CramFS、DMG、EXT、FAT、GPT、HFS、IHEX、ISO、LZH、LZMA、MBR、MSI、NSIS、NTFS、QCOW2、RAR、RPM、SquashFS、UDF、UEFI、VDI、VHD、VHDX、VMDK、XAR、Z 和 ZSTD。

### `7za.exe` / `7za`

`7za.exe` 与 `7za`（a = alone，独立版）是 7-Zip 的独立版本，仅支持 7z、xz、lzma、cab、zip、gzip、bzip2 和 tar 格式，且不使用外部模块。

支持的格式：

- 压缩 / 解压：7z、xz、ZIP、GZIP、BZIP2 和 TAR
- 仅解压：lzma、CAB、ZSTD。

## `path7z`

`path7z` 是随包发布的、当前平台二进制的绝对路径，对应 `7zip-bin` 的 `path7za`。共享的 `sevenZip` 实例用它启动进程。

```js
import { path7z, getPath, getBinDir, path7x } from "7z-bin";

path7z;      // …/node_modules/7z-bin/bin/win/x64/7z.exe
getPath();   // 重新解析，调用时才会应用 USE_SYSTEM_7Z
getBinDir(); // …/node_modules/7z-bin/bin
path7x;      // …/node_modules/7z-bin/dist/7x.sh
```

| `process.platform` | `process.arch` | `path7z` 指向 |
| :--- | :--- | :--- |
| `win32` | `x64`、`arm64`、`ia32`、`arm` | `bin/win/<arch>/7z.exe` |
| `darwin` | `x64`、`arm64` | `bin/mac/<arch>/7zz` |
| `linux` | `x64`、`arm64`、`ia32`、`arm` | `bin/linux/<arch>/7zzs` |

要换用其他二进制（系统 7-Zip、本地编译的版本、Electron 打包后解压出来的副本），使用 `createSevenZip({ binaryPath })`，详见 [在 Electron 中使用](#在-electron-中使用)。

## 编程接口

除 `path7z` 之外，包内还提供一层基于 Promise 的封装，直接调用包内二进制。它不引入额外依赖，ESM 与 CJS 入口都可用。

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

`sevenZip` 是绑定到 `path7z` 的共享实例；`createSevenZip({ binaryPath })` 返回独立实例。两者都是 `SevenZipWrapper` 实例，该类已导出，可直接当作类型使用，也可以配合 `instanceof`。

```js
import { createSevenZip, SevenZipPathError } from "7z-bin";

const custom = createSevenZip({ binaryPath: "/opt/7zip/7zz" }); // 或指向你自己的 7-Zip

try {
  await custom.list("missing.7z"); // 归档不存在
} catch (error) {
  if (error instanceof SevenZipPathError) console.error(error.path); // "missing.7z"
}
```

| 方法 | 对应的 7-Zip 命令 | 说明 |
| :--- | :--- | :--- |
| `create(archive, files, options)` | 先删目标再 `a` | 全量重建：结果只含本次传入的文件。`ifExists` 默认 `"fail"`，传 `"replace"` 才会先删除旧归档 |
| `add(archive, files, options)` | `a` | 增量：添加与更新条目，本次没传的旧条目保留 |
| `update(archive, files, options)` | `u` | 只重写修改时间比归档内副本更新的条目；归档不存在时会自动创建。传 `deleteMissing: true` 会加 `-uq0` |
| `addFromStream(archive, input, options)` | `a -si<name>` | 从 `Readable` / `Buffer` / 字符串写入单个条目，名字由 `entryName` 指定 |
| `createFromStream(archive, input, options)` | `a -si<name>` | 同上，但先重建归档 |
| `move(files, archive, options)` | `a -sdel` | 打包后删除源文件 |
| `extract(archive, options)` | `x` / `e` | `outputDir`、`files`、`exclude`、`overwrite`、`preservePaths` |
| `extractExact(archive, files, outputDir)` | `x -i@list` | 仅按精确名称解压，不走通配符、不递归 |
| `list` / `listTree` | `l -slt` | 原始条目 / 以 `/` 归一化的目录树 |
| `test(archive)` | `t` | 校验归档完整性 |
| `remove(archive, files)` | `d` | 删除归档内的条目 |
| `rename(archive, pairs)` | `rn` | `pairs` 为 `[源名称, 目标名称][]` |
| `hash(files, algorithm)` | `h` | `CRC32`、`CRC64`、`SHA1` 或 `SHA256` |
| `extractToStream` / `extractToBuffer` / `readFile` / `readTextFile` | `x -so` | 读取单个条目，不落盘 |
| `cmd(args, options)` | 任意 | 逃生通道：`args` 原样交给二进制，不做校验、不解析输出 |

`create` / `add` / `update` / `move` 共用压缩选项：`archiveType`、`compressionLevel`、`compressionMethod`、`encryptFileNames`、`recursive`、`solid`、`threads`、`exclude`、`volumeSize`。

需要注意的行为：

- `add` 是增量语义，不会删除归档中已有的条目；磁盘上已经删掉的文件会作为孤儿留在归档里。要求归档与文件列表完全一致时用 `create`。
- `list` 返回的 `path` 在所有平台都用 `/` 分隔，Windows 与 Unix 上的列表结果完全一致；7-Zip 打印的原始字符串保留在 `properties.Path` 里。
- `update` 只比较修改时间，所以内容变了但时间戳更旧的文件会被跳过；这种情况改用 `add` 强制写入。`deleteMissing: true` 会删除磁盘上已消失的条目，但只对输入模式匹配到的名字生效——选择范围之外的条目会被判为「在归档中但未匹配」而保留。
- `overwrite` 默认是 `"overwrite"`（`-aoa`），解压会直接覆盖同名文件；需要保护现场时传 `"skip"`、`"rename"` 或 `"rename-existing"`。
- `recursive` 默认 `false`，只有显式传 `true` 才会加 `-r`，与 7-Zip 命令行对通配符输入的默认行为一致。
- `volumeSize`（`-v`）会改变输出文件名：`archive.7z` 变成 `archive.7z.001`、`archive.7z.002`……且不会生成单个完整归档。
- 只有传了 `onProgress` 才会加 `-bsp1` 收集进度；否则 `stdout` 里不会混入进度行。
- 退出码 1（非致命警告）不会 reject，而是通过 `onWarning` 上报，未提供时回落到 `process.emitWarning`。
- 每个方法都支持 `password`、`timeout`、`cwd` 和 `signal`。密码以 `-p` 参数传递，进程列表中可见。
- `cmd` 是底层逃生通道（`i`、`b`、`-u` 规则、`-sfx`、`-v` 等）。它不做任何校验、不解析输出，参数向量由调用方负责；名字可能以 `-` 开头时记得加 `--`。它会在动词后注入 `-sccUTF-8`（除非你自己传了 `-scc` 开关）、在传了 `onProgress` 时加 `-bsp1`，并把 `options.input` 写入 stdin 供 `-si` 使用。
- 失败时 reject `SevenZipError`、`SevenZipTimeoutError` 或 `SevenZipPathError`；真正执行过进程的会带上 `result`（`command`、`args`、`exitCode`、`stdout`、`stderr`）。

## 从 7zip-bin 迁移

本仓库 fork 自 [`7zip-bin`](https://github.com/develar/7zip-bin)，但两者打包的二进制不同：`7zip-bin` 是独立版 `7za`，本包是全功能 `7z` / `7zz`。体积更大（解压后全平台约 36 MB，`7zip-bin` 约 12 MB），但支持更多格式和功能。

迁移时更换依赖名和导入名即可，调用方式不变：

```diff
- const { path7za } = require("7zip-bin")
+ const { path7z } = require("7z-bin")
```

名称与环境变量的对应关系：

| `7zip-bin` | `7z-bin` | 备注 |
| :--- | :--- | :--- |
| `path7za` | `path7z` | 仅提供新名称，未保留旧别名 |
| `path7x` | `path7x` | 同名，仍指向 `7x.sh` |
| `USE_SYSTEM_7ZA` | `USE_SYSTEM_7Z` | 改用 `PATH` 中的系统 `7z` |
| `SZA_PATH` | `SZ_PATH` | `7x.sh` 调用的 7-Zip 程序 |
| `SZA_ARCHIVE_TYPE` | `SZ_ARCHIVE_TYPE` | 默认 `xz` |
| `SZA_COMPRESSION_LEVEL` | `SZ_COMPRESSION_LEVEL` | 默认 `9` |

### 7x.sh

`7x.sh` 是一个从 `7zip-bin` 继承而来的脚本文件，其将 7-Zip 作为管道过滤器使用：不落中间文件，stdin 进、stdout 出。不带参数时压缩 stdin（默认 xz），带 `-d` 时把 stdin 解压到 stdout。该文件是 `7zip-bin` 的早期遗留产物，仅作保留，不建议使用。

```bash
# 压缩：目录 → tar 流 → xz 流
tar -cf - ./app | SZ_PATH=/abs/path/to/7zz ./node_modules/7z-bin/dist/7x.sh > app.tar.xz

# 解压：xz 流 → tar 流 → 目录
SZ_PATH=/abs/path/to/7zz ./node_modules/7z-bin/dist/7x.sh -d < app.tar.xz | tar -xf -
```

它读取三个环境变量：

| 变量 | 默认值 | 作用 |
| :--- | :--- | :--- |
| `SZ_PATH` | `7z` | 实际调用的 7-Zip 程序，建议传绝对路径；不会自动取本包的 `path7z` |
| `SZ_ARCHIVE_TYPE` | `xz` | 输出容器类型，作为 `-t` 参数传入 |
| `SZ_COMPRESSION_LEVEL` | `9` | 压缩级别，作为 `-mx` 参数传入 |

这三个变量只影响 `7x.sh`，对直接调用 `path7z` 创建的归档没有任何作用——想改压缩级别，需要在调用 `path7z` 时自己传 `-mx`。

脚本只在类 Unix 环境可用（需要 bash），只识别 `-d` 一个开关，且 stderr 被丢弃、失败只能看退出码。源码在 `src/7x.sh`，构建时复制到 `dist/7x.sh`，由 `path7x` 导出。

## 在 Electron 中使用

打包后有两处需要处理：`bin/` 位于 `app.asar` 内部，`child_process.spawn` 无法执行它；包里带着全部平台，解包后 36 MB，而一个应用只需要其中几 MB。

### 从 asar 中解包 `bin/`

Electron 会接管 `fs`，所以 `existsSync` 即使指向归档内部也返回 `true`，但启动进程会以 `ENOENT` 失败。electron-builder 在 `electron-builder.json` 或 `package.json` 的 `build` 字段中配置：

```json
{
  "asar": {
    "unpack": "**/node_modules/7z-bin/bin/**"
  }
}
```

v26 及之前用 `asarUnpack` 效果相同，v27 起只读 `asar.unpack`。electron-forge 在 `forge.config.js` 中配置：

```js
module.exports = {
  packagerConfig: {
    asar: { unpack: "**/node_modules/7z-bin/bin/**" },
  },
};
```

`@electron-forge/plugin-auto-unpack-natives` 处理不了这种情况，它只解包 `.node` 原生模块。

### 运行时重定向路径

`getPath()` 与 `path7z` 在模块被导入时求值，基准是 `dist/index.mjs` 所在位置。打包后这个文件在 `…/resources/app.asar/node_modules/7z-bin/dist/index.mjs`，算出来的二进制路径落在归档内部。启动时解析一次即可：

```ts
import { app } from "electron";
import { existsSync } from "node:fs";
import { join, relative } from "node:path";
import { createSevenZip, getPath } from "7z-bin";

const BINARY = process.platform === "win32" ? "7z.exe" : process.platform === "darwin" ? "7zz" : "7zzs";

function binaryPath(): string {
  // 下面 extraResources 方案产生的目录结构。
  const inResources = join(process.resourcesPath, "7z-bin", BINARY);
  if (app.isPackaged && existsSync(inResources)) return inResources;

  // asar.unpack：…/app.asar/node_modules/… → …/app.asar.unpacked/node_modules/…
  const resolved = getPath();
  const appPath = app.getAppPath();
  if (!appPath.endsWith(".asar")) return resolved;
  return join(`${appPath}.unpacked`, relative(appPath, resolved));
}

export const sevenZip = createSevenZip({ binaryPath: binaryPath() });
```

`sevenZip` 与 `path7z` 在导入时就已绑定，无法改指向，所以需要一个独立实例。每个方法都会启动子进程，应在主进程或 utility process 中调用，再把结果通过 IPC 交给渲染进程；沙箱中的渲染进程没有 `child_process`。

### 只打包目标平台

用 `asar.unpack` 会把所有平台都打进包并解包，任何目标都能跑，代价是完整的 36 MB。只想带一个目录，就用 `extraResources` 把它放到归档之外，该字段支持 `${os}` 与 `${arch}`：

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

`${os}` 展开为 `mac`、`linux` 或 `win`，正好就是目录名；`${arch}` 是目标架构而非构建机架构，交叉编译时也能选中正确目录。二进制最终落在 `resources/7z-bin`，位于归档之外，上面那段解析代码会优先取这里。

对依赖文件只有排除模式有效。electron-builder 复制生产依赖时使用 `**/*` 加上 `files` 里以 `!` 开头的模式，正向的 `node_modules/...` 模式对它们不起作用。因此常见的「先 `!node_modules/x/bin/**` 再 `node_modules/x/bin/${os}/${arch}/**`」写法会把二进制删掉而不是裁剪，构建照样成功，第一次压缩或解压才报错。

| 构建目标 | 保留目录 | 说明 |
| :--- | :--- | :--- |
| Windows x64 / arm64 / ia32 | `bin/win/<arch>` | `7z.exe` 连同旁边的 `7z.dll` |
| macOS x64 / arm64 | `bin/mac/<arch>` | `7zz` |
| macOS universal | `bin/mac/x64` 与 `bin/mac/arm64` | 此时 `${arch}` 是 `universal`，不对应任何目录，`extraResources` 复制不到东西；改用 `asar.unpack` 或写两条记录 |
| Linux x64 / arm64 | `bin/linux/<arch>` | `7zzs` |
| Linux 32 位 ARM | `bin/linux/arm` | `${arch}` 展开为 `armv7l`，这里要字面写 `arm` |

electron-forge 的 `packagerConfig` 不支持宏，只能在钩子里裁剪。`packageAfterCopy` 在 Electron Packager 的 `afterCopy` 阶段执行，早于 asar 生成：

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

裁剪是可选的。全平台一起打包同样正确，而且目标架构变化时不用改构建配置，代价只是包更大。

## 二进制自动更新

**Update 7-Zip binaries** 这个 GitHub Actions 工作流每天 UTC 00:00 运行，也可以在 Actions 页面手动触发。它总是检出默认分支，并创建或更新唯一的 `automation/update-7zip` 拉取请求，从不直接向默认分支推送。

工作流使用 Node.js 26 与 Ubuntu 的归档工具，从 [ip7z/7zip](https://github.com/ip7z/7zip/releases) 获取最新的稳定版本。十个 Windows、macOS 和 Linux 架构目标必须齐全，并且发行版中的每个平台归档都必须被某个目标认领：一旦出现无法识别的架构归档，工作流会直接失败，而不是静默忽略。自 7-Zip 26.06 起，macOS 拆分为 Apple Silicon（`7zNNNN-mac.tar.xz`）与 Intel（`7zNNNN-mac-x64.tar.xz`）两个归档，各自安装到对应的架构目录；对于只提供单个通用 `7zNNNN-mac.tar.xz` 的旧版本，仍会把同一份归档放入两个 macOS 目录。这种复用仅限 26.06 之前的版本：26.06 及以后的发行版如果缺少 Intel 归档，工作流会直接失败，而不会把 Apple Silicon 的二进制装给 Intel 用户。每个归档的大小与上游 SHA-256 摘要（若提供）都会被校验，所有被映射的二进制和 License.txt 必须是非空常规文件，之后才会改动仓库内的任何文件。History.txt 与 readme.txt 不会被解压或保留，已安装的旧副本会被删除。归档仍然需要完整下载。版本元数据与表格中的日期是 GitHub Release 的发布时间，不一定是上游软件的发布日。

更新脚本会比对文件内容、恢复 Unix 可执行权限，并把归档与文件的 SHA-256 记录到 `bin/version.json`。每次运行都会重新校验归档并修复不完整的安装，即使版本没有变化。由于 `releases/latest` 按发布时间而非版本号排序，如果上游返回的发行版低于 `bin/version.json` 记录的版本，脚本会拒绝执行。在 Actions 页面手动触发并勾选 **force** 输入（或在本地运行 `node scripts/update-bin.mjs --force`）即可完全跳过这项比较：此时脚本根本不读取已记录的版本，因此主动回退版本、以及 `bin/version.json` 损坏两种情况都能继续执行。force 只跳过版本检查，归档大小、上游摘要与解压出的文件仍然照常校验。工作流会在创建 PR 前重新构建 `dist`，并检查 Linux x64 二进制与两个包入口。它还会把 package.json 与 README 中的包版本同步为上游版本：`26.04` 变为 `26.4.0`（上游版本的两段分别作为 semver 的 major/minor，patch 从 0 开始）。README 版本表会在最前面插入新的包版本并保留全部历史记录；重复运行同一版本不会产生重复行。`README.md` 与 `README.zh-CN.md` 会一起更新，翻译文件仅在存在时才写入。package.json 的改动也会包含在更新 PR 中。该工作流不会发布到 npm；请在审阅并合并更新后单独发布。只发修复、不换二进制时，可以在同一条版本线上递增补丁号（`26.6.1` 仍然随包 `26.06`）；两个发布脚本只校验 major 与 minor 是否与随包版本一致，补丁号不限。补丁号属于包本身，更新脚本会保留它：只要随包的发行版还在同一条版本线上，`package.json` 就保持 `26.6.1` 不动；二进制没有变化时也不会产生 PR。只有上游换到新的版本线，补丁号才重置为 0。

运行更新脚本的单元测试：`node --test scripts/update-bin.test.mjs`。更新脚本面向上述 Ubuntu 工作流，需要 `tar`、xz 支持以及一个 7-Zip 解压器。工作流会在安装后检测 `7zz` 或 `7z`，并通过 `SEVEN_ZIP` 传入其绝对路径；脚本自身默认使用 `7zz`。

## 许可证

本仓库基于 [MIT License](LICENSE) 授权。

本仓库参考自 [7zip-bin](https://github.com/develar/7zip-bin)，同样基于 [MIT License](https://github.com/develar/7zip-bin/blob/master/LICENSE.txt) 授权。

本仓库包含来自 [7-Zip](https://www.7-zip.org/) 的 7-Zip 二进制，其授权为 [7-Zip License for use and distribution](https://www.7-zip.org/license.txt)。
