// ===== 巡檢表單填寫（行動優先）=====
// 依巡檢記錄載入設備與其關聯的巡檢標準，逐項填寫：
//   - numeric：數值輸入（含單位、min/max），自動比對合格與否
//   - boolean：大型 正常 / 異常 切換按鈕
//   - enum：下拉選單
//   - text：文字區
// 每項可選擇拍照佐證；填寫完成後提交結果。
// 若有異常項，提交後顯示「一鍵轉工單」按鈕，建立前會檢查重複報修。

import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Modal from '../../components/modal.js';
import * as Badge from '../../components/statusBadge.js';
import * as Photo from '../../components/photoCapture.js';
import * as Equipment from '../../models/equipment.js';
import * as Standard from '../../models/standard.js';
import * as Record from '../../models/inspectionRecord.js';
import * as WorkOrder from '../../models/workOrder.js';
import { getCurrentUser } from '../../core/store.js';
import { t } from '../../core/i18n.js';
import { fileToDataURL , tr} from '../../core/utils.js';
import { formatDateTime, escapeHtml } from '../../core/utils.js';

// 模組層級暫存：供 mount 與一鍵轉工單使用
let _record = null;
let _equipment = null;
let _standards = [];
let _itemStates = {}; // { [standardId]: { value, pass, remark, photoFile } }
let _submitted = false;
let _lastResults = []; // 提交後暫存結果，供一鍵轉工單重用（避免重複儲存照片）

/**
 * 渲染巡檢表單頁。
 * @param {Object} params - 路由參數，需含 recordId
 */
export async function render(params) {
  const recordId = params?.recordId;
  if (!recordId) {
    return Layout.wrap(
      `<div class="empty-state"><div class="empty-icon">⚠️</div><p>${escapeHtml(t('inspection.form.noRecordId'))}</p><a href="#/inspection" class="btn btn-primary mt-md">${escapeHtml(t('inspection.backToTasks'))}</a></div>`,
      t('inspection.form.title')
    );
  }

  // 取得巡檢記錄 → 設備 → 巡檢標準
  _record = await Record.getById(recordId);
  if (!_record) {
    return Layout.wrap(
      `<div class="empty-state"><div class="empty-icon">❓</div><p>${escapeHtml(t('inspection.form.recordNotFound'))}</p><a href="#/inspection" class="btn btn-primary mt-md">${escapeHtml(t('inspection.backToTasks'))}</a></div>`,
      t('inspection.form.title')
    );
  }

  _equipment = await Equipment.getById(_record.equipmentId);
  if (!_equipment) {
    return Layout.wrap(
      `<div class="empty-state"><div class="empty-icon">❓</div><p>${escapeHtml(t('inspection.form.equipmentNotFound'))}</p><a href="#/inspection" class="btn btn-primary mt-md">${escapeHtml(t('inspection.backToTasks'))}</a></div>`,
      t('inspection.form.title')
    );
  }

  const templateIds = _equipment.standardTemplateIds || [];
  _standards = templateIds.length > 0 ? await Standard.getByIds(templateIds) : [];
  _itemStates = {};
  _submitted = false;

  // 初始化每項狀態
  _standards.forEach((s) => {
    _itemStates[s.id] = { value: '', pass: null, remark: '', photoFile: null };
  });

  const eqName = tr(_equipment, 'name') || _equipment.code;
  const itemsHtml = _standards.length > 0
    ? _standards.map((s, i) => renderItem(s, i)).join('')
    : `<div class="empty-state"><div class="empty-icon">📋</div><p>${escapeHtml(t('inspection.form.noItems'))}</p></div>`;

  const content = `
    <div class="card mb-lg">
      <div class="flex items-center justify-between flex-wrap gap-sm">
        <div>
          <h1 class="page-title" style="margin:0;">${escapeHtml(eqName)}</h1>
          <div class="text-muted" style="font-size:var(--font-sm);">
            ${escapeHtml(_equipment.code || '')} · ${Badge.render(_equipment.status, 'equipment')}
          </div>
        </div>
        <div class="text-muted" style="font-size:var(--font-xs);text-align:right;">
          <div>${escapeHtml(t('inspection.fields.scheduledAt'))}: ${escapeHtml(formatDateTime(_record.scheduledAt))}</div>
          <div>${escapeHtml(t('inspection.form.recordNo'))}: ${escapeHtml(_record.id.slice(0, 8))}</div>
        </div>
      </div>
    </div>

    <form id="inspection-form" novalidate>
      ${itemsHtml}

      <div class="card mb-lg">
        <h3 class="card-title">${escapeHtml(t('inspection.form.overallRemark'))}</h3>
        <textarea id="overall-remark" class="form-textarea" placeholder="${escapeHtml(t('inspection.form.overallRemarkPlaceholder'))}"></textarea>
      </div>

      <div class="flex gap-sm" style="position:sticky;bottom:0;background:var(--color-bg);padding:var(--space-md) 0;">
        <button type="submit" class="btn btn-primary btn-lg btn-block" id="inspect-submit-btn">${escapeHtml(t('inspection.form.submit'))}</button>
      </div>
    </form>

    <!-- 提交後顯示的動作區（有異常時才出現） -->
    <div id="post-submit-actions" class="hidden"></div>
  `;

  return Layout.wrap(content, t('inspection.form.title'));
}

/** 渲染單一巡檢項目 */
function renderItem(standard, index) {
  const itemId = `item-${standard.id}`;
  const requiredMark = standard.required ? '<span style="color:var(--color-fault);">*</span>' : '';
  const seq = index + 1;

  // 依類型產生輸入元件
  let inputHtml = '';
  if (standard.type === 'numeric') {
    const unit = standard.unit ? `<span class="text-muted">${escapeHtml(standard.unit)}</span>` : '';
    const rangeParts = [];
    if (standard.min != null) rangeParts.push(`${t('inspection.form.min')} ${standard.min}`);
    if (standard.max != null) rangeParts.push(`${t('inspection.form.max')} ${standard.max}`);
    const rangeHint = rangeParts.length
      ? `<span class="form-hint">${escapeHtml(t('inspection.form.standardRange'))}: ${escapeHtml(rangeParts.join(' / '))} ${escapeHtml(standard.unit || '')}</span>`
      : '';
    inputHtml = `
      <div class="inspect-input">
        <input
          type="number"
          step="any"
          inputmode="decimal"
          class="form-input inspect-value"
          data-item-id="${escapeHtml(standard.id)}"
          placeholder="${escapeHtml(t('inspection.form.enterValue'))}"
          style="max-width:200px;"
        >
        ${unit}
      </div>
      ${rangeHint}
    `;
  } else if (standard.type === 'boolean') {
    inputHtml = `
      <div class="inspect-input" data-item-id="${escapeHtml(standard.id)}">
        <button type="button" class="btn btn-success bool-btn" data-val="正常" style="min-width:120px;">✓ ${escapeHtml(t('status.normal'))}</button>
        <button type="button" class="btn btn-secondary bool-btn" data-val="異常" style="min-width:120px;">✗ ${escapeHtml(t('inspection.abnormal'))}</button>
      </div>
    `;
  } else if (standard.type === 'enum') {
    const options = (standard.enumOptions || [])
      .map((opt) => `<option value="${escapeHtml(opt)}">${escapeHtml(opt)}</option>`)
      .join('');
    inputHtml = `
      <div class="inspect-input" data-item-id="${escapeHtml(standard.id)}">
        <select class="form-select inspect-value" style="max-width:240px;">
          <option value="">${escapeHtml(t('common.pleaseSelect'))}</option>
          ${options}
        </select>
      </div>
    `;
  } else {
    // text
    inputHtml = `
      <div class="inspect-input" data-item-id="${escapeHtml(standard.id)}">
        <textarea class="form-textarea inspect-value" placeholder="${escapeHtml(t('inspection.form.enterText'))}" rows="2"></textarea>
      </div>
    `;
  }

  // 狀態指示器
  const statusIndicator = `<span class="inspect-status badge" id="status-${escapeHtml(standard.id)}" style="visibility:hidden;"></span>`;

  // 備註與拍照
  const photoHtml = Photo.render(`photo-${standard.id}`);

  return `
    <div class="inspect-item" id="${itemId}" data-standard-id="${escapeHtml(standard.id)}">
      <div class="inspect-label">
        <span>${seq}. ${escapeHtml(tr(standard, 'name'))} ${requiredMark}</span>
        ${statusIndicator}
      </div>
      ${standard.description ? `<p class="form-hint" style="margin-bottom:var(--space-sm);">${escapeHtml(tr(standard, 'description'))}</p>` : ''}
      ${inputHtml}
      <div class="flex gap-md mt-sm" style="flex-wrap:wrap;align-items:flex-start;">
        <div style="flex:1;min-width:180px;">
          <input type="text" class="form-input item-remark" placeholder="${escapeHtml(t('inspection.form.itemRemarkPlaceholder'))}" style="font-size:var(--font-xs);">
        </div>
        <div style="flex:1;min-width:200px;">
          <div class="text-muted" style="font-size:var(--font-xs);margin-bottom:2px;">${escapeHtml(t('inspection.form.photoEvidence'))}</div>
          ${photoHtml}
        </div>
      </div>
    </div>
  `;
}

/**
 * 評估單一巡檢項目是否合格。
 * numeric / boolean 使用 standard.checkValue；enum 則依「正常」語意判斷。
 * @returns {boolean|null} true=合格、false=異常、null=尚未填寫
 */
function evaluatePass(standard, value) {
  if (value == null || value === '') return null;

  if (standard.type === 'enum') {
    // 若選項含「正常」，非「正常」即視為異常；否則任一有效選項視為通過
    if ((standard.enumOptions || []).includes('正常')) {
      return value === '正常';
    }
    return (standard.enumOptions || []).includes(value);
  }

  // numeric / boolean 交由 model 的 checkValue
  return Standard.checkValue(standard, value);
}

/** 更新單一項目的合格狀態與視覺樣式 */
function updateItemStatus(standardId) {
  const standard = _standards.find((s) => s.id === standardId);
  if (!standard) return;
  const state = _itemStates[standardId];
  if (!state) return;

  const pass = evaluatePass(standard, state.value);
  state.pass = pass;

  const itemEl = document.getElementById(`item-${standardId}`);
  const statusEl = document.getElementById(`status-${standardId}`);
  if (!itemEl) return;

  itemEl.classList.remove('fail', 'pass');
  if (statusEl) {
    statusEl.style.visibility = 'hidden';
    statusEl.className = 'inspect-status badge';
  }

  if (pass === false) {
    itemEl.classList.add('fail');
    if (statusEl) {
      statusEl.style.visibility = 'visible';
      statusEl.className = 'inspect-status badge badge-exception';
      statusEl.textContent = t('inspection.abnormal');
    }
  } else if (pass === true) {
    itemEl.classList.add('pass');
    if (statusEl) {
      statusEl.style.visibility = 'visible';
      statusEl.className = 'inspect-status badge badge-done';
      statusEl.textContent = t('status.normal');
    }
  }
}

/** 收集所有巡檢結果（含照片 key） */
async function collectResults() {
  const results = [];
  for (const std of _standards) {
    const state = _itemStates[std.id];
    if (!state) continue;

    // 處理照片：將檔案轉為 data URL 存入後端，供所有人檢視
    const photoKeys = [];
    if (state.photoFile) {
      try {
        const key = await fileToDataURL(state.photoFile);
        photoKeys.push(key);
      } catch (err) {
        console.error('儲存照片失敗:', err);
      }
    }

    const remarkEl = document.querySelector(`#item-${std.id} .item-remark`);
    const remark = remarkEl?.value?.trim() || state.remark || '';

    results.push({
      standardId: std.id,
      name: std.name,
      seedKey: std.seedKey || null,
      type: std.type,
      value: String(state.value ?? ''),
      pass: state.pass,
      photoKeys,
      remark,
    });
  }
  return results;
}

/** 掛載事件 */
export function mount(_params) {
  Layout.mount();

  if (!_standards.length) {
    // 無巡檢項目時仍允許提交空結果
    bindSubmit();
    return;
  }

  // --- 逐項綁定輸入行為 ---
  _standards.forEach((std) => {
    const state = _itemStates[std.id];
    if (!state) return;

    // 數值 / 文字 / enum：監聽 input/change
    const valueEl = document.querySelector(`#item-${std.id} .inspect-value`);
    if (valueEl) {
      const eventName = std.type === 'enum' ? 'change' : 'input';
      valueEl.addEventListener(eventName, (e) => {
        state.value = e.target.value;
        updateItemStatus(std.id);
      });
    }

    // boolean：切換按鈕
    if (std.type === 'boolean') {
      const boolBtns = document.querySelectorAll(`#item-${std.id} .bool-btn`);
      boolBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = btn.dataset.val;
          state.value = val;
          // 更新按鈕樣式
          boolBtns.forEach((b) => {
            b.classList.remove('btn-success', 'btn-danger');
            b.classList.add('btn-secondary');
          });
          if (val === '正常') {
            btn.classList.remove('btn-secondary');
            btn.classList.add('btn-success');
          } else {
            btn.classList.remove('btn-secondary');
            btn.classList.add('btn-danger');
          }
          updateItemStatus(std.id);
        });
      });
    }

    // 拍照
    Photo.mount(`photo-${std.id}`, (blobUrl, file) => {
      state.photoFile = file || null;
    });
  });

  bindSubmit();
}

/** 綁定提交按鈕 */
function bindSubmit() {
  const form = document.getElementById('inspection-form');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (_submitted) {
      Toast.show(t('inspection.form.alreadySubmitted'), 'info');
      return;
    }

    // 檢查必填項
    const missing = _standards.filter((std) => {
      if (!std.required) return false;
      const state = _itemStates[std.id];
      return !state || state.value === '' || state.value == null;
    });
    if (missing.length > 0) {
      Toast.show(t('inspection.form.missingRequired', { count: missing.length }), 'warning');
      // 捲動到第一個未填項
      const firstMissing = document.getElementById(`item-${missing[0].id}`);
      firstMissing?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const submitBtn = document.getElementById('inspect-submit-btn');
    submitBtn.disabled = true;
    submitBtn.textContent = t('common.submitting');

    try {
      const results = await collectResults();
      _lastResults = results;
      const remark = document.getElementById('overall-remark')?.value?.trim() || '';
      await Record.submitResults(_record.id, results, remark);

      _submitted = true;
      submitBtn.textContent = t('inspection.form.submitted');
      submitBtn.classList.remove('btn-primary');
      submitBtn.classList.add('btn-secondary');

      const hasFail = results.some((r) => r.pass === false);
      if (hasFail) {
        Toast.show(t('inspection.form.submittedWithIssues'), 'warning');
        renderPostSubmitActions(true);
      } else {
        Toast.show(t('inspection.form.submittedAllNormal'), 'success');
        renderPostSubmitActions(false);
      }
    } catch (err) {
      console.error('提交巡檢結果失敗:', err);
      Toast.show(t('inspection.form.submitFailed') + ': ' + (err.message || t('common.unknownError')), 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = t('inspection.form.submit');
    }
  });
}

/** 渲染提交後的動作區 */
function renderPostSubmitActions(hasFail) {
  const container = document.getElementById('post-submit-actions');
  if (!container) return;
  container.classList.remove('hidden');

  if (!hasFail) {
    container.innerHTML = `
      <div class="card text-center">
        <div style="font-size:3rem;">✅</div>
        <p class="mt-md">${escapeHtml(t('inspection.form.allNormalMsg'))}</p>
        <div class="flex gap-sm mt-md" style="justify-content:center;">
          <a href="#/inspection" class="btn btn-primary">${escapeHtml(t('inspection.backToTasks'))}</a>
          <a href="#/dashboard" class="btn btn-secondary">${escapeHtml(t('inspection.form.backToDashboard'))}</a>
        </div>
      </div>
    `;
    return;
  }

  // 有異常：顯示一鍵轉工單
  container.innerHTML = `
    <div class="card">
      <div class="insight-card" style="margin:0 0 var(--space-md) 0;">
        <div class="insight-icon">⚠️</div>
        <div class="insight-text">
          <strong>${escapeHtml(t('inspection.form.hasIssuesTitle'))}</strong>
          ${escapeHtml(t('inspection.form.hasIssuesHint'))}
        </div>
      </div>
      <div class="flex gap-sm" style="flex-wrap:wrap;">
        <button type="button" class="btn btn-primary btn-lg" id="create-wo-btn">🔧 ${escapeHtml(t('inspection.form.createWorkOrder'))}</button>
        <a href="#/inspection" class="btn btn-secondary btn-lg">${escapeHtml(t('inspection.backToTasks'))}</a>
      </div>
      <div id="existing-wo-info"></div>
    </div>
  `;

  const createBtn = document.getElementById('create-wo-btn');
  if (createBtn) {
    createBtn.addEventListener('click', handleCreateWorkOrder);
  }
}

/** 處理一鍵轉工單（含重複報修檢查） */
async function handleCreateWorkOrder() {
  const createBtn = document.getElementById('create-wo-btn');
  if (createBtn) {
    createBtn.disabled = true;
    createBtn.textContent = t('common.processing');
  }

  try {
    // 1. 檢查該設備是否有未結案工單（避免重複報修）
    const openWOs = await WorkOrder.getOpenByEquipment(_equipment.id);

    if (openWOs.length > 0) {
      // 顯示既有未結案工單，由使用者決定是否仍要建立
      showExistingWorkOrdersModal(openWOs, () => {
        doCreateWorkOrder();
      });
      if (createBtn) {
        createBtn.disabled = false;
        createBtn.textContent = `🔧 ${t('inspection.form.createWorkOrder')}`;
      }
      return;
    }

    // 無既有工單，直接建立
    await doCreateWorkOrder();
  } catch (err) {
    console.error('一鍵轉工單失敗:', err);
    Toast.show(t('inspection.form.createWoFailed') + ': ' + (err.message || t('common.unknownError')), 'error');
    if (createBtn) {
      createBtn.disabled = false;
      createBtn.textContent = `🔧 ${t('inspection.form.createWorkOrder')}`;
    }
  }
}

/** 顯示既有未結案工單的 Modal，供使用者選擇追加或取消 */
function showExistingWorkOrdersModal(openWOs, onProceed) {
  const listHtml = openWOs
    .map((w) => {
      return `
        <div style="padding:var(--space-sm) 0;border-bottom:1px solid var(--color-border);">
          <div style="font-weight:600;">${escapeHtml(tr(w, 'shortDesc') || t('inspection.form.untitledWo'))}</div>
          <div class="text-muted" style="font-size:var(--font-xs);display:flex;gap:var(--space-sm);flex-wrap:wrap;">
            ${Badge.render(w.status, 'workorder')}
            ${Badge.render(w.severity, 'severity')}
            <span>${escapeHtml(t('common.createdAt'))}: ${escapeHtml(formatDateTime(w.createdAt))}</span>
          </div>
          <a href="#/workorders/${escapeHtml(w.id)}" class="btn btn-secondary btn-sm mt-sm" onclick="document.querySelector('.modal-overlay')?.click();">${escapeHtml(t('inspection.form.viewWorkOrder'))}</a>
        </div>`;
    })
    .join('');

  Modal.show({
    title: t('inspection.form.dupTitle'),
    body: `
      <p class="text-secondary" style="margin-bottom:var(--space-md);">
        ${escapeHtml(t('inspection.form.dupBody', { count: openWOs.length }))}
      </p>
      ${listHtml}
    `,
    footer: `
      <button type="button" class="btn btn-secondary" id="dup-cancel">${escapeHtml(t('common.cancel'))}</button>
      <button type="button" class="btn btn-primary" id="dup-proceed">${escapeHtml(t('inspection.form.proceedCreate'))}</button>
    `,
  });

  const cancelBtn = document.getElementById('dup-cancel');
  const proceedBtn = document.getElementById('dup-proceed');
  if (cancelBtn) cancelBtn.addEventListener('click', () => Modal.close());
  if (proceedBtn) {
    proceedBtn.addEventListener('click', () => {
      Modal.close();
      onProceed();
    });
  }
}

/** 實際建立工單並導向工單詳情 */
async function doCreateWorkOrder() {
  const user = getCurrentUser();

  // 收集異常項目資訊（重用已提交的結果，避免重複儲存照片）
  const failedResults = _lastResults || [];
  const failed = failedResults.filter((r) => r.pass === false);
  const failedNames = failed.map((r) => tr(r, 'name'));
  const failedDetails = failed
    .map((r) => `- ${tr(r, 'name')}：${r.value}${r.remark ? `（${r.remark}）` : ''}`)
    .join('\n');
  const failedPhotoKeys = failed.flatMap((r) => r.photoKeys || []);

  // 截取 shortDesc（避免過長）
  const shortDesc = t('inspection.form.woShortDesc', { items: failedNames.join('、') }).slice(0, 60);
  const fullDesc = [
    t('inspection.form.woSource', { id: _record.id.slice(0, 8) }),
    t('inspection.form.woEquipment', { name: tr(_equipment, 'name'), code: _equipment.code }),
    t('inspection.form.woIssues'),
    failedDetails,
  ].join('\n');

  const wo = await WorkOrder.create({
    source: 'inspection',
    sourceRecordId: _record.id,
    equipmentId: _equipment.id,
    faultType: failedNames[0] || t('inspection.form.woDefaultFault'),
    severity: failed.length >= 3 ? 'high' : 'medium',
    shortDesc,
    fullDesc,
    photoKeys: failedPhotoKeys,
    reporterId: user?.id || '',
    beforeStatus: _equipment.status,
  });

  // 將工單 ID 連結回巡檢記錄
  const generatedIds = [...(_record.generatedWorkOrderIds || []), wo.id];
  try {
    _record = await Record.update(_record.id, { generatedWorkOrderIds: generatedIds });
  } catch (err) {
    console.error('連結工單至巡檢記錄失敗:', err);
  }

  Toast.show(t('inspection.form.woCreated'), 'success');
  location.hash = `#/workorders/${wo.id}`;
}

export default { render, mount };
