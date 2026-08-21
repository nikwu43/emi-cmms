// ===== 請購管理視圖（維修/申請工作流）=====
// 對應路由：/purchases/requests
import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Table from '../../components/table.js';
import * as Modal from '../../components/modal.js';
import * as Empty from '../../components/emptyState.js';
import { PurchaseRequest } from '../../models/purchase.js';
import { getCurrentUser } from '../../core/store.js';
import { escapeHtml, formatDate } from '../../core/utils.js';
import { t } from '../../core/i18n.js';

let _reqs = [];

export async function render() {
  const user = getCurrentUser();
  const canApprove = user && ['supervisor', 'admin'].includes(user.role);
  _reqs = await PurchaseRequest.list();

  const content = `
    <div class="flex items-center gap-md mb-lg flex-wrap">
      <a href="#/purchases" class="btn btn-secondary btn-sm">← ${escapeHtml(t('common.back'))}</a>
      <h2 class="page-title" style="margin:0;">${escapeHtml(t('purchase.requests'))}</h2>
      <button type="button" class="btn btn-primary" id="pr-add">+ ${escapeHtml(t('purchase.newRequest'))}</button>
    </div>
    <div id="pr-table">${renderTable(canApprove)}</div>
  `;
  return Layout.wrap(content, t('purchase.requests'));
}

function renderTable(canApprove) {
  if (!_reqs.length) return Empty.render('📝', t('purchase.noRequests'));
  const columns = [
    { key: 'no', label: t('purchase.fields.no'), render: (v) => `<strong>${escapeHtml(v)}</strong>` },
    { key: 'title', label: t('purchase.fields.title') },
    { key: 'items', label: t('purchase.fields.items'), render: (_v, row) => {
      const names = (row.items || []).map((it) => `${it.partName} ×${it.qty}`).join('、');
      return escapeHtml(names || '-');
    } },
    { key: 'requestedBy', label: t('purchase.fields.requestedBy'), render: (v) => escapeHtml(v || '-') },
    { key: 'neededBy', label: t('purchase.fields.neededBy'), render: (v) => escapeHtml(v ? formatDate(v) : '-') },
    { key: 'status', label: t('common.status'), render: (v) => {
      const cls = v === 'approved' ? 'badge-normal' : v === 'rejected' ? 'badge-fault' : 'badge-warning';
      return `<span class="${cls}">${escapeHtml(t(`purchase.reqStatus.${v}`))}</span>`;
    } },
    {
      key: 'actions', label: t('common.actions'),
      render: (_v, row) => {
        if (!canApprove || (row.status !== 'pending')) return '';
        return `<button type="button" class="btn btn-success btn-sm no-row-click pr-approve" data-id="${escapeHtml(row.id)}">${escapeHtml(t('purchase.approve'))}</button>
          <button type="button" class="btn btn-danger btn-sm no-row-click pr-reject" data-id="${escapeHtml(row.id)}">${escapeHtml(t('purchase.reject'))}</button>`;
      },
    },
  ];
  return Table.render({ columns, rows: _reqs });
}

export function mount() {
  Layout.mount();
  document.getElementById('pr-add')?.addEventListener('click', () => {
    Modal.show({
      title: t('purchase.newRequest'),
      body: `
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('purchase.fields.title'))} *</label>
          <input type="text" id="pr-title" class="form-input" required>
        </div>
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('purchase.fields.items'))} *</label>
          <div id="pr-items">
            <div class="flex gap-sm" style="margin-bottom:var(--space-sm);">
              <input type="text" class="form-input pr-item-name" placeholder="${escapeHtml(t('inventory.fields.name'))}" style="flex:1;">
              <input type="number" class="form-input pr-item-qty" placeholder="${escapeHtml(t('inventory.qty'))}" style="width:80px;" min="1" value="1">
            </div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="pr-add-item">+ ${escapeHtml(t('purchase.addItem'))}</button>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('purchase.fields.neededBy'))}</label>
            <input type="date" id="pr-needed" class="form-input">
          </div>
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('common.note'))}</label>
            <input type="text" id="pr-note" class="form-input">
          </div>
        </div>
      `,
      footer: `<button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(t('common.cancel'))}</button>
        <button type="button" class="btn btn-primary" id="pr-save">${escapeHtml(t('common.save'))}</button>`,
    });
    document.getElementById('pr-add-item').addEventListener('click', () => {
      document.getElementById('pr-items').insertAdjacentHTML('beforeend',
        `<div class="flex gap-sm" style="margin-bottom:var(--space-sm);">
          <input type="text" class="form-input pr-item-name" placeholder="${escapeHtml(t('inventory.fields.name'))}" style="flex:1;">
          <input type="number" class="form-input pr-item-qty" placeholder="${escapeHtml(t('inventory.qty'))}" style="width:80px;" min="1" value="1">
        </div>`);
    });
    document.getElementById('pr-save').addEventListener('click', async () => {
      const title = document.getElementById('pr-title').value.trim();
      const items = [...document.querySelectorAll('#pr-items .pr-item-name')]
        .map((el, i) => {
          const name = el.value.trim();
          const qty = Number(document.querySelectorAll('#pr-items .pr-item-qty')[i]?.value) || 0;
          return name && qty > 0 ? { partName: name, qty, unit: 'pcs', estimatedCost: 0 } : null;
        })
        .filter(Boolean);
      if (!title || !items.length) { Toast.show(t('purchase.requestRequired'), 'warning'); return; }
      try {
        const user = getCurrentUser();
        await PurchaseRequest.create({
          title, items,
          requestedBy: user?.name || '',
          requesterId: user?.id || '',
          neededBy: document.getElementById('pr-needed').value || null,
          note: document.getElementById('pr-note').value.trim(),
        });
        Toast.show(t('common.saved'), 'success');
        Modal.close();
        _reqs = await PurchaseRequest.list();
        document.getElementById('pr-table').innerHTML = renderTable(user && ['supervisor', 'admin'].includes(user.role));
      } catch (err) { Toast.show(err.message || t('common.error'), 'error'); }
    });
    document.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', () => Modal.close()));
  });

  document.getElementById('pr-table')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('.pr-approve') || e.target.closest('.pr-reject');
    if (!btn) return;
    const user = getCurrentUser();
    try {
      await PurchaseRequest.approve(btn.dataset.id, btn.classList.contains('pr-approve') ? 'approved' : 'rejected', user?.id || '');
      Toast.show(t('common.saved'), 'success');
      _reqs = await PurchaseRequest.list();
      document.getElementById('pr-table').innerHTML = renderTable(user && ['supervisor', 'admin'].includes(user.role));
    } catch (err) { Toast.show(err.message || t('common.error'), 'error'); }
  });
}

export default { render, mount };
