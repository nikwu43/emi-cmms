// ===== 工單 Model (含狀態機 + SLA) — API 版 =====
// 資料來源改為後端 REST API（Laravel + MySQL），多人共享同一份資料。
// 狀態機 / 指派 / 升級等不變量已移至後端 WorkOrderController 強制執行；
// 此處僅保留純前端計算的輔助函式（SLA 計算、標籤），其餘操作轉呼叫 API。

import { api } from '../core/apiClient.js';
import { t } from '../core/i18n.js';
import { emit, EVENTS } from '../core/events.js';
import { validate } from '../core/validate.js';

// 寫入前欄位校驗規則（與後端一致）
const WORKORDER_SCHEMA = {
  equipmentId: { type: 'string', maxLen: 50 },
  faultType: { type: 'string', maxLen: 50 },
  failureCode: { type: 'string', maxLen: 50 },
  rootCause: { type: 'string', maxLen: 500 },
  severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
  source: { type: 'string', enum: ['manual', 'inspection', 'auto', 'import'] },
  shortDesc: { type: 'string', maxLen: 200 },
  fullDesc: { type: 'string', maxLen: 2000 },
  status: { type: 'string', enum: ['open', 'assigned', 'accepted', 'in_progress', 'resolved', 'verified', 'rejected', 'closed', 'cancelled'] },
  reporterId: { type: 'string', maxLen: 50 },
  assigneeId: { type: 'string', maxLen: 50 },
  reviewerId: { type: 'string', maxLen: 50 },
};

const SLA_HOURS = { low: 72, medium: 24, high: 8, critical: 4 };

/** 將後端回傳的 photos 相容為前端使用的 photoKeys */
function normalize(wo) {
  if (!wo) return wo;
  wo.photoKeys = wo.photos || [];
  delete wo.photos;
  return wo;
}

export async function create(data) {
  const severity = data.severity || 'medium';
  const payload = {
    equipmentId: data.equipmentId || '',
    faultType: data.faultType || '',
    failureCode: data.failureCode || '',
    rootCause: data.rootCause || '',
    severity,
    source: data.source || 'manual',
    shortDesc: data.shortDesc || (data.fullDesc ? data.fullDesc.slice(0, 30) : ''),
    fullDesc: data.fullDesc || data.shortDesc || '',
    reporterId: data.reporterId || '',
    assigneeId: data.assigneeId || null,
    photoKeys: data.photoKeys || [],
    downtimeStart: data.downtimeStart || null,
    downtimeEnd: data.downtimeEnd || null,
    partsUsed: data.partsUsed || [],
    laborHours: data.laborHours != null ? data.laborHours : null,
    slaDeadline: data.slaDeadline || computeSLADeadline(severity),
  };
  const v = validate(payload, WORKORDER_SCHEMA);
  if (!v.ok) throw new Error(t('msg.validationFailed', { entity: t('model.workOrder'), errors: v.errors.join('；') }));
  const res = await api.post('/workorders', payload);
  emit(EVENTS.WORKORDER_UPDATED);
  return normalize(res);
}

export async function update(id, data) {
  // 部分更新（如回填審核人、狀態變更）只攜帶變動欄位，
  // 僅對實際提供的欄位做校驗，避免因必填欄位未送出而整筆被拒。
  const partialSchema = {};
  for (const k of Object.keys(data || {})) {
    if (k in WORKORDER_SCHEMA) partialSchema[k] = WORKORDER_SCHEMA[k];
  }
  const v = validate(data, partialSchema);
  if (!v.ok) throw new Error(t('msg.validationFailed', { entity: t('model.workOrder'), errors: v.errors.join('；') }));
  const res = await api.put('/workorders/' + id, data);
  emit(EVENTS.WORKORDER_UPDATED);
  return normalize(res);
}

export async function remove_(id) {
  await api.del('/workorders/' + id);
  emit(EVENTS.WORKORDER_UPDATED);
}

export async function getById(id) {
  return normalize(await api.get('/workorders/' + id));
}

export async function list() {
  const rows = await api.get('/workorders');
  return rows.map(normalize);
}

export async function getByStatus(status) {
  const rows = await api.get('/workorders?status=' + encodeURIComponent(status));
  return rows.map(normalize);
}

export async function getByEquipment(equipmentId) {
  const rows = await api.get('/workorders?equipmentId=' + encodeURIComponent(equipmentId));
  return rows.map(normalize);
}

export async function getByAssignee(assigneeId) {
  const rows = await api.get('/workorders?assigneeId=' + encodeURIComponent(assigneeId));
  return rows.map(normalize);
}

/** 取得未結案工單（供重複報修檢查） */
export async function getOpenByEquipment(equipmentId) {
  const all = await getByEquipment(equipmentId);
  return all.filter((w) => !['closed', 'rejected'].includes(w.status));
}

/** 取得所有未結案工單 */
export async function getAllOpen() {
  const all = await list();
  return all.filter((w) => !['closed', 'rejected', 'cancelled'].includes(w.status));
}

/** 狀態流轉（後端強制狀態機） */
export async function transition(id, action, note = '', actor = '') {
  const res = await api.post('/workorders/' + id + '/transition', { action, note, actor });
  emit(EVENTS.WORKORDER_UPDATED);
  return normalize(res);
}

/** 指派維修人員 */
export async function assign(id, assigneeId, actor = '') {
  const res = await api.post('/workorders/' + id + '/assign', { assigneeId, actor });
  emit(EVENTS.WORKORDER_UPDATED);
  return normalize(res);
}

/** 確認接單 */
export async function accept(id, actor = '') {
  return transition(id, 'accept', '', actor);
}

/** 逾期升級：呼叫後端掃描並回傳升級數量 */
export async function escalateOverdue() {
  const res = await api.post('/workorders/escalate-overdue');
  if (res.escalated > 0) emit(EVENTS.WORKORDER_UPDATED);
  return res.escalated;
}

/** 填寫修復結果 */
export async function resolve(id, resolution, afterStatus, photoKeys = [], actor = '') {
  const res = await api.post('/workorders/' + id + '/resolve', {
    resolution, afterStatus, photoKeys, actor,
  });
  emit(EVENTS.WORKORDER_UPDATED);
  return normalize(res);
}

/** 計算 SLA 截止時間（純前端輔助） */
export function computeSLADeadline(severity) {
  const hours = SLA_HOURS[severity] || 24;
  return new Date(Date.now() + hours * 3600000).toISOString();
}

export function getSLAHours(severity) {
  return SLA_HOURS[severity] || 24;
}

/** 工單時間線動作的當前語系標籤（未知動作回退為原始鍵值，不再回退中文） */
export function getActionLabel(action) {
  const label = t(`wo.action.${action}`);
  return label === `wo.action.${action}` ? action : label;
}

/** 工單效率統計（後端計算） */
export async function getEfficiencyStats() {
  return api.get('/workorders/stats/efficiency');
}
