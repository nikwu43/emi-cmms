// ===== 巡檢排程器 =====
// 職責：依巡檢計劃的 nextRunAt 定時生成待執行任務。
// 依賴：inspectionPlan model 的 generatePendingTasks。
// 設計依據：實作計畫第 387 行 — 無後端排程器，改以「開啟應用時計算所有計劃 nextRunAt，
//           若到期則生成 pending 記錄」+ 定時器每分鐘檢查。符合離線單機場景。

import * as Plan from '../models/inspectionPlan.js';
import * as WorkOrder from '../models/workOrder.js';

// 自動排程的檢查間隔（毫秒）：每 60 秒檢查一次
const SCHEDULE_INTERVAL_MS = 60 * 1000;

// 排程定時器參照（模組層級，確保單一實例）
let scheduleTimer = null;

/**
 * 執行一次排程：產生所有到期計劃的待執行任務 + 逾期升級檢查。
 * @returns {Promise<{tasks:number, escalated:number}>} 本次產生的任務數量與升級數量
 */
export async function runScheduler() {
  const result = { tasks: 0, escalated: 0 };
  try {
    result.tasks = await Plan.generatePendingTasks();
    if (result.tasks > 0) {
      console.info(`[scheduler] 已生成 ${result.tasks} 筆巡檢任務`);
    }
  } catch (e) {
    console.error('[scheduler] 排程執行失敗：', e);
  }
  try {
    result.escalated = await WorkOrder.escalateOverdue();
  } catch (e) {
    console.error('[scheduler] 逾期升級檢查失敗：', e);
  }
  return result;
}

/**
 * 啟動自動排程（每 60 秒檢查一次）。
 * 若已存在排程定時器則先清除，避免重複啟動。
 * 啟動時會立即執行一次，確保開啟應用即補齊到期任務。
 */
export function startAutoSchedule() {
  // 避免重複啟動造成多個定時器並存
  if (scheduleTimer) {
    clearInterval(scheduleTimer);
  }
  scheduleTimer = setInterval(() => {
    runScheduler();
  }, SCHEDULE_INTERVAL_MS);
  // 啟動時立即執行一次，補齊期間到期的任務
  runScheduler();
}

/**
 * 停止自動排程。
 * 清除定時器並釋放參照。
 */
export function stopAutoSchedule() {
  if (scheduleTimer) {
    clearInterval(scheduleTimer);
    scheduleTimer = null;
  }
}
