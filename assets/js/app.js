// ===== 設備維護巡檢網站 — 應用入口 =====

// SW 更新時自動刷新頁面，確保載入最新程式碼（避免舊快取導致 bug 持續）
if ('serviceWorker' in navigator) {
  let _reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (_reloading) return;
    _reloading = true;
    console.info('[app] Service Worker 已更新，重新載入頁面…');
    location.reload();
  });
}

import './config.js'; // 設定 window.APP_CONFIG（API_BASE_URL / API_MODE / REGION）
import { openDB, getMeta, exportAll, importAll, clearAll } from './core/db.js';
import { startRouter, register, navigate, refresh } from './core/router.js';
import { initI18n, t } from './core/i18n.js';
import { on, EVENTS } from './core/events.js';
import { downloadJSON, escapeHtml } from './core/utils.js';
import { initTheme } from './core/theme.js';
import { runScheduler, startAutoSchedule } from './services/scheduler.js';
import * as Toast from './components/toast.js';
import { seedAll } from './seed/seedData.js';
import { ensureDefaults as ensureFaultTypes } from './models/faultType.js';
import { ensureDefaults as ensureKpis } from './models/kpi.js';

// ===== 初始化 =====
async function init() {
  // 0. 套用主題偏好（亮/暗/跟隨系統），避免畫面閃爍
  initTheme();

  // 0b. 初始化國際化（載入當前語系，預設依地區 REGION 決定）
  await initI18n();

  // 1. 開啟資料庫
  await openDB();

  // 2. 注入種子資料：API 模式由後端 db:seed 負責，前端不再注入本機資料；
  //    僅在未啟用 API（純離線檢視）時，才於首次啟動注入 IndexedDB 示範資料。
  if (!window.APP_CONFIG.API_MODE) {
    const seeded = await getMeta('seeded');
    if (!seeded) {
      try {
        await seedAll();
        Toast.show(t('msg.seedLoaded'), 'success');
      } catch (e) {
        console.error('Seed error:', e);
        Toast.show(t('msg.seedFailed', { msg: e.message }), 'error');
      }
    }
  }

  // 2b. 靜態部署模式：載入 localApi（內部自行管理 _seedVersion 版本與冪等播種）。
  //     不再依賴 IndexedDB meta 做版本檢查，避免跨儲存層不一致導致重複播種。
  if (window.APP_CONFIG.STATIC_MODE) {
    try {
      await import('./core/localApi.js');
    } catch (e) {
      console.error('LocalApi init error:', e);
    }
  }

  // 3. 確保故障類型已初始化（舊版資料庫升級相容）
  try {
    await ensureFaultTypes();
  } catch (e) {
    console.error('FaultType init error:', e);
  }

  // 3b. 確保 KPI 目標已初始化
  try {
    await ensureKpis();
  } catch (e) {
    console.error('KPI init error:', e);
  }

  // 4. 生成到期巡檢任務 + 自動撤單
  try {
    const result = await runScheduler();
    if (result.tasks > 0) {
      Toast.show(t('msg.autoTasks', { n: result.tasks }), 'info');
    }
    if (result.escalated > 0) {
      Toast.show(t('msg.autoEscalate', { n: result.escalated }), 'warning');
    }
  } catch (e) {
    console.error('Scheduler error:', e);
  }

  // 5. 啟動自動排程（每 60 秒檢查）
  startAutoSchedule();

  // 6. 註冊路由
  registerRoutes();

  // 7. 啟動路由器
  startRouter();

  // 7b. 語系切換：重新渲染當前視圖以套用新翻譯
  window.addEventListener('localechange', () => { refresh(); });

  // 7c. PWA 安裝提示
  setupInstallPrompt();

  // 8. 初始化 Toast 容器
  Toast.init();

  // 8b. 初始化本地 AI 維修助手（懸浮按鈕，懶加載，失敗不影響主流程）
  import('./views/ai/assistant.js')
    .then((m) => m.initAI())
    .catch((e) => console.error('AI 助手初始化失敗（不影響主功能）:', e));

  console.log('✅ 設備維護巡檢網站已啟動');
}

/**
 * 監聽 beforeinstallprompt，顯示可安裝橫幅（PWA）。
 * 使用者點擊後觸發原生安裝流程；語系文字透過 window.i18n 取得。
 */
function setupInstallPrompt() {
  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    showInstallBanner();
  });

  function showInstallBanner() {
    if (document.getElementById('install-banner')) return;
    const hint = (window.i18n && window.i18n.t && window.i18n.t('app.installHint')) || 'Install this app for offline use';
    const banner = document.createElement('div');
    banner.id = 'install-banner';
    banner.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9999;display:flex;gap:8px;align-items:center;background:#1f2937;color:#fff;padding:10px 14px;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.25);font:13px/1.4 system-ui,sans-serif;max-width:92vw;';
    banner.innerHTML =
      `<span>${escapeHtml(hint)}</span>` +
      `<button id="install-btn" style="border:0;background:#2563eb;color:#fff;padding:6px 12px;border-radius:8px;cursor:pointer;">Install</button>` +
      `<button id="install-dismiss" aria-label="dismiss" style="border:0;background:transparent;color:#cbd5e1;font-size:16px;cursor:pointer;line-height:1;">&times;</button>`;
    document.body.appendChild(banner);

    const btn = document.getElementById('install-btn');
    if (btn) btn.addEventListener('click', async () => {
      if (!deferred) return;
      deferred.prompt();
      try { await deferred.userChoice; } catch (_) { /* ignore */ }
      deferred = null;
      banner.remove();
    });
    const dismiss = document.getElementById('install-dismiss');
    if (dismiss) dismiss.addEventListener('click', () => banner.remove());
  }
}

// ===== 路由註冊 =====
function registerRoutes() {
  // 認證
  register('/login', () => import('./views/auth/login.js'));

  // 儀表板
  register('/dashboard', () => import('./views/dashboard.js'));

  // 設備台賬
  register('/equipment', () => import('./views/equipment/list.js'), { roles: ['supervisor', 'admin'] });
  register('/equipment/new', () => import('./views/equipment/form.js'), { roles: ['supervisor', 'admin'] });
  register('/equipment/:id', () => import('./views/equipment/detail.js'));
  register('/equipment/:id/edit', () => import('./views/equipment/form.js'), { roles: ['supervisor', 'admin'] });

  // 巡檢計劃
  register('/plans', () => import('./views/plans/list.js'), { roles: ['supervisor', 'admin'] });
  register('/plans/new', () => import('./views/plans/form.js'), { roles: ['supervisor', 'admin'] });
  register('/plans/:id', () => import('./views/plans/detail.js'), { roles: ['supervisor', 'admin'] });
  register('/plans/:id/edit', () => import('./views/plans/form.js'), { roles: ['supervisor', 'admin'] });

  // 巡檢作業
  register('/inspection', () => import('./views/inspection/tasks.js'), { roles: ['inspector', 'supervisor', 'admin'] });
  register('/inspection/scan', () => import('./views/inspection/scan.js'), { roles: ['inspector', 'supervisor', 'admin'] });
  register('/inspection/history', () => import('./views/inspection/history.js'), { roles: ['inspector', 'supervisor', 'admin'] });
  register('/inspection/:recordId', () => import('./views/inspection/form.js'), { roles: ['inspector', 'supervisor', 'admin'] });

  // 工單
  register('/workorders', () => import('./views/workorders/list.js'));
  register('/workorders/new', () => import('./views/workorders/form.js'));
  register('/workorders/:id', () => import('./views/workorders/detail.js'));

  // 維修保養
  register('/maintenance', () => import('./views/maintenance/list.js'), { roles: ['supervisor', 'admin', 'technician'] });
  register('/maintenance/archive', () => import('./views/maintenance/archive.js'), { roles: ['supervisor', 'admin'] });
  register('/maintenance/:id', () => import('./views/maintenance/detail.js'), { roles: ['supervisor', 'admin', 'technician'] });

  // 報表
  register('/reports', () => import('./views/reports/overview.js'), { roles: ['supervisor', 'admin'] });
  register('/reports/equipment', () => import('./views/reports/equipment.js'), { roles: ['supervisor', 'admin'] });
  register('/reports/fault-rate', () => import('./views/reports/faultRate.js'), { roles: ['supervisor', 'admin'] });
  register('/reports/reliability', () => import('./views/reports/reliability.js'), { roles: ['supervisor', 'admin'] });

  // 庫存 / 備件
  register('/inventory/parts', () => import('./views/inventory/parts.js'), { roles: ['supervisor', 'admin', 'technician'] });
  register('/inventory/warehouses', () => import('./views/inventory/warehouses.js'), { roles: ['supervisor', 'admin'] });
  register('/inventory/transactions', () => import('./views/inventory/transactions.js'), { roles: ['supervisor', 'admin', 'technician'] });

  // 採購 / 請購 / 外部維修
  register('/purchases', () => import('./views/purchases/list.js'), { roles: ['supervisor', 'admin'] });
  register('/purchases/new', () => import('./views/purchases/form.js'), { roles: ['supervisor', 'admin'] });
  register('/purchases/requests', () => import('./views/purchases/requests.js'), { roles: ['supervisor', 'admin', 'technician'] });

  // 設定
  register('/settings/users', () => import('./views/settings/users.js'), { roles: ['admin'] });
  register('/settings/standards', () => import('./views/settings/standards.js'), { roles: ['admin', 'supervisor'] });
  register('/settings/kpi', () => import('./views/settings/kpi.js'), { roles: ['admin', 'supervisor'] });
  register('/settings/backup', () => import('./views/settings/backup.js'), { roles: ['admin', 'supervisor'] });
  register('/settings/import', () => import('./views/settings/import.js'), { roles: ['admin', 'supervisor'] });
  register('/settings/labels', () => import('./views/settings/labels.js'), { roles: ['admin', 'supervisor'] });
}

// ===== 全域事件處理 =====
on(EVENTS.AUTH_LOGOUT, () => {
  navigate('/login');
});

// 匯出供設定頁使用
export { exportAll, importAll, clearAll, downloadJSON };

// ===== 啟動 =====
init().catch(e => {
  console.error('App init error:', e);
  document.getElementById('app').innerHTML = `
    <div class="app-content">
      <div class="empty-state">
        <div class="empty-icon">⚠️</div>
        <p>${escapeHtml(t('msg.initFailed', { msg: e.message }))}</p>
        <button class="btn btn-primary mt-md" onclick="location.reload()">${escapeHtml(t('msg.reload'))}</button>
      </div>
    </div>
  `;
});
