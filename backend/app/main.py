r"""FastAPI entrypoint — the midterm walking skeleton.

End-to-end flow: submit PRD -> extract tasks (SLM) -> allocate (greedy) ->
review/edit -> approve -> create Jira issues.

Run from the backend/ directory:
    ..\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
Or from the project root:
    .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --app-dir backend
"""
from typing import Optional

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.allocation import greedy_allocate, load_balance_stats, loads_from_assignments
from app.config import settings
from app.jira_client import JiraAdapter, get_jira_adapter
from app.schemas import AllocationResult
from app.slm import SLMClient, get_slm_client
from app.store import store

app = FastAPI(title=settings.app_name, version=settings.version)

# Allow the Next.js dev server to call the API.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# --- dependency seams (overridable in tests) ---
def slm_dep() -> SLMClient:
    return get_slm_client()


def jira_dep() -> JiraAdapter:
    return get_jira_adapter()


# --- request bodies ---
class PRDIn(BaseModel):
    title: str
    content: str


class AssignmentOverride(BaseModel):
    developer_id: Optional[str] = None


# --- helpers ---
def _require_prd(prd_id: int):
    rec = store.get_prd(prd_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"PRD {prd_id} not found")
    return rec


def _view(rec) -> dict:
    """Joined, UI-friendly snapshot: tasks + current assignments + loads + jira."""
    result: AllocationResult = loads_from_assignments(rec.tasks, store.developers, rec.assignments)
    dev_name = {d.id: d.name for d in store.developers}
    return {
        "id": rec.id,
        "title": rec.title,
        "approved": rec.approved,
        "developers": [d.model_dump() for d in store.developers],
        "tasks": [t.model_dump() for t in rec.tasks],
        "assignments": [
            {
                "task_id": a.task_id,
                "developer_id": a.developer_id,
                "developer_name": dev_name.get(a.developer_id),
            }
            for a in result.assignments
        ],
        "loads": [load.model_dump() for load in result.loads],
        "stats": load_balance_stats(result),
        "unassigned_task_ids": result.unassigned_task_ids,
        "jira": rec.jira,
    }


def _issue_description(task, dev_name: Optional[str]) -> str:
    lines = [task.description or task.title, ""]
    if task.acceptance_criteria:
        lines.append("Acceptance criteria:")
        lines += [f"- {c}" for c in task.acceptance_criteria]
        lines.append("")
    lines.append(
        f"Type: {task.type.value} | Priority: {task.priority.value} | Effort: {task.estimated_effort.value}"
    )
    lines.append(f"Suggested assignee: {dev_name or 'Unassigned'}")
    if task.source_requirement:
        lines.append(f"Source: {task.source_requirement}")
    return "\n".join(lines)


# --- endpoints ---
@app.get("/health", tags=["meta"])
def health() -> dict:
    return {
        "status": "ok",
        "app": settings.app_name,
        "version": settings.version,
        "lm_studio": settings.lm_studio_base_url,
        "use_mock_slm": settings.use_mock_slm,
        "jira_configured": bool(settings.jira_base_url and settings.jira_api_token),
    }


@app.get("/api/team", tags=["team"])
def get_team() -> list[dict]:
    return [d.model_dump() for d in store.developers]


@app.post("/api/prds", tags=["prd"], status_code=201)
def create_prd(body: PRDIn) -> dict:
    rec = store.add_prd(body.title, body.content)
    return {"id": rec.id, "title": rec.title}


@app.get("/api/prds", tags=["prd"])
def list_prds() -> list[dict]:
    return [{"id": r.id, "title": r.title, "n_tasks": len(r.tasks), "approved": r.approved}
            for r in store.list_prds()]


@app.post("/api/prds/{prd_id}/extract", tags=["prd"])
def extract(prd_id: int, slm: SLMClient = Depends(slm_dep)) -> dict:
    """Step 1-3: SLM turns the PRD into validated, typed tasks."""
    rec = _require_prd(prd_id)
    try:
        task_list = slm.extract_tasks(rec.content)
    except Exception as e:  # SLM unreachable / invalid output after retries
        raise HTTPException(status_code=502, detail=f"SLM extraction failed: {e}")
    rec.tasks = task_list.tasks
    rec.assignments = {t.id: None for t in rec.tasks}
    rec.approved = False
    rec.jira = []
    return _view(rec)


@app.post("/api/prds/{prd_id}/allocate", tags=["prd"])
def allocate(prd_id: int) -> dict:
    """Step 4: greedy, role-aware, load-balanced suggestion."""
    rec = _require_prd(prd_id)
    if not rec.tasks:
        raise HTTPException(status_code=400, detail="No tasks yet — run /extract first")
    result = greedy_allocate(rec.tasks, store.developers)
    rec.assignments = {a.task_id: a.developer_id for a in result.assignments}
    return _view(rec)


@app.get("/api/prds/{prd_id}", tags=["prd"])
def get_prd(prd_id: int) -> dict:
    """Step 5: the review view (tasks + suggested allocation + balance)."""
    return _view(_require_prd(prd_id))


@app.put("/api/prds/{prd_id}/assignments/{task_id}", tags=["prd"])
def edit_assignment(prd_id: int, task_id: str, body: AssignmentOverride) -> dict:
    """Step 6: Team Lead reassigns a task (human-in-the-loop)."""
    rec = _require_prd(prd_id)
    if task_id not in rec.assignments:
        raise HTTPException(status_code=404, detail=f"Task {task_id} not in PRD {prd_id}")
    if body.developer_id is not None and store.dev_by_id(body.developer_id) is None:
        raise HTTPException(status_code=400, detail=f"Unknown developer {body.developer_id}")
    rec.assignments[task_id] = body.developer_id
    return _view(rec)


@app.post("/api/prds/{prd_id}/approve", tags=["prd"])
def approve(prd_id: int, jira: JiraAdapter = Depends(jira_dep)) -> dict:
    """Step 7: create a Jira issue per task (unassigned; accountId mapping is post-midterm)."""
    rec = _require_prd(prd_id)
    if not rec.tasks:
        raise HTTPException(status_code=400, detail="Nothing to approve — extract & allocate first")
    dev_name = {d.id: d.name for d in store.developers}
    rec.jira = []
    for t in rec.tasks:
        assignee = dev_name.get(rec.assignments.get(t.id))
        try:
            created = jira.create_issue(
                summary=t.title,
                description=_issue_description(t, assignee),
                labels=[t.type.value.lower(), f"prd-{rec.id}"],
            )
            rec.jira.append({"task_id": t.id, "key": created["key"], "id": created["id"],
                             "assignee": assignee, "error": None})
        except Exception as e:
            rec.jira.append({"task_id": t.id, "key": None, "id": None,
                             "assignee": assignee, "error": str(e)})
    rec.approved = True
    return _view(rec)
