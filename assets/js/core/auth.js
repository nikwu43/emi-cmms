// ===== 認證與權限 — API 版 =====
// 帳號驗證改由後端 /api/login（Sanctum Bearer Token）處理；
// 登入成功後將 token 存入 apiClient，並將安全使用者資訊寫入 store。
// 公開函式簽名維持不變：login / loginByRole / logout / currentUser /
// isLoggedIn / hasRole / canAccess / listUsers。

import { api, setToken } from './apiClient.js';
import { setCurrentUser, getCurrentUser, logout as clearSession } from './store.js';
import { t } from './i18n.js';

/** 嘗試登入 */
export async function login(employeeId, password) {
  try {
    const data = await api.post('/login', { employeeId, password });
    setToken(data.token);
    setCurrentUser(data.user);
    return { ok: true, user: data.user };
  } catch (e) {
    return { ok: false, error: e.message || t('msg.loginFailed') };
  }
}

/** 快速角色登入（示範用） */
export async function loginByRole(role) {
  try {
    const data = await api.post('/login-by-role', { role });
    setToken(data.token);
    setCurrentUser(data.user);
    return { ok: true, user: data.user };
  } catch (e) {
    return { ok: false, error: e.message || t('msg.quickLoginFailed') };
  }
}

/** 登出：撤銷後端 token 並清除本機 session */
export async function logout() {
  try {
    await api.post('/logout');
  } catch (e) {
    // 即便後端撤銷失敗，仍清除本機 token 與 session
    console.warn(t('msg.logoutTokenFailed', { msg: e.message }));
  } finally {
    setToken('');
    clearSession();
  }
}

/** 取得當前使用者 */
export function currentUser() {
  return getCurrentUser();
}

/** 是否已登入 */
export function isLoggedIn() {
  return !!getCurrentUser();
}

/** 檢查角色權限 */
export function hasRole(roles) {
  const user = getCurrentUser();
  if (!user) return false;
  if (!roles || roles.length === 0) return true;
  return roles.includes(user.role);
}

/** 路由權限守衛 */
export function canAccess(roles) {
  return hasRole(roles);
}

/** 取得所有使用者 */
export async function listUsers() {
  return api.get('/users');
}

/** 變更密碼（需登入，強制改密流程使用） */
export async function changePassword(currentPassword, newPassword) {
  try {
    const data = await api.post('/change-password', { currentPassword, newPassword });
    if (data && data.user) setCurrentUser(data.user);
    return { ok: true, user: data.user };
  } catch (e) {
    return { ok: false, error: e.message || t('msg.changePasswordFailed') };
  }
}
