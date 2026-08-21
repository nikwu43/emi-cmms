// ===== 主題管理（亮色 / 暗色 / 跟隨系統） =====
// 將主題偏好存入 store（localStorage 持久化），並在 <html data-theme> 上套用，
// CSS 中以 [data-theme="dark"] 覆寫設計權杖實現暗色主題。

import { getState, setState } from './store.js';
import { t } from './i18n.js';

const THEME_ORDER = ['light', 'dark', 'system'];
const THEME_ICON = { light: '☀️', dark: '🌙', system: '🖥️' };

function themeLabel(theme) {
  const map = { light: t('theme.light'), dark: t('theme.dark'), system: t('theme.system') };
  return map[theme] || map.system;
}

let mql = null;

function systemPrefersDark() {
  return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

/** 將使用偏好解析為實際套用的主題（light / dark） */
function resolveTheme(theme) {
  if (theme === 'system') return systemPrefersDark() ? 'dark' : 'light';
  return theme === 'dark' ? 'dark' : 'light';
}

/** 套用主題到 <html> 並同步行動版瀏覽器工具列顏色 */
function applyTheme(theme) {
  const resolved = resolveTheme(theme);
  document.documentElement.setAttribute('data-theme', resolved);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#0f172a' : '#2563eb');
}

/** 取得目前主題偏好（預設 system） */
export function getTheme() {
  return getState('theme') || 'system';
}

/** 設定主題偏好並立即套用 */
export function setTheme(theme) {
  if (!THEME_ORDER.includes(theme)) theme = 'system';
  setState('theme', theme); // 持久化 + 通知訂閱者
  applyTheme(theme);
  refreshThemeButtons();
  return theme;
}

/** 循環切換：system → light → dark → system */
export function cycleTheme() {
  const cur = getTheme();
  const next = THEME_ORDER[(THEME_ORDER.indexOf(cur) + 1) % THEME_ORDER.length];
  return setTheme(next);
}

export function getThemeIcon(theme = getTheme()) {
  return THEME_ICON[theme] || THEME_ICON.system;
}

export function getThemeLabel(theme = getTheme()) {
  return themeLabel(theme);
}

/** 重新整理所有主題切換鈕的圖示與文字（保持同步） */
export function refreshThemeButtons() {
  const icon = getThemeIcon();
  const label = getThemeLabel();
  document.querySelectorAll('.theme-toggle-btn').forEach((btn) => {
    btn.textContent = `${icon} ${label}`;
    btn.setAttribute('aria-label', t('theme.current', { label }));
    btn.title = t('theme.title', { label });
  });
}

/** 初始化主題：套用已儲存偏好，並監聽系統主題變化（僅 system 模式） */
export function initTheme() {
  if (!mql && window.matchMedia) {
    mql = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => {
      if (getTheme() === 'system') {
        applyTheme('system');
        refreshThemeButtons();
      }
    };
    if (mql.addEventListener) mql.addEventListener('change', handler);
    else if (mql.addListener) mql.addListener(handler); // 舊版 Safari
  }
  applyTheme(getTheme());
  refreshThemeButtons();
}
