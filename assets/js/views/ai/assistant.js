// ===== 本地 AI 維修助手（Ollama / qwen3.5:4b）=====
// 以右下角懸浮按鈕形式提供：
//   1. 自然語言聊天（設備維護領域助手）
//   2. 設備故障診斷（帶設備/備件上下文）
//   3. 工單智能填寫（依設備與症狀產出建議，回填表單）
// 所有推論經由 server.js 的 /api/ai/* 代理到本機 Ollama，避免跨埠 CORS。

import { api } from '../../core/apiClient.js';
import { t } from '../../core/i18n.js';
import { escapeHtml } from '../../core/utils.js';
import * as Toast from '../../components/toast.js';

const MODEL_DEFAULT = 'qwen3.5:4b';

let mounted = false;
let panelEl = null;
let fabEl = null;
let messagesEl = null;
let inputEl = null;
let modelSelEl = null;
let thinking = false;

const SYSTEM_PROMPT = `你是一個設備維護巡檢系統（EMI）的本地 AI 維修助手，部署於工廠現場，協助維修人員、技術員與主管。
你的能力：
1. 依據設備型號、故障現象、歷史維修紀錄，推測可能的故障原因與排查順序。
2. 建議所需備件（標註常見備件名稱）與工具、量測儀器。
3. 協助撰寫工單描述、維修報告、根因分析（RCA）。
4. 回答一般維修保養知識與 PM 排程建議。
規則：
- 使用與使用者相同的語言回答（繁體中文 / 簡體中文 / English / Tiếng Việt）。
- 不知道的具體料號要誠實說明，不要編造。
- 涉及安全時，先提醒斷電、上鎖掛牌（LOTO）、釋放殘壓等安全程序。
- 回答精簡、條列、可執行，避免冗長铺垫。`;

function loadModel() { try { return localStorage.getItem('emi_ai_model') || ''; } catch { return ''; } }
function saveModel(v) { try { localStorage.setItem('emi_ai_model', v || ''); } catch {} }

function getModel() {
  try { return (modelSelEl && modelSelEl.value.trim()) || loadModel() || MODEL_DEFAULT; }
  catch { return MODEL_DEFAULT; }
}

function pushMessage(role, content) {
  const wrap = document.createElement('div');
  wrap.className = 'emi-ai-msg ' + (role === 'user' ? 'emi-ai-msg-user' : 'emi-ai-msg-ai');
  const who = role === 'user' ? '🧑' : '🤖';
  wrap.innerHTML =
    `<div class="emi-ai-avatar">${who}</div>` +
    `<div class="emi-ai-bubble">${escapeHtml(content).replace(/\n/g, '<br>')}</div>`;
  messagesEl.appendChild(wrap);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function pushThinking() {
  const wrap = document.createElement('div');
  wrap.className = 'emi-ai-msg emi-ai-msg-ai';
  wrap.id = 'emi-ai-thinking';
  wrap.innerHTML =
    `<div class="emi-ai-avatar">🤖</div>` +
    `<div class="emi-ai-bubble emi-ai-thinking"><span></span><span></span><span></span></div>`;
  messagesEl.appendChild(wrap);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function removeThinking() {
  const el = document.getElementById('emi-ai-thinking');
  if (el) el.remove();
}

async function callChat(history) {
  const data = await api.post('/ai/chat', {
    model: getModel(),
    messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...history],
    options: { temperature: 0.3 },
  });
  return (data && data.message && data.message.content) || '';
}

async function sendUser(text) {
  if (thinking || !text.trim()) return;
  pushMessage('user', text.trim());
  thinking = true;
  pushThinking();
  try {
    // conversation() 已包含剛 push 進 DOM 的這則使用者訊息，無須重複附加
    const history = conversation();
    const reply = await callChat(history);
    removeThinking();
    if (reply) {
      pushMessage('ai', reply);
    } else {
      pushMessage('ai', t('ai.errorEmpty') || '（模型無回應，請稍後再試）');
    }
  } catch (e) {
    removeThinking();
    pushMessage('ai', '⚠️ ' + (e.message || 'AI 服務暫時無法連線'));
    Toast.show(t('ai.serviceUnavailable') || 'AI 服務暫時無法連線', 'error');
  } finally {
    thinking = false;
  }
}

// 取得目前對話（不含 system），用於組裝 history
function conversation() {
  // 我們直接從 DOM 還原簡易歷史（避免額外維護狀態）
  const msgs = [];
  messagesEl.querySelectorAll('.emi-ai-msg').forEach((el) => {
    if (el.id === 'emi-ai-thinking') return;
    const isUser = el.classList.contains('emi-ai-msg-user');
    const bubble = el.querySelector('.emi-ai-bubble');
    const text = bubble ? bubble.textContent : '';
    if (text) msgs.push({ role: isUser ? 'user' : 'assistant', content: text });
  });
  return msgs;
}

async function refreshModels() {
  try {
    const data = await api.get('/ai/models');
    const models = (data && data.models) || [];
    if (!modelSelEl) return;
    const dl = document.getElementById('emi-ai-model-list');
    if (dl) dl.innerHTML = models.map((m) => `<option value="${escapeHtml(m.name)}"></option>`).join('');
    const saved = loadModel();
    // 優先使用已儲存的自訂模型；否則選用預設模型（若已安裝）
    if (saved) modelSelEl.value = saved;
    else if (models.some((m) => m.name === MODEL_DEFAULT)) modelSelEl.value = MODEL_DEFAULT;
    else if (models[0]) modelSelEl.value = models[0].name;
  } catch {
    // Ollama 未啟動時靜默：顯示已儲存或預設值
    if (modelSelEl) modelSelEl.value = loadModel() || MODEL_DEFAULT;
  }
}

// 一鍵從 Ollama 拉取指定模型（經 server 代理 /api/ai/pull）
async function pullModel(name) {
  if (!name) return;
  try {
    Toast.show((t('ai.pulling') || '正在拉取模型') + ' ' + name + '…', 'info');
    await api.post('/ai/pull', { model: name });
    Toast.show((t('ai.pulled') || '模型已拉取') + '：' + name, 'success');
    await refreshModels();
    if (modelSelEl) { modelSelEl.value = name; saveModel(name); }
  } catch (e) {
    Toast.show('⚠️ ' + (e.message || '拉取失敗'), 'error');
  }
}

function openPanel() {
  if (!mounted) initAI();
  panelEl.style.display = 'flex';
  fabEl.style.display = 'none';
  refreshModels();
  setTimeout(() => inputEl && inputEl.focus(), 50);
}

function closePanel() {
  panelEl.style.display = 'none';
  fabEl.style.display = 'flex';
}

function buildPanel() {
  const root = document.createElement('div');
  root.id = 'emi-ai-root';
  root.innerHTML = `
    <button id="emi-ai-fab" title="AI 維修助手">🤖</button>
    <div id="emi-ai-panel" style="display:none;">
      <div class="emi-ai-head">
        <div class="emi-ai-title">🤖 ${t('ai.title') || 'AI 維修助手'}</div>
        <div class="emi-ai-head-right">
          <input list="emi-ai-model-list" id="emi-ai-model" class="emi-ai-model"
            placeholder="${t('ai.modelPlaceholder') || '模型（可自訂）'}"
            title="${t('ai.modelTitle') || '選擇或輸入自定義模型名稱'}" />
          <datalist id="emi-ai-model-list"></datalist>
          <button id="emi-ai-gear" class="emi-ai-x" title="${t('ai.settings') || '模型設定'}">⚙</button>
          <button id="emi-ai-close" class="emi-ai-x" title="關閉">×</button>
        </div>
      </div>
      <div id="emi-ai-settings" class="emi-ai-settings" style="display:none;">
        <span>${t('ai.customModel') || '自定義模型'}：</span>
        <input id="emi-ai-custom" class="emi-ai-custom" placeholder="如 qwen3.5:4b" />
        <button id="emi-ai-pull" class="emi-ai-pull">${t('ai.pull') || '拉取模型'}</button>
      </div>
      <div id="emi-ai-msgs" class="emi-ai-msgs"></div>
      <div class="emi-ai-chips">
        <button data-act="diag" class="emi-ai-chip">🔧 ${t('ai.chipDiagnose') || '故障診斷'}</button>
        <button data-act="wo" class="emi-ai-chip">📝 ${t('ai.chipWorkOrder') || '工單撰寫'}</button>
        <button data-act="kb" class="emi-ai-chip">💡 ${t('ai.chipKnowledge') || '維修知識'}</button>
      </div>
      <div class="emi-ai-input">
        <textarea id="emi-ai-text" rows="2" placeholder="${t('ai.inputPlaceholder') || '輸入問題，Enter 發送（Shift+Enter 換行）'}"></textarea>
        <button id="emi-ai-send" class="btn btn-primary">${t('ai.send') || '發送'}</button>
      </div>
    </div>
  `;
  document.body.appendChild(root);

  fabEl = document.getElementById('emi-ai-fab');
  panelEl = document.getElementById('emi-ai-panel');
  messagesEl = document.getElementById('emi-ai-msgs');
  inputEl = document.getElementById('emi-ai-text');
  modelSelEl = document.getElementById('emi-ai-model');

  fabEl.addEventListener('click', openPanel);
  document.getElementById('emi-ai-close').addEventListener('click', closePanel);

  // 自訂模型：齒輪展開設定列、變更持久化、一鍵拉取
  const customInputEl = document.getElementById('emi-ai-custom');
  document.getElementById('emi-ai-gear').addEventListener('click', () => {
    const s = document.getElementById('emi-ai-settings');
    s.style.display = s.style.display === 'none' ? 'block' : 'none';
    if (s.style.display === 'block' && customInputEl) customInputEl.value = modelSelEl.value;
  });
  document.getElementById('emi-ai-pull').addEventListener('click', () => {
    const name = (customInputEl && customInputEl.value.trim()) || (modelSelEl && modelSelEl.value.trim());
    pullModel(name);
  });
  modelSelEl.addEventListener('change', () => saveModel(modelSelEl.value.trim()));
  document.getElementById('emi-ai-send').addEventListener('click', () => {
    const v = inputEl.value; inputEl.value = ''; sendUser(v);
  });
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const v = inputEl.value; inputEl.value = ''; sendUser(v); }
  });

  document.querySelectorAll('.emi-ai-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.getAttribute('data-act');
      const templates = {
        diag: t('ai.tplDiagnose') || '請幫我診斷一台設備的故障：\n設備：\n症狀：\n已做的檢查：',
        wo: t('ai.tplWorkOrder') || '請依下列資訊幫我起草一張維修工單描述：\n設備：\n故障現象：',
        kb: t('ai.tplKnowledge') || '請說明一般設備預防保養（PM）的重點項目。',
      };
      inputEl.value = templates[act] || '';
      inputEl.focus();
    });
  });

  // 注入基礎樣式
  if (!document.getElementById('emi-ai-style')) {
    const st = document.createElement('style');
    st.id = 'emi-ai-style';
    st.textContent = `
      #emi-ai-fab{position:fixed;right:20px;bottom:20px;width:56px;height:56px;border-radius:50%;border:0;
        background:#2563eb;color:#fff;font-size:26px;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.3);z-index:9998;}
      #emi-ai-panel{position:fixed;right:20px;bottom:20px;width:380px;max-width:94vw;height:560px;max-height:86vh;
        background:var(--color-surface,#fff);color:var(--color-text,#111);border:1px solid rgba(0,0,0,.12);
        border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.28);flex-direction:column;overflow:hidden;z-index:9999;
        font:14px/1.5 system-ui,'Segoe UI',sans-serif;}
      .emi-ai-head{display:flex;align-items:center;justify-content:space-between;padding:10px 12px;
        background:#1f2937;color:#fff;}
      .emi-ai-title{font-weight:600;}
      .emi-ai-head-right{display:flex;align-items:center;gap:8px;}
      .emi-ai-model{font-size:12px;max-width:150px;padding:3px 6px;border:1px solid #475569;border-radius:8px;background:#334155;color:#fff;}
      .emi-ai-model::placeholder{color:#94a3b8;}
      .emi-ai-settings{display:flex;align-items:center;gap:6px;padding:8px 10px;background:#f1f5f9;font-size:12px;border-bottom:1px solid #e5e7eb;}
      .emi-ai-settings .emi-ai-custom{flex:1;min-width:0;padding:5px 8px;border:1px solid #cbd5e1;border-radius:8px;font:12px system-ui;}
      .emi-ai-pull{border:1px solid #2563eb;background:#2563eb;color:#fff;border-radius:8px;padding:5px 10px;font-size:12px;cursor:pointer;white-space:nowrap;}
      .emi-ai-pull:hover{background:#1d4ed8;}
      .emi-ai-x{border:0;background:transparent;color:#fff;font-size:20px;cursor:pointer;line-height:1;}
      .emi-ai-msgs{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:10px;background:#f8fafc;}
      .emi-ai-msg{display:flex;gap:8px;align-items:flex-start;}
      .emi-ai-msg-user{flex-direction:row-reverse;}
      .emi-ai-avatar{width:28px;height:28px;border-radius:50%;background:#e5e7eb;display:flex;
        align-items:center;justify-content:center;font-size:16px;flex:0 0 auto;}
      .emi-ai-bubble{max-width:80%;padding:8px 11px;border-radius:12px;white-space:normal;word-break:break-word;}
      .emi-ai-msg-ai .emi-ai-bubble{background:#fff;border:1px solid #e5e7eb;}
      .emi-ai-msg-user .emi-ai-bubble{background:#2563eb;color:#fff;}
      .emi-ai-thinking .emi-ai-bubble{display:flex;gap:4px;padding:12px;}
      .emi-ai-thinking span{width:7px;height:7px;border-radius:50%;background:#94a3b8;animation:emiAiBlink 1.2s infinite both;}
      .emi-ai-thinking span:nth-child(2){animation-delay:.2s;}
      .emi-ai-thinking span:nth-child(3){animation-delay:.4s;}
      @keyframes emiAiBlink{0%,80%,100%{opacity:.2;}40%{opacity:1;}}
      .emi-ai-chips{display:flex;gap:6px;padding:8px 10px 0;flex-wrap:wrap;}
      .emi-ai-chip{border:1px solid #cbd5e1;background:#fff;border-radius:999px;padding:4px 10px;font-size:12px;cursor:pointer;}
      .emi-ai-input{display:flex;gap:8px;padding:10px;border-top:1px solid #e5e7eb;}
      .emi-ai-input textarea{flex:1;resize:none;border:1px solid #cbd5e1;border-radius:10px;padding:8px;font:13px/1.4 system-ui;}
      .emi-ai-input .btn{padding:0 14px;}
      .btn-ai{border:1px solid #2563eb;background:#eff6ff;color:#1d4ed8;cursor:pointer;}
      .btn-ai:hover{background:#dbeafe;}
    `;
    document.head.appendChild(st);
  }

  mounted = true;
}

export function initAI() {
  if (mounted) return;
  buildPanel();
  window.emiAI = { open: openPanel, diagnose, suggestWorkOrder };
}

// ===== 上下文感知：設備故障診斷 =====
export async function diagnose(equipmentId, symptom) {
  openPanel();
  if (!equipmentId) {
    sendUser(t('ai.needEquipment') || '請先選擇設備，或在對話中描述設備型號與症狀。');
    return;
  }
  let eq = null, parts = [];
  try {
    eq = await api.get('/equipment/' + equipmentId);
    parts = await api.get('/parts').catch(() => []);
  } catch { /* ignore */ }

  const eqText = eq ? `設備名稱：${eq.name || ''}\n型號：${eq.model || ''}\n廠牌：${eq.manufacturer || ''}\n位置：${eq.location || ''}\n狀態：${eq.status || ''}` : '（無法取得設備資料）';
  const partNames = (parts || []).slice(0, 20).map((p) => `${p.name}(${p.code || ''})`).join('、');
  const prompt = `${eqText}\n\n現有備件庫參考（前 20 項）：${partNames || '（無）'}\n\n故障症狀/描述：${symptom || '（未提供，請詢問）'}\n\n請給出：1) 可能原因（依可能性排序）2) 排查步驟 3) 建議備件與工具 4) 安全注意事項。`;
  sendUser(prompt);
}

// ===== 工單智能填寫：依設備+症狀產出建議並回填表單 =====
export async function suggestWorkOrder({ equipmentId, symptom }) {
  openPanel();
  let eq = null, parts = [];
  try {
    if (equipmentId) eq = await api.get('/equipment/' + equipmentId);
    parts = await api.get('/parts').catch(() => []);
  } catch { /* ignore */ }

  const eqText = eq ? `設備：${eq.name || ''}（${eq.code || ''}），型號 ${eq.model || ''}，廠牌 ${eq.manufacturer || ''}` : '設備：（未指定）';
  const partNames = (parts || []).slice(0, 20).map((p) => p.name).join('、');
  const prompt =
`你是維修工單助理。請依下列資訊產出一張維修工單草稿，並嚴格用以下格式回覆（不要加額外說明）：
【建議故障類型】(從：機械故障/電氣故障/液壓異常/控制異常/溫度異常/振動異常/漏油/異音/外觀破損/安全裝置異常/其他 中擇一)
【建議嚴重程度】(low/medium/high/critical 擇一，並簡述理由)
【完整描述】(2-4 句，描述現象、影響、初步判斷)
【建議備件】(列出可能需要的備件名稱，參考庫存：${partNames || '無'})

${eqText}
症狀/報修內容：${symptom || '（請根據設備類型給出常見故障的示範描述）'}`;

  // 在面板中顯示並取得 AI 回覆
  pushMessage('user', '（工單智能填寫）' + (symptom || ''));
  thinking = true; pushThinking();
  try {
    const reply = await callChat([{ role: 'user', content: prompt }]);
    removeThinking();
    if (reply) {
      pushMessage('ai', reply);
      applyWorkOrderSuggestion(reply);
    }
  } catch (e) {
    removeThinking();
    pushMessage('ai', '⚠️ ' + (e.message || 'AI 服務暫時無法連線'));
  } finally { thinking = false; }
}

// 解析 AI 回覆並回填工單表單（若存在於頁面）
function applyWorkOrderSuggestion(reply) {
  const setVal = (id, val) => { const el = document.getElementById(id); if (el && val) { el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); } };
  const get = (label) => {
    const m = reply.match(new RegExp(`【${label}】([\\s\\S]*?)(?=【|$)`));
    return m ? m[1].trim() : '';
  };
  const fault = get('建議故障類型');
  const sev = get('建議嚴重程度');
  const desc = get('完整描述');
  const parts = get('建議備件');

  // 故障類型：嘗試在 select 中匹配
  if (fault) {
    const sel = document.getElementById('wo-faulttype');
    if (sel) {
      const opt = Array.from(sel.options).find((o) => o.value && fault.includes(o.value));
      if (opt) sel.value = opt.value;
    }
  }
  // 嚴重程度
  const sevKey = (sev.match(/critical|high|medium|low/i) || [])[0];
  if (sevKey) setVal('wo-severity', sevKey.toLowerCase());
  // 完整描述回填到 full desc；若原本 short desc 空，取前 40 字
  if (desc) {
    setVal('wo-fulldesc', desc);
    const sd = document.getElementById('wo-shortdesc');
    if (sd && !sd.value) setVal('wo-shortdesc', desc.slice(0, 40));
  }
  if (parts) {
    const fd = document.getElementById('wo-fulldesc');
    if (fd && fd.value) fd.value += '\n\n建議備件：' + parts;
    else if (fd) setVal('wo-fulldesc', '建議備件：' + parts);
  }
  Toast.show(t('ai.woFilled') || '已依 AI 建議回填工單（請確認後提交）', 'success');
}
