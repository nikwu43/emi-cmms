// ===== QR 碼顯示組件 =====
import { renderQRToCanvas } from '../../vendor/qrcode.js';
import { encodeQrToken } from '../services/qrService.js';
import { t } from '../core/i18n.js';
import { escapeHtml } from '../core/utils.js';

/** 渲染 QR 碼到指定 canvas 元素 */
export function render(canvasId, equipmentId, options = {}) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const token = encodeQrToken(equipmentId);
  renderQRToCanvas(canvas, token, options);
}

/** 生成 QR 碼的 HTML 區塊 */
export function renderQRDisplay(equipmentId, code) {
  const canvasId = `qr_${equipmentId.slice(0, 8)}`;
  return `
    <div class="qr-display">
      <canvas id="${canvasId}"></canvas>
      <div class="text-center">
        <p class="text-secondary" style="font-size:var(--font-lg);font-weight:600">${code || ''}</p>
        <p class="text-muted" style="font-size:var(--font-xs)">${escapeHtml(t('qr.scanHint'))}</p>
      </div>
      <button class="btn btn-secondary btn-sm" onclick="window.print()">${escapeHtml(t('qr.print'))}</button>
    </div>
  `;
}

/** 掛載 QR 碼到 canvas */
export function mount(equipmentId, _code) {
  const canvasId = `qr_${equipmentId.slice(0, 8)}`;
  setTimeout(() => render(canvasId, equipmentId), 50);
}
