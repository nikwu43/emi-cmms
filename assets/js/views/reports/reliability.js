// ===== 可靠度報告（MTBF / MTTR / 停機 / RCA / PM 合規）=====
// 對應路由：/reports/reliability
import * as Layout from '../../components/layout.js';
import * as Table from '../../components/table.js';
import * as Empty from '../../components/emptyState.js';
import * as reportService from '../../services/reportService.js';
import { escapeHtml, tr } from '../../core/utils.js';
import { t } from '../../core/i18n.js';

export async function render() {
  const [rel, pm] = await Promise.all([
    reportService.getReliabilityStats(90),
    reportService.getPmCompliance(90),
  ]);

  const kpiCards = `
    <div class="kpi-row" style="display:flex;gap:var(--space-md);flex-wrap:wrap;margin-bottom:var(--space-lg);">
      ${kpi(rel.mtbfOverall != null ? rel.mtbfOverall + ' ' + t('reliability.daysUnit') : '-', t('reliability.mtbf'))}
      ${kpi(rel.mttrOverall != null ? rel.mttrOverall + ' ' + t('reliability.hoursUnit') : '-', t('reliability.mttr'))}
      ${kpi(rel.totalDowntimeHours + ' ' + t('reliability.hoursUnit'), t('reliability.downtime'))}
      ${kpi(rel.resolvedCount, t('reliability.resolvedCount'))}
      ${kpi(rel.rcaCoverage + '%', t('reliability.rcaCoverage'))}
      ${kpi(pm.pmComplianceRate != null ? pm.pmComplianceRate + '%' : '-', t('reliability.pmCompliance'))}
    </div>`;

  const byEqHtml = rel.byEquipment.length
    ? `<div class="card"><h3 class="card-title">${escapeHtml(t('reliability.byEquipment'))}</h3>
        ${Table.render({ columns: [
          { key: 'equipmentName', label: t('nav.equipment'), render: (v) => `<strong>${escapeHtml(v)}</strong>` },
          { key: 'workOrderCount', label: t('reliability.woCount') },
          { key: 'mtbf', label: t('reliability.mtbf'), render: (v) => escapeHtml(v != null ? v + ' ' + t('reliability.daysUnit') : '-') },
          { key: 'mttr', label: t('reliability.mttr'), render: (v) => escapeHtml(v != null ? v + ' ' + t('reliability.hoursUnit') : '-') },
        ], rows: rel.byEquipment })}
      </div>`
    : Empty.render('📊', t('reliability.noData'));

  const pmHtml = pm.pmExecuted > 0
    ? `<div class="card"><h3 class="card-title">${escapeHtml(t('reliability.pmHistory'))}</h3>
        ${Table.render({ columns: [
          { key: 'name', label: t('maintenance.field.planName'), render: (v, row) => escapeHtml(tr(row, 'name')) },
          { key: 'lastExecutedAt', label: t('reliability.lastExecuted'), render: (v) => escapeHtml(v ? v.slice(0, 10) : '-') },
          { key: 'nextDueAt', label: t('reliability.nextDue'), render: (v) => escapeHtml(v ? v.slice(0, 10) : '-') },
          { key: 'ok', label: t('reliability.compliant'), render: (v) => (v ? `<span class="badge-normal">${escapeHtml(t('common.yes'))}</span>` : `<span class="badge-fault">${escapeHtml(t('common.no'))}</span>`) },
        ], rows: pm.history })}
      </div>`
    : '';

  const content = `
    ${kpiCards}
    ${byEqHtml}
    ${pmHtml}
    <div class="card" style="margin-top:var(--space-md);">
      <h3 class="card-title">${escapeHtml(t('reliability.pmSummary'))}</h3>
      <p class="text-muted" style="font-size:var(--font-sm);">
        ${escapeHtml(t('reliability.pmSummaryText', { done: pm.pmExecuted, ok: pm.pmCompliant, overdue: pm.pmOverdue }))}
      </p>
      <p class="text-muted" style="font-size:var(--font-sm);">
        ${escapeHtml(t('reliability.inspectionSummaryText', { total: pm.inspectionTotal, ok: pm.inspectionCompliant }))}
      </p>
    </div>
  `;
  return Layout.wrap(content, t('nav.reliability'));
}

function kpi(value, label) {
  return `
    <div class="kpi-card" style="flex:1;min-width:140px;">
      <div class="kpi-label">${escapeHtml(label)}</div>
      <div class="kpi-value" style="font-size:1.5rem;">${escapeHtml(String(value))}</div>
    </div>`;
}

export function mount() { Layout.mount(); }

export default { render, mount };
