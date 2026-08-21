// ===== 使用者 Model — API 版 =====
// 原資料存放於 IndexedDB users store，現改為後端 users 資料表。
// 公開函式簽名維持不變：create / update / remove_ / getById / list /
// getByRole / getByEmployeeId / getTechnicians / getInspectors。

import { api } from '../core/apiClient.js';
import { t } from '../core/i18n.js';
import { validate } from '../core/validate.js';
import { emit, EVENTS } from '../core/events.js';

// 寫入前欄位校驗規則（密碼由後端雜湊，前端不經手）
const USER_SCHEMA = {
  name: { type: 'string', required: true, maxLen: 50 },
  employeeId: { type: 'string', required: true, maxLen: 30 },
  role: { type: 'string', enum: ['inspector', 'technician', 'supervisor', 'admin'] },
  phone: { type: 'string', maxLen: 30 },
};

export async function create(data) {
  const payload = {
    name: data.name || '',
    employeeId: data.employeeId || '',
    role: data.role || 'inspector',
    skills: data.skills || [],
    area: data.area || '',
    phone: data.phone || '',
    active: data.active ?? true,
  };
  if (data.password) payload.password = data.password;

  const v = validate(payload, USER_SCHEMA);
  if (!v.ok) throw new Error(t('msg.validationFailed', { entity: t('model.user'), errors: v.errors.join('；') }));

  const res = await api.post('/users', payload);
  emit(EVENTS.DATA_CHANGED);
  return res;
}

export async function update(id, data) {
  // 後端為權威校驗；僅攜帶有變動的欄位（密碼僅在有提供時送出）
  const payload = {};
  for (const f of ['name', 'employeeId', 'role', 'skills', 'area', 'phone', 'active']) {
    if (f in data) payload[f] = data[f];
  }
  if (data.password) payload.password = data.password;

  const res = await api.put('/users/' + id, payload);
  emit(EVENTS.DATA_CHANGED);
  return res;
}

export async function remove_(id) {
  await api.del('/users/' + id);
  emit(EVENTS.DATA_CHANGED);
  return true;
}

export async function getById(id) {
  return api.get('/users/' + id);
}

export async function list() {
  return api.get('/users');
}

export async function getByRole(role) {
  return api.get('/users?role=' + encodeURIComponent(role));
}

export async function getByEmployeeId(employeeId) {
  const all = await list();
  return all.find((u) => u.employeeId === employeeId) || null;
}

export async function getTechnicians() {
  return getByRole('technician');
}

export async function getInspectors() {
  return getByRole('inspector');
}
