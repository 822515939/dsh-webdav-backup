# 验证证据说明

所有证据均在 2026-12-17（Asia/Shanghai）于当前 Windows 环境实际运行生成；原始输出未经手工改写。

## 环境

- Windows 10 Pro `10.0.22000` x64
- DSH Desktop 运行版本 `0.3.0-rc.3`（`cordis_inspect` 的 Host `Runtime.getVersion`；同时显示在设置页）
- DSH Desktop 内置 Node `24.22.3`（Electron `ELECTRON_RUN_AS_NODE=1`）
- 自动化测试 / 冒烟运行器：`node v24.22.0`
- 插件源码版本：`dsh-webdav-backup@1.0.0`

## 1. 自动测试

在插件根目录执行（npm `scripts.test` 等价）：

```powershell
node --test test/*.test.mjs
```

原始结果：[automated-tests.txt](automated-tests.txt)。11 个测试全部通过，0 失败，耗时约 2.19 s。测试使用隔离临时目录与真实 HTTP 回环 Mock WebDAV；不会读写用户的真实 DSH 档案或真实 WebDAV。

## 2. 真实数据冒烟

```powershell
node test/live-smoke.mjs
```

原始结果：[live-smoke.json](live-smoke.json)。该脚本读取本机真实 DSH 数据（仅内存中处理），使用 `includeCredentials: false` 和一个临时演示口令加密，上传到 `127.0.0.1` 的内存 Mock WebDAV 后校验；不写真实档案，不修改真实 WebDAV 配置，不向真实远端发送数据。本次结果：3462 个文件、12 个插件、payload 71.12 MiB、归档 31.34 MiB、校验通过、无警告，耗时 21.0 s。

## 3. 最终 tarball 安装验证

构建（在插件根目录）：

```powershell
npm pack --pack-destination .\submission\release
```

最终 tarball 已加入真实 `repository`/`homepage`/`bugs` 元数据并重新构建（390,438 字节；SHA-256 以 [../release/SHA256SUMS](../release/SHA256SUMS) 为准）。构建输出摘要见 [npm-pack.json](npm-pack.json)。然后在全新 `DSH_HOME` 中创建 `packtest` 档案并安装该 tarball：

```powershell
dsh --profile packtest --from-default-profile web --dump-config
dsh plugin --profile packtest add .\submission\release\dsh-webdav-backup-1.0.0.tgz
dsh --profile packtest --host 127.0.0.1 --port 50323 --no-open
```

以独立 headless Chromium 打开 DSH 启动日志给出的带 token URL，在界面点击 **设置 → WebDAV 备份**，读取真实 Host API 与 UI 状态：

- 设置导航出现「WebDAV 备份」1 处，面板标题「WebDAV 备份与恢复」存在；
- 安装后的 `package.json` 中 `repository.url` 为 `git+https://github.com/822515939/dsh-webdav-backup.git`；
- `/api/dsh-webdav-backup/state`：`pluginVersion=1.0.0`、`dshVersion=0.3.0-rc.3`、`configured=false`、`includeCredentials=false`、`includePlugins=true`；
- 两个默认复选框为 `[false, true]`；
- 通过同一浏览器会话 POST 远程 `http://dav.example.com/dav` 被拒绝：`ok=false`、`code=invalid-config`、错误消息包含「必须使用 https://」。

原始输出：[fresh-tarball-install-verification.txt](fresh-tarball-install-verification.txt)。验证后已关闭该临时服务；未把测试档案加入用户配置。

发布后的公开 Release 复查：[public-release-verification.txt](public-release-verification.txt) 记录 GitHub 附件下载为 390,438 字节且 SHA-256 与 Release 摘要一致；[public-release-install-log.txt](public-release-install-log.txt) 记录在全新 `release-check` 档案中直接从公开 Release URL 安装 `dsh-webdav-backup 1.0.0` 成功。

## 4. 截图生成环境

- 在隔离的 `demo` DSH 档案中安装当前插件源码（symlink 到开发目录），通过新建的本地 DSH Web 实例启动于独立端口；
- 截图由独立 headless Chromium 实际打开 DSH 页面交互生成；
- Mock WebDAV：`test/mock-webdav.mjs` 的 `startMockWebDav({ port: 50322, username: 'demo', password: <仅演示> })`，数据只在内存；
- 演示配置为 `http://127.0.0.1:50322/dav`、账号 `demo`、远程目录 `DeepSeekBackups`、保留 3 份、演示加密口令，凭据选项保持默认关闭；
- 通过真实 UI 点击保存配置、测试连接、立即备份两次、选择最新版本校验并打开确认面板；未点击「确认恢复」；
- 截图视口 1600×900，PNG 无缩放。为避免显示本地用户名，演示进程的 `DSH_HOME` 通过 `subst R:` 映射，截图中路径为 `R:\.dsh-webdav-demo\home\...`（非真实用户路径）。

## 5. GitHub 与未提交的市场步骤

- 公开 GitHub 仓库已创建并上传：<https://github.com/822515939/dsh-webdav-backup>（2026-12-17 07:24:03 Asia/Shanghai 创建）；版本制品见 <https://github.com/822515939/dsh-webdav-backup/releases/tag/v1.0.0>。
- 未向 `awesome-dsh-plugin` 提 PR：其自动门槛要求待收录仓库创建满 1 天，本仓库在 `2026-12-18T07:24:03+08:00` 之后才满足；没有提前提交或伪造仓库年龄。
- 已运行 `dsh.so` 在线格式/安全扫描并提交：格式校验和 schema 校验通过；安全扫描 16 个文件，0 Critical、1 Warning、1 条待人工复核的假阳性（`lib/webdav.js:63` 的解释性错误文案含回环 URL 字面量）。HTTP 200 返回 `ok:true`、队列 issue #1074；UI 显示“✓ 提交成功”。条目为 Declared/待审核，未确认公开上架。原始记录见 [dsh-so-scan-submission.txt](dsh-so-scan-submission.txt)、[dsh-so-scan-page.txt](dsh-so-scan-page.txt) 与 [dsh-so-submission-success.png](dsh-so-submission-success.png)。
- 未发布 npm：没有 npm 发布凭据；当前安装来源是 GitHub Release tarball；
- 未对真实第三方 WebDAV 服务做最终发布互操作测试；真实数据冒烟与演示只用回环 Mock WebDAV。协议覆盖为 Basic Auth + PROPFIND/MKCOL/PUT/GET/DELETE，含成功与错误注入路径。
