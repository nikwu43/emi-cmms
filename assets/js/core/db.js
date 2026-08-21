// ===== IndexedDB Promise 封裝 =====

import { t } from './i18n.js';

const DB_NAME = 'emi_db';
const DB_VERSION = 1;

let _db = null;

/** 物件存儲區與索引定義 */
const STORE_DEFS = {
  equipment:  { key: 'id', indexes: [['byCode', 'code'], ['byArea', 'area'], ['byStatus', 'status']] },
  standards:  { key: 'id', indexes: [['byName', 'name']] },
  plans:      { key: 'id', indexes: [['byActive', 'active']] },
  records:    { key: 'id', indexes: [['byEquipmentId', 'equipmentId'], ['byStatus', 'status'], ['byInspectorId', 'inspectorId'], ['byPlanId', 'planId']] },
  workorders: { key: 'id', indexes: [['byStatus', 'status'], ['byEquipmentId', 'equipmentId'], ['byAssigneeId', 'assigneeId'], ['byReporterId', 'reporterId']] },
  maintenance:{ key: 'id', indexes: [['byEquipmentId', 'equipmentId'], ['byActive', 'active']] },
  users:      { key: 'id', indexes: [['byEmployeeId', 'employeeId'], ['byRole', 'role']] },
  blobs:      { key: 'id' },
  meta:       { key: 'key' },
};

/** 開啟/初始化資料庫 */
export function openDB() {
  if (_db) return Promise.resolve(_db);
  // In sandboxed environments (preview panels), indexedDB may be unavailable.
  if (typeof indexedDB === 'undefined') {
    console.warn('[db] IndexedDB not available — running in degraded mode.');
    _db = null;
    return Promise.resolve(null);
  }
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      for (const [storeName, def] of Object.entries(STORE_DEFS)) {
        if (!db.objectStoreNames.contains(storeName)) {
          const store = db.createObjectStore(storeName, { keyPath: def.key });
          if (def.indexes) {
            for (const [idxName, idxField] of def.indexes) {
              store.createIndex(idxName, idxField, { unique: false });
            }
          }
        }
      }
    };
    req.onsuccess = (e) => { _db = e.target.result; resolve(_db); };
    req.onerror = (e) => {
      console.warn('[db] IndexedDB open failed — degraded mode.', e.target.error);
      resolve(null);  // graceful degradation instead of reject
    };
  });
}

/** 取得交易中的 store */
function txStore(storeName, mode = 'readonly') {
  return openDB().then(db => {
    if (!db) throw new Error('IndexedDB unavailable');
    const tx = db.transaction(storeName, mode);
    return tx.objectStore(storeName);
  });
}

/** 新增/更新一筆記錄 */
export async function put(storeName, obj) {
  const store = await txStore(storeName, 'readwrite');
  return new Promise((resolve, reject) => {
    const req = store.put(obj);
    req.onsuccess = () => resolve(obj);
    req.onerror = () => reject(req.error);
  });
}

/** 批次新增/更新 */
export async function bulkPut(storeName, items) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const item of items) store.put(item);
    tx.oncomplete = () => resolve(items.length);
    tx.onerror = () => reject(tx.error);
  });
}

/** 取得一筆 by key */
export async function get(storeName, key) {
  const store = await txStore(storeName);
  return new Promise((resolve, reject) => {
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

/** 取得全部 */
export async function getAll(storeName) {
  const store = await txStore(storeName);
  return new Promise((resolve, reject) => {
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

/** 依索引查詢 */
export async function getByIndex(storeName, indexName, value) {
  const store = await txStore(storeName);
  const index = store.index(indexName);
  return new Promise((resolve, reject) => {
    const req = index.getAll(value);
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

/** 刪除一筆 */
export async function remove(storeName, key) {
  const store = await txStore(storeName, 'readwrite');
  return new Promise((resolve, reject) => {
    const req = store.delete(key);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

/** 清空 store */
export async function clearStore(storeName) {
  const store = await txStore(storeName, 'readwrite');
  return new Promise((resolve, reject) => {
    const req = store.clear();
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

/** ===== Blob 操作 ===== */

/** 儲存 Blob（照片），回傳 key */
export async function putBlob(blob) {
  const id = `blob_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const store = await txStore('blobs', 'readwrite');
  return new Promise((resolve, reject) => {
    const req = store.put({ id, blob, createdAt: new Date().toISOString() });
    req.onsuccess = () => resolve(id);
    req.onerror = () => reject(req.error);
  });
}

/** 取得 Blob URL */
export async function getBlobURL(key) {
  if (!key) return null;
  // API 模式下照片以 base64 data URL 儲存，直接回傳即可
  if (typeof key === 'string' && key.startsWith('data:')) return key;
  const store = await txStore('blobs');
  return new Promise((resolve, reject) => {
    const req = store.get(key);
    req.onsuccess = () => {
      if (!req.result) return resolve(null);
      resolve(URL.createObjectURL(req.result.blob));
    };
    req.onerror = () => reject(req.error);
  });
}

/** 取得 Blob */
export async function getBlob(key) {
  if (!key) return null;
  // API 模式下照片為 data URL，直接轉回 Blob
  if (typeof key === 'string' && key.startsWith('data:')) {
    const res = await fetch(key);
    return res.blob();
  }
  const store = await txStore('blobs');
  return new Promise((resolve, reject) => {
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result?.blob || null);
    req.onerror = () => reject(req.error);
  });
}

/** Meta 操作 */
export async function setMeta(key, value) {
  return put('meta', { key, value });
}

export async function getMeta(key) {
  const r = await get('meta', key);
  return r?.value ?? null;
}

/** ===== Blob ⇄ base64 轉換（供 JSON 匯出/匯入，避免 Blob 被序列化清空） ===== */

/** 將 Blob 轉為 { type, data(base64) }（不依賴 FileReader，瀏覽器/Node 皆可用） */
function blobToBase64(blob) {
  return blob.arrayBuffer().then((buf) => {
    const bytes = new Uint8Array(buf);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return {
      type: blob?.type || 'application/octet-stream',
      data: btoa(binary),
    };
  });
}

/** 將 { type, data(base64) } 還原為 Blob */
function base64ToBlob(b64, type) {
  const byteString = atob(b64 || '');
  const bytes = new Uint8Array(byteString.length);
  for (let i = 0; i < byteString.length; i++) bytes[i] = byteString.charCodeAt(i);
  return new Blob([bytes], { type: type || 'application/octet-stream' });
}

/** 匯出全部資料（照片 Blob 會轉為 base64 一併匯出，不遺失） */
export async function exportAll() {
  const stores = Object.keys(STORE_DEFS);
  const result = {};
  for (const s of stores) {
    const rows = await getAll(s);
    if (s === 'blobs') {
      result[s] = await Promise.all(rows.map(async (row) => ({
        id: row.id,
        createdAt: row.createdAt,
        blob: row.blob ? await blobToBase64(row.blob) : null,
      })));
    } else {
      result[s] = rows;
    }
  }
  return result;
}

/**
 * 匯入全部資料：清空各 store 後重建，照片 Blob 由 base64 還原。
 * @param {Object} data - exportAll() 的產出
 * @returns {Promise<void>}
 */
export async function importAll(data) {
  if (!data || typeof data !== 'object') throw new Error(t('msg.importFormatError'));
  const db = await openDB();
  for (const s of Object.keys(STORE_DEFS)) {
    const rows = data[s];
    if (!Array.isArray(rows)) continue;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(s, 'readwrite');
      const store = tx.objectStore(s);
      store.clear();
      for (const row of rows) {
        if (s === 'blobs' && row.blob) {
          store.put({
            id: row.id,
            blob: base64ToBlob(row.blob.data, row.blob.type),
            createdAt: row.createdAt,
          });
        } else {
          store.put(row);
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}

/** 清除所有資料 */
export async function clearAll() {
  for (const s of Object.keys(STORE_DEFS)) {
    await clearStore(s);
  }
}
