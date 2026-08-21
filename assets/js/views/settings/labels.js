// ===== 資產 / 備件條碼標籤列印 =====
// 對應路由：/settings/labels
// 選擇設備或零件，生成 QR 標籤網格並列印（支援標籤紙）。
import * as Layout from '../../components/layout.js';
import * as Equipment from '../../models/equipment.js';
import { Part, Warehouse } from '../../models/part.js';
import { renderQRToCanvas } from '../../../vendor/qrcode.js';
import { escapeHtml, tr } from '../../core/utils.js';
import { t } from '../../core/i18n.js';

let _equipment = [];
let _parts = [];
let _whMap = {};

export async function render() {
  [_equipment, _parts] = await Promise.all([Equipment.list(), Part.list()]);
  const whs = await Warehouse.list();
  _whMap = {};
  for (const w of whs) _whMap[w.id] = w;

  const content = `
    <div class="flex items-center gap-md mb-lg flex-wrap">
      <h2 class="page-title" style="margin:0;">${escapeHtml(t('labels.title'))}</h2>
    </div>
    <div class="card" style="max-width:860px;">
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('labels.selectType'))}</label>
        <select id="label-type" class="form-select">
          <option value="equipment">${escapeHtml(t('nav.equipment'))}</option>
          <option value="parts">${escapeHtml(t('nav.inventoryParts'))}</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('labels.selectItems'))}</label>
        <div id="label-picker" class="card" style="padding:var(--space-md);max-height:260px;overflow-y:auto;border:1px solid var(--color-border);"></div>
      </div>
      <div class="flex gap-md">
        <button type="button" class="btn btn-primary" id="label-generate">${escapeHtml(t('labels.generate'))}</button>
        <button type="button" class="btn btn-secondary" id="label-print">🖨 ${escapeHtml(t('labels.print'))}</button>
      </div>
    </div>
    <div id="label-preview" class="mt-lg"></div>
  `;
  return Layout.wrap(content, t('labels.title'));
}

function renderPicker(type) {
  const el = document.getElementById('label-picker');
  if (type === 'equipment') {
    el.innerHTML = _equipment.map((e) => `
      <label class="checkbox-item">
        <input type="checkbox" class="label-chk" value="${escapeHtml(e.id)}" data-code="${escapeHtml(e.code)}">
        ${escapeHtml(tr(e, 'name'))} <span class="text-muted">(${escapeHtml(e.code)})</span>
      </label>`).join('');
  } else {
    el.innerHTML = _parts.map((p) => `
      <label class="checkbox-item">
        <input type="checkbox" class="label-chk" value="${escapeHtml(p.id)}" data-code="${escapeHtml(p.code || '')}" data-name="${escapeHtml(p.name)}" data-wh="${escapeHtml(_whMap[p.warehouseId]?.code || '')}">
        ${escapeHtml(p.code)} · ${escapeHtml(p.name)} <span class="text-muted">(${escapeHtml(_whMap[p.warehouseId]?.code || '-')})</span>
      </label>`).join('');
  }
}

export function mount() {
  Layout.mount();
  const typeSel = document.getElementById('label-type');
  renderPicker(typeSel.value);
  typeSel.addEventListener('change', () => renderPicker(typeSel.value));

  document.getElementById('label-generate').addEventListener('click', () => {
    const type = typeSel.value;
    const checked = [...document.querySelectorAll('.label-chk:checked')];
    const preview = document.getElementById('label-preview');
    if (!checked.length) { preview.innerHTML = `<p class="text-muted">${escapeHtml(t('labels.selectFirst'))}</p>`; return; }
    let html = '<div class="label-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:var(--space-md);">';
    for (const chk of checked) {
      const code = chk.dataset.code || '';
      const name = chk.dataset.name || '';
      const wh = chk.dataset.wh || '';
      const canvasId = 'lbl_' + chk.value.slice(0, 8) + '_' + Math.random().toString(36).slice(2, 6);
      html += `
        <div class="label-item" style="border:1px solid var(--color-border);border-radius:var(--radius-md);padding:var(--space-sm);text-align:center;background:#fff;">
          <canvas id="${canvasId}" style="width:120px;height:120px;"></canvas>
          <div style="font-weight:600;font-size:0.85rem;word-break:break-all;">${escapeHtml(name || code)}</div>
          <div style="font-size:0.7rem;color:var(--color-text-muted);">${escapeHtml(code)}${wh ? ' · ' + escapeHtml(wh) : ''}</div>
        </div>`;
    }
    html += '</div>';
    preview.innerHTML = html;
    // 渲染 QR（依勾選順序對應 canvas）
    setTimeout(() => {
      const canvases = [...preview.querySelectorAll('canvas[id^="lbl_"]')];
      canvases.forEach((cv, idx) => {
        const item = checked[idx];
        if (item) renderQRToCanvas(cv, type === 'equipment' ? item.dataset.code : (item.dataset.code || item.value));
      });
    }, 50);
  });

  document.getElementById('label-print').addEventListener('click', () => window.print());
}

export default { render, mount };
