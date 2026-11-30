# Architecture: how Taskloom works

## The big picture
```
 Browser (Next.js / React)                 Backend (Python / FastAPI)                       Outside
 ┌───────────────────────────┐   HTTP     ┌──────────────────────────────────────┐
 │ Landing · Sign in         │  + login   │ main.py     all endpoints            │ ──► AI model (Ollama / LM Studio, local)
 │ Projects · Board · Plan   │  token     │ deps.py     who are you, what may you│
 │ People · My tasks         │ ◄────────► │ logic.py    board, auto-assign, sync │ ──► Jira Cloud REST API
 │ Settings · Platform       │   JSON     │ optimizer.py planning.py learning.py │
 └───────────────────────────┘            │ extraction.py slm.py jira_client.py  │ ──► SQLite / PostgreSQL
                                          │ security.py store.py                 │
                                          └──────────────────────────────────────┘
```

## Who owns what (data model)
`Workspace` (company) → has `Settings` (roles, units, AI, encrypted Jira), `Logins` with an access role, `People` (who can receive work),
`Projects` → each with a **project team** (person + share of time) and `PRDs` → each with `Tasks`, their assignments, explanations and Jira keys.
Also: `Invites`, `Overrides` (the lead's corrections, for learning) and an `Audit log`.

## What happens when you use it
| You do | What the system does | Code |
|---|---|---|
| Sign up / sign in | Creates a workspace and its first admin; password stored as a salted hash; returns a signed token | `main.py`, `security.py` |
| Every request | Reads the token and the chosen workspace, finds your access role, refuses anything above it | `deps.py` |
| Extract tasks | The AI (or the built-in reader) turns the PRD into tasks using *this company's* role list; output is validated, repaired and mapped onto the roles | `slm.py`, `extraction.py` |
| Auto-assign | Builds the project team, keeps manual choices, solves the best split for the rest, writes a plain-words reason per task | `logic.py`, `optimizer.py` |
| Drag a task | Saves the new owner and **remembers the choice** so similar tasks lean that way next time | `main.py: assign`, `learning.py` |
| Open the plan | Checks dependency loops, finds the longest chain, lays tasks into sprints | `planning.py` |
| Send to Jira | Creates tickets only for tasks without one, assigns by Jira account, links dependencies ("blocks") | `logic.py: sync_prd`, `jira_client.py` |

## How the allocation decides (in plain words)
Every (task, person) pair is a yes/no switch. A solver (OR-Tools CP-SAT) looks for the best settings under these rules:
1. **Never broken:** a task has at most one owner; the owner has the matching role; nobody exceeds their available days (their sprint days × their share on this project, minus work they already carry).
2. **Goals, in strict order:** (1) assign as much important work as possible, (2) keep the busiest person's load as small as possible, (3) use the lead's learned preferences and people's listed skills to break ties.

Because preferences only break ties, learning can never make the plan less fair. Tasks nobody on the project team can do stay unassigned, with a plain explanation, instead of being forced on the wrong person.

## Choices and alternatives (for "why this stack")
| Choice | Why | Alternatives considered |
|---|---|---|
| FastAPI + Pydantic | automatic validation and API docs; same language as OR-Tools | Flask (no validation built in), Django (heavier) |
| Next.js / React + Tailwind | typed UI, fast development, light/dark theme via design tokens | plain HTML (no state handling) |
| OR-Tools CP-SAT | exact solver, handles capacity and priorities | greedy only (no guarantees), Hungarian method (one task per person) |
| Local model (Ollama / LM Studio) | requirements never leave the machine | cloud AI APIs (privacy, cost) |
| SQLAlchemy, SQLite / PostgreSQL | zero setup in development, real database in Docker | in-memory (the midterm version lost data on restart) |
| Signed tokens + scrypt, Fernet encryption | standard, no extra services | third-party identity provider (future: company single sign-on) |
| dnd-kit | accessible drag and drop; every task also has a menu to move it | custom mouse code |

## Honest limitations
- Effort sizes and priorities are a small model's guess.
- Roles are plain labels; there is no deeper skill-level model (skills are keywords).
- The extraction scores use keyword matching, not human judgement (`docs/EVALUATION.md`).
- Jira Cloud only; status in Jira is not synced back.
- Login is email and password only (see `docs/ACCESS_AND_ROLES.md` for what a launch would add).
