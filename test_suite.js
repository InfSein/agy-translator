/**
 * Antigravity Translator 自动化测试套件
 * 覆盖语言预设、配置持久化、模型优选、多插件 ASAR 挂钩共存、更新版本号比对、Bridge 通信与注入脚本语法校验。
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  SUPPORTED_LANGUAGES,
  DEFAULT_PRESETS,
  getDefaultPresets,
  buildDefaultPresetName,
  sanitizePresets,
  buildTranslationSystemPrompt,
  pickFastestDefaultModel
} = require('./src/languages');
const {
  SUPPORTED_UI_LANGUAGES,
  I18N_MESSAGES,
  LANGUAGE_LABELS,
  LANGUAGE_SHORT_LABELS,
  normalizeLang,
  translate
} = require('./src/i18n');
const { readAppLocale, loadConfig, saveConfig } = require('./src/config_store');
const {
  buildAsarHeaderBuffer,
  computeIntegrity,
  parseAsar,
  installBootHook,
  uninstallBootHook,
  isBootHookInstalled
} = require('./src/boot_hook_installer');
const { compareSemver, getLocalVersion } = require('./src/updater');
const { TranslatorBridgeService, resolveDaemonCsrfToken } = require('./src/bridge_handler');
const { isAllowedHubUrl, extractConsoleBridgePayload } = require('./src/main_boot_hook');
const { getClientInjectionScript } = require('./src/ui_script');
const { CONSOLE_BRIDGE_PREFIX, ASAR_HOOK_MARKER, APP_LOCALE_KEY } = require('./src/constants');

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'agy-translator-test-'));
}

function buildSyntheticAsar(mainCode) {
  const mainBuf = Buffer.from(mainCode, 'utf8');
  const otherBuf = Buffer.from('module.exports = {};', 'utf8');
  const header = {
    files: {
      dist: {
        files: {
          'other.js': {
            size: otherBuf.length,
            offset: '0',
            integrity: computeIntegrity(otherBuf)
          },
          'main.js': {
            size: mainBuf.length,
            offset: String(otherBuf.length),
            integrity: computeIntegrity(mainBuf)
          }
        }
      }
    }
  };
  const headerBuf = buildAsarHeaderBuffer(JSON.stringify(header));
  return Buffer.concat([headerBuf, otherBuf, mainBuf]);
}

function readMainFromAsar(asarPath) {
  const buf = fs.readFileSync(asarPath);
  const { dataOffset, header } = parseAsar(buf);
  const entry = header.files.dist.files['main.js'];
  const start = dataOffset + Number(entry.offset);
  return buf.toString('utf8', start, start + Number(entry.size));
}

// 1. 语言与默认预设测试
test('默认预设支持多语言生成与中文兼容列表', () => {
  assert.strictEqual(DEFAULT_PRESETS.length, 3);
  assert.deepStrictEqual(
    DEFAULT_PRESETS.map((p) => p.name),
    ['自动→中', '中→英', '中→日']
  );
  assert.deepStrictEqual(
    getDefaultPresets('zh-CN').map((p) => p.name),
    ['自动→中', '中→英', '中→日']
  );
  assert.deepStrictEqual(
    getDefaultPresets('en').map((p) => p.name),
    ['Auto→EN', 'EN→ZH', 'EN→JA']
  );
  assert.strictEqual(buildDefaultPresetName('en', 'zh-CN', 'zh-CN'), '英→中');
  assert.strictEqual(buildDefaultPresetName('auto', 'ja', 'zh-CN'), '自动→日');
  assert.strictEqual(buildDefaultPresetName('auto', 'en'), 'Auto→EN');
});

test('预设规范化处理重复 ID、非法语言与空列表', () => {
  const cleaned = sanitizePresets([
    { id: 'dup', name: '', sourceLang: 'en', targetLang: 'zh-CN' },
    { id: 'dup', name: '法译日', sourceLang: 'fr', targetLang: 'ja' },
    { id: 'bad', name: 'Bad', sourceLang: 'invalid', targetLang: 'auto' }
  ], 'zh-CN');
  assert.strictEqual(cleaned.length, 3);
  assert.strictEqual(cleaned[0].name, '英→中');
  assert.notStrictEqual(cleaned[0].id, cleaned[1].id);
  assert.strictEqual(cleaned[2].sourceLang, 'auto');
  assert.strictEqual(cleaned[2].targetLang, 'zh-CN');

  const fallbackEn = sanitizePresets([]);
  assert.strictEqual(fallbackEn.length, 3);
  assert.strictEqual(fallbackEn[0].name, 'Auto→EN');
});

// 1.5 多语言国际化与 Antigravity 应用语言读取测试
test('i18n 语言代码规范化、词条完整度与英文回退', () => {
  assert.strictEqual(normalizeLang(null), 'en');
  assert.strictEqual(normalizeLang(''), 'en');
  assert.strictEqual(normalizeLang('unknown-XX'), 'en');
  assert.strictEqual(normalizeLang('en-US'), 'en');
  assert.strictEqual(normalizeLang('zh'), 'zh-CN');
  assert.strictEqual(normalizeLang('zh_CN'), 'zh-CN');
  assert.strictEqual(normalizeLang('zh-Hans'), 'zh-CN');
  assert.strictEqual(normalizeLang('zh-TW'), 'zh-TW');
  assert.strictEqual(normalizeLang('zh-HK'), 'zh-TW');
  assert.strictEqual(normalizeLang('zh-Hant-TW'), 'zh-TW');
  assert.strictEqual(normalizeLang('ja-JP'), 'ja');
  assert.strictEqual(normalizeLang('ko-KR'), 'ko');
  assert.strictEqual(normalizeLang('es-419'), 'es');
  assert.strictEqual(normalizeLang('fr-FR'), 'fr');
  assert.strictEqual(normalizeLang('de-DE'), 'de');
  assert.strictEqual(normalizeLang('pt-PT'), 'pt-BR');
  assert.strictEqual(normalizeLang('ru-RU'), 'ru');

  const enKeys = Object.keys(I18N_MESSAGES.en);
  const langCodes = SUPPORTED_LANGUAGES.map((l) => l.code);
  for (const uiLang of SUPPORTED_UI_LANGUAGES) {
    const dict = I18N_MESSAGES[uiLang.code];
    assert.ok(dict, `缺少界面语言词典: ${uiLang.code}`);
    for (const k of enKeys) {
      assert.strictEqual(typeof dict[k], 'string', `${uiLang.code} 缺少词条 ${k}`);
      assert.ok(dict[k].length > 0, `${uiLang.code} 词条 ${k} 为空`);
    }
    for (const code of langCodes) {
      assert.ok(LANGUAGE_LABELS[uiLang.code][code], `${uiLang.code} 缺少语言名称 ${code}`);
      assert.ok(LANGUAGE_SHORT_LABELS[uiLang.code][code], `${uiLang.code} 缺少语言简称 ${code}`);
    }
  }

  assert.strictEqual(translate('en', 'charCount', { count: 12 }), '12 chars');
  assert.strictEqual(translate('zh-CN', 'charCount', { count: 12 }), '12 字');
  assert.strictEqual(translate('unsupported', 'sidebarBtnLabel'), 'Translate');
});

test('readAppLocale 读取 app_storage.json 并在缺失/异常/低版本时回退英文', () => {
  const tmp = makeTempDir();
  try {
    // 1. 文件不存在 -> 英文
    assert.strictEqual(readAppLocale(path.join(tmp, 'missing.json')), 'en');

    // 2. 低版本客户端 app_storage.json 无 agy.locale 字段 -> 英文
    const oldAppFile = path.join(tmp, 'old_app_storage.json');
    fs.writeFileSync(oldAppFile, JSON.stringify({ 'agy.onboarding.welcomeModalSeen': 'true' }), 'utf8');
    assert.strictEqual(readAppLocale(oldAppFile), 'en');

    // 3. 文件损坏 -> 英文（不抛异常）
    const brokenFile = path.join(tmp, 'broken_app_storage.json');
    fs.writeFileSync(brokenFile, '{not valid json', 'utf8');
    const origErr = console.error;
    console.error = () => {};
    try {
      assert.strictEqual(readAppLocale(brokenFile), 'en');
    } finally {
      console.error = origErr;
    }

    // 4. 正常读取并规范化
    const zhFile = path.join(tmp, 'zh_app_storage.json');
    fs.writeFileSync(zhFile, JSON.stringify({ [APP_LOCALE_KEY]: 'zh-CN' }), 'utf8');
    assert.strictEqual(readAppLocale(zhFile), 'zh-CN');

    const jaFile = path.join(tmp, 'ja_app_storage.json');
    fs.writeFileSync(jaFile, JSON.stringify({ [APP_LOCALE_KEY]: 'ja-JP' }), 'utf8');
    assert.strictEqual(readAppLocale(jaFile), 'ja');

    // 5. 不支持的语言值 -> 英文
    const unknownFile = path.join(tmp, 'unknown_app_storage.json');
    fs.writeFileSync(unknownFile, JSON.stringify({ [APP_LOCALE_KEY]: 'tlh-KL' }), 'utf8');
    assert.strictEqual(readAppLocale(unknownFile), 'en');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('翻译提示词构建与高速模型优选', () => {
  const autoPrompt = buildTranslationSystemPrompt('auto', 'zh-CN');
  assert.ok(autoPrompt.includes('Detect the source language automatically'));
  assert.ok(autoPrompt.includes('Simplified Chinese'));

  const directPrompt = buildTranslationSystemPrompt('zh-CN', 'ja');
  assert.ok(directPrompt.includes('from Simplified Chinese into Japanese'));

  const fastest = pickFastestDefaultModel([
    { model: 'M1', modelId: 'gemini-4-neon-xhigh', label: 'Gemini Neon (XHigh)' },
    { model: 'M2', modelId: 'claude-opus-5-5-high', label: 'Claude Opus 5.5 (High)' },
    { model: 'M3', modelId: 'gemini-4-hydrogen-low', label: 'Gemini Hydrogen (Low)' },
    { model: 'M4', modelId: 'gemini-4-carbon-low', label: 'Gemini Carbon (Low)' }
  ]);
  assert.strictEqual(fastest.model, 'M3');
});

// 2. 配置持久化测试
test('配置持久化保存模型记忆与预设增删改', () => {
  const tmp = makeTempDir();
  const cfgFile = path.join(tmp, 'translator-config.json');
  try {
    const def = loadConfig(cfgFile);
    assert.strictEqual(def.presets.length, 3);
    assert.strictEqual(def.selectedModel, null);

    const customPresets = [
      ...def.presets,
      { id: 'preset-en-ko', name: '英→韩', sourceLang: 'en', targetLang: 'ko' }
    ];
    const saved = saveConfig({
      selectedModel: { model: 'MODEL_PLACEHOLDER_M527', modelId: 'gemini-4-hydrogen-low', label: 'Gemini Hydrogen (Low)' },
      presets: customPresets,
      activePresetId: 'preset-en-ko',
      autoTranslate: false
    }, cfgFile);

    assert.strictEqual(saved.selectedModel.model, 'MODEL_PLACEHOLDER_M527');
    assert.strictEqual(saved.presets.length, 4);
    assert.strictEqual(saved.activePresetId, 'preset-en-ko');
    assert.strictEqual(saved.autoTranslate, false);

    // 重新读取确认已落盘
    const reloaded = loadConfig(cfgFile);
    assert.strictEqual(reloaded.selectedModel.label, 'Gemini Hydrogen (Low)');
    assert.strictEqual(reloaded.activePresetId, 'preset-en-ko');

    // 删除当前激活预设后自动回退到首个预设
    const afterDel = saveConfig({
      presets: customPresets.slice(0, 2)
    }, cfgFile);
    assert.strictEqual(afterDel.presets.length, 2);
    assert.strictEqual(afterDel.activePresetId, afterDel.presets[0].id);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// 3. 多插件 ASAR 启动挂钩共存测试
test('ASAR 启动挂钩与 zh-cn-ui 和 account-manager 完整共存与无损卸载', () => {
  const tmp = makeTempDir();
  const asarPath = path.join(tmp, 'app.asar');
  try {
    const zhLine = '/*__AGY_ZH_CN_BOOT_HOOK__*/console.log("zh");\n';
    const accLine = '/*__AGY_ACCOUNT_MANAGER_BOOT_HOOK__*/console.log("acc");\n';
    const origBody = '"use strict";\nconsole.log("app");\n';
    fs.writeFileSync(asarPath, buildSyntheticAsar(zhLine + accLine + origBody));

    assert.strictEqual(isBootHookInstalled(asarPath), false);

    const res1 = installBootHook({ asarPath, hookScriptPath: '/fake/main_boot_hook.js' });
    assert.strictEqual(res1.ok, true);
    assert.strictEqual(res1.status, 'patched');
    assert.strictEqual(isBootHookInstalled(asarPath), true);

    const patchedMain = readMainFromAsar(asarPath);
    const lines = patchedMain.split('\n');
    // zh-cn-ui 必须保持在第一行，account-manager 在第二行，translator 在第三行
    assert.ok(lines[0].startsWith('/*__AGY_ZH_CN_BOOT_HOOK__*/'));
    assert.ok(lines[1].startsWith('/*__AGY_ACCOUNT_MANAGER_BOOT_HOOK__*/'));
    assert.ok(lines[2].startsWith(ASAR_HOOK_MARKER));

    // 重复安装应保持幂等
    const res2 = installBootHook({ asarPath, hookScriptPath: '/fake/main_boot_hook.js' });
    assert.strictEqual(res2.ok, true);
    assert.strictEqual(res2.status, 'already-patched');

    // 卸载仅移除本插件挂钩行，保留其它插件
    const unRes = uninstallBootHook({ asarPath });
    assert.strictEqual(unRes.ok, true);
    assert.strictEqual(unRes.status, 'uninstalled');
    assert.strictEqual(isBootHookInstalled(asarPath), false);

    const afterUninstall = readMainFromAsar(asarPath);
    assert.strictEqual(afterUninstall, zhLine + accLine + origBody);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// 4. 更新版本号比对测试
test('语义化版本号读取与比对正确', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
  const pluginMeta = JSON.parse(fs.readFileSync(path.join(__dirname, 'plugin.json'), 'utf8'));
  assert.strictEqual(pkg.version, pluginMeta.version);
  assert.strictEqual(getLocalVersion(__dirname), pkg.version);
  assert.strictEqual(compareSemver('1.0.1', '1.0.0'), 1);
  assert.strictEqual(compareSemver('1.2.0', '1.1.9'), 1);
  assert.strictEqual(compareSemver('1.0.0', '1.0.0'), 0);
  assert.strictEqual(compareSemver('1.0.0-beta.1', '1.0.0'), -1);
});

// 5. 主进程挂钩辅助函数测试
test('主进程 URL 过滤与 console-message 协议解析', () => {
  assert.strictEqual(isAllowedHubUrl('https://127.0.0.1:54382/'), true);
  assert.strictEqual(isAllowedHubUrl('http://localhost:5387/'), true);
  assert.strictEqual(isAllowedHubUrl('https://google.com/'), false);
  assert.strictEqual(isAllowedHubUrl('devtools://devtools/bundled/inspector.html'), false);

  const payload = JSON.stringify({ id: 1, action: 'get_state' });
  assert.strictEqual(
    extractConsoleBridgePayload([{ message: CONSOLE_BRIDGE_PREFIX + payload }]),
    payload
  );
  assert.strictEqual(
    extractConsoleBridgePayload([{}, 1, CONSOLE_BRIDGE_PREFIX + payload]),
    payload
  );
  assert.strictEqual(extractConsoleBridgePayload([{ message: 'ordinary log' }]), null);
});

// 6. Bridge 服务读写与回调测试
test('TranslatorBridgeService 正确处理 get_state、appLocale 与 save_config', async () => {
  const tmp = makeTempDir();
  const cfgFile = path.join(tmp, 'translator-config.json');
  const appStorageFile = path.join(tmp, 'app_storage.json');
  try {
    // 无 app_storage.json 时默认回退英文
    const bridgeFallback = new TranslatorBridgeService({
      pluginRoot: __dirname,
      configFile: cfgFile,
      appStorageFile,
      logger: () => {}
    });
    const fallbackResponses = [];
    await bridgeFallback.handleBridgeCall(JSON.stringify({ id: 1, action: 'get_state' }), {
      sendCallback: async (id, payload) => { fallbackResponses.push({ id, data: JSON.parse(payload) }); }
    });
    assert.strictEqual(fallbackResponses[0].data.appLocale, 'en');
    assert.strictEqual(fallbackResponses[0].data.config.presets[0].name, 'Auto→EN');

    // 写入客户端语言设置后自动识别
    fs.writeFileSync(appStorageFile, JSON.stringify({ [APP_LOCALE_KEY]: 'zh-CN' }), 'utf8');
    const bridge = new TranslatorBridgeService({
      pluginRoot: __dirname,
      configFile: cfgFile,
      appStorageFile,
      logger: () => {}
    });

    const responses = [];
    const sendCallback = async (id, payload) => {
      responses.push({ id, data: JSON.parse(payload) });
    };

    await bridge.handleBridgeCall(JSON.stringify({ id: 1, action: 'get_state' }), { sendCallback });
    assert.strictEqual(responses[0].id, 1);
    assert.strictEqual(responses[0].data.appLocale, 'zh-CN');
    assert.strictEqual(responses[0].data.config.presets.length, 3);

    await bridge.handleBridgeCall(JSON.stringify({
      id: 2,
      action: 'save_config',
      payload: {
        selectedModel: { model: 'MODEL_PLACEHOLDER_M527', modelId: 'gemini-4-hydrogen-low', label: 'Gemini Hydrogen (Low)' },
        autoTranslate: false
      }
    }), { sendCallback });
    assert.strictEqual(responses[1].data.ok, true);
    assert.strictEqual(responses[1].data.config.selectedModel.model, 'MODEL_PLACEHOLDER_M527');
    assert.strictEqual(responses[1].data.config.autoTranslate, false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// 6.5 Daemon CSRF Token 解析测试
test('resolveDaemonCsrfToken 按端口精确匹配与回退解析', () => {
  const tmp = makeTempDir();
  try {
    fs.writeFileSync(path.join(tmp, 'hub_54382.json'), JSON.stringify({
      pid: process.pid,
      httpPort: 54382,
      httpsPort: 0,
      csrfToken: 'tok-exact-54382'
    }));
    fs.writeFileSync(path.join(tmp, 'hub_51111.json'), JSON.stringify({
      pid: 999999,
      httpPort: 51111,
      httpsPort: 0,
      csrfToken: 'tok-old-51111'
    }));
    assert.strictEqual(resolveDaemonCsrfToken(54382, tmp), 'tok-exact-54382');
    assert.strictEqual(resolveDaemonCsrfToken(51111, tmp), 'tok-old-51111');
    // 未指定端口时优先返回存活 PID 的 token
    assert.strictEqual(resolveDaemonCsrfToken(0, tmp), 'tok-exact-54382');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// 7. 前端注入脚本编译语法校验
test('前端注入脚本可无错编译且包含多语言与核心入口标识', () => {
  const codeEn = getClientInjectionScript({
    lang: 'en',
    config: loadConfig(path.join(os.tmpdir(), 'non-existent-translator-cfg.json'), 'en')
  });
  assert.ok(typeof codeEn === 'string' && codeEn.length > 5000);
  assert.doesNotThrow(() => new Function(codeEn));
  assert.ok(codeEn.includes('new-conversation-button'));
  assert.ok(codeEn.includes('StreamModelResponse'));
  assert.ok(codeEn.includes('GetCascadeModelConfigData'));
  assert.ok(codeEn.includes(APP_LOCALE_KEY));
  assert.ok(codeEn.includes('nativeStorage'));
  assert.ok(codeEn.includes('"initialLang":"en"'));
  assert.ok(codeEn.includes('Auto→EN'));

  const codeZh = getClientInjectionScript({
    lang: 'zh-CN',
    config: loadConfig(path.join(os.tmpdir(), 'non-existent-translator-cfg.json'), 'zh-CN')
  });
  assert.doesNotThrow(() => new Function(codeZh));
  assert.ok(codeZh.includes('"initialLang":"zh-CN"'));
  assert.ok(codeZh.includes('自动→中'));
});

(async () => {
  let passed = 0;
  let failed = 0;
  for (const t of tests) {
    try {
      await t.fn();
      passed += 1;
      console.log(`PASS: ${t.name}`);
    } catch (err) {
      failed += 1;
      console.error(`FAIL: ${t.name}\n  ${err && err.stack ? err.stack : err}`);
    }
  }
  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})();
