// ===== 設備新增 / 編輯表單 =====
// 若 params.id 存在則為編輯模式（載入現有資料），否則為新增模式。
// 欄位：名稱、完整名稱、型號、類型、區域、位置、安裝日期、供應商、製造商、序號、
//       狀態、動態技術參數（key-value-unit），並可上傳設備照片。

import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Photo from '../../components/photoCapture.js';
import * as Equipment from '../../models/equipment.js';
import { t } from '../../core/i18n.js';
import { fileToDataURL , tr} from '../../core/utils.js';
import { equipmentStatusMap, escapeHtml } from '../../core/utils.js';

// 預設設備類型選項（value 為儲存值，i18nKey 僅用於顯示）
const CATEGORY_OPTIONS = [
  { value: '生產設備', i18nKey: 'equipment.categories.production' },
  { value: '公用設備', i18nKey: 'equipment.categories.utility' },
  { value: '搬運設備', i18nKey: 'equipment.categories.handling' },
  { value: '儀控設備', i18nKey: 'equipment.categories.instrumentation' },
  { value: '環境設備', i18nKey: 'equipment.categories.environmental' },
  { value: '其他', i18nKey: 'equipment.categories.other' },
];

// 模組層級暫存：編輯模式下的原始設備、暫存照片檔案
let _editing = null;
let _photoFile = null;

/**
 * 渲染設備表單頁。
 * @param {Object} params - 路由參數；含 id 時為編輯模式
 */
export async function render(params) {
  const isEdit = !!params?.id;
  let equipment = null;

  if (isEdit) {
    equipment = await Equipment.getById(params.id);
    if (!equipment) {
      return Layout.wrap(
        `<div class="empty-state"><div class="empty-icon">❓</div><p>${escapeHtml(t('equipment.detail.notFound'))}</p><a href="#/equipment" class="btn btn-primary mt-md">${escapeHtml(t('equipment.backToList'))}</a></div>`,
        t('equipment.editTitle')
      );
    }
  }
  _editing = equipment;
  _photoFile = null;

  const title = isEdit ? t('equipment.editTitle') : t('equipment.addTitle');
  const v = (field) => escapeHtml(equipment?.[field] ?? '');

  // 類型選項
  const categoryOptions = CATEGORY_OPTIONS.map(
    (c) =>
      `<option value="${escapeHtml(c.value)}" ${equipment?.category === c.value ? 'selected' : ''}>${escapeHtml(t(c.i18nKey))}</option>`
  ).join('');

  // 狀態選項
  const statusOptions = Object.keys(equipmentStatusMap)
    .map(
      (k) =>
        `<option value="${escapeHtml(k)}" ${equipment?.status === k ? 'selected' : ''}>${escapeHtml(t(`status.${k}`))}</option>`
    )
    .join('');

  // 技術參數列
  const techParams = equipment?.techParams || [];
  const techRowsHtml =
    techParams.length > 0
      ? techParams
          .map(
            (p, i) => renderTechParamRow(p.key || '', p.value || '', p.unit || '', i)
          )
          .join('')
      : renderTechParamRow('', '', '', 0);

  const content = `
    <h1 class="page-title">${escapeHtml(title)}</h1>
    <form id="equipment-form" novalidate>
      <div class="card mb-lg">
        <h3 class="card-title">${escapeHtml(t('equipment.form.sectionBasic'))}</h3>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('equipment.fields.shortName'))} *</label>
            <input type="text" id="eq-name" class="form-input" value="${v('name')}" required placeholder="${escapeHtml(t('equipment.form.namePlaceholder'))}">
          </div>
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('equipment.fields.fullName'))}</label>
            <input type="text" id="eq-fullName" class="form-input" value="${v('fullName')}" placeholder="${escapeHtml(t('equipment.form.fullNamePlaceholder'))}">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('equipment.fields.model'))}</label>
            <input type="text" id="eq-model" class="form-input" value="${v('model')}">
          </div>
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('equipment.fields.category'))}</label>
            <select id="eq-category" class="form-select">
              <option value="">${escapeHtml(t('common.pleaseSelect'))}</option>
              ${categoryOptions}
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('equipment.fields.area'))}</label>
            <input type="text" id="eq-area" class="form-input" value="${v('area')}" placeholder="${escapeHtml(t('equipment.form.areaPlaceholder'))}">
          </div>
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('equipment.fields.location'))}</label>
            <input type="text" id="eq-location" class="form-input" value="${v('location')}" placeholder="${escapeHtml(t('equipment.form.locationPlaceholder'))}">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('equipment.fields.installDate'))}</label>
            <input type="date" id="eq-installDate" class="form-input" value="${v('installDate')}">
          </div>
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('common.status'))}</label>
            <select id="eq-status" class="form-select">
              ${statusOptions}
            </select>
          </div>
        </div>
      </div>

      <div class="card mb-lg">
        <h3 class="card-title">${escapeHtml(t('equipment.form.sectionVendor'))}</h3>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('equipment.fields.manufacturer'))}</label>
            <input type="text" id="eq-manufacturer" class="form-input" value="${v('manufacturer')}">
          </div>
          <div class="form-group">
            <label class="form-label">${escapeHtml(t('equipment.fields.supplier'))}</label>
            <input type="text" id="eq-supplier" class="form-input" value="${v('supplier')}">
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('equipment.fields.serialNumber'))}</label>
          <input type="text" id="eq-serialNumber" class="form-input" value="${v('serialNumber')}">
        </div>
      </div>

      <div class="card mb-lg">
        <div class="flex items-center justify-between mb-md">
          <h3 class="card-title" style="margin:0;">${escapeHtml(t('equipment.techParams.title'))}</h3>
          <button type="button" class="btn btn-secondary btn-sm" id="add-param-btn">+ ${escapeHtml(t('equipment.techParams.add'))}</button>
        </div>
        <div id="tech-params-list">${techRowsHtml}</div>
      </div>

      <div class="card mb-lg">
        <h3 class="card-title">${escapeHtml(t('equipment.form.sectionPhoto'))}</h3>
        ${Photo.render('equipment-main')}
      </div>

      <div class="flex gap-md">
        <button type="submit" class="btn btn-primary" id="eq-save-btn">${escapeHtml(t('common.save'))}</button>
        <a href="#/equipment" class="btn btn-secondary">${escapeHtml(t('common.cancel'))}</a>
      </div>
    </form>
  `;

  return Layout.wrap(content, title);
}

/** 渲染單一技術參數列 */
function renderTechParamRow(key, value, unit, index) {
  return `
    <div class="form-row tech-param-row" data-index="${index}">
      <div class="form-group" style="flex:2;">
        <input type="text" class="form-input tech-param-key" value="${escapeHtml(key)}" placeholder="${escapeHtml(t('equipment.techParams.name'))}">
      </div>
      <div class="form-group" style="flex:2;">
        <input type="text" class="form-input tech-param-value" value="${escapeHtml(value)}" placeholder="${escapeHtml(t('equipment.techParams.value'))}">
      </div>
      <div class="form-group" style="flex:1;">
        <input type="text" class="form-input tech-param-unit" value="${escapeHtml(unit)}" placeholder="${escapeHtml(t('equipment.techParams.unit'))}">
      </div>
      <div class="form-group" style="flex:0 0 auto;">
        <button type="button" class="btn btn-danger btn-sm remove-param-btn" style="height:44px;">${escapeHtml(t('equipment.techParams.remove'))}</button>
      </div>
    </div>
  `;
}

/** 收集表單資料 */
function collectFormData() {
  const getVal = (id) => {
    const el = document.getElementById(id);
    return el ? el.value.trim() : '';
  };

  // 收集技術參數
  const techParams = [];
  document.querySelectorAll('#tech-params-list .tech-param-row').forEach((row) => {
    const key = row.querySelector('.tech-param-key')?.value.trim();
    const value = row.querySelector('.tech-param-value')?.value.trim();
    const unit = row.querySelector('.tech-param-unit')?.value.trim();
    if (key || value) {
      techParams.push({ key: key || '', value: value || '', unit: unit || '' });
    }
  });

  return {
    name: getVal('eq-name'),
    fullName: getVal('eq-fullName'),
    model: getVal('eq-model'),
    category: getVal('eq-category'),
    area: getVal('eq-area'),
    location: getVal('eq-location'),
    installDate: getVal('eq-installDate'),
    status: getVal('eq-status'),
    manufacturer: getVal('eq-manufacturer'),
    supplier: getVal('eq-supplier'),
    serialNumber: getVal('eq-serialNumber'),
    techParams,
  };
}

/** 掛載表單事件 */
export function mount(_params) {
  Layout.mount();

  // 照片擷取
  Photo.mount('equipment-main', (blobUrl, file) => {
    _photoFile = file || null;
  });

  // 若為編輯模式且已有照片，顯示既有照片預覽
  if (_editing?.photoKey) {
    Photo.renderThumb(_editing.photoKey).then((html) => {
      const preview = document.getElementById('photo-preview-equipment-main');
      if (preview) preview.innerHTML = html;
    });
  }

  // --- 新增 / 移除技術參數列 ---
  const paramList = document.getElementById('tech-params-list');
  const addParamBtn = document.getElementById('add-param-btn');
  if (addParamBtn && paramList) {
    addParamBtn.addEventListener('click', () => {
      const idx = paramList.children.length;
      const wrapper = document.createElement('div');
      wrapper.innerHTML = renderTechParamRow('', '', '', idx);
      paramList.appendChild(wrapper.firstElementChild);
    });

    // 事件委派：移除按鈕
    paramList.addEventListener('click', (e) => {
      if (e.target.closest('.remove-param-btn')) {
        const row = e.target.closest('.tech-param-row');
        // 至少保留一列
        if (paramList.children.length > 1) {
          row.remove();
        } else {
          // 清空最後一列而非移除
          row.querySelectorAll('input').forEach((i) => (i.value = ''));
        }
      }
    });
  }

  // --- 表單送出 ---
  const form = document.getElementById('equipment-form');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = collectFormData();

      if (!data.name) {
        Toast.show(t('equipment.form.nameRequired'), 'warning');
        return;
      }

      const saveBtn = document.getElementById('eq-save-btn');
      saveBtn.disabled = true;
      saveBtn.textContent = t('common.saving');

      try {
        // 處理照片：若有新照片則轉為 data URL 存入後端
        if (_photoFile) {
          data.photoKey = await fileToDataURL(_photoFile);
        } else if (_editing?.photoKey) {
          data.photoKey = _editing.photoKey;
        }

        let saved;
        if (_editing) {
          // 編輯模式：保留既有 standardTemplateIds 與 qrToken
          data.standardTemplateIds = _editing.standardTemplateIds || [];
          saved = await Equipment.update(_editing.id, data);
          Toast.show(t('equipment.form.updated'), 'success');
        } else {
          saved = await Equipment.create(data);
          Toast.show(t('equipment.form.created'), 'success');
        }
        location.hash = `#/equipment/${saved.id}`;
      } catch (err) {
        console.error('儲存設備失敗:', err);
        Toast.show(t('equipment.form.saveFailed') + ': ' + (err.message || t('common.unknownError')), 'error');
        saveBtn.disabled = false;
        saveBtn.textContent = t('common.save');
      }
    });
  }
}

export default { render, mount };
