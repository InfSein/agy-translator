/**
 * 翻译插件前后端双向通信业务核心模块
 * 为 Electron 主进程启动挂钩通道与 CDP 注入通道提供统一的配置读写、预设保存与内置更新服务。
 */
const fs = require('fs');
const path = require('path');
const {
  AGY_CONFIG_DIR,
  LOG_FILE,
  PLUGIN_INSTALL_DIR,
  REPO_URL
} = require('./constants');
const { readAppLocale, loadConfig, saveConfig } = require('./config_store');
const { checkForUpdates, performUpdate, getLocalVersion } = require('./updater');
const { getClientInjectionScript } = require('./ui_script');

const DAEMON_DIR = path.join(AGY_CONFIG_DIR, 'daemon');

function isPidAlive(pid) {
  const num = Number(pid);
  if (!Number.isSafeInteger(num) || num <= 0) return false;
  try {
    process.kill(num, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

/**
 * 从 ~/.gemini/antigravity/daemon/hub_*.json 解析当前端口对应的本地语言服务 CSRF Token
 * （适配 Antigravity 2.42+ 页面 window.__APP_CONFIG__.csrfToken 置空的情况，凭据仅存于内存不写日志）
 */
function resolveDaemonCsrfToken(port, daemonDir = DAEMON_DIR) {
  const targetPort = Number(port);
  try {
    if (!fs.existsSync(daemonDir)) return '';

    // 1. 优先精确匹配 hub_<port>.json
    if (Number.isInteger(targetPort) && targetPort > 0) {
      const exactFile = path.join(daemonDir, `hub_${targetPort}.json`);
      if (fs.existsSync(exactFile)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(exactFile, 'utf8'));
          if (parsed && typeof parsed.csrfToken === 'string' && parsed.csrfToken) {
            return parsed.csrfToken;
          }
        } catch {}
      }
    }

    // 2. 按修改时间倒序扫描所有 hub_*.json，优先匹配同端口或仍在运行中的 PID
    const entries = fs.readdirSync(daemonDir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => {
        const full = path.join(daemonDir, name);
        let mtimeMs = 0;
        try { mtimeMs = fs.statSync(full).mtimeMs; } catch {}
        return { full, mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    let aliveFallback = '';
    let latestFallback = '';
    for (const item of entries.slice(0, 40)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(item.full, 'utf8'));
        const token = parsed && typeof parsed.csrfToken === 'string' ? parsed.csrfToken : '';
        if (!token) continue;
        if (
          Number.isInteger(targetPort) &&
          targetPort > 0 &&
          (Number(parsed.httpPort) === targetPort || Number(parsed.httpsPort) === targetPort)
        ) {
          return token;
        }
        if (!aliveFallback && isPidAlive(parsed.pid)) {
          aliveFallback = token;
        }
        if (!latestFallback) {
          latestFallback = token;
        }
      } catch {}
    }
    return aliveFallback || latestFallback || '';
  } catch {
    return '';
  }
}

function appendPluginLog(tag, msg) {
  const str = `[${new Date().toISOString()}] [${tag}] ${msg}\n`;
  try {
    if (!fs.existsSync(AGY_CONFIG_DIR)) {
      fs.mkdirSync(AGY_CONFIG_DIR, { recursive: true });
    }
    fs.appendFileSync(LOG_FILE, str, 'utf8');
  } catch {}
}

class TranslatorBridgeService {
  constructor(options = {}) {
    this.logTag = options.logTag || 'TranslatorBridge';
    this.pluginRoot = options.pluginRoot || path.resolve(__dirname, '..');
    this.configFile = options.configFile;
    this.appStorageFile = options.appStorageFile;
    this.logger = typeof options.logger === 'function'
      ? options.logger
      : (msg) => {
          appendPluginLog(this.logTag, msg);
          console.log(`[${this.logTag}]`, msg);
        };
    this.startupUpdateTimer = null;
    this.hasScheduledUpdateCheck = false;
    this.updateState = {
      checked: false,
      hasUpdate: false,
      localVersion: getLocalVersion(this.pluginRoot),
      latestVersion: '',
      isDismissed: false,
      releaseUrl: REPO_URL
    };
  }

  log(msg) {
    this.logger(msg);
  }

  getPublicUpdateState() {
    return { ...this.updateState };
  }

  getAppLocale() {
    return readAppLocale(this.appStorageFile);
  }

  getInjectionCode(extraPrefix = '', options = {}) {
    const appLocale = this.getAppLocale();
    const config = loadConfig(this.configFile, appLocale);
    const csrfToken = resolveDaemonCsrfToken(options && options.port);
    const uiCode = getClientInjectionScript({
      lang: appLocale,
      config,
      updateInfo: this.getPublicUpdateState(),
      csrfToken
    });
    return extraPrefix ? `${extraPrefix}${uiCode}` : uiCode;
  }

  scheduleStartupUpdateCheck(onUpdateResult) {
    if (this.hasScheduledUpdateCheck) return;
    this.hasScheduledUpdateCheck = true;
    // 延迟 2.5s 静默发起，避免影响客户端启动速度
    this.startupUpdateTimer = setTimeout(() => {
      this.startupUpdateTimer = null;
      this.runSilentStartupUpdateCheck(onUpdateResult);
    }, 2500);
  }

  async runSilentStartupUpdateCheck(onUpdateResult) {
    try {
      this.log('启动静默检查更新...');
      const res = await checkForUpdates({
        pluginDir: this.pluginRoot,
        configFile: this.configFile,
        timeoutMs: 8000
      });
      if (!res.ok) {
        this.log(`静默检查更新跳过/失败: ${res.error || 'unknown'}`);
        return;
      }

      this.updateState = {
        checked: true,
        hasUpdate: !!res.hasUpdate,
        localVersion: res.localVersion,
        latestVersion: res.latestVersion,
        isDismissed: !!res.isDismissed,
        releaseUrl: res.releaseUrl || REPO_URL
      };
      this.log(`静默检查更新完成: local=${res.localVersion}, remote=${res.latestVersion}, hasUpdate=${res.hasUpdate}`);

      if (typeof onUpdateResult === 'function') {
        await onUpdateResult(this.getPublicUpdateState());
      }
    } catch (err) {
      this.log(`静默检查更新异常: ${err.message}`);
    }
  }

  stop() {
    if (this.startupUpdateTimer) {
      clearTimeout(this.startupUpdateTimer);
      this.startupUpdateTimer = null;
    }
  }

  async handleBridgeCall(payloadStr, ctx = {}) {
    let req;
    try {
      req = JSON.parse(payloadStr);
    } catch (e) {
      this.log(`解析前端 Bridge 请求失败: ${e.message}`);
      return;
    }

    const { id, action, payload } = req;
    let result = null;
    let error = null;

    const evaluateInPage = ctx.evaluateInPage;
    const onConfigUpdated = ctx.onConfigUpdated;
    const onPluginUpdated = ctx.onPluginUpdated;

    try {
      switch (action) {
        case 'get_state': {
          const appLocale = this.getAppLocale();
          const config = loadConfig(this.configFile, appLocale);
          const csrfToken = resolveDaemonCsrfToken(payload && payload.port);
          result = {
            config,
            appLocale,
            csrfToken,
            updateInfo: this.getPublicUpdateState()
          };
          break;
        }
        case 'get_csrf_token': {
          result = {
            csrfToken: resolveDaemonCsrfToken(payload && payload.port)
          };
          break;
        }
        case 'save_config': {
          const patch = {};
          if (payload && Object.prototype.hasOwnProperty.call(payload, 'selectedModel')) {
            patch.selectedModel = payload.selectedModel;
          }
          if (payload && Array.isArray(payload.presets)) {
            patch.presets = payload.presets;
          }
          if (payload && typeof payload.activePresetId === 'string') {
            patch.activePresetId = payload.activePresetId;
          }
          if (payload && typeof payload.autoTranslate === 'boolean') {
            patch.autoTranslate = payload.autoTranslate;
          }
          const updatedCfg = saveConfig(patch, this.configFile, this.getAppLocale());
          if (typeof onConfigUpdated === 'function') {
            await onConfigUpdated(updatedCfg);
          }
          result = { ok: true, config: updatedCfg };
          break;
        }
        case 'check_update': {
          const checkRes = await checkForUpdates({
            pluginDir: this.pluginRoot,
            configFile: this.configFile,
            timeoutMs: 10000
          });
          if (checkRes.ok) {
            this.updateState = {
              checked: true,
              hasUpdate: !!checkRes.hasUpdate,
              localVersion: checkRes.localVersion,
              latestVersion: checkRes.latestVersion,
              isDismissed: false,
              releaseUrl: checkRes.releaseUrl || REPO_URL
            };
          }
          result = checkRes;
          break;
        }
        case 'dismiss_update': {
          const ver = (payload && typeof payload.version === 'string')
            ? payload.version
            : this.updateState.latestVersion;
          const updatedCfg = saveConfig({ dismissedUpdateVersion: ver || '' }, this.configFile, this.getAppLocale());
          this.updateState.isDismissed = true;
          if (typeof onConfigUpdated === 'function') {
            await onConfigUpdated(updatedCfg);
          }
          result = { ok: true };
          break;
        }
        case 'perform_update': {
          this.log('处理 perform_update: 开始更新翻译插件...');
          const targetDir = fs.existsSync(PLUGIN_INSTALL_DIR) ? PLUGIN_INSTALL_DIR : this.pluginRoot;
          const updateRes = await performUpdate({
            pluginDir: targetDir,
            configFile: this.configFile
          });
          this.updateState = {
            checked: true,
            hasUpdate: false,
            localVersion: updateRes.version,
            latestVersion: updateRes.version,
            isDismissed: false,
            releaseUrl: REPO_URL
          };
          result = { ok: true, version: updateRes.version };
          if (typeof onPluginUpdated === 'function') {
            await onPluginUpdated(updateRes);
          }
          break;
        }
        default:
          throw new Error(`未知的操作类型: ${action}`);
      }
    } catch (err) {
      this.log(`Bridge 操作 ${action} 异常: ${err.stack || err.message}`);
      error = err.message || String(err);
    }

    const callbackPayload = JSON.stringify(error ? { error } : result);
    try {
      if (typeof ctx.sendCallback === 'function') {
        await ctx.sendCallback(id, callbackPayload);
      } else if (typeof evaluateInPage === 'function') {
        await evaluateInPage(`window.__agyTranslatorCallback && window.__agyTranslatorCallback(${Number(id)}, ${callbackPayload});`);
      }
    } catch (cbErr) {
      this.log(`发送回调响应失败: ${cbErr.message}`);
    }
  }
}

module.exports = {
  appendPluginLog,
  resolveDaemonCsrfToken,
  TranslatorBridgeService
};
