/**
 * Electron 主进程启动挂钩模块
 * 在 Antigravity 2.33.0+ 默认关闭远程调试端口的情况下，通过 Electron 主进程生命周期
 * 向主窗口 WebContentsView / BrowserWindow 注入快捷翻译界面并提供持久化配置与内置更新桥接。
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const {
  CONSOLE_BRIDGE_PREFIX,
  PLUGIN_INSTALL_DIR
} = require('./constants');
const {
  appendPluginLog,
  TranslatorBridgeService
} = require('./bridge_handler');
const { scheduleOneShotAsarPatch } = require('./boot_hook_installer');

let electron = null;
try {
  const mod = require('electron');
  if (mod && typeof mod === 'object' && mod.app) {
    electron = mod;
  }
} catch {}

function resolvePluginRoot() {
  if (fs.existsSync(path.join(PLUGIN_INSTALL_DIR, 'src', 'ui_script.js'))) {
    return PLUGIN_INSTALL_DIR;
  }
  return path.resolve(__dirname, '..');
}

/**
 * 判断页面 URL 是否属于 Antigravity 主界面本地服务
 */
function isAllowedHubUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  if (
    rawUrl === 'about:blank' ||
    rawUrl.startsWith('data:') ||
    rawUrl.startsWith('devtools://') ||
    rawUrl.startsWith('plugin://')
  ) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    const proto = parsed.protocol.toLowerCase();
    if (proto !== 'http:' && proto !== 'https:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return host === '127.0.0.1' || host === 'localhost' || host === '[::1]' || host === '::1';
  } catch {
    return false;
  }
}

function isEligibleHubWebContents(wc, defaultSession) {
  if (!wc) return false;
  if (typeof wc.isDestroyed === 'function' && wc.isDestroyed()) return false;
  try {
    if (typeof wc.getType === 'function') {
      const wcType = wc.getType();
      if (wcType !== 'window' && wcType !== 'browserView') return false;
    }
  } catch {}
  if (defaultSession && wc.session && wc.session !== defaultSession) {
    return false;
  }
  const url = typeof wc.getURL === 'function' ? wc.getURL() : '';
  return isAllowedHubUrl(url);
}

/**
 * 兼容 Electron >= 35 单参数事件对象与旧版多参数签名的 console-message 消息提取
 */
function extractConsoleBridgePayload(args) {
  if (!Array.isArray(args) || args.length === 0) return null;
  const first = args[0];
  const rawMessage = (first && typeof first === 'object' && typeof first.message === 'string')
    ? first.message
    : (typeof args[2] === 'string' ? args[2] : '');
  if (!rawMessage || !rawMessage.startsWith(CONSOLE_BRIDGE_PREFIX)) {
    return null;
  }
  return rawMessage.slice(CONSOLE_BRIDGE_PREFIX.length);
}

function clearPluginSrcCache(pluginRoot) {
  const srcPrefix = path.resolve(path.join(pluginRoot, 'src')) + path.sep;
  for (const cacheKey of Object.keys(require.cache)) {
    if (path.resolve(cacheKey).startsWith(srcPrefix)) {
      delete require.cache[cacheKey];
    }
  }
}

function startMainBootHook() {
  if (!electron || !electron.app) return false;
  if (global.__AGY_TRANSLATOR_BOOT_HOOK_LOADED__) return false;
  global.__AGY_TRANSLATOR_BOOT_HOOK_LOADED__ = true;

  const pluginRoot = resolvePluginRoot();
  const log = (msg) => appendPluginLog('BootHook', msg);

  log(`主进程启动挂钩初始化, pluginRoot=${pluginRoot}`);

  let bridgeService = new TranslatorBridgeService({
    logTag: 'BootHook',
    pluginRoot,
    logger: log
  });

  const hookedHubWebContents = new Set();
  let postUpdateScheduled = false;

  const extractPortFromUrl = (rawUrl) => {
    try {
      const u = new URL(rawUrl);
      return Number(u.port) || 0;
    } catch {
      return 0;
    }
  };

  const getBootInjectionCode = (url = '') => {
    return bridgeService.getInjectionCode('window.__agyTranslatorConsoleBridgeEnabled = true;\n', {
      port: extractPortFromUrl(url)
    });
  };

  const evaluateInWebContents = async (wc, expression) => {
    if (!wc || (typeof wc.isDestroyed === 'function' && wc.isDestroyed())) return;
    return wc.executeJavaScript(expression, true);
  };

  const broadcastScript = async (expression) => {
    for (const wc of Array.from(hookedHubWebContents)) {
      if (!wc || (typeof wc.isDestroyed === 'function' && wc.isDestroyed())) {
        hookedHubWebContents.delete(wc);
        continue;
      }
      await evaluateInWebContents(wc, expression).catch(() => {});
    }
  };

  const handlePluginUpdated = async () => {
    try {
      const latestRoot = resolvePluginRoot();
      clearPluginSrcCache(latestRoot);
      const { TranslatorBridgeService: FreshBridgeService } = require(path.join(latestRoot, 'src', 'bridge_handler.js'));
      const prevState = bridgeService.getPublicUpdateState();
      bridgeService.stop();
      bridgeService = new FreshBridgeService({
        logTag: 'BootHook',
        pluginRoot: latestRoot,
        logger: log
      });
      bridgeService.updateState = {
        ...bridgeService.updateState,
        ...prevState,
        hasUpdate: false,
        isDismissed: false
      };
      for (const wc of Array.from(hookedHubWebContents)) {
        if (!wc || (typeof wc.isDestroyed === 'function' && wc.isDestroyed())) {
          hookedHubWebContents.delete(wc);
          continue;
        }
        const wcUrl = typeof wc.getURL === 'function' ? wc.getURL() : '';
        await evaluateInWebContents(wc, getBootInjectionCode(wcUrl)).catch(() => {});
      }
      log('已完成所有打开窗口的翻译界面热重载');
    } catch (err) {
      log(`更新后热重载 UI 异常: ${err.message}`);
    }
  };

  const injectIntoWebContents = (wc) => {
    if (!wc || wc.__agyTranslatorHooked) return;
    wc.__agyTranslatorHooked = true;

    try {
      if (typeof wc.getType === 'function' && wc.getType() === 'webview') return;
    } catch {}

    wc.on('destroyed', () => {
      hookedHubWebContents.delete(wc);
    });

    wc.on('console-message', (...args) => {
      const payloadStr = extractConsoleBridgePayload(args);
      if (!payloadStr) return;
      bridgeService.handleBridgeCall(payloadStr, {
        evaluateInPage: (expr) => evaluateInWebContents(wc, expr),
        onPluginUpdated: handlePluginUpdated
      });
    });

    const tryInject = () => {
      const defaultSession = electron.session ? electron.session.defaultSession : null;
      if (!isEligibleHubWebContents(wc, defaultSession)) return;
      hookedHubWebContents.add(wc);
      const wcUrl = typeof wc.getURL === 'function' ? wc.getURL() : '';
      evaluateInWebContents(wc, getBootInjectionCode(wcUrl)).catch((err) => {
        log(`向 WebContents 注入失败: ${err && err.message}`);
      });
    };

    wc.on('dom-ready', tryInject);
    wc.on('did-finish-load', tryInject);
    wc.on('did-navigate-in-page', tryInject);
  };

  const schedulePostUpdateIfPending = () => {
    if (postUpdateScheduled) return;
    try {
      const pendingDir = path.join(
        process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
        'antigravity-updater',
        'pending'
      );
      if (!fs.existsSync(pendingDir)) return;
      const files = fs.readdirSync(pendingDir);
      const hasUpdatePayload = files.some((f) => f.endsWith('.exe') || f === 'update-info.json');
      if (!hasUpdatePayload) return;

      const targetHookPath = path.join(resolvePluginRoot(), 'src', 'main_boot_hook.js');
      if (scheduleOneShotAsarPatch({ waitForUnpatched: true, hookScriptPath: targetHookPath })) {
        postUpdateScheduled = true;
        log('检测到待生效的 Antigravity 客户端更新，已调度退出后自动补写翻译插件挂钩');
      }
    } catch {}
  };

  electron.app.on('web-contents-created', (_event, contents) => {
    injectIntoWebContents(contents);
  });

  electron.app.on('browser-window-created', (_event, win) => {
    if (win && win.webContents) {
      injectIntoWebContents(win.webContents);
    }
  });

  electron.app.on('before-quit', schedulePostUpdateIfPending);
  electron.app.on('will-quit', schedulePostUpdateIfPending);

  bridgeService.scheduleStartupUpdateCheck(async (updateState) => {
    if (updateState.hasUpdate && !updateState.isDismissed) {
      await broadcastScript(
        `window.__agyTranslator && typeof window.__agyTranslator.setUpdateInfo === 'function' && window.__agyTranslator.setUpdateInfo(${JSON.stringify(updateState)});`
      );
    }
  });

  return true;
}

if (electron && electron.app) {
  startMainBootHook();
}

module.exports = {
  resolvePluginRoot,
  isAllowedHubUrl,
  isEligibleHubWebContents,
  extractConsoleBridgePayload,
  clearPluginSrcCache,
  startMainBootHook
};
