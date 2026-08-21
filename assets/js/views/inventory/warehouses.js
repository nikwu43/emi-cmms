// ===== 倉庫管理視圖（多站點：越南 / 中國）=====
// 對應路由：/inventory/warehouses
import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Table from '../../components/table.js';
import * as Modal from '../../components/modal.js';
import * as Empty from '../../components/emptyState.js';
import { Warehouse, Part } from '../../models/part.js';
import { getCurrentUser } from '../../core/store.js';
import { escapeHtml, tr } from '../../core/utils.js';
import { t } from '../../core/i18n.js';

let _whs = [];
let _parts = [];

export async function render() {
  const user = getCurrentUser();
  const canEdit = user && ['supervisor', 'admin'].includes(user.role);
  const [whs, parts] = await Promise.all([Warehouse.list(), Part.list()]);
  _whs = whs;
  _parts = parts;

  const content = `
    <div class="flex items-center gap-md mb-lg flex-wrap">
      <h2 class="page-title" style="margin:0;">${escapeHtml(t('nav.inventoryWarehouses'))}</h2>
      <a href="#/inventory/parts" class="btn btn-secondary">${escapeHtml(t('nav.inventoryParts'))}</a>
      ${canEdit ? `<button type="button" class="btn btn-primary" id="wh-add">+ ${escapeHtml(t('inventory.addWarehouse'))}</button>` : ''}
    </div>
    <div id="wh-table">${renderTable()}</div>
  `;
  return Layout.wrap(content, t('nav.inventoryWarehouses'));
}

function renderTable() {
  if (!_whs.length) return Empty.render('🏭', t('inventory.noWarehouses'));
  const columns = [
    { key: 'code', label: t('inventory.fields.code'), render: (v) => `<strong>${escapeHtml(v)}</strong>` },
    { key: 'name', label: t('inventory.fields.name') },
    { key: 'country', label: t('inventory.fields.country'), render: (v) => escapeHtml(v || '-') },
    { key: 'site', label: t('inventory.fields.site'), render: (v) => escapeHtml(v || '-') },
    { key: 'isMain', label: t('inventory.fields.isMain'), render: (v) => (v ? `<span class="badge-normal">${escapeHtml(t('common.yes'))}</span>` : '-') },
    {
      key: 'stats', label: t('inventory.fields.partCount'),
      render: (_v, row) => {
        const cnt = _parts.filter((p) => p.warehouseId === row.id).length;
        const low = _parts.filter((p) => p.warehouseId === row.id && (p.qtyOnHand || 0) <= (p.minQty || 0)).length;
        return `${escapeHtml(cnt)} ${escapeHtml(t('inventory.partsUnit'))}${low ? ` · <span class="badge-warning">${low} ${escapeHtml(t('inventory.lowStock'))}</span>` : ''}`;
      },
    },
  ];
  return Table.render({ columns, rows: _whs });
}

function openAddModal() {
  Modal.show({
    title: t('inventory.addWarehouse'),
    body: `
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('inventory.fields.code'))} *</label>
          <input type="text" id="w-code" class="form-input" placeholder="VN-MAIN">
        </div>
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('inventory.fields.name'))} *</label>
          <input type="text" id="w-name" class="form-input">
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('inventory.fields.country'))}</label>
          <select id="w-country" class="form-select"><option value="VN">VN</option><option value="CN">CN</option><option value="OTHER">${escapeHtml(t('inventory.countryOther'))}</option></select>
        </div>
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('inventory.fields.site'))}</label>
          <input type="text" id="w-site" class="form-input">
        </div>
      </div>
      <div class="form-group">
        <label class="checkbox-item"><input type="checkbox" id="w-main"> ${escapeHtml(t('inventory.fields.isMain'))}</label>
      </div>
    `,
    footer: `
      <button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(t('common.cancel'))}</button>
      <button type="button" class="btn btn-primary" id="w-save">${escapeHtml(t('common.save'))}</button>
    `,
  });
  document.getElementById('w-save').addEventListener('click', async () => {
    const code = document.getElementById('w-code').value.trim();
    const name = document.getElementById('w-name').value.trim();
    if (!code || !name) { Toast.show(t('inventory.codeNameRequired'), 'warning'); return; }
    try {
      await Warehouse.create({
        code, name, country: document.getElementById('w-country').value,
        site: document.getElementById('w-site').value.trim(),
        isMain: document.getElementById('w-main').checked,
      });
      Toast.show(t('common.saved'), 'success');
      Modal.close();
      _whs = await Warehouse.list();
      document.getElementById('wh-table').innerHTML = renderTable();
    } catch (e) { Toast.show(e.message || t('common.error'), 'error'); }
  });
  document.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', () => Modal.close()));
}

export function mount() {
  Layout.mount();
  const addBtn = document.getElementById('wh-add');
  if (addBtn) addBtn.addEventListener('click', openAddModal);
}

export default { render, mount };
