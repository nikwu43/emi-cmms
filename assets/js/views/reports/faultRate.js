// ===== 故障率追蹤分析視圖 =====
// 依設備、區域、時間維度統計故障次數、異常率與 MTBF，
// 並顯示故障類型分布排行榜。供主管制定維修策略。
// 對應路由：/reports/fault-rate

import * as Layout from '../../components/layout.js';
import * as Table from '../../components/table.js';
import * as Empty from '../../components/emptyState.js';
import * as Badge from '../../components/statusBadge.js';
import * as reportService from '../../services/reportService.js';
import { t } from '../../core/i18n.js';
import { escapeHtml , tr} from '../../core/utils.js';

// 模組層級暫存
let _selectedDays = 30;

/** 統計區間天數選項（標籤於 render 時透過 t() 產生，確保 i18n 已就緒） */
const PERIOD_DAYS = [7, 30, 90];

/**
 * 渲染故障率追蹤分析頁。
 * @returns {Promise<string>}
 */
export async function render() {
  const [equipmentData, faultTypeData] = await Promise.all([
    reportService.getFaultRateAnalysis(_selectedDays),
    reportService.getFaultTypeStatistics(_selectedDays),
  ]);

  // ---- 統計摘要卡片 ----
  const totalWO = equipmentData.reduce((s, e) => s + e.workOrderCount, 0);
  const avgExceptionRate = equipmentData.length > 0
    ? Math.round(equipmentData.reduce((s, e) => s + e.exceptionRate, 0) / equipmentData.length)
    : 0;
  const highRiskEquipment = equipmentData.filter((e) => e.exceptionRate > 30 || e.workOrderCount >= 3).length;

  const summaryHtml = `
    <div class="stats-grid mb-lg">
      <div class="stat-card">
        <div class="stat-value">${totalWO}</div>
        <div class="stat-label">${escapeHtml(t('reports.faultRate.totalWO'))}</div>
        <div class="stat-sub">${escapeHtml(t('reports.lastNDays', { n: _selectedDays }))}</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${avgExceptionRate}%</div>
        <div class="stat-label">${escapeHtml(t('reports.faultRate.avgExceptionRate'))}</div>
        <div class="stat-sub">${escapeHtml(t('reports.faultRate.equipmentCount', { n: equipmentData.length }))}</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${highRiskEquipment}</div>
        <div class="stat-label">${escapeHtml(t('reports.faultRate.highRisk'))}</div>
        <div class="stat-sub">${escapeHtml(t('reports.faultRate.highRiskSub'))}</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${faultTypeData.length}</div>
        <div class="stat-label">${escapeHtml(t('reports.faultRate.faultTypeKinds'))}</div>
        <div class="stat-sub">${escapeHtml(t('reports.lastNDays', { n: _selectedDays }))}</div>
      </div>
    </div>
  `;

  // ---- 故障類型分布 ----
  const faultTypeHtml = faultTypeData.length === 0
    ? Empty.render('📊', t('reports.faultRate.noFaultTypeData', { n: _selectedDays }))
    : renderFaultTypeChart(faultTypeData);

  // ---- 設備故障率排行表 ----
  const rankedData = equipmentData.map((item, idx) => ({ ...item, _rank: idx + 1 }));
  const tableHtml = equipmentData.length === 0
    ? Empty.render('📊', t('reports.faultRate.noFaultRecords', { n: _selectedDays }))
    : Table.render({
        columns: [
          {
            key: '_rank',
            label: '#',
            width: '40px',
            render: (v) => `<strong>${v}</strong>`,
          },
          {
            key: 'equipmentName',
            label: t('nav.equipment'),
            render: (v, row) =>
              `<a href="#/equipment/${escapeHtml(row.equipmentId)}"><strong>${escapeHtml(v || t('common.unnamed'))}</strong></a>` +
              `<div class="text-muted" style="font-size:var(--font-xs);">${escapeHtml(row.equipmentCode || '')} · ${escapeHtml(row.area)}</div>`,
          },
          {
            key: 'status',
            label: t('common.status'),
            width: '80px',
            render: (v) => Badge.render(v, 'equipment'),
          },
          {
            key: 'workOrderCount',
            label: t('reports.equipment.workOrderCount'),
            width: '80px',
            render: (v) => `<strong style="color:${v >= 3 ? 'var(--color-fault)' : 'inherit'};">${v}</strong>`,
          },
          {
            key: 'exceptionRate',
            label: t('reports.equipment.exceptionRate'),
            width: '100px',
            render: (v) => {
              const color = v > 30 ? 'var(--color-fault)' : v > 0 ? 'var(--color-warning)' : 'var(--color-normal)';
              return `<div style="display:flex;align-items:center;gap:0.5rem;">` +
                `<div style="width:60px;height:8px;background:var(--color-border);border-radius:4px;overflow:hidden;">` +
                `<div style="width:${v}%;height:100%;background:${color};"></div></div>` +
                `<span style="color:${color};font-weight:600;">${v}%</span></div>`;
            },
          },
          {
            key: 'mtbfDays',
            label: t('reports.faultRate.colMtbf'),
            width: '100px',
            render: (v) => v > 0 ? escapeHtml(String(v)) : '<span class="text-muted">-</span>',
          },
          {
            key: 'faultTypeDist',
            label: t('reports.faultRate.faultTypeDist'),
            render: (v) => {
              const entries = Object.entries(v || {});
              if (entries.length === 0) return '<span class="text-muted">-</span>';
              return entries
                .sort((a, b) => b[1] - a[1])
                .slice(0, 3)
                .map(([type, count]) => `<span class="badge badge-warning" style="margin-right:4px;">${escapeHtml(type)} ×${count}</span>`)
                .join('');
            },
          },
        ],
        rows: rankedData,
      });

  // ---- 區間選擇器 ----
  const periodOptions = PERIOD_DAYS.map(
    (days) => `<option value="${days}" ${days === _selectedDays ? 'selected' : ''}>${escapeHtml(t('reports.lastNDays', { n: days }))}</option>`
  ).join('');

  const content = `
    <div class="flex items-center justify-between mb-lg flex-wrap gap-sm">
      <div>
        <h2 class="page-title" style="margin-bottom:0.25rem;">${escapeHtml(t('reports.faultRate.title'))}</h2>
        <p class="text-muted" style="margin:0;">${escapeHtml(t('reports.faultRate.subtitle'))}</p>
      </div>
      <div class="flex items-center gap-sm">
        <label class="form-label" style="margin:0;">${escapeHtml(t('reports.periodLabel'))}</label>
        <select id="fr-period" class="form-select" style="width:auto;">${periodOptions}</select>
      </div>
    </div>

    ${summaryHtml}

    <div class="card mb-lg">
      <h3 class="card-title">${escapeHtml(t('reports.faultRate.faultTypeDist'))}</h3>
      ${faultTypeHtml}
    </div>

    <div class="card">
      <h3 class="card-title">${escapeHtml(t('reports.faultRate.ranking'))}</h3>
      ${tableHtml}
    </div>
  `;

  return Layout.wrap(content, t('reports.faultRate.title'));
}

/**
 * 渲染故障類型分布圖（水平條形圖）。
 * @param {Array<{type:string, count:number, percentage:number}>} data
 * @returns {string}
 */
function renderFaultTypeChart(data) {
  const maxCount = Math.max(...data.map((d) => d.count), 1);
  const colors = ['#ef4444', '#f59e0b', '#3b82f6', '#22c55e', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16'];

  const bars = data
    .map((d, i) => {
      const width = Math.round((d.count / maxCount) * 100);
      const color = colors[i % colors.length];
      return `
        <div style="display:flex;align-items:center;gap:0.75rem;margin-bottom:0.75rem;">
          <div style="width:100px;text-align:right;font-size:var(--font-sm);font-weight:500;">${escapeHtml(d.type)}</div>
          <div style="flex:1;height:28px;background:var(--color-bg);border-radius:6px;overflow:hidden;position:relative;">
            <div style="width:${width}%;height:100%;background:${color};border-radius:6px;display:flex;align-items:center;padding-left:8px;transition:width 0.3s ease;">
              ${width > 15 ? `<span style="color:#fff;font-size:var(--font-xs);font-weight:600;">${d.count}（${d.percentage}%）</span>` : ''}
            </div>
            ${width <= 15 ? `<span style="position:absolute;left:${width + 2}%;top:50%;transform:translateY(-50%);font-size:var(--font-xs);color:var(--color-text-secondary);">${d.count}（${d.percentage}%）</span>` : ''}
          </div>
        </div>
      `;
    })
    .join('');

  return `<div style="padding:var(--space-sm) 0;">${bars}</div>`;
}

/** 掛載事件 */
export function mount() {
  Layout.mount();
  Table.bindRowClicks();

  const periodSelect = document.getElementById('fr-period');
  if (periodSelect) {
    periodSelect.addEventListener('change', async (e) => {
      _selectedDays = Number(e.target.value);
      await refresh();
    });
  }
}

/** 重新渲染頁面 */
async function refresh() {
  const html = await render();
  const app = document.getElementById('app');
  if (app) {
    app.innerHTML = html;
    mount();
  }
}
