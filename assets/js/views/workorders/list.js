// ===== 工單清單視圖 =====
// 列出所有工單，支援狀態篩選與嚴重程度篩選，
// 顯示 SLA 倒數，點擊列可進入詳情。
// 對應路由：/workorders

import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Table from '../../components/table.js';
import * as Empty from '../../components/emptyState.js';
import * as WorkOrder from '../../models/workOrder.js';
import * as Equipment from '../../models/equipment.js';
import * as User from '../../models/user.js';
import { formatDateTime, escapeHtml , tr} from '../../core/utils.js';
import { t } from '../../core/i18n.js';

// 目前篩選條件
let _statusFilter = 'all';
let _sevFilter = 'all';

/** 計算 SLA 剩餘時間文字 */
function slaRemaining(wo) {
  if (!wo.slaDeadline) return '';
  if (['closed', 'cancelled'].includes(wo.status)) return '';
  const deadline = new Date(wo.slaDeadline).getTime();
  const now = Date.now();
  const diff = deadline - now;
  if (diff <= 0) {
    const overdueH = Math.floor(-diff / 3600000);
    return `<span class="badge badge-fault" style="font-size:0.75rem;">${t('workorder.sla.overdue', { h: overdueH })}</span>`;
  }
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const cls = h < 2 ? 'badge-fault' : h < 8 ? 'badge-warning' : 'badge-normal';
  return `<span class="badge ${cls}" style="font-size:0.75rem;">${t('workorder.sla.left', { h, m })}</span>`;
}

/**
 * 渲染工單清單頁面。
 * @returns {Promise<string>} 完整頁面 HTML
 */
export async function render() {
  const [orders, equipmentList, users] = await Promise.all([
    WorkOrder.list(),
    Equipment.list(),
    User.list(),
  ]);

  const eqMap = {};
  for (const e of equipmentList) eqMap[e.id] = tr(e, 'name') || e.code || e.id;
  const userMap = {};
  for (const u of users) userMap[u.id] = u.name || u.employeeId || t('workorder.common.unknown');

  // 依建立時間倒序
  orders.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

  // 套用篩選
  const filtered = orders.filter((w) => {
    if (_statusFilter !== 'all' && w.status !== _statusFilter) return false;
    if (_sevFilter !== 'all' && w.severity !== _sevFilter) return false;
    return true;
  });

  // 狀態篩選按鈕
  const statusFilters = [
    { key: 'all', label: t('common.all') },
    { key: 'open', label: t('status.open') },
    { key: 'assigned', label: t('status.assigned') },
    { key: 'in_progress', label: t('status.in_progress') },
    { key: 'resolved', label: t('status.resolved') },
    { key: 'closed', label: t('status.closed') },
  ];

  const sevFilters = [
    { key: 'all', label: t('common.all') },
    { key: 'critical', label: t('severity.critical') },
    { key: 'high', label: t('severity.high') },
    { key: 'medium', label: t('severity.medium') },
    { key: 'low', label: t('severity.low') },
  ];

  const filterHtml = `
    <div class="filter-bar">
      <div class="flex gap-xs flex-wrap" style="align-items:center;">
        <span style="font-size:0.8rem;color:var(--color-text-muted);margin-right:0.25rem;">${t('common.status')}</span>
        ${statusFilters.map(f => `<button class="btn btn-sm ${_statusFilter === f.key ? 'btn-primary' : 'btn-secondary'} filter-status-btn" data-filter="${f.key}">${f.label}</button>`).join('')}
      </div>
      <div class="flex gap-xs flex-wrap" style="align-items:center;margin-left:1rem;">
        <span style="font-size:0.8rem;color:var(--color-text-muted);margin-right:0.25rem;">${t('common.severity')}</span>
        ${sevFilters.map(f => `<button class="btn btn-sm ${_sevFilter === f.key ? 'btn-primary' : 'btn-secondary'} filter-sev-btn" data-filter="${f.key}">${f.label}</button>`).join('')}
      </div>
      <a href="#/workorders/new" class="btn btn-primary btn-sm" style="margin-left:auto;">＋ ${t('workorder.list.newBtn')}</a>
    </div>
  `;

  const headerHtml = `
    <div class="flex justify-between items-center mb-lg flex-wrap gap-md">
      <h2 class="page-title" style="margin:0;">${t('workorder.list.title')}</h2>
      <span style="color:var(--color-text-muted);font-size:0.85rem;">${t('workorder.list.count', { n: filtered.length })}</span>
    </div>
  `;

  // 無資料時顯示空狀態
  if (filtered.length === 0) {
    const empty = Empty.render('🔧', _statusFilter === 'all' && _sevFilter === 'all' ? t('workorder.list.emptyAll') : t('workorder.list.emptyFiltered'));
    return Layout.wrap(`${headerHtml}${filterHtml}${empty}`, t('workorder.list.title'));
  }

  const columns = [
    {
      key: 'shortDesc',
      label: t('workorder.list.colDesc'),
      render: (v, row) => {
        const sevLabel = row.severity ? t(`severity.${row.severity}`) : '';
        return `<div style="display:flex;flex-direction:column;gap:0.2rem;">
          <strong>${escapeHtml(tr(row, 'shortDesc') || t('workorder.common.noDesc'))}</strong>
          <span style="font-size:0.75rem;color:var(--color-text-muted);">${escapeHtml(row.faultType || '')}${row.faultType ? ' · ' : ''}${sevLabel}</span>
        </div>`;
      },
    },
    {
      key: 'equipmentId',
      label: t('nav.equipment'),
      width: '140px',
      render: (v) => `<strong>${escapeHtml(eqMap[v] || t('workorder.common.unknownEquipment'))}</strong>`,
    },
    {
      key: 'status',
      label: t('common.status'),
      width: '100px',
      render: (v) => `<span class="badge badge-${v}">${t(`status.${v}`)}</span>`,
    },
    {
      key: 'severity',
      label: t('common.severity'),
      width: '80px',
      render: (v) => `<span class="badge sev-${v}">${t(`severity.${v}`)}</span>`,
    },
    {
      key: 'assigneeId',
      label: t('workorder.common.assignee'),
      width: '110px',
      render: (v) => escapeHtml(v ? (userMap[v] || t('workorder.common.unknown')) : t('workorder.common.unassigned')),
    },
    {
      key: 'slaDeadline',
      label: 'SLA',
      width: '110px',
      render: (v, row) => slaRemaining(row),
    },
    {
      key: 'createdAt',
      label: t('workorder.common.createdAt'),
      width: '140px',
      render: (v) => (v ? formatDateTime(v) : '-'),
    },
  ];

  const tableHtml = Table.render({
    columns,
    rows: filtered,
    onRowClick: (row) => {
      location.hash = `#/workorders/${row.id}`;
    },
  });

  return Layout.wrap(`${headerHtml}${filterHtml}${tableHtml}`, t('workorder.list.title'));
}

/**
 * 掛載頁面事件：篩選按鈕。
 */
export function mount() {
  Layout.mount();
  Table.bindRowClicks();

  // 狀態篩選
  document.querySelectorAll('.filter-status-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      _statusFilter = btn.dataset.filter;
      refresh();
    });
  });

  // 嚴重程度篩選
  document.querySelectorAll('.filter-sev-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      _sevFilter = btn.dataset.filter;
      refresh();
    });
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
