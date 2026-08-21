// ===== 全域事件匯流排 =====

const listeners = new Map();

/** 訂閱事件 */
export function on(event, handler) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(handler);
  return () => off(event, handler);
}

/** 取消訂閱 */
export function off(event, handler) {
  listeners.get(event)?.delete(handler);
}

/** 發出事件 */
export function emit(event, ...args) {
  listeners.get(event)?.forEach(fn => {
    try { fn(...args); } catch (e) { console.error(`Event handler error for "${event}":`, e); }
  });
}

// 預定義事件名稱
export const EVENTS = {
  AUTH_LOGIN: 'auth:login',
  AUTH_LOGOUT: 'auth:logout',
  NAVIGATE: 'navigate',
  EQUIPMENT_UPDATED: 'equipment:updated',
  WORKORDER_UPDATED: 'workorder:updated',
  RECORD_UPDATED: 'record:updated',
  PLAN_UPDATED: 'plan:updated',
  TOAST: 'toast',
  DATA_CHANGED: 'data:changed',
};
