// ===== 備件庫存視圖（多倉庫 / ABC / 補貨點 / 庫存調整）=====
// 對應路由：/inventory/parts
import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Table from '../../components/table.js';
import * as Modal from '../../components/modal.js';
import * as Empty from '../../components/emptyState.js';
import * as Badge from '../../components/statusBadge.js';
import { Warehouse, Part } from '../../models/part.js';
import { getCurrentUser } from '../../core/store.js';
import { escapeHtml, formatDateTime, tr } from '../../core/utils.js';
import { t } from '../../core/i18n.js';

let _parts = [];
let _whMap = {};

/** 重要度分類徽章（A=重點管控 / B=一般 / C=寬鬆） */
function abcBadge(cls) {
  const MAP = {
    A: { cls: 'badge-fault', tip: t('inventory.fields.abcA') },
    B: { cls: 'badge-warning', tip: t('inventory.fields.abcB') },
    C: { cls: 'badge-normal', tip: t('inventory.fields.abcC') },
  };
  const m = MAP[cls] || { cls: 'badge-normal', tip: cls || '-' };
  return `<span class="${m.cls}" title="${escapeHtml(m.tip)}">${escapeHtml(cls || '-')}</span>`;
}

/** 庫存狀態徽章 */
function stockBadge(p) {
  if (!p) return '';
  const qty = p.qtyOnHand || 0;
  if (qty <= 0) return `<span class="badge-fault">${escapeHtml(t('inventory.outOfStock'))}</span>`;
  if (qty <= (p.minQty || 0)) return `<span class="badge-warning">${escapeHtml(t('inventory.lowStock'))}</span>`;
  return `<span class="badge-normal">${escapeHtml(t('inventory.inStock'))}</span>`;
}

export async function render() {
  const user = getCurrentUser();
  const canEdit = user && ['supervisor', 'admin'].includes(user.role);
  const [parts, whs] = await Promise.all([Part.list(), Warehouse.list()]);
  _parts = parts;
  _whMap = {};
  for (const w of whs) _whMap[w.id] = w;

  const whOptions = whs.map((w) => `<option value="${escapeHtml(w.id)}">${escapeHtml(w.code)} · ${escapeHtml(w.name)}</option>`).join('');

  const content = `
    <div class="flex items-center gap-md mb-lg flex-wrap">
      <h2 class="page-title" style="margin:0;">${escapeHtml(t('nav.inventoryParts'))}</h2>
      <span class="text-muted" style="font-size:var(--font-sm);">${escapeHtml(t('inventory.partsHint'))}</span>
      ${canEdit ? `<button type="button" class="btn btn-primary" id="inv-add-part">+ ${escapeHtml(t('inventory.addPart'))}</button>` : ''}
      ${canEdit ? `<a href="#/inventory/warehouses" class="btn btn-secondary">${escapeHtml(t('nav.inventoryWarehouses'))}</a>` : ''}
      <a href="#/inventory/transactions" class="btn btn-secondary">${escapeHtml(t('nav.inventoryTx'))}</a>
    </div>
    <div class="filter-bar">
      <input type="text" id="part-search" class="form-input" placeholder="${escapeHtml(t('inventory.searchPart'))}" style="min-width:200px;flex:1;">
      <select id="part-wh-filter" class="form-select">
        <option value="">${escapeHtml(t('inventory.allWarehouses'))}</option>
        ${whOptions}
      </select>
      <select id="part-abc-filter" class="form-select">
        <option value="">${escapeHtml(t('inventory.allAbc'))}</option>
        <option value="A">A</option><option value="B">B</option><option value="C">C</option>
      </select>
      <label class="checkbox-item" style="margin:0;">
        <input type="checkbox" id="part-low-only"> ${escapeHtml(t('inventory.lowOnly'))}
      </label>
    </div>
    <div id="part-table-container">${renderTable(_parts)}</div>
  `;
  return Layout.wrap(content, t('nav.inventoryParts'));
}

function renderTable(rows) {
  if (!rows.length) return Empty.render('📦', t('inventory.noParts'));
  const columns = [
    { key: 'code', label: t('inventory.fields.code'), render: (v) => `<strong>${escapeHtml(v)}</strong>` },
    { key: 'name', label: t('inventory.fields.name'), render: (v, row) => `${escapeHtml(v)}<br><span class="text-muted" style="font-size:0.75rem;">${escapeHtml(row.barcode || row.code || '')}</span>` },
    { key: 'warehouseId', label: t('inventory.fields.warehouse'), render: (v) => { const w = _whMap[v]; return escapeHtml(w ? w.code : '-'); } },
    { key: 'abcClass', label: t('inventory.fields.abc'), render: (v) => abcBadge(v) },
    { key: 'qtyOnHand', label: t('inventory.fields.qty'), render: (v, row) => `${escapeHtml(v)} ${escapeHtml(row.unit || '')}`, },
    { key: 'minQty', label: t('inventory.fields.min'), render: (v) => escapeHtml(String(v ?? '-')) },
    { key: 'status', label: t('common.status'), render: (_v, row) => stockBadge(row) },
    {
      key: 'actions', label: t('common.actions'),
      render: (_v, row) => `<button type="button" class="btn btn-secondary btn-sm no-row-click inv-adjust" data-id="${escapeHtml(row.id)}">${escapeHtml(t('inventory.adjust'))}</button>`,
    },
  ];
  return Table.render({ columns, rows, onRowClick: null });
}

function refreshTable() {
  const el = document.getElementById('part-table-container');
  if (!el) return;
  const kw = (document.getElementById('part-search')?.value || '').toLowerCase();
  const wh = document.getElementById('part-wh-filter')?.value || '';
  const abc = document.getElementById('part-abc-filter')?.value || '';
  const lowOnly = document.getElementById('part-low-only')?.checked || false;
  const filtered = _parts.filter((p) => {
    if (wh && p.warehouseId !== wh) return false;
    if (abc && p.abcClass !== abc) return false;
    if (lowOnly && !Part.isLow(p)) return false;
    if (kw && !(`${p.code} ${p.name} ${p.barcode || ''}`.toLowerCase().includes(kw))) return false;
    return true;
  });
  el.innerHTML = renderTable(filtered);
}

function openAdjustModal(part) {
  const wh = _whMap[part.warehouseId];
  Modal.show({
    title: `${t('inventory.adjust')} - ${part.name}`,
    body: `
      <p class="text-muted" style="font-size:var(--font-sm);">
        ${escapeHtml(t('inventory.currentQty'))}: <strong>${escapeHtml(part.qtyOnHand)}</strong> ${escapeHtml(part.unit || '')}
        ${wh ? ` · ${escapeHtml(wh.code)}` : ''} · ${escapeHtml(t('inventory.fields.abcShort'))}: ${abcBadge(part.abcClass)}
      </p>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('inventory.adjustType'))}</label>
        <select id="adj-type" class="form-select">
          <option value="receive">${escapeHtml(t('inventory.tx.receive'))} (+)</option>
          <option value="issue">${escapeHtml(t('inventory.tx.issue'))} (−)</option>
          <option value="adjust">${escapeHtml(t('inventory.tx.adjust'))} (±)</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('inventory.qty'))}</label>
        <input type="number" id="adj-qty" class="form-input" min="0" step="any" required>
      </div>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('common.note'))}</label>
        <input type="text" id="adj-note" class="form-input" placeholder="${escapeHtml(t('inventory.adjustNotePlaceholder'))}">
      </div>
    `,
    footer: `
      <button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(t('common.cancel'))}</button>
      <button type="button" class="btn btn-primary" id="adj-confirm">${escapeHtml(t('common.save'))}</button>
    `,
    onClose: () => {},
  });
  const confirmBtn = document.getElementById('adj-confirm');
  if (confirmBtn) {
    confirmBtn.addEventListener('click', async () => {
      const type = document.getElementById('adj-type').value;
      const qty = Number(document.getElementById('adj-qty').value);
      const note = document.getElementById('adj-note').value.trim();
      if (!qty || qty <= 0) { Toast.show(t('inventory.qtyRequired'), 'warning'); return; }
      let change = qty;
      if (type === 'issue') change = -qty;
      if (type === 'adjust') change = qty - (part.qtyOnHand || 0); // 調整為目標值
      try {
        await Part.adjustStock(part.id, { qtyChange: change, type, note });
        Toast.show(t('inventory.adjusted'), 'success');
        Modal.close();
        _parts = await Part.list();
        refreshTable();
      } catch (e) {
        Toast.show(e.message || t('common.error'), 'error');
      }
    });
  }
  document.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', () => Modal.close()));
}

function openAddModal(whs) {
  const whOptions = whs.map((w) => `<option value="${escapeHtml(w.id)}">${escapeHtml(w.code)} · ${escapeHtml(w.name)}</option>`).join('');
  Modal.show({
    title: t('inventory.addPart'),
    body: `
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('inventory.fields.code'))} *</label>
          <input type="text" id="p-code" class="form-input" placeholder="SP-XXX-001">
        </div>
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('inventory.fields.barcode'))}</label>
          <input type="text" id="p-barcode" class="form-input">
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('inventory.fields.name'))} *</label>
        <input type="text" id="p-name" class="form-input" required>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('inventory.fields.warehouse'))}</label>
          <select id="p-wh" class="form-select">${whOptions}</select>
        </div>
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('inventory.fields.category'))}</label>
          <input type="text" id="p-cat" class="form-input">
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('inventory.fields.unit'))}</label>
          <input type="text" id="p-unit" class="form-input" value="pcs">
        </div>
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('inventory.fields.abc'))}</label>
          <select id="p-abc" class="form-select"><option value="A">A - ${escapeHtml(t('inventory.fields.abcA'))}</option><option value="B">B - ${escapeHtml(t('inventory.fields.abcB'))}</option><option value="C" selected>C - ${escapeHtml(t('inventory.fields.abcC'))}</option></select>
        </div>
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('inventory.fields.cost'))}</label>
          <input type="number" id="p-cost" class="form-input" min="0" step="any">
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('inventory.fields.min'))}</label>
          <input type="number" id="p-min" class="form-input" min="0">
        </div>
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('inventory.fields.max'))}</label>
          <input type="number" id="p-max" class="form-input" min="0">
        </div>
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('inventory.fields.initQty'))}</label>
          <input type="number" id="p-qty" class="form-input" min="0">
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('inventory.fields.supplier'))}</label>
        <input type="text" id="p-supplier" class="form-input">
      </div>
    `,
    footer: `
      <button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(t('common.cancel'))}</button>
      <button type="button" class="btn btn-primary" id="p-save">${escapeHtml(t('common.save'))}</button>
    `,
  });
  document.getElementById('p-save').addEventListener('click', async () => {
    const name = document.getElementById('p-name').value.trim();
    const code = document.getElementById('p-code').value.trim();
    if (!name || !code) { Toast.show(t('inventory.codeNameRequired'), 'warning'); return; }
    try {
      await Part.create({
        code, name, barcode: document.getElementById('p-barcode').value.trim(),
        warehouseId: document.getElementById('p-wh').value,
        category: document.getElementById('p-cat').value.trim(),
        unit: document.getElementById('p-unit').value.trim() || 'pcs',
        abcClass: document.getElementById('p-abc').value,
        unitCost: Number(document.getElementById('p-cost').value) || 0,
        minQty: Number(document.getElementById('p-min').value) || 0,
        maxQty: Number(document.getElementById('p-max').value) || null,
        qtyOnHand: Number(document.getElementById('p-qty').value) || 0,
        supplier: document.getElementById('p-supplier').value.trim(),
        fifo: true,
      });
      Toast.show(t('inventory.partCreated'), 'success');
      Modal.close();
      _parts = await Part.list();
      refreshTable();
    } catch (e) { Toast.show(e.message || t('common.error'), 'error'); }
  });
  document.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', () => Modal.close()));
}

export async function mount() {
  Layout.mount();
  const searchInput = document.getElementById('part-search');
  const whSel = document.getElementById('part-wh-filter');
  const abcSel = document.getElementById('part-abc-filter');
  const lowChk = document.getElementById('part-low-only');
  [searchInput, whSel, abcSel, lowChk].forEach((el) => {
    if (el) el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', refreshTable);
  });

  document.getElementById('part-table-container')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.inv-adjust');
    if (!btn) return;
    const part = _parts.find((p) => p.id === btn.dataset.id);
    if (part) openAdjustModal(part);
  });

  const addBtn = document.getElementById('inv-add-part');
  if (addBtn) {
    const whs = await Warehouse.list();
    addBtn.addEventListener('click', () => openAddModal(whs));
  }
}

export default { render, mount };
