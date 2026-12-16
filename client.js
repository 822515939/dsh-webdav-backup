window.__ModuleLoader__.load({
  id: 'dsh-webdav-backup',
  factory(require) {
    const react = require('react');
    const h = react.createElement;
    const { useState, useEffect, useRef } = react;

    // ------------------------------------------------------------- locales
    const LOCALE_NAMESPACE = 'webdav-backup';
    const LOCALES = {
      zh: {
        'nav.label': 'WebDAV 备份',
        'title': 'WebDAV 备份与恢复',
        'subtitle': '把设置、快捷键与已安装插件备份到自己的 WebDAV 服务器，并在需要时校验、确认后恢复。',
        'loading': '加载中…',
        'retry': '重试',
        'status.configured': '配置已保存',
        'status.unconfigured': '尚未配置',
        'status.unsaved': '有未保存的修改',
        'section.connection': '连接与存储',
        'section.actions': '备份与恢复',
        'section.logs': '操作日志',
        'field.url': 'WebDAV 地址',
        'field.urlPlaceholder': 'https://dav.example.com/dav/',
        'field.username': '账号',
        'field.usernamePlaceholder': 'WebDAV 用户名',
        'field.passwordSet': '密码（已保存 {masked}，留空保持不变）',
        'field.passwordUnset': '密码',
        'field.passwordPlaceholderKeep': '留空保持不变',
        'field.passwordPlaceholderUnset': 'WebDAV 密码（可留空）',
        'field.remoteDir': '远程目录',
        'field.remoteDirPlaceholder': 'DeepSeekBackups',
        'hint.remoteDir': '相对于 WebDAV 地址的目录，不存在时会在首次备份时自动创建；留空表示直接使用地址所在目录。',
        'hint.remoteDirEmpty': '留空表示直接使用 WebDAV 地址所在目录。',
        'field.retention': '保留最近几份',
        'hint.retention': '每次备份成功后自动清理更早的版本（1–100）。',
        'field.passphraseSet': '备份加密口令（可选，已设置 {masked}，留空保持不变）',
        'field.passphraseUnset': '备份加密口令（可选）',
        'field.passphrasePlaceholderKeep': '留空保持不变',
        'field.passphrasePlaceholderUnset': '设置后备份使用 AES-256-GCM 加密',
        'hint.security': '账号密码和加密口令只保存在本机配置文件中（POSIX 下设为 0600；Windows 由用户目录 ACL 保护），不会写入备份。备份包含凭据与密钥时，建议设置加密口令并使用 HTTPS（远程地址必须为 HTTPS）。',
        'check.includeCredentials': '备份时包含凭据与密钥（默认关闭；开启后加入 .credentials.yaml 和根级 JSON 配置，后者可能含插件令牌）',
        'check.includePlugins': '备份时包含已安装插件文件（node_modules，体积较大）',
        'hint.saveBeforeAction': '修改配置后请先点击「保存配置」；备份、列表和恢复使用已保存的配置，「测试连接」会使用当前输入。',
        'hint.scope': '备份范围：DSH 配置档案（模型参数、主题、cordis 配置）、DSH 主目录下的 JSON/YAML 设置、桌面快捷键文件、浏览器快捷键。勾选「包含已安装插件文件」时会一并备份插件列表、锁文件与 node_modules；勾选「包含凭据与密钥」时会备份 .credentials.yaml。会话记录、日志、缓存和插件大型数据目录不包含在内。',
        'button.save': '保存配置',
        'button.test': '测试连接',
        'button.clearPassword': '清除已保存密码',
        'button.clearPassphrase': '清除加密口令',
        'button.backup': '立即备份',
        'button.refresh': '刷新备份列表',
        'button.reviewRestore': '校验并恢复…',
        'button.confirmRestore': '确认恢复',
        'button.cancel': '取消',
        'button.reload': '重新加载页面',
        'button.refreshLogs': '刷新日志',
        'button.retry': '重试',
        'busy.loading': '加载中…',
        'busy.saving': '正在保存配置…',
        'busy.testing': '正在测试 WebDAV 连接…',
        'busy.listing': '正在读取远程备份列表…',
        'busy.backingUp': '正在收集设置与插件并上传备份，请稍候…',
        'busy.validating': '正在下载并校验备份完整性，请稍候…',
        'busy.restoring': '正在创建安全备份并恢复，请稍候…',
        'busy.refreshingLogs': '正在刷新日志…',
        'msg.saved': '配置已保存。',
        'msg.cancelled': '已取消。',
        'msg.passwordCleared': '已清除保存的 WebDAV 密码。',
        'msg.passphraseCleared': '已清除保存的加密口令，后续备份不再加密。',
        'msg.testOkExisting': '连接成功：WebDAV 服务器可访问，远程备份目录已存在。',
        'msg.testOkWillCreate': '连接成功：WebDAV 服务器可访问，远程备份目录会在首次备份时自动创建。',
        'msg.backupDone': '备份完成：{version}',
        'msg.backupPruned': '已按保留策略清理 {count} 份旧备份。',
        'msg.validationReady': '校验通过。请核对摘要，确认后再恢复。',
        'msg.validationReadyWarnings': '校验通过，但存在注意事项；请查看下方摘要后再决定是否恢复。',
        'msg.restoredSettings': '设置已恢复。',
        'msg.restoredPlugins': '设置与插件已恢复。',
        'msg.restoredSafety': '恢复前安全备份：{path}',
        'msg.reloadHint': '请重新加载页面以应用更改；若插件未生效，请完全退出并重新启动 DeepSeek Harness。',
        'msg.backupsEmpty': '还没有备份。点击「立即备份」创建第一份。',
        'msg.noLogs': '暂无日志。',
        'msg.restoreNeedsCheck': '请先勾选「我确认使用该备份覆盖当前设置」，再点击确认恢复。',
        'msg.networkFailed': '网络请求失败：{error}',
        'msg.invalidJson': 'HTTP {status}：响应不是有效的 JSON。',
        'msg.unknownError': '操作失败。',
        'msg.browserPrefsFailed': '浏览器快捷键写入失败：设置与插件已恢复，请重新加载页面后，再到「设置 → 快捷键」确认或重新设置。',
        'chip.encrypted': '已加密',
        'chip.credentials': '含凭据',
        'chip.noMeta': '缺少元数据',
        'validate.title': '恢复前确认',
        'validate.created': '创建时间',
        'validate.createdBy': '创建时的 DSH 版本',
        'validate.current': '当前 {current}',
        'validate.profile': '配置档案',
        'validate.files': '文件内容',
        'validate.filesValue': '{regular} 个文件 + {links} 个符号链接，共 {size}',
        'validate.plugins': '插件列表',
        'validate.pluginsValue': '{count} 个：{names}',
        'validate.none': '无',
        'validate.credentialsYes': '包含 .credentials.yaml，恢复时会覆盖本机凭据与密钥',
        'validate.credentialsNo': '不包含；恢复时保留本机现有凭据',
        'validate.browserYes': '包含浏览器快捷键配置',
        'validate.browserNo': '备份中未包含浏览器快捷键，恢复时保持不变',
        'validate.browserLabel': '浏览器快捷键',
        'validate.desktopLabel': '桌面快捷键文件',
        'validate.desktopYes': '包含 Desktop 的 keybindings.json',
        'validate.desktopNo': '备份中未包含 Desktop 的 keybindings.json（本机没有该文件或备份时未包含）',
        'validate.safety': '恢复前会自动创建一份本机安全备份，存放在 {path}',
        'validate.checkPlugins': '同时恢复插件列表与插件文件（node_modules）',
        'validate.checkConfirm': '我确认使用该备份覆盖当前设置',
        'validate.noPlugins': '此备份未包含插件文件，只能恢复设置。',
        'validate.warnings': '注意事项',
        'validate.expiryAt': '校验结果在 {time} 前有效，且只能用于一次恢复。',
        'validate.expired': '校验已过期，请重新点击该版本的「校验并恢复…」。',
        'confirm.clearPassword': '清除已保存的 WebDAV 密码吗？清除后，连接需要时得重新输入密码。',
        'confirm.clearPassphrase': '清除已保存的备份加密口令吗？清除后新备份不再加密；已加密的旧备份仍然需要原口令才能恢复。',
        'validate.versionLabel': '备份版本',
        'log.action.backup': '备份',
        'log.action.restore': '恢复',
        'log.action.validate': '校验',
        'log.action.prune': '清理旧版本',
        'log.action.test': '连接测试',
        'log.action.config': '保存配置',
        'log.action.list': '读取列表',
        'log.action.safety-backup': '安全备份',
        'log.ok': '成功',
        'log.error': '失败',
        'label.unknownTime': '未知时间',
      },
      en: {
        'nav.label': 'WebDAV backup',
        'title': 'WebDAV backup & restore',
        'subtitle': 'Back up settings, shortcuts and installed plugins to your own WebDAV server; validate and confirm before restoring.',
        'loading': 'Loading…',
        'retry': 'Retry',
        'status.configured': 'Saved',
        'status.unconfigured': 'Not configured',
        'status.unsaved': 'Unsaved changes',
        'section.connection': 'Connection & storage',
        'section.actions': 'Backup & restore',
        'section.logs': 'Activity log',
        'field.url': 'WebDAV URL',
        'field.urlPlaceholder': 'https://dav.example.com/dav/',
        'field.username': 'Account',
        'field.usernamePlaceholder': 'WebDAV username',
        'field.passwordSet': 'Password (saved as {masked}; leave empty to keep)',
        'field.passwordUnset': 'Password',
        'field.passwordPlaceholderKeep': 'Leave empty to keep',
        'field.passwordPlaceholderUnset': 'WebDAV password (optional)',
        'field.remoteDir': 'Remote directory',
        'field.remoteDirPlaceholder': 'DeepSeekBackups',
        'hint.remoteDir': 'Relative to the WebDAV URL; created automatically on the first backup when missing. Leave empty to use the URL directory itself.',
        'hint.remoteDirEmpty': 'Leave empty to use the WebDAV URL directory itself.',
        'field.retention': 'Keep latest',
        'hint.retention': 'Older versions are pruned after each successful backup (1–100).',
        'field.passphraseSet': 'Backup passphrase (optional; saved as {masked}; leave empty to keep)',
        'field.passphraseUnset': 'Backup passphrase (optional)',
        'field.passphrasePlaceholderKeep': 'Leave empty to keep',
        'field.passphrasePlaceholderUnset': 'Encrypts backups with AES-256-GCM when set',
        'hint.security': 'The WebDAV password and passphrase stay only in the local config file (mode 0600 on POSIX; the user-directory ACL on Windows) and are never written into backups. When backups include credentials, use a passphrase and HTTPS (required for remote hosts).',
        'check.includeCredentials': 'Include credentials & secrets (off by default; enables .credentials.yaml and root-level JSON configs, which may contain plugin tokens)',
        'check.includePlugins': 'Include installed plugin files (node_modules, can be large)',
        'hint.saveBeforeAction': 'Save after editing. Backup, listing and restore use the saved configuration; “Test connection” uses the current input.',
        'hint.scope': 'Backup scope: DSH profile (model parameters, theme, cordis config), JSON/YAML settings in the DSH home, Desktop keybindings and browser keybindings. With “Include installed plugin files”, the plugin list, lockfiles and node_modules are included together; with “Include credentials & secrets”, .credentials.yaml is included. Sessions, logs, caches and large plugin data are excluded.',
        'button.save': 'Save configuration',
        'button.test': 'Test connection',
        'button.clearPassword': 'Clear saved password',
        'button.clearPassphrase': 'Clear passphrase',
        'button.backup': 'Back up now',
        'button.refresh': 'Refresh backups',
        'button.reviewRestore': 'Validate & restore…',
        'button.confirmRestore': 'Confirm restore',
        'button.cancel': 'Cancel',
        'button.reload': 'Reload page',
        'button.refreshLogs': 'Refresh log',
        'button.retry': 'Retry',
        'busy.loading': 'Loading…',
        'busy.saving': 'Saving configuration…',
        'busy.testing': 'Testing the WebDAV connection…',
        'busy.listing': 'Listing remote backups…',
        'busy.backingUp': 'Collecting settings and plugins and uploading the backup…',
        'busy.validating': 'Downloading and validating the backup…',
        'busy.restoring': 'Creating a safety backup and restoring…',
        'busy.refreshingLogs': 'Refreshing the activity log…',
        'msg.saved': 'Configuration saved.',
        'msg.cancelled': 'Cancelled.',
        'msg.passwordCleared': 'The saved WebDAV password was cleared.',
        'msg.passphraseCleared': 'The saved passphrase was cleared; future backups will not be encrypted.',
        'msg.testOkExisting': 'Connection succeeded: the WebDAV server is reachable and the backup directory exists.',
        'msg.testOkWillCreate': 'Connection succeeded: the WebDAV server is reachable; the backup directory will be created on the first backup.',
        'msg.backupDone': 'Backup completed: {version}',
        'msg.backupPruned': 'Pruned {count} older backup(s) under the retention policy.',
        'msg.validationReady': 'Validation passed. Review the summary and confirm before restoring.',
        'msg.validationReadyWarnings': 'Validation passed with warnings. Review the summary below before deciding whether to restore.',
        'msg.restoredSettings': 'Settings restored.',
        'msg.restoredPlugins': 'Settings and plugins restored.',
        'msg.restoredSafety': 'Pre-restore safety backup: {path}',
        'msg.reloadHint': 'Reload the page to apply the changes. If plugins do not take effect, fully quit and restart DeepSeek Harness.',
        'msg.backupsEmpty': 'No backups yet. Click “Back up now” to create the first one.',
        'msg.noLogs': 'No activity yet.',
        'msg.restoreNeedsCheck': 'Tick “I confirm overwriting the current settings” before confirming the restore.',
        'msg.networkFailed': 'Network request failed: {error}',
        'msg.invalidJson': 'HTTP {status}: the response was not valid JSON.',
        'msg.unknownError': 'The operation failed.',
        'msg.browserPrefsFailed': 'Browser keybindings could not be written. Settings and plugins were restored; reload the page and then check or recreate your shortcuts under Settings → Shortcuts.',
        'chip.encrypted': 'Encrypted',
        'chip.credentials': 'Credentials',
        'chip.noMeta': 'No metadata',
        'validate.title': 'Confirm before restoring',
        'validate.created': 'Created',
        'validate.createdBy': 'DSH version at backup time',
        'validate.current': 'current {current}',
        'validate.profile': 'Profile',
        'validate.files': 'Files',
        'validate.filesValue': '{regular} file(s) + {links} symlink(s), {size} total',
        'validate.plugins': 'Plugins',
        'validate.pluginsValue': '{count}: {names}',
        'validate.none': 'none',
        'validate.credentialsYes': 'Includes .credentials.yaml; restoring overwrites local credentials and secrets',
        'validate.credentialsNo': 'Not included; existing local credentials are kept',
        'validate.browserYes': 'Includes browser keybindings',
        'validate.browserNo': 'Browser keybindings are not included and stay unchanged',
        'validate.browserLabel': 'Browser keybindings',
        'validate.desktopLabel': 'Desktop keybindings file',
        'validate.desktopYes': 'Includes the Desktop keybindings.json',
        'validate.desktopNo': 'Desktop keybindings.json is not included (absent on this machine or not captured)',
        'validate.safety': 'A local pre-restore safety backup is created automatically under {path}',
        'validate.checkPlugins': 'Also restore the plugin list and plugin files (node_modules)',
        'validate.checkConfirm': 'I confirm overwriting the current settings with this backup',
        'validate.noPlugins': 'This backup has no plugin files and can only restore settings.',
        'validate.warnings': 'Warnings',
        'validate.expiryAt': 'This validation is valid until {time} and can be used for one restore only.',
        'validate.expired': 'This validation has expired. Click “Validate & restore…” on the version again.',
        'confirm.clearPassword': 'Clear the saved WebDAV password? You will need to enter it again when connecting.',
        'confirm.clearPassphrase': 'Clear the saved backup passphrase? New backups will no longer be encrypted; existing encrypted backups still require the original passphrase.',
        'validate.versionLabel': 'Backup version',
        'log.action.backup': 'Backup',
        'log.action.restore': 'Restore',
        'log.action.validate': 'Validate',
        'log.action.prune': 'Prune old versions',
        'log.action.test': 'Connection test',
        'log.action.config': 'Save configuration',
        'log.action.list': 'List backups',
        'log.action.safety-backup': 'Safety backup',
        'log.ok': 'OK',
        'log.error': 'Failed',
        'label.unknownTime': 'Unknown time',
      },
    };
    let activeDict = LOCALES.zh;
    let activeLanguage = 'zh';

    function format(text, params) {
      if (params === undefined) return text;
      return text.replace(/\{(\w+)\}/g, (whole, name) => (Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : whole));
    }

    function t(key, params) {
      const dict = activeDict ?? LOCALES.zh;
      const text = dict[key] ?? LOCALES.zh[key] ?? key;
      return format(text, params);
    }

    function dictFor(active) {
      if (typeof active !== 'string' || active === '') return 'zh';
      return active.toLowerCase().startsWith('zh') ? 'zh' : 'en';
    }

    // ----------------------------------------------------------------- api
    const API_BASE = '/api/dsh-webdav-backup';
    const KEYBINDINGS_STORAGE_KEY = 'dsh.keybindings.v1';

    function describe(error) {
      return error instanceof Error ? error.message : String(error);
    }

    async function request(path, init) {
      let response;
      try {
        response = await fetch(path, init);
      } catch (error) {
        throw new Error(t('msg.networkFailed', { error: describe(error) }));
      }
      let body;
      try {
        body = await response.json();
      } catch {
        throw new Error(t('msg.invalidJson', { status: response.status }));
      }
      if (!response.ok) {
        const error = new Error(typeof body?.error === 'string' ? body.error : `HTTP ${response.status}`);
        error.code = typeof body?.code === 'string' ? body.code : 'http-error';
        throw error;
      }
      if (body !== null && typeof body === 'object' && body.ok === false) {
        const error = new Error(typeof body.error === 'string' ? body.error : t('msg.unknownError'));
        error.code = typeof body.code === 'string' ? body.code : 'unknown';
        throw error;
      }
      return body;
    }

    function getJson(path) {
      return request(path, { method: 'GET' });
    }

    function postJson(path, payload) {
      return request(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload ?? {}),
      });
    }

    function readBrowserPrefs() {
      try {
        const value = window.localStorage.getItem(KEYBINDINGS_STORAGE_KEY);
        return { keybindings: { present: value !== null, value: value ?? '' } };
      } catch {
        return undefined;
      }
    }

    function applyBrowserPrefs(prefs) {
      if (prefs === null || typeof prefs !== 'object' || typeof prefs.keybindings !== 'object' || prefs.keybindings === null) return true;
      const keybindings = prefs.keybindings;
      if (typeof keybindings.present !== 'boolean' || typeof keybindings.value !== 'string') return false;
      try {
        if (keybindings.present) window.localStorage.setItem(KEYBINDINGS_STORAGE_KEY, keybindings.value);
        else window.localStorage.removeItem(KEYBINDINGS_STORAGE_KEY);
        return true;
      } catch {
        return false;
      }
    }

    // ------------------------------------------------------------- formatting
    function formatTime(value) {
      if (typeof value !== 'string' || value === '') return t('label.unknownTime');
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return value;
      try {
        return new Intl.DateTimeFormat(activeLanguage === 'zh' ? 'zh-CN' : 'en-US', {
          year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
        }).format(date);
      } catch {
        return date.toLocaleString();
      }
    }

    function formatBytes(value) {
      let bytes = typeof value === 'number' && Number.isFinite(value) ? value : 0;
      if (bytes < 1024) return `${bytes} B`;
      bytes /= 1024;
      if (bytes < 1024) return `${bytes.toFixed(1)} KB`;
      bytes /= 1024;
      if (bytes < 1024) return `${bytes.toFixed(1)} MB`;
      return `${(bytes / 1024).toFixed(2)} GB`;
    }

    function asSummary(manifestSummary) {
      if (manifestSummary === null || typeof manifestSummary !== 'object') return null;
      return manifestSummary;
    }

    // ---------------------------------------------------------------- styles
    const STYLES = `
      .dsh-wdb-root { display:flex; flex-direction:column; gap:14px; max-width:860px; padding-bottom:28px; color:var(--dsw-alias-label-primary); font-size:13px; line-height:1.55; }
      .dsh-wdb-head { display:flex; flex-direction:column; gap:4px; }
      .dsh-wdb-title { margin:0; font-size:16px; font-weight:600; }
      .dsh-wdb-sub { margin:0; font-size:12px; color:var(--dsw-alias-label-secondary); }
      .dsh-wdb-statusbar { position:sticky; top:0; z-index:4; display:flex; flex-direction:column; gap:8px; padding:6px 0; background:var(--dsw-alias-bg-base); }
      .dsh-wdb-card { display:flex; flex-direction:column; gap:12px; min-width:0; padding:16px; border:1px solid var(--dsw-alias-border-l1); border-radius:12px; background:var(--dsw-alias-bg-layer-1); }
      .dsh-wdb-card-head { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; }
      .dsh-wdb-card-title { margin:0; font-size:13px; font-weight:600; }
      .dsh-wdb-pill { display:inline-flex; align-items:center; gap:5px; padding:2px 8px; border-radius:999px; border:1px solid var(--dsw-alias-border-l2); background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-secondary); font-size:11px; white-space:nowrap; }
      .dsh-wdb-pill.ok { color:var(--dsw-alias-state-success-primary); }
      .dsh-wdb-pill.warn { color:var(--dsw-alias-state-warn-primary); }
      .dsh-wdb-dirpill { max-width:100%; white-space:normal; overflow-wrap:anywhere; }
      .dsh-wdb-grid { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:10px 12px; }
      .dsh-wdb-field { display:flex; flex-direction:column; gap:4px; min-width:0; }
      .dsh-wdb-field.full { grid-column:1 / -1; }
      .dsh-wdb-label { font-size:12px; color:var(--dsw-alias-label-secondary); }
      .dsh-wdb-label-row { display:flex; align-items:center; justify-content:space-between; gap:8px; min-height:18px; }
      .dsh-wdb-linkbtn { flex:none; padding:0; border:none; background:transparent; color:var(--dsw-alias-brand-primary); font-family:inherit; font-size:11px; cursor:pointer; }
      .dsh-wdb-linkbtn:hover:not(:disabled) { text-decoration:underline; }
      .dsh-wdb-linkbtn:disabled { opacity:.5; cursor:not-allowed; }
      .dsh-wdb-input { width:100%; box-sizing:border-box; padding:7px 9px; border:1px solid var(--dsw-alias-border-l2); border-radius:8px; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); font-family:inherit; font-size:13px; outline:none; }
      .dsh-wdb-input:focus { border-color:var(--dsw-alias-brand-primary); box-shadow:0 0 0 1px var(--dsw-alias-brand-primary); }
      .dsh-wdb-hint { margin:0; font-size:11px; line-height:1.6; color:var(--dsw-alias-label-secondary); }
      .dsh-wdb-check { display:flex; align-items:flex-start; gap:7px; font-size:12px; color:var(--dsw-alias-label-primary); cursor:pointer; }
      .dsh-wdb-check input { flex:none; margin:3px 0 0; accent-color:var(--dsw-alias-brand-primary); }
      .dsh-wdb-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
      .dsh-wdb-btn { padding:6px 12px; border:1px solid var(--dsw-alias-border-l2); border-radius:8px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); font-family:inherit; font-size:12px; line-height:1.4; white-space:nowrap; cursor:pointer; }
      .dsh-wdb-btn:hover:not(:disabled) { border-color:var(--dsw-alias-brand-primary); }
      .dsh-wdb-btn:focus-visible { outline:1px solid var(--dsw-alias-brand-primary); outline-offset:1px; }
      .dsh-wdb-btn:disabled { opacity:.5; cursor:not-allowed; }
      .dsh-wdb-btn.primary { border-color:var(--dsw-alias-brand-primary); background:var(--dsw-alias-brand-primary); color:var(--dsw-alias-bg-base); font-weight:600; }
      .dsh-wdb-btn.danger { border-color:var(--dsw-alias-state-error-primary); background:var(--dsw-alias-bg-base); color:var(--dsw-alias-state-error-primary); font-weight:600; }
      .dsh-wdb-btn.small { padding:4px 9px; font-size:11px; }
      .dsh-wdb-notice { padding:9px 11px; border:1px solid var(--dsw-alias-border-l2); border-radius:8px; background:var(--dsw-alias-bg-layer-2); font-size:12px; white-space:pre-wrap; word-break:break-word; }
      .dsh-wdb-notice.ok { border-color:var(--dsw-alias-state-success-primary); color:var(--dsw-alias-state-success-primary); }
      .dsh-wdb-notice.warning { border-color:var(--dsw-alias-state-warn-primary); color:var(--dsw-alias-state-warn-primary); }
      .dsh-wdb-notice.error { border-color:var(--dsw-alias-state-error-primary); color:var(--dsw-alias-state-error-primary); }
      .dsh-wdb-busy { display:flex; flex-direction:column; gap:5px; font-size:12px; color:var(--dsw-alias-label-secondary); }
      .dsh-wdb-progress { position:relative; height:4px; overflow:hidden; border-radius:999px; background:var(--dsw-alias-bg-layer-2); }
      .dsh-wdb-progress > div { position:absolute; top:0; bottom:0; width:35%; border-radius:999px; background:var(--dsw-alias-brand-primary); animation:dsh-wdb-slide 1.1s ease-in-out infinite; }
      @keyframes dsh-wdb-slide { 0% { left:-35%; } 100% { left:100%; } }
      @media (prefers-reduced-motion: reduce) {
        .dsh-wdb-progress > div { left:0; width:100%; opacity:.6; animation:none; }
      }
      .dsh-wdb-list { display:flex; flex-direction:column; overflow:hidden; border:1px solid var(--dsw-alias-border-l1); border-radius:10px; }
      .dsh-wdb-item { display:flex; flex:1 1 auto; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; padding:10px 12px; background:var(--dsw-alias-bg-base); }
      .dsh-wdb-item + .dsh-wdb-item { border-top:1px solid var(--dsw-alias-border-l1); }
      .dsh-wdb-item-main { display:flex; flex:1 1 260px; flex-direction:column; gap:3px; min-width:0; }
      .dsh-wdb-item-name { font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:12px; font-weight:600; overflow-wrap:anywhere; }
      .dsh-wdb-item-meta { display:flex; align-items:center; gap:6px; flex-wrap:wrap; font-size:11px; color:var(--dsw-alias-label-secondary); }
      .dsh-wdb-empty { padding:14px 12px; font-size:12px; color:var(--dsw-alias-label-secondary); background:var(--dsw-alias-bg-base); }
      .dsh-wdb-chip { display:inline-block; padding:1px 6px; border:1px solid var(--dsw-alias-border-l1); border-radius:4px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-secondary); font-size:10px; white-space:nowrap; }
      .dsh-wdb-chip.accent { color:var(--dsw-alias-brand-primary); }
      .dsh-wdb-chip.warn { color:var(--dsw-alias-state-warn-primary); }
      .dsh-wdb-validate { display:flex; flex-direction:column; gap:9px; padding:12px; border:1px solid var(--dsw-alias-brand-primary); border-radius:10px; background:var(--dsw-alias-bg-base); }
      .dsh-wdb-validate:focus { outline:none; }
      .dsh-wdb-validate-title { margin:0; font-size:13px; font-weight:600; }
      .dsh-wdb-dl { display:grid; grid-template-columns:auto minmax(0, 1fr); gap:4px 10px; margin:0; font-size:12px; }
      .dsh-wdb-dl dt { color:var(--dsw-alias-label-secondary); white-space:nowrap; }
      .dsh-wdb-dl dd { margin:0; overflow-wrap:anywhere; }
      .dsh-wdb-warnlist { display:flex; flex-direction:column; gap:2px; margin:0; padding-left:18px; color:var(--dsw-alias-state-warn-primary); font-size:12px; }
      .dsh-wdb-logs { display:flex; flex-direction:column; max-height:300px; overflow:auto; border:1px solid var(--dsw-alias-border-l1); border-radius:10px; background:var(--dsw-alias-bg-base); }
      .dsh-wdb-log { display:flex; align-items:flex-start; gap:8px; padding:7px 10px; font-size:11px; }
      .dsh-wdb-log + .dsh-wdb-log { border-top:1px solid var(--dsw-alias-border-l1); }
      .dsh-wdb-log-time { flex:none; color:var(--dsw-alias-label-secondary); white-space:nowrap; font-variant-numeric:tabular-nums; }
      .dsh-wdb-log-status { flex:none; font-weight:600; }
      .dsh-wdb-log-status.ok { color:var(--dsw-alias-state-success-primary); }
      .dsh-wdb-log-status.error { color:var(--dsw-alias-state-error-primary); }
      .dsh-wdb-log-body { display:flex; flex-direction:column; gap:1px; min-width:0; }
      .dsh-wdb-log-action { font-weight:600; }
      .dsh-wdb-log-msg { overflow-wrap:anywhere; }
      @media (max-width: 640px) {
        .dsh-wdb-grid { grid-template-columns:minmax(0, 1fr); }
        .dsh-wdb-card { padding:13px; }
        .dsh-wdb-dl { grid-template-columns:minmax(0, 1fr); gap:0; }
        .dsh-wdb-dl dd { margin-bottom:5px; }
      }
    `;

    // ------------------------------------------------------------- component
    function WebDavBackupPanel() {
      const [view, setView] = useState(null);
      const [urlDraft, setUrlDraft] = useState('');
      const [usernameDraft, setUsernameDraft] = useState('');
      const [passwordDraft, setPasswordDraft] = useState('');
      const [remoteDirDraft, setRemoteDirDraft] = useState('');
      const [retentionDraft, setRetentionDraft] = useState('5');
      const [includeCredentials, setIncludeCredentials] = useState(false);
      const [includePlugins, setIncludePlugins] = useState(true);
      const [passphraseDraft, setPassphraseDraft] = useState('');
      const [backups, setBackups] = useState([]);
      const [logs, setLogs] = useState([]);
      const [busy, setBusy] = useState(null);
      const [notice, setNotice] = useState(null);
      const [validation, setValidation] = useState(null);
      const [reloadNeeded, setReloadNeeded] = useState(false);
      const [clock, setClock] = useState(() => Date.now());
      const seeded = useRef(false);
      const started = useRef(false);
      const inFlight = useRef(false);
      const validationRef = useRef(null);

      const seedDrafts = (nextView) => {
        setUrlDraft(nextView.url ?? '');
        setUsernameDraft(nextView.username ?? '');
        setPasswordDraft('');
        setPassphraseDraft('');
        setRemoteDirDraft(nextView.remoteDir ?? '');
        setRetentionDraft(String(nextView.retention ?? 5));
        setIncludeCredentials(nextView.includeCredentials === true);
        setIncludePlugins(nextView.includePlugins !== false);
      };

      const refreshLogs = async (reportError = false) => {
        try {
          const result = await getJson(`${API_BASE}/logs?limit=80`);
          setLogs(Array.isArray(result.entries) ? result.entries : []);
        } catch (error) {
          if (reportError) setNotice({ kind: 'error', text: describe(error) });
        }
      };

      const refreshBackups = async (showBusy = true, reportError = true) => {
        if (showBusy) setBusy('busy.listing');
        try {
          const result = await getJson(`${API_BASE}/backups`);
          setBackups(Array.isArray(result.backups) ? result.backups : []);
        } catch (error) {
          if (reportError) setNotice({ kind: 'error', text: describe(error) });
        } finally {
          if (showBusy) setBusy(null);
        }
      };

      const bootstrap = async () => {
        setBusy('busy.loading');
        try {
          const state = await getJson(`${API_BASE}/state`);
          setView(state.view);
          if (!seeded.current) {
            seeded.current = true;
            seedDrafts(state.view);
          }
          const logResult = await getJson(`${API_BASE}/logs?limit=80`);
          setLogs(Array.isArray(logResult.entries) ? logResult.entries : []);
          if (state.view.configured) {
            const listResult = await getJson(`${API_BASE}/backups`);
            setBackups(Array.isArray(listResult.backups) ? listResult.backups : []);
          } else {
            setBackups([]);
          }
        } catch (error) {
          setNotice({ kind: 'error', text: describe(error) });
        } finally {
          setBusy(null);
        }
      };

      useEffect(() => {
        if (started.current) return;
        started.current = true;
        bootstrap();
      }, []);

      // Keep the confirmation panel's expiry state current without polling any
      // server data; the timer only runs while a validated backup is open.
      useEffect(() => {
        if (validation === null) return undefined;
        setClock(Date.now());
        const timer = setInterval(() => setClock(Date.now()), 1000);
        return () => clearInterval(timer);
      }, [validation?.token]);

      // Bring a newly validated confirmation panel into view and move keyboard
      // focus to it so Enter/Space act inside the confirmation, not on the list.
      useEffect(() => {
        if (validation === null) return;
        const node = validationRef.current;
        if (node === null) return;
        if (typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'nearest', behavior: 'auto' });
        if (typeof node.focus === 'function') node.focus({ preventScroll: true });
      }, [validation?.token]);

      const run = async (labelKey, action) => {
        if (inFlight.current) return;
        inFlight.current = true;
        setBusy(labelKey);
        setNotice(null);
        setReloadNeeded(false);
        try {
          await action();
        } catch (error) {
          setNotice({ kind: 'error', text: describe(error) });
        } finally {
          inFlight.current = false;
          setBusy(null);
        }
      };

      const saveConfig = () => run('busy.saving', async () => {
        const retention = Number(retentionDraft);
        const payload = {
          url: urlDraft,
          username: usernameDraft,
          remoteDir: remoteDirDraft,
          retention: Number.isFinite(retention) ? retention : retentionDraft,
          includeCredentials,
          includePlugins,
          password: passwordDraft,
          encryptionPassphrase: passphraseDraft,
        };
        const result = await postJson(`${API_BASE}/config`, payload);
        setView(result.view);
        seedDrafts(result.view);
        setValidation(null);
        setNotice({ kind: 'ok', text: t('msg.saved') });
        if (result.view.configured) {
          try {
            const listResult = await getJson(`${API_BASE}/backups`);
            setBackups(Array.isArray(listResult.backups) ? listResult.backups : []);
          } catch (error) {
            setNotice({ kind: 'warning', text: `${t('msg.saved')}\n${describe(error)}` });
          }
        } else {
          setBackups([]);
        }
        try {
          const logResult = await getJson(`${API_BASE}/logs?limit=80`);
          setLogs(Array.isArray(logResult.entries) ? logResult.entries : []);
        } catch {
          /* the save itself succeeded */
        }
      });

      const testConnection = () => run('busy.testing', async () => {
        const result = await postJson(`${API_BASE}/test`, {
          url: urlDraft,
          username: usernameDraft,
          password: passwordDraft,
          remoteDir: remoteDirDraft,
        });
        setNotice({ kind: 'ok', text: result.directoryExists ? t('msg.testOkExisting') : t('msg.testOkWillCreate') });
        await refreshLogs();
      });

      const clearSecret = (kind) => run('busy.saving', async () => {
        if (!window.confirm(t(kind === 'password' ? 'confirm.clearPassword' : 'confirm.clearPassphrase'))) {
          setNotice({ kind: 'ok', text: t('msg.cancelled') });
          return;
        }
        const payload = kind === 'password' ? { clearPassword: true } : { clearEncryptionPassphrase: true };
        const result = await postJson(`${API_BASE}/config`, payload);
        setView(result.view);
        setValidation(null);
        if (kind === 'password') setPasswordDraft('');
        else setPassphraseDraft('');
        setNotice({ kind: 'ok', text: t(kind === 'password' ? 'msg.passwordCleared' : 'msg.passphraseCleared') });
        await refreshLogs();
      });

      const createBackup = () => run('busy.backingUp', async () => {
        const prefs = readBrowserPrefs();
        const result = await postJson(`${API_BASE}/backup`, prefs === undefined ? {} : { browserPrefs: prefs });
        const lines = [t('msg.backupDone', { version: result.version })];
        if (Array.isArray(result.pruned) && result.pruned.length > 0) lines.push(t('msg.backupPruned', { count: result.pruned.length }));
        const backupWarnings = Array.isArray(result.warnings) ? result.warnings : [];
        lines.push(...backupWarnings);
        setNotice({ kind: backupWarnings.length > 0 ? 'warning' : 'ok', text: lines.join('\n') });
        setValidation(null);
        await refreshBackups(false, false);
        await refreshLogs();
      });

      const validateVersion = (version) => run('busy.validating', async () => {
        const result = await postJson(`${API_BASE}/validate`, { version });
        setValidation({
          ...result,
          restorePlugins: Boolean(result.summary?.includesPlugins),
          confirmed: false,
        });
        const validationWarnings = Array.isArray(result.warnings) ? result.warnings : [];
        setNotice({
          kind: validationWarnings.length > 0 ? 'warning' : 'ok',
          text: validationWarnings.length > 0 ? t('msg.validationReadyWarnings') : t('msg.validationReady'),
        });
        await refreshLogs();
      });

      const confirmRestore = () => run('busy.restoring', async () => {
        if (validation === null || validation.token === undefined) return;
        if (!validation.confirmed) {
          setNotice({ kind: 'warning', text: t('msg.restoreNeedsCheck') });
          return;
        }
        if (typeof validation.expiresAt === 'string' && Date.parse(validation.expiresAt) <= Date.now()) {
          setNotice({ kind: 'warning', text: t('validate.expired') });
          return;
        }
        const prefs = readBrowserPrefs();
        let result;
        try {
          result = await postJson(`${API_BASE}/restore`, {
            token: validation.token,
            confirm: true,
            restorePlugins: Boolean(validation.restorePlugins),
            ...(prefs === undefined ? {} : { browserPrefs: prefs }),
          });
        } catch (error) {
          if (error && typeof error === 'object' && ['token-invalid', 'validation-required', 'confirmation-required'].includes(error.code)) {
            setValidation(null);
          }
          throw error;
        }
        let prefsOk = true;
        if (result.clientPrefs !== null && result.clientPrefs !== undefined) {
          prefsOk = applyBrowserPrefs(result.clientPrefs);
        }
        setValidation(null);
        const lines = [result.pluginsRestored ? t('msg.restoredPlugins') : t('msg.restoredSettings')];
        if (result.safetyArchive) lines.push(t('msg.restoredSafety', { path: result.safetyArchive }));
        const restoreWarnings = Array.isArray(result.warnings) ? result.warnings : [];
        lines.push(...restoreWarnings);
        lines.push(t('msg.reloadHint'));
        if (!prefsOk) lines.push(t('msg.browserPrefsFailed'));
        setNotice({ kind: restoreWarnings.length > 0 || !prefsOk ? 'warning' : 'ok', text: lines.join('\n') });
        setReloadNeeded(true);
        try {
          const state = await getJson(`${API_BASE}/state`);
          setView(state.view);
        } catch {
          /* keep the existing view */
        }
        try {
          const listResult = await getJson(`${API_BASE}/backups`);
          setBackups(Array.isArray(listResult.backups) ? listResult.backups : []);
        } catch {
          /* list refresh is best effort after a restore */
        }
        await refreshLogs();
      });

      if (view === null) {
        return h('div', { className: 'dsh-wdb-root' },
          h('style', null, STYLES),
          h('div', { className: 'dsh-wdb-head' },
            h('h2', { className: 'dsh-wdb-title' }, t('title')),
            h('p', { className: 'dsh-wdb-sub' }, t('subtitle')),
          ),
          notice !== null && h('div', { className: `dsh-wdb-notice ${notice.kind}`, role: notice.kind === 'error' ? 'alert' : 'status' }, notice.text),
          busy !== null && h('div', { className: 'dsh-wdb-busy', role: 'status', 'aria-live': 'polite' },
            h('span', null, t(busy)),
            h('div', { className: 'dsh-wdb-progress', role: 'progressbar', 'aria-label': t(busy) }, h('div')),
          ),
          !busy && h('div', { className: 'dsh-wdb-row' },
            h('button', { type: 'button', className: 'dsh-wdb-btn', onClick: () => run('busy.loading', bootstrap) }, t('button.retry')),
          ),
        );
      }

      const dirty = passwordDraft !== '' || passphraseDraft !== ''
        || urlDraft !== view.url
        || usernameDraft !== view.username
        || remoteDirDraft !== view.remoteDir
        || String(retentionDraft) !== String(view.retention)
        || includeCredentials !== view.includeCredentials
        || includePlugins !== view.includePlugins;
      const disabled = busy !== null;
      const configured = view.configured === true;

      const backupItems = backups.map((backup) => {
        const summary = asSummary(backup.summary);
        const pluginCount = backup.hasMeta === false || summary?.includesPlugins !== true
          ? null
          : (Array.isArray(backup.plugins) ? backup.plugins.length : 0);
        return h('div', { className: 'dsh-wdb-item', key: backup.version },
          h('div', { className: 'dsh-wdb-item-main' },
            h('div', { className: 'dsh-wdb-item-name' }, backup.version),
            h('div', { className: 'dsh-wdb-item-meta' },
              h('span', null, formatTime(backup.createdAt)),
              h('span', null, formatBytes(summary?.bytes ?? backup.size ?? backup.archiveSize ?? 0)),
              pluginCount !== null && h('span', null, `${pluginCount} ${activeLanguage === 'zh' ? '个插件' : 'plugins'}`),
              backup.encrypted && h('span', { className: 'dsh-wdb-chip accent' }, t('chip.encrypted')),
              summary?.includesCredentials && h('span', { className: 'dsh-wdb-chip warn' }, t('chip.credentials')),
              backup.hasMeta === false && h('span', { className: 'dsh-wdb-chip warn' }, t('chip.noMeta')),
            ),
          ),
          h('div', { className: 'dsh-wdb-row' },
            h('button', { type: 'button', className: 'dsh-wdb-btn primary small', disabled, onClick: () => validateVersion(backup.version) }, t('button.reviewRestore')),
          ),
        );
      });

      const summary = validation?.summary ?? null;
      const warnings = Array.isArray(validation?.warnings) ? validation.warnings : [];
      const pluginNames = Array.isArray(validation?.plugins) ? validation.plugins : [];
      const hasArchivePlugins = Boolean(summary?.includesPlugins);
      const validationExpired = validation !== null && typeof validation.expiresAt === 'string'
        && Number.isFinite(Date.parse(validation.expiresAt)) && Date.parse(validation.expiresAt) <= clock;
      const validationPanel = validation !== null && h('div', {
        className: 'dsh-wdb-validate', role: 'region', 'aria-label': t('validate.title'), tabIndex: -1, ref: validationRef,
      },
        h('h3', { className: 'dsh-wdb-validate-title' }, t('validate.title')),
        h('dl', { className: 'dsh-wdb-dl' },
          h('dt', null, t('validate.versionLabel')), h('dd', null, validation.version),
          h('dt', null, t('validate.created')), h('dd', null, formatTime(validation.createdAt)),
          h('dt', null, t('validate.createdBy')), h('dd', null, `${validation.dshVersion ?? '?'} · ${t('validate.current', { current: view.dshVersion ?? '?' })}`),
        ),
        h('dl', { className: 'dsh-wdb-dl' },
          h('dt', null, t('validate.profile')), h('dd', null, validation.profile),
          h('dt', null, t('validate.files')), h('dd', null, t('validate.filesValue', {
            regular: summary?.regularFiles ?? 0, links: summary?.symlinks ?? 0, size: formatBytes(summary?.bytes ?? 0),
          })),
          h('dt', null, t('validate.plugins')), h('dd', null, pluginNames.length > 0
            ? t('validate.pluginsValue', { count: pluginNames.length, names: pluginNames.slice(0, 8).join(', ') + (pluginNames.length > 8 ? '…' : '') })
            : t('validate.none')),
          h('dt', null, activeLanguage === 'zh' ? '凭据与密钥' : 'Credentials'), h('dd', null, summary?.includesCredentials ? t('validate.credentialsYes') : t('validate.credentialsNo')),
          h('dt', null, t('validate.browserLabel')), h('dd', null, summary?.includesBrowserPrefs ? t('validate.browserYes') : t('validate.browserNo')),
          h('dt', null, t('validate.desktopLabel')), h('dd', null, summary?.includesKeybindings ? t('validate.desktopYes') : t('validate.desktopNo')),
        ),
        h('p', { className: 'dsh-wdb-hint' }, t('validate.safety', { path: view.preRestoreDir })),
        hasArchivePlugins
          ? h('label', { className: 'dsh-wdb-check' },
            h('input', {
              type: 'checkbox', checked: Boolean(validation.restorePlugins), disabled,
              onChange: (event) => setValidation({ ...validation, restorePlugins: event.target.checked }),
            }),
            t('validate.checkPlugins'))
          : h('p', { className: 'dsh-wdb-hint' }, t('validate.noPlugins')),
        warnings.length > 0 && h('div', null,
          h('p', { className: 'dsh-wdb-label' }, t('validate.warnings')),
          h('ul', { className: 'dsh-wdb-warnlist' }, warnings.map((warning, index) => h('li', { key: index }, warning))),
        ),
        validationExpired && h('div', { className: 'dsh-wdb-notice warning', role: 'alert' }, t('validate.expired')),
        h('label', { className: 'dsh-wdb-check' },
          h('input', {
            type: 'checkbox', checked: Boolean(validation.confirmed), disabled: disabled || validationExpired,
            onChange: (event) => setValidation({ ...validation, confirmed: event.target.checked }),
          }),
          t('validate.checkConfirm')),
        h('p', { className: 'dsh-wdb-hint' }, t('validate.expiryAt', { time: formatTime(validation.expiresAt) })),
        h('div', { className: 'dsh-wdb-row' },
          h('button', { type: 'button', className: 'dsh-wdb-btn danger', disabled: disabled || !validation.confirmed || validationExpired, onClick: confirmRestore }, t('button.confirmRestore')),
          h('button', { type: 'button', className: 'dsh-wdb-btn', disabled, onClick: () => setValidation(null) }, t('button.cancel')),
        ),
      );

      const logItems = logs.map((entry) => {
        const actionKey = `log.action.${entry.action}`;
        const actionLabel = (LOCALES.zh[actionKey] !== undefined || LOCALES.en[actionKey] !== undefined) ? t(actionKey) : String(entry.action ?? '');
        return h('div', { className: 'dsh-wdb-log', key: entry.id ?? `${entry.time}-${entry.action}-${entry.message}` },
          h('span', { className: 'dsh-wdb-log-time' }, formatTime(entry.time)),
          h('span', { className: `dsh-wdb-log-status ${entry.status === 'ok' ? 'ok' : 'error'}` }, entry.status === 'ok' ? t('log.ok') : t('log.error')),
          h('span', { className: 'dsh-wdb-log-body' },
            h('span', { className: 'dsh-wdb-log-action' }, actionLabel),
            h('span', { className: 'dsh-wdb-log-msg' }, String(entry.message ?? '')),
          ),
        );
      });

      return h('div', { className: 'dsh-wdb-root' },
        h('style', null, STYLES),
        h('div', { className: 'dsh-wdb-head' },
          h('h2', { className: 'dsh-wdb-title' }, t('title')),
          h('p', { className: 'dsh-wdb-sub' }, t('subtitle')),
        ),
        (busy !== null || notice !== null) && h('div', { className: 'dsh-wdb-statusbar' },
          busy !== null && h('div', { className: 'dsh-wdb-busy', role: 'status', 'aria-live': 'polite' },
            h('span', null, t(busy)),
            h('div', { className: 'dsh-wdb-progress', role: 'progressbar', 'aria-label': t(busy) }, h('div')),
          ),
          notice !== null && h('div', { className: `dsh-wdb-notice ${notice.kind}`, role: notice.kind === 'error' ? 'alert' : 'status' },
            notice.text,
            reloadNeeded && h('div', { className: 'dsh-wdb-row', style: { marginTop: '8px' } },
              h('button', { type: 'button', className: 'dsh-wdb-btn primary', onClick: () => window.location.reload() }, t('button.reload')),
            ),
          ),
        ),

        h('section', { className: 'dsh-wdb-card', 'aria-label': t('section.connection') },
          h('div', { className: 'dsh-wdb-card-head' },
            h('h3', { className: 'dsh-wdb-card-title' }, t('section.connection')),
            h('div', { className: 'dsh-wdb-row' },
              dirty && h('span', { className: 'dsh-wdb-pill warn' }, t('status.unsaved')),
              h('span', { className: `dsh-wdb-pill ${configured ? '' : 'warn'}` }, configured ? t('status.configured') : t('status.unconfigured')),
            ),
          ),
          h('div', { className: 'dsh-wdb-grid' },
            h('label', { className: 'dsh-wdb-field full' },
              h('span', { className: 'dsh-wdb-label' }, t('field.url')),
              h('input', {
                className: 'dsh-wdb-input', type: 'url', inputMode: 'url', spellCheck: false, autoComplete: 'off',
                placeholder: t('field.urlPlaceholder'), value: urlDraft, disabled,
                onChange: (event) => setUrlDraft(event.target.value),
              }),
            ),
            h('label', { className: 'dsh-wdb-field' },
              h('span', { className: 'dsh-wdb-label' }, t('field.username')),
              h('input', {
                className: 'dsh-wdb-input', type: 'text', spellCheck: false, autoComplete: 'off',
                placeholder: t('field.usernamePlaceholder'), value: usernameDraft, disabled,
                onChange: (event) => setUsernameDraft(event.target.value),
              }),
            ),
            h('div', { className: 'dsh-wdb-field' },
              h('div', { className: 'dsh-wdb-label-row' },
                h('label', { className: 'dsh-wdb-label', htmlFor: 'dsh-wdb-password' }, view.hasPassword ? t('field.passwordSet', { masked: view.passwordMasked }) : t('field.passwordUnset')),
                view.hasPassword && h('button', { type: 'button', className: 'dsh-wdb-linkbtn', disabled, onClick: () => clearSecret('password') }, t('button.clearPassword')),
              ),
              h('input', {
                id: 'dsh-wdb-password', className: 'dsh-wdb-input', type: 'password', autoComplete: 'new-password', spellCheck: false,
                placeholder: view.hasPassword ? t('field.passwordPlaceholderKeep') : t('field.passwordPlaceholderUnset'),
                value: passwordDraft, disabled,
                onChange: (event) => setPasswordDraft(event.target.value),
              }),
            ),
            h('label', { className: 'dsh-wdb-field' },
              h('span', { className: 'dsh-wdb-label' }, t('field.remoteDir')),
              h('input', {
                className: 'dsh-wdb-input', type: 'text', spellCheck: false, autoComplete: 'off',
                placeholder: t('field.remoteDirPlaceholder'), value: remoteDirDraft, disabled,
                onChange: (event) => setRemoteDirDraft(event.target.value),
              }),
            ),
            h('label', { className: 'dsh-wdb-field' },
              h('span', { className: 'dsh-wdb-label' }, t('field.retention')),
              h('input', {
                className: 'dsh-wdb-input', type: 'number', min: 1, max: 100, step: 1, value: retentionDraft, disabled,
                onChange: (event) => setRetentionDraft(event.target.value),
              }),
            ),
            h('p', { className: 'dsh-wdb-hint', style: { gridColumn: '1 / -1' } }, t('hint.remoteDir')),
            h('div', { className: 'dsh-wdb-field full' },
              h('div', { className: 'dsh-wdb-label-row' },
                h('label', { className: 'dsh-wdb-label', htmlFor: 'dsh-wdb-passphrase' }, view.hasEncryptionPassphrase
                  ? t('field.passphraseSet', { masked: '••••••' })
                  : t('field.passphraseUnset')),
                view.hasEncryptionPassphrase && h('button', { type: 'button', className: 'dsh-wdb-linkbtn', disabled, onClick: () => clearSecret('passphrase') }, t('button.clearPassphrase')),
              ),
              h('input', {
                id: 'dsh-wdb-passphrase', className: 'dsh-wdb-input', type: 'password', autoComplete: 'new-password', spellCheck: false,
                placeholder: view.hasEncryptionPassphrase ? t('field.passphrasePlaceholderKeep') : t('field.passphrasePlaceholderUnset'),
                value: passphraseDraft, disabled,
                onChange: (event) => setPassphraseDraft(event.target.value),
              }),
            ),
            h('p', { className: 'dsh-wdb-hint', style: { gridColumn: '1 / -1' } }, t('hint.security')),
          ),
          h('label', { className: 'dsh-wdb-check' },
            h('input', { type: 'checkbox', checked: includeCredentials, disabled, onChange: (event) => setIncludeCredentials(event.target.checked) }),
            t('check.includeCredentials')),
          h('label', { className: 'dsh-wdb-check' },
            h('input', { type: 'checkbox', checked: includePlugins, disabled, onChange: (event) => setIncludePlugins(event.target.checked) }),
            t('check.includePlugins')),
          h('p', { className: 'dsh-wdb-hint' }, t('hint.retention')),
          h('div', { className: 'dsh-wdb-row' },
            h('button', { type: 'button', className: 'dsh-wdb-btn primary', disabled, onClick: saveConfig }, t('button.save')),
            h('button', { type: 'button', className: 'dsh-wdb-btn', disabled, onClick: testConnection }, t('button.test')),
          ),
          h('p', { className: 'dsh-wdb-hint' }, t('hint.saveBeforeAction')),
          h('p', { className: 'dsh-wdb-hint' }, t('hint.scope')),
        ),

        h('section', { className: 'dsh-wdb-card', 'aria-label': t('section.actions') },
          h('div', { className: 'dsh-wdb-card-head' },
            h('h3', { className: 'dsh-wdb-card-title' }, t('section.actions')),
            h('span', { className: 'dsh-wdb-pill dsh-wdb-dirpill' }, view.remoteDir === '' ? (activeLanguage === 'zh' ? 'WebDAV 根目录' : 'WebDAV root') : view.remoteDir),
          ),
          h('div', { className: 'dsh-wdb-row' },
            h('button', { type: 'button', className: 'dsh-wdb-btn primary', disabled: disabled || !configured, onClick: createBackup }, t('button.backup')),
            h('button', { type: 'button', className: 'dsh-wdb-btn', disabled: disabled || !configured, onClick: () => run('busy.listing', async () => { await refreshBackups(false); await refreshLogs(); }) }, t('button.refresh')),
          ),
          !configured && h('p', { className: 'dsh-wdb-hint' }, activeLanguage === 'zh'
            ? '保存 WebDAV 配置后即可备份。'
            : 'Save the WebDAV configuration to enable backups.'),
          validationPanel,
          h('div', { className: 'dsh-wdb-list' },
            backupItems.length > 0 ? backupItems : h('div', { className: 'dsh-wdb-empty' }, t('msg.backupsEmpty')),
          ),
        ),

        h('section', { className: 'dsh-wdb-card', 'aria-label': t('section.logs') },
          h('div', { className: 'dsh-wdb-card-head' },
            h('h3', { className: 'dsh-wdb-card-title' }, t('section.logs')),
            h('button', { type: 'button', className: 'dsh-wdb-btn small', disabled, onClick: () => run('busy.refreshingLogs', () => refreshLogs(true)) }, t('button.refreshLogs')),
          ),
          h('div', { className: 'dsh-wdb-logs' },
            logItems.length > 0 ? logItems : h('div', { className: 'dsh-wdb-empty' }, t('msg.noLogs')),
          ),
        ),
      );
    }

    // ---------------------------------------------------------------- plugin
    const inject = ['slots', 'locale'];
    let localeService = null;

    function apply(ctx) {
      try { localeService = ctx.locale; } catch { localeService = null; }
      if (localeService === null && typeof ctx.get === 'function') {
        try { localeService = ctx.get('locale'); } catch { localeService = null; }
      }
      const syncLanguage = () => {
        try {
          const active = localeService?.getLocale?.()?.active;
          const next = dictFor(active);
          activeDict = next === 'zh' ? LOCALES.zh : LOCALES.en;
          activeLanguage = next;
        } catch {
          activeDict = LOCALES.zh;
          activeLanguage = 'zh';
        }
      };
      syncLanguage();
      if (localeService !== null && typeof localeService.register === 'function') {
        try {
          const dispose = localeService.register(LOCALE_NAMESPACE, LOCALES);
          if (typeof ctx.effect === 'function') ctx.effect(() => dispose, 'dsh-webdav-backup: locales');
        } catch (error) {
          console.warn('[dsh-webdav-backup] locale registration failed:', error);
        }
      }
      if (localeService !== null && typeof localeService.subscribe === 'function') {
        const unsubscribe = localeService.subscribe(syncLanguage);
        if (typeof ctx.effect === 'function') ctx.effect(() => unsubscribe, 'dsh-webdav-backup: locale subscription');
      }
      try {
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'webdav-backup',
          order: 322,
          label: () => t('nav.label'),
        }, WebDavBackupPanel));
      } catch (error) {
        console.warn('[dsh-webdav-backup] settings panel registration failed:', error);
      }
    }

    return { apply, inject };
  },
});
