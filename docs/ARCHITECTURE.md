# Architecture — how the system works

## The big picture

```
 Browser (Next.js / React)            Backend (Python / FastAPI)                 Outside world
 ┌──────────────────────┐   HTTP    ┌────────────────────────────────┐
 │ Plan | Multiple PRDs │ ───────►  │ main.py        (the endpoints) │ ──►  Ollama / LM Studio
 │ | Team               │ ◄───────  │  ├ extraction.py + slm.py      │      (local AI model)
 └──────────────────────┘   JSON    │  ├ optimizer.py, allocation.py │
                                    │  ├ planning.py                 │ ──►  Jira Cloud REST API
                                    │  ├ learning.py                 │
                                    │  ├ jira_client.py              │
                                    │  └ store.py                    │ ──►  SQLite / PostgreSQL
                                    └────────────────────────────────┘
```

## One request, step by step (what happens when you click the buttons)

| Button | Endpoint | What the code does |
|---|---|---|
| Extract tasks | `POST /api/prds/{id}/extract` | `slm.py` sends the PRD to the model, forcing JSON output. `schemas.py` (Pydantic) validates it. `extraction.py` repairs small mistakes. Tasks are saved to the DB. |
| Suggest allocation | `POST /api/prds/{id}/allocate?method=` | `optimizer.py` (CP-SAT) or a baseline picks a developer for every task. Saved to the DB. |
| (dropdown) reassign | `PUT /api/prds/{id}/assignments/{task}` | Saves the lead's choice and **remembers it** in the `overrides` table (`learning.py`). |
| Run comparison | `GET /api/prds/{id}/compare` | Runs all four methods and returns spread / max load / capacity violations. |
| Sprint plan (auto) | `GET /api/prds/{id}/plan` | `planning.py` checks dependency problems, finds the critical path, lays tasks out in sprints. |
| Approve → Jira | `POST /api/prds/{id}/approve` | `jira_client.py` creates a ticket per task, sets the assignee, links "blocks" relations. |

## Modules in plain words

- **schemas.py** – the shape of a Task, Developer, Assignment. Like a form every piece of data must fill in correctly.
- **slm.py** – talks to the local AI. Asks for JSON in a fixed shape, re-asks if it gets junk (up to 2 retries).
- **extraction.py** – (1) fixes duplicate ids / dangling dependencies / loops, (2) splits long PRDs into chunks, (3) a no-AI keyword extractor used as an offline fallback and as the baseline to beat.
- **allocation.py** – the midterm *greedy* method: biggest task first, to the least-busy matching developer.
- **optimizer.py** – the CP-SAT optimizer, plus the random and round-robin baselines. See "How the optimizer decides".
- **planning.py** – dependency checks (unknown ids, loops), critical path, sprint schedule.
- **learning.py** – turns past overrides into small "this developer likes this kind of task" bonuses.
- **store.py** – saves everything with SQLAlchemy (SQLite file by default, PostgreSQL if `DATABASE_URL` says so).
- **jira_client.py** – real Jira client and a fake one for offline use.
- **pdf_reader.py** – reads PRD text from PDF / txt / md uploads.

## How the optimizer decides (CP-SAT)

Every (task, developer) pair gets a yes/no switch. The solver tries combinations and keeps the best, under these rules:

1. **Hard rules (never broken):** a task goes to at most one developer; only to someone with the matching role; nobody exceeds their sprint capacity.
2. **Goals, in strict order of importance:**
   1. assign as much (priority-weighted) work as possible,
   2. make the busiest developer's load as small as possible (fair split),
   3. use the lead's learned preferences to break remaining ties.

The "strict order" is done with weights so large that a higher goal always beats all lower goals together.

**Why this beats greedy:** greedy decides one task at a time and never looks back; CP-SAT looks at the whole puzzle. The midterm greedy rule is still kept — as the baseline.

## Choices and alternatives (for the "stack justification" question)

| Choice | Why | Alternatives considered |
|---|---|---|
| FastAPI | automatic validation + docs, Python (same language as OR-Tools/AI libs) | Flask (no built-in validation), Django (heavier) |
| Next.js / React | typed UI, quick dev loop | plain HTML (no state mgmt) |
| OR-Tools CP-SAT | exact solver, handles capacity + priorities, free | greedy only (no guarantees), SciPy Hungarian (one-to-one only, can't give one person several tasks) |
| Local SLM (Ollama / LM Studio) | PRDs stay on the machine | cloud LLM APIs (privacy, cost, internet) |
| SQLAlchemy + SQLite / PostgreSQL | persistence; zero-setup in dev, real DB in Docker | in-memory (midterm; lost data on restart) |
| Pydantic + JSON schema | guarantees machine-readable model output | free-text parsing (fragile) |

## Honest limitations

- Effort sizes (XS–XL) and priorities come from a small model's guess.
- Roles are three coarse buckets; there is no per-person skill model yet.
- The extraction metric (`docs/EVALUATION.md`) is a keyword-overlap proxy, not a human rating.
- Jira support is Jira Cloud only; status sync back from Jira is not implemented.
