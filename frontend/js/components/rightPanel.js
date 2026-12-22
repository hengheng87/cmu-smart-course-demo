import { api } from '../api.js';
import { state } from '../state.js';
import {
  DAY_NAMES,
  buildEnrolledExamWeekMap,
  buildEnrolledSlotMap,
  escapeHtml,
  formatNum,
} from '../utils.js';

export function renderRightPanel(handlers) {
  const el = document.getElementById('panelSchedule');
  if (!el || !state.workspace || !state.meta) return;

  const ws = state.workspace;
  const enrolled = ws.enrolled_courses || [];
  const slotMap = buildEnrolledSlotMap(enrolled);
  const examMap = buildEnrolledExamWeekMap(enrolled);
  const hovered =
    state.hoveredCourseId && !new Set(ws.enrolled_ids || []).has(state.hoveredCourseId)
      ? state.catalogCourses.find((c) => c.id === state.hoveredCourseId) || null
      : null;

  const busyWeeks = [];
  for (let w = 1; w <= 18; w++) {
    const cnt = (examMap.get(w) || []).length;
    if (cnt >= 3) busyWeeks.push(`W${w}(${cnt})`);
  }

  const tabs = [
    { id: 'timetable', label: '即時課表' },
    { id: 'enrolled', label: `已選 (${enrolled.length})` },
    { id: 'exams', label: `18週考試${busyWeeks.length ? ` ⚠` : ''}` },
  ];

  let bodyHtml = '';
  if (state.rightTab === 'timetable') {
    bodyHtml = renderTimetableHtml(slotMap, hovered);
  } else if (state.rightTab === 'enrolled') {
    bodyHtml = renderEnrolledHtml(enrolled);
  } else {
    bodyHtml = renderExamsHtml(examMap, hovered);
  }

  el.innerHTML = `
    <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div class="flex items-center justify-between px-3 py-2 border-b border-slate-200 bg-slate-50/80 gap-2">
        <div class="flex items-center gap-1">
          ${tabs
            .map((t) => {
              const active = state.rightTab === t.id;
              return `<button data-right-tab="${t.id}" class="px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                active ? 'bg-white text-indigo-700 shadow-sm border border-slate-200' : 'text-slate-600 hover:text-slate-900'
              }">${t.label}</button>`;
            })
            .join('')}
        </div>
        <a href="${api.icsDownloadUrl(state.currentStudentId, true, true)}" class="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-semibold transition shrink-0" title="下載含 18 週循環課表與所有考試日期的 .ics 行事曆">
          <i data-lucide="calendar-arrow-down" class="w-3.5 h-3.5"></i>
          <span>.ics</span>
        </a>
      </div>
      <div class="p-3">
        ${bodyHtml}
      </div>
    </div>
  `;

  el.querySelectorAll('[data-right-tab]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onSwitchRightTab(btn.dataset.rightTab));
  });
  el.querySelectorAll('.slot-expand-btn').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onOpenSlotGroup(btn.dataset.slotKey));
  });
  el.querySelectorAll('[data-action="syllabus"]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onOpenSyllabus(btn.dataset.courseId));
  });
  el.querySelectorAll('[data-action="drop"]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onRequestDrop(btn.dataset.courseId));
  });
  el.querySelectorAll('[data-exam-week]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onSelectExamWeek(Number(btn.dataset.examWeek)));
  });
  el.querySelector('#btnFilterNoExamSelected')?.addEventListener('click', () => {
    if (state.selectedExamWeek) handlers.onFilterNoExamWeek(state.selectedExamWeek);
  });
}

function renderTimetableHtml(slotMap, hovered) {
  const periods = state.meta.periods || [];
  const hoverSlots = new Set();
  if (hovered) {
    for (const s of hovered.slots || []) {
      for (const p of s.p || []) hoverSlots.add(`${s.d}-${p}`);
    }
  }

  const rows = periods
    .map((period) => {
      const cells = [1, 2, 3, 4, 5, 6, 7]
        .map((day) => {
          const key = `${day}-${period.id}`;
          const coursesInSlot = slotMap.get(key) || [];
          const isHoverSlot = hoverSlots.has(key);
          const hasConflict = isHoverSlot && coursesInSlot.some((ex) => !(hovered.isModule && ex.isModule));

          let cellBg = 'bg-white';
          let content = '';
          if (coursesInSlot.length > 1) {
            cellBg = 'bg-slate-50';
            content = `
              <button class="slot-expand-btn w-full h-full min-h-[38px] rounded p-1 text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200 hover:bg-indigo-100 transition leading-tight flex flex-col items-center justify-center" data-slot-key="${key}">
                <span>模組課</span>
                <span class="text-[9px] text-indigo-600">×${coursesInSlot.length} 門</span>
              </button>
            `;
          } else if (coursesInSlot.length === 1) {
            const c = coursesInSlot[0];
            const cls =
              c.type === '必修'
                ? 'bg-rose-50 text-rose-800 border-rose-200'
                : c.type === '通識'
                  ? 'bg-sky-50 text-sky-800 border-sky-200'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200';
            content = `
              <button data-action="syllabus" data-course-id="${escapeHtml(c.id)}" class="w-full h-full min-h-[38px] rounded p-1 text-[10px] font-semibold border text-left leading-tight overflow-hidden hover:opacity-85 transition ${cls}" title="${escapeHtml(c.name)}">
                <div class="line-clamp-2">${escapeHtml(c.name)}</div>
              </button>
            `;
          }

          if (isHoverSlot) {
            cellBg = hasConflict ? 'bg-rose-100 ring-2 ring-inset ring-rose-500' : 'bg-indigo-100 ring-2 ring-inset ring-indigo-500';
            if (coursesInSlot.length === 0) {
              content = `<div class="h-full min-h-[38px] flex items-center justify-center text-[9px] font-bold text-indigo-700">預覽</div>`;
            }
          }

          return `<td class="timetable-cell p-0.5 ${cellBg}">${content}</td>`;
        })
        .join('');

      return `
        <tr>
          <th class="bg-slate-50 px-1 py-0.5 text-center w-11 shrink-0">
            <div class="text-[11px] font-bold text-slate-700 leading-none">${period.label}</div>
            <div class="text-[9px] text-slate-400 mt-0.5 leading-none">${period.start}</div>
          </th>
          ${cells}
        </tr>
      `;
    })
    .join('');

  return `
    <div class="space-y-2">
      <div class="flex items-center justify-between text-[11px] text-slate-500">
        <span>${hovered ? `預覽：<strong class="text-indigo-700">${escapeHtml(hovered.name)}</strong>` : '滑鼠移到課程卡片可即時預覽節次'}</span>
        <span>模組同格已自動摺疊</span>
      </div>
      <div class="overflow-x-auto slim-scroll rounded-lg border border-slate-200">
        <table class="w-full border-collapse timetable-table text-[10px]">
          <thead>
            <tr class="bg-slate-100 text-slate-700">
              <th class="py-1.5 text-[10px] font-bold">節</th>
              ${[1, 2, 3, 4, 5, 6, 7].map((d) => `<th class="py-1.5 text-[11px] font-bold">週${DAY_NAMES[d]}</th>`).join('')}
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div class="flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
        <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-rose-100 border border-rose-300"></span>必修</span>
        <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-emerald-100 border border-emerald-300"></span>選修</span>
        <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-sky-100 border border-sky-300"></span>通識</span>
        <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-indigo-100 border border-indigo-400"></span>模組摺疊／預覽</span>
      </div>
    </div>
  `;
}

function renderEnrolledHtml(enrolled) {
  if (!enrolled.length) {
    return `<div class="text-center py-8 text-xs text-slate-500">目前尚未選修任何課程</div>`;
  }
  return `
    <div class="space-y-2 max-h-[540px] overflow-y-auto slim-scroll pr-0.5">
      ${enrolled
        .map(
          (c) => `
        <div class="rounded-xl border border-slate-200 p-2.5 hover:border-slate-300 transition">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <span class="text-[10px] font-bold px-1.5 py-0.5 rounded ${
                  c.type === '必修'
                    ? 'bg-rose-50 text-rose-700'
                    : c.type === '通識'
                      ? 'bg-sky-50 text-sky-700'
                      : 'bg-emerald-50 text-emerald-700'
                }">${escapeHtml(c.type)}</span>
                <span class="font-mono text-[10px] text-slate-500">${escapeHtml(c.id)}</span>
                <span class="text-[11px] font-bold text-slate-800">${formatNum(c.credits)} 學分</span>
              </div>
              <div class="text-xs font-bold text-slate-900 mt-0.5">${escapeHtml(c.name)}</div>
              <div class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(c.timeText)} · ${escapeHtml(c.room)}</div>
            </div>
            <div class="flex flex-col gap-1 shrink-0">
              <button data-action="drop" data-course-id="${escapeHtml(c.id)}" class="px-2 py-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-semibold">退選</button>
              <button data-action="syllabus" data-course-id="${escapeHtml(c.id)}" class="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-[10px] font-semibold">課綱</button>
            </div>
          </div>
        </div>
      `
        )
        .join('')}
    </div>
  `;
}

function renderExamsHtml(examMap, hovered) {
  const hoverExamWeeks = new Set(hovered ? (hovered.exams || []).map((e) => e.w) : []);
  const busyWeeks = [];
  for (let w = 1; w <= 18; w++) {
    const cnt = (examMap.get(w) || []).length;
    if (cnt >= 3) busyWeeks.push(`W${w}（${cnt} 科）`);
  }

  const gridCells = [];
  for (let w = 1; w <= 18; w++) {
    const items = examMap.get(w) || [];
    const cnt = items.length;
    const isHoverW = hoverExamWeeks.has(w);
    const isSelected = state.selectedExamWeek === w;
    let tone = 'bg-slate-50 border-slate-200 text-slate-500';
    if (cnt >= 5) tone = 'bg-rose-100 border-rose-300 text-rose-800';
    else if (cnt >= 3) tone = 'bg-amber-100 border-amber-300 text-amber-800';
    else if (cnt >= 1) tone = 'bg-emerald-50 border-emerald-200 text-emerald-800';

    const ring = isSelected
      ? 'ring-2 ring-slate-900 ring-offset-1'
      : isHoverW
        ? 'ring-2 ring-indigo-500 ring-offset-1'
        : '';

    gridCells.push(`
      <button data-exam-week="${w}" class="rounded-lg border p-1.5 text-center transition hover:scale-[1.03] ${tone} ${ring}">
        <div class="text-[10px] font-bold">W${w}</div>
        <div class="text-xs font-extrabold">${cnt}</div>
      </button>
    `);
  }

  let selectedDetailHtml = '';
  if (state.selectedExamWeek) {
    const list = examMap.get(state.selectedExamWeek) || [];
    selectedDetailHtml = `
      <div class="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <h4 class="text-xs font-bold text-indigo-900">第 ${state.selectedExamWeek} 週考試明細（${list.length} 科）</h4>
          <button id="btnFilterNoExamSelected" class="px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-semibold transition">
            篩選該週無考試課
          </button>
        </div>
        ${
          list.length
            ? `<ul class="space-y-1 text-[11px] text-slate-700">
                ${list.map((it) => `<li class="flex justify-between gap-2"><span>${escapeHtml(it.course.name)}</span><span class="font-semibold text-rose-700 shrink-0">${escapeHtml(it.label)}</span></li>`).join('')}
              </ul>`
            : `<p class="text-[11px] text-emerald-700 font-medium">本週目前無排定考試，適合安排報告或專題週。</p>`
        }
      </div>
    `;
  }

  return `
    <div class="space-y-3">
      ${
        busyWeeks.length
          ? `<div class="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-800">
              <strong>⚠ 考試熱區警示：</strong>${escapeHtml(busyWeeks.join('、'))}，建議點選週次並篩選避開撞考的選修課。
            </div>`
          : `<div class="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] text-emerald-800">
              ✓ 目前考試分布相對分散，無單週 ≥3 科集中考試。
            </div>`
      }
      <div class="grid grid-cols-6 gap-1.5">${gridCells.join('')}</div>
      <div class="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
        <div class="flex items-center gap-2">
          <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-slate-100 border border-slate-300"></span>0</span>
          <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-emerald-100 border border-emerald-300"></span>1-2</span>
          <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-amber-100 border border-amber-300"></span>3-4</span>
          <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-rose-100 border border-rose-300"></span>≥5 科</span>
        </div>
        <span>點擊週次查看明細</span>
      </div>
      ${selectedDetailHtml}
    </div>
  `;
}
