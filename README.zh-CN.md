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

## 7x.sh

`7x.sh` 是一个从 `7zip-bin` 继承而来的脚本文件，其将 7-Zip 作为管道过滤器使用：不落中间文件，stdin 进、stdout 出。不带参数时压缩 stdin（默认 xz），带 `-d` 时把 stdin 解压到 stdout。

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

## 二进制自动更新

**Update 7-Zip binaries** 这个 GitHub Actions 工作流每天 UTC 00:00 运行，也可以在 Actions 页面手动触发。它总是检出默认分支，并创建或更新唯一的 `automation/update-7zip` 拉取请求，从不直接向默认分支推送。

工作流使用 Node.js 24 与 Ubuntu 的归档工具，从 [ip7z/7zip](https://github.com/ip7z/7zip/releases) 获取最新的稳定版本。十个 Windows、macOS 和 Linux 架构目标必须齐全，并且发行版中的每个平台归档都必须被某个目标认领：一旦出现无法识别的架构归档，工作流会直接失败，而不是静默忽略。自 7-Zip 26.06 起，macOS 拆分为 Apple Silicon（`7zNNNN-mac.tar.xz`）与 Intel（`7zNNNN-mac-x64.tar.xz`）两个归档，各自安装到对应的架构目录；对于只提供单个通用 `7zNNNN-mac.tar.xz` 的旧版本，仍会把同一份归档放入两个 macOS 目录。这种复用仅限 26.06 之前的版本：26.06 及以后的发行版如果缺少 Intel 归档，工作流会直接失败，而不会把 Apple Silicon 的二进制装给 Intel 用户。每个归档的大小与上游 SHA-256 摘要（若提供）都会被校验，所有被映射的二进制和 License.txt 必须是非空常规文件，之后才会改动仓库内的任何文件。History.txt 与 readme.txt 不会被解压或保留，已安装的旧副本会被删除。归档仍然需要完整下载。版本元数据与表格中的日期是 GitHub Release 的发布时间，不一定是上游软件的发布日。

更新脚本会比对文件内容、恢复 Unix 可执行权限，并把归档与文件的 SHA-256 记录到 `bin/version.json`。每次运行都会重新校验归档并修复不完整的安装，即使版本没有变化。由于 `releases/latest` 按发布时间而非版本号排序，如果上游返回的发行版低于 `bin/version.json` 记录的版本，脚本会拒绝执行；需要回退时请手动删除或修改该文件。工作流会在创建 PR 前重新构建 `dist`，并检查 Linux x64 二进制与两个包入口。它还会把 package.json 与 README 中的包版本同步为上游版本：`26.04` 变为 `26.4.0`（上游版本的两段分别作为 semver 的 major/minor，patch 固定为 0）。README 版本表会在最前面插入新的包版本并保留全部历史记录；重复运行同一版本不会产生重复行。`README.md` 与 `README.zh-CN.md` 会一起更新，翻译文件仅在存在时才写入。package.json 的改动也会包含在更新 PR 中。该工作流不会发布到 npm；请在审阅并合并更新后单独发布。

运行更新脚本的单元测试：`node --test scripts/update-bin.test.mjs`。更新脚本面向上述 Ubuntu 工作流，需要 `tar`、xz 支持以及一个 7-Zip 解压器。工作流会在安装后检测 `7zz` 或 `7z`，并通过 `SEVEN_ZIP` 传入其绝对路径；脚本自身默认使用 `7zz`。

## 许可证

本仓库基于 [MIT License](LICENSE) 授权。

本仓库参考自 [7zip-bin](https://github.com/develar/7zip-bin)，同样基于 [MIT License](https://github.com/develar/7zip-bin/blob/master/LICENSE.txt) 授权。

本仓库包含来自 [7-Zip](https://www.7-zip.org/) 的 7-Zip 二进制，其授权为 [7-Zip License for use and distribution](https://www.7-zip.org/license.txt)。
