/**
 * 前端界面注入脚本
 * 在 Antigravity 桌面端侧边栏“新建对话”按钮正下方插入“翻译”入口，
 * 点击后在主工作区展开与 Antigravity 原生视觉风格一致的现代简约流式翻译页面。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  APP_LOCALE_KEY,
  BRIDGE_NAME,
  CONSOLE_BRIDGE_PREFIX,
  NEW_CONV_BUTTON_SELECTOR,
  SIDEBAR_NAV_SELECTOR,
  SIDEBAR_SPLIT_SELECTOR,
  TRANSLATOR_BTN_ID,
  TRANSLATOR_VIEW_ID,
  TRANSLATOR_STYLE_ID
} = require('./constants');
const {
  SUPPORTED_LANGUAGES,
  TARGET_LANGUAGES,
  DEFAULT_PRESETS,
  DEFAULT_PRESET_PAIRS_BY_UI_LANG
} = require('./languages');
const {
  I18N_MESSAGES,
  LANGUAGE_LABELS,
  LANGUAGE_SHORT_LABELS,
  normalizeLang
} = require('./i18n');

function getPackageVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
    if (pkg && pkg.version) return String(pkg.version);
  } catch {}
  return '1.1.0';
}

function getClientInjectionScript(initialOptions = {}) {
  const uiVersion = getPackageVersion();
  const initialLang = normalizeLang(initialOptions.lang || 'en');
  const buildHash = crypto
    .createHash('sha256')
    .update(clientBootstrapMain.toString())
    .update(JSON.stringify(I18N_MESSAGES))
    .update(JSON.stringify(LANGUAGE_LABELS))
    .update(JSON.stringify(LANGUAGE_SHORT_LABELS))
    .digest('hex')
    .slice(0, 8);
  const buildId = `${uiVersion}-${buildHash}`;
  const initialConfig = initialOptions.config || null;
  const initialUpdateInfo = initialOptions.updateInfo || null;
  const initialCsrfToken = typeof initialOptions.csrfToken === 'string' ? initialOptions.csrfToken : '';

  const bootstrap = {
    uiVersion,
    buildId,
    appLocaleKey: APP_LOCALE_KEY,
    initialLang,
    i18nMessages: I18N_MESSAGES,
    languageLabels: LANGUAGE_LABELS,
    languageShortLabels: LANGUAGE_SHORT_LABELS,
    defaultPresetPairsByUiLang: DEFAULT_PRESET_PAIRS_BY_UI_LANG,
    bridgeName: BRIDGE_NAME,
    consoleBridgePrefix: CONSOLE_BRIDGE_PREFIX,
    newConvSelector: NEW_CONV_BUTTON_SELECTOR,
    sidebarNavSelector: SIDEBAR_NAV_SELECTOR,
    sidebarSplitSelector: SIDEBAR_SPLIT_SELECTOR,
    btnId: TRANSLATOR_BTN_ID,
    viewId: TRANSLATOR_VIEW_ID,
    styleId: TRANSLATOR_STYLE_ID,
    languages: SUPPORTED_LANGUAGES,
    targetLanguages: TARGET_LANGUAGES,
    defaultPresets: DEFAULT_PRESETS,
    initialConfig,
    initialUpdateInfo,
    initialCsrfToken
  };

  return `(${clientBootstrapMain.toString()})(${JSON.stringify(bootstrap)});`;
}

/**
 * 注入至 Antigravity 渲染进程的独立客户端入口（通过 toString() 序列化注入，严禁引用外部闭包变量）
 */
function clientBootstrapMain(CFG) {
  const UI_VERSION = CFG.uiVersion;
  const BUILD_ID = CFG.buildId || CFG.uiVersion;
  const STORAGE_KEY = '__agy_translator_local_cfg_v1__';
  const MODAL_ID = 'agy-translator-preset-modal';
  const TOAST_ID = 'agy-translator-toast';

  if (window.__agyTranslator) {
    if (window.__agyTranslator.buildId === BUILD_ID) {
      if (typeof window.__agyTranslator.refreshState === 'function') {
        window.__agyTranslator.refreshState();
      }
      return;
    }
    if (typeof window.__agyTranslator.cleanup === 'function') {
      try { window.__agyTranslator.cleanup(); } catch (_) {}
    }
  }

  const LANGUAGES = CFG.languages;
  const TARGET_LANGUAGES = CFG.targetLanguages;
  const DEFAULT_PRESETS = CFG.defaultPresets;
  const APP_LOCALE_KEY = CFG.appLocaleKey || 'agy.locale';
  const I18N = CFG.i18nMessages || { en: {} };
  const LANG_LABELS = CFG.languageLabels || { en: {} };
  const LANG_SHORT_LABELS = CFG.languageShortLabels || { en: {} };
  const DEFAULT_PRESET_PAIRS = CFG.defaultPresetPairsByUiLang || {};
  const SUPPORTED_UI_CODES = Object.keys(I18N);

  // --- 多语言与工具函数 ---
  function normalizeLangCode(lang) {
    if (!lang || typeof lang !== 'string') return 'en';
    const normalized = lang.trim().toLowerCase().replace(/_/g, '-');
    if (!normalized) return 'en';
    if (
      normalized === 'zh-tw' ||
      normalized === 'zh-hk' ||
      normalized === 'zh-mo' ||
      normalized === 'zh-hant' ||
      normalized.startsWith('zh-hant-')
    ) {
      return 'zh-TW';
    }
    if (normalized === 'zh' || normalized.startsWith('zh-')) return 'zh-CN';
    if (normalized === 'pt' || normalized.startsWith('pt-')) return 'pt-BR';
    const exact = SUPPORTED_UI_CODES.find((c) => c.toLowerCase() === normalized);
    if (exact) return exact;
    const base = normalized.split('-')[0];
    const byBase = SUPPORTED_UI_CODES.find((c) => c.toLowerCase() === base);
    return byBase || 'en';
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function findLang(code) {
    return LANGUAGES.find((l) => l.code === code) || null;
  }

  function getLangLabel(code, uiLang) {
    const lang = normalizeLangCode(uiLang || (state && state.lang) || 'en');
    const map = LANG_LABELS[lang] || LANG_LABELS.en || {};
    const fallbackMap = LANG_LABELS.en || {};
    const item = findLang(code);
    return map[code] || fallbackMap[code] || (item ? item.label : String(code || ''));
  }

  function getLangShortLabel(code, uiLang) {
    const lang = normalizeLangCode(uiLang || (state && state.lang) || 'en');
    const map = LANG_SHORT_LABELS[lang] || LANG_SHORT_LABELS.en || {};
    const fallbackMap = LANG_SHORT_LABELS.en || {};
    const item = findLang(code);
    return map[code] || fallbackMap[code] || (item ? item.shortLabel : String(code || ''));
  }

  function buildPresetName(srcCode, tgtCode, uiLang) {
    return getLangShortLabel(srcCode, uiLang) + '→' + getLangShortLabel(tgtCode, uiLang);
  }

  function isAutoGeneratedPresetName(name, srcCode, tgtCode) {
    if (!name || typeof name !== 'string') return true;
    const trimmed = name.trim();
    if (!trimmed) return true;
    for (let i = 0; i < SUPPORTED_UI_CODES.length; i += 1) {
      if (trimmed === buildPresetName(srcCode, tgtCode, SUPPORTED_UI_CODES[i])) {
        return true;
      }
    }
    return false;
  }

  function getDisplayPresetName(preset) {
    if (!preset) return '';
    if (isAutoGeneratedPresetName(preset.name, preset.sourceLang, preset.targetLang)) {
      return buildPresetName(preset.sourceLang, preset.targetLang, state.lang);
    }
    return preset.name;
  }

  function getDefaultPresetsForLang(uiLang) {
    const lang = normalizeLangCode(uiLang || (state && state.lang) || 'en');
    const pairs = DEFAULT_PRESET_PAIRS[lang] || DEFAULT_PRESET_PAIRS.en;
    if (Array.isArray(pairs) && pairs.length > 0) {
      return pairs.map((p) => ({
        id: p.id,
        name: buildPresetName(p.sourceLang, p.targetLang, lang),
        sourceLang: p.sourceLang,
        targetLang: p.targetLang
      }));
    }
    return DEFAULT_PRESETS.map((p) => ({ ...p }));
  }

  function buildSystemPrompt(srcCode, tgtCode) {
    const src = findLang(srcCode);
    const tgt = findLang(tgtCode) || findLang('zh-CN');
    const sourceClause = (!src || src.code === 'auto')
      ? 'Detect the source language automatically and translate the user text'
      : 'Translate the user text from ' + src.englishName;
    return (
      'You are a fast, accurate translator. ' + sourceClause + ' into ' + tgt.englishName + '. ' +
      'Preserve paragraph breaks, Markdown syntax, inline code, URLs, and tone. ' +
      'Output ONLY the translated text with no explanations, quotes, or extra commentary.'
    );
  }

  function pickFastestModel(models) {
    if (!Array.isArray(models) || models.length === 0) return null;
    function score(item) {
      const text = ((item.modelId || '') + ' ' + (item.label || '')).toLowerCase();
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
    }
    return [...models].sort((a, b) => score(b) - score(a))[0];
  }

  function sanitizePresets(list, uiLang) {
    const lang = normalizeLangCode(uiLang || (typeof state !== 'undefined' && state ? state.lang : CFG.initialLang) || 'en');
    if (!Array.isArray(list) || list.length === 0) {
      return getDefaultPresetsForLang(lang);
    }
    const validSrc = new Set(LANGUAGES.map((l) => l.code));
    const validTgt = new Set(TARGET_LANGUAGES.map((l) => l.code));
    const fallbackTarget = lang === 'zh-CN' ? 'zh-CN' : (lang === 'zh-TW' ? 'zh-TW' : 'en');
    const seen = new Set();
    const out = [];
    for (let i = 0; i < list.length; i += 1) {
      const raw = list[i];
      if (!raw || typeof raw !== 'object') continue;
      const sourceLang = validSrc.has(raw.sourceLang) ? raw.sourceLang : 'auto';
      const targetLang = validTgt.has(raw.targetLang) ? raw.targetLang : fallbackTarget;
      const rawName = typeof raw.name === 'string' ? raw.name.trim() : '';
      const name = rawName ? rawName.slice(0, 28) : buildPresetName(sourceLang, targetLang, lang);
      let id = (typeof raw.id === 'string' && raw.id.trim()) ? raw.id.trim() : ('preset-' + Date.now() + '-' + i);
      while (seen.has(id)) id += '-' + (out.length + 1);
      seen.add(id);
      out.push({ id, name, sourceLang, targetLang });
    }
    return out.length > 0 ? out : getDefaultPresetsForLang(lang);
  }

  function loadLocalCache() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return null;
  }

  function saveLocalCache(cfg) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        selectedModel: cfg.selectedModel,
        presets: cfg.presets,
        activePresetId: cfg.activePresetId,
        autoTranslate: cfg.autoTranslate
      }));
    } catch (_) {}
  }

  // --- 全局状态 ---
  const initialUiLang = normalizeLangCode(CFG.initialLang || 'en');
  const initCfg = CFG.initialConfig || loadLocalCache() || {};
  const initPresets = sanitizePresets(initCfg.presets, initialUiLang);
  const initActivePresetId = initPresets.some((p) => p.id === initCfg.activePresetId)
    ? initCfg.activePresetId
    : initPresets[0].id;
  const initPreset = initPresets.find((p) => p.id === initActivePresetId) || initPresets[0];

  const state = {
    lang: initialUiLang,
    isOpen: false,
    presets: initPresets,
    activePresetId: initActivePresetId,
    sourceLang: initPreset.sourceLang,
    targetLang: initPreset.targetLang,
    selectedModel: initCfg.selectedModel || null,
    autoTranslate: typeof initCfg.autoTranslate === 'boolean' ? initCfg.autoTranslate : true,
    models: [],
    modelsLoaded: false,
    modelsLoading: false,
    modelsError: '',
    sourceText: '',
    outputText: '',
    isTranslating: false,
    isWaitingFirstToken: false,
    translateError: '',
    elapsedMs: null,
    fromCache: false,
    copied: false,
    isComposing: false,
    openDropdown: null, // 'model' | 'source' | 'target' | null
    hoveredFamilyKey: null,
    modelGroups: [],
    presetModalOpen: false,
    editingPresetId: null,
    updateInfo: CFG.initialUpdateInfo || null,
    isUpdating: false,
    isCheckingUpdate: false,
    csrfToken: CFG.initialCsrfToken || (window.__APP_CONFIG__ && window.__APP_CONFIG__.csrfToken) || ''
  };

  function t(key, params) {
    const dict = I18N[state.lang] || I18N.en || {};
    const tpl = dict[key] !== undefined ? dict[key] : ((I18N.en && I18N.en[key]) || '');
    const p = params || {};
    return String(tpl).replace(/\{(\w+)\}/g, (_, k) => (
      p[k] !== undefined && p[k] !== null ? String(p[k]) : ''
    ));
  }

  // 同步应用语言并刷新界面；若低版本无 agy.locale 设置或读取失败，则回退英文
  function applyAppLocale(rawLocale) {
    const target = normalizeLangCode(rawLocale);
    if (target === state.lang) return target;
    state.lang = target;
    renderSidebarButton();
    if (state.isOpen) {
      const prevTa = document.getElementById('agyt-source-textarea');
      const wasFocused = prevTa && document.activeElement === prevTa;
      const selStart = wasFocused ? prevTa.selectionStart : null;
      const selEnd = wasFocused ? prevTa.selectionEnd : null;
      renderWorkspace();
      syncWorkspaceBounds();
      if (wasFocused) {
        const nextTa = document.getElementById('agyt-source-textarea');
        if (nextTa) {
          nextTa.focus();
          if (typeof selStart === 'number' && typeof selEnd === 'number') {
            try { nextTa.setSelectionRange(selStart, selEnd); } catch (_) {}
          }
        }
      }
      if (state.openDropdown) renderFloatingDropdown();
      if (state.presetModalOpen) renderPresetModal();
    }
    return target;
  }

  // 直接从 Antigravity 的 nativeStorage 读取 agy.locale 设置
  async function syncAppLocaleFromNativeStorage() {
    try {
      if (window.nativeStorage && typeof window.nativeStorage.getItems === 'function') {
        const items = await window.nativeStorage.getItems();
        if (items && typeof items === 'object') {
          applyAppLocale(items[APP_LOCALE_KEY]);
          return true;
        }
      }
    } catch (_) {}
    return false;
  }

  // 监听 Antigravity 语言设置变更，实现零刷新实时跟随
  let unsubscribeNativeStorage = null;
  try {
    if (window.nativeStorage && typeof window.nativeStorage.onChanged === 'function') {
      unsubscribeNativeStorage = window.nativeStorage.onChanged((changes) => {
        if (changes && typeof changes === 'object' && Object.prototype.hasOwnProperty.call(changes, APP_LOCALE_KEY)) {
          applyAppLocale(changes[APP_LOCALE_KEY]);
        }
      });
    }
  } catch (_) {}

  // LRU 翻译缓存（相同模型+语言对+文本 0ms 秒出）
  const translationCache = new Map();
  const MAX_CACHE_SIZE = 64;

  function cacheKey(model, src, tgt, text) {
    return model + '::' + src + '::' + tgt + '::' + text;
  }

  function getCachedTranslation(model, src, tgt, text) {
    const key = cacheKey(model, src, tgt, text);
    if (!translationCache.has(key)) return null;
    const val = translationCache.get(key);
    translationCache.delete(key);
    translationCache.set(key, val);
    return val;
  }

  function setCachedTranslation(model, src, tgt, text, result) {
    const key = cacheKey(model, src, tgt, text);
    if (translationCache.has(key)) translationCache.delete(key);
    translationCache.set(key, result);
    if (translationCache.size > MAX_CACHE_SIZE) {
      const oldestKey = translationCache.keys().next().value;
      translationCache.delete(oldestKey);
    }
  }

  let activeAbortController = null;
  let debounceTimer = null;
  let copyFeedbackTimer = null;
  let streamRafId = null;
  let pendingStreamText = null;
  let activeRequestSeq = 0;

  // --- Bridge 通信 ---
  window.__agyTranslatorPendingRequests = window.__agyTranslatorPendingRequests || new Map();
  window.__agyTranslatorReqCounter = window.__agyTranslatorReqCounter || 0;

  window.__agyTranslatorCallback = function (id, res) {
    if (window.__agyTranslatorPendingRequests.has(id)) {
      const entry = window.__agyTranslatorPendingRequests.get(id);
      window.__agyTranslatorPendingRequests.delete(id);
      if (res && res.error) entry.reject(new Error(res.error));
      else entry.resolve(res);
    }
  };

  function callBridge(action, payload) {
    return new Promise((resolve, reject) => {
      const hasCdp = typeof window[CFG.bridgeName] === 'function';
      const hasConsole = Boolean(window.__agyTranslatorConsoleBridgeEnabled);
      if (!hasCdp && !hasConsole) {
        return reject(new Error(t('bridgeNotReady')));
      }
      const id = ++window.__agyTranslatorReqCounter;
      window.__agyTranslatorPendingRequests.set(id, { resolve, reject });
      const raw = JSON.stringify({ id, action, payload: payload || {} });
      try {
        if (hasCdp) window[CFG.bridgeName](raw);
        else console.log(CFG.consoleBridgePrefix + raw);
      } catch (err) {
        window.__agyTranslatorPendingRequests.delete(id);
        reject(err);
      }
      setTimeout(() => {
        if (window.__agyTranslatorPendingRequests.has(id)) {
          window.__agyTranslatorPendingRequests.delete(id);
          reject(new Error(t('bridgeTimeout')));
        }
      }, 60000);
    });
  }

  function persistConfig(patch) {
    const next = {
      selectedModel: state.selectedModel,
      presets: state.presets,
      activePresetId: state.activePresetId,
      autoTranslate: state.autoTranslate,
      ...(patch || {})
    };
    saveLocalCache(next);
    callBridge('save_config', next).catch(() => {});
  }

  function hasVisibleUpdate() {
    return Boolean(state.updateInfo && state.updateInfo.hasUpdate && !state.updateInfo.isDismissed);
  }

  function showToast(msg, duration) {
    const existing = document.getElementById(TOAST_ID);
    if (existing) existing.remove();
    const el = document.createElement('div');
    el.id = TOAST_ID;
    el.className = 'agyt-toast';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => {
      if (el.parentElement) el.remove();
    }, duration || 2600);
  }

  // --- Antigravity Language Server 直连调用（零中转延迟 + 实时流式输出） ---
  function getCurrentPort() {
    try {
      return Number(window.location.port) || 0;
    } catch (_) {
      return 0;
    }
  }

  async function ensureCsrfToken(forceRefresh) {
    if (!forceRefresh && state.csrfToken) return state.csrfToken;
    const pageToken = (window.__APP_CONFIG__ && window.__APP_CONFIG__.csrfToken) || '';
    if (!forceRefresh && pageToken) {
      state.csrfToken = pageToken;
      return state.csrfToken;
    }
    try {
      const res = await callBridge('get_csrf_token', { port: getCurrentPort() });
      if (res && typeof res.csrfToken === 'string' && res.csrfToken) {
        state.csrfToken = res.csrfToken;
        return state.csrfToken;
      }
    } catch (_) {}
    return state.csrfToken || pageToken || '';
  }

  function encodeConnectEnvelope(obj) {
    const payload = new TextEncoder().encode(JSON.stringify(obj));
    const buf = new Uint8Array(5 + payload.length);
    const view = new DataView(buf.buffer);
    buf[0] = 0;
    view.setUint32(1, payload.length, false);
    buf.set(payload, 5);
    return buf;
  }

  function normalizeTierKey(raw) {
    const key = String(raw || '').trim().toLowerCase();
    if (key === 'low') return 'low';
    if (key === 'medium') return 'medium';
    if (key === 'high') return 'high';
    if (key === 'xhigh' || key === 'extra high') return 'xhigh';
    return '';
  }

  function translateTierLabel(raw) {
    const key = normalizeTierKey(raw);
    if (key === 'low') return t('tierLow');
    if (key === 'medium') return t('tierMedium');
    if (key === 'high') return t('tierHigh');
    if (key === 'xhigh') return t('tierXHigh');
    return raw || '';
  }

  function parseModelFamilyInfo(modelItem, groupedModels) {
    const id = String(modelItem.modelId || '');
    const label = String(modelItem.label || id);

    // 1. 优先通过服务端返回的 groupedModels 精确归组
    if (groupedModels && typeof groupedModels === 'object') {
      const groupKeys = Object.keys(groupedModels);
      for (let i = 0; i < groupKeys.length; i += 1) {
        const gKey = groupKeys[i];
        const gDef = groupedModels[gKey];
        if (!gDef || !Array.isArray(gDef.supportedThinkingLevels)) continue;
        for (let j = 0; j < gDef.supportedThinkingLevels.length; j += 1) {
          const lv = gDef.supportedThinkingLevels[j];
          if (id === gKey + '-' + lv.thinkingSuffix) {
            const tierRaw = lv.thinkingDisplayName || lv.thinkingSuffix;
            return {
              familyKey: gKey,
              familyName: gDef.displayName || gKey,
              tierRaw,
              tierKey: normalizeTierKey(tierRaw),
              tierOrder: j
            };
          }
        }
      }
    }

    // 2. 回退通过名称括号格式归组，如 "Orchestrator (Neon)" 或 "Model (Low)"
    const m = label.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    if (m) {
      const base = m[1].trim();
      const suffix = m[2].trim();
      const orderMap = { low: 0, medium: 1, high: 2, xhigh: 3, 'extra high': 3 };
      const lowKey = suffix.toLowerCase();
      return {
        familyKey: base.toLowerCase().replace(/\s+/g, '-'),
        familyName: base,
        tierRaw: suffix,
        tierKey: normalizeTierKey(suffix),
        tierOrder: Object.prototype.hasOwnProperty.call(orderMap, lowKey) ? orderMap[lowKey] : 99
      };
    }

    return {
      familyKey: id || label,
      familyName: label,
      tierRaw: '',
      tierKey: '',
      tierOrder: 0
    };
  }

  function buildModelGroups(models, groupedModels) {
    const map = new Map();
    for (let i = 0; i < models.length; i += 1) {
      const m = models[i];
      const info = parseModelFamilyInfo(m, groupedModels);
      m.familyKey = info.familyKey;
      m.familyName = info.familyName;
      m.tierRaw = info.tierRaw;
      m.tierKey = info.tierKey;
      m.tierOrder = info.tierOrder;

      if (!map.has(info.familyKey)) {
        map.set(info.familyKey, {
          key: info.familyKey,
          name: info.familyName,
          iconUri: m.iconUri || '',
          tagTitle: m.tagTitle || '',
          tagDescription: m.tagDescription || '',
          isOrchestrator: info.familyKey.includes('orchestrator'),
          variants: []
        });
      }
      const grp = map.get(info.familyKey);
      if (!grp.iconUri && m.iconUri) grp.iconUri = m.iconUri;
      if (!grp.tagTitle && m.tagTitle) grp.tagTitle = m.tagTitle;
      if (!grp.tagDescription && m.tagDescription) grp.tagDescription = m.tagDescription;
      grp.variants.push(m);
    }

    const groups = Array.from(map.values());
    groups.forEach((g) => {
      g.variants.sort((a, b) => a.tierOrder - b.tierOrder);
    });
    return groups;
  }

  function renderProviderIcon(iconUri, familyName, isOrchestrator) {
    if (isOrchestrator) {
      return '<span class="agyt-provider-icon agyt-provider-icon-spacer" aria-hidden="true"></span>';
    }
    const lower = String(familyName || '').toLowerCase();
    const isClaude = lower.includes('claude') || String(iconUri || '').toLowerCase().includes('claude');
    const fallbackSvg = isClaude
      ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#D97757" stroke-width="2" stroke-linecap="round"><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4"/></svg>'
      : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none"><defs><linearGradient id="agytGemGrad" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#4285F4"/><stop offset="45%" stop-color="#34A853"/><stop offset="75%" stop-color="#FBBC05"/><stop offset="100%" stop-color="#EA4335"/></linearGradient></defs><path d="M12 2C12.8 7.4 16.6 11.2 22 12C16.6 12.8 12.8 16.6 12 22C11.2 16.6 7.4 12.8 2 12C7.4 11.2 11.2 7.4 12 2Z" fill="url(#agytGemGrad)"/></svg>';
    if (iconUri) {
      return (
        '<span class="agyt-provider-icon" aria-hidden="true">' +
          '<img src="' + escapeHtml(iconUri) + '" alt="" class="agyt-provider-img" onerror="this.style.display=\'none\';if(this.nextElementSibling)this.nextElementSibling.style.display=\'inline-flex\';">' +
          '<span class="agyt-provider-fallback" style="display:none;">' + fallbackSvg + '</span>' +
        '</span>'
      );
    }
    return '<span class="agyt-provider-icon" aria-hidden="true">' + fallbackSvg + '</span>';
  }

  async function fetchAvailableModels(force) {
    if (state.modelsLoading) return;
    if (state.modelsLoaded && !force && state.models.length > 0) return;

    state.modelsLoading = true;
    state.modelsError = '';
    if (state.isOpen) updateModelTriggerDom();

    try {
      const sendFetch = async (forceToken) => {
        const headers = {
          'Content-Type': 'application/json',
          'Connect-Protocol-Version': '1'
        };
        const csrf = await ensureCsrfToken(forceToken);
        if (csrf) headers['x-codeium-csrf-token'] = csrf;
        return fetch('/exa.language_server_pb.LanguageServerService/GetCascadeModelConfigData', {
          method: 'POST',
          headers,
          body: '{}'
        });
      };

      let res = await sendFetch(false);
      if (res.status === 401 || res.status === 403) {
        res = await sendFetch(true);
      }

      if (!res.ok) {
        throw new Error(t('fetchModelsHttpError', { status: res.status }));
      }

      const data = await res.json();
      const rawConfigs = Array.isArray(data && data.clientModelConfigs) ? data.clientModelConfigs : [];
      const parsed = rawConfigs
        .filter((c) => c && c.modelOrAlias && c.modelOrAlias.model)
        .map((c) => ({
          model: c.modelOrAlias.model,
          modelId: c.modelId || c.modelOrAlias.model,
          label: c.label || c.modelId || c.modelOrAlias.model,
          tagTitle: c.tagTitle || '',
          tagDescription: c.tagDescription || '',
          iconUri: (c.iconDetails && c.iconDetails.uri) || '',
          remainingFraction: c.quotaInfo && typeof c.quotaInfo.remainingFraction === 'number'
            ? c.quotaInfo.remainingFraction
            : null
        }));

      if (parsed.length === 0) {
        throw new Error(t('noModelsAccountError'));
      }

      state.models = parsed;
      state.modelGroups = buildModelGroups(parsed, data && data.groupedModels);
      state.modelsLoaded = true;

      // 匹配已记忆模型；若首次使用或原模型已下线，自动选择最快的 Low 档模型并持久化记忆
      let matched = null;
      if (state.selectedModel) {
        matched = parsed.find((m) =>
          (state.selectedModel.modelId && m.modelId === state.selectedModel.modelId) ||
          (state.selectedModel.model && m.model === state.selectedModel.model) ||
          (state.selectedModel.label && m.label === state.selectedModel.label)
        ) || null;
      }

      if (!matched) {
        matched = pickFastestModel(parsed) || parsed[0];
        state.selectedModel = {
          model: matched.model,
          modelId: matched.modelId,
          label: matched.label
        };
        persistConfig({ selectedModel: state.selectedModel });
      } else if (
        matched.model !== state.selectedModel.model ||
        matched.label !== state.selectedModel.label ||
        matched.modelId !== state.selectedModel.modelId
      ) {
        state.selectedModel = {
          model: matched.model,
          modelId: matched.modelId,
          label: matched.label
        };
        persistConfig({ selectedModel: state.selectedModel });
      }
    } catch (err) {
      state.modelsError = err && err.message ? err.message : t('loadModelsFailed');
    } finally {
      state.modelsLoading = false;
      if (state.isOpen) {
        updateModelTriggerDom();
        if (state.openDropdown === 'model') renderFloatingDropdown();
      }
    }
  }

  function cancelActiveTranslation() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (activeAbortController) {
      try { activeAbortController.abort(); } catch (_) {}
      activeAbortController = null;
    }
    if (streamRafId) {
      cancelAnimationFrame(streamRafId);
      streamRafId = null;
    }
    pendingStreamText = null;
    if (state.isTranslating) {
      state.isTranslating = false;
      state.isWaitingFirstToken = false;
      updateOutputPanelDom();
      updateActionFooterDom();
    }
  }

  function scheduleStreamPaint(text) {
    pendingStreamText = text;
    if (streamRafId) return;
    streamRafId = requestAnimationFrame(() => {
      streamRafId = null;
      if (pendingStreamText !== null) {
        state.outputText = pendingStreamText;
        pendingStreamText = null;
        updateOutputPanelDom();
      }
    });
  }

  /**
   * 通过 Connect-RPC StreamModelResponse 流式翻译；若底层流式不可用则自动降级至 GetModelResponse
   */
  async function runTranslation(options) {
    const opts = options || {};
    const text = state.sourceText.trim();
    if (!text) {
      cancelActiveTranslation();
      state.outputText = '';
      state.translateError = '';
      state.elapsedMs = null;
      state.fromCache = false;
      updateOutputPanelDom();
      updateActionFooterDom();
      return;
    }

    if (!state.modelsLoaded && !state.selectedModel) {
      await fetchAvailableModels(false);
    }

    if (!state.selectedModel || !state.selectedModel.model) {
      state.translateError = state.modelsError || t('noModelSelectedError');
      updateOutputPanelDom();
      return;
    }

    const modelEnum = state.selectedModel.model;
    const srcLang = state.sourceLang;
    const tgtLang = state.targetLang;

    // 命中内存 LRU 缓存直接秒出（强制重译时跳过）
    if (!opts.bypassCache) {
      const cached = getCachedTranslation(modelEnum, srcLang, tgtLang, text);
      if (cached !== null) {
        cancelActiveTranslation();
        state.outputText = cached;
        state.translateError = '';
        state.elapsedMs = 0;
        state.fromCache = true;
        updateOutputPanelDom();
        updateActionFooterDom();
        return;
      }
    }

    cancelActiveTranslation();
    const seq = ++activeRequestSeq;
    const controller = new AbortController();
    activeAbortController = controller;

    state.isTranslating = true;
    state.isWaitingFirstToken = true;
    state.translateError = '';
    state.outputText = '';
    state.elapsedMs = null;
    state.fromCache = false;
    updateOutputPanelDom();
    updateActionFooterDom();

    const startedAt = performance.now();
    const reqBody = {
      model: modelEnum,
      systemPrompt: buildSystemPrompt(srcLang, tgtLang),
      prompt: text
    };

    try {
      const sendStream = async (forceToken) => {
        const headers = {
          'Content-Type': 'application/connect+json',
          'Connect-Protocol-Version': '1'
        };
        const csrf = await ensureCsrfToken(forceToken);
        if (csrf) headers['x-codeium-csrf-token'] = csrf;
        return fetch('/exa.language_server_pb.LanguageServerService/StreamModelResponse', {
          method: 'POST',
          headers,
          body: encodeConnectEnvelope(reqBody),
          signal: controller.signal
        });
      };

      let res = await sendStream(false);
      if (res.status === 401 || res.status === 403) {
        res = await sendStream(true);
      }

      if (!res.ok || !res.body) {
        throw new Error('STREAM_FALLBACK_' + res.status);
      }

      const reader = res.body.getReader();
      const textDecoder = new TextDecoder('utf-8');
      let pending = new Uint8Array(0);
      let accumulated = '';
      let streamError = null;

      while (true) {
        const chunkRes = await reader.read();
        if (chunkRes.done) break;
        if (seq !== activeRequestSeq) return;

        const incoming = chunkRes.value;
        if (incoming && incoming.length > 0) {
          const merged = new Uint8Array(pending.length + incoming.length);
          merged.set(pending, 0);
          merged.set(incoming, pending.length);
          pending = merged;
        }

        while (pending.length >= 5) {
          const flags = pending[0];
          const frameLen =
            ((pending[1] << 24) >>> 0) +
            (pending[2] << 16) +
            (pending[3] << 8) +
            pending[4];
          if (pending.length < 5 + frameLen) break;

          const frameBytes = pending.subarray(5, 5 + frameLen);
          pending = pending.subarray(5 + frameLen);

          // flags === 0 为数据帧，flags === 2 为 Connect 结束帧（可能携带 error）
          if ((flags & 1) === 0) {
            const frameStr = textDecoder.decode(frameBytes);
            let parsed = null;
            try { parsed = JSON.parse(frameStr); } catch (_) {}
            if (parsed) {
              if ((flags & 2) !== 0 && parsed.error) {
                streamError = parsed.error.message || parsed.error.code || t('modelReturnedError');
              } else if (typeof parsed.deltaText === 'string' && parsed.deltaText.length > 0) {
                if (state.isWaitingFirstToken) {
                  state.isWaitingFirstToken = false;
                }
                accumulated += parsed.deltaText;
                scheduleStreamPaint(accumulated);
              }
            }
          }
        }
      }

      if (seq !== activeRequestSeq) return;
      if (streamError) {
        throw new Error(streamError);
      }

      if (streamRafId) {
        cancelAnimationFrame(streamRafId);
        streamRafId = null;
      }
      pendingStreamText = null;
      const finalText = accumulated.trim();
      state.outputText = finalText;
      state.isTranslating = false;
      state.isWaitingFirstToken = false;
      state.elapsedMs = Math.max(1, Math.round(performance.now() - startedAt));
      if (finalText) {
        setCachedTranslation(modelEnum, srcLang, tgtLang, text, finalText);
      }
      updateOutputPanelDom();
      updateActionFooterDom();
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      if (seq !== activeRequestSeq) return;

      // 若流式接口返回不可用状态，自动回退一次非流式 GetModelResponse
      if (err && typeof err.message === 'string' && err.message.startsWith('STREAM_FALLBACK_')) {
        try {
          const fallbackHeaders = {
            'Content-Type': 'application/json',
            'Connect-Protocol-Version': '1'
          };
          const csrf = await ensureCsrfToken(false);
          if (csrf) fallbackHeaders['x-codeium-csrf-token'] = csrf;

          const unaryRes = await fetch('/exa.language_server_pb.LanguageServerService/GetModelResponse', {
            method: 'POST',
            headers: fallbackHeaders,
            body: JSON.stringify(reqBody),
            signal: controller.signal
          });
          if (!unaryRes.ok) {
            throw new Error(t('modelServiceHttpError', { status: unaryRes.status }));
          }
          const unaryData = await unaryRes.json();
          if (seq !== activeRequestSeq) return;
          const finalText = String((unaryData && unaryData.response) || '').trim();
          state.outputText = finalText;
          state.isTranslating = false;
          state.isWaitingFirstToken = false;
          state.elapsedMs = Math.max(1, Math.round(performance.now() - startedAt));
          if (finalText) {
            setCachedTranslation(modelEnum, srcLang, tgtLang, text, finalText);
          }
          updateOutputPanelDom();
          updateActionFooterDom();
          return;
        } catch (fallbackErr) {
          if (fallbackErr && fallbackErr.name === 'AbortError') return;
          err = fallbackErr;
        }
      }

      state.isTranslating = false;
      state.isWaitingFirstToken = false;
      state.translateError = formatFriendlyError(err && err.message ? err.message : t('translateFailedDefault'));
      updateOutputPanelDom();
      updateActionFooterDom();
    } finally {
      if (activeAbortController === controller) {
        activeAbortController = null;
      }
    }
  }

  function formatFriendlyError(raw) {
    const msg = String(raw || t('translateFailedDefault'));
    if (/quota|exhausted|rate.?limit|429/i.test(msg)) {
      return t('errQuotaExceeded');
    }
    if (/unauthenticated|401|403|csrf/i.test(msg)) {
      return t('errAuthInvalid');
    }
    if (/Failed to fetch|NetworkError/i.test(msg)) {
      return t('errNetworkLocal');
    }
    return msg.length > 180 ? msg.slice(0, 180) + '…' : msg;
  }

  function scheduleDebouncedTranslate() {
    if (debounceTimer) clearTimeout(debounceTimer);
    if (!state.autoTranslate) return;
    if (!state.sourceText.trim()) {
      cancelActiveTranslation();
      state.outputText = '';
      state.translateError = '';
      state.elapsedMs = null;
      state.fromCache = false;
      updateOutputPanelDom();
      updateActionFooterDom();
      return;
    }
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      if (state.isOpen && !state.isComposing && state.sourceText.trim()) {
        runTranslation();
      }
    }, 420);
  }

  // --- 样式表注入（完全沿用 Antigravity 原生 CSS 变量） ---
  const oldStyle = document.getElementById(CFG.styleId);
  if (oldStyle) oldStyle.remove();

  const styleEl = document.createElement('style');
  styleEl.id = CFG.styleId;
  styleEl.textContent = `
    #${CFG.btnId} {
      position: relative;
      cursor: pointer;
    }
    #${CFG.btnId}[data-active="true"] {
      background-color: var(--sidebar-secondary, color-mix(in srgb, var(--foreground, #888) 10%, transparent));
      color: var(--foreground, inherit);
    }
    #${CFG.btnId}:not([data-active="true"]):hover {
      background-color: var(--sidebar-muted, color-mix(in srgb, var(--foreground, #888) 6%, transparent));
    }
    .agyt-update-dot {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: var(--primary, #2f75c3);
      flex-shrink: 0;
    }
    #${CFG.viewId} {
      position: fixed;
      z-index: 90;
      background: var(--sidebar, var(--background, #0f1115));
      color: var(--foreground, #f4f4f5);
      font-family: var(--font-sans, inherit);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      animation: agytFadeIn 150ms cubic-bezier(0.16, 1, 0.3, 1);
      -webkit-font-smoothing: antialiased;
      box-sizing: border-box;
    }
    .agyt-shell-top {
      height: 46px;
      min-height: 46px;
      background: var(--sidebar, var(--background, #0f1115));
      -webkit-app-region: drag;
      user-select: none;
      flex-shrink: 0;
    }
    .agyt-sheet {
      flex: 1;
      min-height: 0;
      margin: 0 8px 8px 0;
      border-radius: 12px;
      background: var(--background, #ffffff);
      border: 1px solid var(--border, color-mix(in srgb, var(--foreground, #888) 8%, transparent));
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-sizing: border-box;
    }
    @keyframes agytFadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }
    @keyframes agytShimmer {
      0% { opacity: 0.35; }
      50% { opacity: 0.7; }
      100% { opacity: 0.35; }
    }
    @keyframes agytPulse {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.45; transform: scale(0.86); }
    }
    .agyt-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 14px;
      flex-shrink: 0;
    }
    .agyt-toolbar-left {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex: 1;
    }
    .agyt-toolbar-right {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .agyt-preset-strip {
      display: flex;
      align-items: center;
      gap: 4px;
      overflow-x: auto;
      scrollbar-width: none;
      padding: 2px 0;
      min-width: 0;
    }
    .agyt-preset-strip::-webkit-scrollbar {
      display: none;
    }
    .agyt-preset-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 30px;
      padding: 0 13px;
      border-radius: 999px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--muted-foreground, #8e8e93);
      font-size: 13px;
      font-weight: 500;
      font-family: inherit;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease, transform 100ms ease;
    }
    .agyt-preset-pill:hover {
      background: color-mix(in srgb, var(--foreground, #888) 6%, transparent);
      color: var(--foreground, #f4f4f5);
    }
    .agyt-preset-pill.active {
      background: var(--secondary, color-mix(in srgb, var(--foreground, #888) 8%, transparent));
      border-color: var(--border, color-mix(in srgb, var(--foreground, #888) 12%, transparent));
      color: var(--foreground, #f4f4f5);
      font-weight: 600;
    }
    .agyt-preset-pill:focus-visible,
    .agyt-icon-btn:focus-visible,
    .agyt-select-btn:focus-visible,
    .agyt-primary-btn:focus-visible,
    .agyt-ghost-btn:focus-visible,
    .agyt-lang-btn:focus-visible,
    .agyt-toggle-chip:focus-visible,
    .agyt-dropdown-item:focus-visible {
      outline: 2px solid var(--primary, #2f75c3);
      outline-offset: 1px;
    }
    .agyt-preset-pill:active,
    .agyt-icon-btn:active,
    .agyt-select-btn:active,
    .agyt-primary-btn:active,
    .agyt-ghost-btn:active {
      transform: scale(0.98);
    }
    .agyt-icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      border-radius: 8px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--muted-foreground, #8e8e93);
      cursor: pointer;
      flex-shrink: 0;
      transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease, transform 100ms ease;
    }
    .agyt-icon-btn:hover {
      background: color-mix(in srgb, var(--foreground, #888) 7%, transparent);
      color: var(--foreground, #f4f4f5);
    }
    .agyt-icon-btn:disabled {
      opacity: 0.35;
      cursor: not-allowed;
      transform: none;
    }
    .agyt-topbar-right {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .agyt-select-btn {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      height: 32px;
      padding: 0 12px;
      border-radius: 999px;
      border: 1px solid var(--border, color-mix(in srgb, var(--foreground, #888) 13%, transparent));
      background: var(--secondary, color-mix(in srgb, var(--foreground, #888) 6%, transparent));
      color: var(--foreground, #f4f4f5);
      font-size: 13px;
      font-weight: 500;
      font-family: inherit;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease, transform 100ms ease;
    }
    .agyt-select-btn:hover {
      background: color-mix(in srgb, var(--foreground, #888) 10%, transparent);
    }
    .agyt-select-btn[aria-expanded="true"] {
      border-color: color-mix(in srgb, var(--primary, #2f75c3) 65%, transparent);
    }
    .agyt-model-label {
      max-width: 170px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .agyt-model-tier-muted {
      color: var(--muted-foreground, #8e8e93);
      font-weight: 400;
      font-size: 12.5px;
    }
    .agyt-provider-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 16px;
      height: 16px;
      flex-shrink: 0;
    }
    .agyt-provider-icon-spacer {
      width: 16px;
      height: 16px;
    }
    .agyt-provider-img {
      width: 15px;
      height: 15px;
      object-fit: contain;
      display: block;
    }
    .agyt-provider-fallback {
      align-items: center;
      justify-content: center;
      width: 16px;
      height: 16px;
    }
    .agyt-toggle-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 30px;
      padding: 0 10px;
      border-radius: 8px;
      border: 1px solid var(--border, color-mix(in srgb, var(--foreground, #888) 12%, transparent));
      background: transparent;
      color: var(--muted-foreground, #8e8e93);
      font-size: 12px;
      font-weight: 500;
      font-family: inherit;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
    }
    .agyt-toggle-chip:hover {
      background: color-mix(in srgb, var(--foreground, #888) 6%, transparent);
      color: var(--foreground, #f4f4f5);
    }
    .agyt-toggle-chip.active {
      color: var(--foreground, #f4f4f5);
      background: color-mix(in srgb, var(--primary, #2f75c3) 12%, transparent);
      border-color: color-mix(in srgb, var(--primary, #2f75c3) 34%, transparent);
    }
    .agyt-toggle-dot {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: currentColor;
      opacity: 0.45;
    }
    .agyt-toggle-chip.active .agyt-toggle-dot {
      background: var(--primary, #2f75c3);
      opacity: 1;
    }
    .agyt-update-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 7px 20px;
      background: color-mix(in srgb, var(--primary, #2f75c3) 10%, var(--background, #0f1115));
      border-bottom: 1px solid color-mix(in srgb, var(--primary, #2f75c3) 24%, transparent);
      font-size: 12.5px;
      flex-shrink: 0;
    }
    .agyt-update-banner-left {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--foreground, #f4f4f5);
    }
    .agyt-update-banner-actions {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .agyt-main-shell {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      padding: 20px 28px 18px;
      max-width: 1180px;
      width: 100%;
      margin: 0 auto;
      box-sizing: border-box;
    }
    .agyt-canvas {
      flex: 1;
      min-height: 0;
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      border-radius: 14px;
      border: 1px solid color-mix(in srgb, var(--foreground, #888) 10%, transparent);
      background: var(--card, var(--background, #14161a));
      overflow: hidden;
    }
    @media (max-width: 780px) {
      .agyt-canvas {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: minmax(0, 1fr) minmax(0, 1fr);
      }
      .agyt-pane-source {
        border-right: none !important;
        border-bottom: 1px solid var(--border, color-mix(in srgb, var(--foreground, #888) 12%, transparent));
      }
    }
    .agyt-pane {
      display: flex;
      flex-direction: column;
      min-width: 0;
      min-height: 0;
    }
    .agyt-pane-source {
      border-right: 1px solid var(--border, color-mix(in srgb, var(--foreground, #888) 12%, transparent));
      background: var(--card, var(--background, #14161a));
    }
    .agyt-pane-target {
      background: color-mix(in srgb, var(--foreground, #888) 2.2%, var(--card, var(--background, #14161a)));
    }
    .agyt-pane-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      height: 44px;
      padding: 0 14px;
      border-bottom: 1px solid color-mix(in srgb, var(--foreground, #888) 8%, transparent);
      flex-shrink: 0;
    }
    .agyt-pane-header-left,
    .agyt-pane-header-right {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .agyt-pane-header .agyt-ghost-btn {
      height: 28px;
      padding: 0 11px;
      font-size: 12px;
    }
    .agyt-lang-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 28px;
      padding: 0 9px;
      border-radius: 7px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--foreground, #f4f4f5);
      font-size: 13px;
      font-weight: 500;
      font-family: inherit;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 140ms ease, border-color 140ms ease;
    }
    .agyt-lang-btn:hover {
      background: color-mix(in srgb, var(--foreground, #888) 7%, transparent);
    }
    .agyt-lang-btn[aria-expanded="true"] {
      background: color-mix(in srgb, var(--foreground, #888) 9%, transparent);
      border-color: var(--border, color-mix(in srgb, var(--foreground, #888) 14%, transparent));
    }
    .agyt-char-count,
    .agyt-latency-badge {
      font-size: 11.5px;
      color: var(--muted-foreground, #8e8e93);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .agyt-status-live {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: var(--primary, #2f75c3);
      white-space: nowrap;
    }
    .agyt-status-pulse {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: var(--primary, #2f75c3);
      animation: agytPulse 1.1s ease-in-out infinite;
    }
    .agyt-textarea {
      flex: 1;
      width: 100%;
      min-height: 0;
      padding: 18px 20px;
      border: none !important;
      outline: none !important;
      box-shadow: none !important;
      resize: none;
      background: transparent;
      color: var(--foreground, #f4f4f5);
      caret-color: var(--primary, #2f75c3);
      font-family: inherit;
      font-size: 15px;
      line-height: 1.68;
      box-sizing: border-box;
      overflow-y: auto;
    }
    .agyt-textarea:focus,
    .agyt-textarea:focus-visible {
      border: none !important;
      outline: none !important;
      box-shadow: none !important;
    }
    .agyt-textarea::placeholder {
      color: var(--muted-foreground, #8e8e93);
      opacity: 0.85;
    }
    .agyt-output-scroll {
      flex: 1;
      min-height: 0;
      padding: 18px 20px;
      overflow-y: auto;
      box-sizing: border-box;
    }
    .agyt-output-text {
      font-size: 15px;
      line-height: 1.68;
      color: var(--foreground, #f4f4f5);
      white-space: pre-wrap;
      word-break: break-word;
      user-select: text;
    }
    .agyt-output-empty {
      font-size: 14px;
      line-height: 1.6;
      color: var(--muted-foreground, #8e8e93);
      opacity: 0.85;
      user-select: none;
    }
    .agyt-skeleton {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding-top: 4px;
    }
    .agyt-skeleton-line {
      height: 14px;
      border-radius: 6px;
      background: color-mix(in srgb, var(--foreground, #888) 12%, transparent);
      animation: agytShimmer 1.3s ease-in-out infinite;
    }
    .agyt-error-box {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 14px 16px;
      border-radius: 10px;
      background: color-mix(in srgb, var(--error, #e5484d) 10%, transparent);
      border: 1px solid color-mix(in srgb, var(--error, #e5484d) 28%, transparent);
      color: var(--foreground, #f4f4f5);
      font-size: 13px;
      line-height: 1.55;
    }
    .agyt-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-top: 12px;
      flex-shrink: 0;
    }
    .agyt-footer-hint {
      font-size: 12px;
      color: var(--muted-foreground, #8e8e93);
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .agyt-kbd {
      display: inline-flex;
      align-items: center;
      padding: 1px 6px;
      border-radius: 5px;
      border: 1px solid var(--border, color-mix(in srgb, var(--foreground, #888) 16%, transparent));
      background: var(--secondary, color-mix(in srgb, var(--foreground, #888) 6%, transparent));
      font-family: var(--font-mono, ui-monospace, monospace);
      font-size: 11px;
      color: var(--foreground, #f4f4f5);
    }
    .agyt-footer-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .agyt-ghost-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 32px;
      padding: 0 13px;
      border-radius: 999px;
      border: 1px solid color-mix(in srgb, var(--foreground, #888) 11%, transparent);
      background: var(--secondary, color-mix(in srgb, var(--foreground, #888) 5%, transparent));
      color: var(--foreground, #f4f4f5);
      font-size: 12.5px;
      font-weight: 500;
      font-family: inherit;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease, transform 100ms ease;
    }
    .agyt-ghost-btn:hover {
      background: color-mix(in srgb, var(--foreground, #888) 9%, transparent);
    }
    .agyt-ghost-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
      transform: none;
    }
    .agyt-primary-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 32px;
      padding: 0 18px;
      border-radius: 999px;
      border: none;
      background: var(--primary, #2f75c3);
      color: var(--primary-foreground, #ffffff);
      font-size: 13px;
      font-weight: 500;
      font-family: inherit;
      white-space: nowrap;
      cursor: pointer;
      transition: filter 140ms ease, opacity 140ms ease, transform 100ms ease;
    }
    .agyt-primary-btn:hover {
      filter: brightness(1.08);
    }
    .agyt-primary-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
      filter: none;
      transform: none;
    }
    .agyt-primary-btn.danger {
      background: var(--error, #e5484d);
      color: #ffffff;
    }
    /* 悬浮下拉菜单（脱离容器 overflow 裁剪） */
    .agyt-dropdown-menu {
      position: fixed;
      z-index: 999990;
      min-width: 200px;
      max-width: 340px;
      max-height: 440px;
      display: flex;
      flex-direction: column;
      padding: 6px;
      border-radius: 14px;
      background: var(--card, var(--background, #181a20));
      color: var(--foreground, #f4f4f5);
      border: 1px solid var(--border, color-mix(in srgb, var(--foreground, #888) 14%, transparent));
      box-shadow: 0 16px 40px -8px rgba(0, 0, 0, 0.24), 0 4px 12px -2px rgba(0, 0, 0, 0.1);
      animation: agytFadeIn 120ms ease;
    }
    .agyt-model-popover {
      width: 326px;
      padding: 8px 6px 6px;
    }
    .agyt-model-pop-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 2px 10px 8px;
      color: var(--muted-foreground, #8e8e93);
      font-size: 12.5px;
      font-weight: 500;
    }
    .agyt-model-family-row {
      display: flex;
      align-items: center;
      gap: 9px;
      width: 100%;
      min-height: 36px;
      padding: 6px 10px;
      border: none;
      border-radius: 9px;
      background: transparent;
      color: var(--foreground, #f4f4f5);
      font-size: 13.5px;
      font-family: inherit;
      text-align: left;
      cursor: pointer;
      transition: background-color 120ms ease;
      box-sizing: border-box;
    }
    .agyt-model-family-row:hover,
    .agyt-model-family-row.hovered {
      background: color-mix(in srgb, var(--foreground, #888) 7%, transparent);
    }
    .agyt-model-family-main {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex: 1;
      flex-wrap: nowrap;
    }
    .agyt-model-family-name {
      font-weight: 500;
      color: var(--foreground, #f4f4f5);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .agyt-model-family-tier {
      font-size: 12.5px;
      color: var(--muted-foreground, #8e8e93);
      white-space: nowrap;
      flex-shrink: 0;
    }
    .agyt-model-new-pill {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 1px 6px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--foreground, #888) 7%, transparent);
      color: var(--muted-foreground, #8e8e93);
      font-size: 11px;
      font-weight: 500;
      line-height: 1.4;
      flex-shrink: 0;
    }
    .agyt-model-info-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--muted-foreground, #8e8e93);
      opacity: 0.78;
      flex-shrink: 0;
    }
    .agyt-model-row-end {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 18px;
      color: var(--muted-foreground, #8e8e93);
      flex-shrink: 0;
    }
    .agyt-model-family-row.active .agyt-model-row-end {
      color: var(--foreground, #f4f4f5);
    }
    .agyt-model-submenu {
      position: fixed;
      z-index: 999992;
      min-width: 154px;
      padding: 5px;
      border-radius: 12px;
      background: var(--card, var(--background, #181a20));
      color: var(--foreground, #f4f4f5);
      border: 1px solid var(--border, color-mix(in srgb, var(--foreground, #888) 14%, transparent));
      box-shadow: 0 14px 34px -6px rgba(0, 0, 0, 0.24), 0 4px 12px -2px rgba(0, 0, 0, 0.1);
      display: flex;
      flex-direction: column;
      gap: 1px;
      animation: agytFadeIn 100ms ease;
    }
    .agyt-submenu-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      width: 100%;
      padding: 7px 10px;
      border: none;
      border-radius: 8px;
      background: transparent;
      color: var(--foreground, #f4f4f5);
      font-size: 13px;
      font-family: inherit;
      text-align: left;
      cursor: pointer;
      transition: background-color 110ms ease;
    }
    .agyt-submenu-item:hover {
      background: color-mix(in srgb, var(--foreground, #888) 7%, transparent);
    }
    .agyt-submenu-item.active {
      background: color-mix(in srgb, var(--foreground, #888) 9%, transparent);
      font-weight: 600;
    }
    .agyt-version-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 26px;
      padding: 0 7px;
      border-radius: 6px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--muted-foreground, #8e8e93);
      font-size: 12px;
      font-family: inherit;
      cursor: pointer;
      transition: background-color 130ms ease, color 130ms ease;
    }
    .agyt-version-btn:hover {
      background: color-mix(in srgb, var(--foreground, #888) 7%, transparent);
      color: var(--foreground, #f4f4f5);
    }
    @keyframes agytSpin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    .agyt-spin svg {
      animation: agytSpin 0.8s linear infinite;
    }
    .agyt-dropdown-list {
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .agyt-dropdown-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      width: 100%;
      padding: 7px 10px;
      border: none;
      border-radius: 8px;
      background: transparent;
      color: var(--foreground, #f4f4f5);
      font-size: 13px;
      font-family: inherit;
      text-align: left;
      cursor: pointer;
      transition: background-color 120ms ease;
    }
    .agyt-dropdown-item:hover {
      background: color-mix(in srgb, var(--foreground, #888) 8%, transparent);
    }
    .agyt-dropdown-item.active {
      background: color-mix(in srgb, var(--primary, #2f75c3) 14%, transparent);
      color: var(--primary, #2f75c3);
      font-weight: 600;
    }
    /* 预设管理弹窗 */
    #${MODAL_ID} {
      position: fixed;
      inset: 0;
      z-index: 999995;
      background: rgba(0, 0, 0, 0.42);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      animation: agytFadeIn 150ms ease;
    }
    .agyt-modal-dialog {
      width: 520px;
      max-width: 100%;
      max-height: 82vh;
      display: flex;
      flex-direction: column;
      border-radius: 12px;
      background: var(--card, var(--background, #181a20));
      color: var(--foreground, #f4f4f5);
      border: 1px solid var(--border, color-mix(in srgb, var(--foreground, #888) 15%, transparent));
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.36);
      overflow: hidden;
    }
    .agyt-modal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 18px;
      border-bottom: 1px solid color-mix(in srgb, var(--foreground, #888) 10%, transparent);
    }
    .agyt-modal-title {
      font-size: 14.5px;
      font-weight: 600;
    }
    .agyt-modal-body {
      padding: 16px 18px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .agyt-preset-rows {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .agyt-preset-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid color-mix(in srgb, var(--foreground, #888) 10%, transparent);
      background: color-mix(in srgb, var(--foreground, #888) 3%, transparent);
    }
    .agyt-preset-row.editing {
      border-color: var(--primary, #2f75c3);
      background: color-mix(in srgb, var(--primary, #2f75c3) 7%, transparent);
    }
    .agyt-preset-row-info {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .agyt-preset-row-name {
      font-size: 13px;
      font-weight: 600;
      color: var(--foreground, #f4f4f5);
    }
    .agyt-preset-row-meta {
      font-size: 11.5px;
      color: var(--muted-foreground, #8e8e93);
    }
    .agyt-preset-row-actions {
      display: flex;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;
    }
    .agyt-form-box {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 14px;
      border-radius: 10px;
      border: 1px solid color-mix(in srgb, var(--foreground, #888) 11%, transparent);
      background: color-mix(in srgb, var(--foreground, #888) 2.5%, transparent);
    }
    .agyt-form-title {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--foreground, #f4f4f5);
    }
    .agyt-form-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .agyt-field {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .agyt-field label {
      font-size: 11.5px;
      font-weight: 500;
      color: var(--muted-foreground, #8e8e93);
    }
    .agyt-input,
    .agyt-native-select {
      height: 32px;
      padding: 0 10px;
      border-radius: 7px;
      border: 1px solid var(--border, color-mix(in srgb, var(--foreground, #888) 16%, transparent));
      background: var(--background, #111318);
      color: var(--foreground, #f4f4f5);
      font-size: 12.5px;
      font-family: inherit;
      outline: none;
      box-sizing: border-box;
    }
    .agyt-input:focus,
    .agyt-native-select:focus {
      border-color: var(--primary, #2f75c3);
    }
    .agyt-native-select option {
      background: var(--card, var(--background, #181a20));
      color: var(--foreground, #f4f4f5);
    }
    .agyt-modal-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 18px;
      border-top: 1px solid color-mix(in srgb, var(--foreground, #888) 10%, transparent);
    }
    .agyt-toast {
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 1000000;
      padding: 9px 14px;
      border-radius: 9px;
      background: var(--card, #181a20);
      color: var(--foreground, #f4f4f5);
      border: 1px solid var(--border, color-mix(in srgb, var(--foreground, #888) 16%, transparent));
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.28);
      font-size: 12.5px;
      font-weight: 500;
      animation: agytFadeIn 150ms ease;
    }
    #${CFG.viewId} ::-webkit-scrollbar {
      width: 6px;
      height: 6px;
    }
    #${CFG.viewId} ::-webkit-scrollbar-thumb {
      background: color-mix(in srgb, var(--foreground, #888) 18%, transparent);
      border-radius: 999px;
    }
    #${CFG.viewId} ::-webkit-scrollbar-track {
      background: transparent;
    }
  `;
  document.head.appendChild(styleEl);

  // --- SVG 图标（统一 1.8 strokeWidth） ---
  const ICONS = {
    translate: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/></svg>',
    plus: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>',
    sliders: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/></svg>',
    chevronDown: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
    chevronRight: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
    info: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
    swap: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/></svg>',
    copy: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>',
    check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    close: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
    trash: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>',
    edit: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>',
    up: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>',
    down: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
    refresh: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>',
    spark: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.7L19.6 10.6l-5.7 1.9L12 18.2l-1.9-5.7-5.7-1.9 5.7-1.9L12 3z"/></svg>',
    stop: '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2.5"/></svg>'
  };

  // --- 侧边栏“翻译”按钮挂载（位于“新建对话”正下方） ---
  function findReferenceGhostNavButton() {
    return (
      document.querySelector('[data-testid="feeds-button"]') ||
      document.querySelector('[data-testid="automations-button"]') ||
      document.querySelector('[data-testid="settings-button"]')
    );
  }

  function renderSidebarButton() {
    const newConvBtn = document.querySelector(CFG.newConvSelector);
    if (!newConvBtn || !newConvBtn.parentElement) return;
    const container = newConvBtn.parentElement;

    let btn = document.getElementById(CFG.btnId);
    if (!btn) {
      btn = document.createElement('button');
      btn.id = CFG.btnId;
      btn.type = 'button';
      btn.setAttribute('data-testid', 'translator-sidebar-button');
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleWorkspace();
      });
    }

    // 始终保持紧贴在“新建对话”按钮正下方
    if (btn.parentElement !== container || btn.previousElementSibling !== newConvBtn) {
      if (newConvBtn.nextSibling) {
        container.insertBefore(btn, newConvBtn.nextSibling);
      } else {
        container.appendChild(btn);
      }
    }

    // 复用同级导航按钮（ghost 风格）的原生类名，确保高度、圆角、内边距和折叠态与原生完全一致
    const refBtn = findReferenceGhostNavButton() || newConvBtn;
    const cleanedRefClass = String(refBtn.className || '')
      .replace(/\bbg-sidebar-secondary\b/g, '')
      .replace(/\bbg-sidebar-muted\b/g, '')
      .replace(/\bbg-background\b/g, '')
      .replace(/\bbg-card\b/g, '')
      .replace(/\bshadow-sm\b/g, '')
      .replace(/\bring-1\b/g, '')
      .replace(/\bring-inset\b/g, '')
      .replace(/\bring-border\b/g, '')
      .replace(/\bborder\b/g, '')
      .replace(/\bborder-border\b/g, '')
      .replace(/\bagy-sidebar-raised\b/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    const baseClass = cleanedRefClass || 'flex items-center w-full justify-start min-w-0 gap-2 px-2.5 py-1.5 rounded-lg text-foreground font-normal select-none';
    if (btn.className !== baseClass) {
      btn.className = baseClass;
    }

    btn.setAttribute('data-active', state.isOpen ? 'true' : 'false');
    btn.setAttribute('aria-pressed', state.isOpen ? 'true' : 'false');
    btn.title = t('sidebarBtnLabel');

    const refIconEl = refBtn.querySelector('span');
    let iconSize = 16;
    if (refIconEl) {
      const r = refIconEl.getBoundingClientRect();
      if (r && r.width >= 12 && r.width <= 24) iconSize = Math.round(r.width);
    }

    const refTextEl = refBtn.querySelector('span.truncate') || refBtn.lastElementChild;
    let textStyleAttr = '';
    if (refTextEl) {
      try {
        const cs = window.getComputedStyle(refTextEl);
        if (cs && cs.fontSize) {
          textStyleAttr = 'font-size:' + cs.fontSize + ';line-height:' + cs.lineHeight + ';font-weight:' + cs.fontWeight + ';';
        }
      } catch (_) {}
    }

    btn.innerHTML =
      '<span class="shrink-0 flex items-center justify-center" style="width:' + iconSize + 'px;height:' + iconSize + 'px;">' +
        ICONS.translate +
      '</span>' +
      '<span class="truncate flex-1 text-left" style="' + textStyleAttr + '">' + escapeHtml(t('sidebarBtnLabel')) + '</span>' +
      (hasVisibleUpdate() ? '<span class="agyt-update-dot" aria-label="' + escapeHtml(t('updateAvailableAria')) + '"></span>' : '');
  }

  // --- 主工作区定位（精准贴合右侧主面板，左侧侧边栏保持完整可点击） ---
  let layoutObserver = null;

  function resolveMainPaneRect() {
    const split = document.querySelector(CFG.sidebarSplitSelector);
    if (split && split.children && split.children.length >= 2) {
      const secondPane = split.children[split.children.length - 1];
      const rect = secondPane.getBoundingClientRect();
      if (rect && rect.width > 200 && rect.height > 200) {
        return {
          top: 0,
          left: Math.max(0, rect.left),
          width: Math.max(240, window.innerWidth - Math.max(0, rect.left)),
          height: window.innerHeight
        };
      }
      const firstPane = split.children[0];
      const fRect = firstPane.getBoundingClientRect();
      if (fRect && fRect.right >= 0 && window.innerWidth - fRect.right > 200) {
        return {
          top: 0,
          left: Math.max(0, fRect.right),
          width: Math.max(240, window.innerWidth - Math.max(0, fRect.right)),
          height: window.innerHeight
        };
      }
    }

    const nav = document.querySelector(CFG.sidebarNavSelector);
    if (nav) {
      const navRect = nav.getBoundingClientRect();
      const left = Math.min(Math.max(0, navRect.right + 8), window.innerWidth - 320);
      return {
        top: 0,
        left,
        width: Math.max(240, window.innerWidth - left),
        height: window.innerHeight
      };
    }

    return { top: 0, left: 0, width: window.innerWidth, height: window.innerHeight };
  }

  function syncWorkspaceBounds() {
    const view = document.getElementById(CFG.viewId);
    if (!view) return;
    const rect = resolveMainPaneRect();
    const leftPx = Math.round(rect.left);
    view.style.top = Math.round(rect.top) + 'px';
    view.style.left = leftPx + 'px';
    view.style.width = Math.round(rect.width) + 'px';
    view.style.height = Math.round(rect.height) + 'px';
    const sheet = view.querySelector('.agyt-sheet');
    if (sheet) {
      sheet.style.marginLeft = leftPx <= 4 ? '8px' : '0px';
    }
  }

  function startLayoutTracking() {
    stopLayoutTracking();
    if (typeof ResizeObserver === 'function') {
      layoutObserver = new ResizeObserver(() => {
        syncWorkspaceBounds();
        if (state.openDropdown) renderFloatingDropdown();
      });
      const split = document.querySelector(CFG.sidebarSplitSelector);
      if (split) {
        layoutObserver.observe(split);
        if (split.children[0]) layoutObserver.observe(split.children[0]);
        if (split.children[1]) layoutObserver.observe(split.children[1]);
      } else {
        layoutObserver.observe(document.body);
      }
    }
  }

  function stopLayoutTracking() {
    if (layoutObserver) {
      try { layoutObserver.disconnect(); } catch (_) {}
      layoutObserver = null;
    }
  }

  // --- 打开 / 关闭翻译工作区 ---
  function openWorkspace() {
    state.isOpen = true;
    renderSidebarButton();
    renderWorkspace();
    syncWorkspaceBounds();
    startLayoutTracking();
    fetchAvailableModels(false);
    setTimeout(() => {
      const ta = document.getElementById('agyt-source-textarea');
      if (ta) ta.focus();
    }, 30);
  }

  function closeWorkspace() {
    state.isOpen = false;
    state.openDropdown = null;
    state.presetModalOpen = false;
    closeFloatingDropdown();
    closePresetModal();
    stopLayoutTracking();
    const view = document.getElementById(CFG.viewId);
    if (view) view.remove();
    renderSidebarButton();
  }

  function toggleWorkspace() {
    if (state.isOpen) closeWorkspace();
    else openWorkspace();
  }

  // --- 预设与语言切换逻辑 ---
  function selectPreset(presetId) {
    const found = state.presets.find((p) => p.id === presetId);
    if (!found) return;
    state.activePresetId = found.id;
    state.sourceLang = found.sourceLang;
    state.targetLang = found.targetLang;
    state.openDropdown = null;
    closeFloatingDropdown();
    persistConfig({ activePresetId: found.id });
    updatePresetStripDom();
    updateLangControlsDom();
    if (state.sourceText.trim()) {
      runTranslation();
    }
  }

  function findMatchingPreset(src, tgt) {
    return state.presets.find((p) => p.sourceLang === src && p.targetLang === tgt) || null;
  }

  function setInlineLanguage(kind, code) {
    if (kind === 'source') {
      state.sourceLang = code;
      if (code !== 'auto' && code === state.targetLang) {
        state.targetLang = code === 'zh-CN' ? 'en' : 'zh-CN';
      }
    } else {
      state.targetLang = code;
      if (state.sourceLang !== 'auto' && state.sourceLang === code) {
        state.sourceLang = 'auto';
      }
    }
    const matched = findMatchingPreset(state.sourceLang, state.targetLang);
    if (matched) {
      state.activePresetId = matched.id;
      persistConfig({ activePresetId: matched.id });
    }
    state.openDropdown = null;
    closeFloatingDropdown();
    updatePresetStripDom();
    updateLangControlsDom();
    if (state.sourceText.trim()) {
      runTranslation();
    }
  }

  function swapLanguages() {
    if (state.sourceLang === 'auto') return;
    const prevSrc = state.sourceLang;
    const prevTgt = state.targetLang;
    state.sourceLang = prevTgt;
    state.targetLang = prevSrc;
    const matched = findMatchingPreset(state.sourceLang, state.targetLang);
    if (matched) {
      state.activePresetId = matched.id;
      persistConfig({ activePresetId: matched.id });
    }
    if (state.outputText && !state.isTranslating) {
      state.sourceText = state.outputText;
      state.outputText = '';
      const ta = document.getElementById('agyt-source-textarea');
      if (ta) ta.value = state.sourceText;
      updateCharCountDom();
    }
    updatePresetStripDom();
    updateLangControlsDom();
    if (state.sourceText.trim()) {
      runTranslation();
    }
  }

  // --- 主工作区 DOM 渲染与局部高频更新 ---
  function renderWorkspace() {
    let view = document.getElementById(CFG.viewId);
    if (!view) {
      view = document.createElement('section');
      view.id = CFG.viewId;
      document.body.appendChild(view);
    }
    view.setAttribute('aria-label', t('workspaceAriaLabel'));

    view.innerHTML =
      '<div class="agyt-shell-top"></div>' +
      '<div class="agyt-sheet">' +
        '<div id="agyt-update-banner-slot"></div>' +
        '<div class="agyt-main-shell">' +
          '<div class="agyt-toolbar">' +
            '<div class="agyt-toolbar-left">' +
              '<div id="agyt-preset-strip" class="agyt-preset-strip" role="tablist" aria-label="' + escapeHtml(t('presetsAriaLabel')) + '"></div>' +
              '<button id="agyt-add-preset-btn" type="button" class="agyt-icon-btn" title="' + escapeHtml(t('addPresetTitle')) + '">' + ICONS.plus + '</button>' +
              '<button id="agyt-manage-preset-btn" type="button" class="agyt-icon-btn" title="' + escapeHtml(t('managePresetsTitle')) + '">' + ICONS.sliders + '</button>' +
            '</div>' +
            '<div class="agyt-toolbar-right">' +
              '<button id="agyt-model-trigger" type="button" class="agyt-select-btn" aria-haspopup="listbox" aria-expanded="false"></button>' +
            '</div>' +
          '</div>' +
          '<div class="agyt-canvas">' +
          '<div class="agyt-pane agyt-pane-source">' +
            '<div class="agyt-pane-header">' +
              '<div class="agyt-pane-header-left">' +
                '<button id="agyt-source-lang-btn" type="button" class="agyt-lang-btn" aria-haspopup="listbox" aria-expanded="false"></button>' +
                '<button id="agyt-swap-lang-btn" type="button" class="agyt-icon-btn" title="' + escapeHtml(t('swapLangsTitle')) + '">' + ICONS.swap + '</button>' +
              '</div>' +
              '<div class="agyt-pane-header-right">' +
                '<span id="agyt-char-count" class="agyt-char-count">' + escapeHtml(t('charCount', { count: 0 })) + '</span>' +
                '<button id="agyt-clear-btn" type="button" class="agyt-icon-btn" title="' + escapeHtml(t('clearTextTitle')) + '">' + ICONS.close + '</button>' +
              '</div>' +
            '</div>' +
            '<textarea id="agyt-source-textarea" class="agyt-textarea" spellcheck="false" placeholder="' + escapeHtml(t('sourcePlaceholder')) + '"></textarea>' +
          '</div>' +
          '<div class="agyt-pane agyt-pane-target">' +
            '<div class="agyt-pane-header">' +
              '<div class="agyt-pane-header-left">' +
                '<button id="agyt-target-lang-btn" type="button" class="agyt-lang-btn" aria-haspopup="listbox" aria-expanded="false"></button>' +
              '</div>' +
              '<div class="agyt-pane-header-right">' +
                '<span id="agyt-output-status"></span>' +
                '<button id="agyt-copy-btn" type="button" class="agyt-ghost-btn" title="' + escapeHtml(t('copyTitle')) + '">' + ICONS.copy + '<span>' + escapeHtml(t('copyBtn')) + '</span></button>' +
              '</div>' +
            '</div>' +
            '<div id="agyt-output-scroll" class="agyt-output-scroll"></div>' +
          '</div>' +
        '</div>' +
        '<footer class="agyt-footer">' +
          '<div class="agyt-footer-hint">' +
            '<button id="agyt-check-update-btn" type="button" class="agyt-version-btn" title="' + escapeHtml(t('checkUpdateTitle')) + '">' +
              '<span id="agyt-footer-meta">v' + escapeHtml(UI_VERSION) + '</span>' +
              ICONS.refresh +
            '</button>' +
          '</div>' +
          '<div class="agyt-footer-actions" id="agyt-footer-actions"></div>' +
        '</footer>' +
      '</div>' +
    '</div>';

    // 绑定事件
    const ta = document.getElementById('agyt-source-textarea');
    ta.value = state.sourceText;
    ta.addEventListener('compositionstart', () => { state.isComposing = true; });
    ta.addEventListener('compositionend', () => {
      state.isComposing = false;
      state.sourceText = ta.value;
      updateCharCountDom();
      scheduleDebouncedTranslate();
    });
    ta.addEventListener('input', () => {
      state.sourceText = ta.value;
      updateCharCountDom();
      if (!state.isComposing) scheduleDebouncedTranslate();
    });
    ta.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        runTranslation({ bypassCache: e.shiftKey });
      }
    });

    document.getElementById('agyt-add-preset-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      openPresetModal(null);
    });
    document.getElementById('agyt-manage-preset-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      openPresetModal('manage');
    });
    document.getElementById('agyt-model-trigger').addEventListener('click', (e) => {
      e.stopPropagation();
      toggleDropdown('model');
    });
    document.getElementById('agyt-source-lang-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      toggleDropdown('source');
    });
    document.getElementById('agyt-target-lang-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      toggleDropdown('target');
    });
    document.getElementById('agyt-swap-lang-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      swapLanguages();
    });
    document.getElementById('agyt-clear-btn').addEventListener('click', () => {
      cancelActiveTranslation();
      state.sourceText = '';
      state.outputText = '';
      state.translateError = '';
      state.elapsedMs = null;
      state.fromCache = false;
      ta.value = '';
      updateCharCountDom();
      updateOutputPanelDom();
      updateActionFooterDom();
      ta.focus();
    });
    document.getElementById('agyt-check-update-btn').addEventListener('click', () => {
      handleManualCheckUpdate();
    });
    document.getElementById('agyt-copy-btn').addEventListener('click', () => {
      copyOutputText();
    });

    updatePresetStripDom();
    updateModelTriggerDom();
    updateUpdateBannerDom();
    updateLangControlsDom();
    updateCharCountDom();
    updateOutputPanelDom();
    updateActionFooterDom();
  }

  function updatePresetStripDom() {
    const strip = document.getElementById('agyt-preset-strip');
    if (!strip) return;
    strip.innerHTML = state.presets.map((preset) => {
      const isActive = preset.id === state.activePresetId &&
        preset.sourceLang === state.sourceLang &&
        preset.targetLang === state.targetLang;
      return (
        '<button type="button" class="agyt-preset-pill ' + (isActive ? 'active' : '') + '" ' +
          'role="tab" aria-selected="' + (isActive ? 'true' : 'false') + '" ' +
          'data-preset-id="' + escapeHtml(preset.id) + '">' +
          escapeHtml(getDisplayPresetName(preset)) +
        '</button>'
      );
    }).join('');

    strip.querySelectorAll('.agyt-preset-pill').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.getAttribute('data-preset-id');
        if (id) selectPreset(id);
      });
    });
  }

  function updateModelTriggerDom() {
    const btn = document.getElementById('agyt-model-trigger');
    if (!btn) return;
    btn.setAttribute('aria-expanded', state.openDropdown === 'model' ? 'true' : 'false');

    const activeFull = state.selectedModel
      ? state.models.find((m) => m.model === state.selectedModel.model || m.modelId === state.selectedModel.modelId)
      : null;

    if (activeFull) {
      const iconHtml = renderProviderIcon(activeFull.iconUri, activeFull.familyName, activeFull.familyKey && activeFull.familyKey.includes('orchestrator'));
      const tierText = translateTierLabel(activeFull.tierRaw);
      btn.innerHTML =
        iconHtml +
        '<span class="agyt-model-label">' + escapeHtml(activeFull.familyName || activeFull.label) + '</span>' +
        (tierText ? '<span class="agyt-model-tier-muted">' + escapeHtml(tierText) + '</span>' : '') +
        ICONS.chevronDown;
      return;
    }

    if (state.selectedModel && state.selectedModel.label) {
      const parsed = parseModelFamilyInfo(state.selectedModel, null);
      const isOrch = parsed.familyKey.includes('orchestrator');
      const tierText = translateTierLabel(parsed.tierRaw);
      btn.innerHTML =
        renderProviderIcon('', parsed.familyName, isOrch) +
        '<span class="agyt-model-label">' + escapeHtml(parsed.familyName) + '</span>' +
        (tierText ? '<span class="agyt-model-tier-muted">' + escapeHtml(tierText) + '</span>' : '') +
        ICONS.chevronDown;
      return;
    }

    btn.innerHTML =
      ICONS.spark +
      '<span class="agyt-model-label">' + escapeHtml(state.modelsLoading ? t('loadingModels') : t('selectModel')) + '</span>' +
      ICONS.chevronDown;
  }

  function updateVersionButtonDom() {
    const btn = document.getElementById('agyt-check-update-btn');
    if (!btn) return;
    btn.classList.toggle('agyt-spin', Boolean(state.isCheckingUpdate));
    btn.title = state.isCheckingUpdate ? t('checkingUpdateTitle') : t('checkUpdateTitle');
    btn.innerHTML =
      '<span id="agyt-footer-meta">v' + escapeHtml(UI_VERSION) + '</span>' +
      (hasVisibleUpdate() ? '<span class="agyt-update-dot" aria-hidden="true"></span>' : '') +
      ICONS.refresh;
  }

  function updateUpdateBannerDom() {
    const slot = document.getElementById('agyt-update-banner-slot');
    if (!slot) return;
    if (!hasVisibleUpdate()) {
      slot.innerHTML = '';
      return;
    }
    const ver = (state.updateInfo && state.updateInfo.latestVersion) || '';
    slot.innerHTML =
      '<div class="agyt-update-banner">' +
        '<div class="agyt-update-banner-left">' +
          '<span class="agyt-update-dot"></span>' +
          '<span>' + escapeHtml(t('updateBannerText', { latest: ver, current: UI_VERSION })) + '</span>' +
        '</div>' +
        '<div class="agyt-update-banner-actions">' +
          '<button id="agyt-do-update-btn" type="button" class="agyt-primary-btn" style="height:26px;padding:0 11px;font-size:12px;"' +
            (state.isUpdating ? ' disabled' : '') + '>' +
            escapeHtml(state.isUpdating ? t('updatingBtn') : t('updateNowBtn')) +
          '</button>' +
          '<button id="agyt-dismiss-update-btn" type="button" class="agyt-icon-btn" style="width:26px;height:26px;" title="' + escapeHtml(t('dismissUpdateTitle')) + '">' +
            ICONS.close +
          '</button>' +
        '</div>' +
      '</div>';

    const updateBtn = document.getElementById('agyt-do-update-btn');
    if (updateBtn) {
      updateBtn.addEventListener('click', () => handlePerformUpdate());
    }
    const dismissBtn = document.getElementById('agyt-dismiss-update-btn');
    if (dismissBtn) {
      dismissBtn.addEventListener('click', () => {
        const latestVer = state.updateInfo ? state.updateInfo.latestVersion : '';
        if (state.updateInfo) state.updateInfo.isDismissed = true;
        renderSidebarButton();
        updateUpdateBannerDom();
        callBridge('dismiss_update', { version: latestVer }).catch(() => {});
      });
    }
  }

  function updateLangControlsDom() {
    const srcBtn = document.getElementById('agyt-source-lang-btn');
    const tgtBtn = document.getElementById('agyt-target-lang-btn');
    const swapBtn = document.getElementById('agyt-swap-lang-btn');

    if (srcBtn) {
      srcBtn.setAttribute('aria-expanded', state.openDropdown === 'source' ? 'true' : 'false');
      srcBtn.innerHTML = '<span>' + escapeHtml(getLangLabel(state.sourceLang)) + '</span>' + ICONS.chevronDown;
    }
    if (tgtBtn) {
      tgtBtn.setAttribute('aria-expanded', state.openDropdown === 'target' ? 'true' : 'false');
      tgtBtn.innerHTML = '<span>' + escapeHtml(getLangLabel(state.targetLang)) + '</span>' + ICONS.chevronDown;
    }
    if (swapBtn) {
      swapBtn.disabled = state.sourceLang === 'auto';
      swapBtn.title = state.sourceLang === 'auto' ? t('swapDisabledTitle') : t('swapLangsTitle');
    }
  }

  function updateCharCountDom() {
    const el = document.getElementById('agyt-char-count');
    if (el) el.textContent = t('charCount', { count: state.sourceText.length });
    const clearBtn = document.getElementById('agyt-clear-btn');
    if (clearBtn) clearBtn.disabled = state.sourceText.length === 0;
  }

  function updateOutputPanelDom() {
    const box = document.getElementById('agyt-output-scroll');
    const statusEl = document.getElementById('agyt-output-status');
    const copyBtn = document.getElementById('agyt-copy-btn');
    if (!box) return;

    if (statusEl) {
      if (state.isTranslating) {
        statusEl.innerHTML = '<span class="agyt-status-live"><span class="agyt-status-pulse"></span><span>' + escapeHtml(t('translatingStatus')) + '</span></span>';
      } else if (state.fromCache && state.outputText) {
        statusEl.innerHTML = '<span class="agyt-latency-badge">' + escapeHtml(t('cacheHitStatus')) + '</span>';
      } else if (state.elapsedMs !== null && state.outputText) {
        const sec = state.elapsedMs >= 1000
          ? (state.elapsedMs / 1000).toFixed(2) + 's'
          : state.elapsedMs + 'ms';
        statusEl.innerHTML = '<span class="agyt-latency-badge">' + sec + '</span>';
      } else {
        statusEl.innerHTML = '';
      }
    }

    if (copyBtn) {
      copyBtn.disabled = !state.outputText;
      copyBtn.title = t('copyTitle');
      copyBtn.innerHTML = (state.copied ? ICONS.check : ICONS.copy) + '<span>' + escapeHtml(state.copied ? t('copiedBtn') : t('copyBtn')) + '</span>';
    }

    if (state.translateError) {
      box.innerHTML =
        '<div class="agyt-error-box">' +
          '<div>' + escapeHtml(state.translateError) + '</div>' +
          '<div><button id="agyt-retry-btn" type="button" class="agyt-ghost-btn">' + escapeHtml(t('retryTranslateBtn')) + '</button></div>' +
        '</div>';
      const retryBtn = document.getElementById('agyt-retry-btn');
      if (retryBtn) retryBtn.addEventListener('click', () => runTranslation({ bypassCache: true }));
      return;
    }

    if (state.isTranslating && state.isWaitingFirstToken && !state.outputText) {
      box.innerHTML =
        '<div class="agyt-skeleton" aria-label="' + escapeHtml(t('waitingModelAria')) + '">' +
          '<div class="agyt-skeleton-line" style="width:82%;"></div>' +
          '<div class="agyt-skeleton-line" style="width:66%;"></div>' +
          '<div class="agyt-skeleton-line" style="width:48%;"></div>' +
        '</div>';
      return;
    }

    if (state.outputText) {
      let textEl = box.querySelector('.agyt-output-text');
      if (!textEl) {
        box.innerHTML = '<div class="agyt-output-text"></div>';
        textEl = box.querySelector('.agyt-output-text');
      }
      textEl.textContent = state.outputText;
      return;
    }

    box.innerHTML = '<div class="agyt-output-empty">' + escapeHtml(t('outputEmptyHint')) + '</div>';
  }

  function updateActionFooterDom() {
    const actionsEl = document.getElementById('agyt-footer-actions');
    updateVersionButtonDom();
    if (!actionsEl) return;

    if (state.isTranslating) {
      actionsEl.innerHTML =
        '<button id="agyt-stop-btn" type="button" class="agyt-primary-btn danger">' +
          ICONS.stop + '<span>' + escapeHtml(t('stopBtn')) + '</span>' +
        '</button>';
      const stopBtn = document.getElementById('agyt-stop-btn');
      if (stopBtn) stopBtn.addEventListener('click', () => cancelActiveTranslation());
    } else {
      actionsEl.innerHTML =
        '<button id="agyt-retranslate-btn" type="button" class="agyt-ghost-btn"' +
          (!state.sourceText.trim() ? ' disabled' : '') + '>' + escapeHtml(t('retranslateBtn')) + '</button>' +
        '<button id="agyt-translate-btn" type="button" class="agyt-primary-btn"' +
          (!state.sourceText.trim() ? ' disabled' : '') + '>' + escapeHtml(t('translateBtn')) + '</button>';
      const reBtn = document.getElementById('agyt-retranslate-btn');
      if (reBtn) reBtn.addEventListener('click', () => runTranslation({ bypassCache: true }));
      const goBtn = document.getElementById('agyt-translate-btn');
      if (goBtn) goBtn.addEventListener('click', () => runTranslation({ bypassCache: false }));
    }
  }

  async function copyOutputText() {
    if (!state.outputText) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(state.outputText);
      } else {
        const tmp = document.createElement('textarea');
        tmp.value = state.outputText;
        tmp.style.position = 'fixed';
        tmp.style.opacity = '0';
        document.body.appendChild(tmp);
        tmp.select();
        document.execCommand('copy');
        tmp.remove();
      }
      state.copied = true;
      updateOutputPanelDom();
      if (copyFeedbackTimer) clearTimeout(copyFeedbackTimer);
      copyFeedbackTimer = setTimeout(() => {
        state.copied = false;
        updateOutputPanelDom();
      }, 1600);
    } catch (_) {
      showToast(t('copyFailedToast'));
    }
  }

  // --- 浮动下拉选择器（模型分层选择器 / 源语言 / 目标语言） ---
  const DROPDOWN_ID = 'agyt-floating-dropdown';
  const SUBMENU_ID = 'agyt-model-submenu';
  let submenuCloseTimer = null;

  function closeModelSubmenu() {
    if (submenuCloseTimer) {
      clearTimeout(submenuCloseTimer);
      submenuCloseTimer = null;
    }
    state.hoveredFamilyKey = null;
    const sub = document.getElementById(SUBMENU_ID);
    if (sub) sub.remove();
    const menu = document.getElementById(DROPDOWN_ID);
    if (menu) {
      menu.querySelectorAll('.agyt-model-family-row.hovered').forEach((el) => el.classList.remove('hovered'));
    }
  }

  function scheduleCloseModelSubmenu() {
    if (submenuCloseTimer) clearTimeout(submenuCloseTimer);
    submenuCloseTimer = setTimeout(() => {
      submenuCloseTimer = null;
      closeModelSubmenu();
    }, 180);
  }

  function cancelCloseModelSubmenu() {
    if (submenuCloseTimer) {
      clearTimeout(submenuCloseTimer);
      submenuCloseTimer = null;
    }
  }

  function selectModelVariant(picked) {
    if (!picked) return;
    state.selectedModel = {
      model: picked.model,
      modelId: picked.modelId,
      label: picked.label
    };
    persistConfig({ selectedModel: state.selectedModel });
    state.openDropdown = null;
    closeFloatingDropdown();
    if (state.sourceText.trim()) runTranslation();
  }

  function openModelSubmenuForFamily(familyKey, rowEl) {
    cancelCloseModelSubmenu();
    const grp = state.modelGroups.find((g) => g.key === familyKey);
    const menu = document.getElementById(DROPDOWN_ID);
    if (!grp || !menu || !rowEl || grp.variants.length <= 1) {
      closeModelSubmenu();
      return;
    }

    state.hoveredFamilyKey = familyKey;
    menu.querySelectorAll('.agyt-model-family-row').forEach((el) => {
      el.classList.toggle('hovered', el.getAttribute('data-family-key') === familyKey);
    });

    let sub = document.getElementById(SUBMENU_ID);
    if (!sub) {
      sub = document.createElement('div');
      sub.id = SUBMENU_ID;
      sub.className = 'agyt-model-submenu';
      sub.setAttribute('role', 'menu');
      sub.addEventListener('mouseenter', cancelCloseModelSubmenu);
      sub.addEventListener('mouseleave', scheduleCloseModelSubmenu);
      document.body.appendChild(sub);
    }

    sub.innerHTML = grp.variants.map((v) => {
      const isSel = state.selectedModel &&
        (state.selectedModel.model === v.model || state.selectedModel.modelId === v.modelId);
      const displayTier = translateTierLabel(v.tierRaw) || v.label;
      return (
        '<button type="button" class="agyt-submenu-item ' + (isSel ? 'active' : '') + '" data-model="' + escapeHtml(v.model) + '">' +
          '<span>' + escapeHtml(displayTier) + '</span>' +
          (isSel ? ICONS.check : '') +
        '</button>'
      );
    }).join('');

    sub.querySelectorAll('.agyt-submenu-item[data-model]').forEach((item) => {
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        const modelVal = item.getAttribute('data-model');
        const picked = state.models.find((m) => m.model === modelVal);
        selectModelVariant(picked);
      });
    });

    const menuRect = menu.getBoundingClientRect();
    const rowRect = rowEl.getBoundingClientRect();
    const subW = Math.max(154, sub.offsetWidth || 154);
    const subH = sub.offsetHeight || (grp.variants.length * 36 + 10);

    // 优先在主菜单左侧展开（右上角场景不会超出视口），空间不足时自动切至右侧
    let left = Math.round(menuRect.left - subW - 6);
    if (left < 12) {
      left = Math.round(Math.min(window.innerWidth - subW - 12, menuRect.right + 6));
    }
    let top = Math.round(rowRect.top - 5);
    if (top + subH > window.innerHeight - 12) {
      top = Math.max(12, window.innerHeight - subH - 12);
    }
    sub.style.left = left + 'px';
    sub.style.top = top + 'px';
  }

  function closeFloatingDropdown() {
    closeModelSubmenu();
    const existing = document.getElementById(DROPDOWN_ID);
    if (existing) existing.remove();
    updateModelTriggerDom();
    updateLangControlsDom();
  }

  function toggleDropdown(kind) {
    if (state.openDropdown === kind) {
      state.openDropdown = null;
      closeFloatingDropdown();
      return;
    }
    state.openDropdown = kind;
    state.hoveredFamilyKey = null;
    if (kind === 'model' && !state.modelsLoaded) {
      fetchAvailableModels(false);
    }
    renderFloatingDropdown();
    updateModelTriggerDom();
    updateLangControlsDom();
  }

  function renderFloatingDropdown() {
    const kind = state.openDropdown;
    if (!kind) {
      closeFloatingDropdown();
      return;
    }

    const triggerId = kind === 'model'
      ? 'agyt-model-trigger'
      : (kind === 'source' ? 'agyt-source-lang-btn' : 'agyt-target-lang-btn');
    const trigger = document.getElementById(triggerId);
    if (!trigger) return;

    let menu = document.getElementById(DROPDOWN_ID);
    if (!menu) {
      menu = document.createElement('div');
      menu.id = DROPDOWN_ID;
      menu.setAttribute('role', 'listbox');
      document.body.appendChild(menu);
    }

    menu.className = kind === 'model' ? 'agyt-dropdown-menu agyt-model-popover' : 'agyt-dropdown-menu';

    const rect = trigger.getBoundingClientRect();
    const alignRight = kind === 'model';
    menu.style.top = Math.min(window.innerHeight - 140, Math.round(rect.bottom + 8)) + 'px';
    if (alignRight) {
      menu.style.left = 'auto';
      menu.style.right = Math.max(12, Math.round(window.innerWidth - rect.right)) + 'px';
      menu.style.minWidth = '316px';
    } else {
      menu.style.right = 'auto';
      menu.style.left = Math.max(12, Math.round(rect.left)) + 'px';
      menu.style.minWidth = '200px';
    }

    if (kind === 'model') {
      closeModelSubmenu();
      const groups = state.modelGroups || [];

      const bodyHtml = state.modelsLoading && groups.length === 0
        ? '<div class="agyt-output-empty" style="padding:18px 12px;text-align:center;">' + escapeHtml(t('fetchingModels')) + '</div>'
        : (groups.length === 0
            ? '<div class="agyt-output-empty" style="padding:18px 12px;text-align:center;">' +
                escapeHtml(state.modelsError || t('noModelsAvailable')) +
              '</div>'
            : groups.map((grp) => {
                const activeVariant = state.selectedModel
                  ? grp.variants.find((v) => v.model === state.selectedModel.model || v.modelId === state.selectedModel.modelId)
                  : null;
                const isFamilyActive = Boolean(activeVariant);
                // 未激活的模型族展示默认推荐档位（与原生选择器视觉对齐：优先中档/首个变体）
                const previewVariant = activeVariant ||
                  grp.variants.find((v) => v.tierKey === 'medium') ||
                  grp.variants[0];
                const previewTierText = previewVariant ? translateTierLabel(previewVariant.tierRaw) : '';
                const isNew = String(grp.tagTitle || '').toLowerCase() === 'new';
                const descAttr = grp.tagDescription ? ' title="' + escapeHtml(grp.tagDescription) + '"' : '';
                let badgeHtml = '';
                if (isNew) {
                  badgeHtml =
                    '<span class="agyt-model-new-pill"' + descAttr + '>' +
                      '<span>' + escapeHtml(t('modelNewTag')) + '</span>' +
                      (grp.tagDescription ? '<span class="agyt-model-info-icon">' + ICONS.info + '</span>' : '') +
                    '</span>';
                } else if (grp.tagDescription) {
                  badgeHtml = '<span class="agyt-model-info-icon"' + descAttr + '>' + ICONS.info + '</span>';
                }
                const endIcon = isFamilyActive ? ICONS.check : (grp.variants.length > 1 ? ICONS.chevronRight : '');
                return (
                  '<button type="button" class="agyt-model-family-row ' + (isFamilyActive ? 'active' : '') + '" data-family-key="' + escapeHtml(grp.key) + '">' +
                    renderProviderIcon(grp.iconUri, grp.name, grp.isOrchestrator) +
                    '<span class="agyt-model-family-main">' +
                      '<span class="agyt-model-family-name">' + escapeHtml(grp.name) + '</span>' +
                      (previewTierText
                        ? '<span class="agyt-model-family-tier">' + escapeHtml(previewTierText) + '</span>'
                        : '') +
                      badgeHtml +
                    '</span>' +
                    '<span class="agyt-model-row-end">' + endIcon + '</span>' +
                  '</button>'
                );
              }).join(''));

      menu.innerHTML =
        '<div class="agyt-model-pop-header">' +
          '<span>' + escapeHtml(t('modelPopoverTitle')) + '</span>' +
          '<button id="agyt-refresh-models-btn" type="button" class="agyt-icon-btn' + (state.modelsLoading ? ' agyt-spin' : '') + '" style="width:24px;height:24px;" title="' + escapeHtml(t('refreshModelsTitle')) + '">' +
            ICONS.refresh +
          '</button>' +
        '</div>' +
        '<div class="agyt-dropdown-list">' + bodyHtml + '</div>';

      menu.onmouseleave = () => scheduleCloseModelSubmenu();
      menu.onmouseenter = () => cancelCloseModelSubmenu();

      menu.querySelectorAll('.agyt-model-family-row[data-family-key]').forEach((row) => {
        const key = row.getAttribute('data-family-key');
        row.addEventListener('mouseenter', () => {
          openModelSubmenuForFamily(key, row);
        });
        row.addEventListener('click', (e) => {
          e.stopPropagation();
          const grp = groups.find((g) => g.key === key);
          if (!grp || grp.variants.length === 0) return;
          if (grp.variants.length === 1) {
            selectModelVariant(grp.variants[0]);
            return;
          }
          // 若二级菜单尚未打开则先展开供精细选择档位，再次点击则直接选中该族最快的默认档位
          if (state.hoveredFamilyKey !== key || !document.getElementById(SUBMENU_ID)) {
            openModelSubmenuForFamily(key, row);
          } else {
            const preferred = grp.variants.find((v) => v.tierKey === 'low') || grp.variants[0];
            selectModelVariant(preferred);
          }
        });
      });

      const refreshBtn = document.getElementById('agyt-refresh-models-btn');
      if (refreshBtn) {
        refreshBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          fetchAvailableModels(true);
        });
      }
      return;
    }

    const langPool = kind === 'source' ? LANGUAGES : TARGET_LANGUAGES;
    const currentCode = kind === 'source' ? state.sourceLang : state.targetLang;
    menu.innerHTML =
      '<div class="agyt-dropdown-list">' +
      langPool.map((item) => {
        const isSel = item.code === currentCode;
        return (
          '<button type="button" class="agyt-dropdown-item ' + (isSel ? 'active' : '') + '" data-lang-code="' + escapeHtml(item.code) + '">' +
            '<span>' + escapeHtml(getLangLabel(item.code)) + '</span>' +
            (isSel ? ICONS.check : '') +
          '</button>'
        );
      }).join('') +
      '</div>';

    menu.querySelectorAll('.agyt-dropdown-item[data-lang-code]').forEach((item) => {
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        const code = item.getAttribute('data-lang-code');
        if (code) setInlineLanguage(kind, code);
      });
    });
  }

  // --- 预设管理弹窗（添加 / 编辑 / 排序 / 删除 / 恢复默认） ---
  function openPresetModal(modeOrId) {
    state.openDropdown = null;
    closeFloatingDropdown();
    state.presetModalOpen = true;
    state.editingPresetId = (modeOrId && modeOrId !== 'manage') ? modeOrId : null;
    renderPresetModal();
  }

  function closePresetModal() {
    state.presetModalOpen = false;
    state.editingPresetId = null;
    const modal = document.getElementById(MODAL_ID);
    if (modal) modal.remove();
  }

  function renderPresetModal() {
    let modal = document.getElementById(MODAL_ID);
    if (!modal) {
      modal = document.createElement('div');
      modal.id = MODAL_ID;
      document.body.appendChild(modal);
    }

    const editingPreset = state.editingPresetId
      ? state.presets.find((p) => p.id === state.editingPresetId) || null
      : null;

    const formSrc = editingPreset ? editingPreset.sourceLang : state.sourceLang;
    const formTgt = editingPreset ? editingPreset.targetLang : state.targetLang;
    const formName = editingPreset
      ? (isAutoGeneratedPresetName(editingPreset.name, editingPreset.sourceLang, editingPreset.targetLang) ? '' : editingPreset.name)
      : '';

    const srcOptions = LANGUAGES.map((l) =>
      '<option value="' + escapeHtml(l.code) + '"' + (l.code === formSrc ? ' selected' : '') + '>' + escapeHtml(getLangLabel(l.code)) + '</option>'
    ).join('');

    const tgtOptions = TARGET_LANGUAGES.map((l) =>
      '<option value="' + escapeHtml(l.code) + '"' + (l.code === formTgt ? ' selected' : '') + '>' + escapeHtml(getLangLabel(l.code)) + '</option>'
    ).join('');

    const rowsHtml = state.presets.map((p, idx) => {
      const isEditing = editingPreset && editingPreset.id === p.id;
      return (
        '<div class="agyt-preset-row ' + (isEditing ? 'editing' : '') + '">' +
          '<div class="agyt-preset-row-info">' +
            '<span class="agyt-preset-row-name">' + escapeHtml(getDisplayPresetName(p)) + '</span>' +
            '<span class="agyt-preset-row-meta">' + escapeHtml(getLangLabel(p.sourceLang) + ' → ' + getLangLabel(p.targetLang)) + '</span>' +
          '</div>' +
          '<div class="agyt-preset-row-actions">' +
            '<button type="button" class="agyt-icon-btn" data-pm-action="up" data-id="' + escapeHtml(p.id) + '" title="' + escapeHtml(t('moveUpTitle')) + '"' + (idx === 0 ? ' disabled' : '') + '>' + ICONS.up + '</button>' +
            '<button type="button" class="agyt-icon-btn" data-pm-action="down" data-id="' + escapeHtml(p.id) + '" title="' + escapeHtml(t('moveDownTitle')) + '"' + (idx === state.presets.length - 1 ? ' disabled' : '') + '>' + ICONS.down + '</button>' +
            '<button type="button" class="agyt-icon-btn" data-pm-action="edit" data-id="' + escapeHtml(p.id) + '" title="' + escapeHtml(t('editTitle')) + '">' + ICONS.edit + '</button>' +
            '<button type="button" class="agyt-icon-btn" data-pm-action="delete" data-id="' + escapeHtml(p.id) + '" title="' + escapeHtml(t('deleteTitle')) + '"' + (state.presets.length <= 1 ? ' disabled' : '') + '>' + ICONS.trash + '</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    const examplePresetName = buildPresetName('en', state.lang === 'zh-TW' ? 'zh-TW' : 'zh-CN');

    modal.innerHTML =
      '<div class="agyt-modal-dialog" role="dialog" aria-modal="true" aria-label="' + escapeHtml(t('presetModalAria')) + '">' +
        '<div class="agyt-modal-header">' +
          '<span class="agyt-modal-title">' + escapeHtml(t('presetModalTitle')) + '</span>' +
          '<button id="agyt-modal-close-btn" type="button" class="agyt-icon-btn" title="' + escapeHtml(t('closeTitle')) + '">' + ICONS.close + '</button>' +
        '</div>' +
        '<div class="agyt-modal-body">' +
          '<div class="agyt-preset-rows">' + rowsHtml + '</div>' +
          '<div class="agyt-form-box">' +
            '<div class="agyt-form-title">' + escapeHtml(editingPreset ? t('editPresetHeading') : t('addPresetHeading')) + '</div>' +
            '<div class="agyt-form-grid">' +
              '<div class="agyt-field">' +
                '<label for="agyt-form-src">' + escapeHtml(t('sourceLangLabel')) + '</label>' +
                '<select id="agyt-form-src" class="agyt-native-select">' + srcOptions + '</select>' +
              '</div>' +
              '<div class="agyt-field">' +
                '<label for="agyt-form-tgt">' + escapeHtml(t('targetLangLabel')) + '</label>' +
                '<select id="agyt-form-tgt" class="agyt-native-select">' + tgtOptions + '</select>' +
              '</div>' +
            '</div>' +
            '<div class="agyt-field">' +
              '<label for="agyt-form-name">' + escapeHtml(t('presetNameLabel', { example: examplePresetName })) + '</label>' +
              '<input id="agyt-form-name" type="text" class="agyt-input" maxlength="28" placeholder="' + escapeHtml(buildPresetName(formSrc, formTgt)) + '" value="' + escapeHtml(formName) + '">' +
            '</div>' +
            '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:2px;">' +
              (editingPreset ? '<button id="agyt-form-cancel-edit" type="button" class="agyt-ghost-btn">' + escapeHtml(t('cancelEditBtn')) + '</button>' : '') +
              '<button id="agyt-form-submit" type="button" class="agyt-primary-btn" style="height:30px;padding:0 14px;font-size:12.5px;">' +
                escapeHtml(editingPreset ? t('saveChangesBtn') : t('addPresetBtn')) +
              '</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="agyt-modal-footer">' +
          '<button id="agyt-reset-presets-btn" type="button" class="agyt-ghost-btn">' + escapeHtml(t('resetPresetsBtn')) + '</button>' +
          '<button id="agyt-modal-done-btn" type="button" class="agyt-ghost-btn">' + escapeHtml(t('doneBtn')) + '</button>' +
        '</div>' +
      '</div>';

    modal.onclick = (e) => {
      if (e.target === modal) closePresetModal();
    };
    document.getElementById('agyt-modal-close-btn').addEventListener('click', closePresetModal);
    document.getElementById('agyt-modal-done-btn').addEventListener('click', closePresetModal);

    const srcSel = document.getElementById('agyt-form-src');
    const tgtSel = document.getElementById('agyt-form-tgt');
    const nameInput = document.getElementById('agyt-form-name');
    const syncPlaceholder = () => {
      nameInput.placeholder = buildPresetName(srcSel.value, tgtSel.value);
    };
    srcSel.addEventListener('change', syncPlaceholder);
    tgtSel.addEventListener('change', syncPlaceholder);

    const cancelEditBtn = document.getElementById('agyt-form-cancel-edit');
    if (cancelEditBtn) {
      cancelEditBtn.addEventListener('click', () => {
        state.editingPresetId = null;
        renderPresetModal();
      });
    }

    document.getElementById('agyt-form-submit').addEventListener('click', () => {
      const sCode = srcSel.value;
      const tCode = tgtSel.value;
      if (sCode !== 'auto' && sCode === tCode) {
        showToast(t('sameLangToast'));
        return;
      }
      const customName = nameInput.value.trim();
      const finalName = customName ? customName.slice(0, 28) : buildPresetName(sCode, tCode);

      if (editingPreset) {
        state.presets = state.presets.map((p) =>
          p.id === editingPreset.id
            ? { ...p, name: finalName, sourceLang: sCode, targetLang: tCode }
            : p
        );
        if (state.activePresetId === editingPreset.id) {
          state.sourceLang = sCode;
          state.targetLang = tCode;
        }
        state.editingPresetId = null;
      } else {
        const newPreset = {
          id: 'preset-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          name: finalName,
          sourceLang: sCode,
          targetLang: tCode
        };
        state.presets = [...state.presets, newPreset];
        state.activePresetId = newPreset.id;
        state.sourceLang = newPreset.sourceLang;
        state.targetLang = newPreset.targetLang;
      }

      persistConfig({ presets: state.presets, activePresetId: state.activePresetId });
      updatePresetStripDom();
      updateLangControlsDom();
      renderPresetModal();
      if (state.sourceText.trim()) runTranslation();
    });

    document.getElementById('agyt-reset-presets-btn').addEventListener('click', () => {
      state.presets = getDefaultPresetsForLang(state.lang);
      state.activePresetId = state.presets[0].id;
      state.sourceLang = state.presets[0].sourceLang;
      state.targetLang = state.presets[0].targetLang;
      state.editingPresetId = null;
      persistConfig({ presets: state.presets, activePresetId: state.activePresetId });
      updatePresetStripDom();
      updateLangControlsDom();
      renderPresetModal();
      showToast(t('resetPresetsToast'));
    });

    modal.querySelectorAll('button[data-pm-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-pm-action');
        const id = btn.getAttribute('data-id');
        const idx = state.presets.findIndex((p) => p.id === id);
        if (idx < 0) return;

        if (action === 'edit') {
          state.editingPresetId = id;
          renderPresetModal();
          return;
        }
        if (action === 'up' && idx > 0) {
          const list = [...state.presets];
          const tmp = list[idx - 1];
          list[idx - 1] = list[idx];
          list[idx] = tmp;
          state.presets = list;
        } else if (action === 'down' && idx < state.presets.length - 1) {
          const list = [...state.presets];
          const tmp = list[idx + 1];
          list[idx + 1] = list[idx];
          list[idx] = tmp;
          state.presets = list;
        } else if (action === 'delete' && state.presets.length > 1) {
          state.presets = state.presets.filter((p) => p.id !== id);
          if (state.editingPresetId === id) state.editingPresetId = null;
          if (state.activePresetId === id) {
            state.activePresetId = state.presets[0].id;
            state.sourceLang = state.presets[0].sourceLang;
            state.targetLang = state.presets[0].targetLang;
          }
        }
        persistConfig({ presets: state.presets, activePresetId: state.activePresetId });
        updatePresetStripDom();
        updateLangControlsDom();
        renderPresetModal();
      });
    });
  }

  // --- 内置更新操作 ---
  async function handleManualCheckUpdate() {
    if (state.isCheckingUpdate) return;
    state.isCheckingUpdate = true;
    updateVersionButtonDom();
    showToast(t('checkingUpdateToast'), 1800);
    try {
      const res = await callBridge('check_update');
      if (res && res.ok) {
        state.updateInfo = {
          checked: true,
          hasUpdate: !!res.hasUpdate,
          localVersion: res.localVersion,
          latestVersion: res.latestVersion,
          isDismissed: false,
          releaseUrl: res.releaseUrl
        };
        renderSidebarButton();
        updateUpdateBannerDom();
        if (res.hasUpdate) {
          showToast(t('updateFoundToast', { version: res.latestVersion }));
        } else {
          showToast(t('upToDateToast', { version: res.localVersion }));
        }
      } else {
        showToast(t('checkUpdateFailedToast', { msg: (res && res.error) || t('networkError') }));
      }
    } catch (err) {
      showToast(t('checkUpdateFailedToast', { msg: err.message }));
    } finally {
      state.isCheckingUpdate = false;
      updateVersionButtonDom();
    }
  }

  async function handlePerformUpdate() {
    if (state.isUpdating) return;
    state.isUpdating = true;
    updateUpdateBannerDom();
    try {
      const res = await callBridge('perform_update');
      const ver = (res && res.version) || (state.updateInfo && state.updateInfo.latestVersion) || '';
      state.updateInfo = { ...(state.updateInfo || {}), hasUpdate: false, isDismissed: false };
      state.isUpdating = false;
      renderSidebarButton();
      updateUpdateBannerDom();
      showToast(t('updatedSuccessToast', { version: ver }));
    } catch (err) {
      state.isUpdating = false;
      updateUpdateBannerDom();
      showToast(t('updateFailedToast', { msg: err.message }), 4000);
    }
  }

  function setUpdateInfo(info) {
    if (!info || typeof info !== 'object') return;
    state.updateInfo = info;
    renderSidebarButton();
    if (state.isOpen) updateUpdateBannerDom();
  }

  async function refreshState() {
    const nativeLocalePromise = syncAppLocaleFromNativeStorage();
    try {
      const data = await callBridge('get_state', { port: getCurrentPort() });
      const syncedFromNative = await nativeLocalePromise;
      if (!syncedFromNative && data && typeof data.appLocale === 'string') {
        applyAppLocale(data.appLocale);
      }
      if (data && typeof data.csrfToken === 'string' && data.csrfToken) {
        state.csrfToken = data.csrfToken;
      }
      if (data && data.config) {
        const cfg = data.config;
        state.presets = sanitizePresets(cfg.presets, state.lang);
        if (state.presets.some((p) => p.id === cfg.activePresetId)) {
          state.activePresetId = cfg.activePresetId;
        } else {
          state.activePresetId = state.presets[0].id;
        }
        const activePreset = state.presets.find((p) => p.id === state.activePresetId) || state.presets[0];
        if (!state.isOpen) {
          state.sourceLang = activePreset.sourceLang;
          state.targetLang = activePreset.targetLang;
        }
        if (cfg.selectedModel) state.selectedModel = cfg.selectedModel;
        if (typeof cfg.autoTranslate === 'boolean') state.autoTranslate = cfg.autoTranslate;
        saveLocalCache({
          selectedModel: state.selectedModel,
          presets: state.presets,
          activePresetId: state.activePresetId,
          autoTranslate: state.autoTranslate
        });
      }
      if (data && data.updateInfo) {
        state.updateInfo = data.updateInfo;
      }
      renderSidebarButton();
      if (state.isOpen) {
        updatePresetStripDom();
        updateModelTriggerDom();
        updateUpdateBannerDom();
        updateVersionButtonDom();
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  // --- 全局事件监听 ---
  const onDocClick = (e) => {
    const target = e.target;
    if (state.openDropdown) {
      const menu = document.getElementById(DROPDOWN_ID);
      const sub = document.getElementById(SUBMENU_ID);
      if (
        menu && !menu.contains(target) &&
        (!sub || !sub.contains(target)) &&
        !target.closest('#agyt-model-trigger') &&
        !target.closest('#agyt-source-lang-btn') &&
        !target.closest('#agyt-target-lang-btn')
      ) {
        state.openDropdown = null;
        closeFloatingDropdown();
      }
    }

    // 点击侧边栏其它入口或对话列表时，自动收起翻译视图，保持原生切换体验
    if (state.isOpen && !state.presetModalOpen) {
      const view = document.getElementById(CFG.viewId);
      const myBtn = document.getElementById(CFG.btnId);
      const menu = document.getElementById(DROPDOWN_ID);
      const sub = document.getElementById(SUBMENU_ID);
      if (
        (!view || !view.contains(target)) &&
        (!myBtn || !myBtn.contains(target)) &&
        (!menu || !menu.contains(target)) &&
        (!sub || !sub.contains(target))
      ) {
        const clickedInteractiveSidebar = target.closest('a, button, [role="button"], [role="listitem"]');
        if (clickedInteractiveSidebar) {
          const split = document.querySelector(CFG.sidebarSplitSelector);
          const inSidebar = split && split.children[0] && split.children[0].contains(clickedInteractiveSidebar);
          const inNav = target.closest(CFG.sidebarNavSelector);
          if (inSidebar || inNav) {
            closeWorkspace();
          }
        }
      }
    }
  };
  document.addEventListener('click', onDocClick, true);

  const onDocKeyDown = (e) => {
    if (!state.isOpen || e.key !== 'Escape') return;
    if (state.presetModalOpen) {
      e.preventDefault();
      e.stopPropagation();
      closePresetModal();
      return;
    }
    if (state.openDropdown) {
      e.preventDefault();
      e.stopPropagation();
      state.openDropdown = null;
      closeFloatingDropdown();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    closeWorkspace();
  };
  document.addEventListener('keydown', onDocKeyDown, true);

  const onWindowResize = () => {
    if (state.isOpen) {
      syncWorkspaceBounds();
      if (state.openDropdown) renderFloatingDropdown();
    }
  };
  window.addEventListener('resize', onWindowResize);

  // 监听 DOM 变化确保“翻译”按钮稳固停留在“新建对话”正下方
  let observerDebounce = null;
  const observer = new MutationObserver(() => {
    if (observerDebounce) return;
    observerDebounce = setTimeout(() => {
      observerDebounce = null;
      const newConvBtn = document.querySelector(CFG.newConvSelector);
      const myBtn = document.getElementById(CFG.btnId);
      if (
        newConvBtn &&
        (!myBtn || myBtn.parentElement !== newConvBtn.parentElement || myBtn.previousElementSibling !== newConvBtn)
      ) {
        renderSidebarButton();
      }
      if (state.isOpen) syncWorkspaceBounds();
    }, 350);
  });

  const startObserving = () => {
    if (!document.body) return;
    observer.observe(document.body, { childList: true, subtree: true });
    renderSidebarButton();
  };

  if (document.body) {
    startObserving();
  } else {
    document.addEventListener('DOMContentLoaded', startObserving, { once: true });
  }

  window.__agyTranslator = {
    version: UI_VERSION,
    buildId: BUILD_ID,
    state,
    openWorkspace,
    closeWorkspace,
    toggleWorkspace,
    setUpdateInfo,
    applyAppLocale,
    refreshState,
    renderSidebarButton,
    cleanup() {
      cancelActiveTranslation();
      closeWorkspace();
      if (typeof unsubscribeNativeStorage === 'function') {
        try { unsubscribeNativeStorage(); } catch (_) {}
        unsubscribeNativeStorage = null;
      }
      document.removeEventListener('click', onDocClick, true);
      document.removeEventListener('keydown', onDocKeyDown, true);
      window.removeEventListener('resize', onWindowResize);
      observer.disconnect();
      if (observerDebounce) clearTimeout(observerDebounce);
      [CFG.styleId, CFG.btnId, CFG.viewId, MODAL_ID, DROPDOWN_ID, SUBMENU_ID, TOAST_ID].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.remove();
      });
    }
  };

  renderSidebarButton();
  refreshState();
  setTimeout(refreshState, 1200);
}

module.exports = {
  getClientInjectionScript
};
