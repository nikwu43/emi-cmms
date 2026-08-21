// ===== 巡檢計劃詳情視圖 =====
// 顯示單一巡檢計劃的完整資訊：基本資料、適用設備、標準項目、指派巡檢員，
// 並可手動生成任務、編輯計劃，以及檢視近期已生成的巡檢記錄。
// 對應路由：/plans/:id

import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Table from '../../components/table.js';
import * as Badge from '../../components/statusBadge.js';
import * as Empty from '../../components/emptyState.js';
import * as Confirm from '../../components/confirmDialog.js';
import * as Plan from '../../models/inspectionPlan.js';
import * as Equipment from '../../models/equipment.js';
import * as Standard from '../../models/standard.js';
import * as User from '../../models/user.js';
import * as Record from '../../models/inspectionRecord.js';
import { formatDateTime, escapeHtml , tr} from '../../core/utils.js';
import { t } from '../../core/i18n.js';

// 暫存當前路由參數，供重繪使用
let _params = null;

/**
 * 渲染巡檢計劃詳情頁面。
 * @param {Object} params - 路由參數，需含 id
 * @returns {Promise<string>} 完整頁面 HTML
 */
export async function render(params = {}) {
  _params = params;
  const plan = await Plan.getById(params.id);

  // 找不到計劃 → 顯示空狀態
  if (!plan) {
    const empty = Empty.render('🔍', t('plan.detail.notFound'), t('plan.detail.backToList'), '#/plans');
    return Layout.wrap(empty, t('plan.detail.title'));
  }

  // 載入關聯資料：設備、標準、使用者、近期記錄
  const [allEquipment, allStandards, users, records] = await Promise.all([
    Equipment.list(),
    Standard.list(),
    User.list(),
    Record.getByPlan(plan.id),
  ]);

  const userMap = {};
  for (const u of users) userMap[u.id] = u.name || u.employeeId || t('plan.common.unknown');

  // 過濾出此計劃適用的設備與標準
  const equipmentList = allEquipment.filter((e) => (plan.equipmentIds || []).includes(e.id));
  const standards = allStandards.filter((s) => (plan.standardIds || []).includes(s.id));
  const inspectors = (plan.inspectorIds || []).map((id) => userMap[id] || t('plan.common.unknown'));

  // 近期記錄依排程時間倒序，取前 10 筆
  const recentRecords = records
    .slice()
    .sort((a, b) => new Date(b.scheduledAt || 0) - new Date(a.scheduledAt || 0))
    .slice(0, 10);

  // ---- 基本資訊卡片 ----
  const infoHtml = `
    <div class="card mb-lg">
      <div class="card-header">
        <h3 class="card-title">${escapeHtml(tr(plan, 'name') || t('plan.common.unnamed'))}</h3>
        <span class="badge ${plan.active !== false ? 'badge-normal' : 'badge-closed'}">${plan.active !== false ? t('plan.common.active') : t('plan.common.inactive')}</span>
      </div>
      <div class="eq-info-grid">
        <div class="eq-info-item"><div class="info-label">${t('plan.common.frequency')}</div><div class="info-value">${plan.frequency ? t(`plan.frequency.${plan.frequency}`) : '-'}</div></div>
        <div class="eq-info-item"><div class="info-label">${t('plan.common.nextRun')}</div><div class="info-value">${plan.nextRunAt ? formatDateTime(plan.nextRunAt) : '-'}</div></div>
        <div class="eq-info-item"><div class="info-label">${t('plan.common.startDate')}</div><div class="info-value">${plan.startDate ? formatDateTime(plan.startDate) : '-'}</div></div>
        <div class="eq-info-item"><div class="info-label">${t('plan.common.endDate')}</div><div class="info-value">${plan.endDate ? formatDateTime(plan.endDate) : t('plan.detail.noEndDate')}</div></div>
        ${plan.frequency === 'custom' ? `<div class="eq-info-item"><div class="info-label">${t('plan.detail.customCycle')}</div><div class="info-value">${t('plan.detail.days', { n: plan.customDays || 0 })}</div></div>` : ''}
        <div class="eq-info-item"><div class="info-label">${t('plan.common.createdAt')}</div><div class="info-value">${plan.createdAt ? formatDateTime(plan.createdAt) : '-'}</div></div>
      </div>
      <div class="flex gap-md mt-md flex-wrap">
        <a href="#/plans/${plan.id}/edit" class="btn btn-secondary btn-sm">✏ ${t('plan.detail.editBtn')}</a>
        <button type="button" class="btn btn-primary btn-sm" id="btn-generate-tasks">⚡ ${t('plan.detail.generateBtn')}</button>
        <button type="button" class="btn btn-danger btn-sm" id="btn-delete-plan">${t('plan.detail.deleteBtn')}</button>
      </div>
    </div>
  `;

  // ---- 適用設備清單 ----
  const equipmentHtml = equipmentList.length
    ? equipmentList
        .map(
          (eq) => `
        <a href="#/equipment/${eq.id}" class="kanban-card" style="display:block;">
          <div class="wo-title">${escapeHtml(tr(eq, 'name') || eq.code || eq.id)}</div>
          <div class="wo-meta">
            <span>${escapeHtml(eq.code || '')}</span>
            <span>${escapeHtml(tr(eq, 'area') || '')}</span>
            ${Badge.render(eq.status, 'equipment')}
          </div>
        </a>`
        )
        .join('')
    : Empty.render('📦', t('plan.detail.emptyEquipment'));

  // ---- 標準項目清單 ----
  const standardsHtml = standards.length
    ? standards
        .map(
          (s) => `
        <div class="inspect-item">
          <div class="inspect-label">
            <span>${escapeHtml(tr(s, 'name') || s.id)}</span>
            <span class="badge badge-closed">${escapeHtml(s.type)}</span>
          </div>
          <div class="text-muted" style="font-size:var(--font-xs);">
            ${s.unit ? t('plan.detail.unit') + '：' + escapeHtml(s.unit) + ' · ' : ''}
            ${s.min != null ? t('plan.detail.minValue') + '：' + escapeHtml(s.min) : ''}
            ${s.min != null && s.max != null ? ' ~ ' : ''}
            ${s.max != null ? escapeHtml(s.max) : ''}
            ${s.required === false ? ' · ' + t('plan.detail.optional') : ' · ' + t('plan.detail.required')}
          </div>
        </div>`
        )
        .join('')
    : Empty.render('📚', t('plan.detail.emptyStandards'));

  // ---- 指派巡檢員 ----
  const inspectorsHtml = inspectors.length
    ? inspectors.map((name) => `<span class="badge badge-assigned" style="margin:0 4px 4px 0;">${escapeHtml(name)}</span>`).join('')
    : `<span class="text-muted">${t('plan.common.unassigned')}</span>`;

  // ---- 近期巡檢記錄表格 ----
  const recordColumns = [
    { key: 'scheduledAt', label: t('plan.detail.colScheduledAt'), render: (v) => (v ? formatDateTime(v) : '-') },
    {
      key: 'status',
      label: t('common.status'),
      render: (v) => Badge.render(v, 'record'),
    },
    {
      key: 'inspectorId',
      label: t('roles.inspector'),
      render: (v) => escapeHtml(userMap[v] || t('plan.common.unassigned')),
    },
    {
      key: 'executedAt',
      label: t('plan.detail.colExecutedAt'),
      render: (v) => (v ? formatDateTime(v) : `<span class="text-muted">${t('plan.detail.notExecuted')}</span>`),
    },
  ];
  const recordsTableHtml = recentRecords.length
    ? Table.render({
        columns: recordColumns,
        rows: recentRecords,
        onRowClick: (row) => {
          location.hash = `#/inspection/${row.id}`;
        },
      })
    : Empty.render('🗂', t('plan.detail.emptyRecords'));

  const content = `
    <div class="flex items-center gap-md mb-lg flex-wrap">
      <a href="#/plans" class="btn btn-secondary btn-sm">← ${t('plan.detail.backToList')}</a>
      <h2 class="page-title" style="margin:0;">${t('plan.detail.title')}</h2>
    </div>

    ${infoHtml}

    <div class="grid grid-2 mb-lg">
      <div class="card">
        <h3 class="section-title">${t('plan.detail.secEquipment')} (${equipmentList.length})</h3>
        ${equipmentHtml}
      </div>
      <div class="card">
        <h3 class="section-title">${t('plan.detail.secStandards')} (${standards.length})</h3>
        ${standardsHtml}
      </div>
    </div>

    <div class="card mb-lg">
      <h3 class="section-title">${t('plan.detail.secInspectors')}</h3>
      ${inspectorsHtml}
    </div>

    <div class="card">
      <h3 class="section-title">${t('plan.detail.secRecords')}</h3>
      ${recordsTableHtml}
    </div>
  `;

  return Layout.wrap(content, t('plan.detail.title'));
}

/**
 * 掛載頁面事件：生成任務、刪除計劃、記錄列點擊。
 */
export function mount() {
  Layout.mount();

  // 綁定近期記錄表格列點擊
  Table.bindRowClicks();

  // 生成任務按鈕：呼叫 generatePendingTasks() 手動觸發
  const generateBtn = document.getElementById('btn-generate-tasks');
  if (generateBtn) {
    generateBtn.addEventListener('click', async () => {
      generateBtn.disabled = true;
      generateBtn.textContent = t('plan.detail.generating');
      try {
        const count = await Plan.generatePendingTasks();
        Toast.show(count > 0 ? t('plan.msg.generated', { n: count }) : t('plan.msg.noneDue'), count > 0 ? 'success' : 'info');
        // 重新載入以反映新生成的記錄
        refresh();
      } catch (err) {
        Toast.show(t('plan.msg.generateFail') + (err.message || err), 'error');
        generateBtn.disabled = false;
        generateBtn.textContent = `⚡ ${t('plan.detail.generateBtn')}`;
      }
    });
  }

  // 刪除計劃按鈕：需二次確認
  const deleteBtn = document.getElementById('btn-delete-plan');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', () => {
      Confirm.show({
        title: t('plan.detail.deleteBtn'),
        message: t('plan.detail.deleteConfirmMsg'),
        confirmText: t('common.delete'),
        confirmClass: 'btn-danger',
        onConfirm: async () => {
          try {
            await Plan.remove_(_params.id);
            Toast.show(t('plan.msg.deleted'), 'success');
            location.hash = '#/plans';
          } catch (err) {
            Toast.show(t('plan.msg.deleteFail') + (err.message || err), 'error');
          }
        },
      });
    });
  }
}

/** 重新渲染當前頁面（維持路由參數） */
async function refresh() {
  const html = await render(_params);
  const app = document.getElementById('app');
  if (app) {
    app.innerHTML = html;
    mount();
  }
}
