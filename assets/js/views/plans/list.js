// ===== 巡檢計劃清單視圖 =====
// 顯示所有巡檢計劃，支援檢視、啟用/停用切換、多選/全選批次刪除，並可新增計劃。
// 對應路由：/plans

import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Table from '../../components/table.js';
import * as Empty from '../../components/emptyState.js';
import * as Confirm from '../../components/confirmDialog.js';
import * as Plan from '../../models/inspectionPlan.js';
import * as User from '../../models/user.js';
import { formatDateTime, escapeHtml , tr} from '../../core/utils.js';
import { t } from '../../core/i18n.js';

// 頻率對應的徽章配色（frequencyMap 無對應 badge 類別，故以行內樣式呈現）
const FREQUENCY_BADGE = {
  daily: { bg: '#dbeafe', color: '#1e40af' },
  weekly: { bg: '#dcfce7', color: '#166534' },
  monthly: { bg: '#fef3c7', color: '#92400e' },
  custom: { bg: '#f3e8ff', color: '#6b21a8' },
};

/** 產生頻率徽章 HTML */
function frequencyBadge(freq) {
  const label = freq ? t(`plan.frequency.${freq}`) : '-';
  const c = FREQUENCY_BADGE[freq] || { bg: '#f3f4f6', color: '#374151' };
  return `<span class="badge" style="background:${c.bg};color:${c.color};">${escapeHtml(label)}</span>`;
}

/**
 * 渲染巡檢計劃清單頁面。
 * @returns {Promise<string>} 完整頁面 HTML
 */
export async function render() {
  // 同時載入計劃與使用者清單，以解析巡檢員姓名
  const [plans, users] = await Promise.all([
    Plan.list(),
    User.list(),
  ]);

  // 建立 使用者 ID → 顯示名稱 對照表
  const userMap = {};
  for (const u of users) userMap[u.id] = u.name || u.employeeId || t('plan.common.unknown');

  // 依下次執行時間由近到遠排序
  plans.sort((a, b) => new Date(a.nextRunAt || 0) - new Date(b.nextRunAt || 0));

  // === 批次選取工具列（預設隱藏，JS 掛載後根據選取狀態顯示/隱藏） ===
  const toolbarHtml = `
    <div id="batch-toolbar" class="flex justify-between items-center mb-md" style="display:none;background:var(--color-surface-raised);padding:0.6rem 1rem;border-radius:8px;border:1px solid var(--color-border);">
      <span id="batch-count" class="text-muted" style="font-weight:500;"></span>
      <button type="button" id="batch-delete-btn" class="btn btn-danger btn-sm">🗑 ${escapeHtml(t('plan.list.deleteSelected', { n: 0 }))}</button>
    </div>
  `;

  const headerHtml = `
    <div class="flex justify-between items-center mb-lg flex-wrap gap-md">
      <div>
        <h2 class="page-title" style="margin-bottom:0.25rem;">${t('plan.list.title')}</h2>
        <p class="text-muted" style="margin:0;">${t('plan.list.subtitle', { n: plans.length })}</p>
      </div>
      <a href="#/plans/new" class="btn btn-primary">＋ ${t('plan.list.newBtn')}</a>
    </div>
    ${toolbarHtml}
  `;

  // 無資料時顯示空狀態
  if (plans.length === 0) {
    const empty = Empty.render('📋', t('plan.list.empty'), t('plan.list.newBtn'), '#/plans/new');
    return Layout.wrap(`${headerHtml}${empty}`, t('plan.list.title'));
  }

  // === 表格欄位定義（第一個欄位為勾選框） ===
  const columns = [
    {
      key: '_checkbox',
      label: '',
      labelHtml: `<input type="checkbox" id="select-all-checkbox" title="${t('plan.list.selectAll')}" class="no-row-click" style="cursor:pointer;">`,
      width: '36px',
      render: (_v, row) => `<input type="checkbox" class="row-checkbox no-row-click" data-id="${escapeHtml(row.id)}" style="cursor:pointer;">`,
    },
    {
      key: 'name',
      label: t('plan.list.colName'),
      render: (v) => `<strong>${escapeHtml(v || t('plan.common.unnamed'))}</strong>`,
    },
    {
      key: 'equipmentIds',
      label: t('plan.list.colEquipmentCount'),
      width: '90px',
      render: (v) => `<span>${(v || []).length}</span>`,
    },
    {
      key: 'frequency',
      label: t('plan.common.frequency'),
      width: '90px',
      render: (v) => frequencyBadge(v),
    },
    {
      key: 'inspectorIds',
      label: t('roles.inspector'),
      render: (v) => {
        const ids = v || [];
        if (ids.length === 0) return `<span class="text-muted">${t('plan.common.unassigned')}</span>`;
        return ids
          .map((id) => `<span class="badge badge-assigned" style="margin:0 4px 2px 0;">${escapeHtml(userMap[id] || t('plan.common.unknown'))}</span>`)
          .join('');
      },
    },
    {
      key: 'nextRunAt',
      label: t('plan.common.nextRun'),
      width: '150px',
      render: (v) => (v ? formatDateTime(v) : '<span class="text-muted">-</span>'),
    },
    {
      key: 'active',
      label: t('common.status'),
      width: '110px',
      render: (v, row) => {
        const active = v !== false;
        return `<button class="btn btn-sm ${active ? 'btn-success' : 'btn-secondary'} toggle-active no-row-click" data-id="${escapeHtml(row.id)}" data-active="${active}">${active ? t('plan.common.active') : t('plan.common.inactive')}</button>`;
      },
    },
  ];

  const tableHtml = Table.render({
    columns,
    rows: plans,
    onRowClick: (row) => {
      location.hash = `#/plans/${row.id}`;
    },
  });

  return Layout.wrap(`${headerHtml}${tableHtml}`, t('plan.list.title'));
}

/** 更新批次工具列顯示（選取數量與按鈕文字） */
function updateBatchToolbar() {
  const toolbar = document.getElementById('batch-toolbar');
  const countEl = document.getElementById('batch-count');
  const btn = document.getElementById('batch-delete-btn');
  if (!toolbar || !countEl || !btn) return;

  const checked = document.querySelectorAll('.row-checkbox:checked');
  const n = checked.length;

  if (n > 0) {
    toolbar.style.display = 'flex';
    countEl.textContent = t('plan.list.deleteSelected', { n });
    btn.textContent = `🗑 ${t('plan.list.deleteSelected', { n })}`;
  } else {
    toolbar.style.display = 'none';
  }
}

/** 更新全選勾選框狀態（三態：全選/部分/無） */
function updateSelectAllCheckbox() {
  const allBox = document.getElementById('select-all-checkbox');
  const rowBoxes = document.querySelectorAll('.row-checkbox');
  if (!allBox || rowBoxes.length === 0) return;

  const checkedCount = document.querySelectorAll('.row-checkbox:checked').length;
  if (checkedCount === 0) {
    allBox.checked = false;
    allBox.indeterminate = false;
  } else if (checkedCount === rowBoxes.length) {
    allBox.checked = true;
    allBox.indeterminate = false;
  } else {
    allBox.checked = false;
    allBox.indeterminate = true;
  }
}

/**
 * 掛載頁面事件：綁定表格列點擊、啟用/停用切換、勾選框與批次刪除。
 */
export function mount() {
  Layout.mount();
  Table.bindRowClicks();

  // === 全選勾選框 ===
  const selectAll = document.getElementById('select-all-checkbox');
  if (selectAll) {
    selectAll.addEventListener('change', () => {
      const checked = selectAll.checked;
      document.querySelectorAll('.row-checkbox').forEach((cb) => {
        cb.checked = checked;
      });
      updateBatchToolbar();
    });
  }

  // === 個別列勾選框：避免觸發列點擊導航 ===
  document.querySelectorAll('.row-checkbox').forEach((cb) => {
    cb.addEventListener('click', (e) => {
      e.stopPropagation();
      updateSelectAllCheckbox();
      updateBatchToolbar();
    });
  });

  // === 批次刪除按鈕 ===
  const batchBtn = document.getElementById('batch-delete-btn');
  if (batchBtn) {
    batchBtn.addEventListener('click', () => {
      const checkedBoxes = document.querySelectorAll('.row-checkbox:checked');
      const ids = Array.from(checkedBoxes).map((cb) => cb.dataset.id);
      if (ids.length === 0) {
        Toast.show(t('plan.list.noneSelected'), 'warning');
        return;
      }

      Confirm.show({
        title: t('common.confirm'),
        message: t('plan.msg.deleteSelectedConfirm', { n: ids.length }),
        confirmText: t('common.delete'),
        confirmClass: 'btn-danger',
        onConfirm: async () => {
          try {
            // 逐一刪除（同步執行以確保每筆都成功）
            for (const id of ids) {
              await Plan.remove_(id);
            }
            Toast.show(t('plan.msg.selectedDeleted', { n: ids.length }), 'success');
            // 刪除後重新渲染頁面以反映最新清單
            const page = document.getElementById('page-content');
            if (page) {
              page.innerHTML = await render();
              mount();
            }
          } catch (err) {
            Toast.show(err.message || t('plan.msg.deleteFail'), 'error');
          }
        },
      });
    });
  }

  // === 啟用/停用切換按鈕（就地更新狀態，不需整頁重繪） ===
  document.querySelectorAll('.toggle-active').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      const current = btn.dataset.active === 'true';
      btn.disabled = true;
      try {
        await Plan.update(id, { active: !current });
        const nowActive = !current;
        btn.dataset.active = String(nowActive);
        btn.textContent = nowActive ? t('plan.common.active') : t('plan.common.inactive');
        btn.classList.toggle('btn-success', nowActive);
        btn.classList.toggle('btn-secondary', !nowActive);
        Toast.show(nowActive ? t('plan.msg.activated') : t('plan.msg.deactivated'), 'success');
      } catch (err) {
        Toast.show(t('plan.msg.updateFail') + (err.message || err), 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });
}
