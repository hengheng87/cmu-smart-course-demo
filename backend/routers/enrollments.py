from fastapi import APIRouter, HTTPException

from backend.models import EnrollmentActionRequest
from backend.services.enrollment_service import EnrollmentError, add_enrollment, drop_enrollment
from backend.services.rules_engine import build_student_workspace

router = APIRouter(prefix="/api/enrollments", tags=["Enrollments (OLTP)"])


@router.post("/add")
def enroll_add(payload: EnrollmentActionRequest):
    try:
        result = add_enrollment(payload.student_id, payload.course_id)
    except EnrollmentError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "message": exc.message},
        )
    workspace = build_student_workspace(payload.student_id)
    return {**result, "workspace": workspace}


@router.post("/drop")
def enroll_drop(payload: EnrollmentActionRequest):
    try:
        result = drop_enrollment(payload.student_id, payload.course_id)
    except EnrollmentError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "message": exc.message},
        )
    workspace = build_student_workspace(payload.student_id)
    return {**result, "workspace": workspace}
