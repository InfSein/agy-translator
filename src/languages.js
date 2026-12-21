/**
 * 支持语言列表、默认翻译预设与高效提示词构建模块
 */

// 支持的翻译语言列表（sourceOnly: true 表示仅作为源语言）
const SUPPORTED_LANGUAGES = [
  { code: 'auto', label: '自动检测', shortLabel: '自动', englishName: 'Auto-detect', sourceOnly: true },
  { code: 'zh-CN', label: '简体中文', shortLabel: '中', englishName: 'Simplified Chinese' },
  { code: 'zh-TW', label: '繁體中文', shortLabel: '繁', englishName: 'Traditional Chinese' },
  { code: 'en', label: '英语 (English)', shortLabel: '英', englishName: 'English' },
  { code: 'ja', label: '日语 (日本語)', shortLabel: '日', englishName: 'Japanese' },
  { code: 'ko', label: '韩语 (한국어)', shortLabel: '韩', englishName: 'Korean' },
  { code: 'fr', label: '法语 (Français)', shortLabel: '法', englishName: 'French' },
  { code: 'de', label: '德语 (Deutsch)', shortLabel: '德', englishName: 'German' },
  { code: 'es', label: '西班牙语 (Español)', shortLabel: '西', englishName: 'Spanish' },
  { code: 'ru', label: '俄语 (Русский)', shortLabel: '俄', englishName: 'Russian' },
  { code: 'pt', label: '葡萄牙语 (Português)', shortLabel: '葡', englishName: 'Portuguese' },
  { code: 'it', label: '意大利语 (Italiano)', shortLabel: '意', englishName: 'Italian' },
  { code: 'ar', label: '阿拉伯语 (العربية)', shortLabel: '阿', englishName: 'Arabic' },
  { code: 'th', label: '泰语 (ไทย)', shortLabel: '泰', englishName: 'Thai' },
  { code: 'vi', label: '越南语 (Tiếng Việt)', shortLabel: '越', englishName: 'Vietnamese' },
  { code: 'id', label: '印尼语 (Indonesia)', shortLabel: '印尼', englishName: 'Indonesian' }
];

const TARGET_LANGUAGES = SUPPORTED_LANGUAGES.filter((item) => !item.sourceOnly);

// 默认预设：自动→中、中→英、中→日
const DEFAULT_PRESETS = [
  { id: 'preset-auto-zh', name: '自动→中', sourceLang: 'auto', targetLang: 'zh-CN' },
  { id: 'preset-zh-en', name: '中→英', sourceLang: 'zh-CN', targetLang: 'en' },
  { id: 'preset-zh-ja', name: '中→日', sourceLang: 'zh-CN', targetLang: 'ja' }
];

const VALID_SOURCE_CODES = new Set(SUPPORTED_LANGUAGES.map((l) => l.code));
const VALID_TARGET_CODES = new Set(TARGET_LANGUAGES.map((l) => l.code));

/**
 * 查找语言元数据
 */
function findLanguage(code) {
  return SUPPORTED_LANGUAGES.find((item) => item.code === code) || null;
}

/**
 * 根据源语言与目标语言生成默认简短预设名（如“中→英”）
 */
function buildDefaultPresetName(sourceLang, targetLang) {
  const src = findLanguage(sourceLang);
  const tgt = findLanguage(targetLang);
  const srcShort = src ? src.shortLabel : String(sourceLang || '自动');
  const tgtShort = tgt ? tgt.shortLabel : String(targetLang || '中');
  return `${srcShort}→${tgtShort}`;
}

/**
 * 校验并规范化单条预设对象
 */
function sanitizePreset(raw, index = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const sourceLang = VALID_SOURCE_CODES.has(raw.sourceLang) ? raw.sourceLang : 'auto';
  const targetLang = VALID_TARGET_CODES.has(raw.targetLang) ? raw.targetLang : 'zh-CN';
  const rawName = typeof raw.name === 'string' ? raw.name.trim() : '';
  const name = rawName ? rawName.slice(0, 28) : buildDefaultPresetName(sourceLang, targetLang);
  const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
  const id = rawId || `preset-${Date.now()}-${index}`;
  return { id, name, sourceLang, targetLang };
}

/**
 * 校验并规范化预设数组，保证至少存在一个有效预设且 ID 唯一
 */
function sanitizePresets(list) {
  if (!Array.isArray(list) || list.length === 0) {
    return DEFAULT_PRESETS.map((item) => ({ ...item }));
  }
  const seen = new Set();
  const result = [];
  for (let i = 0; i < list.length; i += 1) {
    const item = sanitizePreset(list[i], i);
    if (!item) continue;
    let uniqueId = item.id;
    while (seen.has(uniqueId)) {
      uniqueId = `${item.id}-${result.length + 1}`;
    }
    seen.add(uniqueId);
    result.push({ ...item, id: uniqueId });
  }
  return result.length > 0 ? result : DEFAULT_PRESETS.map((item) => ({ ...item }));
}

/**
 * 构建极简高性能翻译系统提示词，避免模型输出多余解释或推理废话
 */
function buildTranslationSystemPrompt(sourceLang, targetLang) {
  const src = findLanguage(sourceLang);
  const tgt = findLanguage(targetLang) || findLanguage('zh-CN');
  const sourceClause = (!src || src.code === 'auto')
    ? 'Detect the source language automatically and translate the user text'
    : `Translate the user text from ${src.englishName}`;
  return (
    `You are a fast, accurate translator. ${sourceClause} into ${tgt.englishName}. ` +
    'Preserve paragraph breaks, Markdown syntax, inline code, URLs, and tone. ' +
    'Output ONLY the translated text with no explanations, quotes, or extra commentary.'
  );
}

/**
 * 从 Antigravity 可用模型列表中挑选最快的默认模型（优先 Low 档 / Hydrogen / Helium / Carbon）
 */
function pickFastestDefaultModel(models) {
  if (!Array.isArray(models) || models.length === 0) return null;
  const score = (item) => {
    const text = `${item.modelId || ''} ${item.label || ''}`.toLowerCase();
    let s = 0;
    if (/\blow\b|\(low\)/.test(text)) s += 100;
    else if (/flash|lite|fast/.test(text)) s += 90;
    else if (/medium/.test(text)) s += 30;
    else if (/xhigh|high/.test(text)) s -= 20;

    if (/hydrogen/.test(text)) s += 45;
    else if (/helium/.test(text)) s += 35;
    else if (/carbon/.test(text)) s += 25;
    else if (/neon/.test(text)) s += 15;
    else if (/sonnet/.test(text)) s += 10;
    else if (/orchestrator/.test(text)) s -= 50;
    return s;
  };
  const sorted = [...models].sort((a, b) => score(b) - score(a));
  return sorted[0];
}

module.exports = {
  SUPPORTED_LANGUAGES,
  TARGET_LANGUAGES,
  DEFAULT_PRESETS,
  findLanguage,
  buildDefaultPresetName,
  sanitizePreset,
  sanitizePresets,
  buildTranslationSystemPrompt,
  pickFastestDefaultModel
};
