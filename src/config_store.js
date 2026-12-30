/**
 * 翻译插件配置持久化与应用语言读取模块
 * 1. 将用户选定的模型、语言预设、当前激活预设、自动翻译开关与更新忽略状态
 *    持久化至 ~/.gemini/antigravity/translator-config.json，避免随机本地端口导致 localStorage 失效。
 * 2. 直接读取 Antigravity 应用存储（app_storage.json）中的 agy.locale，
 *    使插件文案与客户端语言设置保持一致（读取失败或低版本无此设置时默认回退英文）。
 */
const fs = require('fs');
const path = require('path');
const { CONFIG_FILE, APP_STORAGE_FILE, APP_LOCALE_KEY } = require('./constants');
const { getDefaultPresets, sanitizePresets } = require('./languages');
const { normalizeLang } = require('./i18n');

/**
 * 从 Antigravity 应用的 app_storage.json 中读取用户语言设置
 * 若文件不存在、解析失败或客户端版本过低没有 agy.locale 字段，则默认返回英文 'en'
 */
function readAppLocale(appStorageFile = APP_STORAGE_FILE) {
  if (!appStorageFile || !fs.existsSync(appStorageFile)) {
    return 'en';
  }
  try {
    const raw = fs.readFileSync(appStorageFile, 'utf8').trim();
    if (!raw) return 'en';
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return 'en';
    }
    const rawLocale = parsed[APP_LOCALE_KEY];
    if (typeof rawLocale !== 'string' || !rawLocale.trim()) {
      return 'en';
    }
    return normalizeLang(rawLocale);
  } catch (err) {
    console.error('[Translator] 读取 Antigravity 语言设置失败:', err.message);
    return 'en';
  }
}

function getDefaultConfig(uiLang = 'en') {
  const presets = getDefaultPresets(uiLang);
  return {
    selectedModel: null, // { model: 'MODEL_PLACEHOLDER_...', modelId: '...', label: '...' }
    presets,
    activePresetId: presets[0].id,
    autoTranslate: true,
    dismissedUpdateVersion: '',
    lastUpdateCheckAt: ''
  };
}

function normalizeSelectedModel(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const model = typeof raw.model === 'string' ? raw.model.trim() : '';
  const modelId = typeof raw.modelId === 'string' ? raw.modelId.trim() : '';
  const label = typeof raw.label === 'string' ? raw.label.trim() : '';
  if (!model && !modelId) return null;
  return { model, modelId, label: label || modelId || model };
}

/**
 * 规范化配置对象
 */
function normalizeConfig(raw, uiLang = 'en') {
  const defaults = getDefaultConfig(uiLang);
  if (!raw || typeof raw !== 'object') return defaults;

  const presets = sanitizePresets(raw.presets, uiLang);
  const activePresetId = presets.some((p) => p.id === raw.activePresetId)
    ? raw.activePresetId
    : presets[0].id;

  return {
    selectedModel: normalizeSelectedModel(raw.selectedModel),
    presets,
    activePresetId,
    autoTranslate: typeof raw.autoTranslate === 'boolean' ? raw.autoTranslate : defaults.autoTranslate,
    dismissedUpdateVersion: typeof raw.dismissedUpdateVersion === 'string' ? raw.dismissedUpdateVersion.trim() : '',
    lastUpdateCheckAt: typeof raw.lastUpdateCheckAt === 'string' ? raw.lastUpdateCheckAt.trim() : ''
  };
}

/**
 * 读取配置（不存在或损坏时安全回退默认值）
 */
function loadConfig(configFile = CONFIG_FILE, uiLang = 'en') {
  try {
    if (!fs.existsSync(configFile)) {
      return getDefaultConfig(uiLang);
    }
    const raw = fs.readFileSync(configFile, 'utf8');
    if (!raw.trim()) return getDefaultConfig(uiLang);
    return normalizeConfig(JSON.parse(raw), uiLang);
  } catch (err) {
    console.error('[Translator] 读取插件配置失败，已回退默认配置:', err.message);
    return getDefaultConfig(uiLang);
  }
}

/**
 * 合并并原子写入配置
 */
function saveConfig(patch = {}, configFile = CONFIG_FILE, uiLang = 'en') {
  const current = loadConfig(configFile, uiLang);
  const next = normalizeConfig({
    ...current,
    ...(patch && typeof patch === 'object' ? patch : {})
  }, uiLang);

  const dir = path.dirname(configFile);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const tmpFile = `${configFile}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(next, null, 2), { encoding: 'utf8', mode: 0o600 });
  try {
    fs.renameSync(tmpFile, configFile);
  } catch {
    fs.writeFileSync(configFile, JSON.stringify(next, null, 2), { encoding: 'utf8', mode: 0o600 });
    try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch {}
  }

  return next;
}

module.exports = {
  readAppLocale,
  getDefaultConfig,
  normalizeConfig,
  loadConfig,
  saveConfig
};
