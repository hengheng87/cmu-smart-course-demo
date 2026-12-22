@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Starting CMU 3-in-1 Smart Course Selection Demo...
start "" "http://127.0.0.1:8000"
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
pause
