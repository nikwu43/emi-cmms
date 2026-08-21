// ===== API 客戶端 =====
// 封裝 fetch：自動附帶 Bearer Token、統一錯誤處理、401 自動登出。
// 所有 model 層改由此處呼叫後端 REST API（取代原本的 IndexedDB）。
//
// 靜態部署模式：當 APP_CONFIG.STATIC_MODE 為 true 時，
// 改用 localApi.js（localStorage）取代 fetch，無需後端伺服器。

import { emit, EVENTS } from './events.js';
import { t } from './i18n.js';

const DEFAULT_API = '/api';

function getBase() {
  return (window.APP_CONFIG && window.APP_CONFIG.API_BASE_URL) || DEFAULT_API;
}

function isStaticMode() {
  return !!(window.APP_CONFIG && window.APP_CONFIG.STATIC_MODE);
}

// Safe localStorage access — sandboxed iframes (preview panels) may throw
// SecurityError on localStorage access.
function lsGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function lsSet(key, val) {
  try { localStorage.setItem(key, val); } catch { /* ignore */ }
}
function lsRemove(key) {
  try { localStorage.removeItem(key); } catch { /* ignore */ }
}

let token = lsGet('emi_token') || '';

export function setToken(t) {
  token = t || '';
  if (token) lsSet('emi_token', token);
  else lsRemove('emi_token');
  // 同步 token 到 localApi（靜態模式用）
  if (isStaticMode()) {
    import('./localApi.js').then(m => m.setToken(token)).catch(() => {});
  }
}

export function getToken() {
  return token;
}

// 靜態模式延遲載入 localApi
let _localApi = null;
async function getLocalApi() {
  if (!_localApi) {
    const m = await import('./localApi.js');
    _localApi = m;
    _localApi.setToken(token);
  }
  return _localApi.api;
}

async function request(method, path, body) {
  // 靜態模式：使用 localApi（localStorage）
  if (isStaticMode()) {
    try {
      const localApi = await getLocalApi();
      return await localApi[method === 'DELETE' ? 'del' : method.toLowerCase()](path, body);
    } catch (err) {
      if (err.status === 401) {
        setToken('');
        emit(EVENTS.AUTH_LOGOUT);
        throw new Error(t('msg.loginExpired'));
      }
      throw err;
    }
  }

  // 伺服器模式：使用 fetch
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (token) headers['Authorization'] = 'Bearer ' + token;

  const res = await fetch(getBase() + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  // 401：登入失效 → 清除 token 並通知登出
  if (res.status === 401) {
    setToken('');
    emit(EVENTS.AUTH_LOGOUT);
    throw new Error(t('msg.loginExpired'));
  }

  const text = await res.text();
  const data = text ? JSON.parse(text) : null;

  if (!res.ok) {
    throw new Error(
      data && data.message ? data.message : t('msg.requestFailed', { status: res.status })
    );
  }
  return data;
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, b) => request('POST', p, b),
  put: (p, b) => request('PUT', p, b),
  del: (p) => request('DELETE', p),
};
