// ===== 狀態徽章元件 =====
// 依據狀態對照表產生帶有語義色彩的徽章 HTML 字串。
// 支援四種類型：設備、工單、巡檢記錄、嚴重程度。
// 對應 CSS：.badge / .badge-{status} / .sev-{level}

import {
  equipmentStatusMap,
  workOrderStatusMap,
  recordStatusMap,
  severityMap,
  escapeHtml,
} from '../core/utils.js';
import { t } from '../core/i18n.js';

/**
 * 各類型對應的狀態對照表。
 * 嚴重程度（severity）使用 .sev-{level} 樣式，其餘使用 .badge-{status}。
 */
const TYPE_MAPS = {
  equipment: equipmentStatusMap,
  workorder: workOrderStatusMap,
  record: recordStatusMap,
  severity: severityMap,
};

/** 各類型對應的翻譯字典命名空間 */
const TYPE_I18N_NS = {
  equipment: 'status',
  workorder: 'status',
  record: 'status',
  severity: 'severity',
};

/** 嚴重程度（使用 sev-* 樣式） */
const SEVERITY_TYPE = 'severity';

/**
 * 渲染狀態徽章。
 * @param {string} status - 狀態鍵值（如 'normal'、'open'、'critical'）
 * @param {'equipment'|'workorder'|'record'|'severity'} [type='equipment'] - 狀態類型
 * @returns {string} HTML 字串 `<span class="badge badge-{status}">{label}</span>`
 *                   若狀態未知則回傳空字串（不顯示徽章）
 */
export function render(status, type = 'equipment') {
  if (status == null || status === '') return '';

  const map = TYPE_MAPS[type];
  if (!map) {
    console.warn(`statusBadge: 未知的類型 "${type}"`);
    return '';
  }

  if (map[status] == null) {
    // 未知狀態：顯示原始值但以中性灰色徽章呈現（已轉義防 XSS）
    return `<span class="badge badge-closed">${escapeHtml(status)}</span>`;
  }

  // 已知狀態：由字典取得當前語系文字
  const label = escapeHtml(t(`${TYPE_I18N_NS[type]}.${status}`));

  // 嚴重程度使用 sev-* 樣式類別
  if (type === SEVERITY_TYPE) {
    return `<span class="badge sev-${status}">${label}</span>`;
  }

  return `<span class="badge badge-${status}">${label}</span>`;
}

export default { render };
