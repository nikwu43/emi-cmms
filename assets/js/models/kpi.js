// ===== KPI 目標指標 Model =====
// 使用 meta store 持久化 KPI 目標設定（無需新增 DB 物件存儲區）。
// 管理各項關鍵績效指標的目標值與權重，供儀表板與報表計算達成率。
// 資料結構：meta key = 'kpiTargets'，value = [{ id, key, name, unit, target, direction, weight, enabled }]
//
// direction 說明：
//   'higher'  — 數值越高越好（如完成率），達成率 = 實際值 / 目標值
//   'lower'   — 數值越低越好（如異常率、處理時間），達成率 = 目標值 / 實際值

import { getMeta, setMeta } from '../core/db.js';
import { t } from '../core/i18n.js';
import { uuid, nowISO } from '../core/utils.js';
import { emit, EVENTS } from '../core/events.js';

const META_KEY = 'kpiTargets';

/**
 * 預設 KPI 指標定義。
 * key 為唯一識別碼，對應 reportService 中的計算邏輯。
 */
const DEFAULT_KPIS = [
  {
    id: uuid(),
    key: 'inspection_completion_rate',
    name: t('kpi.names.inspection_completion_rate'),
    unit: '%',
    target: 95,
    direction: 'higher',
    weight: 20,
    enabled: true,
  },
  {
    id: uuid(),
    key: 'inspection_exception_rate',
    name: t('kpi.names.inspection_exception_rate'),
    unit: '%',
    target: 10,
    direction: 'lower',
    weight: 15,
    enabled: true,
  },
  {
    id: uuid(),
    key: 'workorder_closure_rate',
    name: t('kpi.names.workorder_closure_rate'),
    unit: '%',
    target: 90,
    direction: 'higher',
    weight: 20,
    enabled: true,
  },
  {
    id: uuid(),
    key: 'workorder_avg_resolution_hours',
    name: t('kpi.names.workorder_avg_resolution_hours'),
    unit: t('kpi.units.hours'),
    target: 24,
    direction: 'lower',
    weight: 15,
    enabled: true,
  },
  {
    id: uuid(),
    key: 'sla_achievement_rate',
    name: t('kpi.names.sla_achievement_rate'),
    unit: '%',
    target: 95,
    direction: 'higher',
    weight: 15,
    enabled: true,
  },
  {
    id: uuid(),
    key: 'maintenance_completion_rate',
    name: t('kpi.names.maintenance_completion_rate'),
    unit: '%',
    target: 90,
    direction: 'higher',
    weight: 15,
    enabled: true,
  },
];

/**
 * 取得所有 KPI 目標設定。
 * @returns {Promise<Array>} KPI 設定陣列
 */
export async function list() {
  const data = (await getMeta(META_KEY)) || [];
  return data;
}

/**
 * 取得啟用的 KPI 目標設定。
 * @returns {Promise<Array>} 啟用的 KPI 設定陣列
 */
export async function listEnabled() {
  const data = await list();
  return data.filter((k) => k.enabled);
}

/**
 * 依 key 取得單一 KPI 設定。
 * @param {string} key - KPI 識別碼
 * @returns {Promise<Object|null>}
 */
export async function getByKey(key) {
  const data = await list();
  return data.find((k) => k.key === key) || null;
}

/**
 * 更新單一 KPI 目標值。
 * @param {string} id - KPI ID
 * @param {Object} updates - 更新欄位 { target, weight, enabled, name }
 * @returns {Promise<Object>} 更新後的 KPI 物件
 */
export async function update(id, updates) {
  const data = await list();
  const idx = data.findIndex((k) => k.id === id);
  if (idx === -1) throw new Error(t('msg.kpiNotFound'));

  data[idx] = { ...data[idx], ...updates, updatedAt: nowISO() };
  await setMeta(META_KEY, data);
  emit(EVENTS.DATA_CHANGED);
  return data[idx];
}

/**
 * 批次更新多個 KPI 目標值。
 * @param {Array<{id, target, weight, enabled}>} updates - 批次更新陣列
 * @returns {Promise<Array>} 更新後的全部 KPI 設定
 */
export async function batchUpdate(updates) {
  const data = await list();
  const updateMap = new Map(updates.map((u) => [u.id, u]));

  for (let i = 0; i < data.length; i++) {
    const u = updateMap.get(data[i].id);
    if (u) {
      data[i] = {
        ...data[i],
        target: u.target !== undefined ? Number(u.target) : data[i].target,
        weight: u.weight !== undefined ? Number(u.weight) : data[i].weight,
        enabled: u.enabled !== undefined ? u.enabled : data[i].enabled,
        direction: u.direction || data[i].direction,
        name: u.name || data[i].name,
        updatedAt: nowISO(),
      };
    }
  }

  await setMeta(META_KEY, data);
  emit(EVENTS.DATA_CHANGED);
  return data;
}

/**
 * 新增自訂 KPI 指標。
 * @param {Object} kpi - { key, name, unit, target, direction, weight }
 * @returns {Promise<Object>} 新建的 KPI 物件
 */
export async function create(kpi) {
  const data = await list();

  // 檢查 key 重複
  if (data.some((k) => k.key === kpi.key)) {
    throw new Error(t('msg.kpiKeyExists', { key: kpi.key }));
  }

  const item = {
    id: uuid(),
    key: kpi.key,
    name: kpi.name,
    unit: kpi.unit || '%',
    target: Number(kpi.target) || 0,
    direction: kpi.direction || 'higher',
    weight: Number(kpi.weight) || 10,
    enabled: true,
    createdAt: nowISO(),
  };

  data.push(item);
  await setMeta(META_KEY, data);
  emit(EVENTS.DATA_CHANGED);
  return item;
}

/**
 * 刪除 KPI 指標（僅限自訂指標，預設指標不可刪）。
 * @param {string} id - KPI ID
 * @returns {Promise<boolean>}
 */
export async function remove_(id) {
  const data = await list();
  const filtered = data.filter((k) => k.id !== id);
  if (filtered.length === data.length) return false;
  await setMeta(META_KEY, filtered);
  emit(EVENTS.DATA_CHANGED);
  return true;
}

/**
 * 確保 KPI 目標已初始化（若 meta 中無資料則注入預設值）。
 * 供 app.js 啟動時呼叫。
 * @returns {Promise<boolean>} true 代表本次注入了預設值
 */
export async function ensureDefaults() {
  const existing = await getMeta(META_KEY);
  if (!existing || !Array.isArray(existing)) {
    await setMeta(META_KEY, [...DEFAULT_KPIS]);
    return true;
  }

  // 以 key 去重（保留最早出現的），同時補上缺失的預設指標
  const seen = new Set();
  const deduped = [];
  for (const k of existing) {
    if (!seen.has(k.key)) {
      seen.add(k.key);
      deduped.push(k);
    }
  }

  let changed = deduped.length !== existing.length;
  for (const def of DEFAULT_KPIS) {
    if (!seen.has(def.key)) {
      deduped.push(def);
      changed = true;
    }
  }

  if (changed) {
    await setMeta(META_KEY, deduped);
  }
  return changed;
}

export default { list, listEnabled, getByKey, update, batchUpdate, create, remove_, ensureDefaults };
