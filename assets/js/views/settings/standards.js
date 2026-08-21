// ===== 巡檢標準庫視圖 =====
// 維護巡檢標準項目：新增、編輯、刪除。標準項目供巡檢計劃與設備範本引用。
// 表單依類型動態顯示對應欄位（數值範圍、列舉選項等）。
// 對應路由：/settings/standards

import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Table from '../../components/table.js';
import * as Modal from '../../components/modal.js';
import * as Empty from '../../components/emptyState.js';
import * as Confirm from '../../components/confirmDialog.js';
import * as Standard from '../../models/standard.js';
import { getCurrentUser } from '../../core/store.js';
import { t } from '../../core/i18n.js';
import { escapeHtml , tr} from '../../core/utils.js';

// 標準類型（順序即為表單下拉選單順序）
const TYPE_KEYS = ['numeric', 'boolean', 'text', 'enum'];
/** 取得當前語系的類型文字對照表 */
function typeLabels() {
  return {
    numeric: t('settings.standards.type.numeric'),
    boolean: t('settings.standards.type.boolean'),
    text: t('settings.standards.type.text'),
    enum: t('settings.standards.type.enum'),
  };
}
// 類型徽章配色
const TYPE_BADGE = {
  numeric: { bg: '#dbeafe', color: '#1e40af' },
  boolean: { bg: '#dcfce7', color: '#166534' },
  text: { bg: '#f3f4f6', color: '#374151' },
  enum: { bg: '#fef3c7', color: '#92400e' },
};

/** 產生類型徽章 HTML */
function typeBadge(type) {
  const label = typeLabels()[type] || type || '-';
  const c = TYPE_BADGE[type] || { bg: '#f3f4f6', color: '#374151' };
  return `<span class="badge" style="background:${c.bg};color:${c.color};">${escapeHtml(label)}</span>`;
}

/** 權限檢查：僅管理員可存取 */
function requireAdmin() {
  const user = getCurrentUser();
  return user?.role === 'admin';
}

/**
 * 渲染巡檢標準庫頁面。
 * @returns {Promise<string>} 完整頁面 HTML
 */
export async function render() {
  // 非管理員 → 顯示無權限提示
  if (!requireAdmin()) {
    const denied = Empty.render('🚫', t('settings.noPermission'), t('settings.backHome'), '#/dashboard');
    return Layout.wrap(denied, t('nav.standards'));
  }

  const standards = await Standard.list();

  const headerHtml = `
    <div class="flex justify-between items-center mb-lg flex-wrap gap-md">
      <div>
        <h2 class="page-title" style="margin-bottom:0.25rem;">${escapeHtml(t('nav.standards'))}</h2>
        <p class="text-muted" style="margin:0;">${escapeHtml(t('settings.standards.count', { count: standards.length }))}</p>
      </div>
      <button class="btn btn-primary" id="btn-new-standard">＋ ${escapeHtml(t('settings.standards.addBtn'))}</button>
    </div>
  `;

  if (standards.length === 0) {
    const empty = Empty.render('📚', t('settings.standards.empty'));
    return Layout.wrap(`${headerHtml}${empty}`, t('nav.standards'));
  }

  // 依名稱排序
  standards.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'zh-Hant'));

  const columns = [
    { key: 'name', label: t('settings.standards.colName'), render: (v, row) => `<strong>${escapeHtml(tr(row, 'name') || t('settings.standards.unnamed'))}</strong>` },
    { key: 'type', label: t('settings.standards.colType'), width: '90px', render: (v) => typeBadge(v) },
    { key: 'unit', label: t('settings.standards.colUnit'), width: '90px', render: (v) => escapeHtml(v || '-') },
    {
      key: 'min',
      label: t('settings.standards.colRange'),
      render: (v, row) => {
        if (row.type === 'numeric') {
          const min = row.min != null ? row.min : '';
          const max = row.max != null ? row.max : '';
          if (min !== '' || max !== '') return `${min} ~ ${max}`;
          return '-';
        }
        if (row.type === 'enum') return escapeHtml(t('settings.standards.optionsCount', { count: (row.enumOptions || []).length }));
        return '-';
      },
    },
    {
      key: 'required',
      label: t('settings.standards.required'),
      width: '80px',
      render: (v) =>
        v !== false
          ? `<span class="badge badge-done">${escapeHtml(t('settings.standards.required'))}</span>`
          : `<span class="badge badge-closed">${escapeHtml(t('settings.standards.optional'))}</span>`,
    },
    {
      key: 'id',
      label: t('settings.colActions'),
      width: '150px',
      render: (v, row) =>
        `<button class="btn btn-sm btn-secondary edit-standard no-row-click" data-id="${escapeHtml(v)}" style="margin-right:4px;">${escapeHtml(t('common.edit'))}</button>` +
        `<button class="btn btn-sm btn-danger delete-standard no-row-click" data-id="${escapeHtml(v)}" data-name="${escapeHtml(row.name || '')}">${escapeHtml(t('common.delete'))}</button>`,
    },
  ];

  const tableHtml = Table.render({ columns, rows: standards });

  return Layout.wrap(`${headerHtml}${tableHtml}`, t('nav.standards'));
}

/**
 * 掛載頁面事件：新增按鈕、編輯/刪除按鈕。
 */
export function mount() {
  Layout.mount();
  Table.bindRowClicks();

  // 新增標準項目按鈕
  document.getElementById('btn-new-standard')?.addEventListener('click', () => openStandardModal());

  // 編輯按鈕
  document.querySelectorAll('.edit-standard').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openStandardModal(btn.dataset.id);
    });
  });

  // 刪除按鈕
  document.querySelectorAll('.delete-standard').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      const name = btn.dataset.name;
      Confirm.show({
        title: t('settings.standards.deleteTitle'),
        message: t('settings.standards.deleteMsg', { name }),
        confirmText: t('common.delete'),
        confirmClass: 'btn-danger',
        onConfirm: async () => {
          try {
            await Standard.remove_(id);
            Toast.show(t('settings.standards.deleted'), 'success');
            refresh();
          } catch (err) {
            Toast.show(t('settings.deleteFailed') + ': ' + (err.message || err), 'error');
          }
        },
      });
    });
  });
}

/**
 * 開啟標準項目新增/編輯 Modal 表單。
 * @param {string} [standardId] - 傳入則為編輯模式
 */
async function openStandardModal(standardId) {
  const isEdit = !!standardId;
  let std = null;
  if (isEdit) {
    std = await Standard.getById(standardId);
    if (!std) {
      Toast.show(t('settings.standards.notFound'), 'error');
      return;
    }
  }

  const labels = typeLabels();
  const typeOptions = TYPE_KEYS
    .map((k) => `<option value="${k}" ${std?.type === k ? 'selected' : ''}>${escapeHtml(labels[k])}</option>`)
    .join('');
  const enumText = (std?.enumOptions || []).join('\n');

  const body = `
    <form id="standard-form">
      <div class="form-group">
        <label class="form-label" for="s-name">${escapeHtml(t('settings.standards.colName'))} <span style="color:var(--color-fault);">*</span></label>
        <input type="text" id="s-name" class="form-input" value="${escapeHtml(std?.name || '')}" required>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label" for="s-type">${escapeHtml(t('settings.standards.colType'))}</label>
          <select id="s-type" class="form-select">${typeOptions}</select>
        </div>
        <div class="form-group">
          <label class="form-label" for="s-unit">${escapeHtml(t('settings.standards.colUnit'))}</label>
          <input type="text" id="s-unit" class="form-input" value="${escapeHtml(std?.unit || '')}" placeholder="${escapeHtml(t('settings.standards.unitPlaceholder'))}">
        </div>
      </div>

      <div class="form-group" id="s-range-group">
        <label class="form-label">${escapeHtml(t('settings.standards.rangeLabel'))}</label>
        <div class="form-row">
          <div>
            <input type="number" id="s-min" class="form-input" value="${std?.min ?? ''}" placeholder="${escapeHtml(t('settings.standards.minPlaceholder'))}" step="any">
          </div>
          <div>
            <input type="number" id="s-max" class="form-input" value="${std?.max ?? ''}" placeholder="${escapeHtml(t('settings.standards.maxPlaceholder'))}" step="any">
          </div>
        </div>
      </div>

      <div class="form-group" id="s-value-group">
        <label class="form-label" for="s-standardValue">${escapeHtml(t('settings.standards.standardValue'))}</label>
        <input type="text" id="s-standardValue" class="form-input" value="${escapeHtml(std?.standardValue != null ? String(std.standardValue) : '')}" placeholder="${escapeHtml(t('settings.standards.standardValue'))}">
      </div>

      <div class="form-group" id="s-enum-group">
        <label class="form-label" for="s-enumOptions">${escapeHtml(t('settings.standards.enumLabel'))}</label>
        <textarea id="s-enumOptions" class="form-textarea" placeholder="${t('settings.standards.enumPlaceholder')}">${escapeHtml(enumText)}</textarea>
      </div>

      <div class="form-group">
        <label class="form-label" for="s-description">${escapeHtml(t('settings.standards.description'))}</label>
        <textarea id="s-description" class="form-textarea" placeholder="${escapeHtml(t('settings.standards.descPlaceholder'))}">${escapeHtml(tr(std, 'description') || '')}</textarea>
      </div>

      <div class="form-group">
        <label style="display:flex;align-items:center;gap:0.5rem;cursor:pointer;">
          <input type="checkbox" id="s-required" ${std?.required !== false ? 'checked' : ''}> ${escapeHtml(t('settings.standards.requiredItem'))}
        </label>
      </div>
    </form>
  `;
  const footer = `
    <button type="button" class="btn btn-secondary" id="s-cancel">${escapeHtml(t('common.cancel'))}</button>
    <button type="button" class="btn btn-primary" id="s-save">${escapeHtml(isEdit ? t('settings.saveChanges') : t('settings.standards.createBtn'))}</button>
  `;

  Modal.show({ title: isEdit ? t('settings.standards.editTitle') : t('settings.standards.addBtn'), body, footer });

  // ---- 依類型動態顯示/隱藏欄位 ----
  const typeSelect = document.getElementById('s-type');
  const rangeGroup = document.getElementById('s-range-group');
  const valueGroup = document.getElementById('s-value-group');
  const enumGroup = document.getElementById('s-enum-group');

  function syncTypeFields() {
    const t = typeSelect.value;
    rangeGroup.style.display = t === 'numeric' ? '' : 'none';
    valueGroup.style.display = t === 'numeric' || t === 'enum' ? '' : 'none';
    enumGroup.style.display = t === 'enum' ? '' : 'none';
  }
  syncTypeFields();
  typeSelect.addEventListener('change', syncTypeFields);

  // 綁定按鈕
  document.getElementById('s-cancel')?.addEventListener('click', () => Modal.close());
  document.getElementById('s-save')?.addEventListener('click', async () => {
    const saveBtn = document.getElementById('s-save');
    const name = document.getElementById('s-name').value.trim();
    if (!name) {
      Toast.show(t('settings.standards.nameRequired'), 'warning');
      return;
    }
    saveBtn.disabled = true;
    saveBtn.textContent = t('settings.saving');
    try {
      const type = typeSelect.value;
      const data = {
        name,
        type,
        unit: document.getElementById('s-unit').value.trim(),
        description: document.getElementById('s-description').value.trim(),
        required: document.getElementById('s-required').checked,
      };
      // 依類型收集對應欄位
      if (type === 'numeric') {
        const minVal = document.getElementById('s-min').value;
        const maxVal = document.getElementById('s-max').value;
        data.min = minVal !== '' ? Number(minVal) : null;
        data.max = maxVal !== '' ? Number(maxVal) : null;
        const sv = document.getElementById('s-standardValue').value;
        data.standardValue = sv !== '' ? Number(sv) : null;
        data.enumOptions = [];
      } else if (type === 'enum') {
        data.enumOptions = document
          .getElementById('s-enumOptions')
          .value.split('\n')
          .map((s) => s.trim())
          .filter(Boolean);
        const sv = document.getElementById('s-standardValue').value.trim();
        data.standardValue = sv !== '' ? sv : null;
        data.min = null;
        data.max = null;
      } else {
        data.min = null;
        data.max = null;
        data.standardValue = null;
        data.enumOptions = [];
      }

      if (isEdit) {
        await Standard.update(standardId, data);
        Toast.show(t('settings.standards.updated'), 'success');
      } else {
        await Standard.create(data);
        Toast.show(t('settings.standards.created'), 'success');
      }
      Modal.close();
      refresh();
    } catch (err) {
      Toast.show(t('settings.saveFailed') + ': ' + (err.message || err), 'error');
      saveBtn.disabled = false;
      saveBtn.textContent = isEdit ? t('settings.saveChanges') : t('settings.standards.createBtn');
    }
  });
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
