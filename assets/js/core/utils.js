// ===== 工具函式 =====

import { t } from './i18n.js';

/** 生成 UUID v4 */
export function uuid() {
  if (crypto?.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

/** 簡易雜湊（非安全，僅供舊資料相容，新密碼請改用 hashPassword） */
export function simpleHash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) + h) + str.charCodeAt(i);
    h = h & 0xffffffff;
  }
  return String(h);
}

// ===== 安全密碼雜湊（Web Crypto PBKDF2-SHA256 + 隨機 salt） =====
// 取代 simpleHash 作為新帳號的密碼儲存方式；verifyPassword 同時相容舊格式。

const PBKDF2_ITERATIONS = 150000;

function _bufToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function _base64ToBuf(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/**
 * 產生密碼雜湊（PBKDF2-SHA256 + 隨機 16-byte salt）。
 * @param {string} password
 * @returns {Promise<string>} 格式 `v1$<saltB64>$<hashB64>`
 */
export async function hashPassword(password) {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    256
  );
  return `v1$${_bufToBase64(salt.buffer)}$${_bufToBase64(derived)}`;
}

/**
 * 驗證密碼：支援 v1（PBKDF2）與舊版 simpleHash。
 * @param {string} password
 * @param {string} stored - 儲存的雜湊值
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(password, stored) {
  if (!stored) return false;
  if (stored.startsWith('v1$')) {
    const [, saltB64, hashB64] = stored.split('$');
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const derived = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: new Uint8Array(_base64ToBuf(saltB64)), iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
      key,
      256
    );
    return _bufToBase64(derived) === hashB64;
  }
  return simpleHash(password) === stored;
}

/** 格式化日期 yyyy-MM-dd */
export function formatDate(date) {
  if (!date) return '';
  const d = new Date(date);
  if (isNaN(d)) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 格式化日期時間 yyyy-MM-dd HH:mm */
export function formatDateTime(date) {
  if (!date) return '';
  const d = new Date(date);
  if (isNaN(d)) return '';
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${formatDate(d)} ${h}:${min}`;
}

/** ISO 現在時間 */
export function nowISO() { return new Date().toISOString(); }

/** 計算兩時間差（小時） */
export function hoursBetween(a, b) {
  return (new Date(b) - new Date(a)) / 3600000;
}

/** 計算兩時間差（分鐘） */
export function minutesBetween(a, b) {
  return (new Date(b) - new Date(a)) / 60000;
}

/** 距離截止時間的剩餘時間描述 */
export function timeRemaining(deadline) {
  if (!deadline) return '';
  const ms = new Date(deadline) - Date.now();
  if (ms <= 0) return t('time.overdue');
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  if (h > 24) return t('time.daysHours', { d: Math.floor(h / 24), h: h % 24 });
  if (h > 0) return t('time.hoursMins', { h, m });
  return t('time.minutes', { m });
}

/** 是否逾期 */
export function isOverdue(deadline) {
  if (!deadline) return false;
  return new Date(deadline) < Date.now();
}

 /** 設備狀態文字 */
export const equipmentStatusMap = {
  normal: '正常',
  warning: '警示',
  fault: '故障',
  maintenance: '維修中',
  scrap: '報廢'
};

/** 工單狀態文字 */
export const workOrderStatusMap = {
  open: '待處理',
  assigned: '已指派',
  accepted: '已接單',
  in_progress: '處理中',
  resolved: '已修復',
  verified: '待覆核',
  closed: '已結案',
  rejected: '已退回',
  cancelled: '已撤單'
};

/** 巡檢記錄狀態文字 */
export const recordStatusMap = {
  pending: '待執行',
  done: '已完成',
  exception: '有異常',
  skipped: '已跳過'
};

/** 嚴重程度文字 */
export const severityMap = {
  low: '低',
  medium: '中',
  high: '高',
  critical: '緊急'
};

/** 角色文字 */
export const roleMap = {
  inspector: '巡檢員',
  technician: '維修技術員',
  supervisor: '主管',
  admin: '系統管理員'
};

/** 頻率文字 */
export const frequencyMap = {
  daily: '每日',
  weekly: '每週',
  monthly: '每月',
  custom: '自訂'
};

/** 設備類別：舊資料以中文儲存，新資料以英文鍵儲存，此表用於將中文值對應回翻譯鍵 */
const CATEGORY_KEY_BY_LABEL = {
  '生產設備': 'production', '公用設備': 'utility', '搬運設備': 'handling',
  '儀控設備': 'instrumentation', '環境設備': 'environmental', '其他': 'other',
};

/** 設備類別的當前語系標籤（同時相容中文舊值與英文鍵值） */
export function categoryLabel(cat) {
  if (!cat) return '';
  const key = CATEGORY_KEY_BY_LABEL[cat] || `equipment.categories.${cat}`;
  const label = t(key);
  return label === key ? cat : label;
}

/**
 * 種子資料動態翻譯：有 seedKey 時用 t() 即時翻譯，否則回傳原值。
 * 支援欄位特定 seedKey（如 fullDescSeedKey、descriptionSeedKey、areaKey）。
 * @param {object} item - 種子資料實體
 * @param {string} field - 要顯示的欄位名
 * @returns {string}
 */
export function tr(item, field) {
  if (!item) return '';
  // 欄位特定 SeedKey（如 fullDescSeedKey、descriptionSeedKey）
  const fieldSeedKey = item[`${field}SeedKey`];
  if (fieldSeedKey) return t(fieldSeedKey);
  // 欄位特定 Key（如 areaKey）
  const fieldKey = item[`${field}Key`];
  if (fieldKey) return t(fieldKey);
  // 通用 seedKey 僅用於主名稱欄位（name / shortDesc）
  if (item.seedKey && (field === 'name' || field === 'shortDesc')) return t(item.seedKey);
  return item[field] || '';
}

/** 防抖 */
export function debounce(fn, ms = 300) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

/** 轉義 HTML */
export function escapeHtml(str) {
  if (str == null) return '';
  return String(str).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

/**
 * 安全的 HTML 模板標籤：所有插值自動 escapeHtml，避免 XSS。
 * 用法：`element.innerHTML = html`<b>${user.name}</b>`;`
 * 與手動 escapeHtml 不同，這裡是「預設安全」的渲染機制，忘記轉義也不會漏。
 * @param {TemplateStringsArray} strings
 * @param {...any} values
 * @returns {string}
 */
export function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) {
    out += escapeHtml(values[i]) + (strings[i + 1] ?? '');
  }
  return out;
}

/** 生成設備編號 */
export function generateEquipmentCode(category, area, seq) {
  const cat = (category || 'EQ').substring(0, 3).toUpperCase();
  const ar = (area || 'A0').substring(0, 2).toUpperCase();
  return `${cat}-${ar}-${String(seq).padStart(3, '0')}`;
}

/** 下載 JSON 檔案 */
export function downloadJSON(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || `export_${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * 將 File / Blob 轉為 base64 data URL。
 * API 模式下照片以 data URL 字串存入後端（photos / photo_key 欄位），
 * 如此所有使用者都能檢視同一張照片；前端 getBlobURL / getBlob 已支援 data: 前綴。
 * @param {File|Blob} file
 * @returns {Promise<string>} 例如 "data:image/jpeg;base64,...."
 */
// ===== 地區 / 幣別（多站點部署：越南 VND / 中國 CNY / 全球 USD） =====
// 無需分叉程式碼：地區由 window.APP_CONFIG.REGION 決定（見 config.js）。
export function getRegion() {
  return (window.APP_CONFIG && window.APP_CONFIG.REGION) || 'GLOBAL';
}

export function getCurrency() {
  const r = getRegion();
  const preset = (window.REGION_PRESETS && window.REGION_PRESETS[r]) || {};
  return preset.currency || 'USD';
}

/**
 * 依當前站點幣別格式化金額（VND 不顯示小數）。
 * @param {number} amount
 * @param {string} [currency] - 覆寫幣別
 * @returns {string}
 */
export function formatMoney(amount, currency) {
  const c = currency || getCurrency();
  const fractionDigits = c === 'VND' ? 0 : 2;
  try {
    const locale = (window.i18n && window.i18n.getLocale && window.i18n.getLocale()) || 'en';
    return new Intl.NumberFormat(locale, {
      style: 'currency', currency: c, maximumFractionDigits: fractionDigits,
    }).format(Number(amount) || 0);
  } catch (_) {
    return `${c} ${Number(amount) || 0}`;
  }
}

export function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('讀取檔案失敗'));
    reader.readAsDataURL(file);
  });
}
