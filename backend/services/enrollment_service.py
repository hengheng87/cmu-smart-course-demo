import sqlite3
import time
from pathlib import Path
from typing import Any, Dict, List

from backend.config import DB_PATH
from backend.database import get_connection, now_iso
from backend.services.catalog_cache import catalog_cache
from backend.services.telemetry import telemetry


class EnrollmentError(Exception):
    def __init__(self, message: str, status_code: int = 409, code: str = "CONFLICT") -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


def _find_conflicts(target_course: Dict[str, Any], enrolled_courses: List[Dict[str, Any]]) -> List[str]:
    occupied: Dict[str, List[Dict[str, Any]]] = {}
    for c in enrolled_courses:
        for s in c.get("slots", []):
            for p in s["p"]:
                key = f"{s['d']}-{p}"
                occupied.setdefault(key, []).append(c)

    conflict_names = []
    seen = set()
    for s in target_course.get("slots", []):
        for p in s["p"]:
            key = f"{s['d']}-{p}"
            for ex in occupied.get(key, []):
                # Allow integrated module courses to co-exist in shared block slots
                if target_course.get("isModule") and ex.get("isModule"):
                    continue
                if ex["name"] not in seen:
                    seen.add(ex["name"])
                    conflict_names.append(ex["name"])
    return conflict_names


def add_enrollment(student_id: str, course_id: str, db_path: Path = DB_PATH) -> Dict[str, Any]:
    t0 = time.perf_counter()
    target = catalog_cache.courses_by_id.get(course_id)
    if not target:
        raise EnrollmentError(f"找不到課程代碼：{course_id}", status_code=404, code="NOT_FOUND")

    ts = now_iso()
    conn = get_connection(db_path)
    try:
        conn.execute("BEGIN IMMEDIATE")
        student = conn.execute(
            "SELECT * FROM students WHERE student_id = ?", (student_id,)
        ).fetchone()
        if not student:
            conn.execute("ROLLBACK")
            raise EnrollmentError(f"找不到示範學生：{student_id}", status_code=404, code="NOT_FOUND")

        existing = conn.execute(
            "SELECT course_id FROM enrollments WHERE student_id = ?", (student_id,)
        ).fetchall()
        existing_ids = {r["course_id"] for r in existing}
        if course_id in existing_ids:
            conn.execute("ROLLBACK")
            telemetry.record_oltp_write(0, blocked=True)
            raise EnrollmentError(f"已選過《{target['name']}》，無須重複加選。", 409, "ALREADY_ENROLLED")

        seat_row = conn.execute(
            "SELECT enrolled_count, capacity FROM course_seats WHERE course_id = ?", (course_id,)
        ).fetchone()
        if not seat_row:
            conn.execute("ROLLBACK")
            raise EnrollmentError("課程名額主檔缺失", 500, "MISSING_SEATS")

        if int(seat_row["enrolled_count"]) >= int(seat_row["capacity"]):
            conn.execute("ROLLBACK")
            telemetry.record_oltp_write(0, blocked=True)
            raise EnrollmentError(f"《{target['name']}》名額已滿（{seat_row['enrolled_count']}/{seat_row['capacity']}）。", 409, "FULL")

        enrolled_courses = [
            catalog_cache.courses_by_id[cid]
            for cid in existing_ids
            if cid in catalog_cache.courses_by_id
        ]
        current_credits = sum(float(c["credits"]) for c in enrolled_courses)
        credit_max = float(student["credit_max"])
        if current_credits + float(target["credits"]) > credit_max:
            conn.execute("ROLLBACK")
            telemetry.record_oltp_write(0, blocked=True)
            raise EnrollmentError(
                f"超過學分上限（{credit_max:g} 學分）！目前 {current_credits:.1f} + 《{target['name']}》{target['credits']} = {current_credits + target['credits']:.1f} 學分。",
                409,
                "CREDIT_LIMIT",
            )

        conflicts = _find_conflicts(target, enrolled_courses)
        if conflicts:
            conn.execute("ROLLBACK")
            telemetry.record_oltp_write(0, blocked=True)
            raise EnrollmentError(
                f"無法加選《{target['name']}》：與「{'、'.join(conflicts)}」時段衝堂。",
                409,
                "TIME_CONFLICT",
            )

        conn.execute(
            "INSERT INTO enrollments (student_id, course_id, enrolled_at) VALUES (?, ?, ?)",
            (student_id, course_id, ts),
        )
        conn.execute(
            "UPDATE course_seats SET enrolled_count = enrolled_count + 1 WHERE course_id = ?",
            (course_id,),
        )
        conn.execute(
            """
            INSERT INTO audit_logs (student_id, action, target_id, status, detail, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                student_id,
                "ENROLL_ADD",
                course_id,
                "OK",
                f"加選《{target['name']}》（{target['credits']} 學分，名額 {seat_row['enrolled_count'] + 1}/{seat_row['capacity']}）",
                ts,
            ),
        )
        conn.execute("COMMIT")
        dt = (time.perf_counter() - t0) * 1000
        telemetry.record_oltp_write(dt, blocked=False)
        return {
            "ok": True,
            "message": f"已成功加選《{target['name']}》（+{target['credits']} 學分）",
            "warning": None,
            "tx_ms": round(dt, 3),
        }
    except EnrollmentError:
        raise
    except sqlite3.Error as exc:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise EnrollmentError(f"資料庫交易失敗：{exc}", 500, "DB_ERROR")
    finally:
        conn.close()


def drop_enrollment(student_id: str, course_id: str, db_path: Path = DB_PATH) -> Dict[str, Any]:
    t0 = time.perf_counter()
    target = catalog_cache.courses_by_id.get(course_id)
    course_name = target["name"] if target else course_id
    course_credits = float(target["credits"]) if target else 0.0
    ts = now_iso()

    conn = get_connection(db_path)
    try:
        conn.execute("BEGIN IMMEDIATE")
        student = conn.execute(
            "SELECT * FROM students WHERE student_id = ?", (student_id,)
        ).fetchone()
        if not student:
            conn.execute("ROLLBACK")
            raise EnrollmentError(f"找不到示範學生：{student_id}", 404, "NOT_FOUND")

        row = conn.execute(
            "SELECT 1 FROM enrollments WHERE student_id = ? AND course_id = ?",
            (student_id, course_id),
        ).fetchone()
        if not row:
            conn.execute("ROLLBACK")
            raise EnrollmentError(f"目前未選修《{course_name}》。", 404, "NOT_ENROLLED")

        conn.execute(
            "DELETE FROM enrollments WHERE student_id = ? AND course_id = ?",
            (student_id, course_id),
        )
        conn.execute(
            "UPDATE course_seats SET enrolled_count = MAX(0, enrolled_count - 1) WHERE course_id = ?",
            (course_id,),
        )
        remaining_rows = conn.execute(
            "SELECT course_id FROM enrollments WHERE student_id = ?", (student_id,)
        ).fetchall()
        remaining_credits = sum(
            float(catalog_cache.courses_by_id[r["course_id"]]["credits"])
            for r in remaining_rows
            if r["course_id"] in catalog_cache.courses_by_id
        )

        warning = None
        if remaining_credits < float(student["credit_min"]):
            warning = f"提醒：目前總學分 {remaining_credits:.1f} 低於學分下限 {float(student['credit_min']):g} 學分。"

        conn.execute(
            """
            INSERT INTO audit_logs (student_id, action, target_id, status, detail, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                student_id,
                "ENROLL_DROP",
                course_id,
                "OK",
                f"退選《{course_name}》（-{course_credits:g} 學分，剩餘 {remaining_credits:.1f} 學分）",
                ts,
            ),
        )
        conn.execute("COMMIT")
        dt = (time.perf_counter() - t0) * 1000
        telemetry.record_oltp_write(dt, blocked=False)
        return {
            "ok": True,
            "message": f"已退選《{course_name}》",
            "warning": warning,
            "tx_ms": round(dt, 3),
        }
    except EnrollmentError:
        raise
    except sqlite3.Error as exc:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise EnrollmentError(f"資料庫交易失敗：{exc}", 500, "DB_ERROR")
    finally:
        conn.close()
