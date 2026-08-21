// ===== 拍照擷取元件 =====
// 提供拍照/上傳照片的 input 與預覽區，並能由 IndexedDB 取回照片產生縮圖。
// 使用原生 <input type="file" capture="environment"> 以呼叫後相機（行動裝置優先）。
// 對應 CSS：.photo-thumb
//
// 依賴：../core/db.js 的 getBlobURL（由 photoKey 取得 Blob 並轉為 objectURL）

import { getBlobURL } from '../core/db.js';
import { escapeHtml } from '../core/utils.js';
import { t } from '../core/i18n.js';

// 圖片載入完成後自動回收 objectURL，避免長期使用（尤其工單詳情反覆看圖）
// 造成記憶體洩漏。透過 document 層級的 capture 監聽器，在
// <img data-revoke-on-load> 載入或失敗時回收其 objectURL。
let _revokeBound = false;
function bindRevokeOnLoad() {
  if (_revokeBound) return;
  _revokeBound = true;
  const handler = (e) => {
    const t = e.target;
    if (t && t.tagName === 'IMG' && t.dataset && t.dataset.revokeOnLoad) {
      try { URL.revokeObjectURL(t.src); } catch { /* ignore */ }
      delete t.dataset.revokeOnLoad;
    }
  };
  document.addEventListener('load', handler, true);
  document.addEventListener('error', handler, true);
}

/**
 * 渲染拍照擷取區塊 HTML。
 * @param {string} id - 唯一識別碼，用於命名 input/preview 元素
 * @returns {string} HTML 字串
 */
export function render(id) {
  const safeId = escapeHtml(String(id || 'default'));
  const inputId = `photo-input-${safeId}`;
  const previewId = `photo-preview-${safeId}`;

  return `
    <div class="photo-capture" id="photo-capture-${safeId}">
      <input
        type="file"
        accept="image/*"
        capture="environment"
        id="${inputId}"
        class="photo-capture-input"
        style="display:block;margin-bottom:0.5rem;"
        aria-label="${escapeHtml(t('photo.captureLabel'))}"
      >
      <div class="photo-preview" id="${previewId}"
           style="display:flex;flex-wrap:wrap;gap:0.5rem;min-height:80px;">
      </div>
    </div>
  `;
}

/**
 * 掛載拍照擷取行為。
 * @param {string} id - 與 render() 相同的識別碼
 * @param {Function} onChange - 檔案變更回呼 (blobUrl, file) => void
 *   - blobUrl: 由 File 建立 的 objectURL，可直接用於 <img src>
 *   - file: 原始 File 物件，供上傳/儲存使用
 */
export function mount(id, onChange) {
  const safeId = String(id || 'default');
  const input = document.getElementById(`photo-input-${safeId}`);
  const preview = document.getElementById(`photo-preview-${safeId}`);
  if (!input || !preview) return;

  input.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // 檢查是否為圖片
    if (!file.type.startsWith('image/')) {
      console.warn('photoCapture: 選擇的檔案非圖片格式');
      return;
    }

    // 建立 objectURL 供預覽
    const blobUrl = URL.createObjectURL(file);

    // 渲染預覽縮圖
    preview.innerHTML = '';
    const img = document.createElement('img');
    img.className = 'photo-thumb';
    img.src = blobUrl;
    img.alt = t('common.photoPreview');
    preview.appendChild(img);

    // 提供移除按鈕
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn btn-sm btn-secondary';
    removeBtn.textContent = t('common.remove');
    removeBtn.style.alignSelf = 'flex-start';
    removeBtn.onclick = () => {
      URL.revokeObjectURL(blobUrl);
      preview.innerHTML = '';
      input.value = '';
      if (typeof onChange === 'function') onChange(null, null);
    };
    preview.appendChild(removeBtn);

    // 通知呼叫端
    if (typeof onChange === 'function') {
      try {
        onChange(blobUrl, file);
      } catch (err) {
        console.error('photoCapture onChange 回呼錯誤:', err);
      }
    }
  });
}

/**
 * 由 IndexedDB 取回照片並渲染縮圖 <img>。
 * 非同步函式，回傳 HTML 字串；若找不到照片則回傳佔位元素。
 * @param {string} photoKey - IndexedDB blobs store 的 key
 * @returns {Promise<string>} `<img class="photo-thumb" src="...">` HTML
 */
export async function renderThumb(photoKey) {
  if (!photoKey) {
    return `<div class="photo-thumb" style="display:flex;align-items:center;justify-content:center;color:var(--color-text-muted);background:var(--color-bg);">${escapeHtml(t('common.noImage'))}</div>`;
  }

  bindRevokeOnLoad();
  let url = null;
  try {
    url = await getBlobURL(photoKey);
  } catch (err) {
    console.error('photoCapture renderThumb 取得 blob 失敗:', err);
  }

  if (!url) {
    return `<div class="photo-thumb" style="display:flex;align-items:center;justify-content:center;color:var(--color-text-muted);background:var(--color-bg);">${escapeHtml(t('common.noImage'))}</div>`;
  }

  // data-revoke-on-load：圖片載入或失敗後由 bindRevokeOnLoad 回收 objectURL，避免記憶體洩漏
  return `<img class="photo-thumb" src="${escapeHtml(url)}" alt="${escapeHtml(t('common.photoPreview'))}" loading="lazy" data-revoke-on-load="1">`;
}

export default { render, mount, renderThumb };
