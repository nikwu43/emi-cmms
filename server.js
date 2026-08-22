// ===== Mock API Server for Equipment Maintenance Inspection Website =====
// A lightweight Node.js server that:
// 1. Serves static files (index.html, assets/*)
// 2. Handles all REST API endpoints the frontend models call
// 3. Persists data to a JSON file (data.json) so data survives restarts
//
// Run: node server.js
// Access: http://localhost:8000

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// 埠號：優先使用 PaaS 注入的 PORT 環境變數，否則本機預設 8000
const PORT = process.env.PORT ? Number(process.env.PORT) : 8000;
const ROOT = __dirname;
// 資料目錄：預設與程式同目錄；部署時可指向掛載的持久卷（如 /data），避免重啟後資料遺失
const DATA_DIR = process.env.DATA_DIR || ROOT;
const DATA_FILE = path.join(DATA_DIR, 'data.json');

// 本地 Ollama 推論服務（由本機 qwen 模型提供 AI 助手能力）。
// 可經環境變數 OLLAMA_BASE 覆寫（例如遠端 GPU 機：http://192.168.1.10:11434）
const OLLAMA_BASE = process.env.OLLAMA_BASE || 'http://127.0.0.1:11434';
const OLLAMA_DEFAULT_MODEL = process.env.OLLAMA_MODEL || 'qwen3.5:4b';

// ===== In-memory data store (backed by JSON file) =====

const DEFAULT_FAULT_TYPES = [
  '機械故障', '電氣故障', '液壓異常', '控制異常', '溫度異常',
  '振動異常', '漏油', '異音', '外觀破損', '安全裝置異常', '其他',
];

function uuid() {
  return crypto.randomUUID ? crypto.randomUUID() : 
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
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

function loadData() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    }
  } catch (e) {
    console.error('Error loading data file:', e.message);
  }
  return null;
}

function saveData() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
  } catch (e) {
    console.error('Error saving data file:', e.message);
  }
}

function seedData() {
  const inspector = createUser({
    name: '王小明', employeeId: 'INS001', role: 'inspector',
    skills: ['電氣', '機械'], area: 'A廠區', phone: '0912345678', password: 'Ins@2026!x9', mustChangePw: true,
  });
  const technician = createUser({
    name: '李大華', employeeId: 'TEC001', role: 'technician',
    skills: ['電氣', '機械', '液壓'], area: 'A廠區', phone: '0923456789', password: 'Tec@2026!k3', mustChangePw: true,
  });
  const supervisor = createUser({
    name: '張主管', employeeId: 'SUP001', role: 'supervisor',
    area: 'A廠區', phone: '0934567890', password: 'Sup@2026!m7', mustChangePw: true,
  });
  createUser({
    name: '陳管理', employeeId: 'ADM001', role: 'admin',
    phone: '0945678901', password: 'Adm@2026!q5', mustChangePw: true,
  });

  const std1 = createStandard({ name: '外觀檢查', type: 'boolean', required: true, description: '檢查設備外觀有無破損、鏽蝕或滲漏' });
  const std2 = createStandard({ name: '溫度檢查', type: 'numeric', unit: '°C', min: 0, max: 60, description: '量測設備運轉溫度' });
  const std3 = createStandard({ name: '振動檢查', type: 'boolean', description: '檢查運轉是否有異常振動' });
  const std4 = createStandard({ name: '油位檢查', type: 'enum', enumOptions: ['正常', '偏低', '不足'], description: '檢查潤滑油油位' });
  const std5 = createStandard({ name: '壓力檢查', type: 'numeric', unit: 'MPa', min: 0.2, max: 0.8, description: '量測系統壓力' });
  const std6 = createStandard({ name: '運轉聲音', type: 'enum', enumOptions: ['正常', '異常'], description: '檢查運轉聲音是否正常' });
  const std7 = createStandard({ name: '緊急停止按鈕', type: 'boolean', description: '測試緊急停止按鈕功能是否正常' });
  const std8 = createStandard({ name: '安全防護裝置', type: 'boolean', description: '檢查安全防護裝置是否完好' });

  const eq1 = createEquipment({
    code: 'PRD-A0-001', name: '一號注塑機', fullName: '一號注塑機(海天MA2500)',
    model: 'MA2500', category: '生產設備', area: 'A廠區', location: 'A棟1F-01',
    status: 'normal', manufacturer: '海天', supplier: '海天國際',
    installDate: '2023-03-15', serialNumber: 'HT20230315001',
    techParams: [{ key: '鎖模力', value: '2500', unit: 'kN' }, { key: '射出量', value: '3200', unit: 'g' }],
    standardTemplateIds: [std1.id, std2.id, std3.id, std4.id, std5.id, std6.id],
  });
  const eq2 = createEquipment({
    code: 'PRD-A0-002', name: '二號注塑機', fullName: '二號注塑機(海天MA1600)',
    model: 'MA1600', category: '生產設備', area: 'A廠區', location: 'A棟1F-02',
    status: 'warning', manufacturer: '海天',
  });
  const eq3 = createEquipment({
    code: 'UTL-B0-001', name: '空壓機一號', fullName: '一號空壓機(復盛SA75)',
    model: 'SA75', category: '公用設備', area: 'B廠區', location: 'B棟機房-01',
    status: 'normal', manufacturer: '復盛',
  });
  const eq4 = createEquipment({
    code: 'UTL-B0-002', name: '冷卻水泵', fullName: '冷卻水泵(Grundfos NK65)',
    model: 'NK65', category: '公用設備', area: 'B廠區', location: 'B棟機房-02',
    status: 'fault', manufacturer: 'Grundfos',
  });
  const eq5 = createEquipment({
    code: 'TRN-A0-001', name: '堆高機一號', fullName: '一號堆高機(豐田8FGU25)',
    model: '8FGU25', category: '搬運設備', area: 'A廠區', location: 'A棟倉庫',
    status: 'maintenance', manufacturer: '豐田',
  });
  const eq6 = createEquipment({
    code: 'PRD-A0-003', name: '三號注塑機', fullName: '三號注塑機(震德V300)',
    model: 'V300', category: '生產設備', area: 'A廠區', location: 'A棟1F-03',
    status: 'normal', manufacturer: '震德',
  });

  const plan = createPlan({
    name: 'A廠區生產設備日檢',
    equipmentIds: [eq1.id, eq2.id, eq6.id],
    standardIds: [std1.id, std2.id, std3.id, std4.id, std5.id, std6.id, std7.id, std8.id],
    frequency: 'daily',
    inspectorIds: [inspector.id],
    startDate: new Date(Date.now() - 7 * 86400000).toISOString(),
  });

  const today = nowISO();
  createRecord({ planId: plan.id, equipmentId: eq1.id, inspectorId: inspector.id, scheduledAt: today, status: 'pending' });
  createRecord({ planId: plan.id, equipmentId: eq2.id, inspectorId: inspector.id, scheduledAt: today, status: 'pending' });

  const doneRec = createRecord({
    equipmentId: eq3.id, inspectorId: inspector.id,
    scheduledAt: new Date(Date.now() - 3 * 86400000).toISOString(),
    status: 'done',
    results: [
      { standardId: std1.id, name: '外觀檢查', type: 'boolean', value: true, pass: true, photoKeys: [], remark: '' },
      { standardId: std2.id, name: '溫度檢查', type: 'numeric', value: '45', pass: true, photoKeys: [], remark: '' },
      { standardId: std3.id, name: '振動檢查', type: 'boolean', value: true, pass: true, photoKeys: [], remark: '' },
      { standardId: std5.id, name: '壓力檢查', type: 'numeric', value: '0.5', pass: true, photoKeys: [], remark: '' },
      { standardId: std6.id, name: '運轉聲音', type: 'enum', value: '正常', pass: true, photoKeys: [], remark: '' },
    ],
    overallRemark: '設備運轉正常，無異常狀況',
  });
  updateRecord(doneRec.id, { executedAt: new Date(Date.now() - 3 * 86400000).toISOString(), durationSec: 600 });

  const exceptionRec = createRecord({
    equipmentId: eq4.id, inspectorId: inspector.id,
    scheduledAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    status: 'exception',
    results: [
      { standardId: std1.id, name: '外觀檢查', type: 'boolean', value: true, pass: true, photoKeys: [], remark: '' },
      { standardId: std2.id, name: '溫度檢查', type: 'numeric', value: '72', pass: false, photoKeys: [], remark: '溫度過高' },
      { standardId: std5.id, name: '壓力檢查', type: 'numeric', value: '0.9', pass: false, photoKeys: [], remark: '壓力超出標準範圍' },
      { standardId: std6.id, name: '運轉聲音', type: 'enum', value: '正常', pass: true, photoKeys: [], remark: '' },
    ],
    overallRemark: '冷卻水泵溫度與壓力異常，需立即安排檢修',
  });
  updateRecord(exceptionRec.id, { executedAt: new Date(Date.now() - 2 * 86400000).toISOString(), durationSec: 720 });

  const wo1 = createWorkOrder({
    equipmentId: eq4.id, severity: 'high',
    shortDesc: '冷卻水泵壓力異常',
    fullDesc: '巡檢發現冷卻水泵壓力超出標準範圍(0.9MPa)，需立即檢修',
    reporterId: inspector.id, source: 'inspection', sourceRecordId: exceptionRec.id,
    beforeStatus: 'fault',
  });
  updateRecord(exceptionRec.id, { generatedWorkOrderIds: [wo1.id] });

  const wo2 = createWorkOrder({
    equipmentId: eq5.id, severity: 'medium',
    shortDesc: '堆高機定期保養',
    fullDesc: '堆高機需進行500小時定期保養',
  });
  assignWorkOrder(wo2.id, technician.id, inspector.id);

  const wo3 = createWorkOrder({
    equipmentId: eq1.id, severity: 'low',
    shortDesc: '一號機外觀清潔',
    fullDesc: '一號注塑機外殼需要清潔保養',
    reporterId: inspector.id,
  });
  assignWorkOrder(wo3.id, technician.id, inspector.id);
  transitionWorkOrder(wo3.id, 'start', '', technician.id);
  resolveWorkOrder(wo3.id, '已完成清潔', 'normal', [], technician.id);
  updateWorkOrder(wo3.id, { reviewerId: supervisor.id });
  transitionWorkOrder(wo3.id, 'verify', '', supervisor.id);
  transitionWorkOrder(wo3.id, 'close', '', supervisor.id);

  createMaintenance({
    equipmentId: eq1.id, name: '注塑機月保養', type: 'periodic', cycleDays: 30,
    assigneeId: technician.id, nextDueAt: new Date(Date.now() + 5 * 86400000).toISOString(),
    checklist: [{ standardId: std1.id, done: false }, { standardId: std2.id, done: false }, { standardId: std5.id, done: false }],
  });
  createMaintenance({
    equipmentId: eq5.id, name: '堆高機500小時保養', type: 'runtime', cycleDays: 90,
    assigneeId: technician.id, nextDueAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    checklist: [{ standardId: std1.id, done: false }, { standardId: std7.id, done: false }, { standardId: std8.id, done: false }],
  });

  // Fault types
  DEFAULT_FAULT_TYPES.forEach((name, i) => {
    db.faultTypes.push({ id: uuid(), name, sortOrder: i, createdAt: nowISO() });
  });

  saveData();
  console.log('[seed] Seed data injected successfully');
}

// ===== Entity creation helpers =====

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
    // 首次登入強制改密標記：種子帳號預設 true，提醒部署後立即更換預設密碼
    mustChangePw: data.mustChangePw !== undefined ? !!data.mustChangePw : false,
    createdAt: nowISO(),
    updatedAt: nowISO(),
  };
  db.users.push(user);
  return sanitizeUser(user);
}

function sanitizeUser(u) {
  if (!u) return u;
  const { passwordHash, ...rest } = u;
  // 保留 mustChangePw 供前端判斷是否彈出強制改密（不含密碼雜湊）
  return rest;
}

function createEquipment(data) {
  const seq = db.equipment.length + 1;
  const eq = {
    id: uuid(),
    code: data.code || generateEquipmentCode(data.category, data.area, seq),
    name: data.name || '',
    fullName: data.fullName || data.name || '',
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

function generateEquipmentCode(category, area, seq) {
  const cat = (category || 'EQ').substring(0, 3).toUpperCase();
  const ar = (area || 'A0').substring(0, 2).toUpperCase();
  return `${cat}-${ar}-${String(seq).padStart(3, '0')}`;
}

function createStandard(data) {
  const std = {
    id: uuid(),
    name: data.name || '',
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

function createPlan(data) {
  // 防護：name 必填，拒絕空名稱計劃（避免歷史上空白計劃被批量注入的問題復發）
  const name = (data.name || '').trim();
  if (!name) {
    throw new Error('計劃名稱不可為空');
  }
  const plan = {
    id: uuid(),
    name,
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

const SLA_HOURS = { low: 72, medium: 24, high: 8, critical: 4 };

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
    partsUsed: data.partsUsed || [],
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
          note: 'WO ' + (wo.shortDesc || '').slice(0, 20),
        });
      } catch (_) { /* 庫存不足或零件已刪除：記錄但不停下工單流程 */ }
    }
  }
  wo.timeline.push({ at: nowISO(), actor: actor || '', action: 'resolved', note: resolution });
  return wo;
}

function createMaintenance(data) {
  const m = {
    id: uuid(),
    equipmentId: data.equipmentId || '',
    name: data.name || '',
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
    estimatedHours: data.estimatedHours != null ? data.estimatedHours : null,
    requiredPartIds: data.requiredPartIds || [],
    active: data.active !== undefined ? data.active : true,
    createdAt: nowISO(),
    updatedAt: nowISO(),
  };
  db.maintenance.push(m);
  return m;
}

// ===== Inventory & Procurement helpers =====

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
    abcClass: data.abcClass || 'C',
    unitCost: data.unitCost !== undefined ? data.unitCost : 0,
    currency: data.currency || '',
    supplier: data.supplier || '',
    shelfLocation: data.shelfLocation || '',
    fifo: data.fifo !== undefined ? data.fifo : true,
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
    type: data.type || 'adjust',
    partId: data.partId || '',
    warehouseId: data.warehouseId || '',
    toWarehouseId: data.toWarehouseId || null,
    qty: data.qty !== undefined ? data.qty : 0,
    refType: data.refType || '',
    refId: data.refId || '',
    note: data.note || '',
    actorId: data.actorId || '',
    createdAt: nowISO(),
  };
  db.stockTransactions.push(tx);
  return tx;
}

// 調整零件庫存並記錄異動（工單扣減 / 入庫 / 調撥共用）
// 拋出 'INSUFFICIENT_STOCK' 或 'PART_NOT_FOUND' 由呼叫端轉為適當 HTTP 狀態
function applyStockChange(partId, qtyChange, opts = {}) {
  const part = db.parts.find(p => p.id === partId);
  if (!part) throw new Error('PART_NOT_FOUND');
  const newQty = (part.qtyOnHand || 0) + qtyChange;
  if (newQty < 0) throw new Error('INSUFFICIENT_STOCK');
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

function createPurchaseRequest(data) {
  const pr = {
    id: uuid(),
    no: data.no || `PR-${String(db.purchaseRequests.length + 1).padStart(4, '0')}`,
    title: data.title || '',
    items: data.items || [],
    requestedBy: data.requestedBy || '',
    requesterId: data.requesterId || '',
    neededBy: data.neededBy || null,
    status: data.status || 'pending',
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
    type: data.type || 'local',
    vendor: data.vendor || '',
    vendorCountry: data.vendorCountry || '',
    currency: data.currency || '',
    items: data.items || [],
    status: data.status || 'draft',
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
    status: data.status || 'sent',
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

// ===== Seed inventory / procurement（僅在空白時注入，冪等）=====
function ensureInventoryData() {
  if (db.warehouses.length > 0) return;
  const whVN = createWarehouse({ code: 'VN-MAIN', name: '越南總倉（胡志明）', country: 'VN', site: 'Ho Chi Minh', isMain: true });
  createWarehouse({ code: 'VN-LINE', name: '越南產線邊倉', country: 'VN', site: 'Ho Chi Minh' });
  const whCN = createWarehouse({ code: 'CN-MAIN', name: '中國總倉（廣州）', country: 'CN', site: 'Guangzhou', isMain: true });
  createWarehouse({ code: 'CN-LINE', name: '中國產線邊倉', country: 'CN', site: 'Guangzhou' });

  const seedParts = [
    { code: 'SP-PUMP-001', name: '水泵密封件', category: '密封件', unit: 'pcs', warehouseId: whVN.id, qtyOnHand: 12, minQty: 5, maxQty: 50, abcClass: 'A', unitCost: 280000, currency: 'VND', supplier: 'Grundfos VN', shelfLocation: 'A-01-01', fifo: true },
    { code: 'SP-FILTER-001', name: '濾油器', category: '過濾件', unit: 'pcs', warehouseId: whVN.id, qtyOnHand: 30, minQty: 10, maxQty: 100, abcClass: 'B', unitCost: 40000, currency: 'VND', supplier: '本地供應商', shelfLocation: 'A-02-03', fifo: true },
    { code: 'SP-BELT-001', name: 'V型皮帶', category: '傳動件', unit: 'pcs', warehouseId: whVN.id, qtyOnHand: 3, minQty: 8, maxQty: 40, abcClass: 'B', unitCost: 30000, currency: 'VND', supplier: '本地供應商', shelfLocation: 'A-03-01', fifo: true },
    { code: 'SP-GREASE-001', name: '潤滑脂', category: '潤滑劑', unit: 'kg', warehouseId: whCN.id, qtyOnHand: 50, minQty: 20, maxQty: 200, abcClass: 'C', unitCost: 28, currency: 'CNY', supplier: '中國供應商', shelfLocation: 'C-01-02', fifo: false },
    { code: 'SP-BEARING-001', name: '軸承', category: '傳動件', unit: 'pcs', warehouseId: whCN.id, qtyOnHand: 8, minQty: 4, maxQty: 30, abcClass: 'A', unitCost: 320, currency: 'CNY', supplier: 'NSK', shelfLocation: 'C-02-01', fifo: true },
  ];
  for (const sp of seedParts) createPart(sp);

  if (db.purchaseRequests.length === 0) {
    createPurchaseRequest({
      title: '補充 V 型皮帶', items: [{ partName: 'V型皮帶', qty: 10, unit: 'pcs', estimatedCost: 30000, currency: 'VND' }],
      requestedBy: '李大華', status: 'approved', neededBy: new Date(Date.now() + 14 * 86400000).toISOString(),
    });
  }
  if (db.purchaseOrders.length === 0) {
    const beltPart = db.parts.find(p => p.code === 'SP-BELT-001');
    createPurchaseOrder({
      type: 'local', vendor: '本地供應商', currency: 'VND', status: 'ordered',
      items: [{ partId: beltPart?.id, partName: 'V型皮帶', qty: 10, unitCost: 30000 }],
      eta: new Date(Date.now() + 7 * 86400000).toISOString(),
    });
  }
  saveData();
}

// ===== Initialize database =====

let db = loadData();
if (!db) {
  console.log('[init] No data file found, seeding initial data...');
  db = {
    users: [], equipment: [], standards: [], plans: [],
    records: [], workorders: [], maintenance: [], faultTypes: [],
    warehouses: [], parts: [], stockTransactions: [],
    purchaseRequests: [], purchaseOrders: [], externalRepairs: [],
    tokens: {}, // token -> userId mapping
  };
  seedData();
  ensureInventoryData();
} else {
  db.tokens = db.tokens || {};
  db.warehouses = db.warehouses || [];
  db.parts = db.parts || [];
  db.stockTransactions = db.stockTransactions || [];
  db.purchaseRequests = db.purchaseRequests || [];
  db.purchaseOrders = db.purchaseOrders || [];
  db.externalRepairs = db.externalRepairs || [];
  ensureInventoryData();
  console.log('[init] Data loaded from file');
}

// ===== HTTP helpers =====

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json',
};

function sendJson(res, data, status = 200) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(body);
}

function sendError(res, message, status = 400) {
  sendJson(res, { message }, status);
}

function readBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try { resolve(body ? JSON.parse(body) : {}); }
      catch { resolve({}); }
    });
  });
}

function getUserFromToken(req) {
  const auth = req.headers.authorization || '';
  const token = auth.replace('Bearer ', '');
  const userId = db.tokens[token];
  if (!userId) return null;
  const user = db.users.find(u => u.id === userId);
  return user ? sanitizeUser(user) : null;
}

// ===== Authorization helpers =====
// 角色權限階層（數字越大權限越高）
const ROLE_RANK = { inspector: 1, technician: 2, supervisor: 3, admin: 4 };

// 不需登入即可存取的公開資源（登入端點 + 平台健康檢查）
const PUBLIC_RESOURCES = new Set(['login', 'login-by-role', 'health']);

// RBAC 檢查：呼叫前必須已通過 getUserFromToken 並將 user 掛載到 req.user。
// 回傳 { denied:false } 表示通過；否則 { denied:true, status, msg }，請直接 sendError。
function requireRole(user, ...allowed) {
  if (!user) return { denied: true, status: 401, msg: '未授權：請先登入' };
  if (!allowed.includes(user.role)) {
    return { denied: true, status: 403, msg: '權限不足：需要角色 ' + allowed.join(' / ') };
  }
  return { denied: false };
}

function queryFilter(items, query, fields) {
  if (!query || Object.keys(query).length === 0) return items;
  return items.filter(item => {
    return Object.entries(query).every(([key, val]) => {
      if (val === undefined || val === null || val === '') return true;
      if (key === 'search') {
        const lower = val.toLowerCase();
        return fields.some(f => String(item[f] || '').toLowerCase().includes(lower));
      }
      return String(item[key]) === String(val);
    });
  });
}

// ===== Static file serving =====

function serveStatic(req, res, urlPath) {
  let filePath = path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath);
  
  // Security: prevent directory traversal
  if (!filePath.startsWith(ROOT)) {
    sendError(res, 'Forbidden', 403);
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      // Try index.html for SPA routing
      if (urlPath !== '/' && !urlPath.startsWith('/api')) {
        const indexPath = path.join(ROOT, 'index.html');
        fs.readFile(indexPath, (e2, data) => {
          if (e2) { sendError(res, 'Not Found', 404); return; }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(data);
        });
        return;
      }
      sendError(res, 'Not Found', 404);
      return;
    }

    const ext = path.extname(filePath);
    const mime = MIME[ext] || 'application/octet-stream';
    fs.readFile(filePath, (e, data) => {
      if (e) { sendError(res, 'Internal Server Error', 500); return; }
      res.writeHead(200, { 'Content-Type': mime });
      res.end(data);
    });
  });
}

// ===== API Route Handler =====

// 將 /api/ai/* 請求代理到本機 Ollama 推論服務，避免瀏覽器跨埠 CORS 問題，
// 並隱藏模型細節。支援：chat / generate / tags(models) / show / pull 等 Ollama 原生端點。
function proxyToOllama(req, res, method, subPath, body) {
  const ollamaPath = '/api/' + (subPath.length ? subPath.join('/') : 'chat');
  const options = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };

  let postBody = null;
  if (method === 'POST') {
    const fwd = Object.assign({}, body || {});
    // 未指定模型時套用預設；未指定 stream 時預設關閉串流（便於前端一次性接收）
    if (!fwd.model) fwd.model = OLLAMA_DEFAULT_MODEL;
    if (fwd.stream === undefined) fwd.stream = false;
    postBody = JSON.stringify(fwd);
    options.headers['Content-Length'] = Buffer.byteLength(postBody);
  }

  const oreq = http.request(OLLAMA_BASE + ollamaPath, options, (ores) => {
    const chunks = [];
    ores.on('data', (c) => chunks.push(c));
    ores.on('end', () => {
      const buf = Buffer.concat(chunks);
      res.writeHead(ores.statusCode || 502, {
        'Content-Type': ores.headers['content-type'] || 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(buf);
    });
  });

  oreq.on('error', (e) => {
    console.error('[ai-proxy] Ollama 連線失敗:', e.message);
    sendError(res,
      '無法連線到本地 AI 服務（Ollama）：' + e.message +
      '。請確認 Ollama 已啟動（ollama serve）且模型 ' + OLLAMA_DEFAULT_MODEL + ' 已載入。',
      502);
  });

  if (postBody) oreq.write(postBody);
  oreq.end();
}

async function handleApi(req, res, method, urlPath, query) {
  const pathParts = urlPath.replace('/api/', '').split('/').filter(Boolean);
  const resource = pathParts[0];
  const id = pathParts[1];
  const action = pathParts[2];
  const body = method !== 'GET' && method !== 'DELETE' ? await readBody(req) : {};

  // ===== 健康檢查（供 PaaS 平台探活，無須登入）=====
  if (resource === 'health') {
    return sendJson(res, { ok: true, ts: Date.now(), mode: 'api' });
  }


  // ===== Auth guard（P0 修復：所有非公開路由強制驗證 token）=====
  // 階段 0 發現 getUserFromToken 雖已定義卻從未被任何路由呼叫，
  // 導致任何人未登入即可 CRUD 全部資料。以下強制在進入資源分派前驗證。
  if (!PUBLIC_RESOURCES.has(resource)) {
    const u = getUserFromToken(req);
    if (!u) return sendError(res, '未授權：請先登入', 401);
    req.user = u; // 掛載給下游 RBAC 使用
    // 強制改密防禦：標記 mustChangePw 的使用者，除「改密」與「登出」外禁止任何 API，
    // 確保部署者/種子帳號無法在更換密碼前存取資料。
    if (u.mustChangePw && resource !== 'change-password' && resource !== 'logout') {
      return sendError(res, '請先變更您的初始密碼', 403);
    }
  }

  // ===== 本地 AI 助手代理（Ollama）=====
  if (resource === 'ai') {
    const sub = pathParts.slice(1);
    if (method === 'GET' && (sub[0] === 'models' || sub[0] === 'tags')) {
      return proxyToOllama(req, res, 'GET', ['tags'], null);
    }
    if (method === 'POST') {
      return proxyToOllama(req, res, 'POST', sub.length ? sub : ['chat'], body);
    }
    return sendError(res, '不支援的 AI 請求方法', 400);
  }

  // ===== Auth =====
  if (resource === 'login' && method === 'POST') {
    const user = db.users.find(u => u.employeeId === body.employeeId && u.active);
    if (!user || user.passwordHash !== simpleHash(body.password)) {
      return sendError(res, '員工編號或密碼錯誤', 401);
    }
    const token = uuid();
    db.tokens[token] = user.id;
    saveData();
    return sendJson(res, { token, user: sanitizeUser(user) });
  }

  // 變更密碼（需登入；種子/強制改密帳號必須先走這裡）
  if (resource === 'change-password' && method === 'POST') {
    const u = req.user;
    if (!u) return sendError(res, '未授權：請先登入', 401);
    const cur = db.users.find(x => x.id === u.id);
    if (!cur) return sendError(res, '使用者不存在', 404);
    const { currentPassword, newPassword } = body || {};
    if (!currentPassword || !newPassword) {
      return sendError(res, '請提供目前密碼與新密碼', 400);
    }
    if (cur.passwordHash !== simpleHash(currentPassword)) {
      return sendError(res, '目前密碼錯誤', 401);
    }
    if (String(newPassword).length < 8) {
      return sendError(res, '新密碼至少需 8 個字元', 400);
    }
    if (simpleHash(newPassword) === cur.passwordHash) {
      return sendError(res, '新密碼不可與舊密碼相同', 400);
    }
    cur.passwordHash = simpleHash(newPassword);
    cur.mustChangePw = false;
    cur.updatedAt = nowISO();
    saveData();
    return sendJson(res, { ok: true, user: sanitizeUser(cur) });
  }

  if (resource === 'login-by-role' && method === 'POST') {
    // 此端點為「免密碼按角色登入」的開發/展示便利功能，會直接發放 token，
    // 屬高風險。預設關閉；僅當明確設定 ENABLE_ROLE_LOGIN=true 時啟用（本地展示用）。
    if (process.env.ENABLE_ROLE_LOGIN !== 'true') {
      return sendError(res, '角色登入功能已停用（請使用員工編號密碼登入）', 403);
    }
    const user = db.users.find(u => u.role === body.role && u.active);
    if (!user) return sendError(res, '找不到該角色的使用者', 404);
    const token = uuid();
    db.tokens[token] = user.id;
    saveData();
    return sendJson(res, { token, user: sanitizeUser(user) });
  }

  if (resource === 'logout' && method === 'POST') {
    const auth = req.headers.authorization || '';
    const token = auth.replace('Bearer ', '');
    delete db.tokens[token];
    saveData();
    return sendJson(res, { ok: true });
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
      return sendJson(res, result);
    }
    if (method === 'POST') {
      const seq = db.equipment.length + 1;
      const eq = createEquipment(body);
      saveData();
      return sendJson(res, eq);
    }
    if (method === 'GET' && id) {
      const eq = db.equipment.find(e => e.id === id);
      if (!eq) return sendError(res, '設備不存在', 404);
      return sendJson(res, eq);
    }
    if (method === 'PUT' && id) {
      const eq = db.equipment.find(e => e.id === id);
      if (!eq) return sendError(res, '設備不存在', 404);
      Object.assign(eq, body, { updatedAt: nowISO() });
      saveData();
      return sendJson(res, eq);
    }
    if (method === 'DELETE' && id) {
      db.equipment = db.equipment.filter(e => e.id !== id);
      saveData();
      return sendJson(res, { ok: true });
    }
  }

  // ===== Users =====
  if (resource === 'users') {
    if (method === 'GET' && !id) {
      let result = db.users.map(sanitizeUser);
      if (query.role) result = result.filter(u => u.role === query.role);
      return sendJson(res, result);
    }
    if (method === 'POST') {
      const _chk = requireRole(req.user, 'admin');
      if (_chk.denied) return sendError(res, _chk.msg, _chk.status);
      const user = createUser(body);
      saveData();
      return sendJson(res, user);
    }
    if (method === 'GET' && id) {
      const user = db.users.find(u => u.id === id);
      if (!user) return sendError(res, '使用者不存在', 404);
      return sendJson(res, sanitizeUser(user));
    }
    if (method === 'PUT' && id) {
      const _chk = requireRole(req.user, 'admin');
      if (_chk.denied) return sendError(res, _chk.msg, _chk.status);
      const user = db.users.find(u => u.id === id);
      if (!user) return sendError(res, '使用者不存在', 404);
      if (body.password) { user.passwordHash = simpleHash(body.password); }
      ['name', 'employeeId', 'role', 'skills', 'area', 'phone', 'active'].forEach(f => {
        if (f in body) user[f] = body[f];
      });
      user.updatedAt = nowISO();
      saveData();
      return sendJson(res, sanitizeUser(user));
    }
    if (method === 'DELETE' && id) {
      const _chk = requireRole(req.user, 'admin');
      if (_chk.denied) return sendError(res, _chk.msg, _chk.status);
      db.users = db.users.filter(u => u.id !== id);
      saveData();
      return sendJson(res, { ok: true });
    }
  }

  // ===== Standards =====
  if (resource === 'standards') {
    if (method === 'GET' && !id) return sendJson(res, db.standards);
    if (method === 'POST') {
      const std = createStandard(body);
      saveData();
      return sendJson(res, std);
    }
    if (method === 'GET' && id) {
      const std = db.standards.find(s => s.id === id);
      if (!std) return sendError(res, '標準不存在', 404);
      return sendJson(res, std);
    }
    if (method === 'PUT' && id) {
      const std = db.standards.find(s => s.id === id);
      if (!std) return sendError(res, '標準不存在', 404);
      Object.assign(std, body, { updatedAt: nowISO() });
      saveData();
      return sendJson(res, std);
    }
    if (method === 'DELETE' && id) {
      db.standards = db.standards.filter(s => s.id !== id);
      saveData();
      return sendJson(res, { ok: true });
    }
  }

  // ===== Inspection Plans =====
  if (resource === 'inspection-plans') {
    if (method === 'GET' && !id) {
      let result = db.plans;
      if (query.active === 'true') result = result.filter(p => p.active);
      return sendJson(res, result);
    }
    if (method === 'POST' && !action) {
      const plan = createPlan(body);
      saveData();
      return sendJson(res, plan);
    }
    if (method === 'POST' && action === 'generate-tasks') {
      let generated = 0;
      const now = Date.now();
      for (const plan of db.plans) {
        if (!plan.active) continue;
        if (new Date(plan.nextRunAt).getTime() <= now) {
          for (const eqId of plan.equipmentIds) {
            for (const inspectorId of (plan.inspectorIds.length ? plan.inspectorIds : [''])) {
              // Check if a pending record already exists for today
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
      saveData();
      return sendJson(res, { generated });
    }
    if (method === 'GET' && id) {
      const plan = db.plans.find(p => p.id === id);
      if (!plan) return sendError(res, '計劃不存在', 404);
      return sendJson(res, plan);
    }
    if (method === 'PUT' && id) {
      const plan = db.plans.find(p => p.id === id);
      if (!plan) return sendError(res, '計劃不存在', 404);
      Object.assign(plan, body, { updatedAt: nowISO() });
      saveData();
      return sendJson(res, plan);
    }
    if (method === 'DELETE' && id) {
      db.plans = db.plans.filter(p => p.id !== id);
      saveData();
      return sendJson(res, { ok: true });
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
      return sendJson(res, result);
    }
    if (method === 'GET' && id === 'today-pending') {
      const todayStr = new Date().toISOString().slice(0, 10);
      let result = db.records.filter(r => r.status === 'pending' && r.scheduledAt && r.scheduledAt.slice(0, 10) === todayStr);
      if (query.inspectorId) result = result.filter(r => r.inspectorId === query.inspectorId);
      return sendJson(res, result);
    }
    if (method === 'GET' && id === 'stats' && action === 'completion') {
      const days = parseInt(query.days) || 30;
      const since = new Date(Date.now() - days * 86400000).toISOString();
      const recent = db.records.filter(r => r.scheduledAt >= since);
      const total = recent.length;
      const completed = recent.filter(r => r.status === 'done' || r.status === 'exception').length;
      const rate = total > 0 ? Math.round(completed / total * 100) : 0;
      return sendJson(res, { total, completed, rate });
    }
    if (method === 'POST' && !action) {
      const rec = createRecord(body);
      saveData();
      return sendJson(res, rec);
    }
    if (method === 'POST' && id && action === 'submit') {
      const rec = db.records.find(r => r.id === id);
      if (!rec) return sendError(res, '記錄不存在', 404);
      rec.results = body.results || [];
      rec.overallRemark = body.overallRemark || '';
      rec.executedAt = nowISO();
      rec.status = rec.results.some(r => r.pass === false) ? 'exception' : 'done';
      rec.updatedAt = nowISO();
      saveData();
      return sendJson(res, rec);
    }
    if (method === 'GET' && id) {
      const rec = db.records.find(r => r.id === id);
      if (!rec) return sendError(res, '記錄不存在', 404);
      return sendJson(res, rec);
    }
    if (method === 'PUT' && id) {
      const rec = updateRecord(id, body);
      if (!rec) return sendError(res, '記錄不存在', 404);
      saveData();
      return sendJson(res, rec);
    }
    if (method === 'DELETE' && id) {
      db.records = db.records.filter(r => r.id !== id);
      saveData();
      return sendJson(res, { ok: true });
    }
  }

  // ===== Work Orders =====
  if (resource === 'workorders') {
    if (method === 'POST' && id === 'escalate-overdue') {
      let escalated = 0;
      for (const wo of db.workorders) {
        if (['open', 'assigned', 'accepted', 'in_progress'].includes(wo.status) && wo.slaDeadline) {
          if (new Date(wo.slaDeadline) < new Date()) {
            wo.status = wo.status; // Keep status but mark escalated
            if (!wo.escalated) { wo.escalated = true; escalated++; }
            wo.timeline.push({ at: nowISO(), actor: 'system', action: 'escalated', note: 'SLA 逾期自動升級' });
          }
        }
      }
      saveData();
      return sendJson(res, { escalated });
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
      return sendJson(res, {
        total: all.length,
        closed: closed.length,
        closureRate: all.length > 0 ? Math.round(closed.length / all.length * 100) : 0,
        avgResolutionHours: avgHours,
      });
    }
    if (method === 'GET' && !id) {
      let result = db.workorders;
      if (query.status) result = result.filter(w => w.status === query.status);
      if (query.equipmentId) result = result.filter(w => w.equipmentId === query.equipmentId);
      if (query.assigneeId) result = result.filter(w => w.assigneeId === query.assigneeId);
      if (query.reporterId) result = result.filter(w => w.reporterId === query.reporterId);
      return sendJson(res, result);
    }
    if (method === 'POST' && !id) {
      const wo = createWorkOrder(body);
      saveData();
      return sendJson(res, wo);
    }
    if (method === 'POST' && id && action === 'transition') {
      const wo = transitionWorkOrder(id, body.action, body.note, body.actor);
      if (!wo) return sendError(res, '工單不存在或狀態轉換無效', 400);
      saveData();
      return sendJson(res, wo);
    }
    if (method === 'POST' && id && action === 'assign') {
      const wo = assignWorkOrder(id, body.assigneeId, body.actor);
      if (!wo) return sendError(res, '工單不存在', 404);
      saveData();
      return sendJson(res, wo);
    }
    if (method === 'POST' && id && action === 'resolve') {
      const wo = resolveWorkOrder(id, body.resolution, body.afterStatus, body.photoKeys, body.actor);
      if (!wo) return sendError(res, '工單不存在', 404);
      saveData();
      return sendJson(res, wo);
    }
    if (method === 'GET' && id) {
      const wo = db.workorders.find(w => w.id === id);
      if (!wo) return sendError(res, '工單不存在', 404);
      return sendJson(res, wo);
    }
    if (method === 'PUT' && id) {
      const wo = updateWorkOrder(id, body);
      if (!wo) return sendError(res, '工單不存在', 404);
      saveData();
      return sendJson(res, wo);
    }
    if (method === 'DELETE' && id) {
      db.workorders = db.workorders.filter(w => w.id !== id);
      saveData();
      return sendJson(res, { ok: true });
    }
  }

  // ===== Maintenance =====
  if (resource === 'maintenances') {
    if (method === 'GET' && id === 'due-soon') {
      const now = Date.now();
      const soon = now + 7 * 86400000;
      const result = db.maintenance.filter(m =>
        m.active && m.nextDueAt && new Date(m.nextDueAt).getTime() <= soon
      );
      return sendJson(res, result);
    }
    if (method === 'GET' && !id) {
      let result = db.maintenance;
      if (query.equipmentId) result = result.filter(m => m.equipmentId === query.equipmentId);
      if (query.active === 'true') result = result.filter(m => m.active);
      return sendJson(res, result);
    }
    if (method === 'POST' && !id) {
      const m = createMaintenance(body);
      saveData();
      return sendJson(res, m);
    }
    if (method === 'POST' && id && action === 'complete') {
      const m = db.maintenance.find(m => m.id === id);
      if (!m) return sendError(res, '保養計劃不存在', 404);
      if (body.checklistResults) m.checklist = body.checklistResults;
      m.lastDoneAt = nowISO();
      m.lastExecutedAt = nowISO();
      m.nextDueAt = new Date(Date.now() + (m.cycleDays || 30) * 86400000).toISOString();
      saveData();
      return sendJson(res, m);
    }
    if (method === 'GET' && id) {
      const m = db.maintenance.find(m => m.id === id);
      if (!m) return sendError(res, '保養計劃不存在', 404);
      return sendJson(res, m);
    }
    if (method === 'PUT' && id) {
      const m = db.maintenance.find(m => m.id === id);
      if (!m) return sendError(res, '保養計劃不存在', 404);
      Object.assign(m, body, { updatedAt: nowISO() });
      saveData();
      return sendJson(res, m);
    }
    if (method === 'DELETE' && id) {
      db.maintenance = db.maintenance.filter(m => m.id !== id);
      saveData();
      return sendJson(res, { ok: true });
    }
  }

  // ===== Fault Types =====
  if (resource === 'fault-types') {
    if (method === 'GET' && !id) {
      return sendJson(res, [...db.faultTypes].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)));
    }
    if (method === 'POST' && action === 'batch') {
      db.faultTypes = [];
      (body.names || []).forEach((name, i) => {
        db.faultTypes.push({ id: uuid(), name, sortOrder: i, createdAt: nowISO() });
      });
      saveData();
      return sendJson(res, { ok: true, count: db.faultTypes.length });
    }
    if (method === 'POST' && action === 'ensure-defaults') {
      if (db.faultTypes.length === 0) {
        DEFAULT_FAULT_TYPES.forEach((name, i) => {
          db.faultTypes.push({ id: uuid(), name, sortOrder: i, createdAt: nowISO() });
        });
        saveData();
      }
      return sendJson(res, { ok: true, count: db.faultTypes.length });
    }
    if (method === 'POST' && !action) {
      const ft = { id: uuid(), name: body.name, sortOrder: db.faultTypes.length, createdAt: nowISO() };
      db.faultTypes.push(ft);
      saveData();
      return sendJson(res, ft);
    }
    if (method === 'PUT' && id) {
      const ft = db.faultTypes.find(f => f.id === id);
      if (!ft) return sendError(res, '故障類型不存在', 404);
      ft.name = body.name;
      saveData();
      return sendJson(res, ft);
    }
    if (method === 'DELETE' && id) {
      db.faultTypes = db.faultTypes.filter(f => f.id !== id);
      saveData();
      return sendJson(res, { ok: true });
    }
  }

  // ===== Warehouses =====
  if (resource === 'warehouses') {
    if (method === 'GET' && !id) return sendJson(res, db.warehouses);
    if (method === 'POST' && !id) { const w = createWarehouse(body); saveData(); return sendJson(res, w); }
    if (method === 'GET' && id) {
      const w = db.warehouses.find(w => w.id === id);
      if (!w) return sendError(res, '倉庫不存在', 404);
      return sendJson(res, w);
    }
    if (method === 'PUT' && id) {
      const w = db.warehouses.find(w => w.id === id);
      if (!w) return sendError(res, '倉庫不存在', 404);
      Object.assign(w, body, { updatedAt: nowISO() }); saveData();
      return sendJson(res, w);
    }
    if (method === 'DELETE' && id) {
      db.warehouses = db.warehouses.filter(w => w.id !== id); saveData();
      return sendJson(res, { ok: true });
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
      return sendJson(res, result);
    }
    if (method === 'POST' && !id) { const p = createPart(body); saveData(); return sendJson(res, p); }
    if (method === 'POST' && id && action === 'stock') {
      try {
        const part = applyStockChange(id, Number(body.qtyChange) || 0, {
          type: body.type || 'adjust', refType: body.refType || '', refId: body.refId || '', note: body.note || '', actorId: body.actorId || '',
        });
        saveData(); return sendJson(res, part);
      } catch (e) {
        return sendError(res, e.message === 'INSUFFICIENT_STOCK' ? '庫存不足' : '零件不存在', e.message === 'INSUFFICIENT_STOCK' ? 400 : 404);
      }
    }
    if (method === 'POST' && id && action === 'receive') {
      try {
        const part = applyStockChange(id, Number(body.qty) || 0, { type: 'receive', refType: 'purchase', refId: body.poId || '', note: body.note || '' });
        saveData(); return sendJson(res, part);
      } catch (e) {
        return sendError(res, '零件不存在', 404);
      }
    }
    if (method === 'GET' && id) {
      const p = db.parts.find(p => p.id === id);
      if (!p) return sendError(res, '零件不存在', 404);
      return sendJson(res, p);
    }
    if (method === 'PUT' && id) {
      const p = db.parts.find(p => p.id === id);
      if (!p) return sendError(res, '零件不存在', 404);
      Object.assign(p, body, { updatedAt: nowISO() }); saveData();
      return sendJson(res, p);
    }
    if (method === 'DELETE' && id) {
      db.parts = db.parts.filter(p => p.id !== id); saveData();
      return sendJson(res, { ok: true });
    }
  }

  // ===== Stock Transactions =====
  if (resource === 'stock-transactions') {
    if (method === 'GET' && !id) {
      let result = [...db.stockTransactions];
      if (query.partId) result = result.filter(tx => tx.partId === query.partId);
      if (query.type) result = result.filter(tx => tx.type === query.type);
      return sendJson(res, result.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
    }
    if (method === 'POST' && !id) { const tx = createStockTransaction(body); saveData(); return sendJson(res, tx); }
  }

  // ===== Purchase Requests (請購) =====
  if (resource === 'purchase-requests') {
    if (method === 'GET' && !id) return sendJson(res, db.purchaseRequests);
    if (method === 'POST' && !id) { const pr = createPurchaseRequest(body); saveData(); return sendJson(res, pr); }
    if (method === 'POST' && id && action === 'approve') {
      const _chk = requireRole(req.user, 'supervisor', 'admin');
      if (_chk.denied) return sendError(res, _chk.msg, _chk.status);
      const pr = db.purchaseRequests.find(r => r.id === id);
      if (!pr) return sendError(res, '請購單不存在', 404);
      pr.status = body.status || 'approved';
      pr.approvedBy = body.approvedBy || '';
      pr.updatedAt = nowISO(); saveData();
      return sendJson(res, pr);
    }
    if (method === 'GET' && id) {
      const pr = db.purchaseRequests.find(r => r.id === id);
      if (!pr) return sendError(res, '請購單不存在', 404);
      return sendJson(res, pr);
    }
    if (method === 'PUT' && id) {
      const pr = db.purchaseRequests.find(r => r.id === id);
      if (!pr) return sendError(res, '請購單不存在', 404);
      Object.assign(pr, body, { updatedAt: nowISO() }); saveData();
      return sendJson(res, pr);
    }
    if (method === 'DELETE' && id) {
      db.purchaseRequests = db.purchaseRequests.filter(r => r.id !== id); saveData();
      return sendJson(res, { ok: true });
    }
  }

  // ===== Purchase Orders (採購單：本地/進口) =====
  if (resource === 'purchase-orders') {
    if (method === 'GET' && !id) {
      let result = db.purchaseOrders;
      if (query.type) result = result.filter(o => o.type === query.type);
      if (query.status) result = result.filter(o => o.status === query.status);
      return sendJson(res, result.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
    }
    if (method === 'POST' && !id) { const po = createPurchaseOrder(body); saveData(); return sendJson(res, po); }
    if (method === 'POST' && id && action === 'approve') {
      const po = db.purchaseOrders.find(o => o.id === id);
      if (!po) return sendError(res, '採購單不存在', 404);
      po.status = body.status || 'approved';
      po.approvedBy = body.approvedBy || '';
      po.updatedAt = nowISO(); saveData();
      return sendJson(res, po);
    }
    if (method === 'POST' && id && action === 'receive') {
      const po = db.purchaseOrders.find(o => o.id === id);
      if (!po) return sendError(res, '採購單不存在', 404);
      for (const it of (po.items || [])) {
        if (!it.partId) continue;
        try { applyStockChange(it.partId, Number(it.qty) || 0, { type: 'receive', refType: 'purchase', refId: po.id }); }
        catch (_) { /* 零件可能已刪除，忽略單行 */ }
      }
      po.status = 'received';
      po.landedCost = Number(body.landedCost) || po.landedCost || 0;
      po.updatedAt = nowISO(); saveData();
      return sendJson(res, po);
    }
    if (method === 'GET' && id) {
      const po = db.purchaseOrders.find(o => o.id === id);
      if (!po) return sendError(res, '採購單不存在', 404);
      return sendJson(res, po);
    }
    if (method === 'PUT' && id) {
      const po = db.purchaseOrders.find(o => o.id === id);
      if (!po) return sendError(res, '採購單不存在', 404);
      Object.assign(po, body, { updatedAt: nowISO() }); saveData();
      return sendJson(res, po);
    }
    if (method === 'DELETE' && id) {
      db.purchaseOrders = db.purchaseOrders.filter(o => o.id !== id); saveData();
      return sendJson(res, { ok: true });
    }
  }

  // ===== External Repairs (外部維修) =====
  if (resource === 'external-repairs') {
    if (method === 'GET' && !id) {
      let result = db.externalRepairs;
      if (query.status) result = result.filter(r => r.status === query.status);
      return sendJson(res, result.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
    }
    if (method === 'POST' && !id) { const er = createExternalRepair(body); saveData(); return sendJson(res, er); }
    if (method === 'POST' && id && action === 'return') {
      const er = db.externalRepairs.find(r => r.id === id);
      if (!er) return sendError(res, '外部維修單不存在', 404);
      er.status = 'returned';
      er.returnedAt = nowISO();
      er.warrantyMonths = body.warrantyMonths || er.warrantyMonths || null;
      er.updatedAt = nowISO(); saveData();
      return sendJson(res, er);
    }
    if (method === 'GET' && id) {
      const er = db.externalRepairs.find(r => r.id === id);
      if (!er) return sendError(res, '外部維修單不存在', 404);
      return sendJson(res, er);
    }
    if (method === 'PUT' && id) {
      const er = db.externalRepairs.find(r => r.id === id);
      if (!er) return sendError(res, '外部維修單不存在', 404);
      Object.assign(er, body, { updatedAt: nowISO() }); saveData();
      return sendJson(res, er);
    }
    if (method === 'DELETE' && id) {
      db.externalRepairs = db.externalRepairs.filter(r => r.id !== id); saveData();
      return sendJson(res, { ok: true });
    }
  }

  // ===== Export / Import =====
  if (resource === 'export' && method === 'GET') {
    return sendJson(res, {
      equipment: db.equipment,
      standards: db.standards,
      inspection_plans: db.plans,
      inspection_records: db.records,
      workorders: db.workorders,
      maintenances: db.maintenance,
      fault_types: db.faultTypes,
      warehouses: db.warehouses,
      parts: db.parts,
      stock_transactions: db.stockTransactions,
      purchase_requests: db.purchaseRequests,
      purchase_orders: db.purchaseOrders,
      external_repairs: db.externalRepairs,
    });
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
    saveData();
    return sendJson(res, { ok: true });
  }

  // ===== Fallback =====
  sendError(res, `Unknown API endpoint: ${method} ${urlPath}`, 404);
}

// ===== HTTP Server =====

const server = http.createServer(async (req, res) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    res.end();
    return;
  }

  const fullUrl = new URL(req.url, `http://localhost:${PORT}`);
  const urlPath = fullUrl.pathname;
  const query = Object.fromEntries(fullUrl.searchParams);

  // API routes
  if (urlPath.startsWith('/api/')) {
    try {
      await handleApi(req, res, req.method, urlPath, query);
    } catch (e) {
      console.error('API Error:', e);
      sendError(res, 'Internal Server Error: ' + e.message, 500);
    }
    return;
  }

  // Static files
  serveStatic(req, res, urlPath);
});

server.listen(PORT, () => {
  console.log(`\n========================================`);
  console.log(`  設備維護巡檢網站已啟動`);
  console.log(`  http://localhost:${PORT}`);
  console.log(`========================================\n`);
});
