# dsh-webdav-backup 1.0.0 — 插件市场发布申请材料

> 目标市场：**dshmarket**（DeepSeek Harness 应用内社区插件市场；目录由 [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) 的 `data/plugins/*.yml` 驱动）。
> 推荐分类：**`dev` — Development & Runtime / 开发与运行时**。
> 准备日期：2026-12-17（Asia/Shanghai）。

## 0. 申请状态（请先阅读）

**状态：已上传到 GitHub 公开仓库并发布 `v1.0.0` Release；已向 dsh.so 提交收录并进入待审；尚未向 `awesome-dsh-plugin`（dshmarket 目录）提交收录 PR。**

| 项目 | 地址 / 状态 |
| --- | --- |
| 公开 GitHub 仓库 | <https://github.com/822515939/dsh-webdav-backup>（PUBLIC；创建于 2026-12-17 07:24:03 Asia/Shanghai） |
| 版本发布 | <https://github.com/822515939/dsh-webdav-backup/releases/tag/v1.0.0> |
| 发布包 | [dsh-webdav-backup-1.0.0.tgz](release/dsh-webdav-backup-1.0.0.tgz)（390,438 字节；SHA-256 见 [SHA256SUMS](release/SHA256SUMS)） |
| dsh.so 收录 | **已提交、待审核**：2026-12-17 通过在线检查并点击提交；返回 `{"ok":true,"number":1074,"url":"https://github.com/ihuajiu/dsh-plugin-submissions/issues/1074"}`；状态为 Declared/未验证，尚未确认公开上架。证据见 [dsh-so-scan-submission.txt](evidence/dsh-so-scan-submission.txt) 与 [提交成功截图](evidence/dsh-so-submission-success.png)。 |
| dshmarket / awesome-dsh-plugin | 尚未提交 PR；已准备 [market-entry.yml](market-entry.yml) 与 [PR_BODY.md](PR_BODY.md)，等待仓库满 1 天 |

`awesome-dsh-plugin` 的自动门槛要求待收录仓库创建满 **1 天**。本仓库创建于 `2026-12-17T07:24:03+08:00`，因此收录 PR 最早可在 `2026-12-18T07:24:03+08:00` 之后提交；提前提交会被自动检查以仓库年龄不足拒绝。届时按以下步骤完成真实收录：

1. Fork `awesome-dsh-plugin`，只新增 `data/plugins/822515939__dsh-webdav-backup.yml`，内容使用 [market-entry.yml](market-entry.yml)（已是实际账号与固定 `v1.0.0` Release URL，无需再替换占位符）。
2. 使用 [PR_BODY.md](PR_BODY.md) 作为 PR 正文；可先在实际 Release URL 上重新安装一次并确认。
3. dsh.so：已于 2026-12-17 提交并收到 `ok: true`（队列 issue #1074）。扫描结果 0 Critical / 1 Warning：`lib/webdav.js:63` 的错误说明文字包含回环 `http://127.0.0.1` 字面量，被静态启发式误判为“向裸 IP 发起 HTTP 请求”；实际代码只允许显式配置的本机回环 HTTP，远程 HTTP 一律拒绝。dsh.so 允许带 Warning 提交并进入人工复核；尚未确认上架，详见 [dsh-so-scan-submission.txt](evidence/dsh-so-scan-submission.txt)。
4. npm 尚未发布：没有 npm 发布凭据；GitHub Release tarball 是本版本的实际安装来源。如后续发布 npm，请确认 registry 的 `latest` 指向 `1.0.0` 且 tarball 可下载。

在 dshmarket / awesome-dsh-plugin 收录 PR 合并并同步前，不应把本插件描述为“已上架 dshmarket”或“已通过市场审核”；dsh.so 仅可表述为“已提交、待审核（Declared/未验证）”。

## 1. 插件元数据

| 字段 | 值 |
| --- | --- |
| 包名 / 插件 ID | `dsh-webdav-backup` |
| 展示名称 | **WebDAV 备份与恢复** / **WebDAV backup & restore** |
| 版本 | `1.0.0`（SemVer，首发） |
| 一句话简介（中文） | 通过自己的 WebDAV 服务器备份和恢复 DeepSeek Harness 的设置、快捷键与已安装插件，支持加密版本归档与恢复前校验。 |
| One-line description (English) | Back up and restore DeepSeek Harness settings, keybindings and installed plugins through your own WebDAV server, with encrypted versioned archives and validation before restore. |
| 分类 | `dev`（Development & Runtime / 开发与运行时） |
| 标签 | `backup`, `restore`, `webdav`, `configuration`, `disaster-recovery` |
| 许可证 | MIT（SPDX：`MIT`） |
| 作者署名 | `dsh-webdav-backup contributors`（项目贡献者集体署名；未公开个人姓名/邮箱） |
| 联系渠道 | <https://github.com/822515939/dsh-webdav-backup/issues> |
| 源码仓库 | <https://github.com/822515939/dsh-webdav-backup>（`package.json` 的 `repository`、`homepage`、`bugs` 已同步） |
| 包入口 | `dsh.bundle.patch` → `./cordis.patch.yml`；Host → `lib/index.js`；Client → `client.js`（`platform: web`） |
| 功能入口 | **设置 → WebDAV 备份** / **Settings → WebDAV backup** |
| 图标 | [icon.svg](../icon.svg)（矢量为插件图标）；[assets/icon-256.png](../assets/icon-256.png)（256×256 商店位图，商店条目应使用 GitHub 托管的该 PNG） |
| 关键词 | `dsh`, `dsh-plugin`, `deepseek-harness`, `webdav`, `backup`, `restore` |
| 完整机器可读元数据 | [metadata.json](metadata.json) |

**中文详细描述（可直接用于商店/README 摘要）：**

> 在「设置 → WebDAV 备份」中配置自己的 WebDAV 地址、Basic Auth 账号、远程目录和保留份数，可选用 AES-256-GCM 口令加密。点击「立即备份」将当前档案的 cordis 配置、DSH 顶层设置、桌面/浏览器快捷键以及可选的已安装插件文件打包上传；每次生成带时间戳的 `.tar.gz` 或 `.tar.gz.enc`、`.sha256` 与 `.meta.json`，并按保留策略清理旧版本。凭据与根级 JSON 配置默认不进入备份，只有显式勾选才包含。恢复前先校验远程校验和、解密并逐项验证清单，展示摘要，必须由用户勾选确认；确认后先创建本机安全备份，再写入设置并可选择替换插件文件，失败时自动回滚。

**English long description:**

> Configure your own WebDAV URL, Basic Auth credentials, remote directory and retention count under Settings → WebDAV backup, optionally setting an AES-256-GCM passphrase. Back up now packages the active profile's cordis configuration, DSH top-level settings, Desktop/browser keybindings and optionally installed plugin files, then uploads a timestamped `.tar.gz` or `.tar.gz.enc` with `.sha256` and `.meta.json` sidecars and prunes versions beyond the retention count. Credentials and root-level JSON configs are excluded by default and included only after explicit opt-in. Validate & restore… checks the remote checksum, decrypts when needed and verifies every manifest entry before showing a summary that requires explicit checkbox confirmation. A local pre-restore safety archive is created before settings and optional plugin files are replaced, with automatic rollback on write failure.

## 2. 功能说明（审核口径）

| 功能 | 用户操作与可验证结果 |
| --- | --- |
| WebDAV 连接配置 | 设置页填写地址、账号、密码、远程目录、保留份数（1–100）与可选口令。点「测试连接」只做 `PROPFIND` 探测，不建目录；点「保存配置」后在首次备份时逐级 `MKCOL`。远程 `http://` 被拒绝，仅 `localhost`/`127.0.0.1`/`[::1]` 例外。 |
| 版本化备份 | 点「立即备份」收集数据、生成清单、打包、可选加密，然后上传主文件、`.sha256` 与 `.meta.json`。界面出现新版本行，显示创建时间、原始体积、插件数量、已加密等徽标；本地操作日志追加成功记录。 |
| 完整性 | 归档内 `manifest.json` 记录每个文件的 SHA-256、大小、类型、角色与链接目标；上传后回读 `.sha256`；恢复时先核对远程校验和（缺失时给出警告并依赖内部清单校验），再逐项核对。 |
| 保留策略 | 每次成功备份后按时间倒序保留最近 N 份（默认 5，可设 1–100），只清理当前档案的 `dsh-<profile>-YYYYMMDD-HHMMSS[-N].tar.gz[.enc]` 及其 sidecar。同秒重复备份自动用 `-2`、`-3` 后缀，不会覆盖已有版本。 |
| 可选加密 | 填写「备份加密口令」后新备份为 `.tar.gz.enc`。加密为 AES-256-GCM，密钥由 scrypt 派生，随机 salt/IV，含认证标签；错误口令、篡改密文会失败。口令只存本机配置，不写入备份或 WebDAV。 |
| 先校验、再确认、后恢复 | 点版本行「校验并恢复…」后，先下载、解密（如需）、校验并展示「恢复前确认」区域。摘要含版本、创建时间、创建时/当前 DSH 版本、档案、文件与链接数量、体积、插件列表、凭据/浏览器快捷键/Desktop 快捷键包含情况、安全备份位置、确认有效期。「确认恢复」在勾选「我确认使用该备份覆盖当前设置」前不可用；后端还要求同一校验返回的一次性令牌与 `confirm: true`。 |
| 一次性令牌 | 校验通过后返回随机令牌，10 分钟过期，绑定 WebDAV 地址、账号、密码、远程目录与加密口令的指纹，只能使用一次（无论恢复成功与否）。保存配置/清除密钥后前端丢弃旧确认；后端指纹不匹配会拒绝。 |
| 恢复前安全备份与回滚 | 真正写入前在 `~/.dsh/webdav-backup/pre-restore/` 生成完整本机安全备份；随后写入设置并可选替换插件目录。任何写入失败会尝试恢复原设置与原 `node_modules`，并在错误中说明回滚结果。 |
| 选择性恢复 | 验证确认区域可取消勾选「同时恢复插件列表与插件文件（node_modules）」；备份若不包含插件，则只恢复设置/偏好。取消插件恢复时不会改动档案 `package.json`、锁文件和 `node_modules`。 |
| 凭据默认排除 | 新配置 `includeCredentials=false`：不读取 `.credentials.yaml`、跳过根级 `*.json`。显式开启才加入两者；若未设置加密口令，备份完成后返回明文凭据警告。 |
| 日志与诊断 | JSON Lines 写 `~/.dsh/webdav-backup/logs/operations.log`，界面显示最近 80 条。错误区分为权限/账号（401/403）、404、冲突/锁定（409/412/423）、空间不足（507）、服务器错误（5xx）、超时、网络等并给出中文可操作提示。 |

### 数据范围

- **总是**：当前档案 `cordis.patch.yml`、`cordis.yml`（模型参数、主题/字体、行配置）；DSH 主目录顶层 `*.yaml`/`*.yml` 与（仅开启凭据时）`*.json`，单文件 ≤5 MiB；存在的 Desktop `keybindings.json`；设置页传递的浏览器 `localStorage["dsh.keybindings.v1"]`。
- **默认开启、可关闭**：档案 `package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml` 与 `node_modules` 中的插件文件。外部链接插件会被解引用，`node_modules` 内部链接保留为相对链接。
- **默认排除、显式开启**：`.credentials.yaml` 与 DSH 主目录根级 JSON 配置（可能含插件令牌）。
- **明确不包含**：会话记录、工作区/会话索引、日志、缓存、附件、`plugins-data/`、`webdav-backup/` 自身目录、本插件的连接配置 `dsh-webdav-backup.json`。不读取用户工作区文件。

## 3. 备份到 WebDAV 的实现说明

```text
设置页（DSH Renderer）
  │  同源 fetch：POST /api/dsh-webdav-backup/{config,test,backup,validate,restore}
  ▼
Host 插件（lib/index.js）
  │  只接受回环 socket；校验 Host、Origin、Sec-Fetch-Site
  ▼
BackupService（lib/service.js）
  ├─ _buildSnapshot()：读取配置、设置、快捷键、可选凭据/插件
  ├─ manifest.json：格式、版本、创建时间、DSH 版本、档案、选项、SHA-256/大小/角色
  ├─ packTarGz()（lib/archive.js）→ 可选 encryptArchive()（AES-256-GCM）
  └─ WebDavClient（lib/webdav.js）
       PROPFIND 探测与列举
       MKCOL 逐级创建远程目录
       PUT 主归档 + .sha256 + .meta.json
       GET .sha256 回读校验
       DELETE 超出保留份数的旧版本及 sidecar
  ▼
本地 JSON Lines 操作日志
```

- **WebDAV 协议**：仅标准 `PROPFIND`、`MKCOL`、`PUT`、`GET`、`DELETE`；认证仅 HTTP Basic，地址禁止内嵌账号密码、查询参数与锚点。响应解析为自实现 multistatus XML 解析，不依赖第三方库。
- **传输**：全局 `fetch`，默认每请求 120 秒超时；远程必须 HTTPS（回环 HTTP 仅供本地测试/服务）。错误响应最多截取 180 字符清理后的详情，不记录 Authorization 头。
- **归档结构**：`manifest.json` + `data/dsh-home/profiles/<profile>/...`、`data/dsh-home/<root-settings>`、`data/userdata/keybindings.json`、`data/browser/localStorage-keybindings.json`。版本名使用 UTC：`dsh-<profile>-YYYYMMDD-HHMMSS[-N].tar.gz[.enc]`。
- **恢复**：`GET` 归档与 sidecar → 校验远程 SHA-256 → 可选解密 → 内存解包 tar/gzip → 校验 `manifest.json`、路径允许列表、每个普通文件 SHA-256/大小/类型、链接目标 → 生成摘要与一次性令牌 → 用户确认 → 本机安全备份 → 写入设置/可选替换插件目录 → 失败回滚。
- **安全边界**：拒绝绝对路径、`..`、反斜杠、盘符、控制字符、清单外归档条目；拒绝非当前档案的备份；仅允许插件目录内符号链接，链接目标不得越出 `node_modules`；写入目标必须位于 DSH 主目录或指定 keybindings 路径。Host API 被跨站/非本机请求拒绝。

更完整版本见根目录 [README.md](../README.md)。

## 4. 截图与演示

三张截图均为最终插件版本在 **DSH 0.3.0-rc.3** 实际 Web UI 中的截图，尺寸 1600×900 PNG，已声明在 [screenshots.json](../screenshots.json)，并随发布包提供：

1. **[01-configuration.png](../docs/screenshots/01-configuration.png)** — 「设置 → WebDAV 备份」：已保存连接、已设置加密口令、凭据选项默认关闭；页面强调 HTTPS 与本地配置文件保护。
2. **[02-backup-versions.png](../docs/screenshots/02-backup-versions.png)** — 同一演示档案连续两次「立即备份」后的版本列表、`.tar.gz.enc` 已加密徽标、插件数量与本地日志。
3. **[03-restore-review.png](../docs/screenshots/03-restore-review.png)** — 点击「校验并恢复…」通过后的「恢复前确认」摘要、一次性校验时效、插件范围、凭据不包含提示；确认框未勾选，因此「确认恢复」按钮禁用。截图停在确认前，没有在演示档案中实际确认恢复。

**演示环境与脱敏说明**：使用隔离的 `demo` 档案和本机回环地址上的内存 Mock WebDAV 服务器（`test/mock-webdav.mjs`，账号 `demo`，仅演示用密码与口令）；截图中的 `127.0.0.1:50322`、`demo`、`dsh-demo-*`、`R:\` 均非真实账号或用户数据。演示档案只包含本插件，因此截图显示 1 个插件、29 个文件；真实数据验证另见下节。实际操作流程：保存配置 → 测试连接 → 立即备份 ×2 → 校验并恢复…；自动化测试已覆盖真实写入与回滚，但演示中未点击「确认恢复」以免替换演示环境的 `node_modules`。

复现步骤和环境示例见 [evidence/README.md](evidence/README.md)。

## 5. 安装与配置说明

### 环境要求

- DeepSeek Harness：`^0.3.0-rc.2`（`engines.dsh`）。
- 最终发布验证环境：DSH `0.3.0-rc.3`，Windows 10 Pro `10.0.22000` x64，DSH Desktop 内置 Node `24.22.3`；测试脚本使用 `node v24.22.0`。
- WebDAV：Basic Auth；`PROPFIND`、`MKCOL`、`PUT`、`GET`、`DELETE` 可用，目标目录可读写与删除。

### 安装

发布到 npm 后：

```sh
dsh plugin --profile desktop add dsh-webdav-backup@1.0.0
```

使用已构建的发布包（推荐用于当前没有 npm 条目的情况，上传到 GitHub Release 后可用 URL）：

```sh
dsh plugin --profile desktop add ./dsh-webdav-backup-1.0.0.tgz
```

DSH Desktop 也可通过 **插件 → 添加插件** 输入包名或本地 tarball。安装 Host 插件后如设置页未出现入口，在插件管理里启用/禁用一次或重启 DSH；刷新页面加载 Client。

### 首次配置

1. 打开 **设置 → WebDAV 备份**。
2. 填 WebDAV 地址（建议 `https://dav.example.com/dav/`；远程 HTTP 会被拒绝）、账号、密码、远程目录（默认 `DeepSeekBackups`）、保留份数（默认 5）。
3. 可选填「备份加密口令」。设置后所有**新**备份加密；恢复旧加密备份必须使用当时的同一口令。
4. 凭据选项默认关闭。若确需换机恢复账号，勾选「备份时包含凭据与密钥」并同时设置加密口令。
5. 点击「测试连接」→「保存配置」→「立即备份」。
6. 换机/回滚时点击目标版本行的「校验并恢复…」，阅读摘要，按需选择是否同时恢复插件，勾选确认并点击「确认恢复」。恢复后按提示重新加载页面；插件未生效时完全退出并重启 DSH。
7. 确认成功前保留 `~/.dsh/webdav-backup/pre-restore/` 安全备份。

**配置语义**：密码和口令输入框留空表示保留已保存值；「清除已保存密码 / 清除加密口令」可分别清除。备份、列表、校验使用**已保存**配置；「测试连接」使用当前输入。修改配置或清除密钥会使未确认的校验失效。

## 6. 兼容范围与验证证据

| 验证项 | 结果 | 证据 |
| --- | --- | --- |
| 运行时版本 | `Runtime.getVersion` 返回 `0.3.0-rc.3`；设置页显示当前版本 `0.3.0-rc.3` | 本次会话 + 安装验证输出 |
| 自动测试 | `node --test test/*.test.mjs`：**11/11 通过，0 失败**，耗时约 2.19 s | [evidence/automated-tests.txt](evidence/automated-tests.txt) |
| 真实数据冒烟 | 内存 Mock WebDAV：真实 DSH payload 71.12 MiB / 3462 文件 / 12 插件 → 31.34 MiB `.tar.gz.enc`；不包含凭据、无警告、校验通过；耗时约 21.0 s；不触碰真实档案或真实 WebDAV | [evidence/live-smoke.json](evidence/live-smoke.json) |
| 新档案 tarball 安装 | 在全新 `packtest` 档案中从 `submission/release/dsh-webdav-backup-1.0.0.tgz` 安装成功；设置导航出现「WebDAV 备份」，插件版本 1.0.0；默认凭据关闭/插件开启；远程明文 HTTP 被拒 | [evidence/fresh-tarball-install-verification.txt](evidence/fresh-tarball-install-verification.txt) |
| 制品 | `npm pack` 成功；17 个文件，压缩 390,438 字节（约 381 KiB，远低于 8 MiB），解包 547,892 字节 | [evidence/npm-pack.json](evidence/npm-pack.json)、[release/SHA256SUMS](release/SHA256SUMS) |
| 兼容声明 | DSH `^0.3.0-rc.2`；代码使用跨平台 Node API，但本次无 macOS/Linux 实机验证结果，不声明已实测 | package.json、metadata.json |

**自动测试覆盖清单**：tar.gz 往返（Windows 路径、Unicode、二进制、符号链接）、AES-256-GCM 加密与错误口令、路径/链接遍历拒绝、损坏归档拒绝、配置校验与明文 HTTP 拒绝、三次备份与保留策略、凭据默认排除与显式包含、插件关闭时插件列表排除、内部/外部链接处理、校验与确认门、完整恢复、仅恢复设置、安全备份、一次性令牌、加密备份全流程、恢复写入失败回滚、日志不含密钥、checksum 篡改、`.sha256` 缺失回退、损坏 sidecar 容错、WebDAV 507/409 注入错误、Host 路由与仅本机/跨站保护。

**尚未验证/不作声明**：macOS、Linux 实机；DSH 范围外版本；本次发布验证未对真实第三方网盘做互操作测试（仅使用协议级 Mock WebDAV，且测试与演示使用回环 HTTP）；`dsh.so` 在线检查已完成并提交，但扫描为 0 Critical / 1 Warning（回环 URL 字面量的静态误报）、条目仅为 Declared/待审核，不能表述为“无发现”或“已通过审核”。English UI 的 Host 诊断消息/日志仍为中文，已在 README 限制中声明。

## 7. 安全与隐私审核要点

| 审核问题 | 事实与证据 |
| --- | --- |
| 插件向哪些网络端点发送数据？ | 仅用户输入的 WebDAV 地址（`ctx` 无其它外连；`grep` 核对 `fetch` 仅 WebDAV 客户端与测试）。无遥测、广告、统计、自更新、第三方 CDN。 |
| 是否读取凭据/令牌？ | 可选。新配置默认 `includeCredentials=false`；关闭时跳过 `.credentials.yaml` 与所有根级 `*.json`。仅显式勾选时才读取并上传它们，且未加密会有警告。实现见 `lib/service.js` 的 `defaultConfig()`、`parseConfigRecord()`、`_buildSnapshot()`。 |
| 凭据会泄漏到日志或配置视图吗？ | WebDAV 密码与加密口令不会由 `/state` 返回（只返回 `hasPassword` 和脱敏提示），不会写日志，不进入归档；`dsh-webdav-backup.json` 永远排除在备份外。测试断言序列化视图不含密码。 |
| 传输安全如何保证？ | 非回环地址强制 `https://`；Basic Auth 账号密码与备份内容随 HTTPS 传输。回环允许 HTTP 仅用于本机测试或本地服务。用户可另设 AES-256-GCM 口令。 |
| 有没有不可逆/破坏性操作？ | 远端只 `DELETE` 当前档案版本模式匹配且超出保留份数的文件及 `.sha256`/`.meta.json`。本地恢复会覆盖设置/插件，但此前必须通过校验 + 显式勾选 + 一次性令牌，并先生成 `pre-restore` 安全备份；写失败回滚。不删除会话、工作区或用户文件。 |
| 是否存在隐藏安装行为/原生依赖？ | 无第三方依赖、无安装脚本、无二进制、无混淆；HTML 客户端为可读 JS，Host 为可读 ESM。`package.json` 的 `scripts` 只有 `test` 与 `smoke`，`npm pack` 不执行任何发布前构建脚本。 |
| 本地 API 是否可被网页调用？ | Host 路由仅绑定 DSH webServer，并校验回环 remoteAddress、Host 主机白名单、`Sec-Fetch-Site !== cross-site`、Origin 同源；非本机/跨站返回 403。路由测试覆盖这些限制。 |
| 权限范围是否最小？ | 操作限于当前档案、DSH 主目录顶层设置、存在的 keybindings、可选插件目录；不扫描工作区、会话、`plugins-data` 或无关磁盘。 |

**给审核者的提醒**：因为功能本身就是备份凭据/插件文件，开启凭据选项后会读取 `.credentials.yaml` 并把它放入上传给用户自己的 WebDAV 的归档；这是明确告知的可选功能，不是静默外传。若需要更保守配置，保持默认关闭即可。

## 8. 已知限制

- 仅支持 WebDAV Basic Auth；不支持 Digest/OAuth/厂商私有 API。
- 仅手动备份/恢复，无定时任务或后台同步。
- 不备份会话、工作区、日志、缓存、附件、`plugins-data/`。
- 插件文件恢复会整体替换档案 `node_modules`；恢复后刷新或重启才完成切换。
- 从尚无本插件的备份恢复后，本插件会随备份状态消失；仅恢复设置不影响插件列表。
- 指向 `node_modules` 外部的本地链接会被解引用为普通目录。
- 英文 UI 的 Host 侧诊断/警告/日志为中文。
- 全局加密口令只有一个；更改口令不会自动重加密旧备份，旧备份仍需旧口令恢复。
- 单顶层设置文件 ≤5 MiB，归档原始负载 ≤1 GiB、压缩包 ≤512 MiB。
- 本次发布无 macOS/Linux、无真实商业 WebDAV 服务验证；dsh.so 扫描 1 条 Warning（见第 0 节与证据说明），仅完成投稿、尚未审核上架。

完整限制见 [README.md](../README.md#限制与已知行为)。

## 9. 市场收录提交内容

`awesome-dsh-plugin` 要求 PR **只新增一个文件** `data/plugins/822515939__dsh-webdav-backup.yml`；不要修改 README 或其它条目。待提交条目的最终内容见 [market-entry.yml](market-entry.yml)：

```yaml
url: https://github.com/822515939/dsh-webdav-backup
name: 822515939/dsh-webdav-backup
category: dev
description:
  en: Back up and restore DeepSeek Harness settings, keybindings and installed plugins through your own WebDAV server, with encrypted versioned archives and validation before restore.
  zh: 通过自己的 WebDAV 服务器备份和恢复 DeepSeek Harness 的设置、快捷键与已安装插件，支持加密版本归档与恢复前校验。
icon: https://raw.githubusercontent.com/822515939/dsh-webdav-backup/main/assets/icon-256.png
tarball: https://github.com/822515939/dsh-webdav-backup/releases/download/v1.0.0/dsh-webdav-backup-1.0.0.tgz
```

> 若发布 npm 包，可省略 `tarball` 行或保留指向 GitHub Release 的固定标签链接；两种来源都应实际验证。`owner/repo` 命名与 `/releases/download/v1.0.0/...` 均为固定版本地址，避免 `latest/download/` 遇到带版本文件名而随下次发布失效。

**PR 正文**：使用 [PR_BODY.md](PR_BODY.md)。仓库满 1 天后提交；提交后 PR 是“submitted / awaiting review”；只有合入后才可称“listed”，且需等目录同步后在 dshmarket 中实际看到。不要在任何文案中写“官方审核通过”或“已认证”。

**dsh.so 收录状态**：仓库公开后已访问 <https://www.dsh.so/zh/submit/>，粘贴仓库 URL 执行在线检查，并点击“提交到 dsh.so”。2026-12-17 收到 HTTP 200：`{"ok":true,"id":"d2cc2da6ec2affa28a1ae61a420c01ce","storage":"neon","url":"https://github.com/ihuajiu/dsh-plugin-submissions/issues/1074","number":1074}`，界面显示“✓ 提交成功”，队列 issue 为 #1074。格式校验/schema 校验通过；安全扫描为 **warning**：16 个文件、**0 Critical、1 Warning**。唯一 Warning 是 `lib/webdav.js:63` 的说明文字包含回环 URL 字面量 `http://127.0.0.1`，被启发式规则当成“向裸 IP 发起 HTTP 请求”；该行只抛出 `invalid-config`，实际逻辑对任何非回环主机强制 HTTPS，只有用户显式填写的 localhost/127.0.0.1/[::1] 才允许 HTTP。dsh.so 允许带 Warning 提交并人工复核；稿件是 Declared/待审核，**不是审核通过或已上架**。原始记录见 [evidence/dsh-so-scan-submission.txt](evidence/dsh-so-scan-submission.txt)、[全页文本](evidence/dsh-so-scan-page.txt) 与 [提交成功截图](evidence/dsh-so-submission-success.png)。投稿队列 URL 在本次会话直接访问返回 403，未把它当作公开可验证页面。

**GitHub Release 附件**：`dsh-webdav-backup-1.0.0.tgz`、`SHA256SUMS`、`metadata.json`。本包内不包含个人路径、真实凭据、令牌、演示之外的截图或数据库。

## 10. 作者与声明

- **作者**：`dsh-webdav-backup contributors`（项目贡献者集体署名）。
- **版权**：Copyright (c) 2026 dsh-webdav-backup contributors。
- **许可证**：MIT，全文见 [LICENSE](../LICENSE)。
- **原创与依赖**：插件实现为本项目原创，无第三方运行时依赖，不重打包他人插件；不含官方 DSH 源码副本。
- **真实性声明**：本文件列出的测试、截图和 tarball 均在本机实际执行/生成。GitHub 公开仓库上传、`v1.0.0` Release、公开附件下载校验与 Release URL 安装均已完成；dsh.so 已提交待审（1 Warning，Declared/未验证）；`awesome-dsh-plugin` 收录 PR 因仓库未满 1 天尚未提交；npm 尚未发布。绝不把待审或声明状态写成“已通过审核/已上架”。

## 11. 文件索引

| 文件 | 用途 |
| --- | --- |
| [metadata.json](metadata.json) | 机器可读完整元数据、兼容性、数据流、验证结果与发布阻塞项 |
| [market-entry.yml](market-entry.yml) | 待提交至 `awesome-dsh-plugin` 的最终条目 |
| [PR_BODY.md](PR_BODY.md) | 可直接粘贴到 PR 的正文模板 |
| [RELEASE_NOTES.md](RELEASE_NOTES.md) | `v1.0.0` GitHub Release 说明 |
| [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) | 负责人完成真实发布/投稿的逐项清单 |
| [release/dsh-webdav-backup-1.0.0.tgz](release/dsh-webdav-backup-1.0.0.tgz) | 已构建的发布包（390,438 字节） |
| [release/SHA256SUMS](release/SHA256SUMS) | 发布包 SHA-256 |
| [evidence/](evidence/) | 自动测试、真实数据冒烟、tarball 安装验证、npm pack 原始证据 |
| [../README.md](../README.md) | 用户安装/配置/使用说明、截图、备份格式、限制 |
| [../docs/screenshots/](../docs/screenshots/) | 3 张 1600×900 真实界面截图 |
| [../screenshots.json](../screenshots.json) | 商店截图声明（1–8 张，相对路径） |
