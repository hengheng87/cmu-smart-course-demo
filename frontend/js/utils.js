export const DAY_NAMES = { 1: '一', 2: '二', 3: '三', 4: '四', 5: '五', 6: '六', 7: '日' };

export const TAG_STYLES = {
  EMI: 'bg-violet-100 text-violet-800 border-violet-200',
  跨學院通識: 'bg-sky-100 text-sky-800 border-sky-200',
  本院通識: 'bg-amber-100 text-amber-800 border-amber-200',
  核心通識: 'bg-teal-100 text-teal-800 border-teal-200',
  醫學人文: 'bg-rose-100 text-rose-800 border-rose-200',
  中醫藥: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  英文能力: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  資訊能力: 'bg-cyan-100 text-cyan-800 border-cyan-200',
};

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatNum(n) {
  const num = Number(n || 0);
  return Number.isInteger(num) ? String(num) : num.toFixed(1);
}

export function buildEnrolledSlotMap(enrolledCourses) {
  const map = new Map();
  for (const c of enrolledCourses) {
    for (const s of c.slots || []) {
      for (const p of s.p || []) {
        const key = `${s.d}-${p}`;
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(c);
      }
    }
  }
  return map;
}

export function getConflictsForCourse(course, slotMap) {
  const conflictNames = new Set();
  for (const s of course.slots || []) {
    for (const p of s.p || []) {
      const existing = slotMap.get(`${s.d}-${p}`) || [];
      for (const ex of existing) {
        if (ex.id === course.id) continue;
        if (course.isModule && ex.isModule) continue;
        conflictNames.add(ex.name);
      }
    }
  }
  return Array.from(conflictNames);
}

export function buildEnrolledExamWeekMap(enrolledCourses) {
  const map = new Map();
  for (let w = 1; w <= 18; w++) map.set(w, []);
  for (const c of enrolledCourses) {
    for (const ex of c.exams || []) {
      if (map.has(ex.w)) {
        map.get(ex.w).push({ course: c, label: ex.label });
      }
    }
  }
  return map;
}

export function computeHoverProgress(workspace, hoveredCourse) {
  const rules = workspace.hidden_rules || [];
  const base = workspace.grad_progress || {};
  const result = {};

  const priorCore = new Set(base.core?.priorList || []);
  const plannedCore = new Set(base.core?.plannedList || []);
  const hoverCore = new Set();

  if (hoveredCourse && !new Set(workspace.enrolled_ids).has(hoveredCourse.id)) {
    for (const t of hoveredCourse.tags || []) {
      if (t.key === 'core' && t.coreCategory) {
        if (!priorCore.has(t.coreCategory) && !plannedCore.has(t.coreCategory)) {
          hoverCore.add(t.coreCategory);
        }
      }
    }
  }

  result.core = {
    prior: priorCore.size,
    planned: plannedCore.size,
    hover: hoverCore.size,
    priorList: Array.from(priorCore),
    plannedList: Array.from(plannedCore),
    hoverList: Array.from(hoverCore),
  };

  for (const r of rules) {
    if (r.key === 'core') continue;
    const bp = base[r.key] || { prior: 0, planned: 0 };
    let hVal = 0;
    if (hoveredCourse && !new Set(workspace.enrolled_ids).has(hoveredCourse.id)) {
      for (const t of hoveredCourse.tags || []) {
        if (t.key === r.key) {
          hVal += Number(t.credits ?? hoveredCourse.credits ?? 0);
        }
      }
    }
    result[r.key] = {
      prior: Number(bp.prior || 0),
      planned: Number(bp.planned || 0),
      hover: hVal,
    };
  }
  return result;
}

export function getHelpfulRequirements(course, rules, progress) {
  const helpful = [];
  for (const t of course.tags || []) {
    if (t.key === 'core') {
      const p = progress.core;
      if (p && p.prior + p.planned < 3 && !p.priorList.includes(t.coreCategory) && !p.plannedList.includes(t.coreCategory)) {
        helpful.push(`補核心：${t.coreCategory}`);
      }
    } else {
      const rule = rules.find((r) => r.key === t.key);
      const p = progress[t.key];
      if (rule && p && p.prior + p.planned < rule.target) {
        helpful.push(`補${rule.title}`);
      }
    }
  }
  return helpful;
}

export function showToast(msg, type = 'success') {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const el = document.createElement('div');
  const style =
    type === 'error'
      ? 'bg-rose-600 text-white border-rose-700'
      : type === 'warning'
        ? 'bg-amber-500 text-white border-amber-600'
        : type === 'info'
          ? 'bg-slate-800 text-white border-slate-900'
          : 'bg-emerald-600 text-white border-emerald-700';
  el.className = `toast-enter pointer-events-auto max-w-sm rounded-xl border px-3.5 py-2.5 shadow-lg text-sm font-medium flex items-start gap-2 ${style}`;
  el.innerHTML = `<span class="mt-0.5 shrink-0">${type === 'error' ? '⚠' : type === 'warning' ? '!' : type === 'info' ? 'i' : '✓'}</span><span class="leading-snug">${escapeHtml(msg)}</span>`;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 3400);
}

export function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}
