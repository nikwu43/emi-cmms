// ===== 採購管理視圖（本地採購 / 進口採購 / 外部維修）=====
// 對應路由：/purchases
import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Table from '../../components/table.js';
import * as Modal from '../../components/modal.js';
import * as Empty from '../../components/emptyState.js';
import { PurchaseOrder, ExternalRepair, poStatusLabel, erStatusLabel } from '../../models/purchase.js';
import { Part } from '../../models/part.js';
import * as Equipment from '../../models/equipment.js';
import { getCurrentUser } from '../../core/store.js';
import { escapeHtml, formatDateTime, formatDate, tr } from '../../core/utils.js';
import { t } from '../../core/i18n.js';

let _tab = 'all';

export async function render() {
  const [pos, ers, parts] = await Promise.all([PurchaseOrder.list(), ExternalRepair.list(), Part.list()]);
  const partMap = {};
  for (const p of parts) partMap[p.id] = p;

  const tabs = [
    ['all', t('purchase.tabAll')], ['local', t('purchase.typeLocal')],
    ['import', t('purchase.typeImport')], ['external', t('purchase.tabExternal')],
  ].map(([k, label]) => `<div class="tab ${_tab === k ? 'active' : ''}" data-tab="${k}">${escapeHtml(label)}</div>`).join('');

  const content = `
    <div class="flex items-center gap-md mb-lg flex-wrap">
      <h2 class="page-title" style="margin:0;">${escapeHtml(t('nav.purchases'))}</h2>
      <a href="#/purchases/requests" class="btn btn-secondary">${escapeHtml(t('purchase.requests'))}</a>
      <a href="#/purchases/new" class="btn btn-primary">+ ${escapeHtml(t('purchase.newOrder'))}</a>
    </div>
    <div class="tabs" id="po-tabs">${tabs}</div>
    <div id="po-panel" class="tab-panel">${renderPanel(pos, ers, partMap)}</div>
  `;
  return Layout.wrap(content, t('nav.purchases'));
}

function renderPanel(pos, ers, partMap) {
  if (_tab === 'external') return renderErTable(ers, partMap);
  const rows = _tab === 'all' ? pos : pos.filter((o) => o.type === _tab);
  if (!rows.length) return Empty.render('🛒', t('purchase.noOrders'));
  const columns = [
    { key: 'no', label: t('purchase.fields.no'), render: (v) => `<strong>${escapeHtml(v)}</strong>` },
    { key: 'type', label: t('purchase.fields.type'), render: (v) => (v === 'import' ? `<span class="badge-warning">${escapeHtml(t('purchase.typeImport'))}</span>` : `<span class="badge-normal">${escapeHtml(t('purchase.typeLocal'))}</span>`) },
    { key: 'vendor', label: t('purchase.fields.vendor'), render: (v, row) => `${escapeHtml(v || '-')}${row.vendorCountry ? ` <span class="text-muted">(${escapeHtml(row.vendorCountry)})</span>` : ''}` },
    { key: 'items', label: t('purchase.fields.items'), render: (_v, row) => {
      const names = (row.items || []).map((it) => it.partName || (partMap[it.partId]?.name) || '-').slice(0, 2);
      return escapeHtml(names.join('、') + ((row.items?.length || 0) > 2 ? ` +${row.items.length - 2}` : ''));
    } },
    { key: 'status', label: t('common.status'), render: (v) => {
      const cls = v === 'received' ? 'badge-normal' : v === 'ordered' || v === 'approved' || v === 'shipped' ? 'badge-warning' : 'badge-fault';
      return `<span class="${cls}">${escapeHtml(poStatusLabel(v))}</span>`;
    } },
    { key: 'eta', label: t('purchase.fields.eta'), render: (v) => escapeHtml(v ? formatDate(v) : '-') },
    {
      key: 'actions', label: t('common.actions'),
      render: (_v, row) => {
        const receiveBtn = row.status === 'ordered' || row.status === 'shipped' || row.status === 'approved'
          ? `<button type="button" class="btn btn-primary btn-sm no-row-click po-receive" data-id="${escapeHtml(row.id)}">${escapeHtml(t('purchase.receive'))}</button>`
          : '';
        return `${receiveBtn}`;
      },
    },
  ];
  return Table.render({ columns, rows });
}

function renderErTable(ers, partMap) {
  if (!ers.length) return Empty.render('🔧', t('purchase.noExternal'));
  const columns = [
    { key: 'no', label: t('purchase.fields.no'), render: (v) => `<strong>${escapeHtml(v)}</strong>` },
    { key: 'vendor', label: t('purchase.fields.vendor'), render: (v) => escapeHtml(v || '-') },
    { key: 'equipmentId', label: t('nav.equipment'), render: (v) => escapeHtml(v?.slice(0, 8) || '-') },
    { key: 'partId', label: t('inventory.fields.name'), render: (v) => { const p = partMap[v]; return escapeHtml(p ? p.name : v?.slice(0, 8) || '-'); } },
    { key: 'description', label: t('purchase.fields.desc'), render: (v) => escapeHtml(v?.slice(0, 30) || '-') },
    { key: 'status', label: t('common.status'), render: (v) => {
      const cls = v === 'returned' ? 'badge-normal' : v === 'in_progress' ? 'badge-warning' : v === 'warranty' ? 'badge-normal' : 'badge-fault';
      return `<span class="${cls}">${escapeHtml(erStatusLabel(v))}</span>`;
    } },
    { key: 'warrantyMonths', label: t('purchase.fields.warranty'), render: (v) => (v ? `${escapeHtml(v)} ${escapeHtml(t('common.months'))}` : '-') },
    {
      key: 'actions', label: t('common.actions'),
      render: (_v, row) => (row.status !== 'returned' && row.status !== 'closed'
        ? `<button type="button" class="btn btn-secondary btn-sm no-row-click er-return" data-id="${escapeHtml(row.id)}">${escapeHtml(t('purchase.markReturned'))}</button>`
        : ''),
    },
  ];
  return Table.render({ columns, rows: ers });
}

export function mount() {
  Layout.mount();
  const tabs = document.querySelectorAll('#po-tabs .tab');
  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      tabs.forEach((x) => x.classList.remove('active'));
      tab.classList.add('active');
      _tab = tab.dataset.tab;
      renderPanelAsync();
    });
  });

  document.getElementById('po-panel')?.addEventListener('click', async (e) => {
    const recv = e.target.closest('.po-receive');
    if (recv) {
      Modal.show({
        title: t('purchase.confirmReceive'),
        body: `<p>${escapeHtml(t('purchase.receiveHint'))}</p>
          <div class="form-group"><label class="form-label">${escapeHtml(t('purchase.fields.landedCost'))}</label>
          <input type="number" id="po-landed" class="form-input" min="0" step="any" placeholder="0"></div>`,
        footer: `<button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(t('common.cancel'))}</button>
          <button type="button" class="btn btn-primary" id="po-recv-confirm">${escapeHtml(t('purchase.receive'))}</button>`,
      });
      document.getElementById('po-recv-confirm').addEventListener('click', async () => {
        try {
          await PurchaseOrder.receive(recv.dataset.id, Number(document.getElementById('po-landed').value) || 0);
          Toast.show(t('purchase.receivedOk'), 'success');
          Modal.close();
          location.hash = '#/purchases';
        } catch (err) { Toast.show(err.message || t('common.error'), 'error'); }
      });
      document.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', () => Modal.close()));
      return;
    }
    const erBtn = e.target.closest('.er-return');
    if (erBtn) {
      Modal.show({
        title: t('purchase.markReturned'),
        body: `<div class="form-group"><label class="form-label">${escapeHtml(t('purchase.fields.warranty'))}</label>
          <input type="number" id="er-warranty" class="form-input" min="0" placeholder="${escapeHtml(t('purchase.warrantyPlaceholder'))}"></div>`,
        footer: `<button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(t('common.cancel'))}</button>
          <button type="button" class="btn btn-primary" id="er-return-confirm">${escapeHtml(t('common.save'))}</button>`,
      });
      document.getElementById('er-return-confirm').addEventListener('click', async () => {
        try {
          await ExternalRepair.markReturned(erBtn.dataset.id, Number(document.getElementById('er-warranty').value) || null);
          Toast.show(t('common.saved'), 'success');
          Modal.close();
          location.hash = '#/purchases';
        } catch (err) { Toast.show(err.message || t('common.error'), 'error'); }
      });
      document.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', () => Modal.close()));
    }
  });
}

async function renderPanelAsync() {
  const el = document.getElementById('po-panel');
  if (!el) return;
  const [pos, ers, parts] = await Promise.all([PurchaseOrder.list(), ExternalRepair.list(), Part.list()]);
  const partMap = {};
  for (const p of parts) partMap[p.id] = p;
  el.innerHTML = renderPanel(pos, ers, partMap);
}

export default { render, mount };
