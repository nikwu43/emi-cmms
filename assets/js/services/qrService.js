// ===== QR 服務（Token 編解碼 + 掃碼解析）=====
// 職責：將設備識別資訊編碼為 QR 內容字串，並解析掃碼或手動輸入的文字。
// 設計依據：實作計畫第 386 行 — QR 內容編碼為 {app:'emi', t:'eq', id:'<equipmentId>'}，
//           掃碼服務解析後路由到對應流程；亦支援純設備編號輸入（無相機時）。

/**
 * 應用識別碼，用於判斷 QR 內容是否屬於本系統。
 */
const APP_ID = 'emi';

/**
 * 將設備 ID 編碼為 QR Token 字串。
 * 格式：{app:'emi',t:'eq',id:'<equipmentId>'}
 * @param {string} equipmentId - 設備 ID
 * @returns {string} 可寫入 QR 圖片的內容字串
 */
export function encodeQrToken(equipmentId) {
  return JSON.stringify({ app: APP_ID, t: 'eq', id: equipmentId });
}

/**
 * 解析 QR Token 字串。
 * 僅接受本系統（app === 'emi'）且具備 type、id 兩欄位的 Token。
 * @param {string} text - 掃碼取得的文字
 * @returns {{type:string, id:string}|null} 解析結果；若格式不符或非本系統則回傳 null
 */
export function decodeQrToken(text) {
  if (!text || typeof text !== 'string') return null;
  try {
    const obj = JSON.parse(text);
    // 驗證是否為本應用的 Token
    if (!obj || obj.app !== APP_ID) return null;
    if (!obj.t || !obj.id) return null;
    return { type: obj.t, id: obj.id };
  } catch (e) {
    // 非 JSON 格式，視為無效 Token
    return null;
  }
}

/**
 * 將設備編號編碼為可供手動輸入的字串。
 * 目前直接回傳原始編號，保留此函式以利未來擴充前綴或校驗碼。
 * @param {string} code - 設備編號（如 EQ-A0-001）
 * @returns {string} 手動輸入用的字串
 */
export function encodeEquipmentCode(code) {
  return String(code || '');
}

/**
 * 解析使用者輸入的文字（掃碼或手動鍵入）。
 * 流程：先嘗試以 QR Token 解析；若失敗則視為設備編號。
 * @param {string} text - 輸入文字
 * @returns {{type:'qr', equipmentId:string}|{type:'code', code:string}|null}
 *   - type 為 'qr' 時，equipmentId 為 QR Token 解出的設備 ID
 *   - type 為 'code' 時，code 為原始輸入的設備編號字串
 *   - 空字串或無法判定時回傳 null
 */
export function parseInput(text) {
  const trimmed = (text || '').trim();
  if (!trimmed) return null;

  // 1. 先嘗試解析為 QR Token
  const token = decodeQrToken(trimmed);
  if (token && token.type === 'eq') {
    return { type: 'qr', equipmentId: token.id };
  }

  // 2. 否則視為設備編號（供無相機時手動輸入）
  return { type: 'code', code: encodeEquipmentCode(trimmed) };
}
