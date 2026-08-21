// ===== 維修保養計劃 Model — API 版 =====
import { api } from '../core/apiClient.js';
import { t } from '../core/i18n.js';
import { validate } from '../core/validate.js';
import { emit, EVENTS } from '../core/events.js';

const MAINTENANCE_SCHEMA = {
  equipmentId: { type: 'string', maxLen: 50 },
  name: { type: 'string', required: true, maxLen: 100 },
  type: { type: 'string', enum: ['periodic', 'condition', 'runtime'] },
  cycleDays: { type: 'number', min: 0 },
  assigneeId: { type: 'string', maxLen: 50 },
};

/** 計算下次到期日（純前端輔助） */
export function computeNextDue(cycleDays) {
  const d = new Date();
  d.setDate(d.getDate() + (cycleDays || 30));
  return d.toISOString();
}

export async function create(data) {
  const plan = {
    equipmentId: data.equipmentId || '',
    name: data.name || '',
    type: data.type || 'periodic',
    cycleDays: data.cycleDays || 30,
    runtimeHoursThreshold: data.runtimeHoursThreshold || null,
    lastDoneAt: data.lastDoneAt || null,
    nextDueAt: data.nextDueAt || computeNextDue(data.cycleDays),
    assigneeId: data.assigneeId || '',
    checklist: data.checklist || [],
    requiredSkills: data.requiredSkills || [],
    requiredTools: data.requiredTools || [],
    estimatedHours: data.estimatedHours || null,
    requiredPartIds: data.requiredPartIds || [],
    active: data.active ?? true,
  };
  const v = validate(plan, MAINTENANCE_SCHEMA);
  if (!v.ok) throw new Error(t('msg.validationFailed', { entity: t('model.maintenance'), errors: v.errors.join('；') }));
  const res = await api.post('/maintenances', plan);
  emit(EVENTS.DATA_CHANGED);
  return res;
}

export async function update(id, data) {
  // 部分更新（如切換啟用狀態）只攜帶變動欄位，
  // 僅對實際提供的欄位做校驗，避免因必填欄位未送出而整筆被拒。
  const partialSchema = {};
  for (const k of Object.keys(data || {})) {
    if (k in MAINTENANCE_SCHEMA) partialSchema[k] = MAINTENANCE_SCHEMA[k];
  }
  const v = validate(data, partialSchema);
  if (!v.ok) throw new Error(t('msg.validationFailed', { entity: t('model.maintenance'), errors: v.errors.join('；') }));
  const res = await api.put('/maintenances/' + id, data);
  emit(EVENTS.DATA_CHANGED);
  return res;
}

export async function remove_(id) {
  await api.del('/maintenances/' + id);
  emit(EVENTS.DATA_CHANGED);
}

export async function getById(id) {
  return api.get('/maintenances/' + id);
}

export async function list() {
  return api.get('/maintenances');
}

export async function getByEquipment(equipmentId) {
  return api.get('/maintenances?equipmentId=' + encodeURIComponent(equipmentId));
}

export async function getActive() {
  return api.get('/maintenances?active=true');
}

/** 取得到期/逾期保養計劃 */
export async function getDueSoon() {
  return api.get('/maintenances/due-soon');
}

/** 完成保養（後端更新上次完成時間與下次到期） */
export async function complete(id, checklistResults, _actor = '') {
  const res = await api.post('/maintenances/' + id + '/complete', {
    checklistResults, actor: _actor,
  });
  emit(EVENTS.DATA_CHANGED);
  return res;
}
