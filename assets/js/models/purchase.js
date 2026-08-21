// ===== 採購 Model（請購 / 採購單 / 外部維修）— API 版 =====
import { api } from '../core/apiClient.js';
import { t } from '../core/i18n.js';
import { emit, EVENTS } from '../core/events.js';

// ===== 請購 =====
export const PurchaseRequest = {
  async list() { return api.get('/purchase-requests'); },
  async getById(id) { return api.get('/purchase-requests/' + id); },
  async create(data) { const r = await api.post('/purchase-requests', data); emit(EVENTS.DATA_CHANGED); return r; },
  async update(id, data) { const r = await api.put('/purchase-requests/' + id, data); emit(EVENTS.DATA_CHANGED); return r; },
  async approve(id, status, approver) {
    const r = await api.post('/purchase-requests/' + id + '/approve', { status, approvedBy: approver });
    emit(EVENTS.DATA_CHANGED); return r;
  },
  async remove_(id) { await api.del('/purchase-requests/' + id); emit(EVENTS.DATA_CHANGED); },
};

// ===== 採購單（本地 / 進口）=====
export const PurchaseOrder = {
  async list(params = {}) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
    const s = q.toString();
    return api.get('/purchase-orders' + (s ? '?' + s : ''));
  },
  async getById(id) { return api.get('/purchase-orders/' + id); },
  async create(data) { const r = await api.post('/purchase-orders', data); emit(EVENTS.DATA_CHANGED); return r; },
  async update(id, data) { const r = await api.put('/purchase-orders/' + id, data); emit(EVENTS.DATA_CHANGED); return r; },
  async approve(id, status, approver) {
    const r = await api.post('/purchase-orders/' + id + '/approve', { status, approvedBy: approver });
    emit(EVENTS.DATA_CHANGED); return r;
  },
  /** 收貨入庫（自動扣庫存） */
  async receive(id, landedCost = 0) {
    const r = await api.post('/purchase-orders/' + id + '/receive', { landedCost });
    emit(EVENTS.DATA_CHANGED); return r;
  },
  async remove_(id) { await api.del('/purchase-orders/' + id); emit(EVENTS.DATA_CHANGED); },
};

// ===== 外部維修 =====
export const ExternalRepair = {
  async list(params = {}) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
    const s = q.toString();
    return api.get('/external-repairs' + (s ? '?' + s : ''));
  },
  async getById(id) { return api.get('/external-repairs/' + id); },
  async create(data) { const r = await api.post('/external-repairs', data); emit(EVENTS.DATA_CHANGED); return r; },
  async update(id, data) { const r = await api.put('/external-repairs/' + id, data); emit(EVENTS.DATA_CHANGED); return r; },
  async markReturned(id, warrantyMonths) {
    const r = await api.post('/external-repairs/' + id + '/return', { warrantyMonths });
    emit(EVENTS.DATA_CHANGED); return r;
  },
  async remove_(id) { await api.del('/external-repairs/' + id); emit(EVENTS.DATA_CHANGED); },
};

export function poStatusLabel(status) {
  const map = {
    draft: t('purchase.status.draft'), approved: t('purchase.status.approved'),
    ordered: t('purchase.status.ordered'), shipped: t('purchase.status.shipped'),
    received: t('purchase.status.received'), closed: t('purchase.status.closed'),
  };
  return map[status] || status || '-';
}

export function erStatusLabel(status) {
  const map = {
    sent: t('purchase.erStatus.sent'), in_progress: t('purchase.erStatus.inProgress'),
    returned: t('purchase.erStatus.returned'), warranty: t('purchase.erStatus.warranty'),
    closed: t('purchase.erStatus.closed'),
  };
  return map[status] || status || '-';
}
