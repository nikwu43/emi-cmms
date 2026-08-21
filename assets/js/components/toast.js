// ===== Toast 通知元件 =====
// 提供輕量級的浮動通知（成功/錯誤/警告/資訊），
// 自動於 3 秒後消失，並可手動關閉。
// 對應 CSS：.toast-container / .toast / .toast.success|.error|.warning

import { emit, EVENTS } from '../core/events.js';
import { t } from '../core/i18n.js';

const CONTAINER_ID = 'toast-container';
const AUTO_DISMISS_MS = 3000;

/** 有效的 toast 類型 */
const VALID_TYPES = new Set(['info', 'success', 'error', 'warning']);

/**
 * 確保 toast 容器存在於 DOM 中。
 * 容器為固定於右上角的浮動層（z-index: 2000）。
 * @returns {HTMLElement} toast 容器元素
 */
export function init() {
  let container = document.getElementById(CONTAINER_ID);
  if (!container) {
    container = document.createElement('div');
    container.id = CONTAINER_ID;
    container.className = 'toast-container';
    container.setAttribute('role', 'status');
    container.setAttribute('aria-live', 'polite');
    document.body.appendChild(container);
  }
  return container;
}

/**
 * 顯示一則 toast 通知。
 * @param {string} message - 顯示的訊息內容（會自動轉義 HTML）
 * @param {'info'|'success'|'error'|'warning'} [type='info'] - 通知類型
 * @returns {HTMLElement} 建立的 toast 元素
 */
export function show(message, type = 'info') {
  const container = init();
  const safeType = VALID_TYPES.has(type) ? type : 'info';

  // 建立元素（使用 textContent 安全地放入訊息，避免 XSS）
  const toast = document.createElement('div');
  toast.className = safeType === 'info' ? 'toast' : `toast ${safeType}`;
  toast.setAttribute('role', 'alert');

  const text = document.createElement('span');
  text.textContent = message != null ? String(message) : '';
  toast.appendChild(text);

  // 手動關閉按鈕
  const closeBtn = document.createElement('button');
  closeBtn.textContent = '×';
  closeBtn.setAttribute('aria-label', t('components.toast.close'));
  closeBtn.style.cssText =
    'background:none;border:none;font-size:1.2rem;line-height:1;' +
    'cursor:pointer;margin-left:0.75rem;color:inherit;opacity:0.6;';
  closeBtn.onmouseenter = () => (closeBtn.style.opacity = '1');
  closeBtn.onmouseleave = () => (closeBtn.style.opacity = '0.6');
  closeBtn.onclick = () => dismiss(toast);
  toast.appendChild(closeBtn);

  container.appendChild(toast);

  // 3 秒後自動消失
  const timer = setTimeout(() => dismiss(toast), AUTO_DISMISS_MS);
  // 滑鼠移入時暫停自動消失，移出時恢復
  toast.addEventListener('mouseenter', () => clearTimeout(timer));
  toast.addEventListener('mouseleave', () => {
    setTimeout(() => dismiss(toast), 1000);
  });

  // 透過事件匯流排廣播，方便其他模組追蹤（如日誌）
  emit(EVENTS.TOAST, { message, type: safeType });

  return toast;
}

/**
 * 移除單一 toast 元素（含淡出動畫）。
 * @param {HTMLElement} toast
 */
function dismiss(toast) {
  if (!toast || !toast.parentNode) return;
  toast.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
  toast.style.opacity = '0';
  toast.style.transform = 'translateX(100%)';
  setTimeout(() => toast.remove(), 250);
}

// 便捷方法：直接以對應類型顯示
export const success = (msg) => show(msg, 'success');
export const error = (msg) => show(msg, 'error');
export const warning = (msg) => show(msg, 'warning');
export const info = (msg) => show(msg, 'info');

export default { show, init, success, error, warning, info };
