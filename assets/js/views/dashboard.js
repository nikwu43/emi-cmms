// ===== 儀表板（角色導向）=====
// 依登入使用者角色顯示不同的 KPI 與待辦清單：
//   - 巡檢員：今日待執行巡檢任務
//   - 維修技術員：已指派給自己的工單
//   - 主管 / 系統管理員：未結案工單清單與智慧洞察
// KPI 卡片：待巡檢數、未結案工單、逾期工單、巡檢完成率。

import * as Layout from '../components/layout.js';
import * as Badge from '../components/statusBadge.js';
import * as Empty from '../components/emptyState.js';
import * as reportService from '../services/reportService.js';
import * as slaService from '../services/slaService.js';
import * as Equipment from '../models/equipment.js';
import * as Record from '../models/inspectionRecord.js';
import * as WorkOrder from '../models/workOrder.js';
import { getCurrentUser } from '../core/store.js';
import { t } from '../core/i18n.js';
import { formatDateTime, escapeHtml, isOverdue, tr } from '../core/utils.js';

/**
 * 渲染儀表板頁面。
 * 依角色組合不同的內容區塊。
 */
export async function render(_params) {
  const user = getCurrentUser();
  if (!user) return '';

  // 取得總覽資料與設備對照表
  const [overview, allEquipment] = await Promise.all([
    reportService.getOverview(),
    Equipment.list(),
  ]);
  const eqMap = new Map(allEquipment.map((e) => [e.id, e]));

  // --- KPI 卡片 ---
  const kpiHtml = renderKpiCards(overview);

  // --- 依角色產生內容 ---
  let roleContent = '';
  if (user.role === 'inspector') {
    roleContent = await renderInspectorSection(user, eqMap);
  } else if (user.role === 'technician') {
    roleContent = await renderTechnicianSection(user, eqMap);
  } else {
    // supervisor / admin
    roleContent = await renderSupervisorSection(user, eqMap);
  }

  const content = `
    ${kpiHtml}
    ${roleContent}
  `;

  return Layout.wrap(content, t('nav.dashboard'));
}

/** 渲染 KPI 卡片列 */
function renderKpiCards(overview) {
  const overdueClass = overview.overdueWorkOrders > 0 ? 'style="color:var(--color-fault);"' : '';
  const cards = [
    { label: t('dashboard.kpi.pending'), value: overview.todayPending, sub: t('dashboard.kpi.pendingSub') },
    { label: t('dashboard.kpi.openWorkOrders'), value: overview.openWorkOrders, sub: t('dashboard.kpi.openSub') },
    { label: t('dashboard.kpi.overdue'), value: overview.overdueWorkOrders, sub: t('dashboard.kpi.overdueSub'), valueStyle: overdueClass },
    { label: t('dashboard.kpi.completionRate'), value: `${overview.completionRate}%`, sub: t('dashboard.kpi.last30') },
  ];

  const cardHtml = cards
    .map(
      (c) => `
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(c.label)}</div>
        <div class="kpi-value" ${c.valueStyle || ''}>${escapeHtml(String(c.value))}</div>
        <div class="kpi-sub">${escapeHtml(c.sub)}</div>
      </div>`
    )
    .join('');

  return `<div class="dashboard-grid">${cardHtml}</div>`;
}

/** 巡檢員區塊：今日待執行任務 */
async function renderInspectorSection(user, eqMap) {
  const tasks = await Record.getTodayPending(user.id);
  // 排序：逾期優先，再依排程時間
  tasks.sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));

  let listHtml;
  if (tasks.length === 0) {
    listHtml = Empty.render('✅', t('dashboard.emptyToday'), t('nav.scanInspection'), '#/inspection/scan');
  } else {
    const items = tasks
      .map((task) => {
        const eq = eqMap.get(task.equipmentId);
        const eqName = eq ? tr(eq, 'name') : t('dashboard.unknownEquipment');
        const eqCode = eq ? eq.code : '';
        const overdue = isOverdue(task.scheduledAt);
        const timeClass = overdue ? 'style="color:var(--color-fault);"' : '';
        return `
          <div class="todo-item">
            <div class="todo-priority" style="background:${overdue ? 'var(--color-fault)' : 'var(--color-primary)'};"></div>
            <div class="flex-1">
              <div style="font-weight:600;">${escapeHtml(eqName)}</div>
              <div class="text-muted" style="font-size:var(--font-xs);">
                ${escapeHtml(eqCode)} · ${escapeHtml(t('dashboard.scheduled'))}${escapeHtml(formatDateTime(task.scheduledAt))}
                ${overdue ? ` <span ${timeClass}>${escapeHtml(t('dashboard.overdueTag'))}</span>` : ''}
              </div>
            </div>
            <a href="#/inspection/${escapeHtml(task.id)}" class="btn btn-primary btn-sm">${escapeHtml(t('dashboard.startInspection'))}</a>
          </div>`;
      })
      .join('');
    listHtml = `<div class="todo-list">${items}</div>`;
  }

  return `
    <div class="dashboard-section">
      <div class="flex items-center justify-between mb-md">
        <h2 class="section-title">${escapeHtml(t('dashboard.todayTasks'))}</h2>
        <a href="#/inspection/scan" class="btn btn-secondary btn-sm">📷 ${escapeHtml(t('nav.scanInspection'))}</a>
      </div>
      ${listHtml}
    </div>
  `;
}

/** 維修技術員區塊：已指派工單 */
async function renderTechnicianSection(user, eqMap) {
  const orders = await WorkOrder.getByAssignee(user.id);
  // 未結案優先顯示
  orders.sort((a, b) => {
    const aOpen = !['closed', 'rejected', 'cancelled'].includes(a.status) ? 0 : 1;
    const bOpen = !['closed', 'rejected', 'cancelled'].includes(b.status) ? 0 : 1;
    if (aOpen !== bOpen) return aOpen - bOpen;
    return new Date(b.createdAt) - new Date(a.createdAt);
  });

  let listHtml;
  if (orders.length === 0) {
    listHtml = Empty.render('🔧', t('dashboard.emptyAssigned'));
  } else {
    const items = orders
      .map((w) => {
        const eq = eqMap.get(w.equipmentId);
        const eqName = eq ? tr(eq, 'name') : t('dashboard.unknownEquipment');
        const remaining = slaService.formatRemaining(w.slaDeadline);
        const overdue = slaService.isOverdue(w.slaDeadline);
        const slaClass = overdue ? 'style="color:var(--color-fault);"' : '';
        return `
          <div class="todo-item">
            <div class="todo-priority" style="background:${overdue ? 'var(--color-fault)' : 'var(--color-warning)'};"></div>
            <div class="flex-1">
              <div style="font-weight:600;">${escapeHtml(tr(w, 'shortDesc') || t('dashboard.untitledWorkOrder'))}</div>
              <div class="text-muted" style="font-size:var(--font-xs); display:flex; gap:var(--space-sm); flex-wrap:wrap;">
                <span>${escapeHtml(eqName)}</span>
                ${Badge.render(w.status, 'workorder')}
                ${Badge.render(w.severity, 'severity')}
                ${remaining ? `<span ${slaClass}>SLA: ${escapeHtml(remaining)}</span>` : ''}
              </div>
            </div>
            <a href="#/workorders/${escapeHtml(w.id)}" class="btn btn-secondary btn-sm">${escapeHtml(t('dashboard.view'))}</a>
          </div>`;
      })
      .join('');
    listHtml = `<div class="todo-list">${items}</div>`;
  }

  return `
    <div class="dashboard-section">
      <div class="flex items-center justify-between mb-md">
        <h2 class="section-title">${escapeHtml(t('dashboard.myWorkOrders'))}</h2>
        <a href="#/workorders" class="btn btn-secondary btn-sm">${escapeHtml(t('dashboard.allWorkOrders'))}</a>
      </div>
      ${listHtml}
    </div>
  `;
}

/** 主管 / 系統管理員區塊：KPI 績效 + 未結案工單 + 智慧洞察 */
async function renderSupervisorSection(user, eqMap) {
  const [openOrders, insights, kpiPerf] = await Promise.all([
    WorkOrder.getAllOpen(),
    reportService.getInsights(),
    reportService.getKpiPerformance(30),
  ]);

  // ---- KPI 績效追蹤 ----
  const kpiHtml = renderKpiSection(kpiPerf);

  // 逾期優先排序
  openOrders.sort((a, b) => {
    const aOver = slaService.isOverdue(a.slaDeadline) ? 0 : 1;
    const bOver = slaService.isOverdue(b.slaDeadline) ? 0 : 1;
    if (aOver !== bOver) return aOver - bOver;
    return new Date(a.slaDeadline) - new Date(b.slaDeadline);
  });

  let orderListHtml;
  if (openOrders.length === 0) {
    orderListHtml = Empty.render('🎉', t('dashboard.emptyOpenOrders'), t('dashboard.createWorkOrder'), '#/workorders/new');
  } else {
    const items = openOrders
      .slice(0, 10) // 儀表板僅顯示前 10 筆
      .map((w) => {
        const eq = eqMap.get(w.equipmentId);
        const eqName = eq ? tr(eq, 'name') : t('dashboard.unknownEquipment');
        const remaining = slaService.formatRemaining(w.slaDeadline);
        const overdue = slaService.isOverdue(w.slaDeadline);
        const slaClass = overdue ? 'style="color:var(--color-fault);"' : '';
        return `
          <div class="todo-item">
            <div class="todo-priority" style="background:${overdue ? 'var(--color-fault)' : 'var(--color-warning)'};"></div>
            <div class="flex-1">
              <div style="font-weight:600;">${escapeHtml(tr(w, 'shortDesc') || t('dashboard.untitledWorkOrder'))}</div>
              <div class="text-muted" style="font-size:var(--font-xs); display:flex; gap:var(--space-sm); flex-wrap:wrap;">
                <span>${escapeHtml(eqName)}</span>
                ${Badge.render(w.status, 'workorder')}
                ${Badge.render(w.severity, 'severity')}
                ${remaining ? `<span ${slaClass}>SLA: ${escapeHtml(remaining)}</span>` : ''}
              </div>
            </div>
            <a href="#/workorders/${escapeHtml(w.id)}" class="btn btn-secondary btn-sm">${escapeHtml(t('dashboard.handle'))}</a>
          </div>`;
      })
      .join('');
    const moreBtn = openOrders.length > 10
      ? `<div class="text-center mt-md"><a href="#/workorders" class="btn btn-secondary btn-sm">${escapeHtml(t('dashboard.viewAllCount', { count: openOrders.length }))}</a></div>`
      : '';
    orderListHtml = `<div class="todo-list">${items}</div>${moreBtn}`;
  }

  // 智慧洞察
  let insightHtml = '';
  if (insights.length > 0) {
    const items = insights
      .map((ins) => {
        const icon = ins.level === 'warning' ? '⚠️' : '💡';
        return `
          <div class="insight-card">
            <div class="insight-icon">${icon}</div>
            <div class="insight-text">
              <strong>${escapeHtml(ins.title)}</strong>
              ${escapeHtml(ins.message)}
            </div>
          </div>`;
      })
      .join('');
    insightHtml = `
      <div class="dashboard-section">
        <h2 class="section-title">${escapeHtml(t('dashboard.insights'))}</h2>
        ${items}
      </div>
    `;
  }

  return `
    ${kpiHtml}
    <div class="dashboard-section">
      <div class="flex items-center justify-between mb-md">
        <h2 class="section-title">${escapeHtml(t('dashboard.kpi.openWorkOrders'))}</h2>
        <a href="#/workorders/new" class="btn btn-primary btn-sm">${escapeHtml(t('dashboard.createWorkOrder'))}</a>
      </div>
      ${orderListHtml}
    </div>
    ${insightHtml}
  `;
}

/**
 * 渲染 KPI 績效追蹤區塊。
 * 顯示加權總分與各項指標的達成率進度條。
 * @param {Object} kpiPerf - reportService.getKpiPerformance() 回傳物件
 * @returns {string}
 */
function renderKpiSection(kpiPerf) {
  if (!kpiPerf || !kpiPerf.items || kpiPerf.items.length === 0) return '';

  const score = kpiPerf.overallScore;
  const scoreColor = score >= 100 ? 'var(--color-normal)' : score >= 80 ? 'var(--color-warning)' : 'var(--color-fault)';

  // 各項 KPI 進度條
  const kpiBars = kpiPerf.items.map((item) => {
    const barColor = item.status === 'met' ? 'var(--color-normal)' : item.status === 'warning' ? 'var(--color-warning)' : 'var(--color-fault)';
    const barWidth = Math.min(item.achievement, 100);
    return `
      <div style="display:flex;align-items:center;gap:0.75rem;margin-bottom:0.5rem;">
        <div style="width:120px;font-size:var(--font-sm);font-weight:500;flex-shrink:0;">${escapeHtml(t('kpi.names.' + item.key))}</div>
        <div style="flex:1;height:20px;background:var(--color-bg);border-radius:6px;overflow:hidden;position:relative;">
          <div style="width:${barWidth}%;height:100%;background:${barColor};border-radius:6px;transition:width 0.3s ease;display:flex;align-items:center;justify-content:flex-end;padding-right:6px;">
            ${barWidth > 20 ? `<span style="color:#fff;font-size:var(--font-xs);font-weight:600;">${item.achievement}%</span>` : ''}
          </div>
          ${barWidth <= 20 ? `<span style="position:absolute;left:${barWidth + 2}%;top:50%;transform:translateY(-50%);font-size:var(--font-xs);color:var(--color-text-secondary);">${item.achievement}%</span>` : ''}
        </div>
        <div style="width:80px;text-align:right;font-size:var(--font-xs);" class="text-muted">
          ${escapeHtml(t('dashboard.kpiSection.target'))} ${item.target}${escapeHtml(item.unit)} · ${escapeHtml(t('dashboard.kpiSection.actual'))} ${item.actual}${escapeHtml(item.unit)}
        </div>
      </div>
    `;
  }).join('');

  return `
    <div class="dashboard-section">
      <div class="flex items-center justify-between mb-md">
        <h2 class="section-title">${escapeHtml(t('dashboard.kpiSection.title'))}</h2>
        <a href="#/settings/kpi" class="btn btn-secondary btn-sm">${escapeHtml(t('dashboard.kpiSection.setTargets'))}</a>
      </div>
      <div class="flex items-center gap-lg mb-md flex-wrap">
        <div style="text-align:center;">
          <div style="font-size:2rem;font-weight:700;color:${scoreColor};">${score}<span style="font-size:0.9rem;">${escapeHtml(t('dashboard.kpiSection.scoreUnit'))}</span></div>
          <div class="text-muted" style="font-size:var(--font-xs);">${escapeHtml(t('dashboard.kpiSection.weightedScore'))}</div>
        </div>
        <div style="flex:1;min-width:200px;">
          ${kpiBars}
        </div>
      </div>
    </div>
  `;
}

/** 掛載儀表板行為 */
export function mount(_params) {
  Layout.mount();
}

export default { render, mount };
