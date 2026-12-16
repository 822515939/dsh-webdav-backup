# 发布与投稿清单

**当前状态**：GitHub 公开仓库与 `v1.0.0` Release 已上传；插件市场收录尚未提交，等待 `awesome-dsh-plugin` 的仓库年龄门槛（`2026-12-18T07:24:03+08:00` 之后可提交）。npm 未发布；dsh.so 在线扫描未运行。

## A. 公开仓库（已完成）

- [x] 使用 GitHub 账号 `822515939` 创建公开仓库。
- [x] 推送默认分支 `main`：<https://github.com/822515939/dsh-webdav-backup>，37 个文件，首个提交 `06600a8`。
- [x] 添加 MIT `LICENSE`、README、截图、测试、发布包与 `submission/` 材料；未上传 `node_modules/`、真实 DSH 配置、真实日志/备份/凭据或本地绝对路径。
- [x] 添加 topics：`dsh-plugin`、`deepseek-harness`、`dsh`、`webdav`、`backup`、`restore`。
- [x] `package.json` 写入真实 `repository`、`homepage`、`bugs`，指向 `https://github.com/822515939/dsh-webdav-backup`。
- [x] 重新构建发布包并更新 [metadata.json](metadata.json)、[SHA256SUMS](release/SHA256SUMS) 与 [evidence/npm-pack.json](evidence/npm-pack.json)。最终 tarball 为 390,438 字节，SHA-256 `12bec1dc20f22a439db59641aaf190d692a0f2a3002dcf6d0294ae2d89beb400`。
- [x] 重新运行自动测试（11/11）与真实数据冒烟（加密、无凭据、校验通过）。
- [x] 在全新 `DSH_HOME` 的 `packtest` 档案中安装最终 tarball，确认设置入口、版本、默认安全选项与明文 HTTP 拒绝。

## B. 发布安装制品（已完成 GitHub Release；npm 待定）

### GitHub Release（已完成）

- [x] 创建标签与 Release：<https://github.com/822515939/dsh-webdav-backup/releases/tag/v1.0.0>。
- [x] 上传 Release 附件：`dsh-webdav-backup-1.0.0.tgz`、`SHA256SUMS`、`metadata.json`。
- [x] 下载公开 Release 附件并复核 SHA-256：390,438 字节，SHA-256 `12bec1dc20f22a439db59641aaf190d692a0f2a3002dcf6d0294ae2d89beb400` 与 Release 摘要一致；见 [evidence/public-release-verification.txt](evidence/public-release-verification.txt)。
- [x] 用公开 Release URL 在全新 `release-check` 档案安装成功（`dsh-webdav-backup 1.0.0`，`repository` 正确）；见 [evidence/public-release-install-log.txt](evidence/public-release-install-log.txt)。

### npm（可选，尚未执行）

- [ ] `package.json` 未设置 `private: true`，且 `repository` 已指向公开仓库（已满足）。
- [ ] 使用有权限的 npm 账号执行 `npm publish --access public`（当前环境没有 npm 发布凭据，未执行）。
- [ ] 在 `registry.npmjs.org/dsh-webdav-backup` 核对 `dist-tags.latest` 为 `1.0.0`，并确认 `dist.tarball` 可下载、不是空壳或 `0.0.0-stage`。
- [ ] 在全新档案执行 `dsh plugin --profile release-check add dsh-webdav-backup@1.0.0`；必要时刷新镜像 `PUT https://registry.npmmirror.com/dsh-webdav-backup/sync` 后重试。

## C. 向 awesome-dsh-plugin / dshmarket 提交收录（待仓库满 1 天）

- [ ] 确认时间晚于 `2026-12-18T07:24:03+08:00`（仓库创建于 `2026-12-17T07:24:03+08:00`，自动门槛为 1 天；不要修改仓库创建日期）。
- [ ] Fork `https://github.com/awesome-dsh-plugin/awesome-dsh-plugin`。
- [ ] 只新增 `data/plugins/822515939__dsh-webdav-backup.yml`，内容直接复制 [market-entry.yml](market-entry.yml)；不要手改 README 或其它条目。
- [ ] 可选：在该 fork 运行 `npm ci && node scripts/generate-readme.mjs` 验证条目；如 README 被改写，还原 README，只保留自己的 YAML。
- [ ] 提交 PR，标题如 `Add dsh-webdav-backup`，正文用 [PR_BODY.md](PR_BODY.md)。
- [ ] 检查该 PR 最新提交的检查结果：`dsh.bundle`、仓库年龄 ≥1 天、awesome-lint、site build 等实际运行并通过；网络未完成的检查不能算通过。
- [ ] 若维护者要求修改：改同一个 PR，并留一条评论说明改动。
- [ ] 状态口径：PR 已创建 = `submitted / awaiting review`；已合并 = `merged / awaiting catalog update`；dshmarket 实际能搜到并安装 = `listed`。
- [ ] 合入并等目录同步后，在已安装 dshmarket 的 DSH 中搜索 `dsh-webdav-backup` 或 `WebDAV 备份`，从市场安装到干净测试档案并按 D 节验收。

## D. 市场安装后的验收（合入后）

- [ ] 在干净档案中从 dshmarket 安装 `dsh-webdav-backup` 1.0.0，确认显示的是本插件（仓库/描述匹配）。
- [ ] 重启或刷新后，**设置 → WebDAV 备份** 可见，界面版本为 1.0.0。
- [ ] 默认凭据选项关闭、插件选项开启；不加凭据也能完成测试连接、备份、校验摘要展示。
- [ ] 使用测试专用 WebDAV 目录完成一次备份 → 校验 → 确认恢复；恢复后的配置正确，`pre-restore` 安全备份存在。
- [ ] 验证错误路径：错误密码、远程明文 HTTP、离线 URL 给出可理解错误且不破坏已有配置。
- [ ] 无真实账号、个人路径、令牌出现在市场截图中。

## E. dsh.so 二次收录（推荐，尚未运行）

- [ ] 打开 `https://www.dsh.so/zh/submit/`，输入 `https://github.com/822515939/dsh-webdav-backup` 或 npm 包名，执行真实检查/安全扫描。
- [ ] 如出现对 `.credentials.yaml` 读取/外发、文件删除、配置写入的警告，用 [MARKET_SUBMISSION.md](MARKET_SUBMISSION.md) 第 7 节事实说明：凭据默认关闭、仅显式开启、只上传到用户自配 WebDAV；删除仅限当前档案超保留份数的远端备份；恢复需确认并先安全备份、失败回滚。
- [ ] 通过后点击“提交到 dsh.so”，把实际扫描结论/issue 链接记录到仓库；未实际运行前 `officialMarketScanner.status` 保持 `not-run`。

## F. 发布后维护

- [ ] 在 README 的「兼容性与验证」只写实际验证过的 DSH 版本与平台。
- [ ] 升级版本时同步 `package.json`、`lib/service.js` 的 `PLUGIN_VERSION`、`lib/webdav.js` 的 `USER_AGENT`、README、发布包和证据；重新测试与冒烟。
- [ ] 商店截图声明保持在仓库 `screenshots.json`；改截图只需推仓库。
- [ ] 如出现用户数据暴露或安全问题，先撤回 Release/npm 版本并通知用户，不要只删 README 说明。
