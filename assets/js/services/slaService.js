// ===== SLA 服務 =====
// 職責：依工單嚴重程度計算時限、判定逾期、格式化剩餘時間。
// 依賴：workOrder model 的 getSLAHours。
// 設計依據：實作計畫第 388 行 — severity → 時限（critical 4h / high 8h / medium 24h / low 72h），
//           存於 slaDeadline，儀表板與工單清單即時計算剩餘並標紅。

import { getSLAHours as _getSLAHours } from '../models/workOrder.js';
import { t } from '../core/i18n.js';

/**
 * 取得指定嚴重程度的 SLA 時限（小時）。
 * 重新匯出 workOrder model 的實作，提供集中存取點。
 * @param {string} severity - 嚴重程度（low / medium / high / critical）
 * @returns {number} 時限小時數；未知嚴重程度回傳預設值 24
 */
export function getSLAHours(severity) {
  return _getSLAHours(severity);
}

/**
 * 判斷 SLA 截止時間是否已逾期。
 * @param {string} slaDeadline - ISO 截止時間字串
 * @returns {boolean} 已逾期回傳 true；無截止時間或尚未逾期回傳 false
 */
export function isOverdue(slaDeadline) {
  if (!slaDeadline) return false;
  return new Date(slaDeadline) < Date.now();
}

/**
 * 取得剩餘時間資訊（含易讀字串、是否逾期、剩餘小時數）。
 * @param {string} slaDeadline - ISO 截止時間字串
 * @returns {{text:string, isOverdue:boolean, hoursLeft:number}}
 */
export function getRemaining(slaDeadline) {
  if (!slaDeadline) {
    return { text: '', isOverdue: false, hoursLeft: 0 };
  }
  const ms = new Date(slaDeadline) - Date.now();
  const overdue = ms <= 0;
  // 剩餘小時數取至小數一位（逾期時為負值）
  const hoursLeft = Math.round(ms / 3600000 * 10) / 10;
  return {
    text: formatRemaining(slaDeadline),
    isOverdue: overdue,
    hoursLeft,
  };
}

/**
 * 將截止時間格式化為易讀的剩餘時間字串。
 * 例如：「3 小時 20 分」「2 天 5 小時」「15 分鐘」；逾期則回傳「已逾期」。
 * @param {string} deadline - ISO 截止時間字串
 * @returns {string} 易讀的剩餘時間描述
 */
export function formatRemaining(deadline) {
  if (!deadline) return '';
  const ms = new Date(deadline) - Date.now();
  if (ms <= 0) return t('time.overdue');

  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;

  // 超過 24 小時以「天 + 小時」呈現
  if (h > 24) {
    const days = Math.floor(h / 24);
    const remainHours = h % 24;
    return t('time.daysHours', { d: days, h: remainHours });
  }
  // 1 小時以上以「小時 + 分」呈現
  if (h > 0) return t('time.hoursMins', { h, m });
  // 不足 1 小時以「分鐘」呈現
  return t('time.minutes', { m });
}
