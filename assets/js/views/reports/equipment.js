// ===== 設備深度分析視圖 =====
// 選擇單一設備後，展示其異常率、巡檢/工單統計、巡檢結果趨勢圖與歷史紀錄。
// 對應路由：/reports/equipment 與 /reports/equipment/:id

import * as Layout from '../../components/layout.js';
import * as Chart from '../../components/chart.js';
import * as Table from '../../components/table.js';
import * as Badge from '../../components/statusBadge.js';
import * as Empty from '../../components/emptyState.js';
import * as Equipment from '../../models/equipment.js';
import * as User from '../../models/user.js';
import * as Report from '../../services/reportService.js';
import { t } from '../../core/i18n.js';
import { formatDateTime, escapeHtml , tr} from '../../core/utils.js';

// 暫存選擇的設備 ID 與圖表資料
let _eqId = null;
let _chartData = null;

/** 將記錄狀態轉為通過/異常標籤 */
function passFailLabel(status) {
  if (status === 'done') return `<span class="badge badge-done">${escapeHtml(t('reports.equipment.pass'))}</span>`;
  if (status === 'exception') return `<span class="badge badge-fault">${escapeHtml(t('reports.equipment.fail'))}</span>`;
  if (status === 'skipped') return `<span class="badge badge-skipped">${escapeHtml(t('reports.equipment.skipped'))}</span>`;
  return `<span class="badge badge-pending">${escapeHtml(t('reports.equipment.pending'))}</span>`;
}

/**
 * 依日期彙整巡檢結果，供折線圖呈現合格/異常趨勢。
 * @param {Array} records - 巡檢記錄
 * @returns {{labels:string[], pass:number[], fail:number[]}}
 */
function buildResultTrend(records) {
  // 依排程日期分組
  const byDate = {};
  for (const r of records) {
    const key = (r.scheduledAt || '').slice(0, 10);
    if (!key) continue;
    if (!byDate[key]) byDate[key] = { pass: 0, fail: 0 };
    if (r.status === 'done') byDate[key].pass++;
    else if (r.status === 'exception') byDate[key].fail++;
  }
  const keys = Object.keys(byDate).sort();
  return {
    labels: keys.map((k) => k.slice(5)), // MM-DD
    pass: keys.map((k) => byDate[k].pass),
    fail: keys.map((k) => byDate[k].fail),
  };
}

/**
 * 渲染設備分析頁面。
 * @param {Object} [params] - 路由參數；含 id 時預選該設備
 * @returns {Promise<string>} 完整頁面 HTML
 */
export async function render(params = {}) {
  // 若路由明確指定設備 ID，則以此為準；否則沿用上次選擇
  if (params && params.id) _eqId = params.id;

  const equipmentList = await Equipment.list();

  // 設備下拉選單
  const optionsHtml = equipmentList
    .map(
      (eq) =>
        `<option value="${escapeHtml(eq.id)}" ${eq.id === _eqId ? 'selected' : ''}>${escapeHtml(tr(eq, 'name') || eq.code || eq.id)}${eq.code ? ' (' + eq.code + ')' : ''}</option>`
    )
    .join('');

  const selectorHtml = `
    <div class="filter-bar">
      <label class="form-label" style="margin:0;">${escapeHtml(t('reports.equipment.selectLabel'))}</label>
      <select id="equipment-select" class="form-select" style="min-width:280px;">
        <option value="">${escapeHtml(t('reports.equipment.selectPlaceholder'))}</option>
        ${optionsHtml}
      </select>
      <a href="#/reports" class="btn btn-secondary btn-sm" style="margin-left:auto;">← ${escapeHtml(t('reports.backToOverview'))}</a>
    </div>
  `;

  // 尚未選擇設備 → 顯示提示
  if (!_eqId) {
    const empty = Empty.render('🔎', t('reports.equipment.emptyHint'));
    return Layout.wrap(`<h2 class="page-title">${escapeHtml(t('reports.equipment.title'))}</h2>${selectorHtml}${empty}`, t('reports.equipment.title'));
  }

  // 取得分析資料與使用者對照表
  const [analysis, users] = await Promise.all([
    Report.getEquipmentAnalysis(_eqId),
    User.list(),
  ]);
  const userMap = {};
  for (const u of users) userMap[u.id] = u.name || u.employeeId || t('common.unknown');

  const equipment = equipmentList.find((e) => e.id === _eqId);
  const eqName = equipment ? tr(equipment, 'name') || equipment.code : t('common.unknownEquipment');

  const { records, workOrders, exceptionRate } = analysis;

  // ---- KPI 卡片 ----
  const kpiCards = `
    <div class="dashboard-grid">
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(t('reports.equipment.exceptionRate'))}</div>
        <div class="kpi-value">${exceptionRate}%</div>
        <div class="kpi-sub">${escapeHtml(t('reports.equipment.exceptionOf', { n: records.filter((r) => r.status === 'exception').length, total: records.length }))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(t('reports.equipment.inspectionCount'))}</div>
        <div class="kpi-value">${records.length}</div>
        <div class="kpi-sub">${escapeHtml(t('reports.equipment.inspectionCountSub'))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(t('reports.equipment.workOrderCount'))}</div>
        <div class="kpi-value">${workOrders.length}</div>
        <div class="kpi-sub">${escapeHtml(t('reports.equipment.openCount', { n: workOrders.filter((w) => !['closed', 'rejected'].includes(w.status)).length }))}</div>
      </div>
    </div>
  `;

  // ---- 巡檢結果趨勢折線圖 ----
  const trend = buildResultTrend(records);
  _chartData = { trend };

  // ---- 近期巡檢記錄表格 ----
  const recentRecords = records
    .slice()
    .sort((a, b) => new Date(b.scheduledAt || 0) - new Date(a.scheduledAt || 0))
    .slice(0, 10);
  const recordColumns = [
    { key: 'scheduledAt', label: t('reports.equipment.colScheduled'), render: (v) => (v ? formatDateTime(v) : '-') },
    { key: 'executedAt', label: t('reports.equipment.colExecuted'), render: (v) => (v ? formatDateTime(v) : `<span class="text-muted">${escapeHtml(t('reports.equipment.notExecuted'))}</span>`) },
    { key: 'status', label: t('reports.equipment.colResult'), render: (v) => passFailLabel(v) },
    { key: 'inspectorId', label: t('reports.equipment.colInspector'), render: (v) => escapeHtml(userMap[v] || '-') },
  ];
  const recordsTableHtml = recentRecords.length
    ? Table.render({ columns: recordColumns, rows: recentRecords })
    : Empty.render('🗂', t('reports.equipment.noRecords'));

  // ---- 工單歷史表格 ----
  const recentWorkOrders = workOrders
    .slice()
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    .slice(0, 10);
  const woColumns = [
    { key: 'createdAt', label: t('reports.equipment.colCreated'), render: (v) => (v ? formatDateTime(v) : '-') },
    { key: 'faultType', label: t('reports.faultType'), render: (v) => escapeHtml(v || t('common.uncategorized')) },
    { key: 'severity', label: t('reports.equipment.colSeverity'), render: (v) => Badge.render(v, 'severity') },
    { key: 'status', label: t('common.status'), render: (v) => Badge.render(v, 'workorder') },
  ];
  const woTableHtml = recentWorkOrders.length
    ? Table.render({
        columns: woColumns,
        rows: recentWorkOrders,
        onRowClick: (row) => {
          location.hash = `#/workorders/${row.id}`;
        },
      })
    : Empty.render('🔧', t('reports.equipment.noWorkOrders'));

  const content = `
    <h2 class="page-title">${escapeHtml(t('reports.equipment.title'))}</h2>
    ${selectorHtml}

    <div class="card mb-lg">
      <div class="card-header">
        <h3 class="card-title">${escapeHtml(eqName)}</h3>
        ${equipment ? Badge.render(equipment.status, 'equipment') : ''}
      </div>
      ${kpiCards}
    </div>

    <div class="report-chart-wrap mb-lg">
      <canvas id="chart-result-trend"></canvas>
    </div>

    <div class="grid grid-2">
      <div class="card">
        <h3 class="section-title">${escapeHtml(t('reports.equipment.recentRecords'))}</h3>
        ${recordsTableHtml}
      </div>
      <div class="card">
        <h3 class="section-title">${escapeHtml(t('reports.equipment.workOrderHistory'))}</h3>
        ${woTableHtml}
      </div>
    </div>
  `;

  return Layout.wrap(content, t('reports.equipment.title'));
}

/**
 * 掛載頁面事件：繪製趨勢圖、綁定設備選擇器。
 */
export function mount() {
  Layout.mount();

  // 綁定工單歷史表格列點擊
  Table.bindRowClicks();

  // 繪製巡檢結果趨勢折線圖
  if (_chartData && _chartData.trend) {
    const { labels, pass, fail } = _chartData.trend;
    if (labels.length > 0) {
      Chart.renderLine(
        'chart-result-trend',
        {
          labels,
          datasets: [
            { label: t('reports.equipment.pass'), values: pass, color: '#22c55e' },
            { label: t('reports.equipment.fail'), values: fail, color: '#ef4444' },
          ],
        },
        { title: t('reports.equipment.chartTrend'), height: 300 }
      );
    }
  }

  // 設備選擇器變更 → 更新分析對象
  const select = document.getElementById('equipment-select');
  if (select) {
    select.addEventListener('change', () => {
      _eqId = select.value || null;
      refresh();
    });
  }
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
