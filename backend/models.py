from typing import List, Optional
from pydantic import BaseModel, Field


class EnrollmentActionRequest(BaseModel):
    student_id: str = Field(..., min_length=1)
    course_id: str = Field(..., min_length=1)


class PriorUpdateRequest(BaseModel):
    coreCategories: List[str] = Field(default_factory=list)
    crossCollege: float = Field(default=0, ge=0, le=30)
    english: float = Field(default=0, ge=0, le=30)
    info: float = Field(default=0, ge=0, le=30)
    humanities: float = Field(default=0, ge=0, le=30)
    emi: float = Field(default=0, ge=0, le=30)
    tcm: float = Field(default=0, ge=0, le=30)


class GEReassignmentItem(BaseModel):
    record_id: str
    current_code: str


class GEReassignmentUpdateRequest(BaseModel):
    items: List[GEReassignmentItem] = Field(default_factory=list)


class SimulateBurstRequest(BaseModel):
    requests: int = Field(default=50, ge=1, le=200)
    student_id: Optional[str] = "stu_med_01"
