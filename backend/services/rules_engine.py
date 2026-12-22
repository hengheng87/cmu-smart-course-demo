import json
from pathlib import Path
from typing import Any, Dict, List, Set

from backend.config import DB_PATH, GE_REASSIGNMENT_CODES
from backend.database import fetch_seat_map, get_connection
from backend.services.catalog_cache import catalog_cache
from backend.services.telemetry import telemetry


def compute_ge_reassignment_effects(
    ge_rows: List[Dict[str, Any]], college_name: str
) -> Dict[str, Any]:
    """Calculate how current vs default GE code assignments shift core categories and credits."""
    default_core: Set[str] = set()
    current_core: Set[str] = set()
    default_cross_college = 0.0
    current_cross_college = 0.0
    default_info = 0.0
    current_info = 0.0
    default_service = 0.0
    current_service = 0.0

    for row in ge_rows:
        credits = float(row["credits"])
        def_info = GE_REASSIGNMENT_CODES.get(row["default_code"], {})
        cur_info = GE_REASSIGNMENT_CODES.get(row["current_code"], {})

        if def_info.get("kind") == "core":
            default_core.add(def_info["core_category"])
        elif def_info.get("kind") == "college_ge":
            if def_info.get("college") and def_info.get("college") != college_name:
                default_cross_college += credits
        elif def_info.get("kind") == "info":
            default_info += credits
        elif def_info.get("kind") == "service":
            default_service += credits

        if cur_info.get("kind") == "core":
            current_core.add(cur_info["core_category"])
        elif cur_info.get("kind") == "college_ge":
            if cur_info.get("college") and cur_info.get("college") != college_name:
                current_cross_college += credits
        elif cur_info.get("kind") == "info":
            current_info += credits
        elif cur_info.get("kind") == "service":
            current_service += credits

    return {
        "added_core_categories": list(current_core - default_core),
        "removed_core_categories": list(default_core - current_core),
        "delta_cross_college": round(current_cross_college - default_cross_college, 1),
        "delta_info": round(current_info - default_info, 1),
        "delta_service": round(current_service - default_service, 1),
    }


def _effective_prior(
    base_prior: Dict[str, Any], ge_rows: List[Dict[str, Any]], college_name: str
) -> Dict[str, Any]:
    delta = compute_ge_reassignment_effects(ge_rows, college_name)
    core_set = set(base_prior.get("coreCategories", []))
    for cat in delta["removed_core_categories"]:
        core_set.discard(cat)
    for cat in delta["added_core_categories"]:
        core_set.add(cat)
    return {
        "coreCategories": sorted(core_set),
        "crossCollege": max(0.0, round(float(base_prior.get("crossCollege", 0)) + delta["delta_cross_college"], 1)),
        "english": float(base_prior.get("english", 0)),
        "info": max(0.0, round(float(base_prior.get("info", 0)) + delta["delta_info"], 1)),
        "humanities": float(base_prior.get("humanities", 0)),
        "emi": float(base_prior.get("emi", 0)),
        "tcm": float(base_prior.get("tcm", 0)),
        "_delta_service": delta["delta_service"],
    }


def _build_std702_summary(
    rule: Dict[str, Any],
    enrolled_courses: List[Dict[str, Any]],
    eff_prior: Dict[str, Any],
    base_prior: Dict[str, Any],
    grad_progress: Dict[str, Any],
) -> List[Dict[str, Any]]:
    planned_total = sum(float(c["credits"]) for c in enrolled_courses)
    planned_required = sum(float(c["credits"]) for c in enrolled_courses if c["type"] == "必修")
    planned_elective = sum(float(c["credits"]) for c in enrolled_courses if c["type"] == "選修")
    planned_ge = sum(float(c["credits"]) for c in enrolled_courses if c["type"] == "通識")

    planned_cross = grad_progress["crossCollege"]["planned"]
    planned_core_credits = sum(
        float(c["credits"])
        for c in enrolled_courses
        if any(t.get("key") == "core" for t in c.get("tags", []))
    )
    planned_english = grad_progress["english"]["planned"]
    planned_info = grad_progress["info"]["planned"]
    planned_humanities = grad_progress["humanities"]["planned"]
    planned_emi = grad_progress["emi"]["planned"]
    planned_tcm = grad_progress["tcm"]["planned"]

    info_delta = eff_prior["info"] - float(base_prior.get("info", 0))
    cross_delta = eff_prior["crossCollege"] - float(base_prior.get("crossCollege", 0))
    service_delta = eff_prior.get("_delta_service", 0.0)

    rows: List[Dict[str, Any]] = []
    for item in rule.get("official_summary_rules", []):
        cat = item["category"]
        req = float(item["required"])
        unit = item["unit"]
        prior_val = float(item.get("prior_earned", 0))
        planned_val = 0.0
        note = ""

        if cat == "本系總學分" or cat == "本校總學分":
            planned_val = planned_total
            note = f"含本學期預選 {planned_total:.1f} 學分"
        elif cat == "系定必修":
            planned_val = planned_required
        elif cat == "系定選修":
            planned_val = planned_elective
        elif cat == "通識學分":
            planned_val = planned_ge
            note = f"五大核心已涵蓋 {grad_progress['core']['prior'] + grad_progress['core']['planned']}/3 類"
        elif cat == "通識一核心、跨學院":
            prior_val = max(0.0, prior_val + cross_delta)
            planned_val = planned_cross + planned_core_credits
            note = f"跨院已修 {eff_prior['crossCollege']:.1f} + 預選 {planned_cross:.1f}（門檻 4）｜EMI 另計 {grad_progress['emi']['prior'] + planned_emi:.1f}/4"
        elif cat == "系定選修-醫學人文":
            planned_val = planned_humanities
        elif cat == "系定選修-中醫藥課程":
            planned_val = planned_tcm
        elif cat == "通識課程一英語文課程":
            planned_val = planned_english
        elif cat == "通識課程一資訊":
            prior_val = max(0.0, prior_val + info_delta)
            planned_val = planned_info
        elif cat == "通識課程一服務學習":
            prior_val = max(0.0, prior_val + service_delta)
        elif cat == "基本能力:英文能力":
            if prior_val >= 1:
                note = "檢定已通過"
            elif eff_prior["english"] + planned_english >= 4:
                note = "課程學分已達標，待登錄檢定證照"

        total_val = round(prior_val + planned_val, 1)
        passed = total_val >= req if req > 0 else True
        if unit == "通過":
            status_text = "通過" if prior_val >= req else "未通過"
        else:
            status_text = "通過" if passed else f"尚差 {round(req - total_val, 1):g}"

        rows.append(
            {
                "category": cat,
                "group": item.get("group", "其他"),
                "required": req,
                "unit": unit,
                "prior_earned": round(prior_val, 1),
                "current_planned": round(planned_val, 1),
                "total": total_val,
                "passed": passed,
                "status_text": status_text,
                "note": note,
            }
        )
    return rows


def build_student_workspace(student_id: str, db_path: Path = DB_PATH) -> Dict[str, Any]:
    telemetry.record_oltp_read()
    conn = get_connection(db_path)
    try:
        student_row = conn.execute(
            "SELECT * FROM students WHERE student_id = ?", (student_id,)
        ).fetchone()
        if not student_row:
            raise KeyError(f"找不到學生：{student_id}")
        student = dict(student_row)
        rule = catalog_cache.rules_by_dept[student["department_id"]]

        enrolled_rows = conn.execute(
            "SELECT course_id, enrolled_at FROM enrollments WHERE student_id = ? ORDER BY enrolled_at ASC",
            (student_id,),
        ).fetchall()
        enrolled_ids = [r["course_id"] for r in enrolled_rows]

        prior_row = conn.execute(
            "SELECT prior_json, updated_at FROM prior_state WHERE student_id = ?", (student_id,)
        ).fetchone()
        base_prior = json.loads(prior_row["prior_json"]) if prior_row else rule["default_prior"]

        ge_rows_raw = conn.execute(
            """
            SELECT record_id, year, term, course_name, credits, offering_college,
                   current_code, default_code, allowed_codes_json, updated_at
            FROM ge_reassignments
            WHERE student_id = ?
            ORDER BY year ASC, term ASC, record_id ASC
            """,
            (student_id,),
        ).fetchall()
        ge_rows = [
            {
                "record_id": r["record_id"],
                "year": r["year"],
                "term": r["term"],
                "course_name": r["course_name"],
                "credits": float(r["credits"]),
                "offering_college": r["offering_college"],
                "current_code": r["current_code"],
                "default_code": r["default_code"],
                "allowed_codes": json.loads(r["allowed_codes_json"]),
                "updated_at": r["updated_at"],
                "current_label": GE_REASSIGNMENT_CODES.get(r["current_code"], {}).get("label", r["current_code"]),
                "is_own_college": (
                    GE_REASSIGNMENT_CODES.get(r["current_code"], {}).get("kind") == "college_ge"
                    and GE_REASSIGNMENT_CODES.get(r["current_code"], {}).get("college") == student["college_name"]
                ),
            }
            for r in ge_rows_raw
        ]

        log_rows = conn.execute(
            """
            SELECT id, action, target_id, status, detail, created_at
            FROM audit_logs
            WHERE student_id = ?
            ORDER BY id DESC
            LIMIT 25
            """,
            (student_id,),
        ).fetchall()
        audit_logs = [dict(r) for r in log_rows]
    finally:
        conn.close()

    seat_map = fetch_seat_map(db_path)
    enrolled_courses = []
    for cid in enrolled_ids:
        raw = catalog_cache.courses_by_id.get(cid)
        if raw:
            enrolled_courses.append(
                catalog_cache.decorate_course_for_college(raw, student["college_name"], seat_map.get(cid))
            )

    eff_prior = _effective_prior(base_prior, ge_rows, student["college_name"])

    # Build 7 critical hidden graduation progress
    prior_core = set(eff_prior["coreCategories"])
    planned_core: Set[str] = set()
    for c in enrolled_courses:
        for t in c.get("tags", []):
            if t.get("key") == "core" and t.get("coreCategory") and t["coreCategory"] not in prior_core:
                planned_core.add(t["coreCategory"])

    grad_progress: Dict[str, Any] = {
        "core": {
            "prior": len(prior_core),
            "planned": len(planned_core),
            "priorList": sorted(prior_core),
            "plannedList": sorted(planned_core),
        }
    }

    for k in ["crossCollege", "english", "info", "humanities", "emi", "tcm"]:
        p_val = float(eff_prior.get(k, 0))
        pl_val = 0.0
        for c in enrolled_courses:
            for t in c.get("tags", []):
                if t.get("key") == k:
                    pl_val += float(t.get("credits", c["credits"]))
        grad_progress[k] = {
            "prior": round(p_val, 1),
            "planned": round(pl_val, 1),
        }

    total_credits = round(sum(float(c["credits"]) for c in enrolled_courses), 1)
    summary_table = _build_std702_summary(rule, enrolled_courses, eff_prior, base_prior, grad_progress)
    ge_effects = compute_ge_reassignment_effects(ge_rows, student["college_name"])

    # Table 4: Historical passed courses + current semester tentative (*) courses
    table4 = list(rule.get("curriculum_mapping_sample", []))
    for c in enrolled_courses:
        table4.append(
            {
                "category": (
                    "系定必修"
                    if c["type"] == "必修"
                    else ("通識課程" if c["type"] == "通識" else "系定選修")
                ),
                "req_term": f"{student['grade']}下",
                "code": c["id"],
                "req_name": c["name"],
                "req_type": c["type"],
                "req_credits": c["credits"],
                "pass_year": "115*",
                "pass_term": "2*",
                "pass_name": f"{c['name']}（預選暫定*）",
                "pass_type": c["type"],
                "pass_credits": c["credits"],
                "tentative": True,
            }
        )

    return {
        "student": student,
        "department_description": rule.get("description", ""),
        "total_required_credits": rule["total_required_credits"],
        "hidden_rules": rule["hidden_rules"],
        "enrolled_ids": enrolled_ids,
        "enrolled_courses": enrolled_courses,
        "total_credits": total_credits,
        "base_prior": base_prior,
        "effective_prior": {k: v for k, v in eff_prior.items() if not k.startswith("_")},
        "grad_progress": grad_progress,
        "std702": {
            "table1_ge_reassignments": ge_rows,
            "ge_effects": ge_effects,
            "table2_summary": summary_table,
            "table3_non_curriculum": rule.get("non_curriculum_courses", []),
            "table4_mapping": table4,
        },
        "audit_logs": audit_logs,
        "telemetry": telemetry.snapshot(),
    }
