// ===== Hash 路由器 =====

import { isLoggedIn, canAccess } from './auth.js';
import { emit, EVENTS } from './events.js';
import { escapeHtml } from './utils.js';
import { t } from './i18n.js';

const routes = [];
let currentView = null;

/** 註冊路由 */
export function register(pattern, view, options = {}) {
  // 將 :param 轉為正則
  const paramNames = [];
  const regexStr = pattern.replace(/:([^/]+)/g, (_, name) => {
    paramNames.push(name);
    return '([^/]+)';
  });
  routes.push({
    pattern,
    regex: new RegExp(`^${regexStr}$`),
    paramNames,
    view,
    roles: options.roles || [],
    title: options.title || '',
  });
}

/** 解析當前 hash */
function parseHash() {
  let hash = location.hash.slice(1) || '/login';
  if (!hash.startsWith('/')) hash = '/' + hash;
  return hash;
}

/** 比對路由 */
function matchRoute(hash) {
  for (const route of routes) {
    const match = hash.match(route.regex);
    if (match) {
      const params = {};
      route.paramNames.forEach((name, i) => {
        params[name] = decodeURIComponent(match[i + 1]);
      });
      return { route, params };
    }
  }
  return null;
}

/** 導航 */
export function navigate(path) {
  if (!path.startsWith('/')) path = '/' + path;
  location.hash = path;
}

/** 渲染視圖 */
async function render() {
  const hash = parseHash();
  const matched = matchRoute(hash);

  const app = document.getElementById('app');
  if (!app) return;

  // 未登入 → 強制到 /login
  if (!isLoggedIn() && hash !== '/login') {
    navigate('/login');
    return;
  }

  // 已登入但停留在 /login → 導向儀表板
  if (isLoggedIn() && hash === '/login') {
    navigate('/dashboard');
    return;
  }

  if (!matched) {
    app.innerHTML = `<div class="app-content"><div class="empty-state"><div class="empty-icon">404</div><p>${escapeHtml(t('msg.pageNotFound'))}</p><button class="btn btn-primary mt-md" onclick="location.hash='#/dashboard'">${escapeHtml(t('msg.backHome'))}</button></div></div>`;
    return;
  }

  // 權限檢查
  if (matched.route.roles.length > 0 && !canAccess(matched.route.roles)) {
    app.innerHTML = `<div class="app-content"><div class="empty-state"><div class="empty-icon">🚫</div><p>${escapeHtml(t('msg.noPermission'))}</p><button class="btn btn-primary mt-md" onclick="location.hash='#/dashboard'">${escapeHtml(t('msg.backHome'))}</button></div></div>`;
    return;
  }

  emit(EVENTS.NAVIGATE, hash);

  // 載入態
  app.innerHTML = '<div class="loading-overlay"><div class="loading-spinner"></div></div>';

  try {
    if (currentView?.cleanup) currentView.cleanup();
    const viewModule = await matched.route.view();
    currentView = viewModule;
    if (viewModule.render) {
      const html = await viewModule.render(matched.params);
      app.innerHTML = html;
      if (viewModule.mount) viewModule.mount(matched.params);
    }
  } catch (e) {
    console.error('Route render error:', e);
    app.innerHTML = `<div class="app-content"><div class="empty-state"><div class="empty-icon">⚠️</div><p>${escapeHtml(t('msg.pageLoadFailed', { msg: e.message }))}</p></div></div>`;
  }
}

/** 啟動路由器 */
export function startRouter() {
  window.addEventListener('hashchange', render);
  render();
}

/** 取得當前路徑 */
export function currentPath() {
  return parseHash();
}

/** 重新渲染當前路由（語系切換時呼叫，使 t() 立即生效） */
export function refresh() {
  render();
}
