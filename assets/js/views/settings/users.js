// ===== 使用者管理視圖（僅管理員） =====
// 管理使用者帳號：新增、編輯（含密碼重設）、啟用/停用切換、刪除。
// 對應路由：/settings/users

import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Table from '../../components/table.js';
import * as Modal from '../../components/modal.js';
import * as Empty from '../../components/emptyState.js';
import * as Confirm from '../../components/confirmDialog.js';
import * as User from '../../models/user.js';
import { getCurrentUser } from '../../core/store.js';
import { t } from '../../core/i18n.js';
import { escapeHtml, roleMap } from '../../core/utils.js';

// 角色對應的徽章配色
const ROLE_BADGE = {
  inspector: { bg: '#dbeafe', color: '#1e40af' },
  technician: { bg: '#dcfce7', color: '#166534' },
  supervisor: { bg: '#f3e8ff', color: '#6b21a8' },
  admin: { bg: '#fee2e2', color: '#991b1b' },
};

/** 取得角色的當前語系名稱 */
function roleLabel(role) {
  return roleMap[role] ? t(`roles.${role}`) : (role || '-');
}

/** 產生角色徽章 HTML */
function roleBadge(role) {
  const label = roleLabel(role);
  const c = ROLE_BADGE[role] || { bg: '#f3f4f6', color: '#374151' };
  return `<span class="badge" style="background:${c.bg};color:${c.color};">${escapeHtml(label)}</span>`;
}

/** 權限檢查：僅管理員可存取 */
function requireAdmin() {
  const user = getCurrentUser();
  return user?.role === 'admin';
}

/**
 * 渲染使用者管理頁面。
 * @returns {Promise<string>} 完整頁面 HTML
 */
export async function render() {
  // 非管理員 → 顯示無權限提示
  if (!requireAdmin()) {
    const denied = Empty.render('🚫', t('settings.noPermission'), t('settings.backHome'), '#/dashboard');
    return Layout.wrap(denied, t('settings.users.title'));
  }

  const users = await User.list();

  const headerHtml = `
    <div class="flex justify-between items-center mb-lg flex-wrap gap-md">
      <div>
        <h2 class="page-title" style="margin-bottom:0.25rem;">${escapeHtml(t('settings.users.title'))}</h2>
        <p class="text-muted" style="margin:0;">${escapeHtml(t('settings.users.count', { count: users.length }))}</p>
      </div>
      <button class="btn btn-primary" id="btn-new-user">＋ ${escapeHtml(t('settings.users.addBtn'))}</button>
    </div>
  `;

  if (users.length === 0) {
    const empty = Empty.render('👥', t('settings.users.empty'));
    return Layout.wrap(`${headerHtml}${empty}`, t('settings.users.title'));
  }

  // 依姓名排序
  users.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'zh-Hant'));

  const columns = [
    { key: 'name', label: t('settings.users.colName'), render: (v) => `<strong>${escapeHtml(v || t('settings.users.unnamed'))}</strong>` },
    { key: 'employeeId', label: t('auth.employeeId'), width: '120px', render: (v) => escapeHtml(v || '-') },
    { key: 'role', label: t('common.role'), width: '110px', render: (v) => roleBadge(v) },
    { key: 'area', label: t('settings.users.colArea'), width: '120px', render: (v) => escapeHtml(v || '-') },
    {
      key: 'skills',
      label: t('settings.users.colSkills'),
      render: (v) => {
        const skills = v || [];
        if (skills.length === 0) return '<span class="text-muted">-</span>';
        return skills.map((s) => `<span class="badge badge-closed" style="margin:0 4px 2px 0;">${escapeHtml(s)}</span>`).join('');
      },
    },
    {
      key: 'active',
      label: t('common.status'),
      width: '110px',
      render: (v, row) => {
        const active = v !== false;
        return `<button class="btn btn-sm ${active ? 'btn-success' : 'btn-secondary'} toggle-active no-row-click" data-id="${escapeHtml(row.id)}" data-active="${active}">${escapeHtml(active ? t('settings.users.active') : t('settings.users.inactive'))}</button>`;
      },
    },
    {
      key: 'id',
      label: t('settings.colActions'),
      width: '150px',
      render: (v, row) =>
        `<button class="btn btn-sm btn-secondary edit-user no-row-click" data-id="${escapeHtml(v)}" style="margin-right:4px;">${escapeHtml(t('common.edit'))}</button>` +
        `<button class="btn btn-sm btn-danger delete-user no-row-click" data-id="${escapeHtml(v)}" data-name="${escapeHtml(row.name || '')}">${escapeHtml(t('common.delete'))}</button>`,
    },
  ];

  const tableHtml = Table.render({ columns, rows: users });

  return Layout.wrap(`${headerHtml}${tableHtml}`, t('settings.users.title'));
}

/**
 * 掛載頁面事件：新增按鈕、編輯/刪除按鈕、啟用/停用切換。
 */
export function mount() {
  Layout.mount();
  Table.bindRowClicks();

  // 新增使用者按鈕
  document.getElementById('btn-new-user')?.addEventListener('click', () => openUserModal());

  // 編輯按鈕
  document.querySelectorAll('.edit-user').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openUserModal(btn.dataset.id);
    });
  });

  // 刪除按鈕
  document.querySelectorAll('.delete-user').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      const name = btn.dataset.name;
      Confirm.show({
        title: t('settings.users.deleteTitle'),
        message: t('settings.users.deleteMsg', { name }),
        confirmText: t('common.delete'),
        confirmClass: 'btn-danger',
        onConfirm: async () => {
          try {
            await User.remove_(id);
            Toast.show(t('settings.users.deleted'), 'success');
            refresh();
          } catch (err) {
            Toast.show(t('settings.deleteFailed') + ': ' + (err.message || err), 'error');
          }
        },
      });
    });
  });

  // 啟用/停用切換（就地更新）
  document.querySelectorAll('.toggle-active').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      const current = btn.dataset.active === 'true';
      btn.disabled = true;
      try {
        await User.update(id, { active: !current });
        const nowActive = !current;
        btn.dataset.active = String(nowActive);
        btn.textContent = nowActive ? t('settings.users.active') : t('settings.users.inactive');
        btn.classList.toggle('btn-success', nowActive);
        btn.classList.toggle('btn-secondary', !nowActive);
        Toast.show(nowActive ? t('settings.users.activated') : t('settings.users.deactivated'), 'success');
      } catch (err) {
        Toast.show(t('settings.updateFailed') + ': ' + (err.message || err), 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });
}

/**
 * 開啟使用者新增/編輯 Modal 表單。
 * @param {string} [userId] - 傳入則為編輯模式
 */
async function openUserModal(userId) {
  const isEdit = !!userId;
  let user = null;
  if (isEdit) {
    user = await User.getById(userId);
    if (!user) {
      Toast.show(t('settings.users.notFound'), 'error');
      return;
    }
  }

  const roleOptions = Object.keys(roleMap)
    .map((k) => `<option value="${k}" ${user?.role === k ? 'selected' : ''}>${escapeHtml(roleLabel(k))}</option>`)
    .join('');
  const skillsText = (user?.skills || []).join('、');

  const body = `
    <form id="user-form">
      <div class="form-row">
        <div class="form-group">
          <label class="form-label" for="u-name">${escapeHtml(t('settings.users.colName'))} <span style="color:var(--color-fault);">*</span></label>
          <input type="text" id="u-name" class="form-input" value="${escapeHtml(user?.name || '')}" required>
        </div>
        <div class="form-group">
          <label class="form-label" for="u-employeeId">${escapeHtml(t('auth.employeeId'))} <span style="color:var(--color-fault);">*</span></label>
          <input type="text" id="u-employeeId" class="form-input" value="${escapeHtml(user?.employeeId || '')}" required>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label" for="u-role">${escapeHtml(t('common.role'))}</label>
          <select id="u-role" class="form-select">${roleOptions}</select>
        </div>
        <div class="form-group">
          <label class="form-label" for="u-area">${escapeHtml(t('settings.users.colArea'))}</label>
          <input type="text" id="u-area" class="form-input" value="${escapeHtml(user?.area || '')}">
        </div>
      </div>
      <div class="form-group">
        <label class="form-label" for="u-skills">${escapeHtml(t('settings.users.skillsLabel'))}</label>
        <input type="text" id="u-skills" class="form-input" value="${escapeHtml(skillsText)}" placeholder="${escapeHtml(t('settings.users.skillsPlaceholder'))}">
      </div>
      <div class="form-group">
        <label class="form-label" for="u-phone">${escapeHtml(t('settings.users.phone'))}</label>
        <input type="text" id="u-phone" class="form-input" value="${escapeHtml(user?.phone || '')}">
      </div>
      <div class="form-group">
        <label class="form-label" for="u-password">${isEdit ? escapeHtml(t('settings.users.resetPassword')) : `${escapeHtml(t('auth.password'))} <span style="color:var(--color-fault);">*</span>`}</label>
        <input type="password" id="u-password" class="form-input" placeholder="${escapeHtml(isEdit ? t('settings.users.newPasswordPlaceholder') : t('settings.users.defaultPasswordPlaceholder'))}" ${isEdit ? '' : 'required'}>
        <p class="form-hint">${escapeHtml(isEdit ? t('settings.users.resetHint') : t('settings.users.defaultHint'))}</p>
      </div>
      <div class="form-group">
        <label style="display:flex;align-items:center;gap:0.5rem;cursor:pointer;">
          <input type="checkbox" id="u-active" ${user?.active !== false ? 'checked' : ''}> ${escapeHtml(t('settings.users.activeCheckbox'))}
        </label>
      </div>
    </form>
  `;
  const footer = `
    <button type="button" class="btn btn-secondary" id="u-cancel">${escapeHtml(t('common.cancel'))}</button>
    <button type="button" class="btn btn-primary" id="u-save">${escapeHtml(isEdit ? t('settings.saveChanges') : t('settings.users.createBtn'))}</button>
  `;

  Modal.show({ title: isEdit ? t('settings.users.editTitle') : t('settings.users.addBtn'), body, footer });

  document.getElementById('u-cancel')?.addEventListener('click', () => Modal.close());
  document.getElementById('u-save')?.addEventListener('click', async () => {
    const saveBtn = document.getElementById('u-save');
    const name = document.getElementById('u-name').value.trim();
    const employeeId = document.getElementById('u-employeeId').value.trim();
    if (!name) {
      Toast.show(t('settings.users.nameRequired'), 'warning');
      return;
    }
    if (!employeeId) {
      Toast.show(t('settings.users.employeeIdRequired'), 'warning');
      return;
    }
    if (!isEdit && !document.getElementById('u-password').value) {
      // 新增且未填密碼 → 使用預設 123456（model 會處理），此處不阻擋
    }
    saveBtn.disabled = true;
    saveBtn.textContent = t('settings.saving');
    try {
      const skills = document
        .getElementById('u-skills')
        .value.split(/[、,，]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const password = document.getElementById('u-password').value;
      const data = {
        name,
        employeeId,
        role: document.getElementById('u-role').value,
        area: document.getElementById('u-area').value.trim(),
        skills,
        phone: document.getElementById('u-phone').value.trim(),
        active: document.getElementById('u-active').checked,
      };
      if (password) data.password = password;

      if (isEdit) {
        await User.update(userId, data);
        Toast.show(t('settings.users.updated'), 'success');
      } else {
        await User.create(data);
        Toast.show(t('settings.users.created'), 'success');
      }
      Modal.close();
      refresh();
    } catch (err) {
      Toast.show(t('settings.saveFailed') + ': ' + (err.message || err), 'error');
      saveBtn.disabled = false;
      saveBtn.textContent = isEdit ? t('settings.saveChanges') : t('settings.users.createBtn');
    }
  });
}

/** 重新渲染當前頁面 */
async function refresh() {
  const html = await render();
  const app = document.getElementById('app');
  if (app) {
    app.innerHTML = html;
    mount();
  }
}
