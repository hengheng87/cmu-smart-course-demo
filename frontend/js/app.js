import { api } from './api.js';
import { state, resetFiltersState } from './state.js';
import { renderHeader } from './components/header.js';
import { renderGradSidebar } from './components/gradSidebar.js';
import { renderCourseExplorer } from './components/courseExplorer.js';
import { renderRightPanel } from './components/rightPanel.js';
import { renderStd702View, updateStd702Table4 } from './components/std702View.js';
import { renderBeforeAfterView } from './components/beforeAfterView.js';
import {
  closeModal,
  openAuditModal,
  openDropConfirmModal,
  openPriorModal,
  openSlotGroupModal,
  openSyllabusModal,
} from './components/modals.js';
import { buildEnrolledSlotMap, refreshIcons, showToast } from './utils.js';

let searchDebounceTimer = null;
let catalogRequestSeq = 0;

async function fetchCatalog() {
  const seq = ++catalogRequestSeq;
  const college = state.workspace?.student?.college_name || '醫學院';
  const f = state.filters;
  const res = await api.queryCourses({
    college,
    search: f.search,
    campus: f.campus,
    dept: f.dept,
    course_type: f.course_type,
    day: f.day,
    period: f.period,
    special_flag: f.special_flag,
    ucan: f.ucan,
    ge_code: f.ge_code,
    no_exam_week: f.no_exam_week || undefined,
  });
  if (seq !== catalogRequestSeq) return false;
  state.catalogCourses = res.courses || [];
  state.catalogQueryMs = res.query_ms ?? 0;
  return true;
}

async function refreshTelemetry() {
  try {
    const metrics = await api.getMetrics();
    state.architectureMetrics = metrics;
    state.telemetry = metrics.telemetry;
  } catch {
    // Non-critical telemetry failure
  }
}

async function loadStudent(studentId, showMsg = false) {
  state.currentStudentId = studentId;
  state.geDraft = {};
  state.hoveredCourseId = null;
  state.selectedExamWeek = null;
  const ws = await api.getWorkspace(studentId);
  state.workspace = ws;
  state.telemetry = ws.telemetry;
  await fetchCatalog();
  renderAll();
  if (showMsg) {
    showToast(`已切換至 ${ws.student.department_name}（畢業門檻 ${ws.total_required_credits} 學分）`, 'info');
  }
}

function updateTopTabVisibility() {
  const map = {
    workbench: 'viewWorkbench',
    std702: 'viewStd702',
    compare: 'viewCompare',
  };
  Object.entries(map).forEach(([tab, id]) => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('hidden', state.activeTopTab !== tab);
  });
  const mobBar = document.getElementById('mobileTabBar');
  if (mobBar) {
    mobBar.classList.toggle('hidden', state.activeTopTab !== 'workbench');
  }
}

function updateMobileTabVisibility() {
  const map = { grad: 'panelGrad', courses: 'panelCourses', schedule: 'panelSchedule' };
  Object.entries(map).forEach(([tab, id]) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.toggle('desktop-pane-hidden', state.mobileTab !== tab);
  });
  document.querySelectorAll('[data-mobile-tab]').forEach((btn) => {
    const active = btn.dataset.mobileTab === state.mobileTab;
    btn.className = `flex-1 py-1.5 rounded-lg text-xs font-semibold border transition ${
      active
        ? 'border-indigo-600 bg-indigo-600 text-white'
        : 'border-slate-200 bg-white text-slate-700'
    }`;
  });
}

function renderAll() {
  renderHeader(handlers);
  updateTopTabVisibility();
  updateMobileTabVisibility();
  if (state.activeTopTab === 'workbench') {
    renderGradSidebar(handlers);
    renderCourseExplorer(handlers);
    renderRightPanel(handlers);
  } else if (state.activeTopTab === 'std702') {
    renderStd702View(handlers);
  } else if (state.activeTopTab === 'compare') {
    renderBeforeAfterView(handlers);
  }
  refreshIcons();
}

const handlers = {
  async onSwitchStudent(studentId) {
    try {
      await loadStudent(studentId, true);
    } catch (err) {
      showToast(err.message, 'error');
    }
  },

  async onSwitchTopTab(tab) {
    state.activeTopTab = tab;
    if (tab === 'compare') {
      await refreshTelemetry();
    }
    renderAll();
  },

  async onResetDemo() {
    try {
      const res = await api.resetStudent(state.currentStudentId);
      state.workspace = res.workspace;
      state.telemetry = res.workspace.telemetry;
      state.geDraft = {};
      resetFiltersState();
      await fetchCatalog();
      showToast(res.message, 'info');
      renderAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  },

  async onOpenAudit() {
    await refreshTelemetry();
    openAuditModal(state.architectureMetrics);
  },

  onToggleGradFilter(key) {
    state.filters.gradKey = state.filters.gradKey === key ? null : key;
    if (state.activeTopTab !== 'workbench') state.activeTopTab = 'workbench';
    state.mobileTab = 'courses';
    renderAll();
  },

  onOpenPriorModal() {
    openPriorModal(async (payload) => {
      try {
        const res = await api.updatePrior(state.currentStudentId, payload);
        state.workspace = res.workspace;
        state.telemetry = res.workspace.telemetry;
        showToast(res.message, 'success');
        renderAll();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  },

  onSearchComposeStart() {
    clearTimeout(searchDebounceTimer);
  },

  onSearchInput(value, { immediate = false } = {}) {
    state.filters.search = value;
    clearTimeout(searchDebounceTimer);
    const run = async () => {
      try {
        const applied = await fetchCatalog();
        if (!applied) return;
        await refreshTelemetry();
        renderHeader(handlers);
        renderCourseExplorer(handlers);
        refreshIcons();
      } catch (err) {
        showToast(err.message, 'error');
      }
    };
    if (immediate) {
      run();
    } else {
      searchDebounceTimer = setTimeout(run, 350);
    }
  },

  onFilterChange(key, value, debounce = false) {
    state.filters[key] = value;
    const run = async () => {
      try {
        const applied = await fetchCatalog();
        if (!applied) return;
        await refreshTelemetry();
        renderHeader(handlers);
        renderCourseExplorer(handlers);
        refreshIcons();
      } catch (err) {
        showToast(err.message, 'error');
      }
    };
    if (debounce) {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(run, 350);
    } else {
      run();
    }
  },

  onLocalFilterChange(key, value) {
    state.filters[key] = value;
    renderCourseExplorer(handlers);
    refreshIcons();
  },

  onSortChange(value) {
    state.sort = value;
    renderCourseExplorer(handlers);
    refreshIcons();
  },

  onToggleAdvancedFilters() {
    state.showAdvancedFilters = !state.showAdvancedFilters;
    renderCourseExplorer(handlers);
    refreshIcons();
  },

  async onRemoveFilter(key) {
    if (key === 'search') state.filters.search = '';
    else if (key === 'gradKey') state.filters.gradKey = null;
    else if (key === 'no_exam_week') state.filters.no_exam_week = null;
    else if (key === 'noConflict') state.filters.noConflict = false;
    else if (key === 'hideEnrolled') state.filters.hideEnrolled = false;
    else state.filters[key] = 'all';
    await fetchCatalog();
    renderAll();
  },

  async onResetFilters() {
    resetFiltersState();
    await fetchCatalog();
    renderAll();
  },

  onHoverCourse(courseId) {
    state.hoveredCourseId = courseId;
    renderGradSidebar(handlers);
    renderRightPanel(handlers);
    refreshIcons();
  },

  async onAddCourse(courseId) {
    try {
      const res = await api.enrollAdd(state.currentStudentId, courseId);
      state.workspace = res.workspace;
      state.telemetry = res.workspace.telemetry;
      await fetchCatalog();
      showToast(`${res.message}（交易 ${res.tx_ms} ms）`, 'success');
      renderAll();
    } catch (err) {
      await refreshTelemetry();
      renderHeader(handlers);
      showToast(err.message, 'error');
    }
  },

  onRequestDrop(courseId) {
    const ws = state.workspace;
    if (!ws) return;
    const course = (ws.enrolled_courses || []).find((c) => c.id === courseId);
    if (!course) return;
    const afterCredits = Math.max(0, Number(ws.total_credits || 0) - Number(course.credits || 0));
    const willDropBelowMin = afterCredits < Number(ws.student.credit_min || 9);
    openDropConfirmModal(
      course,
      willDropBelowMin,
      ws.student.credit_min,
      afterCredits,
      async () => {
        try {
          const res = await api.enrollDrop(state.currentStudentId, courseId);
          state.workspace = res.workspace;
          state.telemetry = res.workspace.telemetry;
          await fetchCatalog();
          showToast(res.warning ? `${res.message}。${res.warning}` : res.message, res.warning ? 'warning' : 'success');
          renderAll();
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
    );
  },

  async onOpenSyllabus(courseId) {
    try {
      const college = state.workspace?.student?.college_name || '醫學院';
      const detail = await api.getCourseDetail(courseId, college);
      const isEnrolled = new Set(state.workspace?.enrolled_ids || []).has(courseId);
      openSyllabusModal(detail, isEnrolled, handlers);
    } catch (err) {
      showToast(err.message, 'error');
    }
  },

  onOpenSlotGroup(slotKey) {
    const slotMap = buildEnrolledSlotMap(state.workspace?.enrolled_courses || []);
    const courses = slotMap.get(slotKey) || [];
    openSlotGroupModal(slotKey, courses, handlers);
  },

  onSwitchRightTab(tab) {
    state.rightTab = tab;
    renderRightPanel(handlers);
    refreshIcons();
  },

  onSelectExamWeek(week) {
    state.selectedExamWeek = state.selectedExamWeek === week ? null : week;
    renderRightPanel(handlers);
    refreshIcons();
  },

  async onFilterNoExamWeek(week) {
    state.filters.no_exam_week = week;
    state.showAdvancedFilters = true;
    state.mobileTab = 'courses';
    await fetchCatalog();
    showToast(`已篩選避開第 ${week} 週考試的課程`, 'info');
    renderAll();
  },

  // STD702 handlers
  onDraftGeChange(recordId, newCode) {
    state.geDraft[recordId] = newCode;
    renderStd702View(handlers);
    refreshIcons();
  },

  onDiscardGeDraft() {
    state.geDraft = {};
    renderStd702View(handlers);
    refreshIcons();
  },

  async onSaveGeReassignments() {
    const items = (state.workspace?.std702?.table1_ge_reassignments || []).map((r) => ({
      record_id: r.record_id,
      current_code: state.geDraft[r.record_id] ?? r.current_code,
    }));
    try {
      const res = await api.updateGEReassignments(state.currentStudentId, items);
      state.workspace = res.workspace;
      state.telemetry = res.workspace.telemetry;
      state.geDraft = {};
      showToast(res.message, 'success');
      renderAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  },

  onTable4Search(q) {
    state.std702Table4Query = q;
    updateStd702Table4(handlers);
  },

  onToggleTable4All() {
    state.std702ShowAllTable4 = !state.std702ShowAllTable4;
    renderStd702View(handlers);
    refreshIcons();
  },

  // Before/After & Burst test handlers
  async onRunBurst() {
    state.isBurstRunning = true;
    renderBeforeAfterView(handlers);
    refreshIcons();
    try {
      const res = await api.simulateBurst(50, state.currentStudentId);
      state.burstResult = res;
      state.telemetry = res.telemetry;
      await refreshTelemetry();
      showToast(res.conclusion, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      state.isBurstRunning = false;
      renderAll();
    }
  },

  async onRefreshMetrics() {
    await refreshTelemetry();
    renderAll();
  },

  async onApplyPreset(preset) {
    resetFiltersState();
    if (preset.search) state.filters.search = preset.search;
    if (preset.gradKey) state.filters.gradKey = preset.gradKey;
    if (preset.showAdvanced) state.showAdvancedFilters = true;
    if (preset.rightTab) state.rightTab = preset.rightTab;
    state.activeTopTab = preset.topTab || 'workbench';
    state.mobileTab = preset.rightTab ? 'schedule' : 'courses';
    await fetchCatalog();
    renderAll();
  },
};

async function init() {
  // Bind static shell controls
  document.getElementById('modalCloseBtn')?.addEventListener('click', closeModal);
  document.getElementById('genericModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'genericModal') closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });
  document.querySelectorAll('[data-mobile-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mobileTab = btn.dataset.mobileTab;
      updateMobileTabVisibility();
    });
  });

  try {
    state.meta = await api.getMeta();
    await loadStudent('stu_med_01', false);
    await refreshTelemetry();
    renderHeader(handlers);
    refreshIcons();
  } catch (err) {
    document.getElementById('viewWorkbench').innerHTML = `
      <div class="col-span-12 bg-rose-50 border border-rose-200 rounded-2xl p-6 text-center text-rose-800">
        <h2 class="text-base font-bold">無法連線至後端 API 伺服器</h2>
        <p class="text-xs mt-1">${err.message}</p>
      </div>
    `;
  }
}

init();
