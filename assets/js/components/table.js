// ===== 資料表格元件 =====
// 渲染響應式資料表格：桌面為傳統表格，手機自動轉為卡片式（靠 data-label）。
// 支援欄位自訂渲染函式與整列點擊回呼。
// 對應 CSS：.table-wrap / .data-table
//
// 手機卡片化機制（見 mobile.css）：thead 隱藏、td 顯示為區塊，
// 並以 td::before { content: attr(data-label) } 顯示欄位名稱。

import { escapeHtml } from '../core/utils.js';
import { t } from '../core/i18n.js';

/**
 * 渲染資料表格 HTML 字串。
 * @param {Object} options
 * @param {Array<Object>} options.columns - 欄位定義陣列
 *   [{ key, label, width, render(value, row): string }]
 *   - key: 對應 row 中的屬性名
 *   - label: 表頭顯示文字（同時作為手機卡片 data-label）
 *   - width: 可選，表頭/欄寬（CSS 值）
 *   - render: 可選，自訂單格渲染函式，回傳 HTML 字串；未提供則顯示原始值（已轉義）
 * @param {Array<Object>} options.rows - 資料列陣列
 * @param {Function} [options.onRowClick] - 點擊整列回呼 (row) => void
 * @returns {string} HTML 字串
 */
export function render({ columns = [], rows = [], onRowClick = null } = {}) {
  // 表頭
  const thead = columns
    .map((col) => {
      const style = col.width ? ` style="width:${escapeHtml(String(col.width))}"` : '';
      const headerContent = col.labelHtml != null ? col.labelHtml : escapeHtml(col.label || col.key || '');
      return `<th${style}>${headerContent}</th>`;
    })
    .join('');

  // 表身
  let tbody;
  if (!rows || rows.length === 0) {
    // 無資料時合併欄位顯示空狀態提示
    const colspan = columns.length || 1;
    tbody = `
      <tr>
        <td colspan="${colspan}" data-label="" style="text-align:center;color:var(--color-text-muted);padding:2rem;">
          ${escapeHtml(t('common.noData'))}
        </td>
      </tr>`;
  } else {
    tbody = rows
      .map((row, rowIdx) => {
        const cells = columns
          .map((col) => {
            const value = row[col.key];
            // 自訂渲染優先；否則以轉義後的原始值呈現
            let content;
            if (typeof col.render === 'function') {
              content = col.render(value, row, rowIdx);
            } else {
              content = escapeHtml(value ?? '');
            }
            // data-label 供手機卡片模式顯示欄位名稱
            const dataLabel = escapeHtml(col.label || col.key || '');
            return `<td data-label="${dataLabel}">${content}</td>`;
          })
          .join('');

        // 若有點擊回呼，加上 clickable 樣式與資料屬性
        const clickable = onRowClick ? ' clickable' : '';
        const rowAttr = onRowClick
          ? ` data-row-idx="${rowIdx}" role="button" tabindex="0"`
          : '';

        return `<tr class="data-row${clickable}"${rowAttr}>${cells}</tr>`;
      })
      .join('');
  }

  const tableHtml = `
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr>${thead}</tr></thead>
        <tbody>${tbody}</tbody>
      </table>
    </div>
  `;

  // 若有列點擊回呼，需在掛載後綁定事件。
  // 因本函式僅回傳 HTML 字串，故將 onRowClick 暫存於全域註冊表，
  // 並靠 data-row-idx 索引回查列資料；呼叫端可在 innerHTML 後呼叫 bindRowClicks()。
  if (onRowClick) {
    _pendingRowClick = { rows, onRowClick };
  } else {
    _pendingRowClick = null;
  }

  return tableHtml;
}

// 暫存最近的列點擊設定（供 mount 階段綁定）
let _pendingRowClick = null;

/**
 * 綁定表格列點擊事件。
 * 應在將 render() 結果插入 DOM 後呼叫，以啟用列點擊。
 * 作用範圍為 document 內所有 .data-row.clickable。
 * @param {Function} [onRowClick] - 可覆寫 render 時傳入的回呼
 * @param {Array<Object>} [rows] - 可覆寫 render 時傳入的列資料
 */
export function bindRowClicks(onRowClick, rows) {
  const handler = onRowClick || _pendingRowClick?.onRowClick;
  const dataRows = rows || _pendingRowClick?.rows;
  if (!handler) return;

  const clickableRows = document.querySelectorAll('.data-row.clickable');
  clickableRows.forEach((tr) => {
    const idx = Number(tr.dataset.rowIdx);
    const row = dataRows?.[idx];
    if (!row) return;

    const onClick = (e) => {
      // 避免點擊表格內的連結/按鈕也觸發列點擊
      if (e.target.closest('a, button, input, select, .no-row-click')) return;
      handler(row);
    };
    tr.addEventListener('click', onClick);
    // 鍵盤可達性
    tr.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onClick(e);
      }
    });
  });
}

export default { render, bindRowClicks };
