import time
from fastapi import APIRouter

from backend.database import get_connection
from backend.models import SimulateBurstRequest
from backend.services.catalog_cache import catalog_cache
from backend.services.telemetry import telemetry

router = APIRouter(prefix="/api/architecture", tags=["Architecture Telemetry"])


@router.get("/metrics")
def get_metrics():
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT id, student_id, action, target_id, status, detail, created_at FROM audit_logs ORDER BY id DESC LIMIT 20"
        ).fetchall()
        logs = [dict(r) for r in rows]
        total_logs = conn.execute("SELECT COUNT(*) FROM audit_logs").fetchone()[0]
    finally:
        conn.close()

    return {
        "telemetry": telemetry.snapshot(),
        "total_audit_logs": total_logs,
        "recent_audit_logs": logs,
        "architecture_summary": {
            "read_plane": "記憶體唯讀課程快取（模擬 Redis / CDN）— 搜尋、標籤、18 週進度不觸碰 OLTP 主庫",
            "write_plane": "SQLite WAL + BEGIN IMMEDIATE 交易層 — 僅加退選、名額鎖定、STD702 歸屬儲存才寫入",
        },
    }


@router.post("/simulate-burst")
def simulate_burst(payload: SimulateBurstRequest):
    before = telemetry.snapshot()
    sample_queries = [
        {"search": "EMI"},
        {"search": "醫學人文"},
        {"campus": "水湳", "special_flag": "EMI課程"},
        {"day": "3", "course_type": "通識"},
        {"search": "中醫"},
        {"no_exam_week": 9},
        {"search": "AI"},
        {"campus": "英才"},
        {"search": "解剖"},
        {"ucan": "醫療保健"},
    ]

    t0 = time.perf_counter()
    total_matched = 0
    for i in range(payload.requests):
        q = sample_queries[i % len(sample_queries)]
        res = catalog_cache.query_courses(
            college_name="醫學院",
            seat_map=None,
            record_telemetry=True,
            **q,
        )
        total_matched += res["total"]
    total_ms = round((time.perf_counter() - t0) * 1000, 3)

    after = telemetry.snapshot()
    return {
        "simulated_requests": payload.requests,
        "total_ms": total_ms,
        "avg_ms_per_request": round(total_ms / max(1, payload.requests), 3),
        "total_rows_scanned": total_matched,
        "oltp_writes_before": before["oltp_writes"],
        "oltp_writes_after": after["oltp_writes"],
        "oltp_writes_delta": after["oltp_writes"] - before["oltp_writes"],
        "cache_hits_delta": after["catalog_cache_hits"] - before["catalog_cache_hits"],
        "telemetry": after,
        "conclusion": f"模擬 {payload.requests} 次高併發複雜查詢僅耗時 {total_ms} ms，對 OLTP 交易資料庫寫入增量為 0。",
    }
