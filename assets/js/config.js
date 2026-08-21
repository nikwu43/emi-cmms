// ===== 前端運行配置 =====
// 設定後端 API 基礎網址。預設指向本地 :8000 的 Laravel API。
// 部署時請依實際環境修改 API_BASE_URL（或於 index.html 注入 window.APP_CONFIG）。
(function () {
  window.APP_CONFIG = window.APP_CONFIG || {};
  // 可透過 <script> 在 index.html 覆寫；此處提供預設值
  window.APP_CONFIG.API_BASE_URL =
    window.APP_CONFIG.API_BASE_URL || '/api';
  // 是否啟用後端 API（多人共用資料）。本版本各 model 皆透過 REST API 讀寫後端，
  // 故分享協作時請保持 true。設為 false 僅用於「無後端時檢視 UI 殼層」，
  // 不會注入本機示範資料、也不提供真正的離線資料存取。
  window.APP_CONFIG.API_MODE =
    window.APP_CONFIG.API_MODE !== undefined ? window.APP_CONFIG.API_MODE : true;

  // 地區預設：用於多站點部署（越南 / 中國 / 全球）。
  // 各站點實例可於 index.html 透過 window.APP_CONFIG.REGION 覆寫，
  // 無須分叉程式碼即可獨立設定語系與幣別（滿足中國資料主權：CN 實例自架於境內）。
  window.APP_CONFIG.REGION =
    window.APP_CONFIG.REGION !== undefined ? window.APP_CONFIG.REGION : 'GLOBAL';

  // 地區預設表（語系 / 幣別）。新增站點只需在此擴充。
  window.REGION_PRESETS = {
    GLOBAL: { locale: 'en', currency: 'USD', label: 'Global' },
    VN: { locale: 'vi', currency: 'VND', label: 'Vietnam' },
    CN: { locale: 'zh-CN', currency: 'CNY', label: 'China' },
  };
})();
