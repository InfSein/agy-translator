/**
 * Antigravity 翻译插件一键卸载脚本
 * 1. 停止后台守护进程与 ASAR 监视任务
 * 2. 若当前存在 CDP 调试端口，即时移除已注入的 DOM 元素
 * 3. 仅剥离本插件的 app.asar 启动挂钩（保留 zh-cn-ui、account-manager 等其它插件补丁）
 * 4. 删除全局插件安装目录 ~/.gemini/config/plugins/agy-translator
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execSync, spawn } = require('child_process');
const { CdpInjector } = require('./src/cdp_injector');
const {
  TRANSLATOR_BTN_ID,
  TRANSLATOR_VIEW_ID,
  TRANSLATOR_STYLE_ID,
  DAEMON_PID_FILE,
  PLUGIN_INSTALL_DIR
} = require('./src/constants');
const { uninstallBootHook, resolveSystemNodeExe } = require('./src/boot_hook_installer');

const TARGET_DIR = PLUGIN_INSTALL_DIR;

async function uninstall() {
  console.log('=== 开始卸载 Antigravity 翻译插件 (agy-translator) ===');

  // 1. 停止常驻后台与监视进程
  for (const pidFile of [DAEMON_PID_FILE, path.join(os.tmpdir(), 'agy_translator_asar_watcher.pid')]) {
    if (fs.existsSync(pidFile)) {
      try {
        const pid = parseInt(fs.readFileSync(pidFile, 'utf8').trim(), 10);
        if (Number.isInteger(pid) && pid > 0) {
          try { process.kill(pid, 'SIGTERM'); } catch {}
        }
        fs.unlinkSync(pidFile);
      } catch {}
    }
  }

  if (process.platform === 'win32') {
    try {
      execSync('powershell "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like \'*agy-translator*main.mjs*\' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"', {
        stdio: 'ignore',
        windowsHide: true
      });
    } catch {}
  }
  console.log('✓ 已停止后台服务');

  // 2. 若存在 CDP 调试端口，移除页面注入元素
  try {
    const injector = new CdpInjector();
    if (injector.readDevToolsPort()) {
      await injector.connectAndInject();
      await injector.evaluate(`
        try {
          if (window.__agyTranslator && typeof window.__agyTranslator.cleanup === 'function') {
            window.__agyTranslator.cleanup();
          }
          ['${TRANSLATOR_BTN_ID}', '${TRANSLATOR_VIEW_ID}', '${TRANSLATOR_STYLE_ID}', 'agy-translator-preset-modal', 'agyt-floating-dropdown', 'agy-translator-toast'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.remove();
          });
          window.__agyTranslator = null;
        } catch(e) {}
      `);
      console.log('✓ 已从当前窗口移除翻译界面元素');
    }
    injector.stop();
  } catch {}

  // 3. 仅剥离本插件的启动挂钩
  try {
    const unhookRes = uninstallBootHook();
    if (unhookRes.status === 'uninstalled') {
      console.log('✓ 已从 app.asar 中移除翻译插件启动挂钩');
    } else {
      console.log(`✓ app.asar 挂钩检查完成 (${unhookRes.status})`);
    }
  } catch (err) {
    if (err && err.code === 'ASAR_LOCKED_BY_APP') {
      console.warn('! Antigravity 正在运行并占用 app.asar，启动挂钩清理未完成；请在关闭 Antigravity 后再次运行卸载脚本。');
    } else {
      console.warn('! 清理 app.asar 启动挂钩异常:', err.message);
    }
  }

  // 4. 删除插件目录
  if (fs.existsSync(TARGET_DIR)) {
    const isRunningInsideTarget = path.resolve(__dirname).startsWith(path.resolve(TARGET_DIR));
    try {
      fs.rmSync(TARGET_DIR, { recursive: true, force: true });
      console.log('✓ 插件目录已移除');
    } catch (e) {
      if (isRunningInsideTarget) {
        const nodeExe = resolveSystemNodeExe() || process.execPath;
        const cleanupCode = `const fs=require('fs');setTimeout(()=>{try{fs.rmSync(${JSON.stringify(TARGET_DIR)},{recursive:true,force:true});}catch(_){}process.exit(0);},500);`;
        const child = spawn(nodeExe, ['-e', cleanupCode], {
          cwd: os.tmpdir(),
          detached: true,
          stdio: 'ignore',
          windowsHide: true
        });
        child.unref();
        console.log('✓ 已调度退出后自动清理插件目录');
      } else {
        console.error('移除插件目录失败:', e.message);
      }
    }
  }

  console.log('=== 卸载完成 ===');
  process.exit(0);
}

uninstall();
