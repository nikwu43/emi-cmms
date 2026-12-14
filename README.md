EMI CMMS — 設備維護巡檢系統

一套以「純 Node.js 後端 + Vanilla JS 前端」打造的設備維護巡檢網站（CMMS，Computerized Maintenance Management System），**零 npm 依賴、免 build、單檔後端即可運行**。支援 Bearer Token 授權與 RBAC 角色權限、PWA 離線殼層、QR 掃碼巡檢、本地 Ollama AI 維修助手，並內建繁中／簡中／英文／越南文四種語系，適合跨廠區（如越南／中國）多站點部署。

## 功能總覽

| 模組 | 說明 |
|------|------|
| 儀表板 | 設備狀態、待辦任務、SLA 逾期警示與營運洞察總覽 |
| 設備台帳 | 設備資料、型號、廠區位置、技術參數、狀態（正常／警示／故障／維修中） |
| 巡檢管理 | 巡檢計畫排程（每日／每週／每月自動生成任務）、巡檢任務、歷史記錄 |
| QR 掃碼巡檢 | 為設備生成 QR Code，現場掃碼即可帶出設備與檢查標準 |
| 檢查標準 | 布林／數值（含上下限）／列舉三類標準模板，可綁定設備 |
| 工單管理 | 故障報修 → 派工 → 維修 → 結案，依嚴重程度計算 SLA 時限（critical 4h／high 8h／medium 24h／low 72h） |
| 維護與外修 | 定期保養記錄、外部送修追蹤、維護封存 |
| 備件庫存 | 倉庫、備件、出入庫交易紀錄 |
| 請購與採購 | 請購單（需主管／管理員審核）→ 採購單流程 |
| 報表分析 | 總覽、設備報表、故障率、可靠度（MTBF 等）統計圖表 |
| 系統設定 | 使用者管理、KPI 設定、標籤、檢查標準、資料備份／匯入匯出 |
| AI 維修助手 | 右下角懸浮對話：自然語言問答、設備故障診斷、工單智能填寫（經後端代理至本地 Ollama） |
| PWA | Service Worker 離線殼層、可安裝至手機桌面、拍照上傳、離線同步佇列 |

## 技術架構

- **後端**：`server.js` 單檔，僅使用 Node.js 內建模組（`http` / `fs` / `crypto`），零 npm 依賴
  - 靜態檔案服務 + REST API
  - 資料持久化：JSON 檔（`data.json`），可透過 `DATA_DIR` 指向掛載的持久卷
  - 認證：員工編號 + 密碼登入，簽發 Bearer Token；所有非公開路由強制驗證
  - RBAC：`inspector`（巡檢員）／`technician`（技術員）／`supervisor`（主管）／`admin`（管理員）
- **前端**：Vanilla JS SPA（Hash Router），模組化拆分 models / views / components / services / i18n
  - IndexedDB 快取 + localStorage 同步佇列（離線場景）
  - 多語系：`zh-TW` / `zh-CN` / `en` / `vi`，可依站點透過 `window.APP_CONFIG.REGION` 切換語系與幣別
- **AI**：後端將 `/api/ai/*` 代理至本機 [Ollama](https://ollama.com)，預設模型 `qwen3.5:4b`，避免跨埠 CORS

## 快速開始

需求：Node.js ≥ 18（無需 `npm install`）

```bash
node server.js
# 開啟 http://localhost:8000
```

首次啟動會自動 seed 示範資料（設備、檢查標準、巡檢計畫、工單等）。種子帳號首次登入後會強制修改密碼。

### 環境變數

| 變數 | 預設值 | 說明 |
|------|--------|------|
| `PORT` | `8000` | 服務埠；PaaS 平台會自動注入 |
| `DATA_DIR` | 程式同目錄 | 資料檔所在目錄；部署時請指向持久卷（如 `/data`） |
| `OLLAMA_BASE` | `http://127.0.0.1:11434` | Ollama 服務位址（可指向遠端 GPU 機） |
| `OLLAMA_MODEL` | `qwen3.5:4b` | AI 助手預設模型 |

## 部署

### Docker

```bash
docker build -t emi-cmms .
docker run -p 3000:3000 -v emi-data:/data emi-cmms
```

映像檔基於 `node:18-alpine`，內建 `/api/health` 健康檢查。

### Railway

已附 `railway.json`（Dockerfile 建置、healthcheck `/api/health`、失敗自動重啟），直接連結 Repo 即可部署。

### Render

已附 `render.yaml`。**注意**：Render 免費層不支援持久磁碟，容器重啟或重新部署時 `/data` 會被清空、系統自動重新 seed（僅適合 demo／試用）。需資料持久化請升級至 starter 並掛載 disk，或改用 Fly.io／自架。

## 預設帳號

系統內建四種角色各一個種子帳號（員工編號與初始密碼見 `server.js` 的 `seedData()`，首次登入強制改密）：

| 角色 | 員工編號 | 權限說明 |
|------|----------|----------|
| 巡檢員 inspector | `INS001` | 執行巡檢、報修 |
| 技術員 technician | `TEC001` | 巡檢、維修工單 |
| 主管 supervisor | `SUP001` | 審核請購、管理巡檢 |
| 管理員 admin | `ADM001` | 使用者管理、全系統設定 |

## API 總覽

所有 API 以 `/api` 為前綴，除登入與健康檢查外均需 `Authorization: Bearer <token>`。

| 端點 | 方法 | 說明 |
|------|------|------|
| `/api/health` | GET | 健康檢查（公開） |
| `/api/login` | POST | 員工編號 + 密碼登入，取得 token |
| `/api/change-password` | POST | 變更密碼（需登入） |
| `/api/logout` | POST | 登出並撤銷 token |
| `/api/equipment` | CRUD | 設備台帳 |
| `/api/users` | CRUD | 使用者管理（僅 admin） |
| `/api/standards` | CRUD | 檢查標準 |
| `/api/inspection-plans` | CRUD | 巡檢計畫 |
| `/api/inspection-records` | CRUD | 巡檢記錄 |
| `/api/workorders` | CRUD | 維修工單 |
| `/api/maintenances` | CRUD | 保養／維護記錄 |
| `/api/fault-types` | GET | 故障類型清單 |
| `/api/warehouses`、`/api/parts`、`/api/stock-transactions` | CRUD | 倉庫／備件／出入庫 |
| `/api/purchase-requests` | CRUD | 請購單（審核需 supervisor／admin） |
| `/api/purchase-orders` | CRUD | 採購單 |
| `/api/external-repairs` | CRUD | 外修記錄 |
| `/api/export`、`/api/import` | GET/POST | 資料備份匯出／匯入 |
| `/api/ai/*` | GET/POST | 代理至 Ollama（`/api/tags`、`/api/chat`） |

## 安全注意事項

- 密碼以自訂 `simpleHash`（非加鹽雜湊）儲存，token 明文存於 `data.json`，**適合內網／示範場景**；正式對外服務前建議改用 bcrypt 等加鹽雜湊與安全 token 儲存。
- `POST /api/login-by-role` 為「免密碼按角色登入」的開發／展示便利端點，會直接簽發 token，**上線前請移除或停用**。
- 種子帳號密碼寫於原始碼中，首次登入會強制修改；正式環境請確認所有種子帳號均已改密或停用。

## 專案結構

```
├── server.js              # 單檔後端：靜態服務 + REST API + Ollama 代理
├── index.html             # SPA 入口
├── sw.js                  # Service Worker（PWA 離線殼層）
├── manifest.webmanifest   # PWA 設定
├── cleanup.html           # 清除站點資料工具頁
├── Dockerfile / railway.json / render.yaml
└── assets/
    ├── css/               # tokens / base / components / pages / mobile
    ├── js/
    │   ├── core/          # router、apiClient、auth、db(IndexedDB)、i18n、store…
    │   ├── models/        # equipment、workOrder、inspectionPlan… 領域模型
    │   ├── views/         # dashboard、equipment、inspection、workorders、reports…
    │   ├── components/    # table、modal、chart、qrCanvas、photoCapture…
    │   ├── services/      # scheduler（排程）、slaService、reportService、syncQueue
    │   ├── i18n/          # zh-TW / zh-CN / en / vi
    │   └── seed/          # 示範資料
    └── icons/
```## 授權

Private 專案，未另行授權。
