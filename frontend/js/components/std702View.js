import { state } from '../state.js';
import { escapeHtml, formatNum } from '../utils.js';

let isTable4Composing = false;

export function updateStd702Table4(handlers) {
  const el = document.getElementById('viewStd702');
  if (!el || !state.workspace) return;
  const bodyEl = el.querySelector('#std702T4Body');
  const footerEl = el.querySelector('#std702T4Footer');
  if (!bodyEl || !footerEl) return;

  const table4 = state.workspace.std702?.table4_mapping || [];
  const q4 = (state.std702Table4Query || '').trim().toLowerCase();
  let filteredT4 = table4.filter((r) => {
    if (!q4) return true;
    return `${r.category} ${r.code} ${r.req_name} ${r.pass_name}`.toLowerCase().includes(q4);
  });
  const totalT4Count = filteredT4.length;
  if (!state.std702ShowAllTable4 && filteredT4.length > 10) {
    filteredT4 = filteredT4.slice(0, 10);
  }

  bodyEl.innerHTML = filteredT4.length
    ? filteredT4
        .map(
          (r) => `
        <tr class="${r.tentative ? 'bg-sky-50/40' : 'hover:bg-slate-50'}">
          <td class="px-3 py-2 text-slate-600">${escapeHtml(r.category)}</td>
          <td class="px-3 py-2 font-mono text-[11px] text-slate-500">${escapeHtml(r.code)}</td>
          <td class="px-3 py-2 font-medium text-slate-900">${escapeHtml(r.req_name)}</td>
          <td class="px-3 py-2 text-slate-600">${escapeHtml(r.req_type)} / ${formatNum(r.req_credits)}</td>
          <td class="px-3 py-2 font-mono text-slate-600">${escapeHtml(r.pass_year)}-${escapeHtml(r.pass_term)}</td>
          <td class="px-3 py-2 font-semibold ${r.tentative ? 'text-sky-700' : 'text-emerald-700'}">${escapeHtml(r.pass_name)}</td>
        </tr>
      `
        )
        .join('')
    : `<tr><td colspan="6" class="px-3 py-6 text-center text-xs text-slate-500">查無符合條件的科目</td></tr>`;

  footerEl.innerHTML =
    totalT4Count > 10
      ? `<div class="px-4 py-2 border-t border-slate-100 text-center">
          <button id="btnToggleT4All" class="text-xs font-semibold text-indigo-600 hover:text-indigo-800">
            ${state.std702ShowAllTable4 ? '收合為前 10 筆' : `展開全部 ${totalT4Count} 筆`}
          </button>
        </div>`
      : '';

  footerEl.querySelector('#btnToggleT4All')?.addEventListener('click', handlers.onToggleTable4All);
}

export function renderStd702View(handlers) {
  const el = document.getElementById('viewStd702');
  if (!el || !state.workspace || !state.meta) return;

  const ws = state.workspace;
  const student = ws.student;
  const std = ws.std702;
  const geCodes = state.meta.ge_codes || {};
  const table1 = std.table1_ge_reassignments || [];
  const table2 = std.table2_summary || [];
  const table3 = std.table3_non_curriculum || [];

  const totalRow = table2.find((r) => r.category === '本系總學分') || {
    required: ws.total_required_credits,
    prior_earned: 0,
    current_planned: ws.total_credits,
    total: ws.total_credits,
  };
  const basicAbilities = table2.filter((r) => r.group === '基本能力');
  const coreProgress = ws.grad_progress?.core || { prior: 0, planned: 0 };
  const emiProgress = ws.grad_progress?.emi || { prior: 0, planned: 0 };
  const crossProgress = ws.grad_progress?.crossCollege || { prior: 0, planned: 0 };

  // Compute live draft preview diff
  const draftChanges = [];
  for (const row of table1) {
    const draftCode = state.geDraft[row.record_id];
    if (draftCode && draftCode !== row.current_code) {
      draftChanges.push({
        course: row.course_name,
        from: `${row.current_code} ${geCodes[row.current_code]?.label || ''}`,
        to: `${draftCode} ${geCodes[draftCode]?.label || ''}`,
      });
    }
  }

  const totalPct = Math.min(100, (Number(totalRow.total || 0) / Math.max(1, Number(totalRow.required || 1))) * 100);
  const priorPct = Math.min(100, (Number(totalRow.prior_earned || 0) / Math.max(1, Number(totalRow.required || 1))) * 100);
  const plannedPct = Math.min(100 - priorPct, (Number(totalRow.current_planned || 0) / Math.max(1, Number(totalRow.required || 1))) * 100);

  el.innerHTML = `
    <div class="space-y-4">
      <!-- Top Summary Banner -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div class="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div class="flex items-center gap-2">
                <h2 class="text-lg font-bold text-slate-900">完整畢業審查紀錄（STD702 整合視圖）</h2>
                <span class="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-semibold">${escapeHtml(student.department_name)}</span>
              </div>
              <p class="text-xs text-slate-500 mt-1">${escapeHtml(ws.department_description)}</p>
            </div>
            <div class="text-right">
              <div class="text-2xl font-extrabold text-slate-900">${formatNum(totalRow.total)} <span class="text-sm font-medium text-slate-400">/ ${formatNum(totalRow.required)} 學分</span></div>
              <div class="text-[11px] text-slate-500">歷年 ${formatNum(totalRow.prior_earned)} + 本學期預選 ${formatNum(totalRow.current_planned)}</div>
            </div>
          </div>
          <div class="h-3 bg-slate-100 rounded-full overflow-hidden flex mt-3">
            <div class="h-full bg-emerald-500 transition-all duration-300" style="width:${priorPct}%"></div>
            <div class="h-full bg-sky-500 transition-all duration-300" style="width:${plannedPct}%"></div>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 mt-2 text-[11px] text-slate-600">
            <div class="flex items-center gap-4">
              <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-emerald-500"></span>歷年通過</span>
              <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-sky-500"></span>本學期預選（*暫定）</span>
            </div>
            <span>整體完成度 <strong>${totalPct.toFixed(1)}%</strong></span>
          </div>

          <!-- Hidden rule alert banner -->
          <div class="mt-4 rounded-xl bg-amber-50 border border-amber-200 p-3 flex flex-wrap items-center justify-between gap-2">
            <div class="text-xs text-amber-900">
              <strong>STD702 原系統盲點已自動補強：</strong>
              五大核心 <strong class="${coreProgress.prior + coreProgress.planned >= 3 ? 'text-emerald-700' : 'text-rose-700'}">${coreProgress.prior + coreProgress.planned}/3 類</strong> ｜
              跨學院通識 <strong class="${crossProgress.prior + crossProgress.planned >= 4 ? 'text-emerald-700' : 'text-rose-700'}">${formatNum(crossProgress.prior + crossProgress.planned)}/4 學分</strong> ｜
              EMI 課程 <strong class="${emiProgress.prior + emiProgress.planned >= 4 ? 'text-emerald-700' : 'text-rose-700'}">${formatNum(emiProgress.prior + emiProgress.planned)}/4 學分</strong>（原表未獨立列項）
            </div>
          </div>
        </div>

        <!-- 5 Basic Abilities -->
        <div class="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <h3 class="text-sm font-bold text-slate-900 flex items-center gap-1.5 mb-3">
            <i data-lucide="award" class="w-4 h-4 text-indigo-600"></i>
            <span>5 項基本能力檢核</span>
          </h3>
          <div class="space-y-2">
            ${basicAbilities
              .map((ab) => {
                const ok = ab.prior_earned >= ab.required;
                return `
                  <div class="flex items-center justify-between px-3 py-2 rounded-xl border ${
                    ok ? 'bg-emerald-50/70 border-emerald-200' : 'bg-rose-50/70 border-rose-200'
                  }">
                    <span class="text-xs font-semibold text-slate-800">${escapeHtml(ab.category.replace('基本能力:', ''))}</span>
                    <span class="text-[11px] font-bold px-2 py-0.5 rounded-full ${
                      ok ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
                    }">${ok ? '已通過' : '未通過'}</span>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      </div>

      <!-- Table 1: GE Domain Reassignment -->
      <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div class="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-bold text-slate-900">表格 1：通識領域課程歸屬表（一鍵切換試算並儲存至 SQLite）</h3>
            <p class="text-[11px] text-slate-500 mt-0.5">對應 STD702 官方代碼（0022–0043）；切換後儲存會即時同步更新「智慧選課工作台」左欄 7 大畢業門檻！</p>
          </div>
          <div class="flex items-center gap-2">
            ${
              draftChanges.length
                ? `<button id="btnDiscardGeDraft" class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-600">捨棄變更</button>`
                : ''
            }
            <button id="btnSaveGeReassign" class="px-3.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
              draftChanges.length
                ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm'
                : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
            }">
              <i data-lucide="save" class="w-3.5 h-3.5"></i>
              <span>儲存通識領域歸屬${draftChanges.length ? ` (${draftChanges.length})` : ''}</span>
            </button>
          </div>
        </div>
        ${
          draftChanges.length
            ? `<div class="px-5 py-2 bg-indigo-50 border-b border-indigo-200 text-xs text-indigo-800">
                <strong>尚有 ${draftChanges.length} 筆未儲存試算變更：</strong>
                ${draftChanges.map((d) => `${escapeHtml(d.course)}（${escapeHtml(d.from)} → ${escapeHtml(d.to)}）`).join('；')}
              </div>`
            : ''
        }
        <div class="overflow-x-auto">
          <table class="w-full text-xs text-left">
            <thead class="bg-slate-50/70 text-slate-600 border-b border-slate-200">
              <tr>
                <th class="px-4 py-2.5 font-semibold">學年度/學期</th>
                <th class="px-4 py-2.5 font-semibold">通識課程名稱</th>
                <th class="px-4 py-2.5 font-semibold">開課學院</th>
                <th class="px-4 py-2.5 font-semibold">學分</th>
                <th class="px-4 py-2.5 font-semibold">目前歸屬通識領域（可切換試算）</th>
                <th class="px-4 py-2.5 font-semibold">狀態標記</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${table1
                .map((row) => {
                  const val = state.geDraft[row.record_id] ?? row.current_code;
                  const isDirty = val !== row.current_code;
                  const info = geCodes[val] || {};
                  const isOwn = info.kind === 'college_ge' && info.college === student.college_name;
                  return `
                    <tr class="${isDirty ? 'bg-indigo-50/40' : 'hover:bg-slate-50'}">
                      <td class="px-4 py-2.5 font-mono text-slate-600">${escapeHtml(row.year)}-${escapeHtml(row.term)}</td>
                      <td class="px-4 py-2.5 font-bold text-slate-900">${escapeHtml(row.course_name)}</td>
                      <td class="px-4 py-2.5 text-slate-600">${escapeHtml(row.offering_college)}</td>
                      <td class="px-4 py-2.5 font-semibold text-slate-800">${formatNum(row.credits)}</td>
                      <td class="px-4 py-2.5">
                        <select data-ge-record="${escapeHtml(row.record_id)}" class="rounded-lg border ${
                          isDirty ? 'border-indigo-400 bg-white ring-1 ring-indigo-200' : 'border-slate-200 bg-white'
                        } px-2.5 py-1.5 text-xs text-slate-800 focus:border-indigo-500 outline-none">
                          ${row.allowed_codes
                            .map((code) => {
                              const label = geCodes[code]?.label || code;
                              return `<option value="${code}" ${val === code ? 'selected' : ''}>${code}｜${escapeHtml(label)}</option>`;
                            })
                            .join('')}
                        </select>
                      </td>
                      <td class="px-4 py-2.5">
                        ${
                          isOwn
                            ? `<span class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">本院通識</span>`
                            : info.kind === 'core'
                              ? `<span class="px-2 py-0.5 rounded bg-teal-100 text-teal-800 text-[10px] font-bold">核心：${escapeHtml(info.core_category)}</span>`
                              : info.kind === 'college_ge'
                                ? `<span class="px-2 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-bold">可計跨院</span>`
                                : `<span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">${escapeHtml(info.kind || '')}</span>`
                        }
                        ${isDirty ? `<span class="ml-1 px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold">待儲存</span>` : ''}
                      </td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Table 2: Official 22-row Credit Summary -->
      <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div class="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div>
            <h3 class="text-sm font-bold text-slate-900">表格 2：學生課程學分總表（完整 ${table2.length} 項官方分類）</h3>
            <p class="text-[11px] text-slate-500 mt-0.5">原 STD702 備註欄皆空白；本系統自動補上跨院／五大核心／EMI 即時試算說明</p>
          </div>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-xs text-left">
            <thead class="bg-slate-50/70 text-slate-600 border-b border-slate-200">
              <tr>
                <th class="px-4 py-2.5 font-semibold">課程規畫分類</th>
                <th class="px-3 py-2.5 font-semibold text-right">應修</th>
                <th class="px-3 py-2.5 font-semibold text-right">歷年取得</th>
                <th class="px-3 py-2.5 font-semibold text-right">本學期預選</th>
                <th class="px-3 py-2.5 font-semibold text-right">合計</th>
                <th class="px-3 py-2.5 font-semibold text-center">是否通過</th>
                <th class="px-4 py-2.5 font-semibold">智慧備註</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${table2
                .map(
                  (r) => `
                <tr class="hover:bg-slate-50 ${r.category === '本系總學分' ? 'bg-indigo-50/35 font-semibold' : ''}">
                  <td class="px-4 py-2 text-slate-900">${escapeHtml(r.category)}</td>
                  <td class="px-3 py-2 text-right font-mono text-slate-700">${formatNum(r.required)} <span class="text-[10px] text-slate-400">${escapeHtml(r.unit === '通過' ? '' : '')}</span></td>
                  <td class="px-3 py-2 text-right font-mono text-emerald-700">${formatNum(r.prior_earned)}</td>
                  <td class="px-3 py-2 text-right font-mono text-sky-700">${r.current_planned > 0 ? `+${formatNum(r.current_planned)}` : '—'}</td>
                  <td class="px-3 py-2 text-right font-mono font-bold text-slate-900">${formatNum(r.total)}</td>
                  <td class="px-3 py-2 text-center">
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      r.passed ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                    }">${escapeHtml(r.status_text)}</span>
                  </td>
                  <td class="px-4 py-2 text-[11px] text-slate-500">${escapeHtml(r.note || '—')}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Table 3 & Table 4 -->
      <div class="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div class="px-4 py-3 border-b border-slate-200 bg-slate-50">
            <h3 class="text-sm font-bold text-slate-900">表格 3：非課規課程（${table3.length} 筆）</h3>
          </div>
          <div class="p-4 space-y-2">
            ${
              table3.length
                ? table3
                    .map(
                      (r) => `
                <div class="rounded-xl border border-slate-200 p-3">
                  <div class="flex justify-between gap-2 text-xs">
                    <span class="font-bold text-slate-900">${escapeHtml(r.course_name)}</span>
                    <span class="font-semibold text-indigo-700 shrink-0">${formatNum(r.credits)} 學分</span>
                  </div>
                  <div class="text-[11px] text-slate-500 mt-1">${escapeHtml(r.category)} · ${escapeHtml(r.note)}</div>
                </div>
              `
                    )
                    .join('')
                : `<p class="text-xs text-slate-500">無資料</p>`
            }
          </div>
        </div>

        <div class="xl:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div class="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-sm font-bold text-slate-900">表格 4：通過科目對照課規表（*表示預選暫定）</h3>
            <input id="std702T4Search" type="text" value="${escapeHtml(state.std702Table4Query)}" placeholder="搜尋課號／課名／類別..."
              class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs outline-none focus:border-indigo-500 w-48" />
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-xs text-left">
              <thead class="bg-slate-50/70 text-slate-600 border-b border-slate-200">
                <tr>
                  <th class="px-3 py-2 font-semibold">類別</th>
                  <th class="px-3 py-2 font-semibold">課號</th>
                  <th class="px-3 py-2 font-semibold">應修課名</th>
                  <th class="px-3 py-2 font-semibold">修別/學分</th>
                  <th class="px-3 py-2 font-semibold">學期</th>
                  <th class="px-3 py-2 font-semibold">已通過／暫定科目</th>
                </tr>
              </thead>
              <tbody id="std702T4Body" class="divide-y divide-slate-100"></tbody>
            </table>
          </div>
          <div id="std702T4Footer"></div>
        </div>
      </div>
    </div>
  `;

  updateStd702Table4(handlers);

  el.querySelectorAll('[data-ge-record]').forEach((sel) => {
    sel.addEventListener('change', (e) => {
      handlers.onDraftGeChange(e.target.dataset.geRecord, e.target.value);
    });
  });
  el.querySelector('#btnSaveGeReassign')?.addEventListener('click', handlers.onSaveGeReassignments);
  el.querySelector('#btnDiscardGeDraft')?.addEventListener('click', handlers.onDiscardGeDraft);

  const t4Search = el.querySelector('#std702T4Search');
  if (t4Search) {
    t4Search.addEventListener('compositionstart', () => {
      isTable4Composing = true;
    });
    t4Search.addEventListener('compositionend', (e) => {
      isTable4Composing = false;
      handlers.onTable4Search(e.target.value);
    });
    t4Search.addEventListener('input', (e) => {
      if (isTable4Composing || e.isComposing) return;
      handlers.onTable4Search(e.target.value);
    });
  }
}
