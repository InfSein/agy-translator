/**
 * Antigravity 翻译插件一键安装与热注入脚本
 * 1. 同步文件到全局插件目录 ~/.gemini/config/plugins/agy-translator
 * 2. 终止残留旧后台进程并初始化默认配置
 * 3. 安装与其它插件（zh-cn-ui、antigravity-account-manager）兼容共存的 Electron 主进程启动挂钩
 * 4. 若当前窗口开启了 CDP 调试端口则立即热注入，否则提示重启一次 Antigravity 生效
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execSync, spawn } = require('child_process');
const { readAppLocale, loadConfig, saveConfig } = require('./src/config_store');
const { CdpInjector } = require('./src/cdp_injector');
const { DAEMON_PID_FILE, PLUGIN_INSTALL_DIR } = require('./src/constants');
const {
  installBootHook,
  resolveSystemNodeExe,
  scheduleOneShotAsarPatch
} = require('./src/boot_hook_installer');

const SOURCE_DIR = __dirname;
const TARGET_DIR = PLUGIN_INSTALL_DIR;
const IGNORE_COPY_NAMES = new Set(['node_modules', '.git', '.workbuddy', '.idea', 'scratch']);

function copyRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  if (path.resolve(src) === path.resolve(dest)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
    for (const item of fs.readdirSync(src)) {
      if (IGNORE_COPY_NAMES.has(item) || item.endsWith('.tmp') || item.endsWith('.log')) continue;
      copyRecursive(path.join(src, item), path.join(dest, item));
    }
  } else {
    const parent = path.dirname(dest);
    if (!fs.existsSync(parent)) fs.mkdirSync(parent, { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

function stopOldDaemon() {
  if (fs.existsSync(DAEMON_PID_FILE)) {
    try {
      const pidStr = fs.readFileSync(DAEMON_PID_FILE, 'utf8').trim();
      const pid = parseInt(pidStr, 10);
      if (Number.isInteger(pid) && pid > 0) {
        try { process.kill(pid, 'SIGTERM'); } catch {}
      }
      fs.unlinkSync(DAEMON_PID_FILE);
    } catch {}
  }

  if (process.platform === 'win32') {
    try {
      execSync('powershell "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like \'*agy-translator*main.mjs*\' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"', {
        stdio: 'ignore',
        windowsHide: true
      });
    } catch {}
  }
}

function startNewDaemon() {
  const daemonScript = path.join(TARGET_DIR, 'sidecars', 'manager', 'main.mjs');
  if (!fs.existsSync(daemonScript)) return;
  try {
    const nodeExe = resolveSystemNodeExe();
    const execCmd = nodeExe || process.execPath;
    const env = nodeExe
      ? process.env
      : Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: '1' });
    const child = spawn(execCmd, [daemonScript], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env
    });
    child.unref();
  } catch {}
}

async function install() {
  console.log('=== 开始安装 Antigravity 翻译插件 (agy-translator) ===');
  console.log('目标目录:', TARGET_DIR);

  // 1. 停止旧守护进程
  stopOldDaemon();

  // 2. 同步插件文件
  copyRecursive(SOURCE_DIR, TARGET_DIR);
  console.log('✓ 插件文件已同步至插件目录');

  // 3. 确保默认配置文件就绪（保留用户已有配置与预设；首次安装时按客户端语言生成默认预设）
  const appLocale = readAppLocale();
  const cfg = saveConfig(loadConfig(undefined, appLocale), undefined, appLocale);
  console.log(`✓ 配置已就绪，当前预设数量: ${cfg.presets.length}`);

  // 4. 安装 Electron 主进程启动挂钩
  const hookScriptPath = path.join(TARGET_DIR, 'src', 'main_boot_hook.js');
  let bootHookPendingRestart = false;
  try {
    const hookRes = installBootHook({ hookScriptPath, force: true });
    if (hookRes.ok) {
      console.log(`✓ Electron 主进程启动挂钩状态: ${hookRes.status} (${hookRes.asarPath})`);
      bootHookPendingRestart = true;
    } else {
      console.log(`! 跳过安装启动挂钩 (${hookRes.reason || 'unknown'})`);
    }
  } catch (hookErr) {
    if (hookErr && hookErr.code === 'ASAR_LOCKED_BY_APP') {
      const scheduled = scheduleOneShotAsarPatch({ waitForUnpatched: false, hookScriptPath });
      if (scheduled) {
        console.log('! 检测到 Antigravity 正在运行并占用 app.asar，已调度退出后自动补写挂钩任务');
      } else {
        console.warn('! 检测到 Antigravity 正在运行并占用 app.asar，请在关闭 Antigravity 后再次运行 install.js');
      }
      bootHookPendingRestart = true;
    } else {
      console.warn('! 安装 Electron 启动挂钩异常:', hookErr.message);
    }
  }

  // 5. 若存在 CDP 调试端口则立即热注入
  const injector = new CdpInjector();
  const port = injector.readDevToolsPort();
  if (port) {
    try {
      await injector.connectAndInject();
      console.log('✓ 翻译入口已热注入到当前 Antigravity 窗口中');
      setTimeout(() => {
        injector.stop();
        startNewDaemon();
        console.log('=== 安装完成 ===');
        process.exit(0);
      }, 1200);
      return;
    } catch {}
  }

  injector.stop();
  startNewDaemon();
  if (bootHookPendingRestart) {
    console.log('! 请完全退出并重新打开一次 Antigravity，即可在侧边栏“新建对话”下方看到“翻译”入口。');
  }
  console.log('=== 安装完成 ===');
  process.exit(0);
}

install();
