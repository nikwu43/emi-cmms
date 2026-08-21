// ===== Canvas 圖表元件 =====
// 自製輕量 Canvas 圖表庫，支援長條圖、折線圖、圓餅圖、環圈圖。
// 離線可用、零依賴；含座標軸、圖例、滑鼠悬停提示（tooltip）。
// 採用高 DPI（devicePixelRatio）渲染以保持清晰。
//
// 用法：在 view.mount() 階段呼叫對應函式，傳入已存在於 DOM 的 <canvas id>。
//   renderBar('canvasId', { labels, values, colors }, options)
//   renderLine('canvasId', { labels, datasets:[{label,values,color}] }, options)
//   renderPie('canvasId', { labels, values, colors }, options)
//   renderDonut('canvasId', { labels, values, colors }, options)

import { t } from '../core/i18n.js';

// ===== 色盤與樣式常數 =====
const PALETTE = ['#2563eb', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];

const COLOR = {
  text: '#1e293b',
  textSecondary: '#64748b',
  grid: '#e2e8f0',
  axis: '#cbd5e1',
  tooltipBg: 'rgba(30,41,59,0.95)',
  tooltipText: '#ffffff',
};

const FONT = {
  title: '600 16px sans-serif',
  legend: '12px sans-serif',
  axis: '11px sans-serif',
  value: '600 11px sans-serif',
};

/** 依索引取色，優先使用資料提供的顏色 */
function getColor(i, colors) {
  if (colors && colors[i]) return colors[i];
  return PALETTE[i % PALETTE.length];
}

/** 數值格式化（預設），可用 options.valueFormatter 覆寫 */
function defaultFormatValue(v) {
  if (v == null || isNaN(v)) return '';
  if (Number.isInteger(v)) return String(v);
  return String(Math.round(v * 100) / 100);
}

// ===== Canvas 初始化（高 DPI） =====
/**
 * 設定 Canvas 的高 DPI 渲染，回傳 context 與邏輯尺寸。
 * 若 Canvas 無明確高度，套用預設高度。
 */
function setupCanvas(canvas, options = {}) {
  const dpr = window.devicePixelRatio || 1;
  const style = getComputedStyle(canvas);
  let cssW = parseFloat(style.width) || canvas.clientWidth || 0;
  let cssH = parseFloat(style.height) || canvas.clientHeight || 0;

  if (!cssH) {
    cssH = options.height || 300;
    canvas.style.height = cssH + 'px';
  }
  if (!cssW) {
    cssW = (canvas.parentElement && canvas.parentElement.clientWidth) || 320;
    canvas.style.width = cssW + 'px';
  }

  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // 重設並依 DPR 縮放
  ctx.textBaseline = 'alphabetic';
  ctx.clearRect(0, 0, cssW, cssH);
  return { ctx, w: cssW, h: cssH };
}

// ===== Tooltip（DOM 浮層）管理 =====
/** 取得或建立綁定於 Canvas 的 tooltip 元素 */
function getTooltip(canvas) {
  let tip = canvas._tooltip;
  if (!tip) {
    tip = document.createElement('div');
    tip.style.cssText =
      'position:absolute;pointer-events:none;background:' + COLOR.tooltipBg +
      ';color:' + COLOR.tooltipText + ';padding:6px 10px;border-radius:6px;' +
      'font-size:12px;line-height:1.5;box-shadow:0 4px 12px rgba(0,0,0,0.2);' +
      'z-index:10;opacity:0;transition:opacity 0.15s ease;white-space:nowrap;';
    const parent = canvas.parentElement;
    if (parent && getComputedStyle(parent).position === 'static') {
      parent.style.position = 'relative';
    }
    if (parent) parent.appendChild(tip);
    canvas._tooltip = tip;
  }
  return tip;
}

/**
 * 為 Canvas 綁定滑鼠悬停行為。
 * Canvas 需設定 _hitTest(x, y) → { html, anchorX, anchorY } | null。
 * 僅綁定一次。
 */
function attachHover(canvas) {
  if (canvas._hoverBound) return;
  canvas._hoverBound = true;
  const tip = getTooltip(canvas);

  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const hit = canvas._hitTest ? canvas._hitTest(x, y) : null;

    if (hit) {
      tip.innerHTML = hit.html;
      tip.style.opacity = '1';
      // 定位（避免超出 Canvas 範圍）
      let tx = hit.anchorX != null ? hit.anchorX : x + 14;
      let ty = hit.anchorY != null ? hit.anchorY : y - 10;
      const tw = tip.offsetWidth;
      const th = tip.offsetHeight;
      if (tx + tw > rect.width - 4) tx = (hit.anchorX != null ? hit.anchorX : x) - tw - 14;
      if (tx < 4) tx = 4;
      if (ty + th > rect.height - 4) ty = rect.height - th - 4;
      if (ty < 4) ty = 4;
      tip.style.left = tx + 'px';
      tip.style.top = ty + 'px';
    } else {
      tip.style.opacity = '0';
    }
  });

  canvas.addEventListener('mouseleave', () => {
    tip.style.opacity = '0';
  });
}

// ===== 座標軸刻度（nice numbers） =====
/** 計算友善刻度間距 */
function niceStep(raw) {
  if (raw <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / pow;
  let step;
  if (n < 1.5) step = 1;
  else if (n < 3) step = 2;
  else if (n < 7) step = 5;
  else step = 10;
  return step * pow;
}

/** 產生由 0 到 max 的刻度陣列 */
function niceTicks(max, count = 5) {
  if (max <= 0) return [0, 1];
  const step = niceStep(max / count);
  const ticks = [];
  for (let v = 0; v <= max + step * 0.001; v += step) {
    ticks.push(Math.round(v * 1e6) / 1e6);
  }
  return ticks;
}

// ===== 圖例繪製 =====
/** 水平圖例（含自動換行），回傳消耗的總高度 */
function drawLegendHorizontal(ctx, items, x, y, maxWidth) {
  ctx.font = FONT.legend;
  const box = 12;
  const gap = 6;
  const itemGap = 20;
  let cx = x;
  let cy = y;
  let rowH = 18;
  for (const it of items) {
    const textW = ctx.measureText(it.label).width;
    const itemW = box + gap + textW;
    if (cx + itemW > x + maxWidth && cx > x) {
      cx = x;
      cy += rowH;
    }
    ctx.fillStyle = it.color;
    ctx.fillRect(cx, cy + 2, box, box);
    ctx.fillStyle = COLOR.text;
    ctx.fillText(it.label, cx + box + gap, cy + 12);
    cx += itemW + itemGap;
  }
  return cy + rowH - y;
}

/** 垂直圖例（圓餅/環圈用），回傳消耗的總高度 */
function drawLegendVertical(ctx, items, x, y, formatValue) {
  ctx.font = FONT.legend;
  const box = 12;
  const lineH = 22;
  let cy = y;
  items.forEach((it) => {
    ctx.fillStyle = it.color;
    ctx.fillRect(x, cy + 3, box, box);
    ctx.fillStyle = COLOR.text;
    const label = it.label;
    const valStr = formatValue ? formatValue(it.value) : defaultFormatValue(it.value);
    ctx.fillText(`${label}`, x + box + 6, cy + 13);
    ctx.fillStyle = COLOR.textSecondary;
    ctx.fillText(`${valStr}${it.percent != null ? ' (' + it.percent + '%)' : ''}`, x + box + 6, cy + 27);
    cy += lineH + 8;
  });
  return cy - y;
}

// ===== 標題繪製 =====
function drawTitle(ctx, title, _w) {
  if (!title) return 0;
  ctx.font = FONT.title;
  ctx.fillStyle = COLOR.text;
  ctx.textAlign = 'left';
  ctx.fillText(title, 16, 24);
  return 32;
}

// ===== X 軸標籤（含自動旋轉） =====
function drawXLabels(ctx, labels, plotLeft, plotRight, plotBottom) {
  ctx.font = FONT.axis;
  ctx.fillStyle = COLOR.textSecondary;
  ctx.textAlign = 'center';
  const plotW = plotRight - plotLeft;
  const slot = plotW / Math.max(labels.length, 1);
  let rotate = false;
  let maxLabelW = 0;
  for (const lb of labels) maxLabelW = Math.max(maxLabelW, ctx.measureText(lb).width);
  if (maxLabelW > slot - 4 || labels.length > 8) rotate = true;

  labels.forEach((lb, i) => {
    const cx = plotLeft + slot * (i + 0.5);
    if (rotate) {
      ctx.save();
      ctx.translate(cx, plotBottom + 8);
      ctx.rotate(-Math.PI / 6);
      ctx.textAlign = 'right';
      const text = lb.length > 10 ? lb.slice(0, 10) + '…' : lb;
      ctx.fillText(text, 0, 0);
      ctx.restore();
    } else {
      const text = lb.length > 12 ? lb.slice(0, 12) + '…' : lb;
      ctx.fillText(text, cx, plotBottom + 14);
    }
  });
}

// ===== 折線圖Y軸網格與標籤 =====
function drawYAxis(ctx, ticks, plotLeft, plotRight, plotTop, plotBottom, formatValue) {
  ctx.font = FONT.axis;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const plotH = plotBottom - plotTop;
  const max = ticks[ticks.length - 1] || 1;
  for (const t of ticks) {
    const y = plotBottom - (t / max) * plotH;
    // 網格線
    ctx.strokeStyle = COLOR.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotLeft, y);
    ctx.lineTo(plotRight, y);
    ctx.stroke();
    // 刻度文字
    ctx.fillStyle = COLOR.textSecondary;
    ctx.fillText(formatValue ? formatValue(t) : defaultFormatValue(t), plotLeft - 8, y);
  }
  ctx.textBaseline = 'alphabetic';
}

// ===== 延遲繪製（確保 Canvas 已排版） =====
function drawWhenReady(canvasId, drawFn, retries = 0) {
  const MAX_RETRIES = 10;
  requestAnimationFrame(() => {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return; // Canvas 不在 DOM 中
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 && retries < MAX_RETRIES) {
      drawWhenReady(canvasId, drawFn, retries + 1);
      return;
    }
    drawFn(canvas);
  });
}

// ====================================================================
//  長條圖
// ====================================================================
/**
 * 繪製長條圖。
 * @param {string} canvasId - Canvas 元素 ID
 * @param {Object} data - { labels:[], values:[], colors:[] }
 * @param {Object} [options] - { title, height, showLegend, showGrid, valueFormatter }
 */
export function renderBar(canvasId, data = {}, options = {}) {
  drawWhenReady(canvasId, (canvas) => {
    const labels = data.labels || [];
    const values = data.values || [];
    const fmt = options.valueFormatter || defaultFormatValue;
    const { ctx, w, h } = setupCanvas(canvas, options);

    // 版面配置
    const titleH = drawTitle(ctx, options.title, w);
    const legendItems = data.label
      ? [{ label: data.label, color: getColor(0, data.colors) }]
      : [];
    let legendH = 0;
    if (options.showLegend !== false && legendItems.length) {
      legendH = drawLegendHorizontal(ctx, legendItems, 16, titleH + 8, w - 32) + 8;
    }
    const plotLeft = 48;
    const plotRight = w - 16;
    const plotTop = titleH + legendH + 12;
    const plotBottom = h - 40;

    const max = values.length ? Math.max(...values, 0) : 1;
    const ticks = niceTicks(max);
    const tickMax = ticks[ticks.length - 1] || max;

    // Y 軸與網格
    if (options.showGrid !== false) {
      drawYAxis(ctx, ticks, plotLeft, plotRight, plotTop, plotBottom, fmt);
    }

    // 長條
    const plotW = plotRight - plotLeft;
    const slot = plotW / Math.max(values.length, 1);
    const barW = Math.min(slot * 0.6, 48);
    const plotH = plotBottom - plotTop;
    const regions = [];

    values.forEach((val, i) => {
      const cx = plotLeft + slot * (i + 0.5);
      const barH = tickMax > 0 ? (val / tickMax) * plotH : 0;
      const x = cx - barW / 2;
      const y = plotBottom - barH;
      const color = getColor(i, data.colors);
      ctx.fillStyle = color;
      ctx.fillRect(x, y, barW, Math.max(barH, 0));
      // 頂端數值標籤
      if (barH > 14) {
        ctx.fillStyle = COLOR.text;
        ctx.font = FONT.value;
        ctx.textAlign = 'center';
        ctx.fillText(fmt(val), cx, y - 4);
      }
      regions.push({ x, y: plotTop, w: barW, h: plotH, label: labels[i] || '', value: val, color });
    });

    // X 軸標籤
    drawXLabels(ctx, labels, plotLeft, plotRight, plotBottom);

    // 命中測試
    canvas._hitTest = (px, py) => {
      for (const r of regions) {
        if (px >= r.x && px <= r.x + r.w && py >= plotTop && py <= plotBottom) {
          return {
            html: `<div style="font-weight:600;">${escapeText(r.label)}</div><div>${fmt(r.value)}</div>`,
            anchorX: r.x + r.w / 2,
            anchorY: r.y,
          };
        }
      }
      return null;
    };
    attachHover(canvas);
  });
}

// ====================================================================
//  折線圖
// ====================================================================
/**
 * 繪製折線圖（可多資料集）。
 * @param {string} canvasId - Canvas 元素 ID
 * @param {Object} data - { labels:[], datasets:[{label, values, color}] }
 * @param {Object} [options] - { title, height, showLegend, showGrid, valueFormatter, smooth }
 */
export function renderLine(canvasId, data = {}, options = {}) {
  drawWhenReady(canvasId, (canvas) => {
    const labels = data.labels || [];
    const datasets = data.datasets || [];
    const fmt = options.valueFormatter || defaultFormatValue;
    const { ctx, w, h } = setupCanvas(canvas, options);

    const titleH = drawTitle(ctx, options.title, w);
    const legendItems = datasets.map((d, i) => ({
      label: d.label || t('components.chart.dataset', { n: i + 1 }),
      color: d.color || getColor(i),
    }));
    let legendH = 0;
    if (options.showLegend !== false && legendItems.length) {
      legendH = drawLegendHorizontal(ctx, legendItems, 16, titleH + 8, w - 32) + 8;
    }
    const plotLeft = 48;
    const plotRight = w - 16;
    const plotTop = titleH + legendH + 12;
    const plotBottom = h - 40;

    const allVals = datasets.flatMap((d) => d.values || []);
    const max = allVals.length ? Math.max(...allVals, 0) : 1;
    const ticks = niceTicks(max);
    const tickMax = ticks[ticks.length - 1] || max;

    if (options.showGrid !== false) {
      drawYAxis(ctx, ticks, plotLeft, plotRight, plotTop, plotBottom, fmt);
    }

    const plotW = plotRight - plotLeft;
    const plotH = plotBottom - plotTop;
    const n = Math.max(labels.length, 1);
    const xAt = (i) => plotLeft + (n === 1 ? plotW / 2 : (plotW * i) / (n - 1));
    const yAt = (v) => plotBottom - (tickMax > 0 ? (v / tickMax) * plotH : 0);

    // 儲存各資料集的點座標供命中測試
    const pointSets = datasets.map((d, di) => {
      const color = d.color || getColor(di);
      const vals = d.values || [];
      const pts = vals.map((v, i) => ({ x: xAt(i), y: yAt(v), v }));
      // 繪製線段
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      pts.forEach((p, i) => {
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      // 填充半透明區域
      if (pts.length > 1) {
        ctx.fillStyle = hexToRgba(color, 0.12);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, plotBottom);
        pts.forEach((p) => ctx.lineTo(p.x, p.y));
        ctx.lineTo(pts[pts.length - 1].x, plotBottom);
        ctx.closePath();
        ctx.fill();
      }
      // 繪製資料點
      ctx.fillStyle = color;
      pts.forEach((p) => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
        ctx.fill();
      });
      return { label: d.label || t('components.chart.dataset', { n: di + 1 }), color, pts };
    });

    drawXLabels(ctx, labels, plotLeft, plotRight, plotBottom);

    // 命中測試：找最近的 X 索引
    canvas._hitTest = (px, py) => {
      if (px < plotLeft || px > plotRight || py < plotTop || py > plotBottom) return null;
      // 找最近索引
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < n; i++) {
        const d = Math.abs(xAt(i) - px);
        if (d < bestDist) { bestDist = d; bestIdx = i; }
      }
      const rows = pointSets
        .map((s) => {
          const p = s.pts[bestIdx];
          if (!p) return '';
          return `<div style="display:flex;align-items:center;gap:6px;">
            <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${s.color};"></span>
            <span>${escapeText(s.label)}: ${fmt(p.v)}</span></div>`;
        })
        .join('');
      return {
        html: `<div style="font-weight:600;margin-bottom:2px;">${escapeText(labels[bestIdx] || '')}</div>${rows}`,
        anchorX: xAt(bestIdx),
        anchorY: plotTop,
      };
    };
    attachHover(canvas);
  });
}

// ====================================================================
//  圓餅圖 / 環圈圖（共用核心）
// ====================================================================
/**
 * 圓餅/環圈圖核心繪製。
 * @param {string} canvasId
 * @param {Object} data - { labels, values, colors }
 * @param {Object} options
 * @param {number} innerRatio - 內圈半徑比例（0=圓餅，>0=環圈）
 */
function renderPieCore(canvasId, data = {}, options = {}, innerRatio = 0) {
  drawWhenReady(canvasId, (canvas) => {
    const labels = data.labels || [];
    const values = data.values || [];
    const fmt = options.valueFormatter || defaultFormatValue;
    const { ctx, w, h } = setupCanvas(canvas, options);

    const titleH = drawTitle(ctx, options.title, w);

    // 預留右側圖例空間
    const legendW = Math.min(180, Math.max(120, w * 0.32));
    const chartAreaW = w - legendW - 16;
    const cx = 16 + chartAreaW / 2;
    const cy = titleH + (h - titleH - 16) / 2 + 6;
    const radius = Math.max(8, Math.min(chartAreaW / 2, (h - titleH - 24) / 2) - 8);
    const innerR = radius * innerRatio;

    const total = values.reduce((a, b) => a + (b || 0), 0);
    const regions = [];
    let startAngle = -Math.PI / 2; // 從正上方開始

    if (total <= 0) {
      // 無資料：繪製灰色佔位圓
      ctx.fillStyle = COLOR.grid;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
    } else {
      values.forEach((val, i) => {
        const slice = (val / total) * Math.PI * 2;
        const endAngle = startAngle + slice;
        const color = getColor(i, data.colors);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radius, startAngle, endAngle);
        ctx.closePath();
        ctx.fill();
        // 分隔線
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();

        const percent = Math.round((val / total) * 100);
        regions.push({
          cx, cy, r: radius, innerR,
          startAngle, endAngle,
          label: labels[i] || '',
          value: val,
          color,
          percent,
        });
        startAngle = endAngle;
      });
    }

    // 環圈中心文字（總數或自訂）
    if (innerRatio > 0 && total > 0) {
      ctx.fillStyle = COLOR.textSecondary;
      ctx.font = FONT.axis;
      ctx.textAlign = 'center';
      const centerLabel = options.centerLabel || t('components.chart.total');
      ctx.fillText(centerLabel, cx, cy - 6);
      ctx.fillStyle = COLOR.text;
      ctx.font = '600 18px sans-serif';
      ctx.fillText(fmt(total), cx, cy + 14);
    }

    // 右側圖例
    const legendItems = labels.map((lb, i) => ({
      label: lb,
      color: getColor(i, data.colors),
      value: values[i],
      percent: total > 0 ? Math.round((values[i] / total) * 100) : 0,
    }));
    if (options.showLegend !== false) {
      drawLegendVertical(ctx, legendItems, w - legendW, titleH + 8, fmt);
    }

    // 命中測試（角度＋半徑）
    canvas._hitTest = (px, py) => {
      const dx = px - cx;
      const dy = py - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > radius || (innerRatio > 0 && dist < innerR)) return null;
      let angle = Math.atan2(dy, dx); // -PI..PI，0 在右側
      // 標準化到從 -PI/2 起始的範圍
      if (angle < -Math.PI / 2) angle += Math.PI * 2;
      for (const r of regions) {
        let s = r.startAngle;
        let e = r.endAngle;
        if (s < -Math.PI / 2) { s += Math.PI * 2; e += Math.PI * 2; }
        if (angle >= s && angle <= e) {
          return {
            html: `<div style="font-weight:600;">${escapeText(r.label)}</div>
              <div>${escapeText(t('components.chart.value'))}: ${fmt(r.value)}</div>
              <div>${escapeText(t('components.chart.percent'))}: ${r.percent}%</div>`,
            anchorX: px,
            anchorY: py,
          };
        }
      }
      return null;
    };
    attachHover(canvas);
  });
}

/**
 * 繪製圓餅圖。
 * @param {string} canvasId - Canvas 元素 ID
 * @param {Object} data - { labels:[], values:[], colors:[] }
 * @param {Object} [options] - { title, height, showLegend, valueFormatter }
 */
export function renderPie(canvasId, data = {}, options = {}) {
  renderPieCore(canvasId, data, options, 0);
}

/**
 * 繪製環圈圖。
 * @param {string} canvasId - Canvas 元素 ID
 * @param {Object} data - { labels:[], values:[], colors:[] }
 * @param {Object} [options] - { title, height, showLegend, valueFormatter, centerLabel }
 */
export function renderDonut(canvasId, data = {}, options = {}) {
  renderPieCore(canvasId, data, options, 0.55);
}

// ====================================================================
//  輔助函式
// ====================================================================
/** HEX 轉 rgba 字串 */
function hexToRgba(hex, alpha) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return hex;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** 簡易 HTML 跳脫（tooltip 內容用） */
function escapeText(str) {
  if (str == null) return '';
  return String(str).replace(/[&<>"]/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
  }[c]));
}

export default { renderBar, renderLine, renderPie, renderDonut };
