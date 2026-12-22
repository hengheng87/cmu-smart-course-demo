from urllib.parse import quote
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response

from backend.services.ics_exporter import generate_ics_calendar
from backend.services.rules_engine import build_student_workspace

router = APIRouter(prefix="/api/export", tags=["Export"])


@router.get("/ics")
def export_ics(
    student_id: str = Query(default="stu_med_01"),
    include_classes: bool = Query(default=True),
    include_exams: bool = Query(default=True),
):
    try:
        ws = build_student_workspace(student_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))

    ics_content = generate_ics_calendar(
        student_label=ws["student"]["department_name"],
        enrolled_courses=ws["enrolled_courses"],
        include_classes=include_classes,
        include_exams=include_exams,
    )
    filename = f"cmu_1152_{ws['student']['department_id']}_schedule.ics"
    encoded_name = quote(filename)
    return Response(
        content=ics_content.encode("utf-8"),
        media_type="text/calendar; charset=utf-8",
        headers={
            "Content-Disposition": f"attachment; filename=\"{filename}\"; filename*=UTF-8''{encoded_name}"
        },
    )
