# Smart PRD-Based Task Planning and Allocation System

Turn a Product Requirements Document (PRD) into balanced, human-approved Jira tickets.
A local Small Language Model splits a PRD into typed tasks (Frontend / Backend / DevOps),
a workload-balancing engine assigns them across the team, a reviewer approves, and the app
creates the tickets in Jira. By default it runs in a **self-contained demo mode**
(mock AI + mock Jira), so it works on any laptop with no LM Studio or Jira account.

## ⚠️ FIRST: restore two renamed files
To get this project past email filters, two files were renamed to `.txt`. **Rename them
back before running** — see **`READ-ME-FIRST.txt`**, or just run:
```
python restore.py
```
(`frontend/eslint.config.txt` → `.mjs` and `frontend/postcss.config.txt` → `.mjs`.)

## Quick start (easiest — Docker)
Requires **Docker Desktop** (running).
```
docker compose up --build
```
Open **http://localhost:3000** and click through: paste a PRD → **Extract tasks** →
**Suggest allocation** → reassign anyone → **Approve**. Stop with `docker compose down`.

## Run without Docker
Requires **Python 3.10** and **Node.js 20+**.

**Backend** (terminal 1):
```
python -m venv .venv
.venv\Scripts\activate                 # Windows  (source .venv/bin/activate on macOS/Linux)
pip install -r backend/requirements.txt
set USE_MOCK_SLM=true                   # Windows cmd  ($env:USE_MOCK_SLM="true" in PowerShell; export USE_MOCK_SLM=true elsewhere)
python -m uvicorn app.main:app --app-dir backend --port 8000
```
**Frontend** (terminal 2):
```
cd frontend
npm install
npm run dev
```
Open **http://localhost:3000**.

## Optional: real AI model and real Jira
Copy `backend/.env.example` to `backend/.env` and fill it in:
- **Real AI:** install LM Studio, start its local server, set `USE_MOCK_SLM=false`.
- **Real Jira:** set `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN`, `JIRA_PROJECT_KEY`.

## Run the tests
```
pip install -r backend/requirements.txt
cd backend
python -m pytest
```

## Project layout
- `backend/`  — FastAPI backend: AI task extraction, allocation engine, Jira integration
- `frontend/` — Next.js review UI
- `docker-compose.yml` — runs both together
