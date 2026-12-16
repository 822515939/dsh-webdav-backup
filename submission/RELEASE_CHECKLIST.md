# 发布与投稿清单（仓库所有者完成）

本清单只列出当前环境因缺少**公开代码托管账号**而无法代办的外部步骤。材料准备、代码与本地验证已经完成。

## A. 创建公开仓库

- [ ] 确认要使用的 GitHub 账号/组织；本文以 `822515939` 表示该账号。
- [ ] 创建公开仓库 `dsh-webdav-backup`，默认分支 `main`，添加 MIT License（仓库已有 `LICENSE`）。
- [ ] 上传本目录（插件根目录）的内容：`package.json`、`cordis.patch.yml`、`client.js`、`lib/`、`locale/`、`icon.svg`、`assets/`、`docs/`、`screenshots.json`、`test/`、`submission/`、`README.md`、`LICENSE`、`.gitignore`。**不要**上传 `node_modules/`、`*.tgz` 以外的临时文件、`~/.dsh/` 配置、真实日志/备份/凭据。
- [ ] 给仓库添加 topic：`dsh-plugin`。
- [ ]（推荐，npm 关联/完整元数据需要）在 `package.json` 添加：
  ```json
  "repository": {
    "type": "git",
    "url": "git+https://github.com/822515939/dsh-webdav-backup.git"
  },
  "homepage": "https://github.com/822515939/dsh-webdav-backup#readme",
  "bugs": {
    "url": "https://github.com/822515939/dsh-webdav-backup/issues"
  }
  ```
- [ ] 若修改了 `package.json`，重新执行 `npm pack`、更新 `release/dsh-webdav-backup-1.0.0.tgz` 与 `SHA256SUMS`，并把 `submission/metadata.json` 中的 `sizeBytes`、`sha256`、`packageJson.repository` 同步更新。**当前记录的 SHA-256 仅适用于未改动 `package.json` 的现有 tarball。**
- [ ] 若改动了界面或功能，重新运行测试并重拍截图；不要让截图与最终制品版本不一致。

## B. 发布安装制品

### 方案 1：GitHub Release tarball（与现有制品一致）

- [ ] 创建标签和 Release，例如标签 `v1.0.0`、标题 `dsh-webdav-backup 1.0.0`。
- [ ] 上传附件：
  - `submission/release/dsh-webdav-backup-1.0.0.tgz`
  - `submission/release/SHA256SUMS`
  - `submission/metadata.json`（可改名为 `metadata.json`）
- [ ] 核对公开下载 URL 返回 200，下载后的 SHA-256 与 `SHA256SUMS` 一致：
  ```powershell
  Get-FileHash -Algorithm SHA256 .\dsh-webdav-backup-1.0.0.tgz
  # 当前制品应为 12bec1dc20f22a439db59641aaf190d692a0f2a3002dcf6d0294ae2d89beb400
  ```
- [ ] 在全新测试档案中实际安装 Release URL/本地 tarball，确认设置中出现 **WebDAV 备份**，并记录结果：
  ```sh
  dsh plugin --profile release-check add https://github.com/822515939/dsh-webdav-backup/releases/download/v1.0.0/dsh-webdav-backup-1.0.0.tgz
  ```

### 方案 2：npm（可选，强烈推荐）

- [ ] 确认 `package.json` 中 `private` 不为 `true`（当前已移除，默认可发布），且已填写指向公开仓库的 `repository`。
- [ ] 使用有权限的 npm 账号执行 `npm publish --access public`（当前环境没有 npm 凭据，未执行）。
- [ ] 在 `registry.npmjs.org/dsh-webdav-backup` 核对 `dist-tags.latest` 为 `1.0.0`，并确认 `dist.tarball` 能下载、不是空壳或 `0.0.0-stage`。
- [ ] 在新档案执行：
  ```sh
  dsh plugin --profile release-check add dsh-webdav-backup@1.0.0
  ```
  核对安装的是 `1.0.0` 而不是镜像中可能仍存在的占位版本。必要时刷新镜像 `PUT https://registry.npmmirror.com/dsh-webdav-backup/sync` 后重试。

## C. 向 awesome-dsh-plugin / dshmarket 提交收录

- [ ] 确认仓库已公开满 **1 天**（自动门槛；不足时等待，不要改成虚假的创建日期）。
- [ ] Fork `https://github.com/awesome-dsh-plugin/awesome-dsh-plugin`。
- [ ] 只新增 `data/plugins/<owner>__dsh-webdav-backup.yml`：把 [market-entry.yml](market-entry.yml) 中的 `822515939` 全部替换成实际账号（文件名中 owner 用 GitHub 的实际小写登录名；如果 GitHub 显示名与登录名不同，url 用实际仓库地址，文件名按仓库 slug 规则）。
- [ ] 可选：在该 fork 里运行条目校验（不要手改 README，也不要提交生成后的 README 变更）：
  ```sh
  npm ci
  node scripts/generate-readme.mjs
  git status
  ```
  如果 README 被改写，请还原它们，只保留自己的 YAML 文件。
- [ ] 提交 PR，标题如 `Add dsh-webdav-backup`；正文用 [PR_BODY.md](PR_BODY.md)，替换 `822515939`，并勾选实际完成的清单项。
- [ ] 检查该 PR 最新提交的检查结果：确认 `dsh.bundle`、仓库年龄 ≥1 天、awesome-lint、site build 等实际运行并通过；网络未完成的检查是“未完成”，不是通过。
- [ ] 若维护者要求修改：改同一个 PR，并用一条评论说明改动；不要重置或强推破坏评审上下文。
- [ ] 状态口径：PR 已创建 = `submitted / awaiting review`；PR 已合并 = `merged / awaiting catalog update`；dshmarket 实际能搜到并安装 = `listed`。
- [ ] 合入并等目录同步后，打开已安装 dshmarket 的 DSH，搜索 `dsh-webdav-backup` 或 `WebDAV 备份`，从市场安装到干净测试档案；按下面 D 节验收。把截图/结果补充到仓库。

## D. 市场安装后的验收（合入后）

- [ ] 在干净档案中从 dshmarket 安装 `dsh-webdav-backup` 1.0.0；确认显示的是本插件（作者/仓库/描述匹配）。
- [ ] 重启或刷新后，**设置 → WebDAV 备份** 可见，界面版本为 1.0.0。
- [ ] 默认凭据选项为关闭、插件选项为开启；不加凭据也能完成测试连接、备份、校验摘要展示。
- [ ] 使用测试专用 WebDAV 目录（不要用真实重要数据）完成一次备份 → 校验 → 确认恢复；恢复后的配置正确，`pre-restore` 安全备份存在。
- [ ] 验证错误路径：错误密码、远程明文 HTTP、离线 URL 给出可理解错误且不破坏已有配置。
- [ ] 无真实账号、个人路径、令牌出现在市场截图中。

## E. dsh.so 二次收录（推荐）

- [ ] 仓库公开后打开 `https://www.dsh.so/zh/submit/`，输入仓库 URL 或 npm 包名，执行真实检查/安全扫描。
- [ ] 如出现对 `.credentials.yaml` 读取/外发、文件删除、配置写入的警告，提交 [MARKET_SUBMISSION.md](MARKET_SUBMISSION.md) 第 7 节事实：凭据默认关闭、仅显式开启、只上传到用户自配 WebDAV；删除仅限当前档案旧版本的远端备份；恢复需确认并先安全备份、失败回滚。
- [ ] 通过后点击“提交到 dsh.so”。把实际扫描结论/issue 链接记录到仓库；未实际运行前保持 `officialMarketScanner.status = not-run`。

## F. 发布后维护

- [ ] 在仓库 README 的「兼容性与验证」更新实际验证过的 DSH 版本与平台，不把未测试平台写成兼容。
- [ ] 升级版本时更新 `package.json`、`lib/service.js` 的 `PLUGIN_VERSION`、`lib/webdav.js` 的 `USER_AGENT`、README 与发布包；重新跑测试与冒烟。
- [ ] dshmarket 的截图声明放在仓库自己的 `screenshots.json`；更新截图只需推仓库，不用改市场目录。
- [ ] 如出现用户数据暴露或安全问题，先撤回 Release/npm 版本并通知用户，不要只删 README 说明。
