export const state = {
  meta: null,
  currentStudentId: 'stu_med_01',
  workspace: null,
  catalogCourses: [],
  catalogQueryMs: 0,
  telemetry: null,
  architectureMetrics: null,
  burstResult: null,
  isBurstRunning: false,

  activeTopTab: 'workbench', // 'workbench' | 'std702' | 'compare'
  rightTab: 'timetable',     // 'timetable' | 'enrolled' | 'exams'
  mobileTab: 'courses',      // 'grad' | 'courses' | 'schedule'
  showAdvancedFilters: false,
  selectedExamWeek: null,

  filters: {
    search: '',
    campus: 'all',
    dept: 'all',
    course_type: 'all',
    day: 'all',
    period: 'all',
    special_flag: 'all',
    ucan: 'all',
    ge_code: 'all',
    no_exam_week: null,
    noConflict: false,
    hideEnrolled: false,
    gradKey: null,
  },
  sort: 'recommend',
  hoveredCourseId: null,

  // STD702 draft GE reassignment changes (record_id -> new_code)
  geDraft: {},
  std702Table4Query: '',
  std702ShowAllTable4: false,
};

export function resetFiltersState() {
  state.filters = {
    search: '',
    campus: 'all',
    dept: 'all',
    course_type: 'all',
    day: 'all',
    period: 'all',
    special_flag: 'all',
    ucan: 'all',
    ge_code: 'all',
    no_exam_week: null,
    noConflict: false,
    hideEnrolled: false,
    gradKey: null,
  };
  state.sort = 'recommend';
  state.selectedExamWeek = null;
}
