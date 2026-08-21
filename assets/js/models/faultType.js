// ===== 故障類型 Model — API 版 =====
// 原為 meta store 的本地清單，現改為後端 fault_types 資料表。
// 公開函式簽名維持不變：list / listNames / create / update / remove_ / setAll / ensureDefaults。

import { api } from '../core/apiClient.js';
import { t } from '../core/i18n.js';
import { emit, EVENTS } from '../core/events.js';
import { validate } from '../core/validate.js';

const FAULTTYPE_SCHEMA = {
  name: { type: 'string', required: true, maxLen: 30 },
};

/** 預設故障類型（首次由後端 ensureDefaults 注入；此處僅供前端回退顯示，儲存為 i18n 鍵） */
export const DEFAULT_FAULT_TYPES = [
  'mechanical', 'electrical', 'hydraulic', 'control', 'temperature',
  'vibration', 'oilLeak', 'noise', 'appearance', 'safety', 'other',
];

export async function list() {
  const items = await api.get('/fault-types');
  return [...items].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

export async function listNames() {
  const items = await list();
  return items.map((i) => i.name);
}

export async function create(name) {
  const trimmed = (name || '').trim();
  if (!trimmed) throw new Error(t('msg.faultTypeNameEmpty'));
  const v = validate({ name: trimmed }, FAULTTYPE_SCHEMA);
  if (!v.ok) throw new Error(t('msg.faultTypeValidationFailed', { errors: v.errors.join('；') }));
  const res = await api.post('/fault-types', { name: trimmed });
  emit(EVENTS.DATA_CHANGED);
  return res;
}

export async function update(id, newName) {
  const trimmed = (newName || '').trim();
  if (!trimmed) throw new Error(t('msg.faultTypeNameEmpty'));
  const v = validate({ name: trimmed }, FAULTTYPE_SCHEMA);
  if (!v.ok) throw new Error(t('msg.faultTypeValidationFailed', { errors: v.errors.join('；') }));
  const res = await api.put('/fault-types/' + id, { name: trimmed });
  emit(EVENTS.DATA_CHANGED);
  return res;
}

export async function remove_(id) {
  await api.del('/fault-types/' + id);
  emit(EVENTS.DATA_CHANGED);
  return true;
}

/** 批次設定（匯入 / 種子） */
export async function setAll(names) {
  const res = await api.post('/fault-types/batch', { names });
  emit(EVENTS.DATA_CHANGED);
  return res;
}

/** 確保故障類型已初始化（後端判斷是否注入預設值） */
export async function ensureDefaults() {
  return api.post('/fault-types/ensure-defaults');
}
