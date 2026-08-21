// ===== 種子資料 Seed Data =====
import { t } from '../core/i18n.js';
// 首次啟動時注入示範資料，確保開箱即用。
// 透過 meta store 的 'seeded' 標記達成冪等性：僅在尚未注入時執行一次。

import * as Equipment from '../models/equipment.js';
import * as Standard from '../models/standard.js';
import * as Plan from '../models/inspectionPlan.js';
import * as Record from '../models/inspectionRecord.js';
import * as WorkOrder from '../models/workOrder.js';
import * as Maintenance from '../models/maintenance.js';
import * as User from '../models/user.js';
import { getMeta, setMeta } from '../core/db.js';
import { nowISO } from '../core/utils.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** N 天前的 ISO 時間 */
const daysAgo = (n) => new Date(Date.now() - n * MS_PER_DAY).toISOString();

/** N 天後的 ISO 時間 */
const daysFromNow = (n) => new Date(Date.now() + n * MS_PER_DAY).toISOString();

/**
 * 注入示範資料至 IndexedDB。
 * 首次執行時建立使用者、標準庫、設備、巡檢計劃、巡檢記錄、工單、保養計劃，
 * 並以 meta 'seeded' 標記避免重複注入。
 * @returns {Promise<boolean>} true 代表本次執行注入；false 代表已注入過而略過。
 */
export async function seedAll() {
  // 冪等檢查：若已注入過則略過
  const seeded = await getMeta('seeded');
  if (seeded) return false;

  // ---------- 使用者 ----------
  const inspector = await User.create({
    name: t('seed.user.inspector'), employeeId: 'INS001', role: 'inspector',
    skills: [t('seed.skill.electrical'), t('seed.skill.mechanical')], area: t('seed.area.a'), phone: '0912345678', password: 'ins123',
  });
  const technician = await User.create({
    name: t('seed.user.technician'), employeeId: 'TEC001', role: 'technician',
    skills: [t('seed.skill.electrical'), t('seed.skill.mechanical'), t('seed.skill.hydraulic')], area: t('seed.area.a'), phone: '0923456789', password: 'tec123',
  });
  const supervisor = await User.create({
    name: t('seed.user.supervisor'), employeeId: 'SUP001', role: 'supervisor',
    area: t('seed.area.a'), phone: '0934567890', password: 'sup123',
  });
  await User.create({
    name: t('seed.user.admin'), employeeId: 'ADM001', role: 'admin',
    phone: '0945678901', password: 'adm123',
  });

  // ---------- 巡檢標準庫 ----------
  const std1 = await Standard.create({ name: t('seed.std.appearance_name'), type: 'boolean', required: true, description: t('seed.std.appearance_desc') });
  const std2 = await Standard.create({ name: t('seed.std.temperature_name'), type: 'numeric', unit: '°C', min: 0, max: 60, description: t('seed.std.temperature_desc') });
  const std3 = await Standard.create({ name: t('seed.std.vibration_name'), type: 'boolean', description: t('seed.std.vibration_desc') });
  const std4 = await Standard.create({ name: t('seed.std.oil_name'), type: 'enum', enumOptions: [t('enum.normal'), t('enum.low'), t('enum.insufficient')], description: t('seed.std.oil_desc') });
  const std5 = await Standard.create({ name: t('seed.std.pressure_name'), type: 'numeric', unit: 'MPa', min: 0.2, max: 0.8, description: t('seed.std.pressure_desc') });
  const std6 = await Standard.create({ name: t('seed.std.sound_name'), type: 'enum', enumOptions: [t('enum.normal'), t('enum.abnormal')], description: t('seed.std.sound_desc') });
  const std7 = await Standard.create({ name: t('seed.std.estop_name'), type: 'boolean', description: t('seed.std.estop_desc') });
  const std8 = await Standard.create({ name: t('seed.std.safety_name'), type: 'boolean', description: t('seed.std.safety_desc') });

  // ---------- 設備台賬 ----------
  const eq1 = await Equipment.create({
    code: 'PRD-A0-001', name: t('seed.eq.e1_name'), fullName: `${t('seed.eq.e1_name')}(海天MA2500)`,
    model: 'MA2500', category: '生產設備', area: t('seed.area.a'), location: 'A棟1F-01',
    status: 'normal', manufacturer: '海天', supplier: '海天國際',
    installDate: '2023-03-15', serialNumber: 'HT20230315001',
    techParams: [
  { key: 'clampingForce', value: '2500', unit: 'kN' },
  { key: 'injectionVolume', value: '3200', unit: 'g' },
    ],
    standardTemplateIds: [std1.id, std2.id, std3.id, std4.id, std5.id, std6.id],
  });
  const eq2 = await Equipment.create({
    code: 'PRD-A0-002', name: t('seed.eq.e2_name'), fullName: `${t('seed.eq.e2_name')}(海天MA1600)`,
    model: 'MA1600', category: '生產設備', area: t('seed.area.a'), location: 'A棟1F-02',
    status: 'warning', manufacturer: '海天',
  });
  const eq3 = await Equipment.create({
    code: 'UTL-B0-001', name: t('seed.eq.e3_name'), fullName: `${t('seed.eq.e3_name')}(復盛SA75)`,
    model: 'SA75', category: '公用設備', area: t('seed.area.b'), location: 'B棟機房-01',
    status: 'normal', manufacturer: '復盛',
  });
  const eq4 = await Equipment.create({
    code: 'UTL-B0-002', name: t('seed.eq.e4_name'), fullName: `${t('seed.eq.e4_name')}(Grundfos NK65)`,
    model: 'NK65', category: '公用設備', area: t('seed.area.b'), location: 'B棟機房-02',
    status: 'fault', manufacturer: 'Grundfos',
  });
  const eq5 = await Equipment.create({
    code: 'TRN-A0-001', name: t('seed.eq.e5_name'), fullName: `${t('seed.eq.e5_name')}(豐田8FGU25)`,
    model: '8FGU25', category: '搬運設備', area: t('seed.area.a'), location: 'A棟倉庫',
    status: 'maintenance', manufacturer: '豐田',
  });
  const eq6 = await Equipment.create({
    code: 'PRD-A0-003', name: t('seed.eq.e6_name'), fullName: `${t('seed.eq.e6_name')}(震德V300)`,
    model: 'V300', category: '生產設備', area: t('seed.area.a'), location: 'A棟1F-03',
    status: 'normal', manufacturer: '震德',
  });

  // ---------- 巡檢計劃 ----------
  const plan = await Plan.create({
    name: t('seed.plan.daily'),
    equipmentIds: [eq1.id, eq2.id, eq6.id],
    standardIds: [std1.id, std2.id, std3.id, std4.id, std5.id, std6.id, std7.id, std8.id],
    frequency: 'daily',
    inspectorIds: [inspector.id],
    startDate: daysAgo(7),
  });

  // ---------- 巡檢記錄：待執行（今日）----------
  const today = nowISO();
  await Record.create({
    planId: plan.id,
    equipmentId: eq1.id,
    inspectorId: inspector.id,
    scheduledAt: today,
    status: 'pending',
  });
  await Record.create({
    planId: plan.id,
    equipmentId: eq2.id,
    inspectorId: inspector.id,
    scheduledAt: today,
    status: 'pending',
  });

  // ---------- 巡檢記錄：已完成（3 天前，全數合格）----------
  const doneRec = await Record.create({
    equipmentId: eq3.id,
    inspectorId: inspector.id,
    scheduledAt: daysAgo(3),
    status: 'done',
    results: [
      { standardId: std1.id, name: t('seed.std.appearance_name'), type: 'boolean', value: true, pass: true, photoKeys: [], remark: '' },
      { standardId: std2.id, name: t('seed.std.temperature_name'), type: 'numeric', value: '45', pass: true, photoKeys: [], remark: '' },
      { standardId: std3.id, name: t('seed.std.vibration_name'), type: 'boolean', value: true, pass: true, photoKeys: [], remark: '' },
      { standardId: std5.id, name: t('seed.std.pressure_name'), type: 'numeric', value: '0.5', pass: true, photoKeys: [], remark: '' },
      { standardId: std6.id, name: t('seed.std.sound_name'), type: 'enum', value: t('enum.normal'), pass: true, photoKeys: [], remark: '' },
    ],
    overallRemark: t('seed.wo.rec_ok'),
  });
  // create() 強制 executedAt 為 null，需另行更新執行時間
  await Record.update(doneRec.id, { executedAt: daysAgo(3), durationSec: 600 });

  // ---------- 巡檢記錄：有異常（2 天前，溫度與壓力不合格）----------
  const exceptionRec = await Record.create({
    equipmentId: eq4.id,
    inspectorId: inspector.id,
    scheduledAt: daysAgo(2),
    status: 'exception',
    results: [
      { standardId: std1.id, name: t('seed.std.appearance_name'), type: 'boolean', value: true, pass: true, photoKeys: [], remark: '' },
      { standardId: std2.id, name: t('seed.std.temperature_name'), type: 'numeric', value: '72', pass: false, photoKeys: [], remark: t('seed.wo.remark_hot') },
      { standardId: std5.id, name: t('seed.std.pressure_name'), type: 'numeric', value: '0.9', pass: false, photoKeys: [], remark: t('seed.wo.remark_pressure') },
      { standardId: std6.id, name: t('seed.std.sound_name'), type: 'enum', value: t('enum.normal'), pass: true, photoKeys: [], remark: '' },
    ],
    overallRemark: t('seed.wo.rec_cool'),
  });
  await Record.update(exceptionRec.id, { executedAt: daysAgo(2), durationSec: 720 });

  // ---------- 工單 ----------
  // 1) 待處理：由上述異常記錄轉單而來
  const wo1 = await WorkOrder.create({
    equipmentId: eq4.id,
    severity: 'high',
    shortDesc: t('seed.wo.wo1_short'),
    fullDesc: t('seed.wo.wo1_full'),
    reporterId: inspector.id,
    source: 'inspection',
    sourceRecordId: exceptionRec.id,
    beforeStatus: 'fault',
  });
  // 將工單回填至來源巡檢記錄，形成異常→工單的關聯
  await Record.update(exceptionRec.id, { generatedWorkOrderIds: [wo1.id] });

  // 2) 已指派
  const wo2 = await WorkOrder.create({
    equipmentId: eq5.id,
    severity: 'medium',
    shortDesc: t('seed.wo.wo2_short'),
    fullDesc: t('seed.wo.wo2_full'),
  });
  await WorkOrder.assign(wo2.id, technician.id, inspector.id);

  // 3) 已結案：走完整狀態流程（待處理→已指派→處理中→已修復→待覆核→已結案）
  const wo3 = await WorkOrder.create({
    equipmentId: eq1.id,
    severity: 'low',
    shortDesc: t('seed.wo.wo3_short'),
    fullDesc: t('seed.wo.wo3_full'),
    reporterId: inspector.id,
  });
  await WorkOrder.assign(wo3.id, technician.id, inspector.id);
  await WorkOrder.transition(wo3.id, 'start', '', technician.id);
  await WorkOrder.resolve(wo3.id, t('seed.wo.remark_clean'), 'normal', [], technician.id);
  await WorkOrder.update(wo3.id, { reviewerId: supervisor.id });
  await WorkOrder.transition(wo3.id, 'verify', '', supervisor.id);
  await WorkOrder.transition(wo3.id, 'close', '', supervisor.id);

  // ---------- 維修保養計劃 ----------
  await Maintenance.create({
    equipmentId: eq1.id,
    name: t('seed.maint.m1'),
    type: 'periodic',
    cycleDays: 30,
    assigneeId: technician.id,
    nextDueAt: daysFromNow(5),
    checklist: [
      { standardId: std1.id, done: false },
      { standardId: std2.id, done: false },
      { standardId: std5.id, done: false },
    ],
  });
  await Maintenance.create({
    equipmentId: eq5.id,
    name: t('seed.maint.m2'),
    type: 'runtime',
    cycleDays: 90,
    assigneeId: technician.id,
    nextDueAt: daysAgo(2), // 逾期未執行
    checklist: [
      { standardId: std1.id, done: false },
      { standardId: std7.id, done: false },
      { standardId: std8.id, done: false },
    ],
  });

  // 標記已完成注入，後續啟動不再重複注入
  await setMeta('seeded', true);

  console.info('[seed] 示範資料注入完成', {
    users: 4, standards: 8, equipment: 6, plans: 1,
    records: 4, workOrders: 3, maintenance: 2,
  });
  return true;
}
