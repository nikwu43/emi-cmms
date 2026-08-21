// ===== 設備台賬 Model — API 版 =====
import { api } from '../core/apiClient.js';
import { t } from '../core/i18n.js';
import { uuid, generateEquipmentCode } from '../core/utils.js';
import { validate } from '../core/validate.js';
import { emit, EVENTS } from '../core/events.js';

const EQUIPMENT_SCHEMA = {
  name: { type: 'string', required: true, maxLen: 100 },
  code: { type: 'string', maxLen: 50 },
  status: { type: 'string', enum: ['normal', 'warning', 'fault', 'maintenance', 'scrap'] },
  category: { type: 'string', maxLen: 50 },
  area: { type: 'string', maxLen: 50 },
  model: { type: 'string', maxLen: 100 },
  serialNumber: { type: 'string', maxLen: 100 },
};

export async function create(data) {
  const all = await list();
  const seq = all.length + 1;
  const equipment = {
    code: data.code || generateEquipmentCode(data.category, data.area, seq),
    name: data.name || '',
    fullName: data.fullName || data.name || '',
    model: data.model || '',
    category: data.category || '',
    area: data.area || '',
    location: data.location || '',
    installDate: data.installDate || '',
    supplier: data.supplier || '',
    manufacturer: data.manufacturer || '',
    serialNumber: data.serialNumber || '',
    techParams: data.techParams || [],
    status: data.status || 'normal',
    qrToken: data.qrToken || uuid(),
    photoKey: data.photoKey || null,
    standardTemplateIds: data.standardTemplateIds || [],
  };
  const v = validate(equipment, EQUIPMENT_SCHEMA);
  if (!v.ok) throw new Error(t('msg.validationFailed', { entity: t('model.equipment'), errors: v.errors.join('；') }));
  const res = await api.post('/equipment', equipment);
  emit(EVENTS.EQUIPMENT_UPDATED);
  return res;
}

export async function update(id, data) {
  // 部分更新（如切換狀態、回填關聯欄位）只攜帶變動欄位，
  // 僅對實際提供的欄位做校驗，避免因必填欄位未送出而整筆被拒。
  const partialSchema = {};
  for (const k of Object.keys(data || {})) {
    if (k in EQUIPMENT_SCHEMA) partialSchema[k] = EQUIPMENT_SCHEMA[k];
  }
  const v = validate(data, partialSchema);
  if (!v.ok) throw new Error(t('msg.validationFailed', { entity: t('model.equipment'), errors: v.errors.join('；') }));
  const res = await api.put('/equipment/' + id, data);
  emit(EVENTS.EQUIPMENT_UPDATED);
  return res;
}

export async function remove_(id) {
  await api.del('/equipment/' + id);
  emit(EVENTS.EQUIPMENT_UPDATED);
}

export async function getById(id) {
  return api.get('/equipment/' + id);
}

export async function list() {
  return api.get('/equipment');
}

export async function getByArea(area) {
  return api.get('/equipment?area=' + encodeURIComponent(area));
}

export async function getByStatus(status) {
  return api.get('/equipment?status=' + encodeURIComponent(status));
}

export async function getByCode(code) {
  const all = await list();
  return all.find((e) => e.code === code) || null;
}

export async function getByQrToken(token) {
  const all = await list();
  return all.find((e) => e.qrToken === token) || null;
}

export async function search(keyword) {
  if (!keyword) return list();
  return api.get('/equipment?search=' + encodeURIComponent(keyword));
}
