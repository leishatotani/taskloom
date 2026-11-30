r"""FastAPI entrypoint.

End-to-end flow: submit PRD (text or PDF) -> extract tasks (SLM) -> allocate
(greedy / CP-SAT / baselines) -> review/edit -> plan sprints -> approve -> Jira.

Run from the project root:
    .venv/bin/python -m uvicorn app.main:app --reload --app-dir backend
"""
from typing import Literal, Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.allocation import greedy_allocate, load_balance_stats, loads_from_assignments
from app.config import settings
from app.jira_client import JiraAdapter, get_jira_adapter
from app.learning import compute_affinity, task_text
from app.optimizer import optimal_allocate, random_allocate, round_robin_allocate
from app.pdf_reader import extract_text
from app.planning import critical_path, schedule_sprints, validate_dependencies
from app.schemas import AllocationResult, Developer, DevType, Task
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

Method = Literal["optimal", "greedy", "round_robin", "random"]
METHODS = {
    "optimal": lambda tasks, devs: optimal_allocate(
        tasks, devs, affinity=compute_affinity(tasks, devs, store.list_overrides())),
    "greedy": lambda tasks, devs: greedy_allocate(tasks, devs),
    "round_robin": lambda tasks, devs: round_robin_allocate(tasks, devs),
    "random": lambda tasks, devs: random_allocate(tasks, devs, seed=0),
}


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


class DeveloperIn(BaseModel):
    name: str
    role: DevType
    capacity_points: int = 20
    jira_account_id: Optional[str] = None


class PortfolioIn(BaseModel):
    prd_ids: list[int]
    method: Method = "optimal"


# --- helpers ---
def _require_prd(prd_id: int):
    rec = store.get_prd(prd_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"PRD {prd_id} not found")
    return rec


def _view(rec) -> dict:
    """Joined, UI-friendly snapshot: tasks + current assignments + loads + jira."""
    developers = store.developers
    result: AllocationResult = loads_from_assignments(rec.tasks, developers, rec.assignments)
    dev_name = {d.id: d.name for d in developers}
    return {
        "id": rec.id,
        "title": rec.title,
        "approved": rec.approved,
        "developers": [d.model_dump() for d in developers],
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


def _extract_into(rec, slm: SLMClient) -> None:
    try:
        task_list = slm.extract_tasks(rec.content)
    except Exception as e:  # SLM unreachable / invalid output after retries
        raise HTTPException(status_code=502, detail=f"SLM extraction failed: {e}")
    rec.tasks = task_list.tasks
    rec.assignments = {t.id: None for t in rec.tasks}
    rec.approved = False
    rec.jira = []
    store.save(rec)


# --- endpoints ---
@app.get("/health", tags=["meta"])
def health() -> dict:
    return {
        "status": "ok",
        "app": settings.app_name,
        "version": settings.version,
        "lm_studio": settings.lm_studio_base_url,
        "use_mock_slm": settings.use_mock_slm,
        "extractor": settings.slm_mode or ("mock" if settings.use_mock_slm else "llm"),
        "model": settings.lm_model_id,
        "jira_project": settings.jira_project_key if (settings.jira_base_url and settings.jira_api_token) else None,
        "jira_configured": bool(settings.jira_base_url and settings.jira_api_token),
        "database": store.engine.dialect.name,
    }


# ---- team ----
@app.get("/api/team", tags=["team"])
def get_team() -> list[dict]:
    return [d.model_dump() for d in store.developers]


@app.post("/api/team", tags=["team"], status_code=201)
def add_developer(body: DeveloperIn) -> dict:
    dev = Developer(id=store.next_dev_id(), **body.model_dump())
    return store.upsert_developer(dev).model_dump()


@app.put("/api/team/{dev_id}", tags=["team"])
def update_developer(dev_id: str, body: DeveloperIn) -> dict:
    if store.dev_by_id(dev_id) is None:
        raise HTTPException(status_code=404, detail=f"Developer {dev_id} not found")
    return store.upsert_developer(Developer(id=dev_id, **body.model_dump())).model_dump()


@app.delete("/api/team/{dev_id}", tags=["team"])
def delete_developer(dev_id: str) -> dict:
    if not store.delete_developer(dev_id):
        raise HTTPException(status_code=404, detail=f"Developer {dev_id} not found")
    return {"deleted": dev_id}


@app.post("/api/team/sync-jira", tags=["team"])
def sync_team_with_jira(jira: JiraAdapter = Depends(jira_dep)) -> list[dict]:
    """Look up each developer's Jira accountId by name so tickets can be assigned."""
    out = []
    for d in store.developers:
        try:
            account = jira.find_account_id(d.name)
            error = None
        except Exception as e:
            account, error = None, str(e)
        if account and account != d.jira_account_id:
            store.upsert_developer(d.model_copy(update={"jira_account_id": account}))
        out.append({"developer_id": d.id, "name": d.name, "jira_account_id": account, "error": error})
    return out


# ---- PRDs ----
@app.post("/api/prds", tags=["prd"], status_code=201)
def create_prd(body: PRDIn) -> dict:
    rec = store.add_prd(body.title, body.content)
    return {"id": rec.id, "title": rec.title}


@app.post("/api/prds/upload", tags=["prd"], status_code=201)
async def upload_prd(title: str = Form(...), file: UploadFile = File(...)) -> dict:
    """Create a PRD from an uploaded PDF or text/markdown file."""
    data = await file.read()
    try:
        text = extract_text(data, file.filename or "")
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    rec = store.add_prd(title or (file.filename or "Untitled PRD"), text)
    return {"id": rec.id, "title": rec.title, "chars": len(text)}


@app.get("/api/prds", tags=["prd"])
def list_prds() -> list[dict]:
    return [{"id": r.id, "title": r.title, "n_tasks": len(r.tasks), "approved": r.approved}
            for r in store.list_prds()]


@app.post("/api/prds/{prd_id}/extract", tags=["prd"])
def extract(prd_id: int, slm: SLMClient = Depends(slm_dep)) -> dict:
    """Step 1-3: SLM turns the PRD into validated, typed tasks."""
    rec = _require_prd(prd_id)
    _extract_into(rec, slm)
    return _view(rec)


@app.post("/api/prds/{prd_id}/allocate", tags=["prd"])
def allocate(prd_id: int, method: Method = "optimal") -> dict:
    """Step 4: suggest an allocation with the chosen method (default: CP-SAT optimizer)."""
    rec = _require_prd(prd_id)
    if not rec.tasks:
        raise HTTPException(status_code=400, detail="No tasks yet — run /extract first")
    result = METHODS[method](rec.tasks, store.developers)
    rec.assignments = {a.task_id: a.developer_id for a in result.assignments}
    store.save(rec)
    view = _view(rec)
    view["method"] = method
    return view


@app.get("/api/prds/{prd_id}/compare", tags=["prd"])
def compare(prd_id: int) -> dict:
    """Run every allocation method on this PRD and report balance metrics side by side."""
    rec = _require_prd(prd_id)
    if not rec.tasks:
        raise HTTPException(status_code=400, detail="No tasks yet — run /extract first")
    devs = store.developers
    cap = {d.id: d.capacity_points for d in devs}
    rows = []
    for name, fn in METHODS.items():
        res = fn(rec.tasks, devs)
        stats = load_balance_stats(res)
        rows.append({
            "method": name,
            "spread": stats["spread"],
            "max_load": stats["max_load"],
            "stdev": stats["stdev"],
            "over_capacity": sum(1 for l in res.loads if l.assigned_points > cap[l.developer_id]),
            "unassigned": len(res.unassigned_task_ids),
        })
    return {"prd_id": prd_id, "methods": rows}


@app.get("/api/prds/{prd_id}/plan", tags=["prd"])
def plan(prd_id: int) -> dict:
    """Dependency check, critical path and sprint schedule for the current assignments."""
    rec = _require_prd(prd_id)
    if not rec.tasks:
        raise HTTPException(status_code=400, detail="No tasks yet — run /extract first")
    check = validate_dependencies(rec.tasks)
    if not check["ok"]:
        return {"dependencies": check, "critical_path": None, "schedule": None}
    return {
        "dependencies": check,
        "critical_path": critical_path(rec.tasks),
        "schedule": schedule_sprints(rec.tasks, store.developers, rec.assignments),
    }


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
    if body.developer_id is not None and rec.assignments.get(task_id) != body.developer_id:
        task = next(t for t in rec.tasks if t.id == task_id)
        store.add_override(rec.id, task_id, task_text(task), body.developer_id)  # remember the lead's choice
    rec.assignments[task_id] = body.developer_id
    store.save(rec)
    return _view(rec)


@app.get("/api/learning", tags=["learning"])
def learning_summary() -> dict:
    """What the system has learned from the Team Lead's overrides so far."""
    overrides = store.list_overrides()
    names = {d.id: d.name for d in store.developers}
    per_dev: dict[str, int] = {}
    for o in overrides:
        per_dev[names.get(o["developer_id"], o["developer_id"])] = per_dev.get(names.get(o["developer_id"], o["developer_id"]), 0) + 1
    return {"n_overrides": len(overrides), "per_developer": per_dev}


@app.delete("/api/learning", tags=["learning"])
def reset_learning() -> dict:
    store.clear_overrides()
    return {"cleared": True}


@app.post("/api/portfolio/allocate", tags=["portfolio"])
def allocate_portfolio(body: PortfolioIn) -> dict:
    """Allocate the tasks of several PRDs together so the whole team stays balanced."""
    recs = [_require_prd(i) for i in body.prd_ids]
    if any(not r.tasks for r in recs):
        raise HTTPException(status_code=400, detail="Every PRD needs extracted tasks first")
    # Task ids repeat across PRDs (BE-001 ...), so namespace them for the joint solve.
    combined: list[Task] = []
    for r in recs:
        for t in r.tasks:
            combined.append(t.model_copy(update={
                "id": f"{r.id}:{t.id}",
                "dependencies": [f"{r.id}:{d}" for d in t.dependencies],
            }))
    devs = store.developers
    result = METHODS[body.method](combined, devs)
    chosen = {a.task_id: a.developer_id for a in result.assignments}
    for r in recs:
        r.assignments = {t.id: chosen.get(f"{r.id}:{t.id}") for t in r.tasks}
        store.save(r)
    return {
        "method": body.method,
        "prd_ids": body.prd_ids,
        "n_tasks": len(combined),
        "loads": [l.model_dump() for l in result.loads],
        "stats": load_balance_stats(result),
        "unassigned": [t for t in result.unassigned_task_ids],
    }


@app.post("/api/prds/{prd_id}/approve", tags=["prd"])
def approve(prd_id: int, jira: JiraAdapter = Depends(jira_dep)) -> dict:
    """Step 7: create a Jira issue per task, assign it, and link dependent issues."""
    rec = _require_prd(prd_id)
    if not rec.tasks:
        raise HTTPException(status_code=400, detail="Nothing to approve — extract & allocate first")
    devs = {d.id: d for d in store.developers}
    rec.jira = []
    key_of: dict[str, str] = {}
    for t in rec.tasks:
        dev = devs.get(rec.assignments.get(t.id))
        try:
            created = jira.create_issue(
                summary=t.title,
                description=_issue_description(t, dev.name if dev else None),
                assignee_account_id=dev.jira_account_id if dev else None,
                labels=[t.type.value.lower(), f"prd-{rec.id}"],
            )
            key_of[t.id] = created["key"]
            rec.jira.append({"task_id": t.id, "key": created["key"], "id": created["id"],
                             "assignee": dev.name if dev else None,
                             "assigned_in_jira": bool(dev and dev.jira_account_id), "error": None})
        except Exception as e:
            rec.jira.append({"task_id": t.id, "key": None, "id": None,
                             "assignee": dev.name if dev else None,
                             "assigned_in_jira": False, "error": str(e)})
    # Dependency links: prerequisite "blocks" the dependent task.
    for t in rec.tasks:
        for dep in t.dependencies:
            if dep in key_of and t.id in key_of:
                try:
                    jira.link_issues(blocker_key=key_of[dep], blocked_key=key_of[t.id])
                except Exception:
                    pass  # linking is best-effort; the tickets themselves already exist
    rec.approved = True
    store.save(rec)
    return _view(rec)
