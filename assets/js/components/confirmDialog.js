// ===== 確認對話框元件 =====
// 基於 modal.js 封裝的「確認/取消」對話框，用於刪除、提交等需二次確認的操作。
// 對應 CSS：.modal-* / .btn / .btn-danger / .btn-secondary

import * as modal from './modal.js';
import { escapeHtml } from '../core/utils.js';
import { t } from '../core/i18n.js';

/**
 * 顯示確認對話框。
 * @param {Object} options
 * @param {string} [options.title] - 標題（預設為翻譯後的「確認操作」）
 * @param {string} [options.message] - 提示訊息（會轉義）
 * @param {string} [options.confirmText] - 確認按鈕文字（預設為翻譯後的「確認」）
 * @param {string} [options.cancelText] - 取消按鈕文字（預設為翻譯後的「取消」）
 * @param {string} [options.confirmClass='btn-danger'] - 確認按鈕樣式類別
 *   （刪除等危險操作用 btn-danger；一般確認可傳 'btn-primary'）
 * @param {Function} [options.onConfirm] - 點擊確認後的回呼（會先關閉對話框再執行）
 * @param {Function} [options.onCancel] - 點擊取消後的回呼
 * @returns {Function} cleanup 函式（可手動關閉對話框）
 */
export function show({
  title = t('components.confirm.title'),
  message = '',
  confirmText = t('common.confirm'),
  cancelText = t('common.cancel'),
  confirmClass = 'btn-danger',
  onConfirm = null,
  onCancel = null,
} = {}) {
  // 頁尾按鈕（以唯一 ID 供掛載後綁定事件）
  const confirmBtnId = 'confirm-dialog-confirm';
  const cancelBtnId = 'confirm-dialog-cancel';

  const footer = `
    <button type="button" class="btn btn-secondary" id="${cancelBtnId}">${escapeHtml(cancelText)}</button>
    <button type="button" class="btn ${escapeHtml(confirmClass)}" id="${confirmBtnId}">${escapeHtml(confirmText)}</button>
  `;

  // 內容（轉義訊息，保留換行）
  const body = `<p style="margin:0;color:var(--color-text);">${escapeHtml(message).replace(/\n/g, '<br>')}</p>`;

  // 顯示 Modal；關閉時不重複觸發 onCancel
  let confirmed = false;
  let cancelled = false;

  const cleanup = modal.show({
    title,
    body,
    footer,
    onClose: () => {
      // 若使用者既未確認也未取消（如按 ESC 或點遮罩），視為取消
      if (!confirmed && !cancelled && typeof onCancel === 'function') {
        try { onCancel(); } catch (e) { console.error('confirmDialog onCancel 錯誤:', e); }
      }
    },
  });

  // 綁定按鈕事件（需等 DOM 插入後）
  const confirmBtn = document.getElementById(confirmBtnId);
  const cancelBtn = document.getElementById(cancelBtnId);

  if (confirmBtn) {
    confirmBtn.onclick = () => {
      confirmed = true;
      modal.close();
      if (typeof onConfirm === 'function') {
        try { onConfirm(); } catch (e) { console.error('confirmDialog onConfirm 錯誤:', e); }
      }
    };
  }

  if (cancelBtn) {
    cancelBtn.onclick = () => {
      cancelled = true;
      modal.close();
      if (typeof onCancel === 'function') {
        try { onCancel(); } catch (e) { console.error('confirmDialog onCancel 錯誤:', e); }
      }
    };
  }

  return cleanup;
}

export default { show };
