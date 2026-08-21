// ===== 登入頁 =====
// 登入頁不套用 Layout 包裝器，直接回傳全螢幕登入介面。
// 提供帳密登入與四角色快速體驗登入。
// 登入成功後導向儀表板（#/dashboard）。

import * as Auth from '../../core/auth.js';
import * as Toast from '../../components/toast.js';
import { escapeHtml, roleMap } from '../../core/utils.js';
import { t } from '../../core/i18n.js';

// 快速登入角色定義（含圖示；顯示標籤由 i18n roles.* 提供）
const QUICK_ROLES = [
  { role: 'inspector', icon: '✅' },
  { role: 'technician', icon: '🔧' },
  { role: 'supervisor', icon: '👔' },
  { role: 'admin', icon: '⚙️' },
];

/**
 * 渲染登入頁 HTML（不套用 Layout）。
 * @returns {string}
 */
export async function render(_params) {
  const roleButtons = QUICK_ROLES.map(
    (r) => `
      <button type="button" class="btn btn-secondary" data-role="${r.role}">
        <span class="role-icon">${r.icon}</span>
        <span>${t('roles.' + r.role)}</span>
      </button>`
  ).join('');

  return `
    <div class="login-page">
      <div class="login-card">
        <h1 class="login-title">${escapeHtml(t('auth.title'))}</h1>
        <p class="login-subtitle">${escapeHtml(t('auth.subtitle'))}</p>

        <form id="login-form" autocomplete="off" novalidate>
          <div class="form-group">
            <label class="form-label" for="login-employee-id">${escapeHtml(t('auth.employeeId'))}</label>
            <input
              type="text"
              id="login-employee-id"
              class="form-input"
              placeholder="${escapeHtml(t('auth.employeeId'))}"
              autocomplete="username"
              required
            >
          </div>
          <div class="form-group">
            <label class="form-label" for="login-password">${escapeHtml(t('auth.password'))}</label>
            <input
              type="password"
              id="login-password"
              class="form-input"
              placeholder="${escapeHtml(t('auth.password'))}"
              autocomplete="current-password"
              required
            >
          </div>
          <button type="submit" class="btn btn-primary btn-block btn-lg" id="login-submit">
            ${escapeHtml(t('auth.loginBtn'))}
          </button>
        </form>

        <div class="role-quick-login">
          ${roleButtons}
        </div>
        <p class="text-muted text-center" style="font-size:var(--font-xs);margin-top:var(--space-lg);">
          ${escapeHtml(t('auth.quickLoginHint'))}
        </p>
      </div>
    </div>
  `;
}

/**
 * 掛載登入頁事件：表單送出與快速角色登入。
 */
export function mount(_params) {
  const form = document.getElementById('login-form');

  // --- 帳密登入 ---
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const employeeId = document.getElementById('login-employee-id').value.trim();
      const password = document.getElementById('login-password').value;

      if (!employeeId || !password) {
        Toast.show(t('auth.pleaseEnterCredentials'), 'warning');
        return;
      }

      const submitBtn = document.getElementById('login-submit');
      const originalText = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = t('auth.loggingIn');

      try {
        const result = await Auth.login(employeeId, password);
        if (result.ok) {
          Toast.show(t('auth.welcome', { name: result.user.name }), 'success');
          location.hash = '#/dashboard';
        } else {
          Toast.show(result.error || t('auth.loginFailed'), 'error');
        }
      } catch (err) {
        console.error('登入錯誤:', err);
        Toast.show(t('auth.loginError', { msg: err.message || t('common.unknownError') }), 'error');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = originalText;
      }
    });
  }

  // --- 快速角色登入 ---
  const roleBtns = document.querySelectorAll('.role-quick-login [data-role]');
  roleBtns.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const role = btn.dataset.role;
      btn.disabled = true;
      try {
        const result = await Auth.loginByRole(role);
        if (result.ok) {
          Toast.show(t('auth.loggedInAs', { role: t('roles.' + role) }), 'success');
          location.hash = '#/dashboard';
        } else {
          Toast.show(result.error || t('auth.quickLoginFailed'), 'error');
        }
      } catch (err) {
        console.error('快速登入錯誤:', err);
        Toast.show(t('auth.loginError', { msg: err.message || t('common.unknownError') }), 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });
}

export default { render, mount };
