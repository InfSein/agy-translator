/**
 * 常量定义模块
 * 统一管理插件路径、仓库信息、Electron 启动挂钩标记与前端 DOM 标识
 */
const path = require('path');
const os = require('os');

const HOME_DIR = os.homedir();
const APPDATA_DIR = process.env.APPDATA || path.join(HOME_DIR, 'AppData', 'Roaming');
const LOCALAPPDATA_DIR = process.env.LOCALAPPDATA || path.join(HOME_DIR, 'AppData', 'Local');

// 插件数据与安装目录
const GEMINI_CONFIG_DIR = path.join(HOME_DIR, '.gemini');
const AGY_CONFIG_DIR = path.join(GEMINI_CONFIG_DIR, 'antigravity');
const CONFIG_FILE = path.join(AGY_CONFIG_DIR, 'translator-config.json');
const DAEMON_PID_FILE = path.join(AGY_CONFIG_DIR, 'translator-daemon.pid');
const LOG_FILE = path.join(AGY_CONFIG_DIR, 'translator.log');
const PLUGIN_INSTALL_DIR = path.join(HOME_DIR, '.gemini', 'config', 'plugins', 'agy-translator');

// 仓库元数据（用于静默检查更新与一键更新）
const REPO_OWNER = 'InfSein';
const REPO_NAME = 'agy-translator';
const REPO_BRANCH = 'master';
const REPO_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}`;

// Antigravity 客户端路径、应用状态存储与调试端口文件
const AGY_USER_DATA_DIR = process.platform === 'darwin'
  ? path.join(HOME_DIR, 'Library', 'Application Support', 'Antigravity')
  : process.platform === 'linux'
    ? path.join(process.env.XDG_CONFIG_HOME || path.join(HOME_DIR, '.config'), 'Antigravity')
    : path.join(APPDATA_DIR, 'Antigravity');
const DEVTOOLS_PORT_FILE = path.join(AGY_USER_DATA_DIR, 'DevToolsActivePort');
const APP_STORAGE_FILE = path.join(AGY_USER_DATA_DIR, 'app_storage.json');
const APP_LOCALE_KEY = 'agy.locale';
const AGY_PROGRAM_DIR = path.join(LOCALAPPDATA_DIR, 'Programs', 'antigravity');
const DEFAULT_ASAR_PATH = path.join(AGY_PROGRAM_DIR, 'resources', 'app.asar');

// Electron 主进程启动挂钩标记与双向通信前缀（独立命名，与 zh-cn-ui、account-manager 完全隔离）
const ASAR_HOOK_MARKER = '/*__AGY_TRANSLATOR_BOOT_HOOK__*/';
const CONSOLE_BRIDGE_PREFIX = '__AGY_TRANSLATOR_BRIDGE__:';
const BRIDGE_NAME = '__agyTranslatorBridge';

// 前端侧边栏锚点与视图元素 ID
const NEW_CONV_BUTTON_SELECTOR = '[data-testid="new-conversation-button"]';
const SIDEBAR_NAV_SELECTOR = '[data-testid="sidebar-navigation-items"]';
const SIDEBAR_SPLIT_SELECTOR = '[data-testid="sidebar-split"]';
const TRANSLATOR_BTN_ID = 'agy-translator-sidebar-btn';
const TRANSLATOR_VIEW_ID = 'agy-translator-workspace';
const TRANSLATOR_STYLE_ID = 'agy-translator-style';

module.exports = {
  HOME_DIR,
  APPDATA_DIR,
  LOCALAPPDATA_DIR,
  GEMINI_CONFIG_DIR,
  AGY_CONFIG_DIR,
  CONFIG_FILE,
  DAEMON_PID_FILE,
  LOG_FILE,
  PLUGIN_INSTALL_DIR,
  REPO_OWNER,
  REPO_NAME,
  REPO_BRANCH,
  REPO_URL,
  AGY_USER_DATA_DIR,
  DEVTOOLS_PORT_FILE,
  APP_STORAGE_FILE,
  APP_LOCALE_KEY,
  AGY_PROGRAM_DIR,
  DEFAULT_ASAR_PATH,
  ASAR_HOOK_MARKER,
  CONSOLE_BRIDGE_PREFIX,
  BRIDGE_NAME,
  NEW_CONV_BUTTON_SELECTOR,
  SIDEBAR_NAV_SELECTOR,
  SIDEBAR_SPLIT_SELECTOR,
  TRANSLATOR_BTN_ID,
  TRANSLATOR_VIEW_ID,
  TRANSLATOR_STYLE_ID
};
