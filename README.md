# dsh-webdav-backup

DeepSeek Harness（DSH）插件：把设置、快捷键与已安装插件备份到你自己的 WebDAV 服务器，并在恢复前校验、展示摘要、要求显式确认。

- **插件包名**：`dsh-webdav-backup`
- **版本**：`1.0.0`
- **入口**：**设置 → WebDAV 备份**（English: **Settings → WebDAV backup**）
- **许可证**：MIT
- **作者**：dsh-webdav-backup contributors

![配置界面：连接信息、保留份数与默认关闭的凭据选项](docs/screenshots/01-configuration.png)

## 功能特性

1. **连接自己的 WebDAV**：填写 WebDAV 地址、Basic Auth 账号密码、远程目录和保留份数（1–100）。远程地址必须使用 HTTPS；仅本机回环地址允许 HTTP。
2. **一键版本化备份**：将当前档案的配置、设置文件、快捷键和可选的插件文件打包为 tar + gzip；设置口令时再用 AES-256-GCM 加密。每次上传带 UTC 时间戳的版本，同秒内多次备份自动追加 `-2`、`-3` 后缀。
3. **完整性 sidecar**：每个版本同时写入 `.sha256` 与 `.meta.json`；上传后回读校验文件，首次备份时自动逐级创建远程目录，成功后按保留策略清理当前档案的旧版本。
4. **先校验、再确认、后恢复**：恢复前下载并核对 `.sha256`，解密（如需要）并逐项核对 `manifest.json` 中的 SHA-256、大小、类型与路径白名单。界面展示版本、创建时间、DSH 版本、文件数量与体积、插件列表、凭据/快捷键包含情况，必须勾选「我确认使用该备份覆盖当前设置」后按钮才可用。
5. **一次性确认令牌**：校验结果 10 分钟内有效，绑定校验时的 WebDAV 配置，只能使用一次；修改配置或清除密钥后立即失效，后端同样拒绝未确认或过期请求。
6. **恢复前安全备份与失败回滚**：确认恢复后，先在 `~/.dsh/webdav-backup/pre-restore/` 创建本机安全备份，再写入设置并可选替换插件目录；写入失败时回滚已覆盖的设置与 `node_modules`。
7. **选择性恢复**：可以只恢复设置，保留当前插件列表与 `node_modules`；也可以同时恢复备份中的插件列表、锁文件与插件文件。
8. **隐私默认值**：新配置默认**不**备份凭据与根级 JSON 配置；密码与加密口令只保存在本机配置，不会出现在配置视图、备份、操作日志或 WebDAV 授权头日志中。
9. **操作日志与可诊断错误**：日志保存在本机 `~/.dsh/webdav-backup/logs/operations.log`（JSON Lines），界面展示最近 80 条；区分 401/403、404、409/412/423、507、5xx、超时与网络失败。
10. **无第三方运行时依赖**：归档、加密、tar/gzip 与 WebDAV 客户端全部使用 Node.js 内置模块和全局 `fetch`，安装时无需原生编译或额外构建步骤。

![备份版本、加密徽标与操作日志](docs/screenshots/02-backup-versions.png)

## 备份如何上传到 WebDAV

```text
设置页（DSH Renderer）
   │  同源 POST /api/dsh-webdav-backup/{config,test,backup,validate,restore}
   ▼
Host 插件（lib/index.js，仅回环地址 + 同源保护）
   ▼
BackupService（lib/service.js）
   ├─ 读取当前档案配置、DSH 主目录设置、快捷键与可选插件文件
   ├─ 生成 manifest.json ──► tar ──► gzip ──► [AES-256-GCM + scrypt]
   ├─ WebDavClient（lib/webdav.js）
   │    PROPFIND 探测/列目录 ──► MKCOL 逐级建目录
   │    PUT <version> / <version>.sha256 / <version>.meta.json
   │    GET <version>.sha256 回读确认
   │    DELETE 超出保留份数的旧版本及其 sidecar
   └─ 记录本地 JSON Lines 操作日志
```

WebDAV 客户端只使用标准方法 `PROPFIND`、`MKCOL`、`PUT`、`GET`、`DELETE`，认证方式为 HTTP Basic。服务器需允许对目标目录进行读、写、建目录和删除；备份地址不能包含用户名密码、查询参数或锚点。

恢复流程：

```text
PROPFIND 列出当前档案版本
   ▼
GET 归档、.sha256、.meta.json
   ▼
核对远程 SHA-256 ──► 解密 ──► 解包 ──► 校验 manifest 与每个文件/链接
   ▼
展示恢复前确认摘要 + 一次性令牌（10 分钟，绑定配置）
   ▼
用户勾选确认 ──► 创建本机 pre-restore 安全备份 ──► 写入设置（可选替换插件）
   ▼
任一步写入失败 ──► 回滚；成功后重新加载页面/必要时重启 DSH
```

![恢复前确认：摘要、凭据与插件范围、显式勾选确认](docs/screenshots/03-restore-review.png)

> 截图来自隔离的演示档案 `demo`，使用本机回环 Mock WebDAV 与明显的演示凭据，不含真实账号或用户数据。截图只展示校验与确认阶段；真实恢复行为由自动化测试覆盖。

## 备份范围

| 内容 | 来源 | 说明 |
| --- | --- | --- |
| 当前档案的 cordis 配置（模型参数、主题/字体、插件列表、行配置） | `~/.dsh/profiles/<profile>/cordis.patch.yml`、`cordis.yml` | 总是备份 |
| 插件列表、锁文件与已安装插件文件 | 同目录的 `package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`、`node_modules/` | 仅当勾选「包含已安装插件文件」且档案存在 `node_modules` 时备份；不勾选时插件列表与锁文件也不备份。指向 `node_modules` 内部的链接保留为相对链接；指向外部的本地链接解引用为普通目录 |
| DSH 主目录顶层设置 | `~/.dsh/*.json`、`*.yaml`、`*.yml`，单文件上限 5 MiB | 跳过本插件配置、`.dshw-*` 遥测、`.bak*`、`.imported`、日志；默认跳过根级 JSON；勾选「包含凭据与密钥」后才包含根级 JSON（可能含插件令牌）与 `.credentials.yaml` |
| 凭据与密钥 | `~/.dsh/.credentials.yaml` | 默认**不**备份；只有显式勾选才包含，恢复时会覆盖本机凭据 |
| Desktop 快捷键文件 | `<Electron userData>/keybindings.json`（存在时） | Windows 依次查找 `%APPDATA%\@deepseek-ai\dsh-desktop\keybindings.json` 与 `%APPDATA%\dsh-desktop\keybindings.json`；macOS/Linux 路径见 `defaultKeybindingsCandidates()` |
| 浏览器快捷键 | `localStorage["dsh.keybindings.v1"]` | 由设置页在备份时读取、恢复时回写；恢复后刷新页面生效 |

**不备份**：会话记录（`sessions/`）、工作区/会话索引（`storages/`）、日志、缓存（`.dsh-market`、`cache` 等）、附件、`plugins-data/`、`webdav-backup/` 自身目录、本插件的 WebDAV 连接配置 `dsh-webdav-backup.json`。

> 勾选「包含已安装插件文件」时，第三方插件目录中的本地数据与令牌也可能进入归档；请只备份可信插件，并在包含凭据或敏感插件数据时设置加密口令。

## 安装

**运行要求**

- DeepSeek Harness：`^0.3.0-rc.2`（`package.json` 的 `engines.dsh`）。
- 本次发布验证：DSH `0.3.0-rc.3`，Windows 10 Pro `10.0.22000` x64，DSH Desktop 内置 Node `24.22.3`；Node.js 由 DSH 提供，不需要单独安装。
- macOS、Linux 与其它 DSH 版本未在本次发布验证中实测；代码只使用 Node.js 跨平台 API，但兼容性不作超范围承诺。
- WebDAV 服务器需支持 Basic Auth 以及 `PROPFIND`、`MKCOL`、`PUT`、`GET`、`DELETE`。不实现 Digest、OAuth、WebDAVS 专属扩展或定时同步。

**从 npm 安装（发布到 npm 后）**

```sh
dsh plugin --profile desktop add dsh-webdav-backup@1.0.0
```

**从发布包安装（本地 tarball）**

将 `dsh-webdav-backup-1.0.0.tgz` 下载或构建到当前目录后：

```sh
dsh plugin --profile desktop add ./dsh-webdav-backup-1.0.0.tgz
```

也可以直接安装 GitHub Release 制品：

```sh
dsh plugin --profile desktop add https://github.com/822515939/dsh-webdav-backup/releases/download/v1.0.0/dsh-webdav-backup-1.0.0.tgz
```

在 DSH Desktop 中，也可以打开 **插件 → 添加插件**，输入 npm 包名、Release URL 或选择本地 tarball。

**从源码目录安装**

```sh
cd dsh-webdav-backup
npm pack
dsh plugin --profile desktop add ./dsh-webdav-backup-1.0.0.tgz
```

`--profile desktop` 用于桌面版；Web 或自定义档案请换成实际 profile 名。Host 代码更新后，在插件管理里对该插件执行一次禁用再启用（或重启 DSH）以重新组合；Client 代码更新后刷新页面即可。

## 配置与使用

1. 打开 **设置 → WebDAV 备份**。
2. 填写 WebDAV 地址（例如 `https://dav.example.com/dav/`）、账号、密码、远程目录（默认 `DeepSeekBackups`）和保留份数（1–100）。
3. 可选：设置「备份加密口令」。设置后所有新备份均以 AES-256-GCM 加密，文件以 `.tar.gz.enc` 结尾；恢复时必须输入相同口令。
4. 按需勾选：
   - 「备份时包含凭据与密钥」：默认关闭。开启后会把 `.credentials.yaml` 与根级 JSON 配置加入归档，强烈建议同时设置加密口令。`.credentials.yaml` 未加密时内容会明文存在于归档中。
   - 「备份时包含已安装插件文件」：默认开启。关闭时不备份插件列表、锁文件与 `node_modules`。
5. 点击「测试连接」验证地址与账号（不会创建远程目录）；点击「保存配置」后，远程目录在首次备份时自动逐级创建。密码与加密口令留空表示保持已保存值。
6. 点击「立即备份」。成功后列表出现新版本，并显示创建时间、原始设置体积、插件数量及「已加密 / 含凭据 / 缺少元数据」标记。
7. 恢复：点击版本行的「校验并恢复…」，等待下载与完整校验，阅读「恢复前确认」摘要，选择是否同时恢复插件，勾选确认框后点击「确认恢复」。
8. 恢复完成后：浏览器快捷键已回写，需要点击提示中的重新加载；插件文件已替换时，若未生效请完全退出并重启 DeepSeek Harness。确认无误前不要删除 `pre-restore` 安全备份。

**配置保存语义**

- 「测试连接」使用当前输入；「立即备份」「刷新备份列表」「校验并恢复…」使用**已保存**的配置。面板会用「有未保存的修改」提示差异。
- 保存配置或清除密码/口令后，尚未确认的校验结果会失效，需要重新校验。
- WebDAV 配置保存在 `~/.dsh/dsh-webdav-backup.json`。POSIX 下写入时尝试设为 `0600`；Windows 由用户目录 ACL 保护。该文件永不进入备份。

## 备份格式

```text
<version>.tar.gz[.enc]      # tar.gz；设置口令后为 AES-256-GCM 加密容器
<version>.tar.gz[.enc].sha256
<version>.tar.gz[.enc].meta.json
```

版本名：`dsh-<profile>-YYYYMMDD-HHMMSS[-N].tar.gz[.enc]`（UTC 时间）。

tar 内容：

```text
manifest.json
data/
  dsh-home/profiles/<profile>/...
  dsh-home/<root-settings>
  userdata/keybindings.json
  browser/localStorage-keybindings.json
```

`manifest.json` 记录格式标识、清单版本、创建时间、DSH 版本、档案名、平台、选项、插件名列表、摘要，以及每个文件的路径、角色、SHA-256、大小、类型和符号链接目标。归档中的绝对路径、`..`、反斜杠、盘符、控制字符与清单外条目会被拒绝；非当前档案备份、越界链接目标、被篡改的大小或摘要同样会被拒绝。

## 安全与隐私说明

- **需要访问的数据**：DSH 配置档案目录、DSH 主目录顶层设置文件、可选的 `.credentials.yaml`、Desktop/浏览器快捷键。不会读取无关的磁盘目录。
- **网络访问**：只向用户配置的 WebDAV 地址发送数据（Basic Auth、备份文件与 sidecar）；不调用遥测、广告、分析或其它第三方网络端点。插件不提供自动上传，所有备份由界面按钮显式发起。
- **凭据默认值**：`includeCredentials` 新配置默认 `false`。开启后，`.credentials.yaml` 与根级 JSON 会被上传；若同时未设置口令，归档以明文存储这些凭据。界面在备份后会给出警告。
- **传输安全**：远程地址必须为 `https://`；仅 `localhost`、`127.0.0.1`、`[::1]` 允许 `http://`，用于本机测试或本地服务。Basic Auth 只是 base64，HTTPS 是保护账号密码与备份内容的必要措施。
- **加密**：口令经 `scrypt` 派生密钥，使用 AES-256-GCM 认证加密；错误口令或密文被修改会校验失败。口令不会上传到 WebDAV，仅保存在本机配置。忘记口令无法恢复已加密备份。
- **本机配置**：DSH 的 Host 接口只监听回环地址并校验 `Host`、`Origin` 与 `Sec-Fetch-Site`，阻止跨站请求。密码/口令不会出现在 `state` 视图、备份清单、操作日志或 WebDAV `Authorization` 头日志中；`passwordMasked` 仅返回首尾各两个字符的提示。
- **远端删除**：仅按当前档案的版本名正则清理超出保留份数的备份及对应 sidecar，不删除目录中的其它文件。
- **恢复影响**：恢复会覆盖当前设置（可能包括凭据、快捷键与 `cordis` 配置），可选替换整个 `node_modules`；确认前会创建本机安全备份。跨大版本恢复会显示警告；不保证旧版本 DSH 配置与未来版本完全兼容。
- **日志**：`operations.log` 记录版本名、错误信息、本机安全备份路径；不记录 WebDAV 密码、加密口令或授权头。

## 限制与已知行为

- 仅支持 WebDAV **Basic 认证**；不支持 Digest、OAuth、双向 TLS 或厂商私有 API。
- 备份和恢复均需手动点击；**没有定时/自动备份**，也没有后台同步。
- 不备份会话、工作区、日志、缓存和大型插件数据目录。
- 英文界面已翻译界面文案、校验摘要与插件元数据，但 Host 返回的诊断消息、警告与操作日志仍为中文；中文界面不受影响。
- 恢复插件会整体替换档案的 `node_modules`；运行中的插件需要刷新页面或重启应用后才完全切换。
- 本插件自身也可以被备份。从「当时尚未安装本插件」的备份恢复并重启后，本插件会随备份状态一起消失，需要时重新安装；只恢复设置时不会改动插件列表。
- 指向 `node_modules` 外部的本地链接插件在备份中被解引用为普通目录；恢复后不再与原开发目录保持链接关系，`package.json` 里 `link:` 路径若失效，需自行修正。
- 单个顶层设置文件上限 5 MiB；归档原始负载上限 1 GiB、最终归档上限 512 MiB；超过限制会中止并提示。
- 中文/英文界面文案支持；无移动端 UI。

## 兼容性与验证

| 项目 | 结果 |
| --- | --- |
| DSH 声明范围 | `^0.3.0-rc.2` |
| 发布前最终实测 | DSH `0.3.0-rc.3`（运行时 `Runtime.getVersion` 与设置页「当前版本」一致） |
| 操作系统 | Windows 10 Pro `10.0.22000` x64 |
| Node.js | DSH Desktop 内置 `24.22.3`；测试使用 `node v24.22.0` |
| 自动测试 | `node --test test/*.test.mjs`：11 个测试全部通过 |
| 真实数据冒烟 | `node test/live-smoke.mjs`：在内存 Mock WebDAV 上构建、上传、校验真实 DSH 数据；不修改本机档案或真实 WebDAV |
| 第三方 WebDAV 服务 | 未声明特定网盘兼容性；仅使用标准 WebDAV 方法，实际服务兼容性取决于其协议实现与权限 |

自动测试覆盖：tar.gz 往返（Windows 路径、Unicode、二进制、符号链接）、AES-256-GCM 加密与错误口令、路径/链接遍历拒绝、损坏归档拒绝、配置校验（含明文 HTTP 拒绝）、三次备份与保留策略、清单与凭据默认排除、凭据显式包含、内部链接保留、外部链接解引用、校验与确认门、完整恢复、仅恢复设置、安全备份、一次性令牌、加密备份全流程、插件关闭时排除插件列表、恢复写入失败回滚、日志不含密钥、checksum 篡改、`.sha256` 缺失回退、损坏 sidecar 容错、WebDAV 507/409 注入错误、Host 路由与仅本机/跨站保护。

## 目录结构

```text
dsh-webdav-backup/
├─ package.json              DSH bundle/client 清单、发布元数据
├─ cordis.patch.yml          插入 webdav-backup 行
├─ client.js                 设置页 React 界面（window.__ModuleLoader__ bundle）
├─ lib/
│  ├─ archive.js             tar.gz、AES-256-GCM、路径与链接安全检查
│  ├─ webdav.js              WebDAV 客户端、错误分类、multistatus 解析
│  ├─ service.js             配置、清单、备份/校验/恢复/保留/日志
│  └─ index.js               Host 路由（仅回环、同源保护）
├─ locale/{zh,en}.json       插件标题与详情说明
├─ icon.svg / assets/        插件图标与商店位图
├─ docs/screenshots/         真实界面截图（演示档案 + Mock WebDAV）
├─ test/                     单元/集成/路由/真实数据冒烟测试
├─ LICENSE                   MIT
└─ README.md
```

## 作者与许可

- **作者**：dsh-webdav-backup contributors
- **许可证**：MIT（见 [LICENSE](LICENSE)）
- **源码**：<https://github.com/822515939/dsh-webdav-backup>
- **问题反馈**：<https://github.com/822515939/dsh-webdav-backup/issues>
- 本包不包含遥测或自更新逻辑。

---

## English summary

**dsh-webdav-backup 1.0.0** is a DeepSeek Harness plugin that backs up and restores settings, keybindings and installed plugins through the user's own WebDAV server. Open **Settings → WebDAV backup**, enter the HTTPS WebDAV URL, Basic Auth account, remote directory and retention count, optionally set an AES-256-GCM passphrase, and click **Back up now**. Each version is a timestamped `.tar.gz` or `.tar.gz.enc` archive with `.sha256` and `.meta.json` sidecars; retention defaults to 5 versions. Remote plaintext HTTP is refused except for loopback addresses. Credentials and root-level JSON configs are excluded by default; enabling **Include credentials & secrets** adds `.credentials.yaml` and root JSON and should be paired with a passphrase.

**Validate & restore…** downloads and checks the sidecars, decrypts when needed, verifies every manifest entry and path/link constraint, and shows a confirmation summary. Restore requires explicit checkbox confirmation and a one-time validation token bound to the saved configuration (10-minute expiry). It always creates a local pre-restore safety archive before overwriting settings and optionally `node_modules`. Reload the page and restart DeepSeek Harness if plugin changes do not take effect.

Declared compatibility: DSH `^0.3.0-rc.2`; release verification: DSH `0.3.0-rc.3`, Windows 10 Pro `10.0.22000` x64, bundled Node `24.22.3`. WebDAV Basic authentication only; requires `PROPFIND`, `MKCOL`, `PUT`, `GET`, `DELETE`. Sessions, workspaces, logs, caches, attachments and large `plugins-data` directories are not backed up. Manual backups only; no background sync or scheduling. MIT licensed; author: dsh-webdav-backup contributors.
