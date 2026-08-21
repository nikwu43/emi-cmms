// ===== 回應式狀態管理 (localStorage + subscribe) =====

import { emit, EVENTS } from './events.js';

const LS_PREFIX = 'emi_';
const state = {};
const subs = new Map();

/** 初始化：從 localStorage 載入持久化狀態 */
function init() {
  const keys = ['currentUser', 'sidebarOpen', 'filters', 'theme'];
  for (const k of keys) {
    try {
      const raw = localStorage.getItem(LS_PREFIX + k);
      state[k] = raw ? JSON.parse(raw) : null;
    } catch { state[k] = null; }
  }
  if (!state.filters) state.filters = {};
}
init();

/** 取得狀態值 */
export function getState(key) {
  return state[key];
}

/** 設定狀態值（持久化到 localStorage） */
export function setState(key, value) {
  state[key] = value;
  try {
    localStorage.setItem(LS_PREFIX + key, JSON.stringify(value));
  } catch { /* quota exceeded — ignore */ }
  notify(key, value);
}

/** 清除狀態值 */
export function clearState(key) {
  state[key] = null;
  try { localStorage.removeItem(LS_PREFIX + key); } catch { /* ignore */ }
  notify(key, null);
}

/** 訂閱狀態變化 */
export function subscribe(key, handler) {
  if (!subs.has(key)) subs.set(key, new Set());
  subs.get(key).add(handler);
  return () => subs.get(key)?.delete(handler);
}

/** 通知訂閱者 */
function notify(key, value) {
  subs.get(key)?.forEach(fn => {
    try { fn(value); } catch (e) { console.error('State subscriber error:', e); }
  });
}

// ===== Session 管理 =====

/** 取得當前登入使用者 */
export function getCurrentUser() {
  return getState('currentUser');
}

/** 設定登入使用者 */
export function setCurrentUser(user) {
  setState('currentUser', user);
  if (user) emit(EVENTS.AUTH_LOGIN, user);
}

/** 登出 */
export function logout() {
  const user = getCurrentUser();
  clearState('currentUser');
  if (user) emit(EVENTS.AUTH_LOGOUT);
}

/** 側邊欄開關 */
export function toggleSidebar() {
  setState('sidebarOpen', !getState('sidebarOpen'));
}

/** 設定篩選器 */
export function setFilter(page, filter) {
  const filters = getState('filters') || {};
  filters[page] = filter;
  setState('filters', filters);
}

/** 取得篩選器 */
export function getFilter(page) {
  return (getState('filters') || {})[page] || {};
}
