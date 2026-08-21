// ===== Modal 對話框元件 =====
// 提供置中覆蓋式的對話框，含標題、內容、頁尾按鈕區。
// 支援 ESC 關閉、點擊遮罩關閉、回呼清理。
// 對應 CSS：.modal-overlay / .modal / .modal-header / .modal-body / .modal-footer

import { t } from '../core/i18n.js';

const OVERLAY_ID = 'modal-overlay';
let currentOverlay = null;
let keydownHandler = null;

/**
 * 顯示 Modal 對話框。
 * @param {Object} options
 * @param {string} [options.title] - 標題（已轉義）
 * @param {string} [options.body] - 內容 HTML 字串（允許放入表單等結構，呼叫端須自行過濾）
 * @param {string} [options.footer] - 頁尾 HTML 字串（通常為按鈕）
 * @param {Function} [options.onClose] - 關閉時的回呼（不帶參數）
 * @param {boolean} [options.closeOnBackdrop=true] - 點擊遮罩是否關閉
 * @param {boolean} [options.closeOnEsc=true] - 按 ESC 是否關閉
 * @returns {Function} cleanup 函式，呼叫後會關閉此 Modal 並解除事件
 */
export function show({
  title = '',
  body = '',
  footer = '',
  onClose = null,
  closeOnBackdrop = true,
  closeOnEsc = true,
} = {}) {
  // 若已有開啟的 Modal，先關閉（一次僅顯示一個）
  if (currentOverlay) close();

  const overlay = document.createElement('div');
  overlay.id = OVERLAY_ID;
  overlay.className = 'modal-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');

  const modal = document.createElement('div');
  modal.className = 'modal';

  // 標題列（含關閉按鈕）
  if (title !== null) {
    const header = document.createElement('div');
    header.className = 'modal-header';
    const titleEl = document.createElement('h3');
    titleEl.className = 'modal-title';
    titleEl.textContent = title; // 安全：使用 textContent
    const closeBtn = document.createElement('button');
    closeBtn.className = 'btn btn-sm btn-secondary';
    closeBtn.setAttribute('aria-label', t('common.close'));
    closeBtn.textContent = '×';
    closeBtn.style.fontSize = '1.2rem';
    closeBtn.style.lineHeight = '1';
    closeBtn.style.padding = '0.25rem 0.5rem';
    closeBtn.onclick = () => close();
    header.appendChild(titleEl);
    header.appendChild(closeBtn);
    modal.appendChild(header);
  }

  // 內容區（允許 HTML，供表單等結構使用）
  if (body) {
    const bodyEl = document.createElement('div');
    bodyEl.className = 'modal-body';
    bodyEl.innerHTML = body;
    modal.appendChild(bodyEl);
  }

  // 頁尾區（按鈕列）
  if (footer) {
    const footerEl = document.createElement('div');
    footerEl.className = 'modal-footer';
    footerEl.innerHTML = footer;
    modal.appendChild(footerEl);
  }

  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  currentOverlay = overlay;

  // 點擊遮罩關閉（點擊 Modal 本身不關閉）
  if (closeOnBackdrop) {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
    });
  }

  // ESC 鍵關閉
  if (closeOnEsc) {
    keydownHandler = (e) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', keydownHandler);
  }

  // 鎖定背景捲動
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  // 暫存狀態供 close() 使用
  overlay._onClose = onClose;
  overlay._prevOverflow = prevOverflow;

  // 回傳 cleanup 函式
  return function cleanup() {
    close();
  };
}

/**
 * 關閉當前開啟的 Modal。
 */
export function close() {
  const overlay = currentOverlay;
  if (!overlay) return;

  const onClose = overlay._onClose;
  const prevOverflow = overlay._prevOverflow;

  // 移除 DOM
  overlay.remove();
  currentOverlay = null;

  // 還原背景捲動
  document.body.style.overflow = prevOverflow || '';

  // 解除鍵盤事件
  if (keydownHandler) {
    document.removeEventListener('keydown', keydownHandler);
    keydownHandler = null;
  }

  // 觸發關閉回呼
  if (typeof onClose === 'function') {
    try {
      onClose();
    } catch (e) {
      console.error('Modal onClose 回呼錯誤:', e);
    }
  }
}

/** 取得目前 Modal 內的元素（供呼叫端綁定頁尾按鈕事件） */
export function getModalEl() {
  return currentOverlay?.querySelector('.modal') || null;
}

export default { show, close, getModalEl };
