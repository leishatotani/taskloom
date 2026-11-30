# Smart PRD-Based Task Planning & Allocation System

Turn a Product Requirements Document (PRD) into balanced, human-approved Jira tickets.

A local small language model splits a PRD into typed tasks (Frontend / Backend / DevOps).
A constraint optimizer (OR-Tools CP-SAT) assigns them across the team respecting roles and
capacity, a planner orders them into dependency-safe sprints, the Team Lead reviews and edits
(the system learns from those edits), and approval creates assigned, linked Jira tickets.

## What is in the project
| Area | What it does | Where |
|---|---|---|
| Task extraction | local model (Ollama / LM Studio) → validated JSON → automatic repair; long PRDs are chunked; offline rule-based fallback | `backend/app/slm.py`, `extraction.py` |
| Allocation | CP-SAT optimizer (role, capacity, priority, balance) + greedy / round-robin / random baselines | `optimizer.py`, `allocation.py` |
| Planning | dependency validation, critical path, sprint schedule | `planning.py` |
| Learning | remembers the lead's overrides, uses them as tie-breakers | `learning.py` |
| Jira | create tickets, assign by accountId, "Blocks" links | `jira_client.py` |
| Persistence | SQLAlchemy, SQLite by default, PostgreSQL in Docker | `store.py` |
| UI | Plan, Multiple PRDs, Team tabs; PDF upload; comparison; sprint view | `frontend/` |
| Evidence | benchmarks, 12-PRD gold dataset, model comparison | `results/`, `backend/eval/`, `docs/EVALUATION.md` |

More: `docs/ARCHITECTURE.md` (how it works), `docs/VIVA_GUIDE.md`, `docs/EVALUATION.md`, `docs/IMPACT_AND_SDG.md`, `docs/postman_collection.json`.

## Quick start (Docker)
Needs Docker Desktop running.
```
docker compose up --build
```
Open http://localhost:3000. Starts PostgreSQL, the backend and the frontend. By default it uses the
offline rule-based extractor and a mock Jira, so no model or Jira account is needed.

## Run without Docker
```
python3 -m venv .venv && source .venv/bin/activate
pip install -r backend/requirements.txt
SLM_MODE=rules python -m uvicorn app.main:app --app-dir backend --port 8000     # terminal 1
cd frontend && npm install && npm run dev                                      # terminal 2
```
Open http://localhost:3000. (If `eslint.config.txt` / `postcss.config.txt` still exist, run `python restore.py`.)

## Use a real local model (Ollama)
```
ollama pull llama3.2:3b
SLM_MODE=llm LM_STUDIO_BASE_URL=http://localhost:11434/v1 LM_MODEL_ID=llama3.2:3b \
  python -m uvicorn app.main:app --app-dir backend --port 8000
```
LM Studio works the same way (`http://localhost:1234/v1`).

## Use real Jira
Copy `backend/.env.example` to `backend/.env` and fill `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN`
(create at id.atlassian.com → Security → API tokens), `JIRA_PROJECT_KEY`. Then use **Team → Link to
Jira accounts** so tickets can be assigned to real people.

## Tests and benchmarks
```
cd backend && python -m pytest --cov=app                     # 60+ tests
python backend/scripts/benchmark_allocators.py 200            # random vs round-robin vs greedy vs CP-SAT
python backend/scripts/benchmark_learning.py                  # does the system learn the lead's preferences?
python backend/scripts/evaluate_extraction.py rules llama3.2:3b qwen2.5:3b   # model comparison
```
