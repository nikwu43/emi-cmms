// ===== 巡檢標準庫 Model — API 版 =====
import { api } from '../core/apiClient.js';
import { t } from '../core/i18n.js';
import { validate } from '../core/validate.js';
import { emit, EVENTS } from '../core/events.js';

const STANDARD_SCHEMA = {
  name: { type: 'string', required: true, maxLen: 100 },
  type: { type: 'string', enum: ['boolean', 'numeric', 'enum', 'text'] },
  unit: { type: 'string', maxLen: 20 },
  required: { type: 'boolean' },
};

export async function create(data) {
  const standard = {
    name: data.name || '',
    type: data.type || 'boolean',
    unit: data.unit || '',
    min: data.min ?? null,
    max: data.max ?? null,
    standardValue: data.standardValue ?? null,
    enumOptions: data.enumOptions || [],
    description: data.description || '',
    required: data.required ?? true,
  };
  const v = validate(standard, STANDARD_SCHEMA);
  if (!v.ok) throw new Error(t('msg.validationFailed', { entity: t('model.standard'), errors: v.errors.join('；') }));
  const res = await api.post('/standards', standard);
  emit(EVENTS.DATA_CHANGED);
  return res;
}

export async function update(id, data) {
  // 部分更新只攜帶變動欄位，僅對實際提供的欄位做校驗，
  // 避免因必填欄位未送出而整筆被拒。
  const partialSchema = {};
  for (const k of Object.keys(data || {})) {
    if (k in STANDARD_SCHEMA) partialSchema[k] = STANDARD_SCHEMA[k];
  }
  const v = validate(data, partialSchema);
  if (!v.ok) throw new Error(t('msg.validationFailed', { entity: t('model.standard'), errors: v.errors.join('；') }));
  const res = await api.put('/standards/' + id, data);
  emit(EVENTS.DATA_CHANGED);
  return res;
}

export async function remove_(id) {
  await api.del('/standards/' + id);
  emit(EVENTS.DATA_CHANGED);
}

export async function getById(id) {
  return api.get('/standards/' + id);
}

export async function list() {
  return api.get('/standards');
}

export async function getByIds(ids) {
  const all = await list();
  return all.filter((s) => ids && ids.includes(s.id));
}

/** 檢查數值是否合格（純前端輔助） */
export function checkValue(standard, value) {
  if (value == null || value === '') return null;
  if (standard.type === 'numeric') {
    const v = parseFloat(value);
    if (standard.min != null && v < standard.min) return false;
    if (standard.max != null && v > standard.max) return false;
    if (standard.standardValue != null && v !== parseFloat(standard.standardValue)) {
      if (standard.min == null && standard.max == null) return false;
    }
    return true;
  }
  if (standard.type === 'boolean') {
    return value === 'true' || value === true || value === '正常';
  }
  if (standard.type === 'enum') {
    return standard.enumOptions.includes(value);
  }
  return true;
}
