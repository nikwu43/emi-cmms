// ===== 巡檢歷史 =====
// 提供設備、日期區間、狀態篩選，並以表格列出巡檢記錄。
// 點擊列可開啟詳情 Modal，檢視各巡檢項目的填寫結果與照片。

import * as Layout from '../../components/layout.js';
import * as Table from '../../components/table.js';
import * as Badge from '../../components/statusBadge.js';
import * as Empty from '../../components/emptyState.js';
import * as Modal from '../../components/modal.js';
import * as Photo from '../../components/photoCapture.js';
import * as Record from '../../models/inspectionRecord.js';
import * as Equipment from '../../models/equipment.js';
import * as User from '../../models/user.js';
import { t } from '../../core/i18n.js';
import { formatDateTime, escapeHtml , tr} from '../../core/utils.js';

// 模組層級暫存
let _allRecords = [];
let _eqMap = new Map();
let _userMap = new Map();
let _filters = { equipmentId: '', dateFrom: '', dateTo: '', status: '' };

/**
 * 渲染巡檢歷史頁。
 */
export async function render(_params) {
  const [records, allEquipment, allUsers] = await Promise.all([
    Record.list(),
    Equipment.list(),
    User.list(),
  ]);

  _allRecords = records.sort((a, b) => new Date(b.scheduledAt) - new Date(a.scheduledAt));
  _eqMap = new Map(allEquipment.map((e) => [e.id, e]));
  _userMap = new Map(allUsers.map((u) => [u.id, u]));
  _filters = { equipmentId: '', dateFrom: '', dateTo: '', status: '' };

  // 設備選項
  const eqOptions = allEquipment
    .map((e) => `<option value="${escapeHtml(e.id)}">${escapeHtml(tr(e, 'name'))}（${escapeHtml(e.code)}）</option>`)
    .join('');

  // 狀態選項
  const statusOptions = ['pending', 'done', 'exception', 'skipped']
    .map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(t(`status.${k}`))}</option>`)
    .join('');

  const content = `
    <h1 class="page-title">${escapeHtml(t('inspection.history.title'))}</h1>
    <div class="filter-bar">
      <select id="hist-eq-filter" class="form-select">
        <option value="">${escapeHtml(t('common.allEquipment'))}</option>
        ${eqOptions}
      </select>
      <input type="date" id="hist-date-from" class="form-input" title="${escapeHtml(t('inspection.history.dateFrom'))}">
      <input type="date" id="hist-date-to" class="form-input" title="${escapeHtml(t('inspection.history.dateTo'))}">
      <select id="hist-status-filter" class="form-select">
        <option value="">${escapeHtml(t('common.allStatuses'))}</option>
        ${statusOptions}
      </select>
      <button type="button" class="btn btn-secondary btn-sm" id="hist-reset">${escapeHtml(t('common.reset'))}</button>
    </div>
    <div id="history-table-container">
      ${renderTable(_allRecords)}
    </div>
  `;

  return Layout.wrap(content, t('inspection.history.title'));
}

/** 依篩選條件過濾記錄 */
function filterRecords() {
  const { equipmentId, dateFrom, dateTo, status } = _filters;
  return _allRecords.filter((r) => {
    if (equipmentId && r.equipmentId !== equipmentId) return false;
    if (status && r.status !== status) return false;
    if (dateFrom && r.scheduledAt && r.scheduledAt.slice(0, 10) < dateFrom) return false;
    if (dateTo && r.scheduledAt && r.scheduledAt.slice(0, 10) > dateTo) return false;
    return true;
  });
}

/** 渲染歷史表格 */
function renderTable(rows) {
  if (rows.length === 0) {
    return Empty.render('📋', t('inspection.history.empty'));
  }

  const columns = [
    {
      key: 'equipment',
      label: t('nav.equipment'),
      render: (_v, row) => {
        const eq = _eqMap.get(row.equipmentId);
        return escapeHtml(eq ? `${tr(eq, 'name')}` : t('equipment.unknown'));
      },
    },
    {
      key: 'inspector',
      label: t('roles.inspector'),
      render: (_v, row) => {
        const u = _userMap.get(row.inspectorId);
        return escapeHtml(u ? u.name : '-');
      },
    },
    { key: 'scheduledAt', label: t('inspection.fields.scheduledAt'), render: (v) => escapeHtml(formatDateTime(v)) },
    {
      key: 'executedAt',
      label: t('inspection.fields.executedAt'),
      render: (v) => (v ? escapeHtml(formatDateTime(v)) : '-'),
    },
    {
      key: 'status',
      label: t('common.status'),
      render: (v) => Badge.render(v, 'record'),
    },
    {
      key: 'actions',
      label: t('common.actions'),
      render: (_v, row) =>
        `<button type="button" class="btn btn-secondary btn-sm no-row-click view-detail-btn" data-record-id="${escapeHtml(row.id)}">${escapeHtml(t('common.details'))}</button>`,
    },
  ];

  // 點擊整列可檢視詳情 Modal
  return Table.render({ columns, rows, onRowClick: (row) => showRecordDetail(row) });
}

/** 重新渲染表格 */
function refreshTable() {
  const container = document.getElementById('history-table-container');
  if (!container) return;
  const filtered = filterRecords();
  container.innerHTML = renderTable(filtered);
  Table.bindRowClicks((row) => showRecordDetail(row), filtered);
  bindViewDetailButtons(filtered);
}

/** 綁定「詳情」按鈕（避免被列點擊攔截） */
function bindViewDetailButtons(rows) {
  document.querySelectorAll('.view-detail-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.recordId;
      const row = rows.find((r) => r.id === id);
      if (row) showRecordDetail(row);
    });
  });
}

/** 顯示巡檢記錄詳情 Modal */
async function showRecordDetail(record) {
  const eq = _eqMap.get(record.equipmentId);
  const inspector = _userMap.get(record.inspectorId);

  const results = record.results || [];
  let resultsHtml;
  if (results.length === 0) {
    resultsHtml = `<p class="text-muted">${escapeHtml(t('inspection.history.noResults'))}</p>`;
  } else {
    // 非同步取得照片縮圖
    const itemPromises = results.map(async (r) => {
      const photos = r.photoKeys || [];
      const photoThumbs = await Promise.all(photos.map((k) => Photo.renderThumb(k)));
      const photoHtml = photoThumbs.join('');
      const passBadge =
        r.pass === true
          ? `<span class="badge badge-done">${escapeHtml(t('status.normal'))}</span>`
          : r.pass === false
          ? `<span class="badge badge-exception">${escapeHtml(t('inspection.abnormal'))}</span>`
          : `<span class="badge badge-skipped">${escapeHtml(t('inspection.history.notJudged'))}</span>`;

      return `
        <div class="inspect-item ${r.pass === false ? 'fail' : r.pass === true ? 'pass' : ''}">
          <div class="inspect-label">
            <span>${escapeHtml(tr(r, 'name'))}</span>
            ${passBadge}
          </div>
          <div class="text-secondary" style="font-size:var(--font-sm);">
            ${escapeHtml(t('inspection.history.value'))}: <strong>${escapeHtml(r.value || '-')}</strong>
          </div>
          ${r.remark ? `<div class="form-hint">${escapeHtml(t('common.remark'))}: ${escapeHtml(r.remark)}</div>` : ''}
          ${photoHtml ? `<div class="flex gap-sm mt-sm" style="flex-wrap:wrap;">${photoHtml}</div>` : ''}
        </div>`;
    });
    resultsHtml = (await Promise.all(itemPromises)).join('');
  }

  const generatedWOs = record.generatedWorkOrderIds || [];

  Modal.show({
    title: t('inspection.history.detailTitle'),
    body: `
      <div class="eq-info-grid mb-lg">
        <div class="eq-info-item"><div class="info-label">${escapeHtml(t('nav.equipment'))}</div><div class="info-value">${escapeHtml(eq ? tr(eq, 'name') : t('common.unknown'))}（${escapeHtml(eq?.code || '')}）</div></div>
        <div class="eq-info-item"><div class="info-label">${escapeHtml(t('roles.inspector'))}</div><div class="info-value">${escapeHtml(inspector ? inspector.name : '-')}</div></div>
        <div class="eq-info-item"><div class="info-label">${escapeHtml(t('inspection.fields.scheduledAt'))}</div><div class="info-value">${escapeHtml(formatDateTime(record.scheduledAt))}</div></div>
        <div class="eq-info-item"><div class="info-label">${escapeHtml(t('inspection.fields.executedAt'))}</div><div class="info-value">${record.executedAt ? escapeHtml(formatDateTime(record.executedAt)) : '-'}</div></div>
        <div class="eq-info-item"><div class="info-label">${escapeHtml(t('common.status'))}</div><div class="info-value">${Badge.render(record.status, 'record')}</div></div>
        <div class="eq-info-item"><div class="info-label">${escapeHtml(t('inspection.history.duration'))}</div><div class="info-value">${record.durationSec ? escapeHtml(record.durationSec + ' ' + t('common.seconds')) : '-'}</div></div>
      </div>
      ${record.overallRemark ? `<div class="card mb-md"><strong>${escapeHtml(t('inspection.form.overallRemark'))}:</strong><p class="mt-sm">${escapeHtml(record.overallRemark)}</p></div>` : ''}
      <h4 class="section-title" style="font-size:var(--font-base);">${escapeHtml(t('inspection.history.items'))}（${results.length}）</h4>
      ${resultsHtml}
      ${
        generatedWOs.length
          ? `<div class="mt-md"><strong>${escapeHtml(t('inspection.history.generatedWos'))}:</strong>${generatedWOs.map((id) => `<a href="#/workorders/${escapeHtml(id)}" class="btn btn-secondary btn-sm" onclick="document.querySelector('.modal-overlay')?.click();">${escapeHtml(id.slice(0, 8))}</a>`).join(' ')}</div>`
          : ''
      }
    `,
    footer: `<button type="button" class="btn btn-secondary" id="record-detail-close">${escapeHtml(t('common.close'))}</button>`,
  });

  const closeBtn = document.getElementById('record-detail-close');
  if (closeBtn) closeBtn.addEventListener('click', () => Modal.close());
}

/** 掛載事件 */
export function mount(_params) {
  Layout.mount();

  const eqFilter = document.getElementById('hist-eq-filter');
  const dateFrom = document.getElementById('hist-date-from');
  const dateTo = document.getElementById('hist-date-to');
  const statusFilter = document.getElementById('hist-status-filter');
  const resetBtn = document.getElementById('hist-reset');

  if (eqFilter) {
    eqFilter.addEventListener('change', (e) => {
      _filters.equipmentId = e.target.value;
      refreshTable();
    });
  }
  if (dateFrom) {
    dateFrom.addEventListener('change', (e) => {
      _filters.dateFrom = e.target.value;
      refreshTable();
    });
  }
  if (dateTo) {
    dateTo.addEventListener('change', (e) => {
      _filters.dateTo = e.target.value;
      refreshTable();
    });
  }
  if (statusFilter) {
    statusFilter.addEventListener('change', (e) => {
      _filters.status = e.target.value;
      refreshTable();
    });
  }
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      _filters = { equipmentId: '', dateFrom: '', dateTo: '', status: '' };
      if (eqFilter) eqFilter.value = '';
      if (dateFrom) dateFrom.value = '';
      if (dateTo) dateTo.value = '';
      if (statusFilter) statusFilter.value = '';
      refreshTable();
    });
  }

  // 初始綁定列點擊
  const filtered = filterRecords();
  Table.bindRowClicks((row) => showRecordDetail(row), filtered);
  bindViewDetailButtons(filtered);
}

export default { render, mount };
