// ===== 工單詳情視圖 =====
// 顯示工單完整資訊、處理時間線，並依據當前狀態與角色
// 提供狀態流轉操作（指派 / 接單 / 開始 / 修復 / 覆核 / 結案 / 退回 / 撤單）。
// 對應路由：/workorders/:id

import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Modal from '../../components/modal.js';
import * as Empty from '../../components/emptyState.js';
import * as Confirm from '../../components/confirmDialog.js';
import * as WorkOrder from '../../models/workOrder.js';
import * as Equipment from '../../models/equipment.js';
import * as User from '../../models/user.js';
import { getCurrentUser } from '../../core/store.js';
import { formatDateTime, escapeHtml , tr} from '../../core/utils.js';
import { t } from '../../core/i18n.js';

// 暫存路由參數與當前工單
let _params = null;
let _wo = null;

/** 計算 SLA 狀態文字 */
function slaStatus(wo) {
  if (!wo.slaDeadline) return { label: '-', cls: '' };
  if (['closed', 'cancelled'].includes(wo.status)) return { label: t('workorder.sla.ended'), cls: 'badge-closed' };
  const deadline = new Date(wo.slaDeadline).getTime();
  const now = Date.now();
  const diff = deadline - now;
  if (diff <= 0) {
    const h = Math.floor(-diff / 3600000);
    return { label: t('workorder.sla.overdue', { h }), cls: 'badge-fault' };
  }
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const cls = h < 2 ? 'badge-fault' : h < 8 ? 'badge-warning' : 'badge-normal';
  return { label: t('workorder.sla.remaining', { h, m }), cls };
}

/** 依當前狀態決定可執行的操作按鈕 */
function actionButtons(wo, currentUser) {
  const role = currentUser?.role || '';
  const uid = currentUser?.id || '';
  const btns = [];

  // 指派（主管 / 管理員，且狀態為 open）
  if ((role === 'supervisor' || role === 'admin') && wo.status === 'open') {
    btns.push(`<button type="button" class="btn btn-primary btn-sm" id="btn-assign">👤 ${t('workorder.detail.assignBtn')}</button>`);
  }

  // 接單（被指派人，且狀態為 assigned）
  if (wo.status === 'assigned' && uid === wo.assigneeId) {
    btns.push(`<button type="button" class="btn btn-primary btn-sm" id="btn-accept">✓ ${t('workorder.detail.acceptBtn')}</button>`);
  }

  // 開始處理（被指派人，且狀態為 accepted）
  if (wo.status === 'accepted' && uid === wo.assigneeId) {
    btns.push(`<button type="button" class="btn btn-primary btn-sm" id="btn-start">▶ ${t('workorder.detail.startBtn')}</button>`);
  }

  // 填寫修復結果（被指派人，且狀態為 in_progress）
  if (wo.status === 'in_progress' && uid === wo.assigneeId) {
    btns.push(`<button type="button" class="btn btn-success btn-sm" id="btn-resolve">✓ ${t('workorder.detail.resolveBtn')}</button>`);
  }

  // 覆核通過 / 退回（主管 / 管理員，且狀態為 resolved）
  if ((role === 'supervisor' || role === 'admin') && wo.status === 'resolved') {
    btns.push(`<button type="button" class="btn btn-success btn-sm" id="btn-verify">✓ ${t('workorder.detail.verifyBtn')}</button>`);
    btns.push(`<button type="button" class="btn btn-danger btn-sm" id="btn-reject">✗ ${t('workorder.detail.rejectBtn')}</button>`);
  }

  // 結案（主管 / 管理員，且狀態為 verified）
  if ((role === 'supervisor' || role === 'admin') && wo.status === 'verified') {
    btns.push(`<button type="button" class="btn btn-primary btn-sm" id="btn-close">📦 ${t('workorder.detail.closeBtn')}</button>`);
  }

  // 重新開啟（主管 / 管理員，且狀態為 closed / rejected）
  if ((role === 'supervisor' || role === 'admin') && ['closed', 'rejected'].includes(wo.status)) {
    btns.push(`<button type="button" class="btn btn-secondary btn-sm" id="btn-reopen">↻ ${t('workorder.detail.reopenBtn')}</button>`);
  }

  // 撤單（建立者 或 主管/管理員，且尚未開始處理）
  if (['open', 'assigned'].includes(wo.status) && (uid === wo.reporterId || role === 'supervisor' || role === 'admin')) {
    btns.push(`<button type="button" class="btn btn-secondary btn-sm" id="btn-cancel">${t('workorder.detail.cancelBtn')}</button>`);
  }

  // 刪除（管理員，已結案/已退回/已撤單）
  if (role === 'admin' && ['closed', 'rejected', 'cancelled'].includes(wo.status)) {
    btns.push(`<button type="button" class="btn btn-danger btn-sm" id="btn-delete">${t('workorder.detail.deleteBtn')}</button>`);
  }

  return btns.join('\n');
}

/** 取得時間線動作的翻譯標籤（無對應鍵時回退模型標籤） */
function actionLabel(action) {
  const key = `wo.action.${action}`;
  const label = t(key);
  return label === key ? WorkOrder.getActionLabel(action) : label;
}

/** 渲染時間線項目 */
function timelineHtml(timeline) {
  if (!timeline || timeline.length === 0) {
    return Empty.render('📋', t('workorder.detail.timelineEmpty'));
  }

  const actionIcons = {
    created: '📝', assigned: '👤', accepted: '✓', started: '▶',
    resolved: '🔧', verified: '✓', rejected: '✗', closed: '📦',
    cancelled: '✕', escalated: '⚠', reopened: '↻',
  };

  return `
    <div class="timeline">
      ${timeline.map((item) => `
        <div class="timeline-item ${['resolved', 'verified', 'closed'].includes(item.action) ? 'done' : ''}">
          <div class="timeline-time">${formatDateTime(item.at)}</div>
          <div class="timeline-action">${actionIcons[item.action] || '•'} ${actionLabel(item.action)}</div>
          ${item.actor ? `<div class="timeline-note">${t('workorder.detail.operator')}：${escapeHtml(item.actor)}</div>` : ''}
          ${item.note ? `<div class="timeline-note">${escapeHtml(item.note)}</div>` : ''}
        </div>
      `).join('')}
    </div>
  `;
}

/**
 * 渲染工單詳情頁面。
 * @param {Object} params - 路由參數，需含 id
 * @returns {Promise<string>} 完整頁面 HTML
 */
export async function render(params = {}) {
  _params = params;
  const wo = await WorkOrder.getById(params.id);
  _wo = wo;

  // 找不到工單 → 顯示空狀態
  if (!wo) {
    const empty = Empty.render('🔍', t('workorder.detail.notFound'), t('workorder.detail.backToList'), '#/workorders');
    return Layout.wrap(empty, t('workorder.detail.title'));
  }

  // 載入設備與使用者資料
  const [equipment, users] = await Promise.all([
    wo.equipmentId ? Equipment.getById(wo.equipmentId) : Promise.resolve(null),
    User.list(),
  ]);
  const userMap = {};
  for (const u of users) userMap[u.id] = u.name || u.employeeId || t('workorder.common.unknown');

  const eqName = equipment ? (tr(equipment, 'name') || equipment.code) : t('workorder.common.unknownEquipment');
  const eqCode = equipment?.code || '';
  const reporterName = userMap[wo.reporterId] || wo.reporterId || t('workorder.common.unknown');
  const assigneeName = wo.assigneeId ? (userMap[wo.assigneeId] || t('workorder.common.unknown')) : t('workorder.common.unassigned');
  const reviewerName = wo.reviewerId ? (userMap[wo.reviewerId] || t('workorder.common.unknown')) : '-';
  const currentUser = getCurrentUser();
  const sla = slaStatus(wo);

  // ---- 工單資訊卡片 ----
  const infoHtml = `
    <div class="card mb-lg">
      <div class="card-header">
        <h3 class="card-title">${escapeHtml(tr(wo, 'shortDesc') || t('workorder.common.noDesc'))}</h3>
        <div class="flex gap-xs items-center">
          <span class="badge badge-${wo.status}">${t(`status.${wo.status}`)}</span>
          <span class="badge sev-${wo.severity}">${t(`severity.${wo.severity}`)}</span>
          ${wo.escalated ? `<span class="badge badge-fault">${t('workorder.detail.escalated')}</span>` : ''}
        </div>
      </div>
      <div class="eq-info-grid">
        <div class="eq-info-item"><div class="info-label">${t('nav.equipment')}</div><div class="info-value">${escapeHtml(eqName)}${eqCode ? ` <span style="color:var(--color-text-muted);">(${escapeHtml(eqCode)})</span>` : ''}</div></div>
        <div class="eq-info-item"><div class="info-label">${t('workorder.common.faultType')}</div><div class="info-value">${escapeHtml(wo.faultType || '-')}${wo.failureCode ? ` <span class="text-muted">(${escapeHtml(wo.failureCode)})</span>` : ''}</div></div>
        <div class="eq-info-item"><div class="info-label">${t('workorder.detail.downtime')}</div><div class="info-value">${wo.downtimeStart ? `${formatDateTime(wo.downtimeStart)} → ${wo.downtimeEnd ? formatDateTime(wo.downtimeEnd) : '-'}` : '-'}</div></div>
        <div class="eq-info-item"><div class="info-label">${t('workorder.detail.rootCause')}</div><div class="info-value">${escapeHtml(wo.rootCause || '-')}</div></div>
        <div class="eq-info-item"><div class="info-label">${t('workorder.detail.partsUsed')}</div><div class="info-value">${Array.isArray(wo.partsUsed) && wo.partsUsed.length ? escapeHtml(wo.partsUsed.map((p) => `${p.partName || p.partId} ×${p.qty}`).join('、')) : '-'}</div></div>
        <div class="eq-info-item"><div class="info-label">${t('workorder.detail.source')}</div><div class="info-value">${wo.source === 'inspection' ? t('workorder.source.inspection') : wo.source === 'auto' ? t('workorder.source.auto') : t('workorder.source.manual')}</div></div>
        <div class="eq-info-item"><div class="info-label">SLA</div><div class="info-value">${sla.cls ? `<span class="badge ${sla.cls}">${sla.label}</span>` : sla.label}</div></div>
        <div class="eq-info-item"><div class="info-label">${t('workorder.common.reporter')}</div><div class="info-value">${escapeHtml(reporterName)}</div></div>
        <div class="eq-info-item"><div class="info-label">${t('workorder.common.assignee')}</div><div class="info-value">${escapeHtml(assigneeName)}</div></div>
        <div class="eq-info-item"><div class="info-label">${t('workorder.common.createdAt')}</div><div class="info-value">${wo.createdAt ? formatDateTime(wo.createdAt) : '-'}</div></div>
        <div class="eq-info-item"><div class="info-label">${t('workorder.detail.assignedAt')}</div><div class="info-value">${wo.assignedAt ? formatDateTime(wo.assignedAt) : '-'}</div></div>
        <div class="eq-info-item"><div class="info-label">${t('workorder.detail.resolvedAt')}</div><div class="info-value">${wo.resolvedAt ? formatDateTime(wo.resolvedAt) : '-'}</div></div>
        <div class="eq-info-item"><div class="info-label">${t('workorder.detail.closedAt')}</div><div class="info-value">${wo.closedAt ? formatDateTime(wo.closedAt) : '-'}</div></div>
      </div>

      ${wo.fullDesc ? `<div class="mt-md"><div class="info-label">${t('workorder.common.fullDesc')}</div><div class="info-value" style="white-space:pre-wrap;">${escapeHtml(tr(wo, 'fullDesc'))}</div></div>` : ''}

      ${wo.resolution ? `<div class="mt-md"><div class="info-label">${t('workorder.detail.resolution')}</div><div class="info-value" style="white-space:pre-wrap;">${escapeHtml(wo.resolution)}</div><div class="info-label mt-sm">${t('workorder.detail.afterStatus')}：${wo.afterStatus ? t(`status.${wo.afterStatus}`) : '-'}</div></div>` : ''}

      <div class="flex gap-md mt-md flex-wrap">
        ${actionButtons(wo, currentUser)}
      </div>
    </div>
  `;

  const content = `
    <div class="flex items-center gap-md mb-lg flex-wrap">
      <a href="#/workorders" class="btn btn-secondary btn-sm">← ${t('workorder.detail.backToList')}</a>
      <h2 class="page-title" style="margin:0;">${t('workorder.detail.title')}</h2>
    </div>

    ${infoHtml}

    <div class="card">
      <h3 class="section-title">${t('workorder.detail.timeline')}</h3>
      ${timelineHtml(wo.timeline)}
    </div>
  `;

  return Layout.wrap(content, t('workorder.detail.title'));
}

/**
 * 掛載頁面事件：各操作按鈕。
 */
export function mount() {
  Layout.mount();
  const currentUser = getCurrentUser();
  const actor = currentUser?.name || currentUser?.employeeId || currentUser?.id || '';

  // 指派
  document.getElementById('btn-assign')?.addEventListener('click', () => openAssignModal());

  // 接單
  document.getElementById('btn-accept')?.addEventListener('click', async () => {
    try {
      await WorkOrder.accept(_params.id, actor);
      Toast.show(t('workorder.msg.accepted'), 'success');
      refresh();
    } catch (err) {
      Toast.show(t('workorder.msg.opFail') + (err.message || err), 'error');
    }
  });

  // 開始處理
  document.getElementById('btn-start')?.addEventListener('click', async () => {
    try {
      await WorkOrder.transition(_params.id, 'start', '', actor);
      Toast.show(t('workorder.msg.started'), 'success');
      refresh();
    } catch (err) {
      Toast.show(t('workorder.msg.opFail') + (err.message || err), 'error');
    }
  });

  // 填寫修復結果
  document.getElementById('btn-resolve')?.addEventListener('click', () => openResolveModal());

  // 覆核通過
  document.getElementById('btn-verify')?.addEventListener('click', async () => {
    try {
      await WorkOrder.transition(_params.id, 'verify', '', actor);
      Toast.show(t('workorder.msg.verified'), 'success');
      refresh();
    } catch (err) {
      Toast.show(t('workorder.msg.opFail') + (err.message || err), 'error');
    }
  });

  // 覆核退回
  document.getElementById('btn-reject')?.addEventListener('click', () => {
    openRejectModal(actor);
  });

  // 結案
  document.getElementById('btn-close')?.addEventListener('click', async () => {
    Confirm.show({
      title: t('workorder.detail.closeBtn'),
      message: t('workorder.detail.closeConfirmMsg'),
      confirmText: t('workorder.detail.closeBtn'),
      confirmClass: 'btn-primary',
      onConfirm: async () => {
        try {
          await WorkOrder.transition(_params.id, 'close', '', actor);
          Toast.show(t('workorder.msg.closed'), 'success');
          refresh();
        } catch (err) {
          Toast.show(t('workorder.msg.opFail') + (err.message || err), 'error');
        }
      },
    });
  });

  // 重新開啟
  document.getElementById('btn-reopen')?.addEventListener('click', async () => {
    try {
      await WorkOrder.transition(_params.id, 'reopen', '', actor);
      Toast.show(t('workorder.msg.reopened'), 'success');
      refresh();
    } catch (err) {
      Toast.show(t('workorder.msg.opFail') + (err.message || err), 'error');
    }
  });

  // 撤單
  document.getElementById('btn-cancel')?.addEventListener('click', () => {
    Confirm.show({
      title: t('workorder.detail.cancelConfirmTitle'),
      message: t('workorder.detail.cancelConfirmMsg'),
      confirmText: t('workorder.detail.cancelBtn'),
      confirmClass: 'btn-danger',
      onConfirm: async () => {
        try {
          await WorkOrder.transition(_params.id, 'cancel', '', actor);
          Toast.show(t('workorder.msg.cancelled'), 'success');
          refresh();
        } catch (err) {
          Toast.show(t('workorder.msg.opFail') + (err.message || err), 'error');
        }
      },
    });
  });

  // 刪除
  document.getElementById('btn-delete')?.addEventListener('click', () => {
    Confirm.show({
      title: t('workorder.detail.deleteBtn'),
      message: t('workorder.detail.deleteConfirmMsg'),
      confirmText: t('common.delete'),
      confirmClass: 'btn-danger',
      onConfirm: async () => {
        try {
          await WorkOrder.remove_(_params.id);
          Toast.show(t('workorder.msg.deleted'), 'success');
          location.hash = '#/workorders';
        } catch (err) {
          Toast.show(t('workorder.msg.deleteFail') + (err.message || err), 'error');
        }
      },
    });
  });
}

/** 開啟指派維修人員的 Modal */
async function openAssignModal() {
  const technicians = await User.getTechnicians();
  const techOptions =
    `<option value="">-- ${t('common.pleaseSelect')} --</option>` +
    technicians
      .map((u) => `<option value="${escapeHtml(u.id)}">${escapeHtml(u.name || u.employeeId || u.id)}</option>`)
      .join('');

  const body = `
    <form id="assign-form">
      <div class="form-group">
        <label class="form-label" for="assignee">${t('roles.technician')} <span style="color:var(--color-fault);">*</span></label>
        <select id="assignee" class="form-select" required>${techOptions}</select>
      </div>
      <div class="form-group">
        <label class="form-label" for="assign-note">${t('workorder.detail.assignNote')}</label>
        <textarea id="assign-note" class="form-textarea" rows="2" placeholder="${t('workorder.detail.assignNotePlaceholder')}"></textarea>
      </div>
    </form>
  `;
  const footer = `
    <button type="button" class="btn btn-secondary" id="assign-cancel">${t('common.cancel')}</button>
    <button type="button" class="btn btn-primary" id="assign-save">${t('workorder.detail.assignSubmit')}</button>
  `;

  Modal.show({ title: t('workorder.detail.assignBtn'), body, footer });

  const currentUser = getCurrentUser();
  const actor = currentUser?.name || currentUser?.employeeId || currentUser?.id || '';

  document.getElementById('assign-cancel')?.addEventListener('click', () => Modal.close());
  document.getElementById('assign-save')?.addEventListener('click', async () => {
    const assigneeId = document.getElementById('assignee').value;
    const note = document.getElementById('assign-note').value.trim();
    if (!assigneeId) {
      Toast.show(t('workorder.detail.warnSelectTechnician'), 'warning');
      return;
    }
    try {
      await WorkOrder.assign(_params.id, assigneeId, actor);
      if (note) {
        await WorkOrder.update(_params.id, { reviewerId: _wo.reviewerId });
      }
      Toast.show(t('workorder.msg.assigned'), 'success');
      Modal.close();
      refresh();
    } catch (err) {
      Toast.show(t('workorder.msg.assignFail') + (err.message || err), 'error');
    }
  });
}

/** 開啟填寫修復結果的 Modal */
function openResolveModal() {
  const body = `
    <form id="resolve-form">
      <div class="form-group">
        <label class="form-label" for="resolve-desc">${t('workorder.detail.resolveDesc')} <span style="color:var(--color-fault);">*</span></label>
        <textarea id="resolve-desc" class="form-textarea" rows="4" required
          placeholder="${t('workorder.detail.resolveDescPlaceholder')}"></textarea>
      </div>
      <div class="form-group">
        <label class="form-label" for="after-status">${t('workorder.detail.afterStatus')}</label>
        <select id="after-status" class="form-select">
          <option value="normal">${t('status.normal')}</option>
          <option value="warning">${t('status.warning')}</option>
          <option value="maintenance">${t('status.maintenance')}</option>
        </select>
      </div>
    </form>
  `;
  const footer = `
    <button type="button" class="btn btn-secondary" id="resolve-cancel">${t('common.cancel')}</button>
    <button type="button" class="btn btn-success" id="resolve-save">${t('workorder.detail.resolveSubmit')}</button>
  `;

  Modal.show({ title: t('workorder.detail.resolveBtn'), body, footer });

  const currentUser = getCurrentUser();
  const actor = currentUser?.name || currentUser?.employeeId || currentUser?.id || '';

  document.getElementById('resolve-cancel')?.addEventListener('click', () => Modal.close());
  document.getElementById('resolve-save')?.addEventListener('click', async () => {
    const resolution = document.getElementById('resolve-desc').value.trim();
    const afterStatus = document.getElementById('after-status').value;
    if (!resolution) {
      Toast.show(t('workorder.detail.warnResolveDesc'), 'warning');
      return;
    }
    try {
      await WorkOrder.resolve(_params.id, resolution, afterStatus, [], actor);
      Toast.show(t('workorder.msg.resolved'), 'success');
      Modal.close();
      refresh();
    } catch (err) {
      Toast.show(t('workorder.msg.submitFail') + (err.message || err), 'error');
    }
  });
}

/** 開啟覆核退回的 Modal（輸入退回原因） */
function openRejectModal(actor) {
  const body = `
    <form id="reject-form">
      <div class="form-group">
        <label class="form-label" for="reject-reason">${t('workorder.detail.rejectReason')} <span style="color:var(--color-fault);">*</span></label>
        <textarea id="reject-reason" class="form-textarea" rows="3" required
          placeholder="${t('workorder.detail.rejectReasonPlaceholder')}"></textarea>
      </div>
    </form>
  `;
  const footer = `
    <button type="button" class="btn btn-secondary" id="reject-cancel">${t('common.cancel')}</button>
    <button type="button" class="btn btn-danger" id="reject-save">${t('workorder.detail.rejectSubmit')}</button>
  `;

  Modal.show({ title: t('workorder.detail.rejectBtn'), body, footer });

  document.getElementById('reject-cancel')?.addEventListener('click', () => Modal.close());
  document.getElementById('reject-save')?.addEventListener('click', async () => {
    const reason = document.getElementById('reject-reason').value.trim();
    if (!reason) {
      Toast.show(t('workorder.detail.warnRejectReason'), 'warning');
      return;
    }
    try {
      await WorkOrder.transition(_params.id, 'reject', reason, actor);
      Toast.show(t('workorder.msg.rejected'), 'success');
      Modal.close();
      refresh();
    } catch (err) {
      Toast.show(t('workorder.msg.opFail') + (err.message || err), 'error');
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
