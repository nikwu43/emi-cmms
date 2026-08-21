// ===== 維修保養計劃詳情視圖 =====
// 顯示保養計劃資訊、檢查項目清單，可勾選完成保養，並檢視歷次保養紀錄。
// 對應路由：/maintenance/:id

import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Modal from '../../components/modal.js';
import * as Empty from '../../components/emptyState.js';
import * as Confirm from '../../components/confirmDialog.js';
import * as Maintenance from '../../models/maintenance.js';
import * as Equipment from '../../models/equipment.js';
import * as User from '../../models/user.js';
import { getCurrentUser } from '../../core/store.js';
import { formatDateTime, escapeHtml , tr} from '../../core/utils.js';
import { t } from '../../core/i18n.js';

// 暫存路由參數與當前計劃，供重繪與事件使用
let _params = null;
let _plan = null;

// 保養類型鍵值（顯示文字取自語系字典 maintenance.type.*）
const TYPE_KEYS = ['periodic', 'runtime', 'condition'];

/** 取得保養類型的當前語系顯示文字 */
function typeLabel(type) {
  return TYPE_KEYS.includes(type) ? t(`maintenance.type.${type}`) : (type || '-');
}

/** 取得檢查項目名稱（相容字串與物件格式） */
function checklistItemName(item) {
  if (item == null) return '';
  if (typeof item === 'string') return item;
  if (typeof item === 'object') return item.name || item.label || item.value || '';
  return String(item);
}

/** 取得檢查項目是否已完成（相容物件格式） */
function checklistItemDone(item) {
  if (item && typeof item === 'object') return !!item.done;
  return false;
}

/**
 * 渲染保養計劃詳情頁面。
 * @param {Object} params - 路由參數，需含 id
 * @returns {Promise<string>} 完整頁面 HTML
 */
export async function render(params = {}) {
  _params = params;
  const plan = await Maintenance.getById(params.id);
  _plan = plan;

  // 找不到計劃 → 顯示空狀態
  if (!plan) {
    const empty = Empty.render('🔍', t('maintenance.detail.notFound'), t('maintenance.detail.backToList'), '#/maintenance');
    return Layout.wrap(empty, t('maintenance.detail.title'));
  }

  // 載入設備與使用者資料以解析名稱
  const [equipment, users] = await Promise.all([
    plan.equipmentId ? Equipment.getById(plan.equipmentId) : Promise.resolve(null),
    User.list(),
  ]);
  const userMap = {};
  for (const u of users) userMap[u.id] = u.name || u.employeeId || t('common.unknown');

  const eqName = equipment ? tr(equipment, 'name') || equipment.code : t('common.unknownEquipment');
  const assigneeName = userMap[plan.assigneeId] || t('common.unassigned');
  const checklist = plan.checklist || [];

  // ---- 計劃資訊卡片 ----
  const infoHtml = `
    <div class="card mb-lg">
      <div class="card-header">
        <h3 class="card-title">${escapeHtml(tr(plan, 'name') || t('maintenance.detail.unnamedPlan'))}</h3>
        <span class="badge ${plan.active !== false ? 'badge-normal' : 'badge-closed'}">${escapeHtml(plan.active !== false ? t('maintenance.detail.active') : t('maintenance.detail.inactive'))}</span>
      </div>
      <div class="eq-info-grid">
        <div class="eq-info-item"><div class="info-label">${escapeHtml(t('maintenance.field.equipment'))}</div><div class="info-value">${escapeHtml(eqName)}</div></div>
        <div class="eq-info-item"><div class="info-label">${escapeHtml(t('maintenance.field.maintenanceType'))}</div><div class="info-value">${escapeHtml(typeLabel(plan.type))}</div></div>
        <div class="eq-info-item"><div class="info-label">${escapeHtml(t('maintenance.field.cycle'))}</div><div class="info-value">${plan.cycleDays || 30} ${escapeHtml(t('common.daysUnit'))}</div></div>
        <div class="eq-info-item"><div class="info-label">${escapeHtml(t('maintenance.field.nextDue'))}</div><div class="info-value">${plan.nextDueAt ? formatDateTime(plan.nextDueAt) : '-'}</div></div>
        <div class="eq-info-item"><div class="info-label">${escapeHtml(t('maintenance.field.assignee'))}</div><div class="info-value">${escapeHtml(assigneeName)}</div></div>
        <div class="eq-info-item"><div class="info-label">${escapeHtml(t('maintenance.field.lastDone'))}</div><div class="info-value">${plan.lastDoneAt ? formatDateTime(plan.lastDoneAt) : escapeHtml(t('maintenance.detail.neverDone'))}</div></div>
      </div>
      <div class="flex gap-md mt-md flex-wrap">
        <button type="button" class="btn btn-success btn-sm" id="btn-complete">✓ ${escapeHtml(t('maintenance.detail.complete'))}</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-edit">✏ ${escapeHtml(t('maintenance.detail.editPlan'))}</button>
        <button type="button" class="btn btn-danger btn-sm" id="btn-delete">${escapeHtml(t('maintenance.detail.deletePlan'))}</button>
      </div>
    </div>
  `;

  // ---- 檢查項目清單 ----
  const checklistHtml = checklist.length
    ? checklist
        .map((item, i) => {
          const name = checklistItemName(item);
          const done = checklistItemDone(item);
          return `
        <label class="inspect-item ${done ? 'pass' : ''}" style="display:flex;align-items:center;gap:0.75rem;cursor:pointer;">
          <input type="checkbox" class="checklist-item" data-idx="${i}" ${done ? 'checked' : ''} style="width:18px;height:18px;">
          <span style="flex:1;">${escapeHtml(name)}</span>
        </label>`;
        })
        .join('')
    : Empty.render('📝', t('maintenance.detail.noChecklist'));

  // ---- 歷次保養紀錄 ----
  // 由於 model 僅保存最近一次完成時間，此處呈現最近保養資訊
  const historyHtml = plan.lastDoneAt
    ? `
      <div class="timeline">
        <div class="timeline-item done">
          <div class="timeline-time">${formatDateTime(plan.lastDoneAt)}</div>
          <div class="timeline-action">${escapeHtml(t('maintenance.detail.maintenanceDone'))}</div>
          <div class="timeline-note">${escapeHtml(t('maintenance.field.assignee'))}: ${escapeHtml(assigneeName)}　${escapeHtml(t('maintenance.field.nextDue'))}: ${plan.nextDueAt ? formatDateTime(plan.nextDueAt) : '-'}</div>
        </div>
      </div>`
    : Empty.render('🗂', t('maintenance.detail.noHistory'));

  const content = `
    <div class="flex items-center gap-md mb-lg flex-wrap">
      <a href="#/maintenance" class="btn btn-secondary btn-sm">← ${escapeHtml(t('maintenance.detail.backToList'))}</a>
      <h2 class="page-title" style="margin:0;">${escapeHtml(t('maintenance.detail.title'))}</h2>
    </div>

    ${infoHtml}

    <div class="grid grid-2">
      <div class="card">
        <h3 class="section-title">${escapeHtml(t('maintenance.detail.checklistTitle'))}（${checklist.length}）</h3>
        ${checklistHtml}
        <p class="form-hint mt-md">${escapeHtml(t('maintenance.detail.checklistHint'))}</p>
      </div>
      <div class="card">
        <h3 class="section-title">${escapeHtml(t('maintenance.detail.historyTitle'))}</h3>
        ${historyHtml}
      </div>
    </div>
  `;

  return Layout.wrap(content, t('maintenance.detail.title'));
}

/**
 * 掛載頁面事件：完成保養、編輯、刪除。
 */
export function mount() {
  Layout.mount();

  // 完成保養按鈕
  const completeBtn = document.getElementById('btn-complete');
  if (completeBtn) {
    completeBtn.addEventListener('click', async () => {
      const checkboxes = document.querySelectorAll('.checklist-item');
      const checklist = _plan?.checklist || [];
      // 收集各項目勾選狀態
      const results = Array.from(checkboxes).map((cb, i) => ({
        name: checklistItemName(checklist[i]),
        done: cb.checked,
      }));
      const actor = getCurrentUser()?.name || getCurrentUser()?.employeeId || 'system';
      completeBtn.disabled = true;
      try {
        await Maintenance.complete(_params.id, results, actor);
        Toast.show(t('maintenance.msg.completed'), 'success');
        refresh();
      } catch (err) {
        Toast.show(t('maintenance.msg.completeFailed') + ': ' + (err.message || err), 'error');
        completeBtn.disabled = false;
      }
    });
  }

  // 編輯計劃按鈕 → 開啟 Modal 編輯表單
  const editBtn = document.getElementById('btn-edit');
  if (editBtn) {
    editBtn.addEventListener('click', () => openEditModal());
  }

  // 刪除計劃按鈕
  const deleteBtn = document.getElementById('btn-delete');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', () => {
      Confirm.show({
        title: t('maintenance.detail.deleteTitle'),
        message: t('maintenance.detail.deleteConfirm'),
        confirmText: t('common.delete'),
        confirmClass: 'btn-danger',
        onConfirm: async () => {
          try {
            await Maintenance.remove_(_params.id);
            Toast.show(t('maintenance.msg.deleted'), 'success');
            location.hash = '#/maintenance';
          } catch (err) {
            Toast.show(t('maintenance.msg.deleteFailed') + ': ' + (err.message || err), 'error');
          }
        },
      });
    });
  }
}

/** 開啟編輯保養計劃的 Modal 表單 */
async function openEditModal() {
  const [equipmentList, technicians] = await Promise.all([
    Equipment.list(),
    User.getTechnicians(),
  ]);
  const plan = _plan;

  const eqOptions = equipmentList
    .map((e) => `<option value="${escapeHtml(e.id)}" ${e.id === plan.equipmentId ? 'selected' : ''}>${escapeHtml(tr(e, 'name') || e.code || e.id)}</option>`)
    .join('');
  const techOptions =
    `<option value="">-- ${escapeHtml(t('common.unassigned'))} --</option>` +
    technicians
      .map((tech) => `<option value="${escapeHtml(tech.id)}" ${tech.id === plan.assigneeId ? 'selected' : ''}>${escapeHtml(tech.name || tech.employeeId || tech.id)}</option>`)
      .join('');
  const typeOptions = TYPE_KEYS
    .map((k) => `<option value="${k}" ${k === plan.type ? 'selected' : ''}>${escapeHtml(t(`maintenance.type.${k}`))}</option>`)
    .join('');
  const checklistText = (plan.checklist || []).map(checklistItemName).join('\n');

  const body = `
    <form id="edit-maintenance-form">
      <div class="form-group">
        <label class="form-label" for="e-equipment">${escapeHtml(t('maintenance.field.equipment'))}</label>
        <select id="e-equipment" class="form-select">${eqOptions}</select>
      </div>
      <div class="form-group">
        <label class="form-label" for="e-name">${escapeHtml(t('maintenance.field.planName'))}</label>
        <input type="text" id="e-name" class="form-input" value="${escapeHtml(tr(plan, 'name') || '')}">
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label" for="e-type">${escapeHtml(t('maintenance.field.maintenanceType'))}</label>
          <select id="e-type" class="form-select">${typeOptions}</select>
        </div>
        <div class="form-group">
          <label class="form-label" for="e-cycle">${escapeHtml(t('maintenance.field.cycleDays'))}</label>
          <input type="number" id="e-cycle" class="form-input" value="${plan.cycleDays || 30}" min="1">
        </div>
      </div>
      <div class="form-group">
        <label class="form-label" for="e-assignee">${escapeHtml(t('maintenance.field.assignee'))}</label>
        <select id="e-assignee" class="form-select">${techOptions}</select>
      </div>
      <div class="form-group">
        <label class="form-label" for="e-checklist">${escapeHtml(t('maintenance.field.checklist'))}</label>
        <textarea id="e-checklist" class="form-textarea">${escapeHtml(checklistText)}</textarea>
      </div>
      <div class="form-group">
        <label style="display:flex;align-items:center;gap:0.5rem;cursor:pointer;">
          <input type="checkbox" id="e-active" ${plan.active !== false ? 'checked' : ''}> ${escapeHtml(t('maintenance.field.active'))}
        </label>
      </div>
    </form>
  `;
  const footer = `
    <button type="button" class="btn btn-secondary" id="e-cancel">${escapeHtml(t('common.cancel'))}</button>
    <button type="button" class="btn btn-primary" id="e-save">${escapeHtml(t('common.saveChanges'))}</button>
  `;

  Modal.show({ title: t('maintenance.detail.editTitle'), body, footer });

  document.getElementById('e-cancel')?.addEventListener('click', () => Modal.close());
  document.getElementById('e-save')?.addEventListener('click', async () => {
    const saveBtn = document.getElementById('e-save');
    const name = document.getElementById('e-name').value.trim();
    if (!name) {
      Toast.show(t('maintenance.msg.enterName'), 'warning');
      return;
    }
    saveBtn.disabled = true;
    saveBtn.textContent = t('common.saving');
    try {
      const checklist = document
        .getElementById('e-checklist')
        .value.split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      await Maintenance.update(_params.id, {
        equipmentId: document.getElementById('e-equipment').value,
        name,
        type: document.getElementById('e-type').value,
        cycleDays: Number(document.getElementById('e-cycle').value) || 30,
        assigneeId: document.getElementById('e-assignee').value || '',
        checklist,
        active: document.getElementById('e-active').checked,
      });
      Toast.show(t('maintenance.msg.updated'), 'success');
      Modal.close();
      refresh();
    } catch (err) {
      Toast.show(t('maintenance.msg.updateFailed') + ': ' + (err.message || err), 'error');
      saveBtn.disabled = false;
      saveBtn.textContent = t('common.saveChanges');
    }
  });
}

/** 重新渲染當前頁面 */
async function refresh() {
  const html = await render(_params);
  const app = document.getElementById('app');
  if (app) {
    app.innerHTML = html;
    mount();
  }
}
