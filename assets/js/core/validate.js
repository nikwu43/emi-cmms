// ===== 輕量資料校驗 =====
// 在 model 層寫入前做欄位 / 型別 / 列舉 / 長度校驗，避免髒資料進庫。
// 設計目標：零依賴、易讀、錯誤訊息可直接拋出給上層。

import { t } from './i18n.js';

const TYPE_CHECKS = {
  string: (v) => typeof v === 'string',
  number: (v) => typeof v === 'number' && !Number.isNaN(v),
  boolean: (v) => typeof v === 'boolean',
  array: (v) => Array.isArray(v),
  object: (v) => v !== null && typeof v === 'object' && !Array.isArray(v),
};

/**
 * 依 schema 校驗物件。
 * schema 格式：{ field: { type, required, enum, maxLen, min, max } }
 *  - type:     'string' | 'number' | 'boolean' | 'array' | 'object'
 *  - required: 是否必填（值為 undefined / null 視為缺失）
 *  - enum:     允許值清單
 *  - maxLen:   字串最大長度
 *  - min/max:  數值上下限
 * @param {Object} obj - 待校驗物件
 * @param {Object} schema - 欄位規則
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validate(obj, schema) {
  const errors = [];
  for (const [field, rule] of Object.entries(schema)) {
    const val = obj?.[field];
    const present = val !== undefined && val !== null;
    if (rule.required && !present) {
      errors.push(t('msg.fieldRequired', { field }));
      continue;
    }
    if (!present) continue; // 非必填且未提供 → 跳過

    if (rule.type && !TYPE_CHECKS[rule.type]?.(val)) {
      errors.push(t('msg.fieldType', { field, type: rule.type }));
    }
    if (rule.enum && !rule.enum.includes(val)) {
      errors.push(t('msg.fieldEnum', { field, options: rule.enum.join(' / ') }));
    }
    if (rule.maxLen && typeof val === 'string' && val.length > rule.maxLen) {
      errors.push(t('msg.fieldMaxLen', { field, max: rule.maxLen }));
    }
    if (rule.min !== undefined && typeof val === 'number' && val < rule.min) {
      errors.push(t('msg.fieldMin', { field, min: rule.min }));
    }
    if (rule.max !== undefined && typeof val === 'number' && val > rule.max) {
      errors.push(t('msg.fieldMax', { field, max: rule.max }));
    }
  }
  return { ok: errors.length === 0, errors };
}
