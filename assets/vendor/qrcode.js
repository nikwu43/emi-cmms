// ===== 緊湊 QR 碼生成器 (離線可用) =====
// 基於 QR Code 規範 (ISO/IEC 18004) 的精簡實作
// 支援 byte 模式、EC Level L、Version 1-10

// ---- GF(256) 伽羅瓦域算術 ----
const GF_EXP = new Array(512);
const GF_LOG = new Array(256);
(function initGF() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

// ---- Reed-Solomon 多項式 ----
function rsGenerator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    poly = polyMul(poly, [1, GF_EXP[i]]);
  }
  return poly;
}

function polyMul(a, b) {
  const r = new Array(a.length + b.length - 1).fill(0);
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++)
      r[i + j] ^= gfMul(a[i], b[j]);
  return r;
}

function polyMod(dividend, divisor) {
  const r = dividend.slice();
  while (r.length >= divisor.length && r.length > 0) {
    if (r[0] === 0) { r.shift(); continue; }
    const f = r[0];
    for (let i = 0; i < divisor.length; i++) {
      r[i] ^= gfMul(divisor[i], f);
    }
    r.shift();
  }
  return r;
}

function rsEncode(data, ecLen) {
  const gen = rsGenerator(ecLen);
  const padded = data.concat(new Array(ecLen).fill(0));
  const rem = polyMod(padded, gen);
  return rem.slice(0, ecLen);
}

// ---- RS Block 定義 (EC Level L) ----
const RS_BLOCKS_L = {
  1: [[1,19,7]], 2: [[1,16,10]], 3: [[1,26,15]], 4: [[1,18,20]],
  5: [[1,22,26]], 6: [[1,22,30]], 7: [[1,26,36]], 8: [[1,22,44]],
  9: [[1,30,54]], 10: [[1,28,64]],
};

// ---- 版本資訊 ----
const VERSION_DATA = {
  1:{size:21,totalCodewords:26,ecCodewords:7,dataCapacity:17},
  2:{size:25,totalCodewords:44,ecCodewords:10,dataCapacity:28},
  3:{size:29,totalCodewords:70,ecCodewords:15,dataCapacity:44},
  4:{size:33,totalCodewords:100,ecCodewords:20,dataCapacity:64},
  5:{size:37,totalCodewords:134,ecCodewords:26,dataCapacity:86},
  6:{size:41,totalCodewords:172,ecCodewords:30,dataCapacity:108},
  7:{size:45,totalCodewords:196,ecCodewords:36,dataCapacity:124},
  8:{size:49,totalCodewords:242,ecCodewords:44,dataCapacity:154},
  9:{size:53,totalCodewords:292,ecCodewords:54,dataCapacity:182},
  10:{size:57,totalCodewords:346,ecCodewords:64,dataCapacity:216},
};

function selectVersion(byteLen) {
  for (let v = 1; v <= 10; v++) {
    // byte mode: 4 bits mode + n bits length + 8*byteLen bits data
    const lenBits = v < 10 ? 8 : 16;
    const dataBits = 4 + lenBits + byteLen * 8;
    const dataBytes = Math.ceil(dataBits / 8);
    if (dataBytes <= VERSION_DATA[v].dataCapacity) return v;
  }
  return 10; // fallback
}

// ---- 位元緩衝區 ----
class BitBuffer {
  constructor() { this.bits = []; }
  put(num, len) {
    for (let i = len - 1; i >= 0; i--) this.bits.push((num >> i) & 1);
  }
  putBytes(bytes) {
    for (const b of bytes) this.put(b, 8);
  }
  get length() { return this.bits.length; }
  toBytes() {
    const bytes = [];
    for (let i = 0; i < this.bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8 && i + j < this.bits.length; j++) {
        b = (b << 1) | this.bits[i + j];
      }
      b <<= (8 - Math.min(8, this.bits.length - i));
      bytes.push(b);
    }
    return bytes;
  }
}

// ---- 矩陣建構 ----
function createMatrix(size) {
  const m = [];
  for (let i = 0; i < size; i++) m.push(new Array(size).fill(null));
  return m;
}

function placeFinder(m, r, c) {
  for (let dr = -1; dr <= 7; dr++) {
    for (let dc = -1; dc <= 7; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= m.length || cc >= m.length) continue;
      const isDark = (dr === 0 || dr === 6) && dc >= 0 && dc <= 6 ||
                     (dc === 0 || dc === 6) && dr >= 0 && dr <= 6 ||
                     (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4);
      m[rr][cc] = isDark;
    }
  }
}

function placeTiming(m) {
  const size = m.length;
  for (let i = 8; i < size - 8; i++) {
    if (m[6][i] === null) m[6][i] = i % 2 === 0;
    if (m[i][6] === null) m[i][6] = i % 2 === 0;
  }
}

const ALIGN_POS = {
  2:[6,18], 3:[6,22], 4:[6,26], 5:[6,30], 6:[6,34],
  7:[6,22,38], 8:[6,24,42], 9:[6,26,46], 10:[6,28,50],
};

function placeAlignment(m, version) {
  const pos = ALIGN_POS[version];
  if (!pos) return;
  for (let i = 0; i < pos.length; i++) {
    for (let j = 0; j < pos.length; j++) {
      const r = pos[i], c = pos[j];
      if (m[r][c] !== null) continue; // skip finder overlap
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const isDark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          m[r + dr][c + dc] = isDark;
        }
      }
    }
  }
}

function placeFormatInfo(m, maskPattern) {
  const size = m.length;
  // EC Level L = 01
  const format = ((0b01 << 3) | maskPattern);
  // BCH encode
  let bch = format << 10;
  let g = 0b10100110111;
  for (let i = 14; i >= 10; i--) {
    if ((bch >> i) & 1) bch ^= g << (i - 10);
  }
  const bits = ((format << 10) | bch) ^ 0b101010000010010;
  // Place bits
  for (let i = 0; i < 15; i++) {
    const bit = (bits >> i) & 1;
    // Around top-left
    if (i < 6) m[8][i] = bit;
    else if (i < 8) m[8][i + 1] = bit;
    else if (i === 8) m[7][8] = bit;
    else m[14 - i][8] = bit;
    // Around top-right & bottom-left
    if (i < 8) m[size - 1 - i][8] = bit;
    else m[8][size - 15 + i] = bit;
  }
  m[size - 8][8] = true; // dark module
}

function placeData(m, dataBytes) {
  const size = m.length;
  let bitIdx = 0;
  const bits = [];
  for (const b of dataBytes) {
    for (let i = 7; i >= 0; i--) bits.push((b >> i) & 1);
  }
  let dir = -1; // upward
  let col = size - 1;
  let row = size - 1;
  while (col > 0) {
    if (col === 6) col--; // skip timing column
    for (let i = 0; i < size; i++) {
      const r = dir < 0 ? size - 1 - i : i;
      if (m[r][col] === null) {
        m[r][col] = bitIdx < bits.length ? bits[bitIdx] === 1 : false;
        bitIdx++;
      }
      if (m[r][col - 1] === null) {
        m[r][col - 1] = bitIdx < bits.length ? bits[bitIdx] === 1 : false;
        bitIdx++;
      }
    }
    dir = -dir;
    col -= 2;
  }
}

// ---- 遮罩 ----
const MASK_FNS = [
  (r, c) => (r + c) % 2 === 0,
  (r, c) => r % 2 === 0,
  (r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2 + (r * c) % 3) === 0,
  (r, c) => ((r * c) % 2 + (r * c) % 3) % 2 === 0,
  (r, c) => ((r + c) % 2 + (r * c) % 3) % 2 === 0,
];

function applyMask(m, maskPattern) {
  const size = m.length;
  const fn = MASK_FNS[maskPattern];
  const result = m.map(row => row.slice());
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      // Don't mask function patterns (finder, timing, alignment, format)
      if (isFunctionPattern(r, c, size)) continue;
      if (fn(r, c)) result[r][c] = !result[r][c];
    }
  }
  return result;
}

function isFunctionPattern(r, c, size) {
  // Finder patterns + separators
  if (r < 9 && c < 9) return true;
  if (r < 9 && c >= size - 8) return true;
  if (r >= size - 8 && c < 9) return true;
  // Timing patterns
  if (r === 6 || c === 6) return true;
  return false;
}

function evaluateMask(m) {
  const size = m.length;
  let penalty = 0;
  // Rule 1: consecutive same color
  for (let r = 0; r < size; r++) {
    let count = 1;
    for (let c = 1; c < size; c++) {
      if (m[r][c] === m[r][c - 1]) { count++; if (count === 5) penalty += 3; else if (count > 5) penalty++; }
      else count = 1;
    }
  }
  for (let c = 0; c < size; c++) {
    let count = 1;
    for (let r = 1; r < size; r++) {
      if (m[r][c] === m[r - 1][c]) { count++; if (count === 5) penalty += 3; else if (count > 5) penalty++; }
      else count = 1;
    }
  }
  return penalty;
}

// ---- 主函式 ----
export function generateQRMatrix(text) {
  const bytes = new TextEncoder().encode(text);
  const version = selectVersion(bytes.length);
  const vInfo = VERSION_DATA[version];
  const size = vInfo.size;

  // Encode data
  const bb = new BitBuffer();
  bb.put(0b0100, 4); // byte mode
  const lenBits = version < 10 ? 8 : 16;
  bb.put(bytes.length, lenBits);
  bb.putBytes(Array.from(bytes));
  // Add terminator
  const remaining = (vInfo.dataCapacity * 8) - bb.length;
  bb.put(0, Math.min(4, remaining));
  // Pad to byte boundary
  while (bb.length % 8 !== 0) bb.bits.push(0);
  // Pad bytes
  const padBytes = [0xEC, 0x11];
  let pi = 0;
  while (bb.length < vInfo.dataCapacity * 8) {
    bb.put(padBytes[pi % 2], 8);
    pi++;
  }
  const dataCodewords = bb.toBytes();

  // Error correction
  const ecLen = vInfo.ecCodewords;
  const ecCodewords = rsEncode(dataCodewords, ecLen);
  const finalData = dataCodewords.concat(ecCodewords);

  // Build matrix
  const matrix = createMatrix(size);
  placeFinder(matrix, 0, 0);
  placeFinder(matrix, 0, size - 7);
  placeFinder(matrix, size - 7, 0);
  placeTiming(matrix);
  placeAlignment(matrix, version);
  placeData(matrix, finalData);

  // Try all masks, pick best
  let bestMask = 0;
  let bestPenalty = Infinity;
  for (let m = 0; m < 8; m++) {
    const masked = applyMask(matrix, m);
    placeFormatInfo(masked, m);
    const penalty = evaluateMask(masked);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = m;
    }
  }

  const finalMatrix = applyMask(matrix, bestMask);
  placeFormatInfo(finalMatrix, bestMask);
  return finalMatrix;
}

export function renderQRToCanvas(canvas, text, options = {}) {
  const matrix = generateQRMatrix(text);
  const size = matrix.length;
  const cellSize = options.cellSize || 4;
  const margin = options.margin || 4;
  const totalSize = (size + margin * 2) * cellSize;
  canvas.width = totalSize;
  canvas.height = totalSize;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, totalSize, totalSize);
  ctx.fillStyle = options.color || '#000000';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (matrix[r][c]) {
        ctx.fillRect((c + margin) * cellSize, (r + margin) * cellSize, cellSize, cellSize);
      }
    }
  }
}
