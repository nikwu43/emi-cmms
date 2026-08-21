// ===== 純前端本地 API（靜態部署用）=====
import { t } from './i18n.js';
// 將 server.js 的 REST API 邏輯移植到瀏覽器端，
// 使用 localStorage 持久化資料，無需後端伺服器。
// 所有 model 層透過 apiClient.js 呼叫此處，介面完全相容。

const LS_KEY = 'emi_db_v1';
const SEED_VERSION = 5; // 每次變更種子資料結構時遞增，避免舊資料殘留或重複播種

const SLA_HOURS = { low: 72, medium: 24, high: 8, critical: 4 };

const DEFAULT_FAULT_TYPES = ['mechanical','electrical','hydraulic','control','temperature','vibration','oilLeak','noise','appearance','safety','other'];

// ===== 工具函式 =====

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

function nowISO() { return new Date().toISOString(); }

function simpleHash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) + h) + str.charCodeAt(i);
    h = h & 0xffffffff;
  }
  return String(h);
}

function generateEquipmentCode(category, area, seq) {
  const cat = (category || 'EQ').substring(0, 3).toUpperCase();
  const ar = (area || 'A0').substring(0, 2).toUpperCase();
  return `${cat}-${ar}-${String(seq).padStart(3, '0')}`;
}

// ===== 資料庫載入/儲存 =====

function loadDb() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) { console.error('loadDb error:', e); }
  return null;
}

function saveDb() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(db));
  } catch (e) { console.error('saveDb error:', e); }
}

// ===== 實體建立函式 =====

function sanitizeUser(u) {
  if (!u) return u;
  const { passwordHash, ...rest } = u;
  return rest;
}

function createUser(data) {
  const user = {
    id: uuid(),
    name: data.name || '',
    employeeId: data.employeeId || '',
    role: data.role || 'inspector',
    skills: data.skills || [],
    area: data.area || '',
    phone: data.phone || '',
    active: data.active !== undefined ? data.active : true,
    passwordHash: data.password ? simpleHash(data.password) : '',
    createdAt: nowISO(),
    updatedAt: nowISO(),
  };
  db.users.push(user);
  return sanitizeUser(user);
}

function createEquipment(data) {
  const seq = db.equipment.length + 1;
  const eq = {
    id: uuid(),
    code: data.code || generateEquipmentCode(data.category, data.area, seq),
    name: data.name || '',
    fullName: data.fullName || data.name || '',
    seedKey: data.seedKey || null,
    areaKey: data.areaKey || null,
    model: data.model || '',
    category: data.category || '',
    area: data.area || '',
    location: data.location || '',
    installDate: data.installDate || '',
    supplier: data.supplier || '',
    manufacturer: data.manufacturer || '',
    serialNumber: data.serialNumber || '',
    techParams: data.techParams || [],
    status: data.status || 'normal',
    qrToken: data.qrToken || uuid(),
    photoKey: data.photoKey || null,
    standardTemplateIds: data.standardTemplateIds || [],
    createdAt: nowISO(),
    updatedAt: nowISO(),
  };
  db.equipment.push(eq);
  return eq;
}

function createStandard(data) {
  const std = {
    id: uuid(),
    name: data.name || '',
    seedKey: data.seedKey || null,
    descriptionSeedKey: data.descriptionSeedKey || null,
    type: data.type || 'boolean',
    unit: data.unit || '',
    min: data.min !== undefined ? data.min : null,
    max: data.max !== undefined ? data.max : null,
    standardValue: data.standardValue !== undefined ? data.standardValue : null,
    enumOptions: data.enumOptions || [],
    description: data.description || '',
    required: data.required !== undefined ? data.required : true,
    createdAt: nowISO(),
    updatedAt: nowISO(),
  };
  db.standards.push(std);
  return std;
}

function calculateNextRun(frequency, customDays) {
  const now = new Date();
  switch (frequency) {
    case 'daily': now.setDate(now.getDate() + 1); now.setHours(8, 0, 0, 0); break;
    case 'weekly': now.setDate(now.getDate() + 7); now.setHours(8, 0, 0, 0); break;
    case 'monthly': now.setMonth(now.getMonth() + 1); now.setHours(8, 0, 0, 0); break;
    case 'custom': now.setDate(now.getDate() + (customDays || 14)); now.setHours(8, 0, 0, 0); break;
    default: now.setDate(now.getDate() + 7);
  }
  return now.toISOString();
}

function createPlan(data) {
  console.info('[localApi] createPlan 被呼叫，名稱:', data.name, 'seedKey:', data.seedKey || '(無)');
  // 防護：name 必填，拒絕空名稱計劃（與 server.js 一致，避免垃圾計劃復發）
  const name = (data.name || '').trim();
  if (!name) {
    throw new Error('計劃名稱不可為空');
  }
  const plan = {
    id: uuid(),
    name,
    seedKey: data.seedKey || null,
    equipmentIds: data.equipmentIds || [],
    standardIds: data.standardIds || [],
    frequency: data.frequency || 'weekly',
    customDays: data.customDays || null,
    inspectorIds: data.inspectorIds || [],
    skillRequired: data.skillRequired || '',
    startDate: data.startDate || nowISO(),
    endDate: data.endDate || null,
    active: data.active !== undefined ? data.active : true,
    nextRunAt: data.nextRunAt || calculateNextRun(data.frequency, data.customDays),
    createdAt: nowISO(),
    updatedAt: nowISO(),
  };
  db.plans.push(plan);
  return plan;
}

function createRecord(data) {
  const rec = {
    id: uuid(),
    planId: data.planId || null,
    equipmentId: data.equipmentId || '',
    inspectorId: data.inspectorId || '',
    scheduledAt: data.scheduledAt || nowISO(),
    executedAt: data.executedAt || null,
    status: data.status || 'pending',
    results: data.results || [],
    overallRemark: data.overallRemark || '',
    location: data.location || '',
    durationSec: data.durationSec || 0,
    generatedWorkOrderIds: data.generatedWorkOrderIds || [],
    createdAt: nowISO(),
    updatedAt: nowISO(),
  };
  db.records.push(rec);
  return rec;
}

function updateRecord(id, data) {
  const rec = db.records.find(r => r.id === id);
  if (!rec) return null;
  Object.assign(rec, data, { updatedAt: nowISO() });
  return rec;
}

function createWorkOrder(data) {
  const severity = data.severity || 'medium';
  const wo = {
    id: uuid(),
    equipmentId: data.equipmentId || '',
    faultType: data.faultType || '',
    failureCode: data.failureCode || '',
    rootCause: data.rootCause || '',
    severity,
    source: data.source || 'manual',
    sourceRecordId: data.sourceRecordId || null,
    shortDesc: data.shortDesc || (data.fullDesc ? data.fullDesc.slice(0, 30) : ''),
    seedKey: data.seedKey || null,
    fullDescSeedKey: data.fullDescSeedKey || null,
    fullDesc: data.fullDesc || data.shortDesc || '',
    photoKeys: data.photoKeys || [],
    downtimeStart: data.downtimeStart || null,
    downtimeEnd: data.downtimeEnd || null,
    status: 'open',
    reporterId: data.reporterId || '',
    assigneeId: data.assigneeId || null,
    reviewerId: data.reviewerId || null,
    createdAt: nowISO(),
    assignedAt: null,
    resolvedAt: null,
    closedAt: null,
    resolution: '',
    partsUsed: data.partsUsed || [], // [{ partId, partName, qty, unitCost }]
    laborHours: data.laborHours !== undefined ? data.laborHours : null,
    beforeStatus: data.beforeStatus || '',
    afterStatus: '',
    escalated: false,
    slaDeadline: data.slaDeadline || new Date(Date.now() + (SLA_HOURS[severity] || 24) * 3600000).toISOString(),
    timeline: [{ at: nowISO(), actor: data.reporterId || '', action: 'created', note: '' }],
  };
  db.workorders.push(wo);
  return wo;
}

function updateWorkOrder(id, data) {
  const wo = db.workorders.find(w => w.id === id);
  if (!wo) return null;
  Object.assign(wo, data, { updatedAt: nowISO() });
  return wo;
}

function assignWorkOrder(id, assigneeId, actor) {
  const wo = db.workorders.find(w => w.id === id);
  if (!wo) return null;
  wo.assigneeId = assigneeId;
  wo.status = 'assigned';
  wo.assignedAt = nowISO();
  wo.timeline.push({ at: nowISO(), actor: actor || '', action: 'assigned', note: '' });
  return wo;
}

function transitionWorkOrder(id, action, note, actor) {
  const wo = db.workorders.find(w => w.id === id);
  if (!wo) return null;
  const transitions = {
    accept: { from: 'assigned', to: 'accepted' },
    start: { from: 'accepted', to: 'in_progress' },
    verify: { from: 'resolved', to: 'verified' },
    close: { from: 'verified', to: 'closed' },
    reject: { from: 'resolved', to: 'rejected' },
    reopen: { from: ['closed', 'rejected'], to: 'open' },
    cancel: { from: '*', to: 'cancelled' },
  };
  const t = transitions[action];
  if (!t) return null;
  wo.status = t.to;
  if (action === 'close') wo.closedAt = nowISO();
  if (action === 'reopen') { wo.escalated = false; }
  wo.timeline.push({ at: nowISO(), actor: actor || '', action, note: note || '' });
  return wo;
}

function resolveWorkOrder(id, resolution, afterStatus, photoKeys, actor) {
  const wo = db.workorders.find(w => w.id === id);
  if (!wo) return null;
  wo.status = 'resolved';
  wo.resolution = resolution;
  wo.afterStatus = afterStatus;
  wo.resolvedAt = nowISO();
  if (wo.downtimeStart && !wo.downtimeEnd) wo.downtimeEnd = nowISO();
  if (photoKeys && photoKeys.length) wo.photoKeys = [...(wo.photoKeys || []), ...photoKeys];
  // 若工單帶有用料明細（partsUsed），解決時自動扣減庫存
  if (Array.isArray(wo.partsUsed) && wo.partsUsed.length > 0) {
    for (const pu of wo.partsUsed) {
      if (!pu.partId) continue;
      try {
        applyStockChange(pu.partId, -(Number(pu.qty) || 0), {
          type: 'issue', refType: 'workorder', refId: wo.id,
          note: `WO ${wo.shortDesc?.slice(0, 20) || ''}`.trim(),
        });
      } catch (_) { /* 庫存不足或零件已刪除：記錄但不停下工單流程 */ }
    }
  }
  wo.timeline.push({ at: nowISO(), actor: actor || '', action: 'resolved', note: resolution });
  saveDb();
  return wo;
}

function createMaintenance(data) {
  const m = {
    id: uuid(),
    equipmentId: data.equipmentId || '',
    name: data.name || '',
    seedKey: data.seedKey || null,
    type: data.type || 'periodic',
    cycleDays: data.cycleDays || 30,
    runtimeHoursThreshold: data.runtimeHoursThreshold || null,
    lastDoneAt: data.lastDoneAt || null,
    lastExecutedAt: data.lastExecutedAt || null,
    nextDueAt: data.nextDueAt || new Date(Date.now() + (data.cycleDays || 30) * 86400000).toISOString(),
    assigneeId: data.assigneeId || '',
    checklist: data.checklist || [],
    requiredSkills: data.requiredSkills || [],
    requiredTools: data.requiredTools || [],
    estimatedHours: data.estimatedHours || null,
    requiredPartIds: data.requiredPartIds || [],
    active: data.active !== undefined ? data.active : true,
    createdAt: nowISO(),
    updatedAt: nowISO(),
  };
  db.maintenance.push(m);
  return m;
}

// ===== 倉庫 / 零件 / 庫存異動 =====

function createWarehouse(data) {
  const w = {
    id: uuid(),
    code: data.code || `WH-${db.warehouses.length + 1}`,
    name: data.name || '',
    country: data.country || '',
    site: data.site || '',
    address: data.address || '',
    isMain: data.isMain !== undefined ? data.isMain : false,
    createdAt: nowISO(),
    updatedAt: nowISO(),
  };
  db.warehouses.push(w);
  return w;
}

function createPart(data) {
  const p = {
    id: uuid(),
    code: data.code || '',
    name: data.name || '',
    category: data.category || '',
    unit: data.unit || 'pcs',
    warehouseId: data.warehouseId || '',
    qtyOnHand: data.qtyOnHand !== undefined ? data.qtyOnHand : 0,
    minQty: data.minQty !== undefined ? data.minQty : 0,
    maxQty: data.maxQty !== undefined ? data.maxQty : null,
    reorderQty: data.reorderQty !== undefined ? data.reorderQty : 0,
    abcClass: data.abcClass || 'C', // A / B / C
    unitCost: data.unitCost !== undefined ? data.unitCost : 0,
    currency: data.currency || '',
    supplier: data.supplier || '',
    shelfLocation: data.shelfLocation || '',
    fifo: data.fifo !== undefined ? data.fifo : true, // FIFO 啟用
    barcode: data.barcode || '',
    createdAt: nowISO(),
    updatedAt: nowISO(),
  };
  db.parts.push(p);
  return p;
}

function createStockTransaction(data) {
  const tx = {
    id: uuid(),
    type: data.type || 'adjust', // receive / issue / transfer / adjust / return
    partId: data.partId || '',
    warehouseId: data.warehouseId || '',
    toWarehouseId: data.toWarehouseId || null,
    qty: data.qty !== undefined ? data.qty : 0,
    refType: data.refType || '', // workorder / purchase / external-repair / manual
    refId: data.refId || '',
    note: data.note || '',
    actorId: data.actorId || '',
    createdAt: nowISO(),
  };
  db.stockTransactions.push(tx);
  return tx;
}

/** 調整零件庫存並記錄異動（工單扣減、入庫、調撥共用） */
function applyStockChange(partId, qtyChange, opts = {}) {
  const part = db.parts.find(p => p.id === partId);
  if (!part) throw ApiError('Part not found: ' + partId, 404);
  const newQty = (part.qtyOnHand || 0) + qtyChange;
  if (newQty < 0) throw ApiError(t('inventory.insufficientStock'), 400);
  part.qtyOnHand = newQty;
  part.updatedAt = nowISO();
  createStockTransaction({
    type: opts.type || 'adjust',
    partId,
    warehouseId: opts.warehouseId || part.warehouseId,
    toWarehouseId: opts.toWarehouseId || null,
    qty: Math.abs(qtyChange),
    refType: opts.refType || '',
    refId: opts.refId || '',
    note: opts.note || '',
    actorId: opts.actorId || '',
  });
  return part;
}

// ===== 採購 / 外部維修 =====

function createPurchaseRequest(data) {
  const pr = {
    id: uuid(),
    no: data.no || `PR-${String(db.purchaseRequests.length + 1).padStart(4, '0')}`,
    title: data.title || '',
    items: data.items || [], // [{ partName, qty, unit, estimatedCost, currency }]
    requestedBy: data.requestedBy || '',
    requesterId: data.requesterId || '',
    neededBy: data.neededBy || null,
    status: data.status || 'pending', // pending / approved / rejected / converted
    note: data.note || '',
    createdAt: nowISO(),
    updatedAt: nowISO(),
  };
  db.purchaseRequests.push(pr);
  return pr;
}

function createPurchaseOrder(data) {
  const po = {
    id: uuid(),
    no: data.no || `PO-${String(db.purchaseOrders.length + 1).padStart(4, '0')}`,
    type: data.type || 'local', // local / import
    vendor: data.vendor || '',
    vendorCountry: data.vendorCountry || '',
    currency: data.currency || '',
    items: data.items || [], // [{ partId, partName, qty, unitCost, lineTotal }]
    status: data.status || 'draft', // draft / approved / ordered / shipped / received / closed
    shippingCost: data.shippingCost || 0,
    customsCost: data.customsCost || 0,
    landedCost: data.landedCost || 0,
    etd: data.etd || null,
    eta: data.eta || null,
    createdBy: data.createdBy || '',
    approvedBy: data.approvedBy || '',
    note: data.note || '',
    createdAt: nowISO(),
    updatedAt: nowISO(),
  };
  db.purchaseOrders.push(po);
  return po;
}

function createExternalRepair(data) {
  const er = {
    id: uuid(),
    no: data.no || `ER-${String(db.externalRepairs.length + 1).padStart(4, '0')}`,
    vendor: data.vendor || '',
    equipmentId: data.equipmentId || '',
    partId: data.partId || '',
    description: data.description || '',
    status: data.status || 'sent', // sent / in_progress / returned / warranty / closed
    warrantyMonths: data.warrantyMonths || null,
    sentAt: data.sentAt || nowISO(),
    returnedAt: data.returnedAt || null,
    cost: data.cost || 0,
    currency: data.currency || '',
    note: data.note || '',
    createdAt: nowISO(),
    updatedAt: nowISO(),
  };
  db.externalRepairs.push(er);
  return er;
}

// ===== 種子資料 =====

/** 以固定 seedKey 檢查種子計劃是否已存在（不依賴語系相依的名稱比對） */
function hasSeedPlan(seedKey) {
  return db.plans.some(p => p.seedKey === seedKey);
}

function seedData() {
  // 硬守衛：如果資料庫已有計劃，絕不重新播種（防止任何路徑導致重複）
  if (db.plans.length > 0) {
    console.warn('[localApi] seedData 被呼叫但已有計劃，跳過播種');
    return;
  }
  const inspector = createUser({
    name: t('seed.user.inspector'), employeeId: 'INS001', role: 'inspector',
    skills: [t('seed.skill.electrical'), t('seed.skill.mechanical')], area: t('seed.area.a'), phone: '0912345678', password: 'ins123',
  });
  const technician = createUser({
    name: t('seed.user.technician'), employeeId: 'TEC001', role: 'technician',
    skills: [t('seed.skill.electrical'), t('seed.skill.mechanical'), t('seed.skill.hydraulic')], area: t('seed.area.a'), phone: '0923456789', password: 'tec123',
  });
  const supervisor = createUser({
    name: t('seed.user.supervisor'), employeeId: 'SUP001', role: 'supervisor',
    area: t('seed.area.a'), phone: '0934567890', password: 'sup123',
  });
  createUser({
    name: t('seed.user.admin'), employeeId: 'ADM001', role: 'admin',
    phone: '0945678901', password: 'adm123',
  });

  const std1 = createStandard({ name: t('seed.std.appearance_name'), seedKey: 'seed.std.appearance_name', descriptionSeedKey: 'seed.std.appearance_desc', type: 'boolean', required: true, description: t('seed.std.appearance_desc') });
  const std2 = createStandard({ name: t('seed.std.temperature_name'), seedKey: 'seed.std.temperature_name', descriptionSeedKey: 'seed.std.temperature_desc', type: 'numeric', unit: '°C', min: 0, max: 60, description: t('seed.std.temperature_desc') });
  const std3 = createStandard({ name: t('seed.std.vibration_name'), seedKey: 'seed.std.vibration_name', descriptionSeedKey: 'seed.std.vibration_desc', type: 'boolean', description: t('seed.std.vibration_desc') });
  const std4 = createStandard({ name: t('seed.std.oil_name'), seedKey: 'seed.std.oil_name', descriptionSeedKey: 'seed.std.oil_desc', type: 'enum', enumOptions: [t('enum.normal'), t('enum.low'), t('enum.insufficient')], description: t('seed.std.oil_desc') });
  const std5 = createStandard({ name: t('seed.std.pressure_name'), seedKey: 'seed.std.pressure_name', descriptionSeedKey: 'seed.std.pressure_desc', type: 'numeric', unit: 'MPa', min: 0.2, max: 0.8, description: t('seed.std.pressure_desc') });
  const std6 = createStandard({ name: t('seed.std.sound_name'), seedKey: 'seed.std.sound_name', descriptionSeedKey: 'seed.std.sound_desc', type: 'enum', enumOptions: [t('enum.normal'), t('enum.abnormal')], description: t('seed.std.sound_desc') });
  const std7 = createStandard({ name: t('seed.std.estop_name'), seedKey: 'seed.std.estop_name', descriptionSeedKey: 'seed.std.estop_desc', type: 'boolean', description: t('seed.std.estop_desc') });
  const std8 = createStandard({ name: t('seed.std.safety_name'), seedKey: 'seed.std.safety_name', descriptionSeedKey: 'seed.std.safety_desc', type: 'boolean', description: t('seed.std.safety_desc') });

  const eq1 = createEquipment({
    code: 'PRD-A0-001', name: t('seed.eq.e1_name'), fullName: `${t('seed.eq.e1_name')}(海天MA2500)`,
    seedKey: 'seed.eq.e1_name',
    areaKey: 'seed.area.a',
    model: 'MA2500', category: '生產設備', area: t('seed.area.a'), location: 'A棟1F-01',
    status: 'normal', manufacturer: '海天', supplier: '海天國際',
    installDate: '2023-03-15', serialNumber: 'HT20230315001',
    techParams: [{ key: 'clampingForce', value: '2500', unit: 'kN' }, { key: 'injectionVolume', value: '3200', unit: 'g' }],
    standardTemplateIds: [std1.id, std2.id, std3.id, std4.id, std5.id, std6.id],
  });
  const eq2 = createEquipment({
    code: 'PRD-A0-002', name: t('seed.eq.e2_name'), fullName: `${t('seed.eq.e2_name')}(海天MA1600)`,
    seedKey: 'seed.eq.e2_name',
    areaKey: 'seed.area.a',
    model: 'MA1600', category: '生產設備', area: t('seed.area.a'), location: 'A棟1F-02',
    status: 'warning', manufacturer: '海天',
  });
  const eq3 = createEquipment({
    code: 'UTL-B0-001', name: t('seed.eq.e3_name'), fullName: `${t('seed.eq.e3_name')}(復盛SA75)`,
    seedKey: 'seed.eq.e3_name',
    areaKey: 'seed.area.b',
    model: 'SA75', category: '公用設備', area: t('seed.area.b'), location: 'B棟機房-01',
    status: 'normal', manufacturer: '復盛',
  });
  const eq4 = createEquipment({
    code: 'UTL-B0-002', name: t('seed.eq.e4_name'), fullName: `${t('seed.eq.e4_name')}(Grundfos NK65)`,
    seedKey: 'seed.eq.e4_name',
    areaKey: 'seed.area.b',
    model: 'NK65', category: '公用設備', area: t('seed.area.b'), location: 'B棟機房-02',
    status: 'fault', manufacturer: 'Grundfos',
  });
  const eq5 = createEquipment({
    code: 'TRN-A0-001', name: t('seed.eq.e5_name'), fullName: `${t('seed.eq.e5_name')}(豐田8FGU25)`,
    seedKey: 'seed.eq.e5_name',
    areaKey: 'seed.area.a',
    model: '8FGU25', category: '搬運設備', area: t('seed.area.a'), location: 'A棟倉庫',
    status: 'maintenance', manufacturer: '豐田',
  });
  const eq6 = createEquipment({
    code: 'PRD-A0-003', name: t('seed.eq.e6_name'), fullName: `${t('seed.eq.e6_name')}(震德V300)`,
    seedKey: 'seed.eq.e6_name',
    areaKey: 'seed.area.a',
    model: 'V300', category: '生產設備', area: t('seed.area.a'), location: 'A棟1F-03',
    status: 'normal', manufacturer: '震德',
  });

  // 種子計劃：以 seedKey 判斷是否存在（冪等保護，避免 Ctrl+Shift+R 重複建立）
  if (!hasSeedPlan('seed.plan.daily')) {
    createPlan({
      name: t('seed.plan.daily'),
      seedKey: 'seed.plan.daily',
      equipmentIds: [eq1.id, eq2.id, eq6.id],
      standardIds: [std1.id, std2.id, std3.id, std4.id, std5.id, std6.id, std7.id, std8.id],
      frequency: 'daily',
      inspectorIds: [inspector.id],
      startDate: new Date(Date.now() - 7 * 86400000).toISOString(),
    });
  }

  const plan = db.plans.find(p => p.seedKey === 'seed.plan.daily') || db.plans[0];
  if (plan) {
    const today = nowISO();
    // 冪等：當日已存在相同計劃+設備的待執行記錄則跳過
    const pendingExists = db.records.some(r =>
      r.planId === plan.id && r.status === 'pending' &&
      r.scheduledAt && r.scheduledAt.slice(0, 10) === today.slice(0, 10)
    );
    if (!pendingExists) {
      createRecord({ planId: plan.id, equipmentId: eq1.id, inspectorId: inspector.id, scheduledAt: today, status: 'pending' });
      createRecord({ planId: plan.id, equipmentId: eq2.id, inspectorId: inspector.id, scheduledAt: today, status: 'pending' });
    }

    // 已完成記錄（3 天前）
    const doneExists = db.records.some(r => r.equipmentId === eq3.id && r.status === 'done');
    if (!doneExists) {
      const doneRec = createRecord({
        equipmentId: eq3.id, inspectorId: inspector.id,
        scheduledAt: new Date(Date.now() - 3 * 86400000).toISOString(),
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
      updateRecord(doneRec.id, { executedAt: new Date(Date.now() - 3 * 86400000).toISOString(), durationSec: 600 });
    }

    // 異常記錄（2 天前）
    const excExists = db.records.some(r => r.equipmentId === eq4.id && r.status === 'exception');
    if (!excExists) {
      const exceptionRec = createRecord({
        equipmentId: eq4.id, inspectorId: inspector.id,
        scheduledAt: new Date(Date.now() - 2 * 86400000).toISOString(),
        status: 'exception',
        results: [
          { standardId: std1.id, name: t('seed.std.appearance_name'), type: 'boolean', value: true, pass: true, photoKeys: [], remark: '' },
          { standardId: std2.id, name: t('seed.std.temperature_name'), type: 'numeric', value: '72', pass: false, photoKeys: [], remark: t('seed.wo.remark_hot') },
          { standardId: std5.id, name: t('seed.std.pressure_name'), type: 'numeric', value: '0.9', pass: false, photoKeys: [], remark: t('seed.wo.remark_pressure') },
          { standardId: std6.id, name: t('seed.std.sound_name'), type: 'enum', value: t('enum.normal'), pass: true, photoKeys: [], remark: '' },
        ],
        overallRemark: t('seed.wo.rec_cool'),
      });
      updateRecord(exceptionRec.id, { executedAt: new Date(Date.now() - 2 * 86400000).toISOString(), durationSec: 720 });
    }
  }

  // 工單（以 seedKey 為冪等鍵，跨語系穩定）
  const wo1Exists = db.workorders.some(w => w.seedKey === 'seed.wo.wo1_short');
  if (!wo1Exists) {
    const wo1 = createWorkOrder({
      equipmentId: eq4.id, severity: 'high',
      shortDesc: t('seed.wo.wo1_short'),
      seedKey: 'seed.wo.wo1_short',
      fullDescSeedKey: 'seed.wo.wo1_full',
      fullDesc: t('seed.wo.wo1_full'),
      reporterId: inspector.id, source: 'inspection', sourceRecordId: null,
      beforeStatus: 'fault',
    });
    const excRec = db.records.find(r => r.equipmentId === eq4.id && r.status === 'exception');
    if (excRec) updateRecord(excRec.id, { generatedWorkOrderIds: [wo1.id] });
  }

  const wo2Exists = db.workorders.some(w => w.seedKey === 'seed.wo.wo2_short');
  if (!wo2Exists) {
    const wo2 = createWorkOrder({
      equipmentId: eq5.id, severity: 'medium',
      shortDesc: t('seed.wo.wo2_short'),
      seedKey: 'seed.wo.wo2_short',
      fullDescSeedKey: 'seed.wo.wo2_full',
      fullDesc: t('seed.wo.wo2_full'),
    });
    assignWorkOrder(wo2.id, technician.id, inspector.id);
  }

  const wo3Exists = db.workorders.some(w => w.seedKey === 'seed.wo.wo3_short');
  if (!wo3Exists) {
    const wo3 = createWorkOrder({
      equipmentId: eq1.id, severity: 'low',
      shortDesc: t('seed.wo.wo3_short'),
      seedKey: 'seed.wo.wo3_short',
      fullDescSeedKey: 'seed.wo.wo3_full',
      fullDesc: t('seed.wo.wo3_full'),
      reporterId: inspector.id,
    });
    assignWorkOrder(wo3.id, technician.id, inspector.id);
    transitionWorkOrder(wo3.id, 'start', '', technician.id);
    resolveWorkOrder(wo3.id, t('seed.wo.remark_clean'), 'normal', [], technician.id);
    updateWorkOrder(wo3.id, { reviewerId: supervisor.id });
    transitionWorkOrder(wo3.id, 'verify', '', supervisor.id);
    transitionWorkOrder(wo3.id, 'close', '', supervisor.id);
  }

  // 維修保養（以 seedKey 為冪等鍵，跨語系穩定）
  const m1Exists = db.maintenance.some(m => m.seedKey === 'seed.maint.m1');
  if (!m1Exists) {
    createMaintenance({
      equipmentId: eq1.id, name: t('seed.maint.m1'), seedKey: 'seed.maint.m1', type: 'periodic', cycleDays: 30,
      assigneeId: technician.id, nextDueAt: new Date(Date.now() + 5 * 86400000).toISOString(),
      checklist: [{ standardId: std1.id, done: false }, { standardId: std2.id, done: false }, { standardId: std5.id, done: false }],
    });
  }
  const m2Exists = db.maintenance.some(m => m.seedKey === 'seed.maint.m2');
  if (!m2Exists) {
    createMaintenance({
      equipmentId: eq5.id, name: t('seed.maint.m2'), seedKey: 'seed.maint.m2', type: 'runtime', cycleDays: 90,
      assigneeId: technician.id, nextDueAt: new Date(Date.now() - 2 * 86400000).toISOString(),
      checklist: [{ standardId: std1.id, done: false }, { standardId: std7.id, done: false }, { standardId: std8.id, done: false }],
    });
  }

  // 故障類型：已存在則跳過
  if (db.faultTypes.length === 0) {
    DEFAULT_FAULT_TYPES.forEach((key, i) => {
      db.faultTypes.push({ id: uuid(), name: t('fault.' + key), sortOrder: i, createdAt: nowISO() });
    });
  }

  // 倉庫（多站點：越南 / 中國）
  const whVN = createWarehouse({
    code: 'VN-MAIN', name: t('seed.wh.vnMain'), country: 'VN', site: 'Ho Chi Minh', isMain: true,
  });
  createWarehouse({ code: 'VN-LINE', name: t('seed.wh.vnLine'), country: 'VN', site: 'Ho Chi Minh' });
  const whCN = createWarehouse({
    code: 'CN-MAIN', name: t('seed.wh.cnMain'), country: 'CN', site: 'Guangzhou', isMain: true,
  });
  createWarehouse({ code: 'CN-LINE', name: t('seed.wh.cnLine'), country: 'CN', site: 'Guangzhou' });

  // 零件庫存（含 min/max、ABC 分類）
  const seedParts = [
    { code: 'SP-PUMP-001', name: t('seed.part.pumpSeal'), category: t('seed.part.catSeal'), unit: 'pcs', warehouseId: whVN.id, qtyOnHand: 12, minQty: 5, maxQty: 50, abcClass: 'A', unitCost: 85, currency: 'USD', supplier: 'Grundfos', shelfLocation: 'A-01-01', fifo: true },
    { code: 'SP-FILTER-001', name: t('seed.part.oilFilter'), category: t('seed.part.catFilter'), unit: 'pcs', warehouseId: whVN.id, qtyOnHand: 30, minQty: 10, maxQty: 100, abcClass: 'B', unitCost: 12, currency: 'USD', supplier: t('seed.part.supplierLocal'), shelfLocation: 'A-02-03', fifo: true },
    { code: 'SP-BELT-001', name: t('seed.part.vBelt'), category: t('seed.part.catBelt'), unit: 'pcs', warehouseId: whVN.id, qtyOnHand: 3, minQty: 8, maxQty: 40, abcClass: 'B', unitCost: 9, currency: 'USD', supplier: t('seed.part.supplierLocal'), shelfLocation: 'A-03-01', fifo: true },
    { code: 'SP-GREASE-001', name: t('seed.part.grease'), category: t('seed.part.catLubricant'), unit: 'kg', warehouseId: whCN.id, qtyOnHand: 50, minQty: 20, maxQty: 200, abcClass: 'C', unitCost: 4, currency: 'CNY', supplier: t('seed.part.supplierCN'), shelfLocation: 'C-01-02', fifo: false },
    { code: 'SP-BEARING-001', name: t('seed.part.bearing'), category: t('seed.part.catBearing'), unit: 'pcs', warehouseId: whCN.id, qtyOnHand: 8, minQty: 4, maxQty: 30, abcClass: 'A', unitCost: 45, currency: 'CNY', supplier: 'NSK', shelfLocation: 'C-02-01', fifo: true },
  ];
  for (const sp of seedParts) createPart(sp);

  // 採購種子（示範一張請購 + 一張本地採購單）
  if (db.purchaseRequests.length === 0) {
    createPurchaseRequest({
      title: t('seed.purchase.reqTitle'), items: [{ partName: t('seed.part.vBelt'), qty: 10, unit: 'pcs', estimatedCost: 9, currency: 'USD' }],
      requestedBy: technician.name, status: 'approved', neededBy: new Date(Date.now() + 14 * 86400000).toISOString(),
    });
  }
  if (db.purchaseOrders.length === 0) {
    const beltPart = db.parts.find(p => p.code === 'SP-BELT-001');
    createPurchaseOrder({
      type: 'local', vendor: t('seed.part.supplierLocal'), currency: 'USD', status: 'ordered',
      items: [{ partId: beltPart?.id, partName: t('seed.part.vBelt'), qty: 10, unitCost: 9 }],
      eta: new Date(Date.now() + 7 * 86400000).toISOString(),
    });
  }

  // 寫入種子版本標記，後續載入時跳過
  db._seedVersion = SEED_VERSION;
  saveDb();
}

// ===== 初始化資料庫 =====

let db = loadDb();
if (!db) {
  // 首次啟動：建立全新資料庫並注入種子資料
  console.info('[localApi] 首次啟動，注入種子資料');
  db = {
    users: [], equipment: [], standards: [], plans: [],
    records: [], workorders: [], maintenance: [], faultTypes: [],
    warehouses: [], parts: [], stockTransactions: [],
    purchaseRequests: [], purchaseOrders: [], externalRepairs: [],
    tokens: {},
  };
  seedData();
} else {
  // 既有資料庫：確保 tokens 與新集合存在
  db.tokens = db.tokens || {};
  db.warehouses = db.warehouses || [];
  db.parts = db.parts || [];
  db.stockTransactions = db.stockTransactions || [];
  db.purchaseRequests = db.purchaseRequests || [];
  db.purchaseOrders = db.purchaseOrders || [];
  db.externalRepairs = db.externalRepairs || [];
  console.info(`[localApi] 載入既有資料庫：${db.plans.length} 個計劃、${db.equipment.length} 個設備、${db.users.length} 個使用者`);

  // --- 全域去重：移除所有同名重複計劃（不限 seedKey） ---
  const planNameMap = {};
  const plansToRemove = [];
  for (const p of db.plans) {
    const nm = p.name || '(未命名)';
    if (planNameMap[nm]) {
      plansToRemove.push(p.id);
    } else {
      planNameMap[nm] = p.id;
    }
  }
  if (plansToRemove.length > 0) {
    db.plans = db.plans.filter(p => !plansToRemove.includes(p.id));
    console.warn(`[localApi] 全域去重：移除 ${plansToRemove.length} 筆重複計劃`);
    saveDb();
  }

  // --- 為舊版種子計劃補寫 seedKey ---
  let migrated = false;
  for (const p of db.plans) {
    if (!p.seedKey) {
      // 比對所有語系的種子計劃名稱
      const seedNames = ['seed.plan.daily'];
      for (const sk of seedNames) {
        const nameInZhTW = sk; // 用 seedKey 本身作為標識
        // 檢查是否為種子計劃（名稱匹配任何語系的翻譯）
        if (p.name === t(sk) || p.name === 'A廠區生產設備日檢' || p.name === 'Area A Production Equipment Daily Inspection' || p.name === 'Kiểm tra hàng ngày thiết bị sản xuất Khu A') {
          p.seedKey = sk;
          migrated = true;
          break;
        }
      }
    }
  }
  if (migrated) {
    console.info('[localApi] 已為舊版種子計劃補寫 seedKey');
    saveDb();
  }

  // --- 為舊版種子工單補寫 seedKey（比對英文/中文/越南文的種子翻譯值） ---
  const SEED_WO_REVERSE = {
    'Cooling pump pressure anomaly': 'seed.wo.wo1_short',
    '冷卻水泵壓力異常': 'seed.wo.wo1_short',
    'Máy bơm nước làm mát áp suất bất thường': 'seed.wo.wo1_short',
    'Forklift periodic maintenance': 'seed.wo.wo2_short',
    '堆高機定期保養': 'seed.wo.wo2_short',
    'Bảo trì định kỳ xe nâng': 'seed.wo.wo2_short',
    'Machine #1 appearance cleaning': 'seed.wo.wo3_short',
    '一號機外觀清潔': 'seed.wo.wo3_short',
    'Vệ sinh外表 máy #1': 'seed.wo.wo3_short',
  };
  let woMigrated = false;
  for (const w of db.workorders) {
    if (!w.seedKey && SEED_WO_REVERSE[w.shortDesc]) {
      w.seedKey = SEED_WO_REVERSE[w.shortDesc];
      woMigrated = true;
    }
  }
  if (woMigrated) {
    console.info('[localApi] 已為舊版種子工單補寫 seedKey');
    saveDb();
  }

  // --- 為舊版種子設備補寫 seedKey ---
  const SEED_EQ_REVERSE = {
    'Injection Molding Machine #1': 'seed.eq.e1_name',
    '一號注塑機': 'seed.eq.e1_name',
    'Máy ép phun #1': 'seed.eq.e1_name', 'Máy ép nhựa số 1': 'seed.eq.e1_name',
    'Injection Molding Machine #2': 'seed.eq.e2_name',
    '二號注塑機': 'seed.eq.e2_name',
    'Máy ép phun #2': 'seed.eq.e2_name', 'Máy ép nhựa số 2': 'seed.eq.e2_name',
    'Air Compressor #1': 'seed.eq.e3_name',
    '一號空壓機': 'seed.eq.e3_name', '空壓機一號': 'seed.eq.e3_name',
    'Máy nén khí #1': 'seed.eq.e3_name', 'Máy nén khí số 1': 'seed.eq.e3_name',
    'Cooling Water Pump': 'seed.eq.e4_name',
    '冷卻水泵': 'seed.eq.e4_name',
    'Bơm nước làm mát': 'seed.eq.e4_name',
    'Forklift #1': 'seed.eq.e5_name',
    '一號堆高機': 'seed.eq.e5_name', '堆高機一號': 'seed.eq.e5_name',
    'Xe nâng #1': 'seed.eq.e5_name', 'Xe nâng số 1': 'seed.eq.e5_name',
    'Injection Molding Machine #3': 'seed.eq.e6_name',
    '三號注塑機': 'seed.eq.e6_name',
    'Máy ép phun #3': 'seed.eq.e6_name', 'Máy ép nhựa số 3': 'seed.eq.e6_name',
  };
  let eqMigrated = false;
  for (const eq of db.equipment) {
    if (!eq.seedKey && SEED_EQ_REVERSE[eq.name]) {
      eq.seedKey = SEED_EQ_REVERSE[eq.name];
      eqMigrated = true;
    }
  }
  if (eqMigrated) {
    console.info('[localApi] 已為舊版種子設備補寫 seedKey');
    saveDb();
  }

  // --- 為舊版種子設備補寫 areaKey ---
  const SEED_AREA_REVERSE = {
    'Area A': 'seed.area.a', 'A廠區': 'seed.area.a', 'Khu A': 'seed.area.a',
    'Area B': 'seed.area.b', 'B廠區': 'seed.area.b', 'Khu B': 'seed.area.b',
  };
  let areaMigrated = false;
  for (const eq of db.equipment) {
    if (!eq.areaKey && eq.area && SEED_AREA_REVERSE[eq.area]) {
      eq.areaKey = SEED_AREA_REVERSE[eq.area];
      areaMigrated = true;
    }
  }
  if (areaMigrated) {
    console.info('[localApi] 已為舊版種子設備補寫 areaKey');
    saveDb();
  }

  // --- 為舊版種子工單補寫 fullDescSeedKey ---
  const SEED_WO_FULL_REVERSE = {
    'seed.wo.wo1_short': 'seed.wo.wo1_full',
    'seed.wo.wo2_short': 'seed.wo.wo2_full',
    'seed.wo.wo3_short': 'seed.wo.wo3_full',
  };
  let woFullMigrated = false;
  for (const w of db.workorders) {
    if (w.seedKey && !w.fullDescSeedKey && SEED_WO_FULL_REVERSE[w.seedKey]) {
      w.fullDescSeedKey = SEED_WO_FULL_REVERSE[w.seedKey];
      woFullMigrated = true;
    }
  }
  if (woFullMigrated) {
    console.info('[localApi] 已為舊版種子工單補寫 fullDescSeedKey');
    saveDb();
  }

  // --- 為舊版種子巡檢標準補寫 seedKey / descriptionSeedKey ---
  const SEED_STD_REVERSE = {
    'Appearance check': 'seed.std.appearance_name', '外觀檢查': 'seed.std.appearance_name', 'Kiểm tra ngoại quan': 'seed.std.appearance_name',
    'Temperature check': 'seed.std.temperature_name', '溫度檢查': 'seed.std.temperature_name', 'Kiểm tra nhiệt độ': 'seed.std.temperature_name',
    'Vibration check': 'seed.std.vibration_name', '振動檢查': 'seed.std.vibration_name', 'Kiểm tra rung động': 'seed.std.vibration_name',
    'Oil level check': 'seed.std.oil_name', '油位檢查': 'seed.std.oil_name', 'Kiểm tra mức dầu': 'seed.std.oil_name',
    'Pressure check': 'seed.std.pressure_name', '壓力檢查': 'seed.std.pressure_name', 'Kiểm tra áp suất': 'seed.std.pressure_name',
    'Operating sound': 'seed.std.sound_name', '運轉聲音': 'seed.std.sound_name', 'Âm thanh vận hành': 'seed.std.sound_name',
    'Emergency stop button': 'seed.std.estop_name', '緊急停止按鈕': 'seed.std.estop_name', 'Nút dừng khẩn cấp': 'seed.std.estop_name',
    'Safety guard device': 'seed.std.safety_name', '安全防護裝置': 'seed.std.safety_name', 'Thiết bị bảo vệ an toàn': 'seed.std.safety_name',
  };
  let stdMigrated = false;
  for (const s of db.standards) {
    if (!s.seedKey && SEED_STD_REVERSE[s.name]) {
      const sk = SEED_STD_REVERSE[s.name];
      s.seedKey = sk;
      // descriptionSeedKey: 將 _name 替換為 _desc
      s.descriptionSeedKey = sk.replace(/_name$/, '_desc');
      stdMigrated = true;
    }
  }
  if (stdMigrated) {
    console.info('[localApi] 已為舊版種子巡檢標準補寫 seedKey');
    saveDb();
  }

  // --- 為舊版種子維修保養補寫 seedKey ---
  const SEED_MAINT_REVERSE = {
    'Injection machine monthly maintenance': 'seed.maint.m1',
    '注塑機月保養': 'seed.maint.m1',
    'Bảo dưỡng tháng máy ép nhựa': 'seed.maint.m1',
    'Forklift 500-hour maintenance': 'seed.maint.m2',
    '堆高機500小時保養': 'seed.maint.m2',
    'Bảo dưỡng 500 giờ xe nâng': 'seed.maint.m2',
  };
  let maintMigrated = false;
  for (const m of db.maintenance) {
    if (!m.seedKey && SEED_MAINT_REVERSE[m.name]) {
      m.seedKey = SEED_MAINT_REVERSE[m.name];
      maintMigrated = true;
    }
  }
  if (maintMigrated) {
    console.info('[localApi] 已為舊版種子維修保養補寫 seedKey');
    saveDb();
  }

  // --- 種子版本檢查 ---
  // 只要已有任何資料，就不再重新播種（即使 _seedVersion 因寫入失敗而遺失）
  const hasData = (db.equipment || []).length > 0
    || (db.plans || []).length > 0
    || (db.users || []).length > 0
    || (db.records || []).length > 0
    || (db.workorders || []).length > 0;
  if (db._seedVersion !== SEED_VERSION && !hasData) {
    console.info('[localApi] 資料庫為空，注入種子資料');
    seedData();
  } else if (db._seedVersion !== SEED_VERSION) {
    // 資料庫有內容但版本標記遺失 → 僅補寫版本，不重新播種
    console.info(`[localApi] 補寫種子版本標記 (${db._seedVersion} → ${SEED_VERSION})`);
    db._seedVersion = SEED_VERSION;
    saveDb();
  }
}

// ===== Token 管理 =====

let _currentToken = '';

function getUserFromToken() {
  const userId = db.tokens[_currentToken];
  if (!userId) return null;
  const user = db.users.find(u => u.id === userId);
  return user ? sanitizeUser(user) : null;
}

// ===== 路由處理 =====

function parsePath(path) {
  // path 格式: '/equipment', '/equipment/:id', '/equipment/:id/transition'
  const parts = path.replace(/^\//, '').split('/').filter(Boolean);
  return {
    resource: parts[0],
    id: parts[1],
    action: parts[2],
  };
}

function parseQuery(path) {
  const qIdx = path.indexOf('?');
  if (qIdx < 0) return {};
  const params = new URLSearchParams(path.substring(qIdx + 1));
  const result = {};
  for (const [k, v] of params) result[k] = v;
  return result;
}

function ApiError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function handleRequest(method, fullPath, body) {
  const query = parseQuery(fullPath);
  const pathOnly = fullPath.split('?')[0];
  const { resource, id, action } = parsePath(pathOnly);

  // ===== Auth =====
  if (resource === 'login' && method === 'POST') {
    const user = db.users.find(u => u.employeeId === body.employeeId && u.active);
    if (!user || user.passwordHash !== simpleHash(body.password)) {
      throw ApiError(t('msg.badCredentials'), 401);
    }
    const token = uuid();
    db.tokens[token] = user.id;
    saveDb();
    return { token, user: sanitizeUser(user) };
  }

  if (resource === 'login-by-role' && method === 'POST') {
    const user = db.users.find(u => u.role === body.role && u.active);
    if (!user) throw ApiError(t('msg.roleUserNotFound'), 404);
    const token = uuid();
    db.tokens[token] = user.id;
    saveDb();
    return { token, user: sanitizeUser(user) };
  }

  if (resource === 'logout' && method === 'POST') {
    delete db.tokens[_currentToken];
    saveDb();
    return { ok: true };
  }

  // ===== Equipment =====
  if (resource === 'equipment') {
    if (method === 'GET' && !id) {
      let result = db.equipment;
      if (query.area) result = result.filter(e => e.area === query.area);
      if (query.status) result = result.filter(e => e.status === query.status);
      if (query.search) {
        const s = query.search.toLowerCase();
        result = result.filter(e =>
          (e.name || '').toLowerCase().includes(s) ||
          (e.code || '').toLowerCase().includes(s) ||
          (e.fullName || '').toLowerCase().includes(s)
        );
      }
      return result;
    }
    if (method === 'POST') { const eq = createEquipment(body); saveDb(); return eq; }
    if (method === 'GET' && id) {
      const eq = db.equipment.find(e => e.id === id);
      if (!eq) throw ApiError(t('msg.equipmentNotFound'), 404);
      return eq;
    }
    if (method === 'PUT' && id) {
      const eq = db.equipment.find(e => e.id === id);
      if (!eq) throw ApiError(t('msg.equipmentNotFound'), 404);
      Object.assign(eq, body, { updatedAt: nowISO() }); saveDb(); return eq;
    }
    if (method === 'DELETE' && id) {
      db.equipment = db.equipment.filter(e => e.id !== id); saveDb(); return { ok: true };
    }
  }

  // ===== Users =====
  if (resource === 'users') {
    if (method === 'GET' && !id) {
      let result = db.users.map(sanitizeUser);
      if (query.role) result = result.filter(u => u.role === query.role);
      return result;
    }
    if (method === 'POST') { const u = createUser(body); saveDb(); return u; }
    if (method === 'GET' && id) {
      const u = db.users.find(u => u.id === id);
      if (!u) throw ApiError(t('msg.userNotFound'), 404);
      return sanitizeUser(u);
    }
    if (method === 'PUT' && id) {
      const u = db.users.find(u => u.id === id);
      if (!u) throw ApiError(t('msg.userNotFound'), 404);
      if (body.password) u.passwordHash = simpleHash(body.password);
      ['name', 'employeeId', 'role', 'skills', 'area', 'phone', 'active'].forEach(f => { if (f in body) u[f] = body[f]; });
      u.updatedAt = nowISO(); saveDb(); return sanitizeUser(u);
    }
    if (method === 'DELETE' && id) {
      db.users = db.users.filter(u => u.id !== id); saveDb(); return { ok: true };
    }
  }

  // ===== Standards =====
  if (resource === 'standards') {
    if (method === 'GET' && !id) return db.standards;
    if (method === 'POST') { const s = createStandard(body); saveDb(); return s; }
    if (method === 'GET' && id) {
      const s = db.standards.find(s => s.id === id);
      if (!s) throw ApiError(t('msg.standardNotFound'), 404);
      return s;
    }
    if (method === 'PUT' && id) {
      const s = db.standards.find(s => s.id === id);
      if (!s) throw ApiError(t('msg.standardNotFound'), 404);
      Object.assign(s, body, { updatedAt: nowISO() }); saveDb(); return s;
    }
    if (method === 'DELETE' && id) {
      db.standards = db.standards.filter(s => s.id !== id); saveDb(); return { ok: true };
    }
  }

  // ===== Inspection Plans =====
  if (resource === 'inspection-plans') {
    if (method === 'GET' && !id) {
      let result = db.plans;
      if (query.active === 'true') result = result.filter(p => p.active);
      return result;
    }
    if (method === 'POST' && !action) { const p = createPlan(body); saveDb(); return p; }
    if (method === 'POST' && action === 'generate-tasks') {
      let generated = 0;
      const now = Date.now();
      for (const plan of db.plans) {
        if (!plan.active) continue;
        if (new Date(plan.nextRunAt).getTime() <= now) {
          for (const eqId of plan.equipmentIds) {
            for (const inspectorId of (plan.inspectorIds.length ? plan.inspectorIds : [''])) {
              const todayStr = new Date().toISOString().slice(0, 10);
              const exists = db.records.some(r =>
                r.equipmentId === eqId && r.planId === plan.id &&
                r.scheduledAt && r.scheduledAt.slice(0, 10) === todayStr
              );
              if (!exists) {
                createRecord({ planId: plan.id, equipmentId: eqId, inspectorId, scheduledAt: nowISO(), status: 'pending' });
                generated++;
              }
            }
          }
          plan.nextRunAt = calculateNextRun(plan.frequency, plan.customDays);
        }
      }
      saveDb();
      return { generated };
    }
    if (method === 'GET' && id) {
      const p = db.plans.find(p => p.id === id);
      if (!p) throw ApiError(t('msg.planNotFound'), 404);
      return p;
    }
    if (method === 'PUT' && id) {
      const p = db.plans.find(p => p.id === id);
      if (!p) throw ApiError(t('msg.planNotFound'), 404);
      Object.assign(p, body, { updatedAt: nowISO() }); saveDb(); return p;
    }
    if (method === 'DELETE' && id) {
      db.plans = db.plans.filter(p => p.id !== id); saveDb(); return { ok: true };
    }
  }

  // ===== Inspection Records =====
  if (resource === 'inspection-records') {
    if (method === 'GET' && !id) {
      let result = db.records;
      if (query.equipmentId) result = result.filter(r => r.equipmentId === query.equipmentId);
      if (query.status) result = result.filter(r => r.status === query.status);
      if (query.inspectorId) result = result.filter(r => r.inspectorId === query.inspectorId);
      if (query.planId) result = result.filter(r => r.planId === query.planId);
      return result;
    }
    if (method === 'GET' && id === 'today-pending') {
      const todayStr = new Date().toISOString().slice(0, 10);
      let result = db.records.filter(r => r.status === 'pending' && r.scheduledAt && r.scheduledAt.slice(0, 10) === todayStr);
      if (query.inspectorId) result = result.filter(r => r.inspectorId === query.inspectorId);
      return result;
    }
    if (method === 'GET' && id === 'stats' && action === 'completion') {
      const days = parseInt(query.days) || 30;
      const since = new Date(Date.now() - days * 86400000).toISOString();
      const recent = db.records.filter(r => r.scheduledAt >= since);
      const total = recent.length;
      const completed = recent.filter(r => r.status === 'done' || r.status === 'exception').length;
      const rate = total > 0 ? Math.round(completed / total * 100) : 0;
      return { total, completed, rate };
    }
    if (method === 'POST' && !action) { const r = createRecord(body); saveDb(); return r; }
    if (method === 'POST' && id && action === 'submit') {
      const rec = db.records.find(r => r.id === id);
      if (!rec) throw ApiError(t('msg.recordNotFound'), 404);
      rec.results = body.results || [];
      rec.overallRemark = body.overallRemark || '';
      rec.executedAt = nowISO();
      rec.status = rec.results.some(r => r.pass === false) ? 'exception' : 'done';
      rec.updatedAt = nowISO(); saveDb(); return rec;
    }
    if (method === 'GET' && id) {
      const r = db.records.find(r => r.id === id);
      if (!r) throw ApiError(t('msg.recordNotFound'), 404);
      return r;
    }
    if (method === 'PUT' && id) {
      const r = updateRecord(id, body);
      if (!r) throw ApiError(t('msg.recordNotFound'), 404);
      saveDb(); return r;
    }
    if (method === 'DELETE' && id) {
      db.records = db.records.filter(r => r.id !== id); saveDb(); return { ok: true };
    }
  }

  // ===== Work Orders =====
  if (resource === 'workorders') {
    if (method === 'POST' && id === 'escalate-overdue') {
      let escalated = 0;
      for (const wo of db.workorders) {
        if (['open', 'assigned', 'accepted', 'in_progress'].includes(wo.status) && wo.slaDeadline) {
          if (new Date(wo.slaDeadline) < new Date()) {
            if (!wo.escalated) { wo.escalated = true; escalated++; }
            wo.timeline.push({ at: nowISO(), actor: 'system', action: 'escalated', note: t('msg.slaEscalated') });
          }
        }
      }
      saveDb();
      return { escalated };
    }
    if (method === 'GET' && id === 'stats' && action === 'efficiency') {
      const all = db.workorders;
      const closed = all.filter(w => w.status === 'closed');
      const avgHours = closed.length > 0
        ? Math.round(closed.reduce((sum, w) => {
            const created = new Date(w.createdAt).getTime();
            const closedTime = w.closedAt ? new Date(w.closedAt).getTime() : Date.now();
            return sum + Math.max(0, (closedTime - created) / 3600000);
          }, 0) / closed.length * 10) / 10
        : 0;
      return {
        total: all.length, closed: closed.length,
        closureRate: all.length > 0 ? Math.round(closed.length / all.length * 100) : 0,
        avgResolutionHours: avgHours,
      };
    }
    if (method === 'GET' && !id) {
      let result = db.workorders;
      if (query.status) result = result.filter(w => w.status === query.status);
      if (query.equipmentId) result = result.filter(w => w.equipmentId === query.equipmentId);
      if (query.assigneeId) result = result.filter(w => w.assigneeId === query.assigneeId);
      if (query.reporterId) result = result.filter(w => w.reporterId === query.reporterId);
      return result;
    }
    if (method === 'POST' && !id) { const wo = createWorkOrder(body); saveDb(); return wo; }
    if (method === 'POST' && id && action === 'transition') {
      const wo = transitionWorkOrder(id, body.action, body.note, body.actor);
      if (!wo) throw ApiError(t('msg.workOrderNotFound'), 400);
      saveDb(); return wo;
    }
    if (method === 'POST' && id && action === 'assign') {
      const wo = assignWorkOrder(id, body.assigneeId, body.actor);
      if (!wo) throw ApiError(t('msg.workOrderNotFound'), 404);
      saveDb(); return wo;
    }
    if (method === 'POST' && id && action === 'resolve') {
      const wo = resolveWorkOrder(id, body.resolution, body.afterStatus, body.photoKeys, body.actor);
      if (!wo) throw ApiError(t('msg.workOrderNotFound'), 404);
      saveDb(); return wo;
    }
    if (method === 'GET' && id) {
      const wo = db.workorders.find(w => w.id === id);
      if (!wo) throw ApiError(t('msg.workOrderNotFound'), 404);
      return wo;
    }
    if (method === 'PUT' && id) {
      const wo = updateWorkOrder(id, body);
      if (!wo) throw ApiError(t('msg.workOrderNotFound'), 404);
      saveDb(); return wo;
    }
    if (method === 'DELETE' && id) {
      db.workorders = db.workorders.filter(w => w.id !== id); saveDb(); return { ok: true };
    }
  }

  // ===== Maintenance =====
  if (resource === 'maintenances') {
    if (method === 'GET' && id === 'due-soon') {
      const now = Date.now();
      const soon = now + 7 * 86400000;
      return db.maintenance.filter(m => m.active && m.nextDueAt && new Date(m.nextDueAt).getTime() <= soon);
    }
    if (method === 'GET' && !id) {
      let result = db.maintenance;
      if (query.equipmentId) result = result.filter(m => m.equipmentId === query.equipmentId);
      if (query.active === 'true') result = result.filter(m => m.active);
      return result;
    }
    if (method === 'POST' && !id) { const m = createMaintenance(body); saveDb(); return m; }
    if (method === 'POST' && id && action === 'complete') {
      const m = db.maintenance.find(m => m.id === id);
      if (!m) throw ApiError(t('msg.maintenanceNotFound'), 404);
      if (body.checklistResults) m.checklist = body.checklistResults;
      m.lastDoneAt = nowISO(); m.lastExecutedAt = nowISO();
      m.nextDueAt = new Date(Date.now() + (m.cycleDays || 30) * 86400000).toISOString();
      saveDb(); return m;
    }
    if (method === 'GET' && id) {
      const m = db.maintenance.find(m => m.id === id);
      if (!m) throw ApiError(t('msg.maintenanceNotFound'), 404);
      return m;
    }
    if (method === 'PUT' && id) {
      const m = db.maintenance.find(m => m.id === id);
      if (!m) throw ApiError(t('msg.maintenanceNotFound'), 404);
      Object.assign(m, body, { updatedAt: nowISO() }); saveDb(); return m;
    }
    if (method === 'DELETE' && id) {
      db.maintenance = db.maintenance.filter(m => m.id !== id); saveDb(); return { ok: true };
    }
  }

  // ===== Fault Types =====
  if (resource === 'fault-types') {
    if (method === 'GET' && !id) {
      return [...db.faultTypes].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    }
    if (method === 'POST' && action === 'batch') {
      db.faultTypes = [];
      (body.names || []).forEach((name, i) => {
        db.faultTypes.push({ id: uuid(), name, sortOrder: i, createdAt: nowISO() });
      });
      saveDb(); return { ok: true, count: db.faultTypes.length };
    }
    if (method === 'POST' && action === 'ensure-defaults') {
      if (db.faultTypes.length === 0) {
        DEFAULT_FAULT_TYPES.forEach((key, i) => {
    db.faultTypes.push({ id: uuid(), name: t('fault.' + key), sortOrder: i, createdAt: nowISO() });
  });
        saveDb();
      }
      return { ok: true, count: db.faultTypes.length };
    }
    if (method === 'POST' && !action) {
      const ft = { id: uuid(), name: body.name, sortOrder: db.faultTypes.length, createdAt: nowISO() };
      db.faultTypes.push(ft); saveDb(); return ft;
    }
    if (method === 'PUT' && id) {
      const ft = db.faultTypes.find(f => f.id === id);
      if (!ft) throw ApiError(t('msg.faultTypeNotFound'), 404);
      ft.name = body.name; saveDb(); return ft;
    }
    if (method === 'DELETE' && id) {
      db.faultTypes = db.faultTypes.filter(f => f.id !== id); saveDb(); return { ok: true };
    }
  }

  // ===== Export / Import =====
  if (resource === 'export' && method === 'GET') {
    return {
      equipment: db.equipment, standards: db.standards,
      inspection_plans: db.plans, inspection_records: db.records,
      workorders: db.workorders, maintenances: db.maintenance,
      fault_types: db.faultTypes,
      warehouses: db.warehouses, parts: db.parts, stock_transactions: db.stockTransactions,
      purchase_requests: db.purchaseRequests, purchase_orders: db.purchaseOrders,
      external_repairs: db.externalRepairs,
    };
  }
  if (resource === 'import' && method === 'POST') {
    const data = body.data || body;
    if (data.equipment) db.equipment = data.equipment;
    if (data.standards) db.standards = data.standards;
    if (data.inspection_plans) db.plans = data.inspection_plans;
    if (data.inspection_records) db.records = data.inspection_records;
    if (data.workorders) db.workorders = data.workorders;
    if (data.maintenances) db.maintenance = data.maintenances;
    if (data.fault_types) db.faultTypes = data.fault_types;
    if (data.warehouses) db.warehouses = data.warehouses;
    if (data.parts) db.parts = data.parts;
    if (data.stock_transactions) db.stockTransactions = data.stock_transactions;
    if (data.purchase_requests) db.purchaseRequests = data.purchase_requests;
    if (data.purchase_orders) db.purchaseOrders = data.purchase_orders;
    if (data.external_repairs) db.externalRepairs = data.external_repairs;
    saveDb(); return { ok: true };
  }

  // ===== Warehouses =====
  if (resource === 'warehouses') {
    if (method === 'GET' && !id) return db.warehouses;
    if (method === 'POST' && !id) { const w = createWarehouse(body); saveDb(); return w; }
    if (method === 'GET' && id) {
      const w = db.warehouses.find(w => w.id === id);
      if (!w) throw ApiError(t('inventory.warehouseNotFound'), 404);
      return w;
    }
    if (method === 'PUT' && id) {
      const w = db.warehouses.find(w => w.id === id);
      if (!w) throw ApiError(t('inventory.warehouseNotFound'), 404);
      Object.assign(w, body, { updatedAt: nowISO() }); saveDb(); return w;
    }
    if (method === 'DELETE' && id) {
      db.warehouses = db.warehouses.filter(w => w.id !== id); saveDb(); return { ok: true };
    }
  }

  // ===== Parts (庫存) =====
  if (resource === 'parts') {
    if (method === 'GET' && !id) {
      let result = db.parts;
      if (query.warehouseId) result = result.filter(p => p.warehouseId === query.warehouseId);
      if (query.category) result = result.filter(p => p.category === query.category);
      if (query.low === 'true') result = result.filter(p => (p.qtyOnHand || 0) <= (p.minQty || 0));
      if (query.search) {
        const s = query.search.toLowerCase();
        result = result.filter(p =>
          (p.name || '').toLowerCase().includes(s) ||
          (p.code || '').toLowerCase().includes(s) ||
          (p.barcode || '').toLowerCase().includes(s));
      }
      return result;
    }
    if (method === 'POST' && !id) { const p = createPart(body); saveDb(); return p; }
    if (method === 'POST' && id && action === 'stock') {
      // 庫存調整：{ qtyChange, type, refType, refId, note, actorId }
      const part = applyStockChange(id, Number(body.qtyChange) || 0, body);
      saveDb(); return part;
    }
    if (method === 'POST' && id && action === 'receive') {
      // 採購入庫：{ qty, poId, note }
      const part = applyStockChange(id, Number(body.qty) || 0, {
        type: 'receive', refType: 'purchase', refId: body.poId || '', note: body.note || '',
      });
      saveDb(); return part;
    }
    if (method === 'GET' && id) {
      const p = db.parts.find(p => p.id === id);
      if (!p) throw ApiError(t('inventory.partNotFound'), 404);
      return p;
    }
    if (method === 'PUT' && id) {
      const p = db.parts.find(p => p.id === id);
      if (!p) throw ApiError(t('inventory.partNotFound'), 404);
      Object.assign(p, body, { updatedAt: nowISO() }); saveDb(); return p;
    }
    if (method === 'DELETE' && id) {
      db.parts = db.parts.filter(p => p.id !== id); saveDb(); return { ok: true };
    }
  }

  // ===== Stock Transactions =====
  if (resource === 'stock-transactions') {
    if (method === 'GET' && !id) {
      let result = [...db.stockTransactions];
      if (query.partId) result = result.filter(tx => tx.partId === query.partId);
      if (query.type) result = result.filter(tx => tx.type === query.type);
      return result.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }
    if (method === 'POST' && !id) { const tx = createStockTransaction(body); saveDb(); return tx; }
  }

  // ===== Purchase Requests (請購) =====
  if (resource === 'purchase-requests') {
    if (method === 'GET' && !id) return db.purchaseRequests;
    if (method === 'POST' && !id) { const pr = createPurchaseRequest(body); saveDb(); return pr; }
    if (method === 'POST' && id && action === 'approve') {
      const pr = db.purchaseRequests.find(r => r.id === id);
      if (!pr) throw ApiError(t('purchase.requestNotFound'), 404);
      pr.status = body.status || 'approved';
      pr.approvedBy = body.approvedBy || '';
      pr.updatedAt = nowISO(); saveDb(); return pr;
    }
    if (method === 'GET' && id) {
      const pr = db.purchaseRequests.find(r => r.id === id);
      if (!pr) throw ApiError(t('purchase.requestNotFound'), 404);
      return pr;
    }
    if (method === 'PUT' && id) {
      const pr = db.purchaseRequests.find(r => r.id === id);
      if (!pr) throw ApiError(t('purchase.requestNotFound'), 404);
      Object.assign(pr, body, { updatedAt: nowISO() }); saveDb(); return pr;
    }
    if (method === 'DELETE' && id) {
      db.purchaseRequests = db.purchaseRequests.filter(r => r.id !== id); saveDb(); return { ok: true };
    }
  }

  // ===== Purchase Orders (採購單：本地/進口) =====
  if (resource === 'purchase-orders') {
    if (method === 'GET' && !id) {
      let result = db.purchaseOrders;
      if (query.type) result = result.filter(o => o.type === query.type);
      if (query.status) result = result.filter(o => o.status === query.status);
      return result.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }
    if (method === 'POST' && !id) { const po = createPurchaseOrder(body); saveDb(); return po; }
    if (method === 'POST' && id && action === 'approve') {
      const po = db.purchaseOrders.find(o => o.id === id);
      if (!po) throw ApiError(t('purchase.orderNotFound'), 404);
      po.status = body.status || 'approved';
      po.approvedBy = body.approvedBy || '';
      po.updatedAt = nowISO(); saveDb(); return po;
    }
    if (method === 'POST' && id && action === 'receive') {
      // 收貨：將採購單明細入庫
      const po = db.purchaseOrders.find(o => o.id === id);
      if (!po) throw ApiError(t('purchase.orderNotFound'), 404);
      for (const it of (po.items || [])) {
        if (!it.partId) continue;
        try { applyStockChange(it.partId, Number(it.qty) || 0, { type: 'receive', refType: 'purchase', refId: po.id }); }
        catch (_) { /* 零件可能已刪除，忽略單行 */ }
      }
      po.status = 'received';
      po.landedCost = Number(body.landedCost) || po.landedCost || 0;
      po.updatedAt = nowISO(); saveDb(); return po;
    }
    if (method === 'GET' && id) {
      const po = db.purchaseOrders.find(o => o.id === id);
      if (!po) throw ApiError(t('purchase.orderNotFound'), 404);
      return po;
    }
    if (method === 'PUT' && id) {
      const po = db.purchaseOrders.find(o => o.id === id);
      if (!po) throw ApiError(t('purchase.orderNotFound'), 404);
      Object.assign(po, body, { updatedAt: nowISO() }); saveDb(); return po;
    }
    if (method === 'DELETE' && id) {
      db.purchaseOrders = db.purchaseOrders.filter(o => o.id !== id); saveDb(); return { ok: true };
    }
  }

  // ===== External Repairs (外部維修) =====
  if (resource === 'external-repairs') {
    if (method === 'GET' && !id) {
      let result = db.externalRepairs;
      if (query.status) result = result.filter(r => r.status === query.status);
      return result.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }
    if (method === 'POST' && !id) { const er = createExternalRepair(body); saveDb(); return er; }
    if (method === 'POST' && id && action === 'return') {
      const er = db.externalRepairs.find(r => r.id === id);
      if (!er) throw ApiError(t('purchase.extRepairNotFound'), 404);
      er.status = 'returned';
      er.returnedAt = nowISO();
      er.warrantyMonths = body.warrantyMonths || er.warrantyMonths || null;
      er.updatedAt = nowISO(); saveDb(); return er;
    }
    if (method === 'GET' && id) {
      const er = db.externalRepairs.find(r => r.id === id);
      if (!er) throw ApiError(t('purchase.extRepairNotFound'), 404);
      return er;
    }
    if (method === 'PUT' && id) {
      const er = db.externalRepairs.find(r => r.id === id);
      if (!er) throw ApiError(t('purchase.extRepairNotFound'), 404);
      Object.assign(er, body, { updatedAt: nowISO() }); saveDb(); return er;
    }
    if (method === 'DELETE' && id) {
      db.externalRepairs = db.externalRepairs.filter(r => r.id !== id); saveDb(); return { ok: true };
    }
  }

  throw ApiError(`Unknown API endpoint: ${method} ${pathOnly}`, 404);
}

// ===== 公開 API（與 apiClient.js 的 api 介面相容）=====

export function setToken(t) {
  _currentToken = t || '';
  try {
    if (t) localStorage.setItem('emi_token', t);
    else localStorage.removeItem('emi_token');
  } catch (_) { /* sandbox */ }
}

export function getToken() {
  try {
    return _currentToken || localStorage.getItem('emi_token') || '';
  } catch (_) {
    return _currentToken || '';
  }
}

// 從 localStorage 恢復 token
try {
  _currentToken = localStorage.getItem('emi_token') || '';
} catch (_) {
  _currentToken = '';
}

export const api = {
  get: (p) => Promise.resolve(handleRequest('GET', p)),
  post: (p, b) => Promise.resolve(handleRequest('POST', p, b)),
  put: (p, b) => Promise.resolve(handleRequest('PUT', p, b)),
  del: (p) => Promise.resolve(handleRequest('DELETE', p)),
};

export function resetDb() {
  db = {
    users: [], equipment: [], standards: [], plans: [],
    records: [], workorders: [], maintenance: [], faultTypes: [],
    warehouses: [], parts: [], stockTransactions: [],
    purchaseRequests: [], purchaseOrders: [], externalRepairs: [],
    tokens: {},
  };
  seedData();
}

export default { api, setToken, getToken, resetDb };
