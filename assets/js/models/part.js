// ===== 庫存 Model（倉庫 / 零件 / 庫存異動）— API 版 =====
import { api } from '../core/apiClient.js';
import { t } from '../core/i18n.js';
import { emit, EVENTS } from '../core/events.js';

// ===== 倉庫 =====
export const Warehouse = {
  async list() { return api.get('/warehouses'); },
  async create(data) { const r = await api.post('/warehouses', data); emit(EVENTS.DATA_CHANGED); return r; },
  async update(id, data) { const r = await api.put('/warehouses/' + id, data); emit(EVENTS.DATA_CHANGED); return r; },
  async remove_(id) { await api.del('/warehouses/' + id); emit(EVENTS.DATA_CHANGED); },
};

// ===== 零件 =====
export const Part = {
  async list(params = {}) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
    const s = q.toString();
    return api.get('/parts' + (s ? '?' + s : ''));
  },
  async getById(id) { return api.get('/parts/' + id); },
  async create(data) { const r = await api.post('/parts', data); emit(EVENTS.DATA_CHANGED); return r; },
  async update(id, data) { const r = await api.put('/parts/' + id, data); emit(EVENTS.DATA_CHANGED); return r; },
  async remove_(id) { await api.del('/parts/' + id); emit(EVENTS.DATA_CHANGED); },
  /** 庫存調整：qtyChange 可正可負 */
  async adjustStock(id, { qtyChange, type = 'adjust', refType = '', refId = '', note = '', actorId = '' }) {
    const r = await api.post('/parts/' + id + '/stock', { qtyChange, type, refType, refId, note, actorId });
    emit(EVENTS.DATA_CHANGED); return r;
  },
  async receive(id, { qty, poId = '', note = '' }) {
    const r = await api.post('/parts/' + id + '/receive', { qty, poId, note });
    emit(EVENTS.DATA_CHANGED); return r;
  },
  /** 判斷是否低於補貨點 */
  isLow(p) { return p && (p.qtyOnHand || 0) <= (p.minQty || 0); },
};

// ===== 庫存異動 =====
export const StockTransaction = {
  async list(params = {}) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
    const s = q.toString();
    return api.get('/stock-transactions' + (s ? '?' + s : ''));
  },
};

// 語系對照（供視圖顯示）
export function txTypeLabel(type) {
  const map = {
    receive: t('inventory.tx.receive'), issue: t('inventory.tx.issue'),
    transfer: t('inventory.tx.transfer'), adjust: t('inventory.tx.adjust'),
    return: t('inventory.tx.return'),
  };
  return map[type] || type || '-';
}
