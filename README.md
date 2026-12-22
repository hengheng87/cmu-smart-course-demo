# 中國醫藥大學「三合一智慧選課系統」前後端示範平台

整合原本分散的三套校方系統（`stu79` 選課系統、`courseinfo` 課程查詢系統、`STD702` 畢業審查紀錄），以**「體驗整合、後端讀寫分離」**架構打造的可互動前後端示範系統，專為向教務處／計中簡報與實測設計。

> **隱私與資料聲明**：本專案僅包含去識別化示範資料、瀏覽器端可觀測欄位與官方門檻規格，不包含任何個人姓名、學號、成績或校方原始碼。

## 一鍵啟動

### Windows 批次檔
雙擊 `start_demo.bat`（自動啟動後端並開啟瀏覽器）。

### PowerShell
```powershell
.\start_demo.ps1
```

### 手動啟動
```powershell
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```
- **前端示範網頁**：http://127.0.0.1:8000
- **互動式 Swagger API 文件**：http://127.0.0.1:8000/docs

## 系統架構（真實讀寫分離）

- **唯讀課程快取層（`backend/services/catalog_cache.py`）**：啟動時將 40 門 1152 課程、18 週進度／考試週次、依學院分組之系所清單與三系所規則載入記憶體（模擬 Redis / CDN），所有搜尋與課綱查詢**完全不寫入交易資料庫**。
- **獨立交易層（`backend/database.py` + `enrollment_service.py`）**：使用 SQLite WAL + `BEGIN IMMEDIATE` 原子交易處理加退選、名額鎖定、學分上限 28 保護、衝堂攔截（HTTP 409，允許模組課共時排程）、STD702 通識歸屬變更與稽核日誌。
- **前端 SPA（`frontend/`）**：零建置步驟之模組化 ES Modules + Tailwind CSS + Lucide Icons，登入一次讀取 `STD702` 摘要後，懸停試算進度條、課表預覽與撞考提醒皆於瀏覽器端即時運算。

## 核心展示功能（建議 5 分鐘簡報路線）

1. **三合一智慧選課工作台**：展示無 PostBack 即時搜尋（可搜中文課名／課號／教師／EMI）、合併後 1 列的整合課程（`01U001172/AB`）、懸停同步預覽左欄 7 大門檻與右欄課表。
2. **動態防呆與 OLTP 攔截**：點擊與「醫用台語」衝堂的 `GEU00604/01`，展示後端 `BEGIN IMMEDIATE` 攔截回傳 HTTP 409；再切換右上角系所為「藥學系」，觀察同一門「藥物探索與現代生技（藥學院）」由跨學院變成**本院通識警告**。
3. **18 週撞考熱度與 `.ics` 匯出**：切換右欄「18週考試」，點選考試集中週次後一鍵篩選「避開該週考試的課程」，並下載符合 RFC 5545 的 `.ics` 行事曆。
4. **完整畢業審查（STD702）**：展示完整 22 項官方學分總表與 5 項基本能力；在「表格 1」切換通識領域歸屬並點擊儲存，切回工作台即可看見左欄五大核心／跨院門檻同步更新。
5. **痛點對比與壓測（Before / After）**：點擊「模擬 50 次高併發查課壓測」，現場證明 50 次複雜搜尋毫秒級完成且交易資料庫寫入增量為 **+0**。

## 主要 API 端點

| 方法 | 路徑 | 層級 | 說明 |
| --- | --- | --- | --- |
| `GET` | `/api/catalog/meta` | 唯讀快取 | 校區、分組系所、節次時間、代碼表、三系所設定 |
| `GET` | `/api/catalog/courses` | 唯讀快取 | 多維度查詢（含 `no_exam_week`、`special_flag`、`ucan`） |
| `GET` | `/api/catalog/courses/{course_id}` | 唯讀快取 | 單門課完整課綱與 18 週進度（支援含 `/` 課號） |
| `GET` | `/api/student/{student_id}/workspace` | 登入載入 | 一次載入已選課、7 大門檻、STD702 四表與稽核日誌 |
| `POST` | `/api/enrollments/add` | OLTP 交易 | 加選並原子鎖定名額、檢查衝堂與學分上限 |
| `POST` | `/api/enrollments/drop` | OLTP 交易 | 退選並釋放名額（低於 9 學分回傳提醒） |
| `PUT` | `/api/student/{student_id}/prior` | OLTP 交易 | 更新歷年已修基礎值 |
| `PUT` | `/api/student/{student_id}/ge-reassignments` | OLTP 交易 | 儲存 STD702 表格 1 通識領域歸屬切換 |
| `POST` | `/api/student/{student_id}/reset` | OLTP 交易 | 重置示範學生至初始狀態 |
| `GET` | `/api/export/ics` | 匯出 | 下載 RFC 5545 18 週循環課表與考試 `.ics` |
| `GET` | `/api/architecture/metrics` | 遙測 | 讀寫分離統計與近期稽核日誌 |
| `POST` | `/api/architecture/simulate-burst` | 壓測 | 模擬高併發唯讀快取查課 |

## 執行自動化測試

```powershell
python -m pytest -v
```

## 免費雲端部署指南（Render.com 3 步驟取得正式 `https://` 網址）

本專案已附 [Dockerfile](Dockerfile) 與 [render.yaml](render.yaml)，支援透過 `CMU_DB_PATH` 環境變數將示範 SQLite 置於 `/tmp/cmu_demo.db`，可直接部署於 Render、Hugging Face Spaces、Railway 或任意 Docker 平台。

### 步驟 1：推送專案到 GitHub
先在 GitHub 建立一個新 Repository（例如 `cmu-smart-course-demo`），再於本專案資料夾執行（`.gitignore` 已自動排除 `.zip`、本機 `.db` 與快取檔）：

```powershell
git init
git add .
git commit -m "Initial commit: CMU 3-in-1 smart course selection demo"
git branch -M main
git remote add origin https://github.com/<你的帳號>/cmu-smart-course-demo.git
git push -u origin main
```

### 步驟 2：在 Render.com 一鍵建立服務
1. 登入 [Render.com](https://render.com)（可直接用 GitHub 帳號登入）。
2. 點選 **New + → Blueprint**，選擇剛才推送的 `cmu-smart-course-demo` Repo。
3. Render 會自動讀取 `render.yaml`（免費方案 `free`、健康檢查 `/api/health`、`CMU_DB_PATH=/tmp/cmu_demo.db`），點擊 **Apply** 等待約 2–3 分鐘建置完成。

> **小提醒**：Render 免費版閒置約 15 分鐘後會自動休眠，首次開啟需等約 20–40 秒喚醒；建議寄出或簡報前先自己點開一次預熱。

### 步驟 3：提供給教務處／資訊中心的提案說明範本

```text
主旨：中國醫藥大學「三合一智慧選課系統」概念驗證示範平台（去識別化）

您好：

謹提供一套針對本校選課系統（stu79）、課程查詢系統（courseinfo）與畢業審查紀錄（STD702）之整合概念驗證示範網站：

- 互動示範網頁：https://<你的網址>.onrender.com
- 讀寫分離 API 文件（Swagger）：https://<你的網址>.onrender.com/docs

【資料與資安聲明】
本示範系統 100% 採用去識別化模擬資料與公開可觀測之欄位規格，未介接任何校內資料庫、未含真實學生個資，亦無任何爬蟲或自動化存取校方正式主機之行為。

【建議體驗重點】
1. 智慧選課工作台：無 PostBack 搜尋（支援中文／注音）、合併重複拆列之整合課程、懸停即時預覽課表與 7 大易漏修門檻。
2. 完整畢業審查（STD702）：22 項官方學分總表、5 項基本能力檢核，以及通識領域歸屬切換即時試算。
3. 痛點對比與壓測（Before/After）：展示「保留舊 OLTP 交易核心、外掛唯讀快取層」之架構設計，可現場點擊「模擬 50 次高併發查課壓測」，驗證搜尋流量對交易資料庫寫入增量為 0。

（註：如網址首次開啟較慢，為雲端免費示範主機自動休眠喚醒所致，稍候約 20–40 秒即可正常操作；右上角提供「重置示範」按鈕可隨時還原初始資料。）
```
