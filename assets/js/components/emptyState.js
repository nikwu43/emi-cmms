// ===== 空狀態元件 =====
// 當清單無資料或查無結果時顯示的提示區塊，可選附帶行動按鈕。
// 對應 CSS：.empty-state / .empty-icon

import { escapeHtml } from '../core/utils.js';
import { t } from '../core/i18n.js';

/**
 * 渲染空狀態區塊。
 * @param {string} icon - 圖示（可為 emoji 或文字，會轉義）
 * @param {string} [message] - 提示訊息（會轉義）；未提供時使用預設「查無資料」翻譯
 * @param {string} [actionText] - 行動按鈕文字（可選）
 * @param {string} [actionHref] - 行動按鈕連結（hash 路由路徑，如 '#/equipment/new'）
 * @returns {string} HTML 字串
 */
export function render(icon, message = t('common.noData'), actionText, actionHref) {
  const iconHtml = icon
    ? `<div class="empty-icon">${escapeHtml(icon)}</div>`
    : '';

  const messageHtml = message
    ? `<p>${escapeHtml(message)}</p>`
    : '';

  let actionHtml = '';
  if (actionText) {
    if (actionHref) {
      // 以 <a> 呈現，支援 hash 路由
      actionHtml = `<a href="${escapeHtml(actionHref)}" class="btn btn-primary mt-md">${escapeHtml(actionText)}</a>`;
    } else {
      // 無連結時以按鈕呈現（呼叫端可事後綁定事件）
      actionHtml = `<button type="button" class="btn btn-primary mt-md empty-action">${escapeHtml(actionText)}</button>`;
    }
  }

  return `
    <div class="empty-state">
      ${iconHtml}
      ${messageHtml}
      ${actionHtml}
    </div>
  `;
}

export default { render };
