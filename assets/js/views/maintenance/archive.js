// ===== 設備維修檔案歸檔視圖 =====
// 按設備彙整所有歷史工單、保養記錄、巡檢異常，形成完整的設備維修履歷。
// 支援依設備/區域/時間篩選，並可展開查看詳細記錄。
// 對應路由：/maintenance/archive

import * as Layout from '../../components/layout.js';
import * as Badge from '../../components/statusBadge.js';
import * as Empty from '../../components/emptyState.js';
import * as Equipment from '../../models/equipment.js';
import * as WorkOrder from '../../models/workOrder.js';
import * as Record from '../../models/inspectionRecord.js';
import * as Maintenance from '../../models/maintenance.js';
import { formatDateTime, escapeHtml , tr} from '../../core/utils.js';
import { t } from '../../core/i18n.js';

// 保養類型鍵值（顯示文字取自語系字典 maintenance.type.*）
const TYPE_KEYS = ['periodic', 'runtime', 'condition'];

/** 取得保養類型的當前語系顯示文字 */
function typeLabel(type) {
  return TYPE_KEYS.includes(type) ? t(`maintenance.type.${type}`) : (type || '-');
}

// 模組層級暫存
let _allEquipment = [];
let _expandedId = null;

/**
 * 渲染設備維修檔案頁。
 * @returns {Promise<string>}
 */
export async function render() {
  _allEquipment = await Equipment.list();
  _allEquipment.sort((a, b) => (a.code || '').localeCompare(b.code || ''));

  // 區域篩選選項
  const areas = [...new Set(_allEquipment.map((e) => e.area).filter(Boolean))].sort();

  const content = `
    <div class="flex items-center justify-between mb-lg flex-wrap gap-sm">
      <div>
        <h2 class="page-title" style="margin-bottom:0.25rem;">${escapeHtml(t('maintenance.archive.title'))}</h2>
        <p class="text-muted" style="margin:0;">${escapeHtml(t('maintenance.archive.subtitle'))}</p>
      </div>
      <div class="flex gap-sm items-center">
        <input type="text" id="ar-search" class="form-input" placeholder="${escapeHtml(t('maintenance.archive.searchPlaceholder'))}" style="width:200px;">
        <select id="ar-area-filter" class="form-select" style="width:auto;">
          <option value="">${escapeHtml(t('maintenance.archive.allAreas'))}</option>
          ${areas.map((a) => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join('')}
        </select>
      </div>
    </div>

    <div id="ar-list-container">
      ${renderEquipmentList(_allEquipment)}
    </div>
  `;

  return Layout.wrap(content, t('maintenance.archive.title'));
}

/**
 * 渲染設備維修檔案列表。
 * @param {Array} equipmentList
 * @returns {string}
 */
function renderEquipmentList(equipmentList) {
  if (equipmentList.length === 0) {
    return Empty.render('📁', t('maintenance.archive.noEquipment'));
  }

  const items = equipmentList.map((eq) => {
    const isExpanded = _expandedId === eq.id;
    return `
      <div class="card mb-md" style="cursor:pointer;" data-eq-id="${escapeHtml(eq.id)}" data-action="toggle">
        <div class="flex items-center justify-between flex-wrap gap-sm">
          <div class="flex items-center gap-md">
            ${Badge.render(eq.status, 'equipment')}
            <div>
              <strong>${escapeHtml(tr(eq, 'name') || t('common.unnamed'))}</strong>
              <span class="text-muted" style="font-size:var(--font-sm);margin-left:0.5rem;">${escapeHtml(eq.code || '')}</span>
            </div>
          </div>
          <div class="flex items-center gap-sm text-muted" style="font-size:var(--font-sm);">
            <span>${escapeHtml(tr(eq, 'area') || '-')} · ${escapeHtml(eq.location || '-')}</span>
            <span id="ar-summary-${escapeHtml(eq.id)}" class="text-muted">${escapeHtml(t('common.loading'))}</span>
            <span style="font-size:var(--font-lg);">${isExpanded ? '▾' : '▸'}</span>
          </div>
        </div>
        ${isExpanded ? `<div id="ar-detail-${escapeHtml(eq.id)}" class="mt-lg"><p class="text-muted">${escapeHtml(t('common.loading'))}</p></div>` : ''}
      </div>
    `;
  }).join('');

  return items;
}

/**
 * 載入並渲染設備的維修履歷詳情。
 * @param {string} equipmentId
 */
async function loadEquipmentDetail(equipmentId) {
  const container = document.getElementById(`ar-detail-${equipmentId}`);
  if (!container) return;

  const [workOrders, records, maintenance] = await Promise.all([
    WorkOrder.getByEquipment(equipmentId),
    Record.getByEquipment(equipmentId),
    Maintenance.getByEquipment(equipmentId),
  ]);

  // 統計摘要
  const woCount = workOrders.length;
  const closedWO = workOrders.filter((w) => w.status === 'closed').length;
  const exceptionRecords = records.filter((r) => r.status === 'exception').length;
  const maintCount = maintenance.length;

  // 更新摘要
  const summary = document.getElementById(`ar-summary-${equipmentId}`);
  if (summary) {
    summary.textContent = t('maintenance.archive.summary', {
      wo: woCount, ex: exceptionRecords, mt: maintCount,
    });
  }

  // 工單歷史
  const woHistoryHtml = workOrders
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, 10)
    .map((w) => `
      <div style="padding:var(--space-sm) 0;border-bottom:1px solid var(--color-border);">
        <div class="flex items-center justify-between">
          <a href="#/workorders/${escapeHtml(w.id)}" style="font-weight:500;">${escapeHtml(tr(w, 'shortDesc') || t('maintenance.archive.unnamedWorkOrder'))}</a>
          ${Badge.render(w.status, 'workorder')}
        </div>
        <div class="text-muted" style="font-size:var(--font-xs);margin-top:0.25rem;">
          ${escapeHtml(formatDateTime(w.createdAt))} · ${escapeHtml(w.faultType || t('common.uncategorized'))} · ${Badge.render(w.severity, 'severity')}
        </div>
      </div>
    `).join('');

  // 巡檢異常記錄
  const exceptionHistoryHtml = records
    .filter((r) => r.status === 'exception')
    .sort((a, b) => new Date(b.scheduledAt) - new Date(a.scheduledAt))
    .slice(0, 5)
    .map((r) => `
      <div style="padding:var(--space-sm) 0;border-bottom:1px solid var(--color-border);">
        <div class="flex items-center justify-between">
          <a href="#/inspection/${escapeHtml(r.id)}" style="font-weight:500;">${escapeHtml(t('maintenance.archive.inspectionException'))}</a>
          ${Badge.render(r.status, 'record')}
        </div>
        <div class="text-muted" style="font-size:var(--font-xs);margin-top:0.25rem;">
          ${escapeHtml(formatDateTime(r.executedAt || r.scheduledAt))}
          ${r.overallRemark ? ' · ' + escapeHtml(r.overallRemark) : ''}
        </div>
      </div>
    `).join('');

  // 保養記錄
  const maintHistoryHtml = maintenance
    .sort((a, b) => new Date(b.nextDueAt || 0) - new Date(a.nextDueAt || 0))
    .map((m) => `
      <div style="padding:var(--space-sm) 0;border-bottom:1px solid var(--color-border);">
        <a href="#/maintenance/${escapeHtml(m.id)}" style="font-weight:500;">${escapeHtml(tr(m, 'name') || t('maintenance.archive.unnamedPlan'))}</a>
        <div class="text-muted" style="font-size:var(--font-xs);margin-top:0.25rem;">
          ${escapeHtml(t('maintenance.field.type'))}: ${escapeHtml(typeLabel(m.type))} ·
          ${escapeHtml(t('maintenance.field.cycle'))}: ${escapeHtml(String(m.cycleDays || '-'))} ${escapeHtml(t('common.daysUnit'))} ·
          ${escapeHtml(t('maintenance.field.nextDue'))}: ${escapeHtml(m.nextDueAt ? formatDateTime(m.nextDueAt) : '-')}
        </div>
      </div>
    `).join('');

  container.innerHTML = `
    <div class="stats-grid mb-lg">
      <div class="stat-card" style="padding:var(--space-md);">
        <div class="stat-value" style="font-size:var(--font-xl);">${escapeHtml(woCount)}</div>
        <div class="stat-label">${escapeHtml(t('maintenance.archive.totalWorkOrders'))}</div>
        <div class="stat-sub">${escapeHtml(t('maintenance.archive.closedCount', { n: closedWO }))}</div>
      </div>
      <div class="stat-card" style="padding:var(--space-md);">
        <div class="stat-value" style="font-size:var(--font-xl);">${escapeHtml(exceptionRecords)}</div>
        <div class="stat-label">${escapeHtml(t('maintenance.archive.inspectionExceptions'))}</div>
        <div class="stat-sub">${escapeHtml(t('maintenance.archive.historyRecords'))}</div>
      </div>
      <div class="stat-card" style="padding:var(--space-md);">
        <div class="stat-value" style="font-size:var(--font-xl);">${escapeHtml(maintCount)}</div>
        <div class="stat-label">${escapeHtml(t('maintenance.archive.maintenancePlans'))}</div>
        <div class="stat-sub">${escapeHtml(t('maintenance.archive.ongoing'))}</div>
      </div>
    </div>

    <div class="form-row">
      <div class="form-group">
        <h4 class="section-title" style="font-size:var(--font-base);">${escapeHtml(t('maintenance.archive.workOrderHistory', { n: 10 }))}</h4>
        ${woHistoryHtml || `<p class="text-muted">${escapeHtml(t('maintenance.archive.noWorkOrders'))}</p>`}
      </div>
      <div class="form-group">
        <h4 class="section-title" style="font-size:var(--font-base);">${escapeHtml(t('maintenance.archive.exceptionRecords'))}</h4>
        ${exceptionHistoryHtml || `<p class="text-muted">${escapeHtml(t('maintenance.archive.noExceptions'))}</p>`}
      </div>
    </div>

    ${maintHistoryHtml ? `<div class="mt-lg"><h4 class="section-title" style="font-size:var(--font-base);">${escapeHtml(t('maintenance.archive.maintenancePlans'))}</h4>${maintHistoryHtml}</div>` : ''}
  `;
}

/** 掛載事件 */
export function mount() {
  Layout.mount();

  // 設備卡片點擊：展開/收合
  document.querySelectorAll('[data-action="toggle"]').forEach((card) => {
    card.addEventListener('click', (e) => {
      // 避免點擊連結時觸發收合
      if (e.target.tagName === 'A' || e.target.closest('a')) return;

      const eqId = card.dataset.eqId;
      if (_expandedId === eqId) {
        _expandedId = null;
        // 重新渲染列表
        const container = document.getElementById('ar-list-container');
        if (container) {
          container.innerHTML = renderEquipmentList(filterEquipment());
          bindCardEvents();
        }
      } else {
        _expandedId = eqId;
        const container = document.getElementById('ar-list-container');
        if (container) {
          container.innerHTML = renderEquipmentList(filterEquipment());
          bindCardEvents();
          // 載入詳情
          loadEquipmentDetail(eqId);
        }
      }
    });
  });

  // 搜尋
  const searchInput = document.getElementById('ar-search');
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      const container = document.getElementById('ar-list-container');
      if (container) {
        container.innerHTML = renderEquipmentList(filterEquipment());
        bindCardEvents();
      }
    });
  }

  // 區域篩選
  const areaFilter = document.getElementById('ar-area-filter');
  if (areaFilter) {
    areaFilter.addEventListener('change', () => {
      const container = document.getElementById('ar-list-container');
      if (container) {
        container.innerHTML = renderEquipmentList(filterEquipment());
        bindCardEvents();
      }
    });
  }
}

/** 依搜尋與篩選條件過濾設備 */
function filterEquipment() {
  const search = document.getElementById('ar-search')?.value?.toLowerCase().trim() || '';
  const area = document.getElementById('ar-area-filter')?.value || '';

  return _allEquipment.filter((eq) => {
    if (area && eq.area !== area) return false;
    if (search) {
      const text = `${tr(eq, 'name') || ''} ${eq.code || ''}`.toLowerCase();
      if (!text.includes(search)) return false;
    }
    return true;
  });
}

/** 綁定卡片事件（重新渲染後需重新綁定） */
function bindCardEvents() {
  // 載入所有可見卡片的摘要
  document.querySelectorAll('[data-eq-id]').forEach((card) => {
    const eqId = card.dataset.eqId;
    // 非展開的卡片，載入摘要
    if (eqId !== _expandedId) {
      loadSummary(eqId);
    }
  });
}

/** 非同步載入設備摘要統計 */
async function loadSummary(equipmentId) {
  const summaryEl = document.getElementById(`ar-summary-${equipmentId}`);
  if (!summaryEl) return;

  try {
    const [workOrders, records, maintenance] = await Promise.all([
      WorkOrder.getByEquipment(equipmentId),
      Record.getByEquipment(equipmentId),
      Maintenance.getByEquipment(equipmentId),
    ]);
    const woCount = workOrders.length;
    const exceptionCount = records.filter((r) => r.status === 'exception').length;
    const maintCount = maintenance.length;
    summaryEl.textContent = t('maintenance.archive.summary', {
      wo: woCount, ex: exceptionCount, mt: maintCount,
    });
  } catch (err) {
    summaryEl.textContent = '';
  }
}
