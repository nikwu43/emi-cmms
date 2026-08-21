// ===== 側邊欄導航元件 =====
// 依登入使用者角色顯示對應導覽項目，並高亮當前路由。
// 角色權限：
//   - inspector（巡檢員）：總覽、巡檢（任務/掃碼）、工單
//   - technician（維修技術員）：總覽、工單
//   - supervisor（主管）：全部（不含系統設定）
//   - admin（系統管理員）：全部＋系統設定
// 對應 CSS：.app-sidebar / .sidebar-logo / .sidebar-nav / .nav-section-label /
//           .nav-item / .nav-icon / .user-info / .user-name / .user-role

import { getCurrentUser, setState, getState, subscribe } from '../core/store.js';
import { logout } from '../core/auth.js';
import { navigate, currentPath } from '../core/router.js';
import { escapeHtml } from '../core/utils.js';
import { t, getLocale, getSupportedLocales, setLocale } from '../core/i18n.js';
import { on, EVENTS } from '../core/events.js';
import { getThemeIcon, getThemeLabel, cycleTheme } from '../core/theme.js';

/**
 * 導覽區段定義。每個區段含一組導覽項目，每個項目標註可見角色。
 * roles 為空陣列代表所有角色皆可見。
 */
const NAV_SECTIONS = [
  {
    label: 'nav.overview',
    items: [
      { icon: '📊', label: 'nav.dashboard', path: '/dashboard', roles: ['inspector', 'technician', 'supervisor', 'admin'] },
    ],
  },
  {
    label: 'nav.equipment',
    items: [
      { icon: '📋', label: 'nav.equipmentLedger', path: '/equipment', roles: ['supervisor', 'admin'] },
    ],
  },
  {
    label: 'nav.inspection',
    items: [
      { icon: '✅', label: 'nav.myTasks', path: '/inspection', roles: ['inspector', 'supervisor', 'admin'] },
      { icon: '📷', label: 'nav.scanInspection', path: '/inspection/scan', roles: ['inspector', 'supervisor', 'admin'] },
    ],
  },
  {
    label: 'nav.workorders',
    items: [
      { icon: '🔧', label: 'nav.workorders', path: '/workorders', roles: ['inspector', 'technician', 'supervisor', 'admin'] },
    ],
  },
  {
    label: 'nav.plans',
    items: [
      { icon: '📅', label: 'nav.inspectionPlans', path: '/plans', roles: ['supervisor', 'admin'] },
    ],
  },
  {
    label: 'nav.maintenance',
    items: [
      { icon: '🛠', label: 'nav.maintenancePlans', path: '/maintenance', roles: ['supervisor', 'admin'] },
      { icon: '📁', label: 'nav.maintenanceArchive', path: '/maintenance/archive', roles: ['supervisor', 'admin'] },
    ],
  },
  {
    label: 'nav.inventory',
    items: [
      { icon: '📦', label: 'nav.inventoryParts', path: '/inventory/parts', roles: ['supervisor', 'admin', 'technician'] },
      { icon: '🏭', label: 'nav.inventoryWarehouses', path: '/inventory/warehouses', roles: ['supervisor', 'admin'] },
      { icon: '🔄', label: 'nav.inventoryTx', path: '/inventory/transactions', roles: ['supervisor', 'admin', 'technician'] },
    ],
  },
  {
    label: 'nav.purchases',
    items: [
      { icon: '🛒', label: 'nav.purchases', path: '/purchases', roles: ['supervisor', 'admin'] },
      { icon: '📝', label: 'nav.purchaseRequests', path: '/purchases/requests', roles: ['supervisor', 'admin', 'technician'] },
    ],
  },
  {
    label: 'nav.reports',
    items: [
      { icon: '📈', label: 'nav.reports', path: '/reports', roles: ['supervisor', 'admin'] },
      { icon: '📊', label: 'nav.faultRate', path: '/reports/fault-rate', roles: ['supervisor', 'admin'] },
      { icon: '⚙️', label: 'nav.reliability', path: '/reports/reliability', roles: ['supervisor', 'admin'] },
    ],
  },
  {
    label: 'nav.settings',
    items: [
      { icon: '👥', label: 'nav.users', path: '/settings/users', roles: ['admin'] },
      { icon: '📚', label: 'nav.standards', path: '/settings/standards', roles: ['admin', 'supervisor'] },
      { icon: '🎯', label: 'nav.kpi', path: '/settings/kpi', roles: ['admin', 'supervisor'] },
      { icon: '💾', label: 'nav.backup', path: '/settings/backup', roles: ['admin', 'supervisor'] },
      { icon: '📥', label: 'nav.import', path: '/settings/import', roles: ['admin', 'supervisor'] },
      { icon: '🏷', label: 'nav.labels', path: '/settings/labels', roles: ['admin', 'supervisor'] },
    ],
  },
];

/**
 * 依角色過濾出可見的導覽區段（剔除無可見項目的區段）。
 * @param {string} role - 使用者角色鍵
 * @returns {Array} 過濾後的區段陣列
 */
function visibleSections(role) {
  return NAV_SECTIONS
    .map((section) => ({
      ...section,
      items: section.items.filter((item) =>
        item.roles.length === 0 || item.roles.includes(role)
      ),
    }))
    .filter((section) => section.items.length > 0);
}

/**
 * 在可見路徑中找出與當前路徑最相符者（最長前綴比對）。
 * 例如 path='/inspection/scan' 會優先匹配 '/inspection/scan' 而非 '/inspection'。
 * @param {string[]} paths - 可見導覽路徑清單
 * @param {string} current - 當前路徑
 * @returns {string|null} 最佳匹配路徑
 */
function bestMatchRoute(paths, current) {
  let best = null;
  for (const r of paths) {
    if (current === r || current.startsWith(r + '/')) {
      if (!best || r.length > best.length) best = r;
    }
  }
  return best;
}

/**
 * 渲染側邊欄完整 HTML。
 * @returns {string} HTML 字串
 */
export function render() {
  const user = getCurrentUser();
  const role = user?.role || '';
  const sections = visibleSections(role);
  const allPaths = sections.flatMap((s) => s.items.map((i) => i.path));
  const activePath = bestMatchRoute(allPaths, currentPath());

  // 導覽區段 HTML
  const navHtml = sections
    .map((section) => {
      const itemsHtml = section.items
        .map((item) => {
          const isActive = item.path === activePath ? ' active' : '';
          return `
            <a href="#${escapeHtml(item.path)}" class="nav-item${isActive}" data-path="${escapeHtml(item.path)}" role="menuitem">
              <span class="nav-icon">${escapeHtml(item.icon)}</span>
              <span class="nav-label">${escapeHtml(t(item.label))}</span>
            </a>`;
        })
        .join('');

      return `
        <div class="nav-section">
          <div class="nav-section-label">${escapeHtml(t(section.label))}</div>
          ${itemsHtml}
        </div>`;
    })
    .join('');

  // 底部使用者資訊
  const userName = user?.name || t('common.user');
  const roleLabel = role ? t(`roles.${role}`) : '';
  const employeeId = user?.employeeId || '';

  const userInfoHtml = `
    <div class="user-info">
      <div class="user-name">${escapeHtml(userName)}</div>
      <div class="user-role">${escapeHtml(roleLabel)}${employeeId ? ' · ' + escapeHtml(employeeId) : ''}</div>
      <button type="button" class="btn btn-secondary btn-sm btn-block theme-toggle-btn" id="sidebar-theme-toggle" style="margin-top:0.5rem;" aria-label="${escapeHtml(t('nav.toggleTheme'))}">
        ${getThemeIcon()} ${getThemeLabel()}
      </button>
      <div class="lang-switch" style="margin-top:0.5rem;">
        <label class="form-label" for="sidebar-lang" style="font-size:var(--font-xs);margin-bottom:4px;display:block;">${escapeHtml(t('common.language'))}</label>
        <select id="sidebar-lang" class="form-input form-input-sm" style="width:100%;">
          ${getSupportedLocales().map((l) => `<option value="${l.code}" ${l.code === getLocale() ? 'selected' : ''}>${escapeHtml(l.label)}</option>`).join('')}
        </select>
      </div>
      <button type="button" class="btn btn-secondary btn-sm btn-block" id="sidebar-logout" style="margin-top:0.5rem;">
        ${escapeHtml(t('common.logout'))}
      </button>
    </div>
  `;

  return `
    <aside class="app-sidebar" id="app-sidebar">
      <div class="sidebar-logo">${escapeHtml(t('app.name'))}</div>
      <nav class="sidebar-nav" role="menu">
        ${navHtml}
      </nav>
      ${userInfoHtml}
    </aside>
  `;
}

// 暫存事件訂閱解除函式，避免重複綁定
let _unsubNavigate = null;
let _unsubSidebar = null;

/**
 * 掛載側邊欄行為：
 *  - 綁定各導覽項目點擊（導航 + 行動版自動收合）
 *  - 綁定登出按鈕
 *  - 訂閱 NAVIGATE 事件以即時更新高亮項目
 * 應在 render() 結果插入 DOM 後呼叫。
 */
export function mount() {
  // 清除前一次訂閱（防止重複掛載疊加）
  if (_unsubNavigate) { _unsubNavigate(); _unsubNavigate = null; }
  if (_unsubSidebar) { _unsubSidebar(); _unsubSidebar = null; }

  // 導覽項目點擊
  const navItems = document.querySelectorAll('#app-sidebar .nav-item');
  navItems.forEach((el) => {
    el.addEventListener('click', (e) => {
      // 允許 <a href="#..."> 預設行為（hash 變更），但這裡統一用 navigate 確保格式
      e.preventDefault();
      const path = el.dataset.path;
      if (!path) return;
      navigate(path);
      // 行動版點擊後收合側邊欄（桌面版 sidebarOpen 不影響顯示）
      setState('sidebarOpen', false);
    });
  });

  // 登出
  const logoutBtn = document.getElementById('sidebar-logout');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      logout();
      // 登出後導向登入頁（router 會因 isLoggedIn() 為 false 而停留在 /login）
      navigate('/login');
    });
  }

  // 主題切換鈕（側邊欄，桌面版可見）
  const themeBtn = document.getElementById('sidebar-theme-toggle');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => cycleTheme());
  }

  // 語系切換（側邊欄）
  const langSel = document.getElementById('sidebar-lang');
  if (langSel) {
    langSel.addEventListener('change', (e) => setLocale(e.target.value));
  }

  // 訂閱導航事件以更新高亮（外殼不重繪時仍能反映當前頁面）
  _unsubNavigate = on(EVENTS.NAVIGATE, () => {
    updateActive();
  });

  // 訂閱 sidebarOpen 狀態：切換時套用/移除 open 與 show class
  _unsubSidebar = subscribe('sidebarOpen', (open) => {
    const sidebar = document.querySelector('.app-sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    if (sidebar) sidebar.classList.toggle('open', !!open);
    if (backdrop) backdrop.classList.toggle('show', !!open);
  });
  // 套用初始狀態
  const initialOpen = !!getState('sidebarOpen');
  const sidebarEl = document.querySelector('.app-sidebar');
  const backdropEl = document.getElementById('sidebar-backdrop');
  if (sidebarEl) sidebarEl.classList.toggle('open', initialOpen);
  if (backdropEl) backdropEl.classList.toggle('show', initialOpen);
}

/**
 * 依當前路徑重新計算並套用高亮項目。
 * 供路由切換後呼叫，不需整個側邊欄重繪。
 */
export function updateActive() {
  const user = getCurrentUser();
  const role = user?.role || '';
  const sections = visibleSections(role);
  const allPaths = sections.flatMap((s) => s.items.map((i) => i.path));
  const activePath = bestMatchRoute(allPaths, currentPath());

  const navItems = document.querySelectorAll('#app-sidebar .nav-item');
  navItems.forEach((el) => {
    const path = el.dataset.path;
    el.classList.toggle('active', path === activePath);
  });
}

/** 解除所有事件綁定（頁面卸載時可呼叫） */
export function unmount() {
  if (_unsubNavigate) { _unsubNavigate(); _unsubNavigate = null; }
  if (_unsubSidebar) { _unsubSidebar(); _unsubSidebar = null; }
}

export default { render, mount, updateActive, unmount };
