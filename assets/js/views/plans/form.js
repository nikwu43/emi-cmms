// ===== 巡檢計劃新增/編輯表單視圖 =====
// 支援新增（/plans/new）與編輯（/plans/:id/edit）兩種模式。
// 表單欄位：名稱、設備多選、標準多選、頻率、自訂天數、巡檢員多選、起訖日期、啟用狀態。

import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Empty from '../../components/emptyState.js';
import * as Plan from '../../models/inspectionPlan.js';
import * as Equipment from '../../models/equipment.js';
import * as Standard from '../../models/standard.js';
import * as User from '../../models/user.js';
import { formatDate, escapeHtml, frequencyMap , tr} from '../../core/utils.js';
import { t } from '../../core/i18n.js';

// 暫存當前路由參數，供重繪時使用
let _params = null;

/** 可指派為巡檢員的角色（巡檢員、維修技術員、主管） */
const ASSIGNABLE_ROLES = ['inspector', 'technician', 'supervisor'];

/**
 * 渲染表單頁面。
 * @param {Object} [params] - 路由參數；含 id 時為編輯模式
 * @returns {Promise<string>} 完整頁面 HTML
 */
export async function render(params = {}) {
  _params = params;
  const isEdit = !!params.id;

  // 編輯模式時載入既有計劃；同時載入設備、標準、使用者清單供選取
  const [existing, equipmentList, standards, users] = await Promise.all([
    isEdit ? Plan.getById(params.id) : Promise.resolve(null),
    Equipment.list(),
    Standard.list(),
    User.list(),
  ]);

  // 編輯模式但找不到計劃 → 顯示空狀態
  if (isEdit && !existing) {
    const empty = Empty.render('🔍', t('plan.detail.notFound'), t('plan.detail.backToList'), '#/plans');
    return Layout.wrap(empty, t('plan.form.titleEdit'));
  }

  // 可指派人員（依角色過濾）
  const assignableUsers = users.filter((u) => ASSIGNABLE_ROLES.includes(u.role));

  // 表單預設值（編輯模式使用既有資料）
  const v = existing || {};
  const frequency = v.frequency || 'weekly';
  const customDays = v.customDays || 14;
  const startDate = v.startDate ? formatDate(v.startDate) : formatDate(new Date());
  const endDate = v.endDate ? formatDate(v.endDate) : '';
  const active = v.active !== false;
  const selectedEqIds = new Set(v.equipmentIds || []);
  const selectedStdIds = new Set(v.standardIds || []);
  const selectedInspectorIds = new Set(v.inspectorIds || []);

  // 設備多選清單
  const equipmentCheckboxes = equipmentList.length
    ? equipmentList
        .map((eq) => {
          const checked = selectedEqIds.has(eq.id) ? 'checked' : '';
          const label = `${tr(eq, 'name') || eq.code || eq.id}${eq.code ? ' (' + eq.code + ')' : ''}`;
          return `<label class="checkbox-item"><input type="checkbox" name="equipmentIds" value="${escapeHtml(eq.id)}" ${checked}> ${escapeHtml(label)}</label>`;
        })
        .join('')
    : `<p class="text-muted" style="margin:0;">${t('plan.form.noEquipment')}</p>`;

  // 標準多選清單
  const standardCheckboxes = standards.length
    ? standards
        .map((s) => {
          const checked = selectedStdIds.has(s.id) ? 'checked' : '';
          return `<label class="checkbox-item"><input type="checkbox" name="standardIds" value="${escapeHtml(s.id)}" ${checked}> ${escapeHtml(tr(s, 'name') || s.id)}</label>`;
        })
        .join('')
    : `<p class="text-muted" style="margin:0;">${t('plan.form.noStandards')}</p>`;

  // 巡檢員多選清單
  const inspectorCheckboxes = assignableUsers.length
    ? assignableUsers
        .map((u) => {
          const checked = selectedInspectorIds.has(u.id) ? 'checked' : '';
          const label = `${u.name || u.employeeId || u.id} (${t(`roles.${u.role}`)})`;
          return `<label class="checkbox-item"><input type="checkbox" name="inspectorIds" value="${escapeHtml(u.id)}" ${checked}> ${escapeHtml(label)}</label>`;
        })
        .join('')
    : `<p class="text-muted" style="margin:0;">${t('plan.form.noAssignable')}</p>`;

  // 頻率選項
  const frequencyOptions = Object.keys(frequencyMap)
    .map((key) => `<option value="${key}" ${key === frequency ? 'selected' : ''}>${escapeHtml(t(`plan.frequency.${key}`))}</option>`)
    .join('');

  const content = `
    <div class="flex items-center gap-md mb-lg flex-wrap">
      <a href="#${isEdit ? `/plans/${params.id}` : '/plans'}" class="btn btn-secondary btn-sm">← ${t('common.back')}</a>
      <h2 class="page-title" style="margin:0;">${isEdit ? t('plan.form.titleEdit') : t('plan.form.titleNew')}</h2>
    </div>

    <form id="plan-form" class="card">
      <div class="form-group">
        <label class="form-label" for="plan-name">${t('plan.form.name')} <span style="color:var(--color-fault);">*</span></label>
        <input type="text" id="plan-name" name="name" class="form-input" value="${escapeHtml(v.name || '')}" placeholder="${t('plan.form.namePlaceholder')}" required>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label class="form-label" for="plan-frequency">${t('plan.common.frequency')} <span style="color:var(--color-fault);">*</span></label>
          <select id="plan-frequency" name="frequency" class="form-select">
            ${frequencyOptions}
          </select>
        </div>
        <div class="form-group" id="custom-days-group" style="${frequency === 'custom' ? '' : 'display:none;'}">
          <label class="form-label" for="plan-customDays">${t('plan.form.customDays')}</label>
          <input type="number" id="plan-customDays" name="customDays" class="form-input" value="${customDays}" min="1" max="365">
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label class="form-label" for="plan-startDate">${t('plan.common.startDate')}</label>
          <input type="date" id="plan-startDate" name="startDate" class="form-input" value="${startDate}">
        </div>
        <div class="form-group">
          <label class="form-label" for="plan-endDate">${t('plan.form.endDateOptional')}</label>
          <input type="date" id="plan-endDate" name="endDate" class="form-input" value="${endDate}">
        </div>
      </div>

      <div class="form-group">
        <label class="form-label">${t('plan.form.equipmentMulti')}</label>
        <div class="checkbox-list">${equipmentCheckboxes}</div>
      </div>

      <div class="form-group">
        <label class="form-label">${t('plan.form.standardsMulti')}</label>
        <div class="checkbox-list">${standardCheckboxes}</div>
      </div>

      <div class="form-group">
        <label class="form-label">${t('plan.form.inspectorsMulti')}</label>
        <div class="checkbox-list">${inspectorCheckboxes}</div>
      </div>

      <div class="form-group">
        <label class="checkbox-item"><input type="checkbox" id="plan-active" name="active" ${active ? 'checked' : ''}> ${t('plan.form.activeLabel')}</label>
      </div>

      <div class="flex gap-md mt-lg">
        <button type="submit" class="btn btn-primary" id="plan-save-btn">${isEdit ? t('plan.form.saveBtn') : t('plan.form.createBtn')}</button>
        <a href="#${isEdit ? `/plans/${params.id}` : '/plans'}" class="btn btn-secondary">${t('common.cancel')}</a>
      </div>
    </form>

    <style>
      .checkbox-list {
        max-height: 220px; overflow-y: auto;
        border: 1px solid var(--color-border); border-radius: var(--radius-md);
        padding: var(--space-sm) var(--space-md); background: var(--color-bg);
      }
      .checkbox-item {
        display: flex; align-items: center; gap: var(--space-sm);
        padding: var(--space-xs) 0; cursor: pointer; font-size: var(--font-sm);
      }
      .checkbox-item input { cursor: pointer; }
    </style>
  `;

  return Layout.wrap(content, isEdit ? t('plan.form.titleEdit') : t('plan.form.titleNew'));
}

/**
 * 掛載表單事件：頻率切換顯示自訂天數、表單送出儲存。
 */
export function mount() {
  Layout.mount();
  const form = document.getElementById('plan-form');
  if (!form) return;

  const frequencySelect = document.getElementById('plan-frequency');
  const customDaysGroup = document.getElementById('custom-days-group');

  // 頻率切換 → 顯示/隱藏自訂天數欄位
  frequencySelect.addEventListener('change', () => {
    customDaysGroup.style.display = frequencySelect.value === 'custom' ? '' : 'none';
  });

  // 表單送出
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById('plan-save-btn');
    saveBtn.disabled = true;
    saveBtn.textContent = t('plan.form.saving');

    try {
      // 收集多選值
      const equipmentIds = Array.from(form.querySelectorAll('input[name="equipmentIds"]:checked')).map((i) => i.value);
      const standardIds = Array.from(form.querySelectorAll('input[name="standardIds"]:checked')).map((i) => i.value);
      const inspectorIds = Array.from(form.querySelectorAll('input[name="inspectorIds"]:checked')).map((i) => i.value);

      const name = document.getElementById('plan-name').value.trim();
      if (!name) {
        Toast.show(t('plan.form.warnName'), 'warning');
        saveBtn.disabled = false;
        saveBtn.textContent = _params.id ? t('plan.form.saveBtn') : t('plan.form.createBtn');
        return;
      }
      if (equipmentIds.length === 0) {
        Toast.show(t('plan.form.warnEquipment'), 'warning');
        saveBtn.disabled = false;
        saveBtn.textContent = _params.id ? t('plan.form.saveBtn') : t('plan.form.createBtn');
        return;
      }
      if (inspectorIds.length === 0) {
        Toast.show(t('plan.form.warnInspector'), 'warning');
        saveBtn.disabled = false;
        saveBtn.textContent = _params.id ? t('plan.form.saveBtn') : t('plan.form.createBtn');
        return;
      }

      const frequency = frequencySelect.value;
      const data = {
        name,
        equipmentIds,
        standardIds,
        frequency,
        customDays: frequency === 'custom' ? Number(document.getElementById('plan-customDays').value) || 14 : null,
        inspectorIds,
        startDate: document.getElementById('plan-startDate').value || undefined,
        endDate: document.getElementById('plan-endDate').value || null,
        active: document.getElementById('plan-active').checked,
      };

      let saved;
      if (_params.id) {
        saved = await Plan.update(_params.id, data);
        Toast.show(t('plan.msg.updated'), 'success');
      } else {
        saved = await Plan.create(data);
        Toast.show(t('plan.msg.created'), 'success');
      }
      // 儲存後導向詳情頁
      location.hash = `#/plans/${saved.id}`;
    } catch (err) {
      Toast.show(t('plan.msg.saveFail') + (err.message || err), 'error');
      saveBtn.disabled = false;
      saveBtn.textContent = _params.id ? t('plan.form.saveBtn') : t('plan.form.createBtn');
    }
  });
}
