// ===== 備份客戶端 =====
// 對應後端 /api/export 與 /api/import：匯出/匯入全部共用業務資料（不含使用者帳號）。
// 匯出結果為 { equipment:[...], standards:[...], inspection_plans:[...], ... }（snake_case 欄位）；
// 匯入時需包裝為 { data: <匯出物件> }。

import { api } from './apiClient.js';

/**
 * 匯出全部業務資料。
 * @returns {Promise<Object>} 後端回傳的資料物件
 */
export async function exportData() {
  return api.get('/export');
}

/**
 * 匯入備份：清空並以備份檔重建各表。
 * @param {Object} payload - 與 exportData() 回傳結構相同的物件
 * @returns {Promise<Object>}
 */
export async function importData(payload) {
  return api.post('/import', { data: payload });
}
