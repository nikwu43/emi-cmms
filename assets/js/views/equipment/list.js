// ===== 設備台賬清單 =====
// 提供搜尋列、區域篩選、狀態篩選，並以表格呈現設備清單。
// 點擊列可進入設備詳情；主管/管理員可新增設備。

import * as Layout from '../../components/layout.js';
import * as Table from '../../components/table.js';
import * as Badge from '../../components/statusBadge.js';
import * as Empty from '../../components/emptyState.js';
import * as Equipment from '../../models/equipment.js';
import { getCurrentUser } from '../../core/store.js';
import { t } from '../../core/i18n.js';
import { equipmentStatusMap, categoryLabel, escapeHtml, tr } from '../../core/utils.js';

// 模組層級暫存：目前設備資料與篩選狀態，供重新渲染表格使用
let _allEquipment = [];
let _filters = { keyword: '', area: '', status: '' };

/**
 * 渲染設備清單頁。
 */
export async function render(_params) {
  const user = getCurrentUser();
  const canEdit = user && ['supervisor', 'admin'].includes(user.role);

  _allEquipment = await Equipment.list();
  _filters = { keyword: '', area: '', status: '' };

  // 區域清單（去重）
  const areas = [...new Set(_allEquipment.map((e) => e.area).filter(Boolean))].sort();
  // 狀態清單
  const statuses = Object.keys(equipmentStatusMap);

  const areaOptions = areas
    .map((a) => {
      const eq = _allEquipment.find((e) => e.area === a);
      const label = eq && eq.areaKey ? t(eq.areaKey) : a;
      return `<option value="${escapeHtml(a)}">${escapeHtml(label)}</option>`;
    })
    .join('');
  const statusOptions = statuses
    .map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(t(`status.${k}`))}</option>`)
    .join('');

  const addBtn = canEdit
    ? `<a href="#/equipment/new" class="btn btn-primary">+ ${escapeHtml(t('equipment.addTitle'))}</a>`
    : '';

  const content = `
    <div class="filter-bar">
      <input
        type="text"
        id="eq-search"
        class="form-input"
        placeholder="${escapeHtml(t('equipment.list.searchPlaceholder'))}"
        style="min-width:220px;flex:1;"
        value=""
      >
      <select id="eq-area-filter" class="form-select">
        <option value="">${escapeHtml(t('common.allAreas'))}</option>
        ${areaOptions}
      </select>
      <select id="eq-status-filter" class="form-select">
        <option value="">${escapeHtml(t('common.allStatuses'))}</option>
        ${statusOptions}
      </select>
      ${addBtn}
    </div>
    <div id="equipment-table-container">
      ${renderTable(_allEquipment)}
    </div>
  `;

  return Layout.wrap(content, t('nav.equipmentLedger'));
}

/** 依篩選條件過濾設備清單 */
function filterEquipment() {
  const { keyword, area, status } = _filters;
  return _allEquipment.filter((e) => {
    if (area && e.area !== area) return false;
    if (status && e.status !== status) return false;
    if (keyword) {
      const kw = keyword.toLowerCase();
      const hay = `${e.code || ''} ${tr(e, 'name')} ${e.fullName || ''} ${e.location || ''} ${categoryLabel(e.category)}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
}

/** 渲染設備表格 HTML */
function renderTable(rows) {
  if (rows.length === 0) {
    return Empty.render('📋', t('equipment.list.empty'), t('equipment.addTitle'), '#/equipment/new');
  }

  const columns = [
    { key: 'code', label: t('equipment.fields.code') },
    { key: 'name', label: t('equipment.fields.name'), render: (v, row) => escapeHtml(tr(row, 'name')) },
    { key: 'category', label: t('equipment.fields.category'), render: (v) => escapeHtml(categoryLabel(v)) },
    { key: 'area', label: t('equipment.fields.area'), render: (v, row) => escapeHtml(tr(row, 'area')) },
    {
      key: 'status',
      label: t('common.status'),
      render: (value) => Badge.render(value, 'equipment'),
    },
    {
      key: 'actions',
      label: t('common.actions'),
      render: (_v, row) =>
        `<a href="#/equipment/${escapeHtml(row.id)}" class="btn btn-secondary btn-sm no-row-click">${escapeHtml(t('common.view'))}</a>`,
    },
  ];

  return Table.render({
    columns,
    rows,
    onRowClick: (row) => {
      location.hash = `#/equipment/${row.id}`;
    },
  });
}

/** 重新渲染表格區塊（篩選變更時呼叫） */
function refreshTable() {
  const container = document.getElementById('equipment-table-container');
  if (!container) return;
  const filtered = filterEquipment();
  container.innerHTML = renderTable(filtered);
  Table.bindRowClicks(
    (row) => {
      location.hash = `#/equipment/${row.id}`;
    },
    filtered
  );
}

/** 掛載事件 */
export function mount(_params) {
  Layout.mount();

  const searchInput = document.getElementById('eq-search');
  const areaFilter = document.getElementById('eq-area-filter');
  const statusFilter = document.getElementById('eq-status-filter');

  if (searchInput) {
    let timer;
    searchInput.addEventListener('input', (e) => {
      clearTimeout(timer);
      const val = e.target.value;
      timer = setTimeout(() => {
        _filters.keyword = val;
        refreshTable();
      }, 250);
    });
  }

  if (areaFilter) {
    areaFilter.addEventListener('change', (e) => {
      _filters.area = e.target.value;
      refreshTable();
    });
  }

  if (statusFilter) {
    statusFilter.addEventListener('change', (e) => {
      _filters.status = e.target.value;
      refreshTable();
    });
  }

  // 初始綁定列點擊
  Table.bindRowClicks((row) => {
    location.hash = `#/equipment/${row.id}`;
  });
}

export default { render, mount };
