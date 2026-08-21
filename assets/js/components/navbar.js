// ===== 頂部列元件（行動版） =====
// 於行動裝置（≤768px）顯示的頂部列，含選單切換鈕、頁面標題與使用者頭像。
// 桌面版透過 CSS（display:none）隱藏。
// 對應 CSS：.topbar / .menu-toggle / .topbar-title

import { getCurrentUser, toggleSidebar } from '../core/store.js';
import { escapeHtml } from '../core/utils.js';
import { getThemeIcon, getThemeLabel, cycleTheme } from '../core/theme.js';
import { t, getLocale, getSupportedLocales, setLocale } from '../core/i18n.js';

/**
 * 渲染頂部列 HTML。
 * @param {string} title - 當前頁面標題
 * @returns {string} HTML 字串
 */
export function render(title = '') {
  const user = getCurrentUser();
  const userName = user?.name || t('common.user');
  // 以姓名首字作為頭像文字（支援中英文）
  const initial = userName.trim().charAt(0).toUpperCase() || '?';
  const roleLabel = user?.role ? t(`roles.${user.role}`) : '';

  return `
    <header class="topbar">
      <button type="button" class="menu-toggle" id="navbar-menu-toggle" aria-label="${escapeHtml(t('nav.openSidebar'))}">☰</button>
      <span class="topbar-title">${escapeHtml(title)}</span>
      <button type="button" class="theme-toggle-btn" id="navbar-theme-toggle" aria-label="${escapeHtml(t('nav.toggleTheme'))}">${getThemeIcon()} ${getThemeLabel()}</button>
      <select id="topbar-lang" class="topbar-lang" aria-label="${escapeHtml(t('common.language'))}" title="${escapeHtml(t('common.language'))}">
        ${getSupportedLocales().map((l) => `<option value="${l.code}" ${l.code === getLocale() ? 'selected' : ''}>${escapeHtml(l.label)}</option>`).join('')}
      </select>
      <div class="user-avatar" title="${escapeHtml(userName)}${roleLabel ? ' · ' + escapeHtml(roleLabel) : ''}">
        ${escapeHtml(initial)}
      </div>
    </header>
  `;
}

/**
 * 掛載頂部列行為：綁定選單切換鈕，點擊時呼叫 store.toggleSidebar()。
 * 應在 render() 結果插入 DOM 後呼叫。
 */
export function mount() {
  const toggle = document.getElementById('navbar-menu-toggle');
  if (!toggle) return;

  toggle.addEventListener('click', () => {
    toggleSidebar();
  });

  // 鍵盤可達性
  toggle.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleSidebar();
    }
  });

  // 主題切換鈕（行動版頂部列）
  const themeBtn = document.getElementById('navbar-theme-toggle');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => cycleTheme());
  }

  // 語系切換（行動版頂部列）
  const langSel = document.getElementById('topbar-lang');
  if (langSel) {
    langSel.addEventListener('change', (e) => setLocale(e.target.value));
  }
}

export default { render, mount };
