// ===== 掃碼巡檢（行動優先）=====
// 提供大尺寸掃描入口、手動輸入設備編號、以及（若瀏覽器支援）BarcodeDetector 相機掃描。
// 掃描或輸入後解析為設備，建立一筆待執行巡檢記錄並導向巡檢表單。

import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as qrService from '../../services/qrService.js';
import * as Equipment from '../../models/equipment.js';
import * as Record from '../../models/inspectionRecord.js';
import { getCurrentUser } from '../../core/store.js';
import { t } from '../../core/i18n.js';
import { nowISO, escapeHtml , tr} from '../../core/utils.js';

/** 是否支援原生 BarcodeDetector API */
function isBarcodeDetectorSupported() {
  return typeof window !== 'undefined' && 'BarcodeDetector' in window;
}

// 模組層級相機狀態（供 cleanup 能正確釋放資源）
let _stream = null;
let _detector = null;
let _scanLoop = null;

/** 停止相機掃描並釋放資源 */
function stopCamera() {
  if (_scanLoop) {
    cancelAnimationFrame(_scanLoop);
    _scanLoop = null;
  }
  if (_stream) {
    _stream.getTracks().forEach((t) => t.stop());
    _stream = null;
  }
  _detector = null;
  const previewWrap = document.getElementById('camera-preview-wrap');
  if (previewWrap) previewWrap.classList.add('hidden');
}

/**
 * 渲染掃碼頁。
 */
export async function render(_params) {
  const cameraSupported = isBarcodeDetectorSupported();

  const content = `
    <h1 class="page-title">${escapeHtml(t('nav.scanInspection'))}</h1>

    <div class="card text-center mb-lg" style="padding:var(--space-2xl);">
      <div style="font-size:5rem;line-height:1;">📷</div>
      <p class="text-secondary mt-md" style="font-size:var(--font-lg);">
        ${escapeHtml(t('inspection.scan.hint'))}
      </p>
      ${
        cameraSupported
          ? `<button type="button" class="btn btn-primary btn-lg mt-lg" id="scan-camera-btn">${escapeHtml(t('inspection.scan.startCamera'))}</button>`
          : `<p class="text-muted mt-md" style="font-size:var(--font-xs);">${escapeHtml(t('inspection.scan.unsupported'))}</p>`
      }
    </div>

    <div class="card mb-lg">
      <h3 class="card-title">${escapeHtml(t('inspection.scan.manualTitle'))}</h3>
      <form id="manual-scan-form" class="flex gap-sm" style="flex-wrap:wrap;">
        <input
          type="text"
          id="manual-code"
          class="form-input"
          style="flex:1;min-width:200px;"
          placeholder="${escapeHtml(t('inspection.scan.manualPlaceholder'))}"
          autocomplete="off"
        >
        <button type="submit" class="btn btn-primary">${escapeHtml(t('common.confirm'))}</button>
      </form>
      <p class="form-hint">${escapeHtml(t('inspection.scan.pasteHint'))}</p>
    </div>

    <!-- 相機預覽區（啟動掃描時顯示） -->
    <div id="camera-preview-wrap" class="hidden">
      <div class="card">
        <h3 class="card-title">${escapeHtml(t('inspection.scan.scanning'))}</h3>
        <video id="camera-video" autoplay playsinline style="width:100%;border-radius:var(--radius-md);"></video>
        <p class="text-muted text-center mt-md" style="font-size:var(--font-xs);">${escapeHtml(t('inspection.scan.aimHint'))}</p>
        <button type="button" class="btn btn-secondary btn-block mt-md" id="scan-cancel-btn">${escapeHtml(t('inspection.scan.cancel'))}</button>
      </div>
    </div>
  `;

  return Layout.wrap(content, t('nav.scanInspection'));
}

/**
 * 處理掃描 / 輸入的文字，解析為設備並導向巡檢表單。
 * @param {string} text - 掃碼或手動輸入的文字
 */
async function handleScanInput(text) {
  const parsed = qrService.parseInput(text);
  if (!parsed) {
    Toast.show(t('inspection.scan.invalidInput'), 'warning');
    return;
  }

  let equipment = null;

  if (parsed.type === 'qr') {
    // QR Token：直接以設備 ID 查詢
    equipment = await Equipment.getById(parsed.equipmentId);
  } else if (parsed.type === 'code') {
    // 設備編號：以搜尋找出完全符合者
    const results = await Equipment.search(parsed.code);
    equipment =
      results.find((e) => e.code === parsed.code) ||
      results.find((e) => e.code?.toUpperCase() === parsed.code.toUpperCase()) ||
      results[0] ||
      null;
  }

  if (!equipment) {
    Toast.show(
      t('inspection.scan.notFound', {
        type: parsed.type === 'qr' ? 'QR' : t('equipment.fields.code'),
        value: parsed.code || parsed.equipmentId,
      }),
      'error'
    );
    return;
  }

  // 建立一筆待執行巡檢記錄，再導向巡檢表單
  const user = getCurrentUser();
  try {
    const record = await Record.create({
      equipmentId: equipment.id,
      inspectorId: user?.id || '',
      scheduledAt: nowISO(),
      status: 'pending',
    });
    Toast.show(t('inspection.scan.recognized', { name: tr(equipment, 'name') || equipment.code }), 'success');
    location.hash = `#/inspection/${record.id}`;
  } catch (err) {
    console.error('建立巡檢記錄失敗:', err);
    Toast.show(t('inspection.scan.createFailed') + ': ' + (err.message || t('common.unknownError')), 'error');
  }
}

/** 掛載事件 */
export function mount(_params) {
  Layout.mount();

  // --- 手動輸入表單 ---
  const form = document.getElementById('manual-scan-form');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('manual-code');
      const text = input?.value?.trim();
      if (!text) {
        Toast.show(t('inspection.scan.codeRequired'), 'warning');
        return;
      }
      handleScanInput(text);
    });
  }

  // --- 相機掃描（若支援）---
  const cameraBtn = document.getElementById('scan-camera-btn');
  const cancelBtn = document.getElementById('scan-cancel-btn');
  const previewWrap = document.getElementById('camera-preview-wrap');

  if (cameraBtn) {
    cameraBtn.addEventListener('click', async () => {
      try {
        // 建立條碼偵測器（支援 QR 與常見格式）
        const formats = await window.BarcodeDetector.getSupportedFormats();
        _detector = new window.BarcodeDetector({
          formats: formats.includes('qr_code') ? ['qr_code'] : formats,
        });

        _stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });

        const video = document.getElementById('camera-video');
        if (!video) return;
        video.srcObject = _stream;
        if (previewWrap) previewWrap.classList.remove('hidden');

        // 持續偵測
        const detect = async () => {
          if (!_stream) return;
          try {
            const codes = await _detector.detect(video);
            if (codes && codes.length > 0) {
              const value = codes[0].rawValue;
              stopCamera();
              handleScanInput(value);
              return;
            }
          } catch {
            // 偵測過程中的暫時性錯誤可忽略
          }
          _scanLoop = requestAnimationFrame(detect);
        };
        _scanLoop = requestAnimationFrame(detect);
      } catch (err) {
        console.error('啟動相機失敗:', err);
        Toast.show(
          t('inspection.scan.cameraFailed') + ': ' + (err.message || t('inspection.scan.useManual')),
          'error'
        );
        stopCamera();
      }
    });
  }

  if (cancelBtn) {
    cancelBtn.addEventListener('click', stopCamera);
  }
}

/** 頁面卸載時關卸載時關閉相機，釋放攝影機資源 */
export function cleanup() {
  stopCamera();
}

export default { render, mount, cleanup };
