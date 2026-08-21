// ===== KPI 目標指標管理視圖 =====
// 管理各項關鍵績效指標的目標值、權重與啟停狀態。
// 同時顯示當前實際績效與達成率，供主管即時掌握目標達成狀況。
// 對應路由：/settings/kpi

import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Empty from '../../components/emptyState.js';
import * as Kpi from '../../models/kpi.js';
import * as reportService from '../../services/reportService.js';
import { getCurrentUser } from '../../core/store.js';
import { t } from '../../core/i18n.js';
import { escapeHtml } from '../../core/utils.js';

// 模組層級暫存
let _kpiList = [];
let _performance = null;
let _editMode = false;

/** 權限檢查：僅管理員/主管可存取 */
function requireAccess() {
  const user = getCurrentUser();
  return user?.role === 'admin' || user?.role === 'supervisor';
}

/**
 * 渲染 KPI 管理頁面。
 * @returns {Promise<string>}
 */
export async function render() {
  if (!requireAccess()) {
    const denied = Empty.render('🚫', t('settings.noPermission'), t('settings.backHome'), '#/dashboard');
    return Layout.wrap(denied, t('settings.kpi.title'));
  }

  // 載入 KPI 設定與績效
  const [kpiList, perf] = await Promise.all([
    Kpi.list(),
    reportService.getKpiPerformance(30),
  ]);
  _kpiList = kpiList;
  _performance = perf;

  // ---- 總覽分數卡片 ----
  const scoreColor = perf.overallScore >= 100
    ? 'var(--color-normal)'
    : perf.overallScore >= 80
      ? 'var(--color-warning)'
      : 'var(--color-fault)';

  const overviewHtml = `
    <div class="stats-grid mb-lg">
      <div class="stat-card" style="grid-column:span 2;">
        <div class="stat-value" style="font-size:2.5rem;color:${scoreColor};">${perf.overallScore}<span style="font-size:1rem;">${escapeHtml(t('settings.kpi.scoreUnit'))}</span></div>
        <div class="stat-label">${escapeHtml(t('settings.kpi.weightedScore'))}</div>
        <div class="stat-sub">${escapeHtml(t('settings.kpi.last30Sub'))}</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${perf.items.filter((i) => i.status === 'met').length}</div>
        <div class="stat-label">${escapeHtml(t('settings.kpi.met'))}</div>
        <div class="stat-sub" style="color:var(--color-normal);">${escapeHtml(t('settings.kpi.metSub'))}</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${perf.items.filter((i) => i.status !== 'met').length}</div>
        <div class="stat-label">${escapeHtml(t('settings.kpi.unmet'))}</div>
        <div class="stat-sub" style="color:var(--color-fault);">${escapeHtml(t('settings.kpi.unmetSub'))}</div>
      </div>
    </div>
  `;

  // ---- KPI 列表 ----
  const listHtml = _kpiList.length === 0
    ? Empty.render('📊', t('settings.kpi.empty'))
    : renderKpiTable();

  const content = `
    <div class="flex items-center justify-between mb-lg flex-wrap gap-sm">
      <div>
        <h2 class="page-title" style="margin-bottom:0.25rem;">${escapeHtml(t('settings.kpi.title'))}</h2>
        <p class="text-muted" style="margin:0;">${escapeHtml(t('settings.kpi.subtitle'))}</p>
      </div>
      <div class="flex gap-sm">
        ${_editMode
          ? `<button class="btn btn-primary" id="btn-save-kpi">💾 ${escapeHtml(t('settings.kpi.saveBtn'))}</button>
             <button class="btn btn-secondary" id="btn-cancel-kpi">${escapeHtml(t('common.cancel'))}</button>`
          : `<button class="btn btn-primary" id="btn-edit-kpi">✏️ ${escapeHtml(t('settings.kpi.editBtn'))}</button>`
        }
      </div>
    </div>

    ${overviewHtml}
    ${listHtml}
  `;

  return Layout.wrap(content, t('settings.kpi.title'));
}

/**
 * 渲染 KPI 表格。
 * @returns {string}
 */
function renderKpiTable() {
  // 建立實際值對照表
  const perfMap = new Map(_performance.items.map((i) => [i.id, i]));

  const rows = _kpiList.map((kpi) => {
    const perf = perfMap.get(kpi.id);
    const actual = perf?.actual ?? 0;
    const achievement = perf?.achievement ?? 0;
    const status = perf?.status ?? 'warning';

    const statusBadge = {
      met: `<span class="badge badge-closed" style="background:#dcfce7;color:#166534;">${escapeHtml(t('settings.kpi.met'))}</span>`,
      warning: `<span class="badge badge-warning">${escapeHtml(t('settings.kpi.statusWarning'))}</span>`,
      danger: `<span class="badge badge-fault" style="background:#fee2e2;color:#991b1b;">${escapeHtml(t('settings.kpi.unmet'))}</span>`,
    }[status];

    const barColor = status === 'met' ? 'var(--color-normal)' : status === 'warning' ? 'var(--color-warning)' : 'var(--color-fault)';
    const barWidth = Math.min(achievement, 100);

    if (_editMode) {
      return `
        <tr data-kpi-id="${escapeHtml(kpi.id)}">
          <td>
            <strong>${escapeHtml(t('kpi.names.' + kpi.key))}</strong>
            <div class="text-muted" style="font-size:var(--font-xs);">${escapeHtml(kpi.key)}</div>
          </td>
          <td>
            <select class="form-select form-select-sm" data-field="direction" style="width:100px;">
              <option value="higher" ${kpi.direction === 'higher' ? 'selected' : ''}>${escapeHtml(t('settings.kpi.higherBetter'))}</option>
              <option value="lower" ${kpi.direction === 'lower' ? 'selected' : ''}>${escapeHtml(t('settings.kpi.lowerBetter'))}</option>
            </select>
          </td>
          <td>
            <input type="number" class="form-input form-input-sm" data-field="target" value="${kpi.target}" step="0.1" min="0" style="width:80px;">
            <span class="text-muted" style="font-size:var(--font-xs);margin-left:4px;">${escapeHtml(kpi.unit)}</span>
          </td>
          <td>
            <input type="number" class="form-input form-input-sm" data-field="weight" value="${kpi.weight}" min="0" max="100" style="width:60px;">%
          </td>
          <td>
            <label class="flex items-center gap-sm">
              <input type="checkbox" data-field="enabled" ${kpi.enabled ? 'checked' : ''}>
              <span style="font-size:var(--font-sm);">${escapeHtml(kpi.enabled ? t('settings.kpi.enabled') : t('settings.kpi.disabled'))}</span>
            </label>
          </td>
        </tr>
      `;
    }

    return `
      <tr>
        <td>
          <strong>${escapeHtml(t('kpi.names.' + kpi.key))}</strong>
          ${!kpi.enabled ? `<span class="badge badge-closed" style="margin-left:0.5rem;">${escapeHtml(t('settings.kpi.disabled'))}</span>` : ''}
          <div class="text-muted" style="font-size:var(--font-xs);">${escapeHtml(kpi.key)}</div>
        </td>
        <td>${escapeHtml(kpi.direction === 'higher' ? t('settings.kpi.higherBetter') : t('settings.kpi.lowerBetter'))}</td>
        <td><strong>${kpi.target}</strong> ${escapeHtml(kpi.unit)}</td>
        <td>
          <strong style="color:${actual <= kpi.target && kpi.direction === 'lower' ? 'var(--color-normal)' : actual >= kpi.target && kpi.direction === 'higher' ? 'var(--color-normal)' : 'var(--color-warning)'};">${actual}</strong>
          ${escapeHtml(kpi.unit)}
        </td>
        <td>
          <div style="display:flex;align-items:center;gap:0.5rem;">
            <div style="width:80px;height:8px;background:var(--color-border);border-radius:4px;overflow:hidden;">
              <div style="width:${barWidth}%;height:100%;background:${barColor};transition:width 0.3s;"></div>
            </div>
            <strong style="color:${barColor};">${achievement}%</strong>
          </div>
        </td>
        <td>${statusBadge}</td>
        <td>${kpi.weight}%</td>
      </tr>
    `;
  }).join('');

  if (_editMode) {
    return `
      <div class="card">
        <table class="table">
          <thead>
            <tr>
              <th>${escapeHtml(t('settings.kpi.colName'))}</th>
              <th style="width:110px;">${escapeHtml(t('settings.kpi.colDirection'))}</th>
              <th style="width:130px;">${escapeHtml(t('settings.kpi.colTarget'))}</th>
              <th style="width:90px;">${escapeHtml(t('settings.kpi.colWeight'))}</th>
              <th style="width:100px;">${escapeHtml(t('settings.kpi.colEnabled'))}</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  return `
    <div class="card">
      <table class="table">
        <thead>
          <tr>
            <th>${escapeHtml(t('settings.kpi.colName'))}</th>
            <th style="width:90px;">${escapeHtml(t('settings.kpi.colDirection'))}</th>
            <th style="width:100px;">${escapeHtml(t('settings.kpi.colTarget'))}</th>
            <th style="width:100px;">${escapeHtml(t('settings.kpi.colActual'))}</th>
            <th style="width:160px;">${escapeHtml(t('settings.kpi.colAchievement'))}</th>
            <th style="width:80px;">${escapeHtml(t('common.status'))}</th>
            <th style="width:60px;">${escapeHtml(t('settings.kpi.colWeight'))}</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

/** 掛載事件 */
export function mount() {
  Layout.mount();

  const editBtn = document.getElementById('btn-edit-kpi');
  if (editBtn) {
    editBtn.addEventListener('click', async () => {
      _editMode = true;
      await refresh();
    });
  }

  const saveBtn = document.getElementById('btn-save-kpi');
  if (saveBtn) {
    saveBtn.addEventListener('click', handleSave);
  }

  const cancelBtn = document.getElementById('btn-cancel-kpi');
  if (cancelBtn) {
    cancelBtn.addEventListener('click', async () => {
      _editMode = false;
      await refresh();
    });
  }
}

/** 處理儲存 */
async function handleSave() {
  const rows = document.querySelectorAll('tr[data-kpi-id]');
  const updates = [];

  rows.forEach((row) => {
    const id = row.dataset.kpiId;
    const target = row.querySelector('[data-field="target"]')?.value;
    const weight = row.querySelector('[data-field="weight"]')?.value;
    const enabled = row.querySelector('[data-field="enabled"]')?.checked;
    const direction = row.querySelector('[data-field="direction"]')?.value;

    updates.push({
      id,
      target: Number(target),
      weight: Number(weight),
      enabled,
      direction,
    });
  });

  try {
    await Kpi.batchUpdate(updates);
    _editMode = false;
    Toast.show(t('settings.kpi.saved'), 'success');
    await refresh();
  } catch (e) {
    Toast.show(t('settings.saveFailed') + ': ' + e.message, 'error');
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

export default { render, mount };
