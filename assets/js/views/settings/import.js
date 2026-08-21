// ===== 數據導入（Excel / CSV 遷移）=====
// 對應路由：/settings/import
// 支援資產、零件、PM 計劃、工單 CSV 匯入；含基本資料清洗（去重、跳過空列）
import * as Layout from '../../components/layout.js';
import * as Toast from '../../components/toast.js';
import * as Equipment from '../../models/equipment.js';
import * as Maintenance from '../../models/maintenance.js';
import * as WorkOrder from '../../models/workOrder.js';
import { Part, Warehouse } from '../../models/part.js';
import * as User from '../../models/user.js';
import { escapeHtml } from '../../core/utils.js';
import { t } from '../../core/i18n.js';

const TYPE_META = [
  { key: 'equipment', label: 'equipment', entity: 'equipment' },
  { key: 'parts', label: 'parts', entity: 'parts' },
  { key: 'maintenance', label: 'maintenance', entity: 'maintenance' },
  { key: 'workorders', label: 'workorders', entity: 'workorders' },
];

/** 解析 CSV（支援引號與逗號） */
function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; }
        else inQ = false;
      } else cell += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); if (row.some((x) => x.trim() !== '')) rows.push(row); }
  return rows;
}

/** 簡易去重清洗 */
function dedupe(rows, keyIdx) {
  const seen = new Set();
  return rows.filter((r) => {
    const k = String(r[keyIdx] || '').trim().toLowerCase();
    if (!k || seen.has(k)) return false;
    seen.add(k); return true;
  });
}

export async function render() {
  const content = `
    <div class="flex items-center gap-md mb-lg flex-wrap">
      <h2 class="page-title" style="margin:0;">${escapeHtml(t('import.title'))}</h2>
    </div>
    <div class="card" style="max-width:760px;">
      <p class="text-muted" style="font-size:var(--font-sm);margin-bottom:var(--space-md);">
        ${escapeHtml(t('import.hint'))}
      </p>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('import.selectType'))}</label>
        <select id="imp-type" class="form-select">
          ${TYPE_META.map((m) => `<option value="${m.key}">${escapeHtml(t('import.type.' + m.key))}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('import.selectFile'))}</label>
        <input type="file" id="imp-file" class="form-input" accept=".csv,text/csv">
        <p class="form-hint">${escapeHtml(t('import.fileHint'))}</p>
      </div>
      <div class="flex gap-md">
        <button type="button" class="btn btn-primary" id="imp-run">${escapeHtml(t('import.run'))}</button>
        <button type="button" class="btn btn-secondary" id="imp-template">${escapeHtml(t('import.downloadTemplate'))}</button>
      </div>
      <div id="imp-result" class="mt-md"></div>
    </div>
  `;
  return Layout.wrap(content, t('import.title'));
}

function templateFor(type) {
  switch (type) {
    case 'equipment': return 'code,name,category,area,location,model,manufacturer\nPRD-A0-004,新設備,生產設備,A廠區,A棟1F-04,MA2500,海天';
    case 'parts': return 'code,name,category,unit,warehouseCode,minQty,maxQty,abcClass,qtyOnHand,unitCost,supplier\nSP-TEST-001,測試零件,密封件,pcs,VN-MAIN,5,50,A,20,10,供應商A';
    case 'maintenance': return 'name,equipmentCode,type,cycleDays,assigneeEmployeeId\n測試保養計劃,PRD-A0-001,periodic,30,INS001';
    case 'workorders': return 'shortDesc,equipmentCode,faultType,severity,reporterEmployeeId\n測試工單,PRD-A0-001,mechanical,medium,INS001';
    default: return '';
  }
}

async function importRows(type, rows) {
  const header = rows[0].map((h) => h.trim());
  const data = rows.slice(1).filter((r) => r.some((c) => c.trim() !== ''));
  let imported = 0;

  if (type === 'equipment') {
    const [equipmentList] = await Promise.all([Equipment.list()]);
    const exists = new Set(equipmentList.map((e) => (e.code || '').toLowerCase()));
    for (const r of dedupe(data, header.indexOf('code'))) {
      const rec = {};
      header.forEach((h, i) => { if (r[i] != null) rec[h] = r[i].trim(); });
      if (!rec.code || exists.has(rec.code.toLowerCase())) continue;
      exists.add(rec.code.toLowerCase());
      await Equipment.create({ code: rec.code, name: rec.name || rec.code, category: rec.category || '', area: rec.area || '', location: rec.location || '', model: rec.model || '', manufacturer: rec.manufacturer || '' });
      imported++;
    }
  } else if (type === 'parts') {
    const [parts, whs] = await Promise.all([Part.list(), Warehouse.list()]);
    const whByCode = {};
    for (const w of whs) whByCode[w.code] = w.id;
    const exists = new Set(parts.map((p) => (p.code || '').toLowerCase()));
    for (const r of dedupe(data, header.indexOf('code'))) {
      const rec = {};
      header.forEach((h, i) => { if (r[i] != null) rec[h] = r[i].trim(); });
      if (!rec.code || exists.has(rec.code.toLowerCase())) continue;
      exists.add(rec.code.toLowerCase());
      await Part.create({
        code: rec.code, name: rec.name || rec.code, category: rec.category || '', unit: rec.unit || 'pcs',
        warehouseId: whByCode[rec.warehouseCode] || '', minQty: Number(rec.minQty) || 0,
        maxQty: rec.maxQty ? Number(rec.maxQty) : null, abcClass: rec.abcClass || 'C',
        qtyOnHand: Number(rec.qtyOnHand) || 0, unitCost: Number(rec.unitCost) || 0, supplier: rec.supplier || '',
      });
      imported++;
    }
  } else if (type === 'maintenance') {
    const [plans, equipmentList, users] = await Promise.all([Maintenance.list(), Equipment.list(), User.list()]);
    const eqByCode = {};
    for (const e of equipmentList) eqByCode[e.code] = e.id;
    const userByEmp = {};
    for (const u of users) userByEmp[u.employeeId] = u.id;
    const exists = new Set(plans.map((p) => (p.name || '').toLowerCase()));
    for (const r of dedupe(data, header.indexOf('name'))) {
      const rec = {};
      header.forEach((h, i) => { if (r[i] != null) rec[h] = r[i].trim(); });
      if (!rec.name || exists.has(rec.name.toLowerCase())) continue;
      exists.add(rec.name.toLowerCase());
      await Maintenance.create({
        name: rec.name, equipmentId: eqByCode[rec.equipmentCode] || '',
        type: rec.type || 'periodic', cycleDays: Number(rec.cycleDays) || 30,
        assigneeId: userByEmp[rec.assigneeEmployeeId] || '',
      });
      imported++;
    }
  } else if (type === 'workorders') {
    const [wos, equipmentList, users] = await Promise.all([WorkOrder.list(), Equipment.list(), User.list()]);
    const eqByCode = {};
    for (const e of equipmentList) eqByCode[e.code] = e.id;
    const userByEmp = {};
    for (const u of users) userByEmp[u.employeeId] = u.id;
    const exists = new Set(wos.map((w) => (w.shortDesc || '').toLowerCase()));
    for (const r of dedupe(data, header.indexOf('shortDesc'))) {
      const rec = {};
      header.forEach((h, i) => { if (r[i] != null) rec[h] = r[i].trim(); });
      if (!rec.shortDesc || exists.has(rec.shortDesc.toLowerCase())) continue;
      exists.add(rec.shortDesc.toLowerCase());
      await WorkOrder.create({
        equipmentId: eqByCode[rec.equipmentCode] || '', faultType: rec.faultType || '',
        severity: rec.severity || 'medium', shortDesc: rec.shortDesc,
        reporterId: userByEmp[rec.reporterEmployeeId] || '', source: 'import',
      });
      imported++;
    }
  }
  return imported;
}

export function mount() {
  Layout.mount();
  document.getElementById('imp-template').addEventListener('click', () => {
    const type = document.getElementById('imp-type').value;
    const blob = new Blob(['\ufeff' + templateFor(type)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `template_${type}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  document.getElementById('imp-run').addEventListener('click', async () => {
    const fileEl = document.getElementById('imp-file');
    if (!fileEl.files || !fileEl.files[0]) { Toast.show(t('import.selectFileFirst'), 'warning'); return; }
    const text = await fileEl.files[0].text();
    const rows = parseCSV(text);
    if (rows.length < 2) { Toast.show(t('import.noData'), 'warning'); return; }
    const type = document.getElementById('imp-type').value;
    const resultEl = document.getElementById('imp-result');
    try {
      const imported = await importRows(type, rows);
      resultEl.innerHTML = `<div class="alert alert-success" style="padding:var(--space-md);background:#e8f5e9;border-radius:var(--radius-md);">${escapeHtml(t('import.done', { n: imported }))}</div>`;
      Toast.show(t('import.done', { n: imported }), 'success');
    } catch (e) {
      resultEl.innerHTML = `<div class="alert alert-danger" style="padding:var(--space-md);background:#fdecea;border-radius:var(--radius-md);">${escapeHtml(t('import.failed') + ': ' + (e.message || e))}</div>`;
      Toast.show(t('import.failed'), 'error');
    }
  });
}

export default { render, mount };
