// ===== 設備詳情（360° 視圖）=====
// 彙整設備基本資料、QR 碼、巡檢歷史、關聯工單、維修記錄，
// 以分頁呈現單一設備的完整面向。

import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Badge from '../../components/statusBadge.js';
import * as Empty from '../../components/emptyState.js';
import * as Table from '../../components/table.js';
import * as QRCanvas from '../../components/qrCanvas.js';
import * as Equipment from '../../models/equipment.js';
import * as Record from '../../models/inspectionRecord.js';
import * as reportService from '../../services/reportService.js';
import { getCurrentUser } from '../../core/store.js';
import { t } from '../../core/i18n.js';
import { nowISO } from '../../core/utils.js';
import { formatDateTime, formatDate, categoryLabel, escapeHtml, tr } from '../../core/utils.js';

// 暫存當前設備，供 mount 使用
let _equipment = null;

/**
 * 渲染設備詳情頁。
 * @param {Object} params - 路由參數，需含 id
 */
export async function render(params) {
  const id = params?.id;
  if (!id) {
    return Layout.wrap(
      Empty.render('⚠️', t('equipment.detail.noId'), t('equipment.backToList'), '#/equipment'),
      t('equipment.detail.title')
    );
  }

  const user = getCurrentUser();
  const canEdit = user && ['supervisor', 'admin'].includes(user.role);

  const equipment = await Equipment.getById(id);
  if (!equipment) {
    return Layout.wrap(
      Empty.render('❓', t('equipment.detail.notFound'), t('equipment.backToList'), '#/equipment'),
      t('equipment.detail.title')
    );
  }
  _equipment = equipment;

  // 取得設備關聯資料（巡檢記錄、工單、維修歷程）
  const analysis = await reportService.getEquipmentAnalysis(id);

  const headerHtml = renderHeader(equipment, canEdit);
  const infoHtml = renderInfoGrid(equipment);
  const qrHtml = QRCanvas.renderQRDisplay(equipment.id, equipment.code);
  const tabsHtml = renderTabs(analysis);

  const content = `
    ${headerHtml}
    <div class="eq-info-grid">${infoHtml}</div>
    <div class="grid grid-2 mb-lg">
      <div class="card">
        <h3 class="card-title">${escapeHtml(t('equipment.detail.qrCode'))}</h3>
        ${qrHtml}
      </div>
      <div class="card">
        <h3 class="card-title">${escapeHtml(t('equipment.techParams.title'))}</h3>
        ${renderTechParams(equipment.techParams)}
        ${renderExtraInfo(equipment)}
      </div>
    </div>
    <div class="tabs" id="eq-tabs">
      <div class="tab active" data-tab="records">${escapeHtml(t('inspection.history.title'))} (${analysis.records.length})</div>
      <div class="tab" data-tab="workorders">${escapeHtml(t('nav.workorders'))} (${analysis.workOrders.length})</div>
      <div class="tab" data-tab="maintenance">${escapeHtml(t('equipment.detail.tabMaintenance'))} (${analysis.maintenanceHistory.length})</div>
    </div>
    ${tabsHtml}
  `;

  return Layout.wrap(content, t('equipment.detail.title'));
}

/** 渲染標題列與操作按鈕 */
function renderHeader(equipment, canEdit) {
  const editBtn = canEdit
    ? `<a href="#/equipment/${escapeHtml(equipment.id)}/edit" class="btn btn-secondary btn-sm">${escapeHtml(t('common.edit'))}</a>`
    : '';
  return `
    <div class="eq-detail-header">
      <div>
        <h1 class="page-title">${escapeHtml(tr(equipment, 'name'))}</h1>
        <div class="text-muted" style="margin-top:-0.5rem;">
          ${escapeHtml(equipment.code)} · ${Badge.render(equipment.status, 'equipment')}
        </div>
      </div>
      <div class="flex gap-sm">
        <button type="button" class="btn btn-primary btn-sm" id="eq-start-inspect">✅ ${escapeHtml(t('inspection.start'))}</button>
        ${editBtn}
      </div>
    </div>
  `;
}

/** 渲染設備基本資訊網格 */
function renderInfoGrid(equipment) {
  const fields = [
    { label: t('equipment.fields.code'), value: equipment.code },
    { label: t('equipment.fields.fullName'), value: equipment.seedKey ? `${tr(equipment, 'name')}${(equipment.fullName || '').replace(/^[^(]*/, '')}` : equipment.fullName },
    { label: t('equipment.fields.model'), value: equipment.model },
    { label: t('equipment.fields.category'), value: categoryLabel(equipment.category) },
    { label: t('equipment.fields.area'), value: tr(equipment, 'area') },
    { label: t('equipment.fields.location'), value: equipment.location },
    { label: t('equipment.fields.installDate'), value: formatDate(equipment.installDate) },
    { label: t('common.status'), value: equipmentStatusText(equipment.status) },
    { label: t('equipment.fields.supplier'), value: equipment.supplier },
    { label: t('equipment.fields.manufacturer'), value: equipment.manufacturer },
    { label: t('equipment.fields.serialNumber'), value: equipment.serialNumber },
  ];

  return fields
    .filter((f) => f.value)
    .map(
      (f) => `
      <div class="eq-info-item">
        <div class="info-label">${escapeHtml(f.label)}</div>
        <div class="info-value">${escapeHtml(String(f.value))}</div>
      </div>`
    )
    .join('');
}

/** 設備狀態文字（避免引入 map 重複，直接對照） */
function equipmentStatusText(status) {
  if (!status) return '';
  const key = `status.${status}`;
  const label = t(key);
  return label === key ? status : label;
}

/** 渲染技術參數列表 */
function renderTechParams(params) {
  if (!params || params.length === 0) {
    return `<p class="text-muted">${escapeHtml(t('equipment.techParams.none'))}</p>`;
  }
  const rows = params
    .map(
      (p) => `
      <div class="flex justify-between" style="padding:var(--space-xs) 0;border-bottom:1px solid var(--color-border);">
        <span class="text-secondary">${escapeHtml(t(`equipment.techParams.${p.key}`))}</span>
        <span><strong>${escapeHtml(String(p.value))}</strong> ${escapeHtml(p.unit || '')}</span>
      </div>`
    )
    .join('');
  return `<div>${rows}</div>`;
}

/** 渲染額外資訊（QR Token、建立時間） */
function renderExtraInfo(equipment) {
  return `
    <div class="text-muted mt-md" style="font-size:var(--font-xs);">
      <div>${escapeHtml(t('common.createdAt'))}: ${escapeHtml(formatDateTime(equipment.createdAt))}</div>
      <div>${escapeHtml(t('common.updatedAt'))}: ${escapeHtml(formatDateTime(equipment.updatedAt))}</div>
    </div>
  `;
}

/** 渲染分頁內容 */
function renderTabs(analysis) {
  return `
    <div id="tab-records" class="tab-panel">
      ${renderRecordsPanel(analysis.records)}
    </div>
    <div id="tab-workorders" class="tab-panel hidden">
      ${renderWorkOrdersPanel(analysis.workOrders)}
    </div>
    <div id="tab-maintenance" class="tab-panel hidden">
      ${renderMaintenancePanel(analysis.maintenanceHistory)}
    </div>
  `;
}

/** 巡檢歷史面板 */
function renderRecordsPanel(records) {
  if (!records.length) return Empty.render('📋', t('equipment.detail.noRecords'));

  const columns = [
    { key: 'scheduledAt', label: t('inspection.fields.scheduledAt'), render: (v) => escapeHtml(formatDateTime(v)) },
    { key: 'executedAt', label: t('inspection.fields.executedAt'), render: (v) => (v ? escapeHtml(formatDateTime(v)) : '-') },
    {
      key: 'status',
      label: t('common.status'),
      render: (v) => Badge.render(v, 'record'),
    },
    {
      key: 'actions',
      label: t('common.actions'),
      render: () =>
        `<a href="#/inspection/history" class="btn btn-secondary btn-sm no-row-click">${escapeHtml(t('common.history'))}</a>`,
    },
  ];

  // 依排程時間倒序
  const sorted = [...records].sort((a, b) => new Date(b.scheduledAt) - new Date(a.scheduledAt));
  return Table.render({ columns, rows: sorted });
}

/** 工單面板 */
function renderWorkOrdersPanel(workOrders) {
  if (!workOrders.length) return Empty.render('🔧', t('equipment.detail.noWorkOrders'));

  const columns = [
    { key: 'shortDesc', label: t('equipment.detail.colDesc'), render: (v, row) => escapeHtml(tr(row, 'shortDesc')) },
    {
      key: 'severity',
      label: t('common.severity'),
      render: (v) => Badge.render(v, 'severity'),
    },
    {
      key: 'status',
      label: t('common.status'),
      render: (v) => Badge.render(v, 'workorder'),
    },
    { key: 'createdAt', label: t('common.createdAt'), render: (v) => escapeHtml(formatDateTime(v)) },
    {
      key: 'actions',
      label: t('common.actions'),
      render: (_v, row) =>
        `<a href="#/workorders/${escapeHtml(row.id)}" class="btn btn-secondary btn-sm no-row-click">${escapeHtml(t('common.view'))}</a>`,
    },
  ];

  const sorted = [...workOrders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return Table.render({ columns, rows: sorted });
}

/** 維修記錄面板 */
function renderMaintenancePanel(history) {
  if (!history.length) return Empty.render('🛠', t('equipment.detail.noMaintenance'));

  const columns = [
    { key: 'name', label: t('equipment.detail.colPlanName'), render: (v, row) => escapeHtml(tr(row, 'name')) },
    {
      key: 'type',
      label: t('common.type'),
      render: (v) =>
        escapeHtml(v === 'runtime' ? t('equipment.detail.typeRuntime') : t('equipment.detail.typeCycle')),
    },
    { key: 'cycleDays', label: t('equipment.detail.colCycleDays') },
    {
      key: 'nextDueAt',
      label: t('equipment.detail.colNextDue'),
      render: (v) => (v ? escapeHtml(formatDate(v)) : '-'),
    },
    {
      key: 'lastDoneAt',
      label: t('equipment.detail.colLastDone'),
      render: (v) => (v ? escapeHtml(formatDate(v)) : escapeHtml(t('equipment.detail.notExecuted'))),
    },
  ];

  return Table.render({ columns, rows: history });
}

/** 掛載事件：QR 碼、分頁切換、開始巡檢 */
export async function mount(_params) {
  Layout.mount();

  if (!_equipment) return;

  // 掛載 QR 碼到 canvas
  QRCanvas.mount(_equipment.id, _equipment.code);

  // --- 分頁切換 ---
  const tabs = document.querySelectorAll('#eq-tabs .tab');
  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      tabs.forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.add('hidden'));
      const target = document.getElementById(`tab-${tab.dataset.tab}`);
      if (target) target.classList.remove('hidden');
    });
  });

  // --- 開始巡檢：建立一筆待執行記錄並導向巡檢表單 ---
  const startBtn = document.getElementById('eq-start-inspect');
  if (startBtn) {
    startBtn.addEventListener('click', async () => {
      const user = getCurrentUser();
      if (!user) {
        Toast.show(t('common.loginRequired'), 'warning');
        return;
      }
      startBtn.disabled = true;
      startBtn.textContent = t('common.creating');
      try {
        const record = await Record.create({
          equipmentId: _equipment.id,
          inspectorId: user.id,
          scheduledAt: nowISO(),
          status: 'pending',
        });
        Toast.show(t('equipment.detail.taskCreated'), 'success');
        location.hash = `#/inspection/${record.id}`;
      } catch (err) {
        console.error('建立巡檢任務失敗:', err);
        Toast.show(t('equipment.detail.createTaskFailed') + ': ' + (err.message || t('common.unknownError')), 'error');
        startBtn.disabled = false;
        startBtn.textContent = `✅ ${t('inspection.start')}`;
      }
    });
  }

  // 各面板表格的導向皆由「操作」欄位的按鈕（no-row-click）處理，
  // 故此處無需透過 Table.bindRowClicks 綁定整列點擊
  // （多表格共用模組層級狀態，避免互相覆蓋）。
}

export default { render, mount };
