// ===== 建立採購單（本地 / 進口）+ 外部維修 =====
// 對應路由：/purchases/new
import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Modal from '../../components/modal.js';
import { PurchaseOrder, ExternalRepair } from '../../models/purchase.js';
import { Part } from '../../models/part.js';
import * as Equipment from '../../models/equipment.js';
import { getCurrentUser } from '../../core/store.js';
import { escapeHtml, tr } from '../../core/utils.js';
import { t } from '../../core/i18n.js';

let _parts = [];

export async function render() {
  _parts = await Part.list();
  const eqs = await Equipment.list();
  const partOptions = _parts.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.code)} · ${escapeHtml(p.name)}</option>`).join('');
  const eqOptions = eqs.map((e) => `<option value="${escapeHtml(e.id)}">${escapeHtml(tr(e, 'name') || e.code)} (${escapeHtml(e.code)})</option>`).join('');

  const content = `
    <div class="flex items-center gap-md mb-lg flex-wrap">
      <a href="#/purchases" class="btn btn-secondary btn-sm">← ${escapeHtml(t('common.back'))}</a>
      <h2 class="page-title" style="margin:0;">${escapeHtml(t('purchase.newOrder'))}</h2>
    </div>

    <div class="card" style="max-width:860px;">
      <div class="tabs" id="po-type-tabs">
        <div class="tab active" data-type="local">${escapeHtml(t('purchase.typeLocal'))}</div>
        <div class="tab" data-type="import">${escapeHtml(t('purchase.typeImport'))}</div>
        <div class="tab" data-type="external">${escapeHtml(t('purchase.tabExternal'))}</div>
      </div>

      <!-- 本地 / 進口採購 -->
      <form id="po-form" class="mt-md">
        <input type="hidden" id="po-type" value="local">
        <div class="form-row">
          <div class="form-group" style="flex:1;">
            <label class="form-label">${escapeHtml(t('purchase.fields.vendor'))} *</label>
            <input type="text" id="po-vendor" class="form-input" required>
          </div>
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('purchase.fields.vendorCountry'))}</label>
            <select id="po-country" class="form-select">
              <option value="">--</option><option value="VN">VN</option><option value="CN">CN</option><option value="OTHER">${escapeHtml(t('inventory.countryOther'))}</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('purchase.fields.currency'))}</label>
            <select id="po-currency" class="form-select"><option value="USD">USD</option><option value="VND">VND</option><option value="CNY">CNY</option></select>
          </div>
        </div>

        <div class="card" style="background:var(--color-surface);border:1px solid var(--color-border);padding:var(--space-md);margin-bottom:var(--space-md);">
          <div class="flex justify-between" style="margin-bottom:var(--space-sm);">
            <strong>${escapeHtml(t('purchase.fields.items'))}</strong>
            <button type="button" class="btn btn-secondary btn-sm" id="po-add-item">+ ${escapeHtml(t('purchase.addItem'))}</button>
          </div>
          <div id="po-items"></div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('purchase.fields.etd'))}</label>
            <input type="date" id="po-etd" class="form-input">
          </div>
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('purchase.fields.eta'))}</label>
            <input type="date" id="po-eta" class="form-input">
          </div>
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('purchase.fields.shippingCost'))}</label>
            <input type="number" id="po-shipping" class="form-input" min="0" step="any" value="0">
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('common.note'))}</label>
          <textarea id="po-note" class="form-textarea" rows="2"></textarea>
        </div>
        <div class="flex gap-md mt-lg">
          <a href="#/purchases" class="btn btn-secondary">${escapeHtml(t('common.cancel'))}</a>
          <button type="submit" class="btn btn-primary">${escapeHtml(t('purchase.createOrder'))}</button>
        </div>
      </form>

      <!-- 外部維修表單 -->
      <form id="er-form" class="mt-md hidden">
        <div class="form-row">
          <div class="form-group" style="flex:1;">
            <label class="form-label">${escapeHtml(t('purchase.fields.vendor'))} *</label>
            <input type="text" id="er-vendor" class="form-input" required>
          </div>
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('nav.equipment'))}</label>
            <select id="er-equipment" class="form-select"><option value="">--</option>${eqOptions}</select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('purchase.fields.part'))}</label>
            <select id="er-part" class="form-select"><option value="">--</option>${partOptions}</select>
          </div>
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('purchase.fields.currency'))}</label>
            <select id="er-currency" class="form-select"><option value="USD">USD</option><option value="VND">VND</option><option value="CNY">CNY</option></select>
          </div>
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('purchase.fields.cost'))}</label>
            <input type="number" id="er-cost" class="form-input" min="0" step="any">
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('purchase.fields.desc'))}</label>
          <textarea id="er-desc" class="form-textarea" rows="2"></textarea>
        </div>
        <div class="flex gap-md mt-lg">
          <a href="#/purchases" class="btn btn-secondary">${escapeHtml(t('common.cancel'))}</a>
          <button type="submit" class="btn btn-primary">${escapeHtml(t('purchase.createExternal'))}</button>
        </div>
      </form>
    </div>
  `;
  return Layout.wrap(content, t('purchase.newOrder'));
}

function itemRowHtml(partId, qty) {
  const partOptions = _parts.map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === partId ? 'selected' : ''}>${escapeHtml(p.code)} · ${escapeHtml(p.name)}</option>`).join('');
  return `
    <div class="po-item-row flex gap-sm" style="margin-bottom:var(--space-sm);align-items:center;">
      <select class="form-select po-item-part" style="flex:1;">${partOptions}</select>
      <input type="number" class="form-input po-item-qty" style="width:90px;" placeholder="${escapeHtml(t('inventory.qty'))}" value="${qty || 1}" min="1">
      <button type="button" class="btn btn-secondary btn-sm po-item-del">✕</button>
    </div>`;
}

export function mount() {
  Layout.mount();
  const tabs = document.querySelectorAll('#po-type-tabs .tab');
  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      tabs.forEach((x) => x.classList.remove('active'));
      tab.classList.add('active');
      const type = tab.dataset.type;
      document.getElementById('po-form').classList.toggle('hidden', type === 'external');
      document.getElementById('er-form').classList.toggle('hidden', type !== 'external');
      document.getElementById('po-type').value = type === 'local' ? 'local' : 'import';
    });
  });

  const itemsWrap = document.getElementById('po-items');
  itemsWrap.appendChild(Object.assign(document.createElement('div'), { innerHTML: itemRowHtml('', 1) }).firstChild);
  document.getElementById('po-add-item').addEventListener('click', () => {
    itemsWrap.insertAdjacentHTML('beforeend', itemRowHtml('', 1));
  });
  itemsWrap.addEventListener('click', (e) => {
    if (e.target.classList.contains('po-item-del')) e.target.closest('.po-item-row').remove();
  });

  document.getElementById('po-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const vendor = document.getElementById('po-vendor').value.trim();
    if (!vendor) { Toast.show(t('purchase.vendorRequired'), 'warning'); return; }
    const items = [...itemsWrap.querySelectorAll('.po-item-row')]
      .map((row) => {
        const partId = row.querySelector('.po-item-part').value;
        const qty = Number(row.querySelector('.po-item-qty').value) || 0;
        if (!partId || qty <= 0) return null;
        const p = _parts.find((x) => x.id === partId);
        return { partId, partName: p ? p.name : '', qty, unitCost: p ? p.unitCost || 0 : 0 };
      })
      .filter(Boolean);
    if (!items.length) { Toast.show(t('purchase.itemsRequired'), 'warning'); return; }
    try {
      const user = getCurrentUser();
      await PurchaseOrder.create({
        type: document.getElementById('po-type').value,
        vendor,
        vendorCountry: document.getElementById('po-country').value,
        currency: document.getElementById('po-currency').value,
        items,
        etd: document.getElementById('po-etd').value || null,
        eta: document.getElementById('po-eta').value || null,
        shippingCost: Number(document.getElementById('po-shipping').value) || 0,
        note: document.getElementById('po-note').value.trim(),
        createdBy: user?.id || '',
      });
      Toast.show(t('purchase.orderCreated'), 'success');
      location.hash = '#/purchases';
    } catch (err) { Toast.show(err.message || t('common.error'), 'error'); }
  });

  document.getElementById('er-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const vendor = document.getElementById('er-vendor').value.trim();
    if (!vendor) { Toast.show(t('purchase.vendorRequired'), 'warning'); return; }
    try {
      await ExternalRepair.create({
        vendor,
        equipmentId: document.getElementById('er-equipment').value,
        partId: document.getElementById('er-part').value,
        currency: document.getElementById('er-currency').value,
        cost: Number(document.getElementById('er-cost').value) || 0,
        description: document.getElementById('er-desc').value.trim(),
      });
      Toast.show(t('purchase.extRepairCreated'), 'success');
      location.hash = '#/purchases';
    } catch (err) { Toast.show(err.message || t('common.error'), 'error'); }
  });
}

export default { render, mount };
