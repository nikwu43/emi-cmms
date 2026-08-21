// ===== 巡檢計劃 Model — API 版 =====
import { api } from '../core/apiClient.js';
import { t } from '../core/i18n.js';
import { validate } from '../core/validate.js';
import { emit, EVENTS } from '../core/events.js';

const PLAN_SCHEMA = {
  name: { type: 'string', required: true, maxLen: 100 },
  frequency: { type: 'string', enum: ['daily', 'weekly', 'monthly', 'custom'] },
  skillRequired: { type: 'string', maxLen: 50 },
  customDays: { type: 'number', min: 1 },
};

/** 計算下次執行時間（純前端輔助） */
export function calculateNextRun(frequency, customDays) {
  const now = new Date();
  switch (frequency) {
    case 'daily':
      now.setDate(now.getDate() + 1); now.setHours(8, 0, 0, 0); break;
    case 'weekly':
      now.setDate(now.getDate() + 7); now.setHours(8, 0, 0, 0); break;
    case 'monthly':
      now.setMonth(now.getMonth() + 1); now.setHours(8, 0, 0, 0); break;
    case 'custom':
      now.setDate(now.getDate() + (customDays || 14)); now.setHours(8, 0, 0, 0); break;
    default:
      now.setDate(now.getDate() + 7);
  }
  return now.toISOString();
}

export async function create(data) {
  const plan = {
    name: data.name || '',
    equipmentIds: data.equipmentIds || [],
    standardIds: data.standardIds || [],
    frequency: data.frequency || 'weekly',
    customDays: data.customDays || null,
    inspectorIds: data.inspectorIds || [],
    skillRequired: data.skillRequired || '',
    startDate: data.startDate || new Date().toISOString(),
    endDate: data.endDate || null,
    active: data.active ?? true,
    nextRunAt: data.nextRunAt || calculateNextRun(data.frequency, data.customDays),
  };
  const v = validate(plan, PLAN_SCHEMA);
  if (!v.ok) throw new Error(t('msg.validationFailed', { entity: t('model.inspectionPlan'), errors: v.errors.join('；') }));
  const res = await api.post('/inspection-plans', plan);
  emit(EVENTS.PLAN_UPDATED);
  return res;
}

export async function update(id, data) {
  // 部分更新（如切換啟用狀態）只攜帶變動欄位，
  // 僅對「實際提供的欄位」做校驗，避免因必填欄位（如 name）未送出而整筆被拒。
  const partialSchema = {};
  for (const k of Object.keys(data || {})) {
    if (k in PLAN_SCHEMA) partialSchema[k] = PLAN_SCHEMA[k];
  }
  const v = validate(data, partialSchema);
  if (!v.ok) throw new Error(t('msg.validationFailed', { entity: t('model.inspectionPlan'), errors: v.errors.join('；') }));
  const res = await api.put('/inspection-plans/' + id, data);
  emit(EVENTS.PLAN_UPDATED);
  return res;
}

export async function remove_(id) {
  await api.del('/inspection-plans/' + id);
  emit(EVENTS.PLAN_UPDATED);
}

export async function getById(id) {
  return api.get('/inspection-plans/' + id);
}

export async function list() {
  return api.get('/inspection-plans');
}

export async function getActive() {
  return api.get('/inspection-plans?active=true');
}

/** 依計劃生成巡檢任務（後端執行，回傳生成數量） */
export async function generatePendingTasks() {
  const res = await api.post('/inspection-plans/generate-tasks');
  if (res.generated > 0) emit(EVENTS.PLAN_UPDATED);
  return res.generated;
}
