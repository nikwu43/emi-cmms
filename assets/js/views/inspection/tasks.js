// ===== 我的巡檢任務（行動優先）=====
// 顯示當前登入巡檢員的待執行任務，包含今日待辦與逾期未執行任務。
// 每張任務卡片可點擊「開始巡檢」進入巡檢表單。

import * as Layout from '../../components/layout.js';
import * as Empty from '../../components/emptyState.js';
import * as Equipment from '../../models/equipment.js';
import * as Record from '../../models/inspectionRecord.js';
import { getCurrentUser } from '../../core/store.js';
import { t } from '../../core/i18n.js';
import { formatDateTime, escapeHtml, isOverdue , tr} from '../../core/utils.js';

/**
 * 渲染我的巡檢任務頁。
 */
export async function render(_params) {
  const user = getCurrentUser();
  if (!user) {
    return Layout.wrap(
      Empty.render('🔒', t('common.loginRequired'), t('common.login'), '#/login'),
      t('nav.myTasks')
    );
  }

  // 取得設備對照表與今日待執行任務
  const [allEquipment, pending] = await Promise.all([
    Equipment.list(),
    Record.getTodayPending(user.id),
  ]);
  const eqMap = new Map(allEquipment.map((e) => [e.id, e]));

  // 區分「逾期未執行」與「今日待辦」
  const overdue = pending
    .filter((t) => isOverdue(t.scheduledAt))
    .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
  const today = pending
    .filter((t) => !isOverdue(t.scheduledAt))
    .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));

  const content = `
    <div class="flex items-center justify-between mb-lg">
      <h1 class="page-title">${escapeHtml(t('inspection.tasks.title'))}</h1>
      <a href="#/inspection/scan" class="btn btn-primary">📷 ${escapeHtml(t('nav.scanInspection'))}</a>
    </div>

    <div id="task-overdue">
      ${renderTaskList(overdue, eqMap, true)}
    </div>
    <div id="task-today">
      ${renderTaskList(today, eqMap, false)}
    </div>
  `;

  return Layout.wrap(content, t('nav.myTasks'));
}

/** 渲染任務卡片清單；empty=true 時表示逾期區塊 */
function renderTaskList(tasks, eqMap, isOverdueSection) {
  if (!tasks || tasks.length === 0) {
    // 逾期區塊無資料時不顯示空狀態（避免重複提示）
    if (isOverdueSection) return '';
    return Empty.render('✅', t('inspection.tasks.emptyToday'), t('nav.scanInspection'), '#/inspection/scan');
  }

  const sectionTitle = isOverdueSection
    ? `⚠️ ${escapeHtml(t('inspection.tasks.overdue'))}`
    : escapeHtml(t('inspection.tasks.todayTodo'));
  const accentColor = isOverdueSection ? 'var(--color-fault)' : 'var(--color-primary)';

  const scheduledLabel = t('inspection.fields.scheduledAt');
  const overdueLabel = t('inspection.tasks.overdueFlag');
  const startLabel = t('inspection.start');
  const unknownEqLabel = t('equipment.unknown');

  const cards = tasks
    .map((task) => {
      const eq = eqMap.get(task.equipmentId);
      const eqName = eq ? tr(eq, 'name') : unknownEqLabel;
      const eqCode = eq ? eq.code : '';
      const eqArea = eq ? tr(eq, 'area') : '';
      const overdueFlag = isOverdue(task.scheduledAt);
      const timeClass = overdueFlag ? 'style="color:var(--color-fault);"' : '';
      return `
        <div class="todo-item">
          <div class="todo-priority" style="background:${overdueFlag ? 'var(--color-fault)' : accentColor};"></div>
          <div class="flex-1">
            <div style="font-weight:600;font-size:var(--font-base);">${escapeHtml(eqName)}</div>
            <div class="text-muted" style="font-size:var(--font-xs);margin-top:2px;">
              ${escapeHtml(eqCode)}${eqArea ? ' · ' + escapeHtml(eqArea) : ''}
            </div>
            <div class="text-muted" style="font-size:var(--font-xs);margin-top:2px;" ${timeClass}>
              ${escapeHtml(scheduledLabel)}: ${escapeHtml(formatDateTime(task.scheduledAt))}${overdueFlag ? `（${escapeHtml(overdueLabel)}）` : ''}
            </div>
          </div>
          <a href="#/inspection/${escapeHtml(task.id)}" class="btn btn-primary btn-sm">${escapeHtml(startLabel)}</a>
        </div>`;
    })
    .join('');

  return `
    <div class="dashboard-section">
      <h2 class="section-title">${sectionTitle}（${tasks.length}）</h2>
      <div class="todo-list">${cards}</div>
    </div>
  `;
}

/** 掛載事件 */
export function mount(_params) {
  Layout.mount();
}

export default { render, mount };
