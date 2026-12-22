import { state } from '../state.js';
import { escapeHtml, formatNum } from '../utils.js';

export function renderHeader(handlers) {
  const el = document.getElementById('appHeader');
  if (!el || !state.workspace || !state.meta) return;

  const ws = state.workspace;
  const student = ws.student;
  const total = Number(ws.total_credits || 0);
  const cMax = Number(student.credit_max || 28);
  const cMin = Number(student.credit_min || 9);
  const pct = Math.min(100, (total / cMax) * 100);
  const isLow = total < cMin;
  const isHigh = total >= cMax - 2;
  const barColor = isLow ? 'bg-amber-500' : isHigh ? 'bg-rose-500' : 'bg-indigo-600';
  const statusText = isLow
    ? `低於下限 ${cMin}`
    : total >= cMax
      ? '已達上限'
      : '學分合規';
  const statusCls = isLow
    ? 'bg-amber-50 text-amber-800 border-amber-200'
    : total >= cMax
      ? 'bg-rose-50 text-rose-800 border-rose-200'
      : 'bg-emerald-50 text-emerald-700 border-emerald-200';

  const tel = state.telemetry || ws.telemetry || {};
  const profiles = state.meta.departments_profiles || [];
  const deptOptions = profiles
    .map(
      (p) =>
        `<option value="${escapeHtml(p.student_id)}" ${p.student_id === state.currentStudentId ? 'selected' : ''}>${escapeHtml(p.department_name)}（${p.total_required_credits} 學分）</option>`
    )
    .join('');

  const topTabs = [
    { id: 'workbench', label: '智慧選課工作台', icon: 'layout-dashboard', sub: '三合一' },
    { id: 'std702', label: '完整畢業審查', icon: 'clipboard-check', sub: 'STD702' },
    { id: 'compare', label: '痛點對比與壓測', icon: 'git-compare-arrows', sub: 'Before/After' },
  ];

  el.innerHTML = `
    <header class="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200 shadow-sm">
      <div class="max-w-[1600px] mx-auto px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2.5">
        <!-- Brand -->
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-sky-500 text-white flex items-center justify-center shadow-sm shrink-0">
            <i data-lucide="graduation-cap" class="w-5 h-5"></i>
          </div>
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <h1 class="text-sm sm:text-base font-bold text-slate-900 truncate">中國醫藥大學｜三合一智慧選課系統</h1>
              <span class="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-bold rounded bg-indigo-50 text-indigo-700 border border-indigo-200">前後端示範版</span>
            </div>
            <p class="text-[11px] text-slate-500 truncate">${escapeHtml(student.term)} 學期預選 · 整合 stu79 / courseinfo / STD702 · 去識別資料</p>
          </div>
        </div>

        <!-- Credit Gauge & Controls -->
        <div class="flex items-center gap-2 flex-wrap">
          <!-- Department Switcher -->
          <div class="flex items-center gap-1.5 bg-slate-100 rounded-lg px-2 py-1 border border-slate-200">
            <i data-lucide="building-2" class="w-3.5 h-3.5 text-slate-500"></i>
            <select id="deptProfileSelect" class="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer">
              ${deptOptions}
            </select>
          </div>

          <!-- Credit Gauge -->
          <div class="hidden md:flex items-center gap-2.5 bg-slate-50 rounded-lg px-2.5 py-1 border border-slate-200">
            <div class="w-28">
              <div class="flex items-center justify-between text-[11px] font-semibold">
                <span class="text-slate-600">已選學分</span>
                <span class="text-slate-900">${formatNum(total)} / ${formatNum(cMax)}</span>
              </div>
              <div class="h-1.5 bg-slate-200 rounded-full overflow-hidden mt-0.5">
                <div class="h-full rounded-full transition-all duration-300 ${barColor}" style="width:${pct}%"></div>
              </div>
            </div>
            <span class="px-1.5 py-0.5 rounded border text-[10px] font-bold ${statusCls}">${statusText}</span>
          </div>

          <!-- Telemetry pill -->
          <button id="btnOpenAuditModal" class="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 transition" title="查看讀寫分離遙測與 SQLite 交易稽核日誌">
            <span class="w-2 h-2 rounded-full bg-emerald-500 telemetry-dot"></span>
            <span>快取 <strong class="text-indigo-700">${tel.catalog_cache_hits ?? 0}</strong> / 交易 <strong class="text-emerald-700">${tel.oltp_writes ?? 0}</strong></span>
          </button>

          <button id="btnResetDemo" class="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-amber-50 hover:border-amber-300 hover:text-amber-800 text-[11px] font-semibold text-slate-700 transition" title="重置目前科系之示範資料">
            <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
            <span class="hidden sm:inline">重置示範</span>
          </button>

          <a href="/docs" target="_blank" class="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 transition" title="開啟 FastAPI Swagger API 文件">
            <i data-lucide="code-2" class="w-3.5 h-3.5"></i>
            <span class="hidden lg:inline">API 文件</span>
          </a>
        </div>
      </div>

      <!-- Top View Navigation -->
      <div class="border-t border-slate-100 bg-slate-50/80">
        <div class="max-w-[1600px] mx-auto px-3 sm:px-4 flex items-center gap-1 overflow-x-auto slim-scroll">
          ${topTabs
            .map((t) => {
              const active = state.activeTopTab === t.id;
              return `
                <button data-top-tab="${t.id}" class="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 transition whitespace-nowrap ${
                  active
                    ? 'border-indigo-600 text-indigo-700 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }">
                  <i data-lucide="${t.icon}" class="w-3.5 h-3.5"></i>
                  <span>${t.label}</span>
                  <span class="text-[10px] px-1.5 py-0.5 rounded-full ${
                    active ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-200/70 text-slate-600'
                  }">${t.sub}</span>
                </button>
              `;
            })
            .join('')}
          <div class="ml-auto hidden lg:flex items-center gap-3 text-[11px] text-slate-500 py-1 pr-1 whitespace-nowrap">
            <span>目前系所：<strong class="text-slate-800">${escapeHtml(student.college_name)} · ${escapeHtml(student.department_name)}</strong></span>
            <span>平均快取回應：<strong class="text-indigo-700">${tel.avg_cache_ms ?? 0} ms</strong></span>
          </div>
        </div>
      </div>
    </header>
  `;

  el.querySelector('#deptProfileSelect')?.addEventListener('change', (e) => {
    handlers.onSwitchStudent(e.target.value);
  });
  el.querySelector('#btnResetDemo')?.addEventListener('click', handlers.onResetDemo);
  el.querySelector('#btnOpenAuditModal')?.addEventListener('click', handlers.onOpenAudit);
  el.querySelectorAll('[data-top-tab]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onSwitchTopTab(btn.dataset.topTab));
  });
}
