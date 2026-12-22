import mimetypes
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.config import FRONTEND_DIR
from backend.database import seed_demo_data
from backend.routers import architecture, catalog, enrollments, export, student
from backend.services.catalog_cache import catalog_cache

# Prevent Windows registry from serving ES modules as text/plain
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    seed_demo_data(force=False)
    catalog_cache.reload()
    yield


app = FastAPI(
    title="中國醫藥大學｜三合一智慧選課系統示範 API",
    description=(
        "展示「體驗整合、後端讀寫分離」架構："
        "課程查詢與 18 週進度由唯讀快取層供應；加退選名額鎖定、STD702 歸屬儲存由獨立 OLTP 交易層處理。"
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(catalog.router)
app.include_router(student.router)
app.include_router(enrollments.router)
app.include_router(export.router)
app.include_router(architecture.router)


@app.get("/api/health", tags=["Health"])
def health_check():
    return {
        "status": "ok",
        "service": "cmu-smart-course-system-demo",
        "catalog_courses": len(catalog_cache.courses),
    }


if (FRONTEND_DIR / "css").exists():
    app.mount("/css", StaticFiles(directory=str(FRONTEND_DIR / "css")), name="css")
if (FRONTEND_DIR / "js").exists():
    app.mount("/js", StaticFiles(directory=str(FRONTEND_DIR / "js")), name="js")


@app.get("/", include_in_schema=False)
def serve_index():
    return FileResponse(str(FRONTEND_DIR / "index.html"))
