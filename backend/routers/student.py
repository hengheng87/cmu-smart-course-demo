import json
import time
from fastapi import APIRouter, HTTPException

from backend.config import GE_REASSIGNMENT_CODES
from backend.database import get_connection, now_iso, reset_student
from backend.models import GEReassignmentUpdateRequest, PriorUpdateRequest
from backend.services.rules_engine import build_student_workspace
from backend.services.telemetry import telemetry

router = APIRouter(prefix="/api/student", tags=["Student & STD702"])


@router.get("/{student_id}/workspace")
def get_workspace(student_id: str):
    try:
        return build_student_workspace(student_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.put("/{student_id}/prior")
def update_prior(student_id: str, payload: PriorUpdateRequest):
    t0 = time.perf_counter()
    ts = now_iso()
    conn = get_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        student = conn.execute(
            "SELECT student_id FROM students WHERE student_id = ?", (student_id,)
        ).fetchone()
        if not student:
            conn.execute("ROLLBACK")
            raise HTTPException(status_code=404, detail=f"找不到學生：{student_id}")

        conn.execute(
            "UPDATE prior_state SET prior_json = ?, updated_at = ? WHERE student_id = ?",
            (json.dumps(payload.model_dump(), ensure_ascii=False), ts, student_id),
        )
        conn.execute(
            """
            INSERT INTO audit_logs (student_id, action, target_id, status, detail, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                student_id,
                "PRIOR_UPDATE",
                "STD702_PRIOR",
                "OK",
                f"更新歷年已修摘要（核心 {len(payload.coreCategories)} 類、跨院 {payload.crossCollege:g}、EMI {payload.emi:g}）",
                ts,
            ),
        )
        conn.execute("COMMIT")
        telemetry.record_oltp_write((time.perf_counter() - t0) * 1000)
    finally:
        conn.close()

    return {
        "ok": True,
        "message": "已儲存歷年已修紀錄並重新計算畢業門檻",
        "workspace": build_student_workspace(student_id),
    }


@router.put("/{student_id}/ge-reassignments")
def update_ge_reassignments(student_id: str, payload: GEReassignmentUpdateRequest):
    t0 = time.perf_counter()
    ts = now_iso()
    conn = get_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        student = conn.execute(
            "SELECT student_id FROM students WHERE student_id = ?", (student_id,)
        ).fetchone()
        if not student:
            conn.execute("ROLLBACK")
            raise HTTPException(status_code=404, detail=f"找不到學生：{student_id}")

        changed = []
        for item in payload.items:
            if item.current_code not in GE_REASSIGNMENT_CODES:
                conn.execute("ROLLBACK")
                raise HTTPException(status_code=400, detail=f"不合法的通識領域代碼：{item.current_code}")
            row = conn.execute(
                "SELECT course_name, current_code FROM ge_reassignments WHERE student_id = ? AND record_id = ?",
                (student_id, item.record_id),
            ).fetchone()
            if not row:
                continue
            if row["current_code"] != item.current_code:
                conn.execute(
                    "UPDATE ge_reassignments SET current_code = ?, updated_at = ? WHERE student_id = ? AND record_id = ?",
                    (item.current_code, ts, student_id, item.record_id),
                )
                label = GE_REASSIGNMENT_CODES[item.current_code]["label"]
                changed.append(f"{row['course_name']} → {item.current_code}({label})")

        detail = (
            f"儲存 STD702 通識歸屬變更：{'；'.join(changed)}"
            if changed
            else "儲存 STD702 通識歸屬（無欄位變動）"
        )
        conn.execute(
            """
            INSERT INTO audit_logs (student_id, action, target_id, status, detail, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (student_id, "GE_REASSIGN", "STD702_TABLE1", "OK", detail, ts),
        )
        conn.execute("COMMIT")
        telemetry.record_oltp_write((time.perf_counter() - t0) * 1000)
    finally:
        conn.close()

    return {
        "ok": True,
        "changed_count": len(changed),
        "message": f"已儲存通識領域歸屬（共更新 {len(changed)} 筆）" if changed else "通識領域歸屬已確認（無變動）",
        "workspace": build_student_workspace(student_id),
    }


@router.post("/{student_id}/reset")
def reset_student_demo(student_id: str):
    t0 = time.perf_counter()
    try:
        reset_student(student_id)
        telemetry.record_oltp_write((time.perf_counter() - t0) * 1000)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    return {
        "ok": True,
        "message": "已重置該系所示範資料回初始狀態",
        "workspace": build_student_workspace(student_id),
    }
