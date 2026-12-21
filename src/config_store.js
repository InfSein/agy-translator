/**
 * 翻译插件配置持久化模块
 * 将用户选定的模型、语言预设、当前激活预设、自动翻译开关与更新忽略状态
 * 持久化至 ~/.gemini/antigravity/translator-config.json，避免随机本地端口导致 localStorage 失效。
 */
const fs = require('fs');
const path = require('path');
const { CONFIG_FILE } = require('./constants');
const { DEFAULT_PRESETS, sanitizePresets } = require('./languages');

function getDefaultConfig() {
  return {
    selectedModel: null, // { model: 'MODEL_PLACEHOLDER_...', modelId: '...', label: '...' }
    presets: DEFAULT_PRESETS.map((p) => ({ ...p })),
    activePresetId: DEFAULT_PRESETS[0].id,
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
function normalizeConfig(raw) {
  const defaults = getDefaultConfig();
  if (!raw || typeof raw !== 'object') return defaults;

  const presets = sanitizePresets(raw.presets);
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
function loadConfig(configFile = CONFIG_FILE) {
  try {
    if (!fs.existsSync(configFile)) {
      return getDefaultConfig();
    }
    const raw = fs.readFileSync(configFile, 'utf8');
    if (!raw.trim()) return getDefaultConfig();
    return normalizeConfig(JSON.parse(raw));
  } catch {
    return getDefaultConfig();
  }
}

/**
 * 合并并原子写入配置
 */
function saveConfig(patch = {}, configFile = CONFIG_FILE) {
  const current = loadConfig(configFile);
  const next = normalizeConfig({
    ...current,
    ...(patch && typeof patch === 'object' ? patch : {})
  });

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
  getDefaultConfig,
  normalizeConfig,
  loadConfig,
  saveConfig
};
