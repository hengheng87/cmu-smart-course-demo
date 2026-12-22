import { state } from '../state.js';
import { computeHoverProgress, escapeHtml, formatNum } from '../utils.js';

export function renderGradSidebar(handlers) {
  const el = document.getElementById('panelGrad');
  if (!el || !state.workspace) return;

  const ws = state.workspace;
  const rules = ws.hidden_rules || [];
  const hovered = state.hoveredCourseId
    ? state.catalogCourses.find((c) => c.id === state.hoveredCourseId) || null
    : null;
  const progress = computeHoverProgress(ws, hovered);
  const coreCats = state.meta?.core_categories || ['語文類', '人文藝術類', '社會科學類', '自然科學類', '運動知能類'];

  const doneCount = rules.filter((r) => {
    const p = progress[r.key] || { prior: 0, planned: 0 };
    return p.prior + p.planned >= r.target;
  }).length;

  const cardsHtml = rules
    .map((rule) => {
      const p = progress[rule.key] || { prior: 0, planned: 0, hover: 0 };
      const current = p.prior + p.planned;
      const isDone = current >= rule.target;
      const isSelected = state.filters.gradKey === rule.key;
      const priorPct = Math.min(100, (p.prior / rule.target) * 100);
      const plannedPct = Math.min(100 - priorPct, (p.planned / rule.target) * 100);
      const hoverPct = Math.min(100 - priorPct - plannedPct, (p.hover / rule.target) * 100);
      const missing = Math.max(0, rule.target - current);

      const statusBadge = isDone
        ? `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">已達標</span>`
        : `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800">差 ${formatNum(missing)} ${rule.unit}</span>`;

      const hoverBadge =
        p.hover > 0
          ? `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 animate-pulse">+${formatNum(p.hover)} 預覽</span>`
          : '';

      let corePillsHtml = '';
      if (rule.key === 'core') {
        corePillsHtml = `
          <div class="flex flex-wrap gap-1 mt-2">
            ${coreCats
              .map((cat) => {
                const inPrior = p.priorList?.includes(cat);
                const inPlanned = p.plannedList?.includes(cat);
                const inHover = p.hoverList?.includes(cat);
                const cls = inPrior
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : inPlanned
                    ? 'bg-sky-600 text-white border-sky-600'
                    : inHover
                      ? 'bg-indigo-100 text-indigo-800 border-indigo-400 border-dashed font-bold'
                      : 'bg-white text-slate-500 border-slate-200';
                return `<span class="text-[10px] px-1.5 py-0.5 rounded border ${cls}">${cat.replace('類', '')}${inHover ? ' +' : ''}</span>`;
              })
              .join('')}
          </div>
        `;
      }

      return `
        <button data-grad-key="${rule.key}" class="w-full text-left rounded-xl border p-2.5 transition ${
          isSelected
            ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-200 shadow-sm'
            : 'border-slate-200 bg-white hover:border-indigo-300 hover:shadow-sm'
        }">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-bold text-slate-800">${escapeHtml(rule.title)}</span>
            <div class="flex items-center gap-1">${hoverBadge}${statusBadge}</div>
          </div>
          <div class="flex items-baseline justify-between mt-1">
            <span class="text-[11px] text-slate-500">${escapeHtml(rule.subtitle)}</span>
            <span class="text-xs font-bold text-slate-900">${formatNum(current)}<span class="text-slate-400 font-normal"> / ${rule.target} ${rule.unit}</span></span>
          </div>
          <div class="h-2 bg-slate-100 rounded-full overflow-hidden flex mt-1.5">
            <div class="h-full bg-emerald-500 transition-all duration-200" style="width:${priorPct}%" title="歷年已修"></div>
            <div class="h-full bg-sky-500 transition-all duration-200" style="width:${plannedPct}%" title="本學期預選"></div>
            <div class="h-full preview-stripe transition-all duration-150" style="width:${hoverPct}%" title="懸停預覽增加"></div>
          </div>
          ${corePillsHtml}
        </button>
      `;
    })
    .join('');

  el.innerHTML = `
    <div class="bg-white rounded-2xl border border-slate-200 shadow-sm p-3.5 space-y-3">
      <div class="flex items-start justify-between gap-2">
        <div>
          <h2 class="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <i data-lucide="shield-check" class="w-4 h-4 text-indigo-600"></i>
            <span>易漏修畢業門檻試算</span>
          </h2>
          <p class="text-[11px] text-slate-500 mt-0.5">點擊卡片立即篩選可補強課程（${doneCount}/${rules.length} 已達標）</p>
        </div>
        <button id="btnEditPrior" class="shrink-0 px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 transition">
          編輯已修
        </button>
      </div>

      <!-- Legend -->
      <div class="flex items-center gap-3 text-[10px] text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100">
        <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-emerald-500"></span>歷年已修</span>
        <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-sky-500"></span>本學期預選</span>
        <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm preview-stripe"></span>懸停試算</span>
      </div>

      <div class="space-y-2">
        ${cardsHtml}
      </div>

      <div class="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
        ${
          state.filters.gradKey
            ? `<button id="btnClearGradFilter" class="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800">清除門檻篩選</button>`
            : `<span class="text-[11px] text-slate-400">資料源自 STD702 登入快取</span>`
        }
        <button id="btnJumpStd702" class="text-[11px] font-semibold text-slate-700 hover:text-indigo-700 flex items-center gap-1">
          <span>完整 ${ws.total_required_credits} 學分總表</span>
          <i data-lucide="arrow-right" class="w-3 h-3"></i>
        </button>
      </div>
    </div>
  `;

  el.querySelectorAll('[data-grad-key]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onToggleGradFilter(btn.dataset.gradKey));
  });
  el.querySelector('#btnClearGradFilter')?.addEventListener('click', () => handlers.onToggleGradFilter(null));
  el.querySelector('#btnEditPrior')?.addEventListener('click', handlers.onOpenPriorModal);
  el.querySelector('#btnJumpStd702')?.addEventListener('click', () => handlers.onSwitchTopTab('std702'));
}
