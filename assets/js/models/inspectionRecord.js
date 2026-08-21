// ===== 巡檢記錄 Model — API 版 =====
import { api } from '../core/apiClient.js';
import { t } from '../core/i18n.js';
import { validate } from '../core/validate.js';
import { emit, EVENTS } from '../core/events.js';

const RECORD_SCHEMA = {
  planId: { type: 'string', maxLen: 50 },
  equipmentId: { type: 'string', maxLen: 50 },
  inspectorId: { type: 'string', maxLen: 50 },
  status: { type: 'string', enum: ['pending', 'done', 'exception', 'in_progress'] },
  overallRemark: { type: 'string', maxLen: 500 },
  durationSec: { type: 'number', min: 0 },
};

export async function create(data) {
  const record = {
    planId: data.planId || null,
    equipmentId: data.equipmentId || '',
    inspectorId: data.inspectorId || '',
    scheduledAt: data.scheduledAt || new Date().toISOString(),
    status: data.status || 'pending',
    results: data.results || [],
    overallRemark: data.overallRemark || '',
    location: data.location || '',
    durationSec: data.durationSec || 0,
    generatedWorkOrderIds: data.generatedWorkOrderIds || [],
  };
  const v = validate(record, RECORD_SCHEMA);
  if (!v.ok) throw new Error(t('msg.validationFailed', { entity: t('model.inspectionRecord'), errors: v.errors.join('；') }));
  const res = await api.post('/inspection-records', record);
  emit(EVENTS.RECORD_UPDATED);
  return res;
}

export async function update(id, data) {
  // 部分更新（如回填生成的工單 ID）只攜帶變動欄位，
  // 僅對實際提供的欄位做校驗，避免因必填欄位未送出而整筆被拒。
  const partialSchema = {};
  for (const k of Object.keys(data || {})) {
    if (k in RECORD_SCHEMA) partialSchema[k] = RECORD_SCHEMA[k];
  }
  const v = validate(data, partialSchema);
  if (!v.ok) throw new Error(t('msg.validationFailed', { entity: t('model.inspectionRecord'), errors: v.errors.join('；') }));
  const res = await api.put('/inspection-records/' + id, data);
  emit(EVENTS.RECORD_UPDATED);
  return res;
}

export async function remove_(id) {
  await api.del('/inspection-records/' + id);
  emit(EVENTS.RECORD_UPDATED);
}

export async function getById(id) {
  return api.get('/inspection-records/' + id);
}

export async function list() {
  return api.get('/inspection-records');
}

export async function getByEquipment(equipmentId) {
  return api.get('/inspection-records?equipmentId=' + encodeURIComponent(equipmentId));
}

export async function getByStatus(status) {
  return api.get('/inspection-records?status=' + encodeURIComponent(status));
}

export async function getByInspector(inspectorId) {
  return api.get('/inspection-records?inspectorId=' + encodeURIComponent(inspectorId));
}

export async function getByPlan(planId) {
  return api.get('/inspection-records?planId=' + encodeURIComponent(planId));
}

/** 提交巡檢結果（後端計算是否異常與工期） */
export async function submitResults(id, results, overallRemark) {
  const res = await api.post('/inspection-records/' + id + '/submit', {
    results, overallRemark,
  });
  emit(EVENTS.RECORD_UPDATED);
  return res;
}

/** 取得今日待執行任務 */
export async function getTodayPending(inspectorId) {
  const q = inspectorId ? '?inspectorId=' + encodeURIComponent(inspectorId) : '';
  return api.get('/inspection-records/today-pending' + q);
}

/** 統計完成率 */
export async function getCompletionStats(days = 30) {
  return api.get('/inspection-records/stats/completion?days=' + days);
}
