// ===== 國際化（i18n）引擎 =====
// 支援 en / zh-TW（繁體中文）/ zh-CN（簡體中文）/ vi。字典以動態 import 載入並快取。
// 用法：import { t, setLocale } from '../core/i18n.js';  t('nav.dashboard')

export const SUPPORTED_LOCALES = ['en', 'zh-TW', 'zh-CN', 'vi'];
const FALLBACK = 'en';
const STORAGE_KEY = 'emi_locale';

let current = FALLBACK;
const dicts = {};

// 各模組可將「新增的翻譯鍵」放在專屬的 part 檔（en.A.js / zh-TW.B.js ...），
// 由 loader 合併進基礎字典。這樣多檔並行擴充時不會互相覆寫。
const PART_TAGS = ['A', 'B', 'C', 'D', 'E', 'F'];

function deepMerge(target, src) {
  for (const k of Object.keys(src)) {
    const v = src[k];
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      target[k] = deepMerge((target[k] && typeof target[k] === 'object') ? target[k] : {}, v);
    } else {
      target[k] = v;
    }
  }
  return target;
}

async function loadLocale(locale) {
  if (dicts[locale]) return dicts[locale];
  const merged = {};
  const sources = [
    `../i18n/${locale}.js`,
    ...PART_TAGS.map((tag) => `../i18n/${locale}.${tag}.js`),
  ];
  for (const src of sources) {
    try {
      const mod = await import(src);
      if (mod.default) deepMerge(merged, mod.default);
    } catch (_) {
      /* part 檔可能尚未建立，忽略 */
    }
  }
  dicts[locale] = merged;
  return merged;
}

function getPath(obj, path) {
  if (!obj) return undefined;
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

/** 同步翻譯（字典需先於 initI18n 載入）。找不到時回退 en，再回退 key 本身。 */
export function t(key, vars) {
  let val = getPath(dicts[current], key);
  if (val == null) val = getPath(dicts[FALLBACK], key);
  if (val == null) return key;
  if (vars && typeof val === 'string') {
    val = val.replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? vars[k] : `{${k}}`));
  }
  return val;
}

function applyHtmlLang() {
  document.documentElement.lang = (current === 'zh-TW') ? 'zh-Hant' : (current === 'zh-CN' ? 'zh-Hans' : current);
}

function getStoredLocale() {
  try {
    const s = localStorage.getItem(STORAGE_KEY);
    if (s && SUPPORTED_LOCALES.includes(s)) return s;
  } catch (_) { /* ignore */ }
  // 未設定則依地區預設（GLOBAL→en, VN→vi, CN→zh-TW）
  const region = (window.APP_CONFIG && window.APP_CONFIG.REGION) || 'GLOBAL';
  const preset = (window.REGION_PRESETS && window.REGION_PRESETS[region]) || {};
  return SUPPORTED_LOCALES.includes(preset.locale) ? preset.locale : FALLBACK;
}

/** 初始化：載入當前語系與 fallback，掛載到 window.i18n。 */
export async function initI18n() {
  current = getStoredLocale();
  await loadLocale(FALLBACK);
  await loadLocale(current);
  applyHtmlLang();
  window.i18n = { t, setLocale, getLocale, getSupportedLocales, SUPPORTED_LOCALES };
}

/** 切換語系並觸發重新渲染（router 監聽 localechange 後 refresh）。 */
export async function setLocale(locale) {
  if (!SUPPORTED_LOCALES.includes(locale) || locale === current) return;
  current = locale;
  try { localStorage.setItem(STORAGE_KEY, locale); } catch (_) { /* ignore */ }
  applyHtmlLang();
  await loadLocale(current); // 先載入新語系字典，再觸發重渲染
  window.dispatchEvent(new CustomEvent('localechange'));
}

export function getLocale() { return current; }

export function getSupportedLocales() {
  return [
    { code: 'en', label: 'English' },
    { code: 'zh-TW', label: '繁體中文' },
    { code: 'zh-CN', label: '简体中文' },
    { code: 'vi', label: 'Tiếng Việt' },
  ];
}
