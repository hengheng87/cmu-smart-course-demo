import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
RULES_DIR = DATA_DIR / "department_rules"
COURSES_FILE = DATA_DIR / "courses_1152.json"
DEPARTMENTS_FILE = DATA_DIR / "departments.json"
DB_PATH = Path(os.getenv("CMU_DB_PATH", str(DATA_DIR / "cmu_demo.db")))
FRONTEND_DIR = BASE_DIR.parent / "frontend"

# 1152 semester Monday of Week 1 (used for .ics export)
TERM_START_DATE = "2027-02-22"
TIMEZONE = "Asia/Taipei"

CORE_CATEGORIES = ["語文類", "人文藝術類", "社會科學類", "自然科學類", "運動知能類"]

PERIODS = [
    {"id": "1", "label": "1", "start": "08:10", "end": "09:00"},
    {"id": "2", "label": "2", "start": "09:10", "end": "10:00"},
    {"id": "3", "label": "3", "start": "10:10", "end": "11:00"},
    {"id": "4", "label": "4", "start": "11:10", "end": "12:00"},
    {"id": "M", "label": "午", "start": "12:10", "end": "13:00"},
    {"id": "5", "label": "5", "start": "13:10", "end": "14:00"},
    {"id": "6", "label": "6", "start": "14:10", "end": "15:00"},
    {"id": "7", "label": "7", "start": "15:10", "end": "16:00"},
    {"id": "8", "label": "8", "start": "16:10", "end": "17:00"},
    {"id": "9", "label": "9", "start": "17:10", "end": "18:00"},
    {"id": "A", "label": "A", "start": "18:10", "end": "19:00"},
    {"id": "B", "label": "B", "start": "19:10", "end": "20:00"},
]

PERIOD_MAP = {p["id"]: p for p in PERIODS}
PERIOD_ORDER = {p["id"]: idx for idx, p in enumerate(PERIODS)}

DAY_NAMES = {1: "一", 2: "二", 3: "三", 4: "四", 5: "五", 6: "六", 7: "日"}

CAMPUSES = ["水湳", "英才", "北港"]

COURSE_TYPES = ["必修", "選修", "通識"]

SPECIAL_FLAGS = [
    "全英語授課課程",
    "EMI課程",
    "EAP/ESP課程",
    "微學分課程",
    "獨立研究課程",
    "學分學程課程",
    "遠距教學課程",
    "雙校區/與他校合作課程",
    "教育部IGER課程",
    "TAICA人工智慧學程聯盟課程",
]

UCAN_COMPETENCIES = [
    "共通職能",
    "醫療保健",
    "天然資源、食品與農業",
    "個人及社會服務",
    "製造",
    "科學、技術、工程、數學",
    "行銷與銷售",
    "企業經營管理",
    "教育與訓練",
    "中西醫結合",
]

# Official STD702 GE reassignment codes (0022-0042 observed + extended college codes)
GE_REASSIGNMENT_CODES = {
    "0022": {"label": "核心通識一語文類", "kind": "core", "core_category": "語文類"},
    "0023": {"label": "核心通識一人文藝術類", "kind": "core", "core_category": "人文藝術類"},
    "0024": {"label": "核心通識一社會科學類", "kind": "core", "core_category": "社會科學類"},
    "0025": {"label": "核心通識一自然科學類", "kind": "core", "core_category": "自然科學類"},
    "0039": {"label": "核心通識一運動知能類", "kind": "core", "core_category": "運動知能類"},
    "0026": {"label": "學院通識一醫學院", "kind": "college_ge", "college": "醫學院"},
    "0027": {"label": "學院通識一中醫學院", "kind": "college_ge", "college": "中醫學院"},
    "0028": {"label": "學院通識一牙醫學院", "kind": "college_ge", "college": "牙醫學院"},
    "0030": {"label": "學院通識一藥學院", "kind": "college_ge", "college": "藥學院"},
    "0031": {"label": "學院通識一公共衛生學院", "kind": "college_ge", "college": "公共衛生學院"},
    "0034": {"label": "通識課程一資訊", "kind": "info", "college": None},
    "0040": {"label": "學院通識一人文與科技學院", "kind": "college_ge", "college": "人文與科技學院"},
    "0041": {"label": "學院通識-生命科學院", "kind": "college_ge", "college": "生命科學院"},
    "0042": {"label": "通識課程一服務學習", "kind": "service", "college": None},
    "0043": {"label": "學院通識-醫學工程學院", "kind": "college_ge", "college": "醫學工程學院"},
}
