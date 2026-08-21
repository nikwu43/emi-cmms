// ===== 資料備份 / 匯入視圖（管理員、主管） =====
// 提供「匯出全部資料（含巡檢照片）」與「從備份檔匯入還原」功能，
// 做為離線單機環境下的資料安全保險。對應路由：/settings/backup

import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Confirm from '../../components/confirmDialog.js';
import { exportData, importData } from '../../core/backupClient.js';
import { downloadJSON } from '../../core/utils.js';
import { getCurrentUser } from '../../core/store.js';
import { t } from '../../core/i18n.js';

/** 權限檢查：管理員或主管可存取 */
function canAccess() {
  const role = getCurrentUser()?.role;
  return role === 'admin' || role === 'supervisor';
}

/**
 * 渲染資料備份頁面。
 * @returns {Promise<string>} 完整頁面 HTML
 */
export async function render() {
  if (!canAccess()) {
    return Layout.wrap(
      `<div class="empty-state"><div class="empty-icon">🚫</div><p>${t('settings.noPermission')}</p></div>`,
      t('nav.backup')
    );
  }

  const content = `
    <div class="card" style="max-width:720px;">
      <h2 style="margin-top:0;">${t('settings.backup.title')}</h2>
      <p style="color:var(--color-text-secondary);">
        ${t('settings.backup.intro')}
      </p>

      <div style="display:flex;flex-wrap:wrap;gap:var(--space-md);margin:var(--space-lg) 0;">
        <div style="flex:1;min-width:240px;">
          <h3 style="margin-top:0;">${t('settings.backup.exportTitle')}</h3>
          <p style="color:var(--color-text-secondary);font-size:var(--font-sm);">
            ${t('settings.backup.exportDesc')}
          </p>
          <button type="button" class="btn btn-primary" id="backup-export-btn">⬇️ ${t('settings.backup.exportBtn')}</button>
        </div>

        <div style="flex:1;min-width:240px;">
          <h3 style="margin-top:0;">${t('settings.backup.importTitle')}</h3>
          <p style="color:var(--color-text-secondary);font-size:var(--font-sm);">
            ${t('settings.backup.importDesc')}<span style="color:var(--color-fault);">${t('settings.backup.importWarning')}</span>
          </p>
          <input type="file" id="backup-import-file" accept="application/json,.json" class="photo-capture-input" style="display:block;margin-bottom:var(--space-sm);">
          <button type="button" class="btn btn-secondary" id="backup-import-btn">⬆️ ${t('settings.backup.importBtn')}</button>
        </div>
      </div>

      <div id="backup-status" style="font-size:var(--font-sm);color:var(--color-text-muted);"></div>
    </div>
  `;

  return Layout.wrap(content, t('nav.backup'));
}

/**
 * 掛載頁面行為：綁定匯出 / 匯入按鈕。
 */
export function mount() {
  const exportBtn = document.getElementById('backup-export-btn');
  const importBtn = document.getElementById('backup-import-btn');
  const fileInput = document.getElementById('backup-import-file');
  const status = document.getElementById('backup-status');

  if (exportBtn) {
    exportBtn.addEventListener('click', async () => {
      try {
        exportBtn.disabled = true;
        if (status) status.textContent = t('settings.backup.exporting');
        const data = await exportData();
        const ts = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
        downloadJSON(data, `emi-backup-${ts}.json`);
        const rowCount = Object.values(data).reduce(
          (n, arr) => n + (Array.isArray(arr) ? arr.length : 0), 0
        );
        if (status) status.textContent = t('settings.backup.exportDone', { count: rowCount });
        Toast.show(t('settings.backup.exported'), 'success');
      } catch (e) {
        console.error('備份匯出失敗:', e);
        if (status) status.textContent = '';
        Toast.show(t('settings.backup.exportFailed') + ': ' + e.message, 'error');
      } finally {
        exportBtn.disabled = false;
      }
    });
  }

  if (importBtn && fileInput) {
    importBtn.addEventListener('click', () => {
      const file = fileInput.files?.[0];
      if (!file) {
        Toast.show(t('settings.backup.selectFileFirst'), 'warning');
        return;
      }
      Confirm.show({
        title: t('settings.backup.confirmTitle'),
        message: t('settings.backup.confirmMsg'),
        confirmText: t('settings.backup.confirmBtn'),
        confirmClass: 'btn-danger',
        onConfirm: () => doImport(file, status),
      });
    });
  }
}

/** 執行匯入：讀取檔案 → importData（後端清空並重建） → 重新載入 */
async function doImport(file, status) {
  try {
    if (status) status.textContent = t('settings.backup.reading');
    const text = await file.text();
    const data = JSON.parse(text);
    if (status) status.textContent = t('settings.backup.restoring');
    await importData(data);
    Toast.show(t('settings.backup.restored'), 'success');
    setTimeout(() => location.reload(), 800);
  } catch (e) {
    console.error('備份匯入失敗:', e);
    if (status) status.textContent = '';
    Toast.show(t('settings.backup.importFailed') + ': ' + e.message, 'error');
  }
}

export default { render, mount };
