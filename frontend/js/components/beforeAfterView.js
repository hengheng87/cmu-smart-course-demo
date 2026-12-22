import { state } from '../state.js';
import { escapeHtml } from '../utils.js';

const COMPARISONS = [
  {
    id: 'postback',
    system: 'stu79 選課系統',
    title: '取消整頁 PostBack，實現毫秒級篩選',
    before: '每次切換星期、節次、校區、系所或勾選核取方塊，都會觸發 ASP.NET __doPostBack 整頁重新整理，無法一次設完條件。',
    after: '前端無刷新即時送出唯讀快取查詢，搭配條件晶片與清除重填按鈕，平均回應 < 1 ms。',
    ctaLabel: '前往體驗搜尋',
    preset: { topTab: 'workbench', search: 'EMI', showAdvanced: true },
  },
  {
    id: 'merged',
    system: 'stu79 選課系統',
    title: '合併重複拆列的整合課程（4 列 → 1 列）',
    before: '「心血管系統模組 (01U001172/AB)」與「神經系統模組 (01U001173/AB)」在可選清單中各被拆成 4 列重複顯示，每列都有獨立 + 號。',
    after: '自動合併為單一卡片並標註「已合併原系統 4 列」，同時將課表同格 8 門模組課摺疊為可點擊展開之徽章。',
    ctaLabel: '查看合併模組課',
    preset: { topTab: 'workbench', search: '整合課程', rightTab: 'timetable' },
  },
  {
    id: 'empty_state',
    system: 'stu79 選課系統',
    title: '消除空白零回饋與文案矛盾',
    before: '在課號欄輸入中文課名「生理學」、或只選星期未選節次、或篩選 0 筆時，直接整片空白無任何提示；標榜「不分系所」卻仍套用系所 AND 過濾。',
    after: '單一輸入框同時支援課號、課名、教師、教室、關鍵字模糊比對；查無結果時顯示明確引導與一鍵重設。',
    ctaLabel: '體驗中文搜尋',
    preset: { topTab: 'workbench', search: '生理學' },
  },
  {
    id: 'cross_college',
    system: 'STD702 + courseinfo',
    title: '跨學院通識與五大核心防重複防呆',
    before: '學生必須自己記住本院通識不能計入跨學院門檻，也得自行比對是否重複修到同一類核心通識。',
    after: '後端依目前學生所屬學院動態判定！同一門「藥物探索與現代生技（藥學院）」，對醫學系為跨學院，切換成藥學系立刻轉為本院警告。',
    ctaLabel: '查看醫學院防呆課',
    preset: { topTab: 'workbench', search: '醫學院通識' },
  },
  {
    id: 'emi_hidden',
    system: 'STD702 畢業審查',
    title: '揭露 STD702 未細拆的 7 大易漏修門檻',
    before: 'STD702 將通識籠統併為 21/24 學分，未獨立列出 EMI 4 學分與五大核心至少 3 類，學生極易大四才發現漏修。',
    after: '左欄常駐 7 大門檻三層進度條（已修／預選／懸停試算），點擊任一卡片直接篩出可補強的課程。',
    ctaLabel: '點選補強 EMI',
    preset: { topTab: 'workbench', gradKey: 'emi' },
  },
  {
    id: 'exam_18w',
    system: 'courseinfo V3.0',
    title: '整合 18 週課程進度、撞考熱度與 .ics 匯出',
    before: '想查期中／期末／區塊考週次必須另開公開課程查詢系統逐門搜尋，無法即時發現某週撞考 6 科。',
    after: '右側內建 18 週考試熱度總覽，點選週次可一鍵篩選「避開該週考試」的選修課，並支援匯出 RFC 5545 .ics 行事曆。',
    ctaLabel: '查看 18 週撞考熱度',
    preset: { topTab: 'workbench', rightTab: 'exams' },
  },
  {
    id: 'ge_reassign',
    system: 'STD702 畢業審查',
    title: '通識領域歸屬切換（What-If）與多系所擴充',
    before: '修改 STD702 表格 1 的通識領域歸屬（0022–0042）後無法即時預覽對畢業門檻的影響，也缺乏系所規則抽離。',
    after: '完整重現 22 項總表與 4 張表，歸屬下拉切換即刻顯示試算差異並持久化至 SQLite；醫學／牙醫／藥學三系一鍵切換。',
    ctaLabel: '開啟 STD702 試算',
    preset: { topTab: 'std702' },
  },
];

export function renderBeforeAfterView(handlers) {
  const el = document.getElementById('viewCompare');
  if (!el) return;

  const tel = state.architectureMetrics?.telemetry || state.telemetry || {};
  const burst = state.burstResult;

  el.innerHTML = `
    <div class="space-y-4">
      <!-- Architecture Decoupling Hero + Live Burst Test -->
      <div class="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white rounded-2xl p-6 shadow-md">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div class="max-w-2xl">
            <span class="inline-block px-2.5 py-0.5 rounded-full bg-indigo-500/30 border border-indigo-400/40 text-indigo-100 text-[11px] font-semibold mb-2">
              給教務處與計中的後端架構說服方案
            </span>
            <h2 class="text-xl sm:text-2xl font-extrabold leading-tight">「體驗整合、後端讀寫分離」架構即時驗證</h2>
            <p class="text-sm text-slate-300 mt-2 leading-relaxed">
              原系統將三套功能拆開是為了保護搶課尖峰的 OLTP 主資料庫。本示範系統證明：將課程查詢與 18 週進度交由唯讀快取層（Redis / CDN）供應，僅加退選交易寫入 SQLite/DB，即可達成<strong>零資料庫負擔的整合體驗</strong>。
            </p>
          </div>
          <div class="flex flex-col items-end gap-2">
            <button id="btnRunBurst" ${state.isBurstRunning ? 'disabled' : ''} class="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs shadow-lg transition flex items-center gap-2 disabled:opacity-60">
              <i data-lucide="zap" class="w-4 h-4"></i>
              <span>${state.isBurstRunning ? '壓測執行中...' : '模擬 50 次高併發查課壓測'}</span>
            </button>
            <button id="btnRefreshMetrics" class="text-[11px] text-indigo-200 hover:text-white underline">重新整理即時遙測</button>
          </div>
        </div>

        <!-- Live Counters -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
          <div class="rounded-xl bg-white/10 border border-white/10 p-3.5">
            <div class="text-[11px] text-indigo-200">唯讀快取命中（Read Cache Hits）</div>
            <div class="text-2xl font-extrabold mt-1">${tel.catalog_cache_hits ?? 0}</div>
            <div class="text-[11px] text-emerald-300 mt-0.5">平均耗時 ${tel.avg_cache_ms ?? 0} ms</div>
          </div>
          <div class="rounded-xl bg-white/10 border border-white/10 p-3.5">
            <div class="text-[11px] text-indigo-200">OLTP 交易寫入（SQLite Writes）</div>
            <div class="text-2xl font-extrabold mt-1">${tel.oltp_writes ?? 0}</div>
            <div class="text-[11px] text-sky-300 mt-0.5">僅加退選／歸屬儲存寫入</div>
          </div>
          <div class="rounded-xl bg-white/10 border border-white/10 p-3.5">
            <div class="text-[11px] text-indigo-200">OLTP 違規攔截（衝堂／上限）</div>
            <div class="text-2xl font-extrabold mt-1">${tel.oltp_conflicts_blocked ?? 0}</div>
            <div class="text-[11px] text-amber-300 mt-0.5">HTTP 409 原子交易回滾</div>
          </div>
          <div class="rounded-xl bg-white/10 border border-white/10 p-3.5">
            <div class="text-[11px] text-indigo-200">讀寫隔離比例</div>
            <div class="text-2xl font-extrabold mt-1">${tel.cache_isolation_ratio ?? 100}%</div>
            <div class="text-[11px] text-slate-300 mt-0.5">查課流量完全不打交易主庫</div>
          </div>
        </div>

        ${
          burst
            ? `
          <div class="mt-4 rounded-xl bg-emerald-500/15 border border-emerald-400/40 p-3.5 text-xs text-emerald-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong>✓ 最新壓測結果：</strong>${escapeHtml(burst.conclusion)}
              <span class="ml-2 text-emerald-200">（平均 ${burst.avg_ms_per_request} ms / 次，共掃描 ${burst.total_rows_scanned} 筆，快取命中 +${burst.cache_hits_delta}，交易庫寫入 <strong class="text-white">+${burst.oltp_writes_delta}</strong>）</span>
            </div>
          </div>
        `
            : ''
        }

        <!-- Architecture Diagram -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3 mt-5 text-xs">
          <div class="rounded-xl bg-white/5 border border-white/10 p-3">
            <div class="font-bold text-indigo-200 mb-1">① 瀏覽器端（SPA）</div>
            <p class="text-slate-300 text-[11px] leading-relaxed">登入時讀取一次 STD702 摘要。懸停試算進度條、衝堂預覽、撞考熱度皆在瀏覽器端 0ms 完成。</p>
          </div>
          <div class="rounded-xl bg-sky-500/10 border border-sky-400/30 p-3">
            <div class="font-bold text-sky-200 mb-1">② 唯讀快取層（Catalog Cache）</div>
            <p class="text-slate-300 text-[11px] leading-relaxed">課程清單、EMI/UCAN 標籤、18 週進度與系所規則常駐記憶體（模擬 Redis/CDN），扛下所有高併發模糊搜尋。</p>
          </div>
          <div class="rounded-xl bg-emerald-500/10 border border-emerald-400/30 p-3">
            <div class="font-bold text-emerald-200 mb-1">③ 獨立交易層（OLTP SQLite WAL）</div>
            <p class="text-slate-300 text-[11px] leading-relaxed">以 BEGIN IMMEDIATE 鎖定名額並執行衝堂／學分上限檢查，確保併發搶課不超賣並寫入稽核日誌。</p>
          </div>
        </div>
      </div>

      <!-- 7 Before / After Cards -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        ${COMPARISONS.map(
          (item, idx) => `
          <div class="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-col gap-3">
            <div class="flex items-start justify-between gap-2">
              <div>
                <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">痛點 ${idx + 1} · ${escapeHtml(item.system)}</span>
                <h3 class="text-sm font-bold text-slate-900 mt-1">${escapeHtml(item.title)}</h3>
              </div>
              <button data-demo-preset="${item.id}" class="shrink-0 px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-semibold transition">
                ${escapeHtml(item.ctaLabel)} →
              </button>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px] flex-1">
              <div class="rounded-xl bg-rose-50/70 border border-rose-200 p-2.5">
                <div class="font-bold text-rose-700 mb-1">✕ Before（原系統痛點）</div>
                <p class="text-slate-700 leading-relaxed">${escapeHtml(item.before)}</p>
              </div>
              <div class="rounded-xl bg-emerald-50/70 border border-emerald-200 p-2.5">
                <div class="font-bold text-emerald-700 mb-1">✓ After（本系統解法）</div>
                <p class="text-slate-700 leading-relaxed">${escapeHtml(item.after)}</p>
              </div>
            </div>
          </div>
        `
        ).join('')}
      </div>
    </div>
  `;

  el.querySelector('#btnRunBurst')?.addEventListener('click', handlers.onRunBurst);
  el.querySelector('#btnRefreshMetrics')?.addEventListener('click', handlers.onRefreshMetrics);
  el.querySelectorAll('[data-demo-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = COMPARISONS.find((c) => c.id === btn.dataset.demoPreset);
      if (item) handlers.onApplyPreset(item.preset);
    });
  });
}
