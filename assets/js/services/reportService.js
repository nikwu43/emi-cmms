// ===== 報表聚合服務 =====
// 職責：跨實體的統計與分析，提供儀表板與報表頁所需的聚合資料。
// 依賴：equipment / inspectionRecord / workOrder / maintenance 四個 model。
// 設計依據：實作計畫第 340 行 — 完成率/異常分布/工單效率/趨勢 聚合計算。

import * as Equipment from '../models/equipment.js';
import * as Record from '../models/inspectionRecord.js';
import * as WorkOrder from '../models/workOrder.js';
import * as Maintenance from '../models/maintenance.js';
import * as Kpi from '../models/kpi.js';
import { t } from '../core/i18n.js';

// ---- 洞察規則的視窗與門檻值 ----
const INSIGHT_WINDOW_DAYS = 30;        // 近 30 天的統計視窗
const EXCEPTION_RATE_THRESHOLD = 30;   // 異常率門檻（%），超過即產生警示
const COMPLETION_RATE_THRESHOLD = 60;  // 完成率門檻（%），低於即產生警示
const MAINTENANCE_SOON_DAYS = 7;       // 保養即將到期的天數範圍

/**
 * 取得總覽儀表板資料。
 * 彙整設備數量、設備狀態分布、今日待辦、工單概況、完成率與保養到期數。
 * @returns {Promise<Object>} 總覽物件
 */
export async function getOverview() {
  // --- 設備清單與狀態分布 ---
  const allEquipment = await Equipment.list();
  const equipmentByStatus = {};
  for (const eq of allEquipment) {
    const s = eq.status || 'unknown';
    equipmentByStatus[s] = (equipmentByStatus[s] || 0) + 1;
  }

  // --- 今日待執行巡檢任務 ---
  const todayPending = await Record.getTodayPending();

  // --- 工單概況（未結案 + 逾期） ---
  const openWorkOrders = await WorkOrder.getAllOpen();
  const overdueWorkOrders = openWorkOrders.filter(w => _isOverdue(w.slaDeadline));

  // --- 巡檢完成率（近 N 天） ---
  const completionStats = await Record.getCompletionStats(INSIGHT_WINDOW_DAYS);

  // --- 保養到期數量 ---
  const maintenanceDue = await Maintenance.getDueSoon();

  return {
    totalEquipment: allEquipment.length,
    equipmentByStatus,
    todayPending: todayPending.length,
    openWorkOrders: openWorkOrders.length,
    overdueWorkOrders: overdueWorkOrders.length,
    completionRate: completionStats.rate,
    maintenanceDue: maintenanceDue.length,
  };
}

/**
 * 取得單一設備的深度分析資料。
 * 包含其所有巡檢記錄、工單、異常率、最近一次巡檢與保養歷程。
 * @param {string} equipmentId - 設備 ID
 * @returns {Promise<Object>} 設備分析物件
 */
export async function getEquipmentAnalysis(equipmentId) {
  const records = await Record.getByEquipment(equipmentId);
  const workOrders = await WorkOrder.getByEquipment(equipmentId);
  const maintenanceHistory = await Maintenance.getByEquipment(equipmentId);

  // 異常率 = 異常記錄數 / 總記錄數
  const exceptionCount = records.filter(r => r.status === 'exception').length;
  const exceptionRate = records.length > 0
    ? Math.round(exceptionCount / records.length * 100)
    : 0;

  // 最近一次巡檢：取已執行者，依 executedAt 倒序取第一筆
  const executed = records
    .filter(r => r.executedAt)
    .sort((a, b) => new Date(b.executedAt) - new Date(a.executedAt));
  const lastInspection = executed[0] || null;

  return {
    records,
    workOrders,
    exceptionRate,
    lastInspection,
    maintenanceHistory,
  };
}

/**
 * 取得異常分布（依工單 faultType 分類）。
 * 將所有工單依故障類型聚合，回傳各類型的數量，並依數量遞減排序。
 * @returns {Promise<Array<{type:string, count:number}>>}
 */
export async function getExceptionDistribution() {
  const allWorkOrders = await WorkOrder.list();
  const dist = {};
  for (const w of allWorkOrders) {
    const type = w.faultType || t('common.uncategorized');
    dist[type] = (dist[type] || 0) + 1;
  }
  // 轉為陣列並依數量遞減排序
  return Object.entries(dist)
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count);
}

/**
 * 依規則門檻產生洞察訊息，供儀表板提示使用者。
 * 目前規則：
 *   1. 近 30 天異常率 > 30% 的設備 → warning
 *   2. 存在逾期工單 → warning
 *   3. 保養即將到期（7 天內） → info
 *   4. 近 30 天完成率 < 60% → warning
 *   5. 今日尚有待執行任務 → info
 * @returns {Promise<Array<{level:'warning'|'info', title:string, message:string}>>}
 */
export async function getInsights() {
  const insights = [];
  const since = new Date(Date.now() - INSIGHT_WINDOW_DAYS * 86400000).toISOString();

  // --- 規則一：近 30 天異常率偏高的設備（一次取全部記錄後依設備分組，避免逐設備重複讀取 N+1） ---
  const allEquipment = await Equipment.list();
  const allRecords = await Record.list();
  const recentByEq = new Map();
  for (const r of allRecords) {
    if (r.scheduledAt >= since) {
      if (!recentByEq.has(r.equipmentId)) recentByEq.set(r.equipmentId, []);
      recentByEq.get(r.equipmentId).push(r);
    }
  }
  for (const eq of allEquipment) {
    const recent = recentByEq.get(eq.id) || [];
    if (recent.length === 0) continue;
    const exc = recent.filter(r => r.status === 'exception').length;
    const rate = Math.round(exc / recent.length * 100);
    if (rate > EXCEPTION_RATE_THRESHOLD) {
      insights.push({
        level: 'warning',
        title: t('report.insight.highExceptionRateTitle'),
        message: t('report.insight.highExceptionRateBody', { name: eq.seedKey ? t(eq.seedKey) : (eq.name || eq.code), rate, days: INSIGHT_WINDOW_DAYS }),
      });
    }
  }

  // --- 規則二：逾期工單 ---
  const openWorkOrders = await WorkOrder.getAllOpen();
  const overdue = openWorkOrders.filter(w => _isOverdue(w.slaDeadline));
  if (overdue.length > 0) {
    insights.push({
      level: 'warning',
      title: t('report.insight.overdueTitle'),
      message: t('report.insight.overdueBody', { n: overdue.length }),
    });
  }

  // --- 規則三：保養即將到期 ---
  const maintenanceDue = await Maintenance.getDueSoon();
  if (maintenanceDue.length > 0) {
    insights.push({
      level: 'info',
      title: t('report.insight.maintenanceDueTitle'),
      message: t('report.insight.maintenanceDueBody', { n: maintenanceDue.length, days: MAINTENANCE_SOON_DAYS }),
    });
  }

  // --- 規則四：巡檢完成率偏低 ---
  const completionStats = await Record.getCompletionStats(INSIGHT_WINDOW_DAYS);
  if (completionStats.total > 0 && completionStats.rate < COMPLETION_RATE_THRESHOLD) {
    insights.push({
      level: 'warning',
      title: t('report.insight.lowCompletionTitle'),
      message: t('report.insight.lowCompletionBody', { rate: completionStats.rate, days: INSIGHT_WINDOW_DAYS, threshold: COMPLETION_RATE_THRESHOLD }),
    });
  }

  // --- 規則五：今日待執行任務 ---
  const todayPending = await Record.getTodayPending();
  if (todayPending.length > 0) {
    insights.push({
      level: 'info',
      title: t('report.insight.todayPendingTitle'),
      message: t('report.insight.todayPendingBody', { n: todayPending.length }),
    });
  }

  return insights;
}

/**
 * 取得設備故障率分析資料。
 * 依設備彙整工單數量、故障類型分布、MTBF（平均故障間隔時間）。
 * @param {number} [days=30] - 統計天數範圍
 * @returns {Promise<Array>} 設備故障率排行陣列
 */
export async function getFaultRateAnalysis(days = 30) {
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const allEquipment = await Equipment.list();
  const allWorkOrders = await WorkOrder.list();
  const allRecords = await Record.list();

  // 依設備彙整
  const result = allEquipment.map((eq) => {
    const eqWorkOrders = allWorkOrders.filter(
      (w) => w.equipmentId === eq.id && w.createdAt >= since
    );
    const eqRecords = allRecords.filter(
      (r) => r.equipmentId === eq.id && r.scheduledAt >= since
    );
    const exceptionCount = eqRecords.filter((r) => r.status === 'exception').length;
    const totalRecords = eqRecords.length;
    const exceptionRate = totalRecords > 0
      ? Math.round(exceptionCount / totalRecords * 100)
      : 0;

    // 故障類型分布
    const faultTypeDist = {};
    for (const w of eqWorkOrders) {
      const ft = w.faultType || t('common.uncategorized');
      faultTypeDist[ft] = (faultTypeDist[ft] || 0) + 1;
    }

    // MTBF：若有多張工單，計算第一張到最後一張的平均間隔
    let mtbfDays = 0;
    if (eqWorkOrders.length > 1) {
      const sorted = eqWorkOrders
        .map((w) => new Date(w.createdAt).getTime())
        .sort((a, b) => a - b);
      const intervals = [];
      for (let i = 1; i < sorted.length; i++) {
        intervals.push((sorted[i] - sorted[i - 1]) / 86400000);
      }
      mtbfDays = Math.round(
        (intervals.reduce((a, b) => a + b, 0) / intervals.length) * 10
      ) / 10;
    }

    return {
      equipmentId: eq.id,
      equipmentName: eq.seedKey ? t(eq.seedKey) : eq.name,
      equipmentCode: eq.code,
      area: eq.areaKey ? t(eq.areaKey) : (eq.area || '-'),
      status: eq.status,
      workOrderCount: eqWorkOrders.length,
      exceptionRate,
      exceptionCount,
      totalRecords,
      faultTypeDist,
      mtbfDays,
    };
  });

  // 依工單數量遞減排序
  return result
    .filter((r) => r.workOrderCount > 0 || r.exceptionCount > 0)
    .sort((a, b) => b.workOrderCount - a.workOrderCount);
}

/**
 * 取得故障類型整體分布統計。
 * @param {number} [days=30] - 統計天數範圍
 * @returns {Promise<Array<{type:string, count:number, percentage:number}>>}
 */
export async function getFaultTypeStatistics(days = 30) {
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const allWorkOrders = await WorkOrder.list();
  const recent = allWorkOrders.filter((w) => w.createdAt >= since);

  const dist = {};
  for (const w of recent) {
    const ft = w.faultType || t('common.uncategorized');
    dist[ft] = (dist[ft] || 0) + 1;
  }
  const total = Object.values(dist).reduce((a, b) => a + b, 0);
  return Object.entries(dist)
    .map(([type, count]) => ({
      type,
      count,
      percentage: total > 0 ? Math.round(count / total * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count);
}

// ---- 內部輔助函式 ----

/**
 * 輕量的逾期判定（避免與 slaService 產生循環依賴，故本地實作）。
 * @param {string} deadline - ISO 截止時間字串
 * @returns {boolean}
 */
function _isOverdue(deadline) {
  if (!deadline) return false;
  return new Date(deadline) < Date.now();
}

// ===== KPI 績效計算 =====

/**
 * 計算單一 KPI 的達成率。
 * @param {Object} kpi - KPI 設定 { direction, target }
 * @param {number} actual - 實際數值
 * @returns {number} 達成率（0-150，上限 150 避免異常值主導加權）
 */
function calcAchievement(kpi, actual) {
  if (kpi.target === 0) return 0;

  let rate;
  if (kpi.direction === 'higher') {
    // 數值越高越好：達成率 = 實際值 / 目標值
    rate = (actual / kpi.target) * 100;
  } else {
    // 數值越低越好：達成率 = 目標值 / 實際值
    // 若實際值為 0（如無異常），視為完全達成
    rate = actual === 0 ? 100 : (kpi.target / actual) * 100;
  }

  // 上限 150%，避免單一指標異常高值主導加權平均
  return Math.min(Math.round(rate), 150);
}

/**
 * 取得 KPI 績效快照：計算各項 KPI 的實際值、目標值與達成率。
 * @param {number} [days=30] - 統計天數範圍
 * @returns {Promise<Object>} { items: [...], overallScore: number }
 */
export async function getKpiPerformance(days = 30) {
  const [kpiSettings, allRecords, allWorkOrders, allMaintenance] = await Promise.all([
    Kpi.listEnabled(),
    Record.list(),
    WorkOrder.list(),
    Maintenance.list(),
  ]);

  const since = new Date(Date.now() - days * 86400000).toISOString();

  // ---- 計算各項實際值 ----
  const recentRecords = allRecords.filter((r) => r.scheduledAt >= since);
  const recentWorkOrders = allWorkOrders.filter((w) => w.createdAt >= since);
  const recentMaintenance = allMaintenance.filter((m) =>
    m.lastExecutedAt ? m.lastExecutedAt >= since : m.nextDueAt >= since
  );

  // 巡檢完成率
  const totalInspections = recentRecords.length;
  const completedInspections = recentRecords.filter(
    (r) => r.status === 'done' || r.status === 'exception'
  ).length;
  const inspectionCompletionRate = totalInspections > 0
    ? Math.round((completedInspections / totalInspections) * 100)
    : 0;

  // 巡檢異常率
  const exceptionCount = recentRecords.filter((r) => r.status === 'exception').length;
  const inspectionExceptionRate = totalInspections > 0
    ? Math.round((exceptionCount / totalInspections) * 100)
    : 0;

  // 工單結案率
  const totalWorkOrders = recentWorkOrders.length;
  const closedWorkOrders = recentWorkOrders.filter(
    (w) => w.status === 'closed' || w.status === 'cancelled'
  ).length;
  const workorderClosureRate = totalWorkOrders > 0
    ? Math.round((closedWorkOrders / totalWorkOrders) * 100)
    : 0;

  // 工單平均處理時間（從建立到結案的小時數）
  const resolvedOrders = recentWorkOrders.filter(
    (w) => w.timeline && w.timeline.length > 0
  );
  let avgResolutionHours = 0;
  if (resolvedOrders.length > 0) {
    const resolutionTimes = resolvedOrders.map((w) => {
      const created = new Date(w.createdAt).getTime();
      const lastEvent = w.timeline[w.timeline.length - 1];
      const endTime = new Date(lastEvent.at).getTime();
      return Math.max(0, (endTime - created) / 3600000);
    });
    avgResolutionHours = Math.round(
      (resolutionTimes.reduce((a, b) => a + b, 0) / resolutionTimes.length) * 10
    ) / 10;
  }

  // SLA 達成率
  const slaApplicable = recentWorkOrders.filter((w) => w.slaDeadline);
  const slaMet = slaApplicable.filter((w) => !_isOverdue(w.slaDeadline) ||
    (w.status === 'closed' && new Date(w.timeline?.[w.timeline.length - 1]?.at || 0) <= new Date(w.slaDeadline))
  ).length;
  const slaAchievementRate = slaApplicable.length > 0
    ? Math.round((slaMet / slaApplicable.length) * 100)
    : 100;

  // 保養完成率
  const totalMaintenance = recentMaintenance.length;
  const completedMaintenance = recentMaintenance.filter(
    (m) => m.lastExecutedAt && m.lastExecutedAt >= since
  ).length;
  const maintenanceCompletionRate = totalMaintenance > 0
    ? Math.round((completedMaintenance / totalMaintenance) * 100)
    : 0;

  // ---- 實際值對照表 ----
  const actualValues = {
    inspection_completion_rate: inspectionCompletionRate,
    inspection_exception_rate: inspectionExceptionRate,
    workorder_closure_rate: workorderClosureRate,
    workorder_avg_resolution_hours: avgResolutionHours,
    sla_achievement_rate: slaAchievementRate,
    maintenance_completion_rate: maintenanceCompletionRate,
  };

  // ---- 組合結果 ----
  const items = kpiSettings.map((kpi) => {
    const actual = actualValues[kpi.key] ?? 0;
    const achievement = calcAchievement(kpi, actual);
    return {
      ...kpi,
      actual,
      achievement,
      status: achievement >= 100 ? 'met' : achievement >= 80 ? 'warning' : 'danger',
    };
  });

  // ---- 加權總分 ----
  const totalWeight = items.reduce((s, i) => s + i.weight, 0);
  const weightedSum = items.reduce((s, i) => s + i.achievement * i.weight, 0);
  const overallScore = totalWeight > 0
    ? Math.round(weightedSum / totalWeight)
    : 0;

  return { items, overallScore };
}

/**
 * 取得可靠度指標：MTBF / MTTR / 停機時間 / RCA 覆蓋率。
 * MTBF（平均故障間隔）＝ Σ(故障間隔) / 故障次數
 * MTTR（平均修復時間）＝ Σ(維修工時) / 已修復工單數
 * @param {number} [days=90] - 統計視窗
 * @returns {Promise<Object>}
 */
export async function getReliabilityStats(days = 90) {
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const [allEquipment, allWorkOrders] = await Promise.all([Equipment.list(), WorkOrder.list()]);
  const wos = allWorkOrders.filter(w => w.createdAt >= since);

  // MTBF：依設備的故障工單（created 時間戳間隔）
  const byEq = {};
  for (const w of wos) {
    if (!byEq[w.equipmentId]) byEq[w.equipmentId] = [];
    byEq[w.equipmentId].push(new Date(w.createdAt).getTime());
  }
  const mtbfByEq = {};
  let mtbfTotal = 0, mtbfCount = 0;
  for (const [eqId, times] of Object.entries(byEq)) {
    times.sort((a, b) => a - b);
    let sum = 0, n = 0;
    for (let i = 1; i < times.length; i++) { sum += (times[i] - times[i - 1]); n++; }
    if (n > 0) {
      const daysAvg = Math.round((sum / n) / 86400000 * 10) / 10;
      mtbfByEq[eqId] = daysAvg;
      mtbfTotal += daysAvg; mtbfCount++;
    }
  }

  // MTTR：從 downtimeStart 到 resolvedAt，或 resolvedAt - createdAt
  const resolved = wos.filter(w => ['resolved', 'verified', 'closed', 'rejected'].includes(w.status));
  let mttrSumHours = 0, mttrCount = 0;
  const mttrByEq = {};
  for (const w of resolved) {
    const start = w.downtimeStart || w.createdAt;
    const end = w.downtimeEnd || w.resolvedAt || w.createdAt;
    const hours = Math.max(0, (new Date(end) - new Date(start)) / 3600000);
    if (!mttrByEq[w.equipmentId]) mttrByEq[w.equipmentId] = { sum: 0, count: 0 };
    mttrByEq[w.equipmentId].sum += hours;
    mttrByEq[w.equipmentId].count++;
    mttrSumHours += hours; mttrCount++;
  }

  // 停機總時間（小時）
  const totalDowntimeHours = resolved.reduce((s, w) => {
    const start = w.downtimeStart || w.createdAt;
    const end = w.downtimeEnd || w.resolvedAt || start;
    return s + Math.max(0, (new Date(end) - new Date(start)) / 3600000);
  }, 0);

  // RCA 覆蓋率：已結案工單中有 rootCause 的比例
  const closed = wos.filter(w => w.rootCause || w.failureCode);
  const rcaCoverage = resolved.length > 0 ? Math.round(closed.length / resolved.length * 100) : 0;

  const eqMap = {};
  for (const eq of allEquipment) eqMap[eq.id] = eq;

  return {
    mtbfOverall: mtbfCount > 0 ? Math.round(mtbfTotal / mtbfCount * 10) / 10 : null,
    mttrOverall: mttrCount > 0 ? Math.round(mttrSumHours / mttrCount * 10) / 10 : null,
    totalDowntimeHours: Math.round(totalDowntimeHours * 10) / 10,
    resolvedCount: resolved.length,
    rcaCoverage,
    openCount: wos.filter(w => ['open', 'assigned', 'accepted', 'in_progress'].includes(w.status)).length,
    byEquipment: Object.keys(mtbfByEq).map((eqId) => ({
      equipmentId: eqId,
      equipmentName: eqMap[eqId] ? (eqMap[eqId].seedKey ? t(eqMap[eqId].seedKey) : eqMap[eqId].name) : eqId,
      mtbf: mtbfByEq[eqId] || null,
      mttr: mttrByEq[eqId] && mttrByEq[eqId].count > 0 ? Math.round(mttrByEq[eqId].sum / mttrByEq[eqId].count * 10) / 10 : null,
      workOrderCount: byEq[eqId]?.length || 0,
    })).sort((a, b) => (b.workOrderCount || 0) - (a.workOrderCount || 0)).slice(0, 10),
  };
}

/**
 * PM 合規率：統計期間內「按時完成」的 PM 佔已完成 PM 的比例。
 * 以 maintenance.lastExecutedAt 與 nextDueAt 的時序判斷。
 * @param {number} [days=90]
 * @returns {Promise<Object>}
 */
export async function getPmCompliance(days = 90) {
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const [plans, records] = await Promise.all([Maintenance.list(), Record.list()]);

  // 保養計劃層級的合規：有執行紀錄且在到期日前完成 → 合規
  let compliant = 0, executed = 0;
  const history = [];
  for (const m of plans) {
    if (!m.lastExecutedAt) continue;
    executed++;
    const ok = !m.nextDueAt || new Date(m.lastExecutedAt) <= new Date(m.nextDueAt);
    if (ok) compliant++;
    history.push({ name: m.name, lastExecutedAt: m.lastExecutedAt, nextDueAt: m.nextDueAt, ok });
  }

  // 巡檢記錄層級的合規（排程日完成）
  const recs = records.filter(r => r.scheduledAt >= since && (r.status === 'done' || r.status === 'exception'));
  const recCompliant = recs.filter(r => !r.executedAt || new Date(r.executedAt).toDateString() === new Date(r.scheduledAt).toDateString()).length;

  return {
    pmComplianceRate: executed > 0 ? Math.round(compliant / executed * 100) : null,
    pmExecuted: executed,
    pmCompliant: compliant,
    pmOverdue: executed - compliant,
    inspectionRate: recs.length > 0 ? Math.round(recCompliant / recs.length * 100) : null,
    inspectionTotal: recs.length,
    inspectionCompliant: recCompliant,
    history: history.slice(-20).reverse(),
  };
}

/**
 * 取得可靠度指標：MTBF / MTTR / 停機時間 / RCA 覆蓋率。
 * MTBF（平均故障間隔）＝ Σ(故障間隔) / 故障次數
 * MTTR（平均修復時間）＝ Σ(維修工時) / 已修復工單數
 * @param {number} [days=90] - 統計視窗
 * @returns {Promise<Object>}
 */
