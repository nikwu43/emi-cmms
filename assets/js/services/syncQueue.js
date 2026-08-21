// ===== 離線寫入佇列 =====
// 職責：記錄離線寫入操作，為未來接後端預留同步機制。
// 目前無後端，佇列僅作日誌用途（實作計畫第 75、343、392 行）。
// 儲存位置：localStorage，鍵名 SYNC_QUEUE_KEY，內容為操作物件的 JSON 陣列。

// localStorage 中存放佇列的鍵名
const SYNC_QUEUE_KEY = 'emi_sync_queue';

/**
 * 讀取佇列（內部輔助）。
 * 解析失敗時回傳空陣列，避免影響主流程。
 * @returns {Array<Object>}
 */
function readQueue() {
  try {
    const raw = localStorage.getItem(SYNC_QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.error('[syncQueue] 讀取佇列失敗：', e);
    return [];
  }
}

/**
 * 寫入佇列（內部輔助）。
 * 寫入失敗時僅記錄錯誤，不中斷主流程。
 * @param {Array<Object>} queue - 完整的佇列陣列
 */
function writeQueue(queue) {
  try {
    localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(queue));
  } catch (e) {
    console.error('[syncQueue] 寫入佇列失敗：', e);
  }
}

/**
 * 將操作加入佇列尾端。
 * 自動補上唯一 id 與時間戳，方便日後追蹤與去重。
 * @param {Object} operation - 操作物件，可包含 action、data 等任意欄位
 * @returns {Object} 已加入佇列的操作（含補上的 id 與 timestamp）
 */
export function enqueue(operation) {
  const queue = readQueue();
  const item = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    ...operation,
  };
  queue.push(item);
  writeQueue(queue);
  return item;
}

/**
 * 取出並移除最舊的一筆操作（FIFO 先進先出）。
 * 供未來同步邏輯逐筆處理使用。
 * @returns {Object|null} 最舊的操作；佇列為空時回傳 null
 */
export function dequeue() {
  const queue = readQueue();
  if (queue.length === 0) return null;
  const oldest = queue.shift();
  writeQueue(queue);
  return oldest;
}

/**
 * 取得所有待同步操作（不移除）。
 * @returns {Array<Object>} 佇列中所有操作的副本
 */
export function getQueue() {
  return readQueue();
}

/**
 * 清空佇列。
 * 通常於同步完成或重置資料時呼叫。
 */
export function clearQueue() {
  writeQueue([]);
}

/**
 * 便利方法：記錄一筆操作日誌。
 * 將 action 與 data 封裝後加入佇列。
 * @param {string} action - 動作名稱（如 'equipment.create'、'workorder.transition'）
 * @param {*} data - 動作相關資料（任意型別）
 * @returns {Object} 已加入佇列的操作
 */
export function log(action, data) {
  return enqueue({ action, data });
}
