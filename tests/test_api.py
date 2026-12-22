import pytest
from fastapi.testclient import TestClient

from backend.database import seed_demo_data
from backend.main import app
from backend.services.catalog_cache import catalog_cache
from backend.services.telemetry import telemetry


@pytest.fixture()
def client():
    seed_demo_data(force=True)
    catalog_cache.reload()
    with TestClient(app) as c:
        yield c


def test_health_and_meta(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["catalog_courses"] >= 35

    meta = client.get("/api/catalog/meta")
    assert meta.status_code == 200
    body = meta.json()
    assert len(body["departments_profiles"]) == 3
    assert len(body["colleges"]) >= 10
    assert "0022" in body["ge_codes"]
    assert "0042" in body["ge_codes"]


def test_catalog_read_cache_and_zero_oltp_writes(client):
    before_writes = telemetry.snapshot()["oltp_writes"]
    before_hits = telemetry.snapshot()["catalog_cache_hits"]

    # Chinese course name fuzzy search works
    r = client.get("/api/catalog/courses", params={"search": "生理學", "college": "醫學院"})
    assert r.status_code == 200
    assert any("生理學" in c["name"] for c in r.json()["courses"])

    # Exclude week 9 exams
    r2 = client.get("/api/catalog/courses", params={"no_exam_week": 9, "college": "醫學院"})
    assert r2.status_code == 200
    for c in r2.json()["courses"]:
        assert all(ex["w"] != 9 for ex in c["exams"])

    # Course with slash in ID via :path
    detail = client.get("/api/catalog/courses/01U000382/AB")
    assert detail.status_code == 200
    assert len(detail.json()["weeks"]) == 18

    after = telemetry.snapshot()
    assert after["catalog_cache_hits"] > before_hits
    assert after["oltp_writes"] == before_writes


def test_oltp_enroll_conflict_module_and_drop(client):
    # Reset med student
    client.post("/api/student/stu_med_01/reset")
    ws0 = client.get("/api/student/stu_med_01/workspace").json()
    assert ws0["total_credits"] == 17.0
    assert len(ws0["enrolled_ids"]) == 14

    # 1. Conflict block: GEU00604/01 overlaps with 01U000631/AB (Wed 5-6)
    r_conflict = client.post(
        "/api/enrollments/add",
        json={"student_id": "stu_med_01", "course_id": "GEU00604/01"},
    )
    assert r_conflict.status_code == 409
    assert r_conflict.json()["detail"]["code"] == "TIME_CONFLICT"

    # 2. Module co-existence allowed: 01U001172/AB (5 credits)
    r_mod = client.post(
        "/api/enrollments/add",
        json={"student_id": "stu_med_01", "course_id": "01U001172/AB"},
    )
    assert r_mod.status_code == 200
    assert r_mod.json()["workspace"]["total_credits"] == 22.0

    # 3. Duplicate enrollment rejected
    r_dup = client.post(
        "/api/enrollments/add",
        json={"student_id": "stu_med_01", "course_id": "01U001172/AB"},
    )
    assert r_dup.status_code == 409
    assert r_dup.json()["detail"]["code"] == "ALREADY_ENROLLED"

    # 4. Normal elective enrollment updates seat count
    before_course = client.get("/api/catalog/courses/GEU00102/01").json()
    r_add = client.post(
        "/api/enrollments/add",
        json={"student_id": "stu_med_01", "course_id": "GEU00102/01"},
    )
    assert r_add.status_code == 200
    after_course = client.get("/api/catalog/courses/GEU00102/01").json()
    assert after_course["enrolled"] == before_course["enrolled"] + 1

    # 5. Credit cap (28) enforced: currently 24.0, adding 01U001173/AB (4) -> 28 OK, then adding another fails
    r_mod2 = client.post(
        "/api/enrollments/add",
        json={"student_id": "stu_med_01", "course_id": "01U001173/AB"},
    )
    assert r_mod2.status_code == 200
    assert r_mod2.json()["workspace"]["total_credits"] == 28.0

    r_cap = client.post(
        "/api/enrollments/add",
        json={"student_id": "stu_med_01", "course_id": "01U001181/AB"},
    )
    assert r_cap.status_code == 409
    assert r_cap.json()["detail"]["code"] == "CREDIT_LIMIT"

    # 6. Drop restores seat count
    r_drop = client.post(
        "/api/enrollments/drop",
        json={"student_id": "stu_med_01", "course_id": "GEU00102/01"},
    )
    assert r_drop.status_code == 200
    restored_course = client.get("/api/catalog/courses/GEU00102/01").json()
    assert restored_course["enrolled"] == before_course["enrolled"]


def test_dynamic_cross_college_by_department(client):
    # GEU00215/01 is offered by 藥學院
    med_view = client.get("/api/catalog/courses/GEU00215/01", params={"college": "醫學院"}).json()
    assert med_view["isOwnCollegeGE"] is False
    assert any(t["key"] == "crossCollege" for t in med_view["tags"])

    pharm_view = client.get("/api/catalog/courses/GEU00215/01", params={"college": "藥學院"}).json()
    assert pharm_view["isOwnCollegeGE"] is True
    assert any(t["key"] == "ownCollege" for t in pharm_view["tags"])


def test_std702_ge_reassignment_persistence(client):
    ws_before = client.get("/api/student/stu_med_01/workspace").json()
    assert len(ws_before["std702"]["table2_summary"]) == 22
    assert ws_before["grad_progress"]["core"]["prior"] == 2

    # Switch med_ge_3 (口腔保健與生活品質) from 0028 (牙醫學院) -> 0025 (核心自然科學類)
    items = []
    for row in ws_before["std702"]["table1_ge_reassignments"]:
        code = "0025" if row["record_id"] == "med_ge_3" else row["current_code"]
        items.append({"record_id": row["record_id"], "current_code": code})

    r = client.put("/api/student/stu_med_01/ge-reassignments", json={"items": items})
    assert r.status_code == 200
    assert r.json()["changed_count"] == 1
    ws_after = r.json()["workspace"]
    assert ws_after["grad_progress"]["core"]["prior"] == 3
    assert ws_after["grad_progress"]["crossCollege"]["prior"] == 0

    # Reset restores original state
    r_reset = client.post("/api/student/stu_med_01/reset")
    assert r_reset.status_code == 200
    assert r_reset.json()["workspace"]["grad_progress"]["core"]["prior"] == 2


def test_ics_export_and_burst_simulation(client):
    r_ics = client.get("/api/export/ics", params={"student_id": "stu_med_01"})
    assert r_ics.status_code == 200
    assert "text/calendar" in r_ics.headers["content-type"]
    txt = r_ics.text
    assert "BEGIN:VCALENDAR" in txt
    assert "RRULE:FREQ=WEEKLY;COUNT=18" in txt
    assert "[考試 W" in txt
    assert "END:VCALENDAR" in txt

    r_burst = client.post("/api/architecture/simulate-burst", json={"requests": 50})
    assert r_burst.status_code == 200
    b = r_burst.json()
    assert b["simulated_requests"] == 50
    assert b["oltp_writes_delta"] == 0
    assert b["cache_hits_delta"] == 50


def test_frontend_index_served_with_js_mime(client):
    idx = client.get("/")
    assert idx.status_code == 200
    assert "三合一智慧選課系統" in idx.text

    js = client.get("/js/app.js")
    assert js.status_code == 200
    assert "javascript" in js.headers["content-type"]
