// ===== 新增工單視圖 =====
// 提供表單建立工單：選擇設備、故障類型、嚴重程度、描述，
// 並在提交前檢查同設備是否有未結案工單（重複報修提示）。
// 對應路由：/workorders/new

import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Confirm from '../../components/confirmDialog.js';
import * as WorkOrder from '../../models/workOrder.js';
import * as Equipment from '../../models/equipment.js';
import * as FaultType from '../../models/faultType.js';
import { getCurrentUser } from '../../core/store.js';
import { escapeHtml, formatDateTime, tr } from '../../core/utils.js';
import { t } from '../../core/i18n.js';

/**
 * 渲染新增工單頁面。
 * @returns {Promise<string>} 完整頁面 HTML
 */
export async function render() {
  const [equipmentList, faultTypes] = await Promise.all([
    Equipment.list(),
    FaultType.listNames().catch(() => FaultType.DEFAULT_FAULT_TYPES.map((k) => t(`fault.${k}`))),
  ]);

  const eqOptions = equipmentList
    .map((e) => `<option value="${escapeHtml(e.id)}">${escapeHtml(tr(e, 'name') || e.code || e.id)}${e.code ? ' (' + e.code + ')' : ''}</option>`)
    .join('');

  const ftOptions = faultTypes
    .map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`)
    .join('');

  const currentUser = getCurrentUser();
  const reporterName = currentUser ? (currentUser.name || currentUser.employeeId || '') : '';

  const formHtml = `
    <div class="flex items-center gap-md mb-lg flex-wrap">
      <a href="#/workorders" class="btn btn-secondary btn-sm">← ${t('workorder.form.backToList')}</a>
      <h2 class="page-title" style="margin:0;">${t('workorder.form.title')}</h2>
    </div>

    <div class="card" style="max-width:720px;">
      <form id="wo-form">
        <div class="form-group">
          <label class="form-label" for="wo-equipment">${t('nav.equipment')} <span style="color:var(--color-fault);">*</span></label>
          <select id="wo-equipment" class="form-select" required>
            <option value="">-- ${t('workorder.form.selectEquipment')} --</option>
            ${eqOptions}
          </select>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="wo-faulttype">${t('workorder.common.faultType')}</label>
            <select id="wo-faulttype" class="form-select">
              <option value="">-- ${t('common.pleaseSelect')} --</option>
              ${ftOptions}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="wo-severity">${t('common.severity')} <span style="color:var(--color-fault);">*</span></label>
            <select id="wo-severity" class="form-select" required>
              <option value="low">${t('severity.low')} — ${t('workorder.form.slaWithin', { h: 72 })}</option>
              <option value="medium" selected>${t('severity.medium')} — ${t('workorder.form.slaWithin', { h: 24 })}</option>
              <option value="high">${t('severity.high')} — ${t('workorder.form.slaWithin', { h: 8 })}</option>
              <option value="critical">${t('severity.critical')} — ${t('workorder.form.slaWithin', { h: 4 })}</option>
            </select>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="wo-shortdesc">${t('workorder.form.shortDesc')} <span style="color:var(--color-fault);">*</span></label>
          <input type="text" id="wo-shortdesc" class="form-input" maxlength="200"
            placeholder="${t('workorder.form.shortDescPlaceholder')}" required>
        </div>

        <div class="form-group">
          <label class="form-label" for="wo-fulldesc">${t('workorder.common.fullDesc')}</label>
          <textarea id="wo-fulldesc" class="form-textarea" rows="4"
            placeholder="${t('workorder.form.fullDescPlaceholder')}"></textarea>
        </div>

        <div class="form-group">
          <label class="form-label">${t('workorder.common.reporter')}</label>
          <input type="text" class="form-input" value="${escapeHtml(reporterName)}" disabled>
          <p class="form-hint">${t('workorder.form.reporterHint')}</p>
        </div>

        <div class="flex gap-md mt-lg flex-wrap">
          <button type="button" class="btn btn-ai" id="wo-ai">🤖 ${t('ai.woAssist') || 'AI 智能填寫'}</button>
          <button type="button" class="btn btn-secondary" id="wo-cancel">${t('common.cancel')}</button>
          <button type="button" class="btn btn-primary" id="wo-submit">${t('workorder.form.submitBtn')}</button>
        </div>
      </form>
    </div>
  `;

  return Layout.wrap(formHtml, t('workorder.form.title'));
}

/**
 * 掛載頁面事件：取消按鈕、提交按鈕。
 */
export function mount() {
  Layout.mount();

  document.getElementById('wo-cancel')?.addEventListener('click', () => {
    location.hash = '#/workorders';
  });

  // AI 智能填寫：依設備與症狀請本地 Qwen 產出工單建議並回填
  document.getElementById('wo-ai')?.addEventListener('click', async () => {
    if (!window.emiAI) {
      Toast.show(t('ai.notLoaded') || 'AI 助手尚未載入，請稍候或重整頁面', 'warning');
      return;
    }
    const equipmentId = document.getElementById('wo-equipment')?.value || '';
    const symptom = [
      document.getElementById('wo-shortdesc')?.value || '',
      document.getElementById('wo-fulldesc')?.value || '',
    ].join(' ').trim();
    window.emiAI.suggestWorkOrder({ equipmentId, symptom });
  });

  document.getElementById('wo-submit')?.addEventListener('click', async () => {
    const submitBtn = document.getElementById('wo-submit');
    const equipmentId = document.getElementById('wo-equipment').value;
    const faultType = document.getElementById('wo-faulttype').value;
    const severity = document.getElementById('wo-severity').value;
    const shortDesc = document.getElementById('wo-shortdesc').value.trim();
    const fullDesc = document.getElementById('wo-fulldesc').value.trim();

    if (!equipmentId) {
      Toast.show(t('workorder.form.warnEquipment'), 'warning');
      return;
    }
    if (!shortDesc) {
      Toast.show(t('workorder.form.warnShortDesc'), 'warning');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = t('workorder.form.creating');

    try {
      // 檢查重複報修
      const openOrders = await WorkOrder.getOpenByEquipment(equipmentId);
      const hasOpen = openOrders.length > 0;

      const doCreate = async () => {
        const currentUser = getCurrentUser();
        const wo = await WorkOrder.create({
          equipmentId,
          faultType,
          severity,
          shortDesc,
          fullDesc,
          source: 'manual',
          reporterId: currentUser?.id || '',
        });
        Toast.show(t('workorder.form.created'), 'success');
        location.hash = `#/workorders/${wo.id}`;
      };

      if (hasOpen) {
        // 有未結案工單 → 提示但仍允許建立
        const openDesc = openOrders
          .map((w) => `・${t(`status.${w.status}`)}：${escapeHtml(tr(w, 'shortDesc') || t('workorder.common.noDesc'))} (${w.createdAt ? formatDateTime(w.createdAt) : '-'})`)
          .join('\n');

        Confirm.show({
          title: t('workorder.form.dupTitle'),
          message: `${t('workorder.form.dupMsg', { n: openOrders.length })}\n${openDesc}\n\n${t('workorder.form.dupAsk')}`,
          confirmText: t('workorder.form.dupConfirm'),
          confirmClass: 'btn-primary',
          onConfirm: async () => {
            try {
              await doCreate();
            } catch (err) {
              Toast.show(t('workorder.form.createFail') + (err.message || err), 'error');
              submitBtn.disabled = false;
              submitBtn.textContent = t('workorder.form.submitBtn');
            }
          },
          onCancel: () => {
            submitBtn.disabled = false;
            submitBtn.textContent = t('workorder.form.submitBtn');
          },
        });
      } else {
        await doCreate();
      }
    } catch (err) {
      Toast.show(t('workorder.form.createFail') + (err.message || err), 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = t('workorder.form.submitBtn');
    }
  });
}
