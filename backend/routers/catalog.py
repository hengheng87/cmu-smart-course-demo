from typing import Optional
from fastapi import APIRouter, HTTPException, Query

from backend.database import fetch_seat_map
from backend.services.catalog_cache import catalog_cache

router = APIRouter(prefix="/api/catalog", tags=["Catalog (Read Cache)"])


@router.get("/meta")
def get_catalog_meta():
    return catalog_cache.get_meta()


@router.get("/courses")
def search_courses(
    college: str = Query(default="醫學院", description="學生所屬學院，用於動態判定跨學院或本院通識"),
    search: str = Query(default=""),
    campus: str = Query(default="all"),
    dept: str = Query(default="all"),
    course_type: str = Query(default="all"),
    day: str = Query(default="all"),
    period: str = Query(default="all"),
    special_flag: str = Query(default="all"),
    ucan: str = Query(default="all"),
    ge_code: str = Query(default="all"),
    no_exam_week: Optional[int] = Query(default=None, ge=1, le=18),
):
    seat_map = fetch_seat_map()
    return catalog_cache.query_courses(
        college_name=college,
        seat_map=seat_map,
        search=search,
        campus=campus,
        dept=dept,
        course_type=course_type,
        day=day,
        period=period,
        special_flag=special_flag,
        ucan=ucan,
        ge_code=ge_code,
        no_exam_week=no_exam_week,
    )


@router.get("/courses/{course_id:path}")
def get_course_detail(course_id: str, college: str = Query(default="醫學院")):
    seat_map = fetch_seat_map()
    course = catalog_cache.get_course(course_id, college_name=college, seat_info=seat_map.get(course_id))
    if not course:
        raise HTTPException(status_code=404, detail=f"找不到課程：{course_id}")
    return course
