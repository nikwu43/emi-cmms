// ===== 庫存異動紀錄視圖 =====
// 對應路由：/inventory/transactions
import * as Layout from '../../components/layout.js';
import * as Table from '../../components/table.js';
import * as Empty from '../../components/emptyState.js';
import { StockTransaction, Part, txTypeLabel } from '../../models/part.js';
import { getCurrentUser } from '../../core/store.js';
import { escapeHtml, formatDateTime, tr } from '../../core/utils.js';
import { t } from '../../core/i18n.js';

export async function render() {
  const [txs, parts] = await Promise.all([StockTransaction.list(), Part.list()]);
  const partMap = {};
  for (const p of parts) partMap[p.id] = p;

  const content = `
    <div class="flex items-center gap-md mb-lg flex-wrap">
      <h2 class="page-title" style="margin:0;">${escapeHtml(t('nav.inventoryTx'))}</h2>
      <a href="#/inventory/parts" class="btn btn-secondary">${escapeHtml(t('nav.inventoryParts'))}</a>
    </div>
    <div id="tx-table">${renderTable(txs, partMap)}</div>
  `;
  return Layout.wrap(content, t('nav.inventoryTx'));
}

function renderTable(txs, partMap) {
  if (!txs.length) return Empty.render('📋', t('inventory.noTx'));
  const columns = [
    { key: 'createdAt', label: t('common.time'), render: (v) => escapeHtml(formatDateTime(v)) },
    { key: 'type', label: t('inventory.adjustType'), render: (v) => `<span class="badge-normal">${escapeHtml(txTypeLabel(v))}</span>` },
    {
      key: 'partId', label: t('inventory.fields.name'),
      render: (v) => { const p = partMap[v]; return escapeHtml(p ? `${p.code} · ${p.name}` : v?.slice(0, 8) || '-'); },
    },
    { key: 'qty', label: t('inventory.qty'), render: (v, row) => {
      const sign = row.type === 'issue' ? '−' : row.type === 'adjust' && v < 0 ? '' : '+';
      return `<strong>${escapeHtml(sign)}${escapeHtml(v)}</strong>`;
    } },
    { key: 'refType', label: t('inventory.ref'), render: (v, row) => escapeHtml(v ? `${v}${row.refId ? ' · ' + row.refId.slice(0, 8) : ''}` : '-') },
    { key: 'note', label: t('common.note'), render: (v) => escapeHtml(v || '-') },
  ];
  return Table.render({ columns, rows: txs });
}

export function mount() { Layout.mount(); }

export default { render, mount };
