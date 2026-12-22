import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Any, List

from backend.config import COURSES_FILE, DB_PATH, RULES_DIR


def now_iso() -> str:
    return datetime.now(timezone(offset=__import__("datetime").timedelta(hours=8))).isoformat(timespec="seconds")


def get_connection(db_path: Path = DB_PATH) -> sqlite3.Connection:
    conn = sqlite3.connect(str(db_path), timeout=10.0, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


def init_db(db_path: Path = DB_PATH) -> None:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = get_connection(db_path)
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS students (
                student_id TEXT PRIMARY KEY,
                department_id TEXT NOT NULL,
                department_name TEXT NOT NULL,
                college_name TEXT NOT NULL,
                label TEXT NOT NULL,
                grade INTEGER NOT NULL,
                term TEXT NOT NULL,
                credit_min REAL NOT NULL,
                credit_max REAL NOT NULL
            );

            CREATE TABLE IF NOT EXISTS course_seats (
                course_id TEXT PRIMARY KEY,
                enrolled_count INTEGER NOT NULL,
                capacity INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS enrollments (
                student_id TEXT NOT NULL,
                course_id TEXT NOT NULL,
                enrolled_at TEXT NOT NULL,
                PRIMARY KEY (student_id, course_id),
                FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS prior_state (
                student_id TEXT PRIMARY KEY,
                prior_json TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS ge_reassignments (
                student_id TEXT NOT NULL,
                record_id TEXT NOT NULL,
                year TEXT NOT NULL,
                term TEXT NOT NULL,
                course_name TEXT NOT NULL,
                credits REAL NOT NULL,
                offering_college TEXT NOT NULL,
                current_code TEXT NOT NULL,
                default_code TEXT NOT NULL,
                allowed_codes_json TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (student_id, record_id),
                FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS audit_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                student_id TEXT NOT NULL,
                action TEXT NOT NULL,
                target_id TEXT,
                status TEXT NOT NULL,
                detail TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )
    finally:
        conn.close()


def _load_all_rules() -> List[Dict[str, Any]]:
    rules: List[Dict[str, Any]] = []
    for p in sorted(RULES_DIR.glob("*.json")):
        rules.append(json.loads(p.read_text(encoding="utf-8")))
    return rules


def _load_courses() -> List[Dict[str, Any]]:
    return json.loads(COURSES_FILE.read_text(encoding="utf-8"))


def seed_demo_data(force: bool = False, db_path: Path = DB_PATH) -> None:
    init_db(db_path)
    rules = _load_all_rules()
    courses = _load_courses()
    ts = now_iso()

    conn = get_connection(db_path)
    try:
        existing_students = conn.execute("SELECT COUNT(*) FROM students").fetchone()[0]
        if existing_students > 0 and not force:
            # Ensure any newly added courses exist in course_seats
            conn.execute("BEGIN IMMEDIATE")
            for c in courses:
                conn.execute(
                    "INSERT OR IGNORE INTO course_seats (course_id, enrolled_count, capacity) VALUES (?, ?, ?)",
                    (c["id"], int(c.get("enrolled", 0)), int(c.get("cap", 50))),
                )
            conn.execute("COMMIT")
            return

        conn.execute("BEGIN IMMEDIATE")
        if force:
            conn.execute("DELETE FROM audit_logs")
            conn.execute("DELETE FROM ge_reassignments")
            conn.execute("DELETE FROM prior_state")
            conn.execute("DELETE FROM enrollments")
            conn.execute("DELETE FROM course_seats")
            conn.execute("DELETE FROM students")

        for c in courses:
            conn.execute(
                "INSERT INTO course_seats (course_id, enrolled_count, capacity) VALUES (?, ?, ?)",
                (c["id"], int(c.get("enrolled", 0)), int(c.get("cap", 50))),
            )

        for r in rules:
            conn.execute(
                """
                INSERT INTO students
                (student_id, department_id, department_name, college_name, label, grade, term, credit_min, credit_max)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    r["student_id"],
                    r["department_id"],
                    r["department_name"],
                    r["college_name"],
                    r["student_label"],
                    int(r["grade"]),
                    r["term"],
                    float(r["credit_min"]),
                    float(r["credit_max"]),
                ),
            )
            for cid in r.get("default_enrolled_ids", []):
                conn.execute(
                    "INSERT OR IGNORE INTO enrollments (student_id, course_id, enrolled_at) VALUES (?, ?, ?)",
                    (r["student_id"], cid, ts),
                )
            conn.execute(
                "INSERT INTO prior_state (student_id, prior_json, updated_at) VALUES (?, ?, ?)",
                (r["student_id"], json.dumps(r["default_prior"], ensure_ascii=False), ts),
            )
            for ge in r.get("default_ge_courses", []):
                conn.execute(
                    """
                    INSERT INTO ge_reassignments
                    (student_id, record_id, year, term, course_name, credits, offering_college,
                     current_code, default_code, allowed_codes_json, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        r["student_id"],
                        ge["record_id"],
                        ge["year"],
                        ge["term"],
                        ge["course_name"],
                        float(ge["credits"]),
                        ge["offering_college"],
                        ge["current_code"],
                        ge["default_code"],
                        json.dumps(ge["allowed_codes"], ensure_ascii=False),
                        ts,
                    ),
                )
            conn.execute(
                """
                INSERT INTO audit_logs (student_id, action, target_id, status, detail, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    r["student_id"],
                    "SEED_INIT",
                    r["department_id"],
                    "OK",
                    f"初始化去識別示範資料（{r['department_name']}，預選 {len(r.get('default_enrolled_ids', []))} 門）",
                    ts,
                ),
            )
        conn.execute("COMMIT")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise
    finally:
        conn.close()


def reset_student(student_id: str, db_path: Path = DB_PATH) -> Dict[str, Any]:
    rules = {r["student_id"]: r for r in _load_all_rules()}
    if student_id not in rules:
        raise KeyError(f"找不到示範學生：{student_id}")
    rule = rules[student_id]
    courses_map = {c["id"]: c for c in _load_courses()}
    ts = now_iso()

    conn = get_connection(db_path)
    try:
        conn.execute("BEGIN IMMEDIATE")
        old_rows = conn.execute(
            "SELECT course_id FROM enrollments WHERE student_id = ?", (student_id,)
        ).fetchall()
        old_ids = {row["course_id"] for row in old_rows}
        new_ids = set(rule.get("default_enrolled_ids", []))

        # Reconcile seat deltas so reset stays consistent for seats
        for cid in old_ids - new_ids:
            conn.execute(
                "UPDATE course_seats SET enrolled_count = MAX(0, enrolled_count - 1) WHERE course_id = ?",
                (cid,),
            )
        for cid in new_ids - old_ids:
            cap = int(courses_map.get(cid, {}).get("cap", 50))
            conn.execute(
                "UPDATE course_seats SET enrolled_count = MIN(?, enrolled_count + 1) WHERE course_id = ?",
                (cap, cid),
            )

        conn.execute("DELETE FROM enrollments WHERE student_id = ?", (student_id,))
        for cid in rule.get("default_enrolled_ids", []):
            conn.execute(
                "INSERT INTO enrollments (student_id, course_id, enrolled_at) VALUES (?, ?, ?)",
                (student_id, cid, ts),
            )

        conn.execute(
            "UPDATE prior_state SET prior_json = ?, updated_at = ? WHERE student_id = ?",
            (json.dumps(rule["default_prior"], ensure_ascii=False), ts, student_id),
        )

        conn.execute("DELETE FROM ge_reassignments WHERE student_id = ?", (student_id,))
        for ge in rule.get("default_ge_courses", []):
            conn.execute(
                """
                INSERT INTO ge_reassignments
                (student_id, record_id, year, term, course_name, credits, offering_college,
                 current_code, default_code, allowed_codes_json, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    student_id,
                    ge["record_id"],
                    ge["year"],
                    ge["term"],
                    ge["course_name"],
                    float(ge["credits"]),
                    ge["offering_college"],
                    ge["current_code"],
                    ge["default_code"],
                    json.dumps(ge["allowed_codes"], ensure_ascii=False),
                    ts,
                ),
            )

        conn.execute(
            """
            INSERT INTO audit_logs (student_id, action, target_id, status, detail, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                student_id,
                "RESET_DEMO",
                rule["department_id"],
                "OK",
                f"已重置 {rule['department_name']} 示範狀態至初始預選 ({len(new_ids)} 門)",
                ts,
            ),
        )
        conn.execute("COMMIT")
        return {"student_id": student_id, "department_id": rule["department_id"], "reset_at": ts}
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise
    finally:
        conn.close()


def fetch_seat_map(db_path: Path = DB_PATH) -> Dict[str, Dict[str, int]]:
    conn = get_connection(db_path)
    try:
        rows = conn.execute("SELECT course_id, enrolled_count, capacity FROM course_seats").fetchall()
        return {
            r["course_id"]: {"enrolled": int(r["enrolled_count"]), "cap": int(r["capacity"])}
            for r in rows
        }
    finally:
        conn.close()
