import { state } from '../state.js';
import {
  TAG_STYLES,
  buildEnrolledSlotMap,
  computeHoverProgress,
  escapeHtml,
  formatNum,
  getConflictsForCourse,
  getHelpfulRequirements,
} from '../utils.js';

function getFilteredAndSortedCourses() {
  const ws = state.workspace;
  if (!ws) return [];
  const enrolledSet = new Set(ws.enrolled_ids || []);
  const slotMap = buildEnrolledSlotMap(ws.enrolled_courses || []);
  const progress = computeHoverProgress(ws, null);
  const f = state.filters;

  let list = (state.catalogCourses || []).filter((c) => {
    if (f.gradKey) {
      if (!c.tags?.some((t) => t.key === f.gradKey)) return false;
    }
    if (f.hideEnrolled && enrolledSet.has(c.id)) return false;
    if (f.noConflict) {
      if (!enrolledSet.has(c.id) && getConflictsForCourse(c, slotMap).length > 0) return false;
    }
    return true;
  });

  // Sort
  const rules = ws.hidden_rules || [];
  list = list.map((c) => {
    const conflicts = enrolledSet.has(c.id) ? [] : getConflictsForCourse(c, slotMap);
    const helpful = enrolledSet.has(c.id) ? [] : getHelpfulRequirements(c, rules, progress);
    const seatsLeft = Math.max(0, Number(c.cap || 0) - Number(c.enrolled || 0));
    const enrolledExamWeeks = new Set();
    for (const ec of ws.enrolled_courses || []) {
      for (const ex of ec.exams || []) enrolledExamWeeks.add(ex.w);
    }
    const examOverlap = (c.exams || []).filter((ex) => enrolledExamWeeks.has(ex.w)).length;
    return { c, conflicts, helpful, seatsLeft, examOverlap, isEnrolled: enrolledSet.has(c.id) };
  });

  if (state.sort === 'recommend') {
    list.sort((a, b) => {
      if (a.isEnrolled !== b.isEnrolled) return a.isEnrolled ? 1 : -1;
      if (a.helpful.length !== b.helpful.length) return b.helpful.length - a.helpful.length;
      if ((a.conflicts.length > 0) !== (b.conflicts.length > 0)) return a.conflicts.length > 0 ? 1 : -1;
      if (a.c.source !== b.c.source) return a.c.source === 'real' ? -1 : 1;
      return b.seatsLeft - a.seatsLeft;
    });
  } else if (state.sort === 'seats') {
    list.sort((a, b) => b.seatsLeft - a.seatsLeft);
  } else if (state.sort === 'credits') {
    list.sort((a, b) => b.c.credits - a.c.credits);
  } else if (state.sort === 'examOverlap') {
    list.sort((a, b) => a.examOverlap - b.examOverlap);
  }
  return list;
}

let isSearchComposing = false;

function ensureCourseExplorerShell(el, handlers) {
  if (el.querySelector('#courseSearchInput')) return;

  el.innerHTML = `
    <div class="space-y-3">
      <!-- Unified Search & Filter Panel (Zero PostBack, persistent input shell for IME safety) -->
      <div class="bg-white rounded-2xl border border-slate-200 shadow-sm p-3.5 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <i data-lucide="search" class="w-4 h-4 text-indigo-600 shrink-0"></i>
            <h2 class="text-sm font-bold text-slate-900 truncate">即時課程探索（無 PostBack）</h2>
          </div>
          <span id="catalogQueryMsBadge" class="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
            快取回應 0 ms
          </span>
        </div>

        <!-- Persistent Search Input -->
        <div class="relative">
          <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
          <input id="courseSearchInput" type="text"
            placeholder="輸入課名、課號、教師、教室、EMI、中醫、AI..."
            class="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 text-sm transition outline-none" />
          <button id="btnClearSearch" class="hidden absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-700" aria-label="清除關鍵字">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- Dynamic Filter Controls Container -->
        <div id="courseFilterControls" class="space-y-2.5"></div>

        <!-- Active Filter Chips Container -->
        <div id="courseActiveChips"></div>
      </div>

      <!-- Course List (delegated listeners bound once) -->
      <div id="courseListContainer" class="space-y-2.5"></div>
    </div>
  `;

  const searchInput = el.querySelector('#courseSearchInput');
  const clearBtn = el.querySelector('#btnClearSearch');

  const syncClearBtn = (val) => {
    clearBtn.classList.toggle('hidden', !val);
  };

  searchInput.addEventListener('compositionstart', () => {
    isSearchComposing = true;
    handlers.onSearchComposeStart?.();
  });

  searchInput.addEventListener('compositionend', (e) => {
    isSearchComposing = false;
    syncClearBtn(e.target.value);
    handlers.onSearchInput(e.target.value, { immediate: false });
  });

  searchInput.addEventListener('input', (e) => {
    syncClearBtn(e.target.value);
    if (isSearchComposing || e.isComposing) return;
    handlers.onSearchInput(e.target.value, { immediate: false });
  });

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !isSearchComposing && !e.isComposing) {
      e.preventDefault();
      handlers.onSearchInput(e.target.value, { immediate: true });
    }
  });

  clearBtn.addEventListener('click', () => {
    isSearchComposing = false;
    searchInput.value = '';
    syncClearBtn('');
    handlers.onSearchInput('', { immediate: true });
    searchInput.focus();
  });

  const listEl = el.querySelector('#courseListContainer');
  listEl.addEventListener('click', (e) => {
    const emptyReset = e.target.closest('#btnEmptyReset');
    if (emptyReset) {
      handlers.onResetFilters();
      return;
    }
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const { action, courseId } = btn.dataset;
    if (action === 'add') handlers.onAddCourse(courseId);
    else if (action === 'drop') handlers.onRequestDrop(courseId);
    else if (action === 'syllabus') handlers.onOpenSyllabus(courseId);
  });
  listEl.addEventListener('mouseover', (e) => {
    const card = e.target.closest('[data-hover-course]');
    if (!card) return;
    const cid = card.dataset.hoverCourse;
    if (state.hoveredCourseId !== cid) handlers.onHoverCourse(cid);
  });
  listEl.addEventListener('mouseleave', () => {
    if (state.hoveredCourseId !== null) handlers.onHoverCourse(null);
  });
}

export function renderCourseExplorer(handlers) {
  const el = document.getElementById('panelCourses');
  if (!el || !state.workspace || !state.meta) return;

  ensureCourseExplorerShell(el, handlers);

  const f = state.filters;
  const ws = state.workspace;
  const campuses = state.meta.campuses || [];
  const colleges = state.meta.colleges || [];
  const periods = state.meta.periods || [];
  const specialFlags = state.meta.special_flags || [];
  const ucanList = state.meta.ucan_competencies || [];
  const courseTypes = state.meta.course_types || [];

  // Keep search input intact while typing or composing; only sync externally when not focused
  const searchInput = el.querySelector('#courseSearchInput');
  const clearBtn = el.querySelector('#btnClearSearch');
  if (searchInput && document.activeElement !== searchInput && !isSearchComposing) {
    if (searchInput.value !== f.search) searchInput.value = f.search;
    if (clearBtn) clearBtn.classList.toggle('hidden', !f.search);
  } else if (clearBtn && searchInput) {
    clearBtn.classList.toggle('hidden', !searchInput.value);
  }

  const msBadge = el.querySelector('#catalogQueryMsBadge');
  if (msBadge) msBadge.textContent = `快取回應 ${state.catalogQueryMs} ms`;

  const deptGroupedOptions = colleges
    .map(
      (grp) => `
      <optgroup label="${escapeHtml(grp.college)}">
        ${grp.departments
          .map(
            (d) =>
              `<option value="${escapeHtml(d.name)}" ${f.dept === d.name ? 'selected' : ''}>${escapeHtml(d.name)}</option>`
          )
          .join('')}
      </optgroup>
    `
    )
    .join('');

  const items = getFilteredAndSortedCourses();
  const activeChips = [];
  if (f.search) activeChips.push({ key: 'search', label: `關鍵字：${f.search}` });
  if (f.campus !== 'all') activeChips.push({ key: 'campus', label: `校區：${f.campus}` });
  if (f.dept !== 'all') activeChips.push({ key: 'dept', label: `系所：${f.dept}` });
  if (f.course_type !== 'all') activeChips.push({ key: 'course_type', label: `修別：${f.course_type}` });
  if (f.day !== 'all') activeChips.push({ key: 'day', label: `星期：週${['','一','二','三','四','五','六','日'][Number(f.day)]}` });
  if (f.period !== 'all') activeChips.push({ key: 'period', label: `節次：${f.period}` });
  if (f.special_flag !== 'all') activeChips.push({ key: 'special_flag', label: `標籤：${f.special_flag}` });
  if (f.ucan !== 'all') activeChips.push({ key: 'ucan', label: `UCAN：${f.ucan}` });
  if (f.no_exam_week) activeChips.push({ key: 'no_exam_week', label: `避開第 ${f.no_exam_week} 週考試` });
  if (f.gradKey) {
    const r = (ws.hidden_rules || []).find((x) => x.key === f.gradKey);
    activeChips.push({ key: 'gradKey', label: `補強：${r ? r.title : f.gradKey}` });
  }
  if (f.noConflict) activeChips.push({ key: 'noConflict', label: '只看不衝堂' });
  if (f.hideEnrolled) activeChips.push({ key: 'hideEnrolled', label: '隱藏已選' });

  const controlsEl = el.querySelector('#courseFilterControls');
  controlsEl.innerHTML = `
    <!-- Campus pills + Quick selects -->
    <div class="flex flex-wrap items-center gap-1.5">
      <span class="text-[11px] text-slate-500 font-medium mr-0.5">校區：</span>
      ${['all', ...campuses]
        .map((cp) => {
          const active = f.campus === cp;
          return `<button data-campus-pill="${escapeHtml(cp)}" class="px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
            active
              ? 'bg-indigo-600 text-white border-indigo-600'
              : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300'
          }">${cp === 'all' ? '全部校區' : escapeHtml(cp)}</button>`;
        })
        .join('')}
      <button id="btnToggleAdvanced" class="ml-auto flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
        state.showAdvancedFilters
          ? 'bg-sky-50 text-sky-700 border-sky-300'
          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
      }">
        <i data-lucide="sliders-horizontal" class="w-3 h-3"></i>
        <span>進階（courseinfo）</span>
      </button>
    </div>

    <!-- Primary dropdown row -->
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <select id="filterDept" class="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700 focus:border-indigo-500 outline-none">
        <option value="all">全部系所（依學院分組）</option>
        ${deptGroupedOptions}
      </select>
      <select id="filterDay" class="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700 focus:border-indigo-500 outline-none">
        <option value="all" ${f.day === 'all' ? 'selected' : ''}>全部星期</option>
        ${[1, 2, 3, 4, 5, 6, 7]
          .map(
            (d) =>
              `<option value="${d}" ${String(f.day) === String(d) ? 'selected' : ''}>星期${['','一','二','三','四','五','六','日'][d]}</option>`
          )
          .join('')}
      </select>
      <select id="filterPeriod" class="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700 focus:border-indigo-500 outline-none">
        <option value="all" ${f.period === 'all' ? 'selected' : ''}>全部節次</option>
        ${periods
          .map(
            (p) =>
              `<option value="${p.id}" ${f.period === p.id ? 'selected' : ''}>第 ${p.label} 節（${p.start}）</option>`
          )
          .join('')}
      </select>
      <select id="filterSort" class="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700 focus:border-indigo-500 outline-none">
        <option value="recommend" ${state.sort === 'recommend' ? 'selected' : ''}>排序：智慧推薦</option>
        <option value="seats" ${state.sort === 'seats' ? 'selected' : ''}>排序：剩餘名額多</option>
        <option value="credits" ${state.sort === 'credits' ? 'selected' : ''}>排序：學分由高到低</option>
        <option value="examOverlap" ${state.sort === 'examOverlap' ? 'selected' : ''}>排序：撞考週最少</option>
      </select>
    </div>

    <!-- Collapsible courseinfo Advanced Filters -->
    ${
      state.showAdvancedFilters
        ? `
      <div class="pt-2.5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2">
        <select id="filterType" class="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-700 outline-none">
          <option value="all" ${f.course_type === 'all' ? 'selected' : ''}>修別：全部</option>
          ${courseTypes
            .map((ct) => `<option value="${ct}" ${f.course_type === ct ? 'selected' : ''}>修別：${ct}</option>`)
            .join('')}
        </select>
        <select id="filterSpecialFlag" class="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-700 outline-none">
          <option value="all" ${f.special_flag === 'all' ? 'selected' : ''}>特殊標籤：全部（EMI / TAICA / 遠距）</option>
          ${specialFlags
            .map((sf) => `<option value="${escapeHtml(sf)}" ${f.special_flag === sf ? 'selected' : ''}>${escapeHtml(sf)}</option>`)
            .join('')}
        </select>
        <select id="filterUcan" class="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-700 outline-none">
          <option value="all" ${f.ucan === 'all' ? 'selected' : ''}>UCAN 職能指標：全部</option>
          ${ucanList
            .map((u) => `<option value="${escapeHtml(u)}" ${f.ucan === u ? 'selected' : ''}>${escapeHtml(u)}</option>`)
            .join('')}
        </select>
        <select id="filterNoExamWeek" class="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-700 outline-none">
          <option value="" ${!f.no_exam_week ? 'selected' : ''}>排除考試週次：不限</option>
          ${Array.from({ length: 18 }, (_, i) => i + 1)
            .map(
              (w) =>
                `<option value="${w}" ${Number(f.no_exam_week) === w ? 'selected' : ''}>避開第 ${w} 週有考試的課程</option>`
            )
            .join('')}
        </select>
      </div>
    `
        : ''
    }

    <!-- Toggles -->
    <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
      <div class="flex items-center gap-3 text-xs text-slate-700">
        <label class="inline-flex items-center gap-1.5 cursor-pointer select-none">
          <input id="chkNoConflict" type="checkbox" ${f.noConflict ? 'checked' : ''} class="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
          <span>只看不衝堂</span>
        </label>
        <label class="inline-flex items-center gap-1.5 cursor-pointer select-none">
          <input id="chkHideEnrolled" type="checkbox" ${f.hideEnrolled ? 'checked' : ''} class="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
          <span>隱藏已選課程</span>
        </label>
      </div>
      <span id="courseMatchCount" class="text-[11px] font-semibold text-slate-500">符合 <strong class="text-slate-900">${items.length}</strong> 門課</span>
    </div>
  `;

  const chipsEl = el.querySelector('#courseActiveChips');
  chipsEl.innerHTML = activeChips.length
    ? `
      <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
        ${activeChips
          .map(
            (ch) => `
          <button data-remove-filter="${ch.key}" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-medium hover:bg-indigo-100 transition">
            <span>${escapeHtml(ch.label)}</span>
            <span class="font-bold">×</span>
          </button>
        `
          )
          .join('')}
        <button id="btnResetAllFilters" class="text-[11px] font-semibold text-slate-500 hover:text-rose-600 ml-1">全部清除</button>
      </div>
    `
    : '';

  const listEl = el.querySelector('#courseListContainer');
  listEl.innerHTML =
    items.length === 0
      ? `
        <div class="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center">
          <div class="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-2.5">
            <i data-lucide="search-x" class="w-6 h-6"></i>
          </div>
          <p class="text-sm font-bold text-slate-700">查無符合條件的課程</p>
          <p class="text-xs text-slate-500 mt-1">原選課系統此時會直接顯示空白且零提示；請放寬篩選條件或清除關鍵字。</p>
          <button id="btnEmptyReset" class="mt-3 px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition">
            重設所有篩選條件
          </button>
        </div>
      `
      : items.map((item) => renderCourseCard(item, ws)).join('');

  // Bind control events on the freshly rendered filter controls / chips
  controlsEl.querySelectorAll('[data-campus-pill]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onFilterChange('campus', btn.dataset.campusPill));
  });
  controlsEl.querySelector('#btnToggleAdvanced')?.addEventListener('click', handlers.onToggleAdvancedFilters);
  controlsEl.querySelector('#filterDept')?.addEventListener('change', (e) => handlers.onFilterChange('dept', e.target.value));
  controlsEl.querySelector('#filterDay')?.addEventListener('change', (e) => handlers.onFilterChange('day', e.target.value));
  controlsEl.querySelector('#filterPeriod')?.addEventListener('change', (e) => handlers.onFilterChange('period', e.target.value));
  controlsEl.querySelector('#filterSort')?.addEventListener('change', (e) => handlers.onSortChange(e.target.value));
  controlsEl.querySelector('#filterType')?.addEventListener('change', (e) => handlers.onFilterChange('course_type', e.target.value));
  controlsEl.querySelector('#filterSpecialFlag')?.addEventListener('change', (e) => handlers.onFilterChange('special_flag', e.target.value));
  controlsEl.querySelector('#filterUcan')?.addEventListener('change', (e) => handlers.onFilterChange('ucan', e.target.value));
  controlsEl.querySelector('#filterNoExamWeek')?.addEventListener('change', (e) => {
    handlers.onFilterChange('no_exam_week', e.target.value ? Number(e.target.value) : null);
  });
  controlsEl.querySelector('#chkNoConflict')?.addEventListener('change', (e) => handlers.onLocalFilterChange('noConflict', e.target.checked));
  controlsEl.querySelector('#chkHideEnrolled')?.addEventListener('change', (e) => handlers.onLocalFilterChange('hideEnrolled', e.target.checked));
  chipsEl.querySelectorAll('[data-remove-filter]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onRemoveFilter(btn.dataset.removeFilter));
  });
  chipsEl.querySelector('#btnResetAllFilters')?.addEventListener('click', handlers.onResetFilters);
}

function renderCourseCard({ c, conflicts, helpful, seatsLeft, examOverlap, isEnrolled }, ws) {
  const cap = Number(c.cap || 1);
  const enrolled = Number(c.enrolled || 0);
  const seatPct = Math.min(100, (enrolled / cap) * 100);
  const seatTone = seatsLeft <= 3 ? 'bg-rose-500' : seatsLeft <= 10 ? 'bg-amber-500' : 'bg-emerald-500';
  const hasConflict = conflicts.length > 0;
  const studentCollege = ws.student.college_name;

  const typeCls =
    c.type === '必修'
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : c.type === '通識'
        ? 'bg-sky-50 text-sky-700 border-sky-200'
        : 'bg-slate-100 text-slate-700 border-slate-200';

  const tagsHtml = (c.tags || [])
    .map((t) => {
      const cls = TAG_STYLES[t.styleKey] || 'bg-slate-100 text-slate-700 border-slate-200';
      return `<span class="px-1.5 py-0.5 rounded border text-[10px] font-semibold ${cls}">${escapeHtml(t.label)}</span>`;
    })
    .join('');

  const specialFlagsHtml = (c.special_flags || [])
    .slice(0, 2)
    .map(
      (sf) =>
        `<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">${escapeHtml(sf.replace('課程', ''))}</span>`
    )
    .join('');

  const warnings = [];
  if (hasConflict) {
    warnings.push(
      `<div class="text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1">⚠ 時段衝堂：與「${escapeHtml(conflicts.join('、'))}」重疊</div>`
    );
  }
  if (c.isOwnCollegeGE) {
    warnings.push(
      `<div class="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">⚠ 防呆提醒：本課由<strong>${escapeHtml(studentCollege)}</strong>開設，不計入「跨學院通識」門檻。</div>`
    );
  }
  // Core category duplicate notice
  for (const t of c.tags || []) {
    if (t.key === 'core' && t.coreCategory) {
      const priorList = ws.grad_progress?.core?.priorList || [];
      if (priorList.includes(t.coreCategory)) {
        warnings.push(
          `<div class="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">i 歷年已修過「${escapeHtml(t.coreCategory)}」，本課不會增加五大核心類別數（仍可計入通識學分）。</div>`
        );
      }
    }
  }

  let actionBtn = '';
  if (isEnrolled) {
    actionBtn = `
      <button data-action="drop" data-course-id="${escapeHtml(c.id)}" class="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition">
        已選・退選
      </button>
    `;
  } else if (hasConflict) {
    actionBtn = `
      <button data-action="add" data-course-id="${escapeHtml(c.id)}" class="px-2.5 py-1.5 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 text-rose-600 text-xs font-semibold transition" title="後端 OLTP 交易將會攔截並回傳 HTTP 409">
        衝堂（攔截）
      </button>
    `;
  } else if (seatsLeft === 0) {
    actionBtn = `
      <button disabled class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-100 text-slate-400 text-xs font-semibold cursor-not-allowed">
        名額已滿
      </button>
    `;
  } else {
    actionBtn = `
      <button data-action="add" data-course-id="${escapeHtml(c.id)}" class="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition">
        + 加選
      </button>
    `;
  }

  return `
    <article data-hover-course="${escapeHtml(c.id)}" class="bg-white rounded-2xl border p-3.5 transition ${
      isEnrolled
        ? 'border-emerald-300 bg-emerald-50/25'
        : hasConflict
          ? 'border-rose-200 hover:border-rose-300'
          : 'border-slate-200 hover:border-indigo-300 hover:shadow-md'
    }">
      <div class="flex items-start justify-between gap-2.5">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-1.5 mb-1">
            <span class="px-1.5 py-0.5 rounded border text-[10px] font-bold ${typeCls}">${escapeHtml(c.type)}</span>
            <span class="font-mono text-[11px] text-slate-500">${escapeHtml(c.id)}</span>
            <span class="text-[11px] font-bold text-slate-800">${formatNum(c.credits)} 學分</span>
            ${
              c.mergedCount
                ? `<span class="px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 text-[10px] font-bold border border-violet-200">已合併原系統 ${c.mergedCount} 列</span>`
                : ''
            }
            ${
              c.source === 'real'
                ? `<span class="px-1.5 py-0.5 rounded bg-slate-800 text-white text-[10px] font-semibold">1152 實測</span>`
                : ''
            }
          </div>
          <h3 class="text-sm font-bold text-slate-900 leading-snug">${escapeHtml(c.name)}</h3>
          <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600 mt-1">
            <span>${escapeHtml(c.teacher)}</span>
            <span>· ${escapeHtml(c.dept)}</span>
            <span>· ${escapeHtml(c.campus)}｜${escapeHtml(c.room)}</span>
          </div>
          <div class="text-[11px] text-slate-700 font-medium mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>🕒 ${escapeHtml(c.timeText)}</span>
            <span class="text-slate-400">|</span>
            <span>考試 ${(c.exams || []).map((ex) => `W${ex.w}`).join('、')}</span>
            ${
              !isEnrolled && examOverlap > 0
                ? `<span class="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">撞考 ${examOverlap} 週</span>`
                : ''
            }
          </div>
        </div>
        <div class="flex flex-col items-end gap-1.5 shrink-0">
          ${actionBtn}
          <button data-action="syllabus" data-course-id="${escapeHtml(c.id)}" class="px-2 py-1 rounded-lg text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50 transition">
            18週課綱
          </button>
        </div>
      </div>

      ${
        tagsHtml || specialFlagsHtml || helpful.length
          ? `
        <div class="flex flex-wrap items-center gap-1 mt-2">
          ${tagsHtml}
          ${specialFlagsHtml}
          ${helpful
            .map(
              (h) =>
                `<span class="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">★ ${escapeHtml(h)}</span>`
            )
            .join('')}
        </div>
      `
          : ''
      }

      ${warnings.length ? `<div class="space-y-1 mt-2">${warnings.join('')}</div>` : ''}

      <!-- Live Seats bar -->
      <div class="flex items-center gap-2 mt-2.5 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
        <span>即時名額</span>
        <div class="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
          <div class="h-full rounded-full transition-all duration-300 ${seatTone}" style="width:${seatPct}%"></div>
        </div>
        <span class="font-semibold ${seatsLeft <= 3 ? 'text-rose-600' : 'text-slate-700'}">剩 ${seatsLeft} / ${cap}</span>
      </div>
    </article>
  `;
}
