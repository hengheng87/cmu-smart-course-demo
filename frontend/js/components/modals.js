import { state } from '../state.js';
import { DAY_NAMES, TAG_STYLES, escapeHtml, formatNum, refreshIcons } from '../utils.js';

export function openModal(title, bodyHtml, footerHtml = '') {
  const modal = document.getElementById('genericModal');
  if (!modal) return;
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalBody').innerHTML = bodyHtml;
  document.getElementById('modalFooter').innerHTML =
    footerHtml ||
    `<button data-close-modal class="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold">關閉</button>`;
  modal.classList.remove('hidden');
  modal.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', closeModal));
  refreshIcons();
}

export function closeModal() {
  const modal = document.getElementById('genericModal');
  if (modal) modal.classList.add('hidden');
}

export function openSyllabusModal(course, isEnrolled, handlers) {
  const tagsHtml = (course.tags || [])
    .map(
      (t) =>
        `<span class="px-2 py-0.5 rounded border text-[11px] font-semibold ${TAG_STYLES[t.styleKey] || 'bg-slate-100 text-slate-700 border-slate-200'}">${escapeHtml(t.label)}</span>`
    )
    .join('');

  const weeksHtml = (course.weeks || [])
    .map(
      (wk) => `
      <tr class="${wk.exam ? 'bg-rose-50/70' : 'hover:bg-slate-50'}">
        <td class="px-3 py-1.5 font-mono text-xs font-bold ${wk.exam ? 'text-rose-700' : 'text-slate-500'} whitespace-nowrap">第 ${wk.w} 週</td>
        <td class="px-3 py-1.5 text-xs ${wk.exam ? 'font-bold text-rose-900' : 'text-slate-700'}">${escapeHtml(wk.topic)}</td>
        <td class="px-3 py-1.5 text-right whitespace-nowrap">
          ${
            wk.exam
              ? `<span class="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">${escapeHtml(wk.exam)}</span>`
              : `<span class="text-[10px] text-slate-400">授課</span>`
          }
        </td>
      </tr>
    `
    )
    .join('');

  const body = `
    <div class="space-y-4">
      <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="font-mono text-xs px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600">${escapeHtml(course.id)}</span>
          <span class="text-xs font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800">${escapeHtml(course.type)} · ${formatNum(course.credits)} 學分</span>
          <span class="text-xs text-slate-600">${escapeHtml(course.offering_college)} / ${escapeHtml(course.dept)}</span>
          ${tagsHtml}
        </div>
        <p class="text-xs text-slate-700 leading-relaxed">${escapeHtml(course.summary)}</p>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200 text-[11px] text-slate-600">
          <div><strong>教師：</strong>${escapeHtml(course.teacher)}</div>
          <div><strong>校區：</strong>${escapeHtml(course.campus)}</div>
          <div><strong>教室：</strong>${escapeHtml(course.room)}</div>
          <div><strong>時間：</strong>${escapeHtml(course.timeText)}</div>
        </div>
      </div>

      <div>
        <h4 class="text-xs font-bold text-slate-800 mb-2">18 週預計進度與考試週次（整合 courseinfo）</h4>
        <div class="rounded-xl border border-slate-200 overflow-hidden">
          <table class="w-full text-left">
            <tbody class="divide-y divide-slate-100">${weeksHtml}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const footer = isEnrolled
    ? `<button id="modalDropCourse" class="px-3.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold">退選此課程</button>
       <button data-close-modal class="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold">關閉</button>`
    : `<button id="modalAddCourse" class="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">+ 立即加選</button>
       <button data-close-modal class="px-4 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold">關閉</button>`;

  openModal(`${course.name}｜課程詳情與 18 週課綱`, body, footer);
  document.getElementById('modalAddCourse')?.addEventListener('click', async () => {
    closeModal();
    await handlers.onAddCourse(course.id);
  });
  document.getElementById('modalDropCourse')?.addEventListener('click', () => {
    closeModal();
    handlers.onRequestDrop(course.id);
  });
}

export function openSlotGroupModal(slotKey, courses, handlers) {
  const [d, p] = slotKey.split('-');
  const pObj = (state.meta?.periods || []).find((x) => x.id === p);
  const body = `
    <div class="space-y-2">
      <p class="text-xs text-slate-500">原課表會將這些課程全部垂直堆疊，本系統已自動摺疊，點擊即可查看各科 18 週課綱：</p>
      ${courses
        .map(
          (c) => `
        <div class="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 hover:bg-slate-50">
          <div>
            <div class="text-xs font-bold text-slate-900">${escapeHtml(c.name)}</div>
            <div class="text-[11px] text-slate-500 font-mono">${escapeHtml(c.id)} · ${formatNum(c.credits)} 學分 · ${escapeHtml(c.teacher)}</div>
          </div>
          <button data-slot-syllabus="${escapeHtml(c.id)}" class="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold">18週課綱</button>
        </div>
      `
        )
        .join('')}
    </div>
  `;
  openModal(`週${DAY_NAMES[Number(d)]} 第 ${pObj ? pObj.label : p} 節（${pObj ? `${pObj.start}–${pObj.end}` : ''}）共 ${courses.length} 門模組課程`, body);
  document.querySelectorAll('[data-slot-syllabus]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onOpenSyllabus(btn.dataset.slotSyllabus));
  });
}

export function openDropConfirmModal(course, willDropBelowMin, creditMin, afterCredits, onConfirm) {
  const body = `
    <div class="space-y-3 text-xs text-slate-700">
      <p>確定要退選 <strong class="text-slate-900">《${escapeHtml(course.name)}》</strong>（${escapeHtml(course.id)}，${formatNum(course.credits)} 學分）嗎？</p>
      ${
        course.type === '必修'
          ? `<div class="rounded-xl bg-rose-50 border border-rose-200 p-3 text-rose-800"><strong>⚠ 必修課程提醒：</strong>此課程為「必修」，退選後需留意是否影響擋修或畢業進度。</div>`
          : ''
      }
      ${
        willDropBelowMin
          ? `<div class="rounded-xl bg-amber-50 border border-amber-200 p-3 text-amber-800"><strong>⚠ 學分下限提醒：</strong>退選後總學分為 ${formatNum(afterCredits)} 學分，低於下限 ${formatNum(creditMin)} 學分（系統仍允許預選期間暫時調整）。</div>`
          : ''
      }
    </div>
  `;
  const footer = `
    <button data-close-modal class="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold">取消</button>
    <button id="btnConfirmDrop" class="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold">確認退選</button>
  `;
  openModal('退選確認', body, footer);
  document.getElementById('btnConfirmDrop')?.addEventListener('click', async () => {
    closeModal();
    await onConfirm();
  });
}

export function openPriorModal(onSave) {
  const ws = state.workspace;
  if (!ws) return;
  const base = ws.base_prior || {};
  const coreCats = state.meta?.core_categories || ['語文類', '人文藝術類', '社會科學類', '自然科學類', '運動知能類'];
  const rules = (ws.hidden_rules || []).filter((r) => r.key !== 'core');

  const coreChecks = coreCats
    .map((cat) => {
      const checked = (base.coreCategories || []).includes(cat) ? 'checked' : '';
      return `
        <label class="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer text-xs">
          <input type="checkbox" class="prior-core-chk rounded text-indigo-600" value="${escapeHtml(cat)}" ${checked} />
          <span>${escapeHtml(cat)}</span>
        </label>
      `;
    })
    .join('');

  const creditInputs = rules
    .map(
      (r) => `
      <label class="block">
        <span class="text-xs font-semibold text-slate-700">${escapeHtml(r.title)}（已修學分／目標 ${r.target}）</span>
        <input type="number" step="0.5" min="0" max="30" data-prior-key="${r.key}" value="${Number(base[r.key] || 0)}"
          class="prior-num-input mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-500 outline-none" />
      </label>
    `
    )
    .join('');

  const body = `
    <div class="space-y-4">
      <p class="text-xs text-slate-500">調整後將寫入 SQLite <code class="px-1 py-0.5 bg-slate-100 rounded">prior_state</code> 並重新計算所有畢業門檻（此為去識別示範用歷年基礎值）。</p>
      <div>
        <div class="text-xs font-bold text-slate-800 mb-2">五大核心通識（已修類別）</div>
        <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">${coreChecks}</div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${creditInputs}</div>
    </div>
  `;
  const footer = `
    <button data-close-modal class="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold">取消</button>
    <button id="btnSavePrior" class="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">儲存至資料庫並重算</button>
  `;
  openModal(`編輯歷年已修摘要｜${ws.student.department_name}`, body, footer);

  document.getElementById('btnSavePrior')?.addEventListener('click', async () => {
    const coreCategories = Array.from(document.querySelectorAll('.prior-core-chk:checked')).map((el) => el.value);
    const payload = {
      coreCategories,
      crossCollege: 0,
      english: 0,
      info: 0,
      humanities: 0,
      emi: 0,
      tcm: 0,
    };
    document.querySelectorAll('.prior-num-input').forEach((inp) => {
      payload[inp.dataset.priorKey] = Number(inp.value || 0);
    });
    closeModal();
    await onSave(payload);
  });
}

export function openAuditModal(metrics) {
  const tel = metrics?.telemetry || {};
  const logs = metrics?.recent_audit_logs || [];
  const body = `
    <div class="space-y-4">
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
        <div class="rounded-xl bg-indigo-50 border border-indigo-200 p-2.5">
          <div class="text-[10px] text-indigo-700 font-semibold">快取命中</div>
          <div class="text-lg font-extrabold text-indigo-900">${tel.catalog_cache_hits ?? 0}</div>
        </div>
        <div class="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5">
          <div class="text-[10px] text-emerald-700 font-semibold">OLTP 寫入</div>
          <div class="text-lg font-extrabold text-emerald-900">${tel.oltp_writes ?? 0}</div>
        </div>
        <div class="rounded-xl bg-amber-50 border border-amber-200 p-2.5">
          <div class="text-[10px] text-amber-700 font-semibold">衝堂／上限攔截</div>
          <div class="text-lg font-extrabold text-amber-900">${tel.oltp_conflicts_blocked ?? 0}</div>
        </div>
        <div class="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
          <div class="text-[10px] text-slate-600 font-semibold">平均快取耗時</div>
          <div class="text-lg font-extrabold text-slate-900">${tel.avg_cache_ms ?? 0} ms</div>
        </div>
      </div>

      <div>
        <h4 class="text-xs font-bold text-slate-800 mb-2">SQLite OLTP 交易稽核日誌（最近 ${logs.length} 筆）</h4>
        <div class="rounded-xl border border-slate-200 overflow-hidden max-h-72 overflow-y-auto slim-scroll">
          <table class="w-full text-xs text-left">
            <thead class="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th class="px-3 py-1.5">時間</th>
                <th class="px-3 py-1.5">動作</th>
                <th class="px-3 py-1.5">明細</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${logs
                .map(
                  (l) => `
                <tr>
                  <td class="px-3 py-1.5 font-mono text-[10px] text-slate-500 whitespace-nowrap">${escapeHtml((l.created_at || '').slice(11, 19))}</td>
                  <td class="px-3 py-1.5 font-mono text-[10px] font-bold text-indigo-700 whitespace-nowrap">${escapeHtml(l.action)}</td>
                  <td class="px-3 py-1.5 text-[11px] text-slate-700">${escapeHtml(l.detail)}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
  openModal('讀寫分離遙測與交易稽核日誌', body);
}
