import copy
import json
import time
from typing import Any, Dict, List, Optional

from backend.config import (
    CAMPUSES,
    CORE_CATEGORIES,
    COURSE_TYPES,
    COURSES_FILE,
    DEPARTMENTS_FILE,
    GE_REASSIGNMENT_CODES,
    PERIODS,
    RULES_DIR,
    SPECIAL_FLAGS,
    UCAN_COMPETENCIES,
)
from backend.services.telemetry import telemetry


class CatalogCache:
    """In-memory read-only catalog cache (simulates Redis / CDN edge)."""

    def __init__(self) -> None:
        self.courses: List[Dict[str, Any]] = []
        self.courses_by_id: Dict[str, Dict[str, Any]] = {}
        self.departments: Dict[str, Any] = {}
        self.rules_by_dept: Dict[str, Dict[str, Any]] = {}
        self.rules_by_student: Dict[str, Dict[str, Any]] = {}
        self.loaded_at: float = 0.0
        self.reload()

    def reload(self) -> None:
        self.courses = json.loads(COURSES_FILE.read_text(encoding="utf-8"))
        self.courses_by_id = {c["id"]: c for c in self.courses}
        self.departments = json.loads(DEPARTMENTS_FILE.read_text(encoding="utf-8"))

        self.rules_by_dept = {}
        self.rules_by_student = {}
        for p in sorted(RULES_DIR.glob("*.json")):
            rule = json.loads(p.read_text(encoding="utf-8"))
            self.rules_by_dept[rule["department_id"]] = rule
            self.rules_by_student[rule["student_id"]] = rule
        self.loaded_at = time.time()

    def get_meta(self) -> Dict[str, Any]:
        student_profiles = [
            {
                "student_id": r["student_id"],
                "department_id": r["department_id"],
                "department_name": r["department_name"],
                "college_name": r["college_name"],
                "label": r["student_label"],
                "grade": r["grade"],
                "term": r["term"],
                "phase": r["phase"],
                "total_required_credits": r["total_required_credits"],
                "credit_min": r["credit_min"],
                "credit_max": r["credit_max"],
                "description": r["description"],
            }
            for r in sorted(
                self.rules_by_dept.values(),
                key=lambda x: {"medicine": 0, "dentistry": 1, "pharmacy": 2}.get(
                    x["department_id"], 99
                ),
            )
        ]
        return {
            "campuses": CAMPUSES,
            "course_types": COURSE_TYPES,
            "periods": PERIODS,
            "core_categories": CORE_CATEGORIES,
            "special_flags": SPECIAL_FLAGS,
            "ucan_competencies": UCAN_COMPETENCIES,
            "ge_codes": GE_REASSIGNMENT_CODES,
            "colleges": self.departments.get("colleges", []),
            "departments_profiles": student_profiles,
            "total_catalog_courses": len(self.courses),
            "cache_source": "IN_MEMORY_READ_CACHE (Simulated Redis/CDN)",
        }

    def decorate_course_for_college(
        self, course: Dict[str, Any], college_name: str, seat_info: Optional[Dict[str, int]] = None
    ) -> Dict[str, Any]:
        """Return course copy with dynamic college-relative cross-college / own-college tags."""
        c = copy.deepcopy(course)
        if seat_info:
            c["enrolled"] = seat_info["enrolled"]
            c["cap"] = seat_info["cap"]

        # Start from base tags (without crossCollege / ownCollege)
        tags = [t for t in c.get("tags", []) if t.get("key") not in ("crossCollege", "ownCollege")]
        is_own_college_ge = False
        if c.get("eligible_for_cross_college"):
            offering = c.get("offering_college", "")
            if offering and offering == college_name:
                is_own_college_ge = True
                tags.insert(
                    0,
                    {
                        "key": "ownCollege",
                        "label": f"本院通識（{offering}）",
                        "styleKey": "本院通識",
                        "credits": c["credits"],
                    },
                )
            else:
                tags.insert(
                    0,
                    {
                        "key": "crossCollege",
                        "label": "跨學院通識",
                        "styleKey": "跨學院通識",
                        "credits": c["credits"],
                    },
                )
        c["tags"] = tags
        c["isOwnCollegeGE"] = is_own_college_ge
        return c

    def get_course(
        self, course_id: str, college_name: str = "醫學院", seat_info: Optional[Dict[str, int]] = None
    ) -> Optional[Dict[str, Any]]:
        t0 = time.perf_counter()
        raw = self.courses_by_id.get(course_id)
        dt = (time.perf_counter() - t0) * 1000
        telemetry.record_cache_hit(dt, f"syllabus:{course_id}")
        if not raw:
            return None
        return self.decorate_course_for_college(raw, college_name, seat_info)

    def query_courses(
        self,
        *,
        college_name: str = "醫學院",
        seat_map: Optional[Dict[str, Dict[str, int]]] = None,
        search: str = "",
        campus: str = "all",
        dept: str = "all",
        course_type: str = "all",
        day: str = "all",
        period: str = "all",
        special_flag: str = "all",
        ucan: str = "all",
        ge_code: str = "all",
        no_exam_week: Optional[int] = None,
        record_telemetry: bool = True,
    ) -> Dict[str, Any]:
        t0 = time.perf_counter()
        q = (search or "").strip().lower()
        results: List[Dict[str, Any]] = []

        for raw in self.courses:
            if campus and campus != "all" and raw.get("campus") != campus:
                continue
            if dept and dept != "all" and raw.get("dept") != dept:
                continue
            if course_type and course_type != "all" and raw.get("type") != course_type:
                continue
            if special_flag and special_flag != "all" and special_flag not in raw.get("special_flags", []):
                continue
            if ucan and ucan != "all" and ucan not in raw.get("ucan", []):
                continue
            if ge_code and ge_code != "all" and raw.get("ge_domain_code") != ge_code:
                continue
            if no_exam_week is not None and 1 <= no_exam_week <= 18:
                if any(ex.get("w") == no_exam_week for ex in raw.get("exams", [])):
                    continue
            if day and day != "all":
                day_num = int(day)
                has_day = any(
                    s["d"] == day_num and (not period or period == "all" or period in s["p"])
                    for s in raw.get("slots", [])
                )
                if not has_day:
                    continue
            elif period and period != "all":
                if not any(period in s["p"] for s in raw.get("slots", [])):
                    continue

            if q:
                haystack = " ".join(
                    [
                        raw.get("id", ""),
                        raw.get("name", ""),
                        raw.get("teacher", ""),
                        raw.get("room", ""),
                        raw.get("dept", ""),
                        raw.get("offering_college", ""),
                        raw.get("summary", ""),
                        " ".join(raw.get("special_flags", [])),
                        " ".join(t.get("label", "") for t in raw.get("tags", [])),
                    ]
                ).lower()
                if q not in haystack:
                    continue

            seat_info = seat_map.get(raw["id"]) if seat_map else None
            results.append(self.decorate_course_for_college(raw, college_name, seat_info))

        dt = (time.perf_counter() - t0) * 1000
        if record_telemetry:
            desc_parts = []
            if q:
                desc_parts.append(f"q={q}")
            if campus != "all":
                desc_parts.append(campus)
            if special_flag != "all":
                desc_parts.append(special_flag)
            if no_exam_week:
                desc_parts.append(f"避開第{no_exam_week}週考")
            telemetry.record_cache_hit(
                dt, f"search({', '.join(desc_parts) if desc_parts else 'all'}) -> {len(results)}筆"
            )

        return {
            "courses": results,
            "total": len(results),
            "query_ms": round(dt, 3),
            "source": "CATALOG_READ_CACHE",
            "db_writes_triggered": 0,
        }


catalog_cache = CatalogCache()
