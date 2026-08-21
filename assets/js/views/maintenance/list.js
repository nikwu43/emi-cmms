// ===== 維修保養計劃清單視圖 =====
// 列出所有保養計劃，支援「全部 / 即將到期 / 逾期」篩選，
// 並可透過 Modal 新增保養計劃。點擊列可進入詳情。
// 對應路由：/maintenance

import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Table from '../../components/table.js';
import * as Modal from '../../components/modal.js';
import * as Empty from '../../components/emptyState.js';
import * as Maintenance from '../../models/maintenance.js';
import * as Equipment from '../../models/equipment.js';
import * as User from '../../models/user.js';
import { formatDateTime, escapeHtml , tr} from '../../core/utils.js';
import { t } from '../../core/i18n.js';

// 保養類型鍵值（顯示文字取自語系字典 maintenance.type.*）
const TYPE_KEYS = ['periodic', 'runtime', 'condition'];

/** 取得保養類型的當前語系顯示文字 */
function typeLabel(type) {
  return TYPE_KEYS.includes(type) ? t(`maintenance.type.${type}`) : (type || '-');
}

// 目前篩選條件
let _filter = 'all';

/** 依下次到期日計算保養狀態（逾期 / 即將到期 / 正常） */
function maintenanceStatus(nextDueAt) {
  if (!nextDueAt) return { key: 'normal', label: t('maintenance.planStatus.normal'), cls: 'badge-normal' };
  const due = new Date(nextDueAt).getTime();
  const now = Date.now();
  if (due < now) return { key: 'overdue', label: t('maintenance.planStatus.overdue'), cls: 'badge-fault' };
  if (due <= now + 7 * 86400000) return { key: 'due', label: t('maintenance.planStatus.due'), cls: 'badge-warning' };
  return { key: 'normal', label: t('maintenance.planStatus.normal'), cls: 'badge-normal' };
}

/**
 * 渲染保養計劃清單頁面。
 * @returns {Promise<string>} 完整頁面 HTML
 */
export async function render() {
  const [plans, equipmentList, users] = await Promise.all([
    Maintenance.list(),
    Equipment.list(),
    User.list(),
  ]);

  const eqMap = {};
  for (const e of equipmentList) eqMap[e.id] = tr(e, 'name') || e.code || e.id;
  const userMap = {};
  for (const u of users) userMap[u.id] = u.name || u.employeeId || t('common.unknown');

  // 依下次到期排序
  plans.sort((a, b) => new Date(a.nextDueAt || 0) - new Date(b.nextDueAt || 0));

  // 套用篩選
  const filtered = plans.filter((p) => {
    const st = maintenanceStatus(p.nextDueAt);
    if (_filter === 'due') return st.key === 'due';
    if (_filter === 'overdue') return st.key === 'overdue';
    return true;
  });

  // 篩選列
  const filterHtml = `
    <div class="filter-bar">
      <button class="btn btn-sm ${_filter === 'all' ? 'btn-primary' : 'btn-secondary'} filter-btn" data-filter="all">${escapeHtml(t('common.all'))}</button>
      <button class="btn btn-sm ${_filter === 'due' ? 'btn-primary' : 'btn-secondary'} filter-btn" data-filter="due">${escapeHtml(t('maintenance.list.filterDue'))}</button>
      <button class="btn btn-sm ${_filter === 'overdue' ? 'btn-primary' : 'btn-secondary'} filter-btn" data-filter="overdue">${escapeHtml(t('maintenance.list.filterOverdue'))}</button>
      <button class="btn btn-primary btn-sm" id="btn-new-maintenance" style="margin-left:auto;">＋ ${escapeHtml(t('maintenance.list.newPlan'))}</button>
      <a href="#/maintenance/archive" class="btn btn-secondary btn-sm">📁 ${escapeHtml(t('nav.maintenanceArchive'))}</a>
    </div>
  `;

  const headerHtml = `
    <div class="flex justify-between items-center mb-lg flex-wrap gap-md">
      <h2 class="page-title" style="margin:0;">${escapeHtml(t('maintenance.list.title'))}</h2>
    </div>
  `;

  // 無資料時顯示空狀態
  if (filtered.length === 0) {
    const empty = Empty.render('🛠', _filter === 'all' ? t('maintenance.list.emptyAll') : t('maintenance.list.emptyFiltered'));
    return Layout.wrap(`${headerHtml}${filterHtml}${empty}`, t('maintenance.list.title'));
  }

  const columns = [
    {
      key: 'equipmentId',
      label: t('maintenance.field.equipmentName'),
      render: (v) => `<strong>${escapeHtml(eqMap[v] || t('common.unknownEquipment'))}</strong>`,
    },
    { key: 'name', label: t('maintenance.field.planName'), render: (v, row) => escapeHtml(tr(row, 'name') || t('common.unnamed')) },
    { key: 'type', label: t('maintenance.field.type'), width: '100px', render: (v) => escapeHtml(typeLabel(v)) },
    { key: 'cycleDays', label: t('maintenance.field.cycle'), width: '100px', render: (v) => `${v || 30} ${escapeHtml(t('common.daysUnit'))}` },
    {
      key: 'nextDueAt',
      label: t('maintenance.field.nextDue'),
      width: '150px',
      render: (v) => (v ? formatDateTime(v) : '-'),
    },
    {
      key: 'nextDueAt',
      label: t('common.status'),
      width: '110px',
      render: (v) => {
        const st = maintenanceStatus(v);
        return `<span class="badge ${st.cls}">${escapeHtml(st.label)}</span>`;
      },
    },
    {
      key: 'assigneeId',
      label: t('maintenance.field.assignee'),
      width: '120px',
      render: (v) => escapeHtml(userMap[v] || t('common.unassigned')),
    },
  ];

  const tableHtml = Table.render({
    columns,
    rows: filtered,
    onRowClick: (row) => {
      location.hash = `#/maintenance/${row.id}`;
    },
  });

  return Layout.wrap(`${headerHtml}${filterHtml}${tableHtml}`, t('maintenance.list.title'));
}

/**
 * 掛載頁面事件：篩選按鈕、新增按鈕、表格列點擊。
 */
export function mount() {
  Layout.mount();
  Table.bindRowClicks();

  // 篩選按鈕
  document.querySelectorAll('.filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      _filter = btn.dataset.filter;
      refresh();
    });
  });

  // 新增保養計劃按鈕 → 開啟 Modal 表單
  const newBtn = document.getElementById('btn-new-maintenance');
  if (newBtn) {
    newBtn.addEventListener('click', () => openCreateModal());
  }
}

/** 開啟新增保養計劃的 Modal 表單 */
async function openCreateModal() {
  const [equipmentList, technicians] = await Promise.all([
    Equipment.list(),
    User.getTechnicians(),
  ]);

  const eqOptions = equipmentList
    .map((e) => `<option value="${escapeHtml(e.id)}">${escapeHtml(tr(e, 'name') || e.code || e.id)}${e.code ? ' (' + e.code + ')' : ''}</option>`)
    .join('');
  const techOptions =
    `<option value="">-- ${escapeHtml(t('common.unassigned'))} --</option>` +
    technicians
      .map((tech) => `<option value="${escapeHtml(tech.id)}">${escapeHtml(tech.name || tech.employeeId || tech.id)}</option>`)
      .join('');

  const typeOptions = TYPE_KEYS
    .map((k) => `<option value="${k}">${escapeHtml(t(`maintenance.type.${k}`))}</option>`)
    .join('');

  const body = `
    <form id="maintenance-form">
      <div class="form-group">
        <label class="form-label" for="m-equipment">${escapeHtml(t('maintenance.field.equipment'))} <span style="color:var(--color-fault);">*</span></label>
        <select id="m-equipment" class="form-select" required>
          <option value="">-- ${escapeHtml(t('common.selectEquipment'))} --</option>
          ${eqOptions}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label" for="m-name">${escapeHtml(t('maintenance.field.planName'))} <span style="color:var(--color-fault);">*</span></label>
        <input type="text" id="m-name" class="form-input" placeholder="${escapeHtml(t('maintenance.field.namePlaceholder'))}" required>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label" for="m-type">${escapeHtml(t('maintenance.field.maintenanceType'))}</label>
          <select id="m-type" class="form-select">
            ${typeOptions}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="m-cycle">${escapeHtml(t('maintenance.field.cycleDays'))}</label>
          <input type="number" id="m-cycle" class="form-input" value="30" min="1">
        </div>
      </div>
      <div class="form-group">
        <label class="form-label" for="m-assignee">${escapeHtml(t('maintenance.field.assignee'))}</label>
        <select id="m-assignee" class="form-select">${techOptions}</select>
      </div>
      <div class="form-group">
        <label class="form-label" for="m-checklist">${escapeHtml(t('maintenance.field.checklist'))}</label>
        <textarea id="m-checklist" class="form-textarea" placeholder="${t('maintenance.field.checklistPlaceholder')}"></textarea>
      </div>
      <div class="form-group">
        <label style="display:flex;align-items:center;gap:0.5rem;cursor:pointer;">
          <input type="checkbox" id="m-active" checked> ${escapeHtml(t('maintenance.field.active'))}
        </label>
      </div>
    </form>
  `;

  const footer = `
    <button type="button" class="btn btn-secondary" id="m-cancel">${escapeHtml(t('common.cancel'))}</button>
    <button type="button" class="btn btn-primary" id="m-save">${escapeHtml(t('maintenance.list.createPlan'))}</button>
  `;

  Modal.show({ title: t('maintenance.list.newPlan'), body, footer });

  // 綁定按鈕
  document.getElementById('m-cancel')?.addEventListener('click', () => Modal.close());
  document.getElementById('m-save')?.addEventListener('click', async () => {
    const saveBtn = document.getElementById('m-save');
    const equipmentId = document.getElementById('m-equipment').value;
    const name = document.getElementById('m-name').value.trim();
    if (!equipmentId) {
      Toast.show(t('common.selectEquipment'), 'warning');
      return;
    }
    if (!name) {
      Toast.show(t('maintenance.msg.enterName'), 'warning');
      return;
    }
    saveBtn.disabled = true;
    saveBtn.textContent = t('common.creating');
    try {
      const checklist = document
        .getElementById('m-checklist')
        .value.split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      await Maintenance.create({
        equipmentId,
        name,
        type: document.getElementById('m-type').value,
        cycleDays: Number(document.getElementById('m-cycle').value) || 30,
        assigneeId: document.getElementById('m-assignee').value || '',
        checklist,
        active: document.getElementById('m-active').checked,
      });
      Toast.show(t('maintenance.msg.created'), 'success');
      Modal.close();
      refresh();
    } catch (err) {
      Toast.show(t('maintenance.msg.createFailed') + ': ' + (err.message || err), 'error');
      saveBtn.disabled = false;
      saveBtn.textContent = t('maintenance.list.createPlan');
    }
  });
}

/** 重新渲染當前頁面 */
async function refresh() {
  const html = await render();
  const app = document.getElementById('app');
  if (app) {
    app.innerHTML = html;
    mount();
  }
}
