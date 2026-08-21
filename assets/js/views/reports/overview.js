// ===== 報表總覽儀表板視圖 =====
// 彙整設備、巡檢、工單、保養等關鍵指標，以 KPI 卡片、圖表與洞察提示呈現。
// 支援日期區間篩選（7/30/90 天），影響完成率與趨勢圖。
// 對應路由：/reports

import * as Layout from '../../components/layout.js';
import * as Chart from '../../components/chart.js';
import * as Empty from '../../components/emptyState.js';
import * as Report from '../../services/reportService.js';
import * as WorkOrder from '../../models/workOrder.js';
import * as Record from '../../models/inspectionRecord.js';
import {
  escapeHtml,
  equipmentStatusMap,
  workOrderStatusMap,
} from '../../core/utils.js';
import { t } from '../../core/i18n.js';

/** 取得狀態的當前語系文字（未知鍵值則回傳原始值） */
function statusLabel(map, key) {
  return map[key] != null ? t(`status.${key}`) : key;
}

// 狀態對應的圖表配色
const STATUS_COLORS = {
  normal: '#22c55e',
  warning: '#f59e0b',
  fault: '#ef4444',
  maintenance: '#3b82f6',
  scrap: '#9ca3af',
};
const WORKORDER_COLORS = {
  open: '#ef4444',
  assigned: '#f59e0b',
  in_progress: '#3b82f6',
  resolved: '#10b981',
  verified: '#6366f1',
  closed: '#9ca3af',
  rejected: '#dc2626',
};

// 暫存圖表所需資料（render 階段計算，mount 階段繪圖）
let _chartData = null;
// 目前選擇的區間天數
let _days = 7;

/**
 * 計算近 N 天每日巡檢完成率趨勢。
 * @param {Array} records - 所有巡檢記錄
 * @param {number} days - 區間天數
 * @returns {{labels:string[], values:number[]}}
 */
function buildDailyCompletion(records, days) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const labels = [];
  const values = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const dayRecords = records.filter((r) => (r.scheduledAt || '').slice(0, 10) === key);
    const total = dayRecords.length;
    const done = dayRecords.filter((r) => r.status === 'done' || r.status === 'exception').length;
    const rate = total > 0 ? Math.round((done / total) * 100) : 0;
    labels.push(`${d.getMonth() + 1}/${d.getDate()}`);
    values.push(rate);
  }
  return { labels, values };
}

/**
 * 渲染報表總覽頁面。
 * @returns {Promise<string>} 完整頁面 HTML
 */
export async function render() {
  // 平行載入所有聚合資料
  const [overview, exceptionDist, insights, efficiency, completionStats, allRecords, allWorkOrders] =
    await Promise.all([
      Report.getOverview(),
      Report.getExceptionDistribution(),
      Report.getInsights(),
      WorkOrder.getEfficiencyStats(),
      Record.getCompletionStats(_days),
      Record.list(),
      WorkOrder.list(),
    ]);

  // ---- KPI 卡片 ----
  const kpiCards = `
    <div class="dashboard-grid">
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(t('reports.overview.totalEquipment'))}</div>
        <div class="kpi-value">${overview.totalEquipment}</div>
        <div class="kpi-sub">${escapeHtml(t('reports.overview.totalEquipmentSub'))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(t('reports.overview.completionRate', { days: _days }))}</div>
        <div class="kpi-value">${completionStats.rate}%</div>
        <div class="kpi-sub">${escapeHtml(t('reports.overview.completedOf', { done: completionStats.done, total: completionStats.total }))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(t('reports.overview.openWorkOrders'))}</div>
        <div class="kpi-value">${efficiency.open}</div>
        <div class="kpi-sub">${escapeHtml(t('reports.overview.overdueCount', { n: efficiency.overdue }))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(t('reports.overview.avgDuration'))}</div>
        <div class="kpi-value">${efficiency.avgDuration || 0}<span style="font-size:var(--font-lg);"> ${escapeHtml(t('common.hoursUnit'))}</span></div>
        <div class="kpi-sub">${escapeHtml(t('reports.overview.closeRate', { rate: efficiency.closeRate }))}</div>
      </div>
    </div>
  `;

  // ---- 圖表資料計算 ----
  // 設備狀態分布
  const statusEntries = Object.entries(overview.equipmentByStatus || {});
  const equipmentStatusData = {
    labels: statusEntries.map(([k]) => statusLabel(equipmentStatusMap, k)),
    values: statusEntries.map(([, v]) => v),
    colors: statusEntries.map(([k]) => STATUS_COLORS[k] || '#9ca3af'),
  };

  // 異常分布
  const exceptionData = {
    labels: exceptionDist.map((d) => d.type),
    values: exceptionDist.map((d) => d.count),
  };

  // 工單狀態分布
  const woStatusCount = {};
  for (const w of allWorkOrders) {
    const s = w.status || 'unknown';
    woStatusCount[s] = (woStatusCount[s] || 0) + 1;
  }
  const woStatusEntries = Object.entries(woStatusCount);
  const workorderStatusData = {
    labels: woStatusEntries.map(([k]) => statusLabel(workOrderStatusMap, k)),
    values: woStatusEntries.map(([, v]) => v),
    colors: woStatusEntries.map(([k]) => WORKORDER_COLORS[k] || '#9ca3af'),
  };

  // 完成率趨勢
  const completionTrend = buildDailyCompletion(allRecords, _days);

  // 暫存供 mount 繪圖
  _chartData = { equipmentStatusData, exceptionData, workorderStatusData, completionTrend };

  // ---- 洞察提示卡片 ----
  const insightsHtml = insights.length
    ? insights
        .map((ins) => {
          const icon = ins.level === 'warning' ? '⚠️' : 'ℹ️';
          return `
        <div class="insight-card">
          <div class="insight-icon">${icon}</div>
          <div class="insight-text">
            <strong>${escapeHtml(ins.title || '')}</strong>
            ${escapeHtml(ins.message || '')}
          </div>
        </div>`;
        })
        .join('')
    : Empty.render('✅', t('reports.overview.noInsights'));

  // ---- 區間篩選列 ----
  const rangeOptions = [7, 30, 90]
    .map((d) => `<option value="${d}" ${_days === d ? 'selected' : ''}>${escapeHtml(t('reports.lastNDays', { n: d }))}</option>`)
    .join('');

  const filterHtml = `
    <div class="filter-bar">
      <label class="form-label" style="margin:0;">${escapeHtml(t('reports.periodLabel'))}</label>
      <select id="report-range" class="form-select">
        ${rangeOptions}
      </select>
      <a href="#/reports/equipment" class="btn btn-secondary btn-sm" style="margin-left:auto;">🔍 ${escapeHtml(t('reports.equipment.title'))}</a>
      <a href="#/reports/fault-rate" class="btn btn-secondary btn-sm">📊 ${escapeHtml(t('nav.faultRate'))}</a>
    </div>
  `;

  const content = `
    <h2 class="page-title">${escapeHtml(t('reports.overview.title'))}</h2>
    ${filterHtml}
    ${kpiCards}

    <div class="grid grid-2">
      <div class="report-chart-wrap">
        <canvas id="chart-completion-trend"></canvas>
      </div>
      <div class="report-chart-wrap">
        <canvas id="chart-equipment-status"></canvas>
      </div>
      <div class="report-chart-wrap">
        <canvas id="chart-exception"></canvas>
      </div>
      <div class="report-chart-wrap">
        <canvas id="chart-workorder-status"></canvas>
      </div>
    </div>

    <div class="card mt-lg">
      <h3 class="section-title">${escapeHtml(t('reports.overview.insights'))}</h3>
      ${insightsHtml}
    </div>
  `;

  return Layout.wrap(content, t('reports.overview.title'));
}

/**
 * 掛載頁面事件：繪製圖表、綁定區間篩選。
 */
export function mount() {
  Layout.mount();

  if (!_chartData) return;
  const { equipmentStatusData, exceptionData, workorderStatusData, completionTrend } = _chartData;

  // 1. 巡檢完成率趨勢（長條圖）
  Chart.renderBar(
    'chart-completion-trend',
    { labels: completionTrend.labels, values: completionTrend.values, colors: ['#2563eb'] },
    {
      title: t('reports.overview.chartCompletionTrend', { days: _days }),
      height: 300,
      valueFormatter: (v) => `${v}%`,
    }
  );

  // 2. 設備狀態分布（環圈圖）
  Chart.renderDonut(
    'chart-equipment-status',
    equipmentStatusData,
    { title: t('reports.overview.chartEquipmentStatus'), height: 300, centerLabel: t('nav.equipment') }
  );

  // 3. 異常分布（長條圖）
  Chart.renderBar(
    'chart-exception',
    exceptionData,
    { title: t('reports.overview.chartException'), height: 300 }
  );

  // 4. 工單狀態分布（長條圖）
  Chart.renderBar(
    'chart-workorder-status',
    workorderStatusData,
    { title: t('reports.overview.chartWorkOrderStatus'), height: 300 }
  );

  // 區間篩選變更 → 重新載入
  const rangeSelect = document.getElementById('report-range');
  if (rangeSelect) {
    rangeSelect.addEventListener('change', () => {
      _days = Number(rangeSelect.value) || 7;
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
