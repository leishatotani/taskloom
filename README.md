# Taskloom

Turn a product requirements document (PRD) into a fair, approved plan, and Jira tickets.

A lead adds a requirements document to a project, a local AI model splits it into tasks, the system shares
the tasks across **the people chosen for that project** (matching role and skills, within their available
days), the lead reviews and changes anything on a drag-and-drop board, and only then are the tickets created in Jira.

Built for companies: each company gets its own private **workspace** with roles (admin, lead, member, viewer),
its own people, roles and skills, Jira connection and AI settings. A separate **platform admin** manages workspaces.

## Try it (Docker)
Needs Docker Desktop running.
```
docker compose up --build
docker compose exec backend python scripts/seed_demo.py     # optional: loads a demo company
```
Open http://localhost:3000. With the demo data, use the one-click buttons on the sign-in page (admin, lead, member, viewer, platform admin).
Or create your own workspace with **Get started**. Stop with `docker compose down` (add `-v` to erase data).

## What you can do
| Screen | What it is for |
|---|---|
| Landing, sign in, sign up, invite | Public pages; each company signs itself up and invites its people |
| Projects | One project per piece of work, each with its own team, documents and plan |
| Board | One column per person with a days-booked meter; drag tasks to reassign; "Auto-assign" and "Send to Jira" |
| Documents | Paste or upload (PDF, txt, md) requirements; extract tasks with the AI |
| Sprint plan | What fits in each sprint and the longest chain of dependent work |
| Project team | Tick who works on this project and how much of their time |
| People | Everyone work can be given to: role, skills, days per sprint, Jira link |
| My tasks | A person's own work in plain words, with progress |
| Settings (admin) | Roles, task size to days, Jira (test + project picker), AI model, access and invitations, activity log |
| Platform (super admin) | List, create and suspend company workspaces |

Light and dark mode follow your system and can be switched at any time.

## Run without Docker
```
python3 -m venv .venv && source .venv/bin/activate
pip install -r backend/requirements.txt
SUPERADMIN_EMAIL=super@taskloom.local SUPERADMIN_PASSWORD=super-pass-123 \
  python -m uvicorn app.main:app --app-dir backend --port 8000        # terminal 1
python backend/scripts/seed_demo.py                                    # optional demo company
cd frontend && npm install && NEXT_PUBLIC_DEMO_HINTS=1 npm run dev     # terminal 2
```
Data is kept in `backend/data/` (SQLite). Set `DATABASE_URL` for PostgreSQL.

## Use a real local AI model
Install Ollama, then `ollama pull qwen2.5:3b`. In **Settings → AI model** choose "AI model on my computer",
use `http://localhost:11434/v1`, test the connection and pick the model. (LM Studio works the same way at `http://localhost:1234/v1`.)
Without it, the built-in simple reader is used, which needs no setup.

## Connect real Jira
**Settings → Jira**: paste your site address, email and API token (create one at id.atlassian.com → Security → API tokens),
press **Test connection**, pick the project from the list, **Save**. People are linked to their Jira accounts by email (**People → Link to Jira**).
Until then "Send to Jira" says clearly that tickets were only simulated.

## Tests
```
cd backend && python -m pytest --cov=app        # 68 tests, about 89% line coverage
python backend/scripts/benchmark_allocators.py 200   # optimizer vs simple methods
python backend/scripts/benchmark_learning.py         # learning from the lead's corrections
python backend/scripts/evaluate_extraction.py rules qwen2.5:3b llama3.2:3b   # model comparison
```
Browser tests (a real Chrome clicking through every role): see `e2e/README.md`.

## More documents
`docs/ARCHITECTURE.md` (how it works) · `docs/ACCESS_AND_ROLES.md` (companies and permissions) · `docs/EVALUATION.md` (results) ·
`docs/VIVA_GUIDE.md` · `docs/IMPACT_AND_SDG.md` · `docs/postman_collection.json`
