r"""Taskloom API (FastAPI).

Workspaces (companies) -> projects -> PRDs -> tasks. A lead picks who works on a project; the
system extracts tasks from PRDs, balances them across that project team, and syncs to Jira.

Run from the project root:
    .venv/bin/python -m uvicorn app.main:app --reload --app-dir backend
"""
from contextlib import asynccontextmanager
from typing import Literal, Optional
from urllib.parse import urlparse

import httpx
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.config import settings
from app.deps import Ctx, ctx, current_user, need, need_super
from app.extraction import normalize_roles
from app.jira_client import JiraAdapter, RealJira, get_jira_adapter
from app.learning import task_text
from app.logic import (SIZE_LABEL, auto_assign, build_board, build_plan, dpp, jira_info, project_devs, sync_prd)
from app.pdf_reader import extract_text
from app.security import decrypt, encrypt, hash_password, make_token, verify_password
from app.slm import get_slm_client
from app.store import store

def ensure_superadmin() -> None:
    """Create the platform super admin from SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD (if set)."""
    if settings.superadmin_email and settings.superadmin_password:
        if store.get_user_by_email(settings.superadmin_email) is None:
            store.create_user(settings.superadmin_email, "Platform Admin",
                              hash_password(settings.superadmin_password), is_superadmin=True)


@asynccontextmanager
async def lifespan(_: FastAPI):
    ensure_superadmin()
    yield


app = FastAPI(title="Taskloom", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------- dependency seams (overridable in tests)
def slm_dep(c: Ctx = Depends(ctx)):
    s = c.ws["settings"]
    return get_slm_client(s["ai"], s["roles"])


def jira_dep(c: Ctx = Depends(ctx)) -> JiraAdapter:
    return get_jira_adapter(_jira_cfg(c.ws))


def _jira_cfg(ws: dict) -> dict:
    j = ws["settings"]["jira"]
    return {"base_url": j.get("base_url", ""), "email": j.get("email", ""),
            "token": decrypt(j["token_enc"]) if j.get("token_enc") else "", "project_key": j.get("project_key", "")}


# ---------------------------------------------------------------- request bodies
class SignupIn(BaseModel):
    workspace_name: str = Field(min_length=2, max_length=80)
    name: str = Field(min_length=1, max_length=80)
    email: str = Field(min_length=5, max_length=120)
    password: str = Field(min_length=8, max_length=200)


class LoginIn(BaseModel):
    email: str
    password: str


class AcceptInviteIn(BaseModel):
    token: str
    name: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=8, max_length=200)


class InviteIn(BaseModel):
    email: str = Field(min_length=5, max_length=120)
    role: Literal["viewer", "member", "lead", "admin"]


class RoleIn(BaseModel):
    role: Literal["viewer", "member", "lead", "admin"]


class PlatformWorkspaceIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    admin_name: str
    admin_email: str
    admin_password: str = Field(min_length=8)


class SuspendIn(BaseModel):
    suspended: bool


class MemberIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    role: str
    skills: list[str] = []
    capacity_days: float = Field(default=8, ge=0, le=60)
    email: Optional[str] = None


class TeamEntry(BaseModel):
    member_id: int
    share: int = Field(default=100, ge=5, le=100)


class ProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str = ""
    team: list[TeamEntry] = []


class ProjectPatch(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    team: Optional[list[TeamEntry]] = None


class PRDIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1)


class PRDPatch(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None


class AssignIn(BaseModel):
    prd_id: int
    task_id: str
    member_id: Optional[str] = None


class AutoAssignIn(BaseModel):
    scope: Literal["unassigned", "all"] = "unassigned"


class StatusIn(BaseModel):
    status: Literal["todo", "doing", "done"]


class AISettings(BaseModel):
    mode: Optional[Literal["rules", "llm", "mock"]] = None
    base_url: Optional[str] = None
    model: Optional[str] = None


class JiraSettings(BaseModel):
    base_url: Optional[str] = None
    email: Optional[str] = None
    token: Optional[str] = None
    project_key: Optional[str] = None


class SettingsIn(BaseModel):
    name: Optional[str] = None
    roles: Optional[list[str]] = None
    days_per_point: Optional[float] = Field(default=None, gt=0.05, le=5)
    sprint_days: Optional[int] = Field(default=None, ge=1, le=30)
    ai: Optional[AISettings] = None
    jira: Optional[JiraSettings] = None


# ---------------------------------------------------------------- small helpers
def clean_url(url: str) -> str:
    """Keep only scheme + host (people paste long Jira links with ?continue=... on the end)."""
    url = (url or "").strip()
    if not url:
        return ""
    if "://" not in url:
        url = "https://" + url
    p = urlparse(url)
    return f"{p.scheme}://{p.netloc}"


def _need_project(c: Ctx, project_id: int) -> dict:
    p = store.get_project(c.ws_id, project_id)
    if p is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    return p


def _need_prd(c: Ctx, prd_id: int):
    rec = store.get_prd(c.ws_id, prd_id)
    if rec is None:
        raise HTTPException(status_code=404, detail="PRD not found.")
    return rec


def _member_view(m: dict) -> dict:
    return {"id": m["id"], "name": m["name"], "email": m["email"], "role": m["role"], "skills": m["skills"],
            "capacity_days": m["capacity_days"], "jira_linked": bool(m["jira_account_id"]),
            "has_login": m["user_id"] is not None}


def _link_login(ws_id: int, email: Optional[str]) -> Optional[int]:
    """If a person's email matches someone who has a login in this workspace, link them."""
    if not email:
        return None
    u = store.get_user_by_email(email)
    if u and store.get_membership(u["id"], ws_id):
        return u["id"]
    return None


def _session(user: dict, token: Optional[str] = None) -> dict:
    out = {"user": {"id": user["id"], "name": user["name"], "email": user["email"],
                    "is_superadmin": user["is_superadmin"]},
           "workspaces": store.user_workspaces(user["id"])}
    if token:
        out["token"] = token
    return out


# ================================================================ health
@app.get("/health", tags=["meta"])
def health() -> dict:
    return {"status": "ok", "app": "Taskloom", "version": app.version, "database": store.engine.dialect.name}


# ================================================================ auth
@app.post("/api/auth/signup", tags=["auth"], status_code=201)
def signup(body: SignupIn) -> dict:
    """Create a brand-new workspace (company) and its first admin."""
    if store.get_user_by_email(body.email):
        raise HTTPException(status_code=409, detail="An account with this email already exists. Sign in instead.")
    user = store.create_user(body.email, body.name, hash_password(body.password))
    ws = store.create_workspace(body.workspace_name)
    store.add_membership(user["id"], ws["id"], "admin")
    store.log(ws["id"], user["name"], "workspace.created", body.workspace_name)
    return _session(user, make_token(user["id"]))


@app.post("/api/auth/login", tags=["auth"])
def login(body: LoginIn) -> dict:
    user = store.get_user_by_email(body.email)
    if not user or not verify_password(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Wrong email or password.")
    return _session(user, make_token(user["id"]))


@app.get("/api/auth/me", tags=["auth"])
def me(user: dict = Depends(current_user)) -> dict:
    return _session(user)


@app.get("/api/auth/invite/{token}", tags=["auth"])
def invite_info(token: str) -> dict:
    inv = store.get_invite(token)
    if not inv or inv["used"]:
        raise HTTPException(status_code=404, detail="This invitation link is invalid or has already been used.")
    ws = store.get_workspace(inv["workspace_id"])
    return {"workspace_name": ws["name"], "email": inv["email"], "role": inv["role"],
            "has_account": store.get_user_by_email(inv["email"]) is not None}


@app.post("/api/auth/accept-invite", tags=["auth"])
def accept_invite(body: AcceptInviteIn) -> dict:
    inv = store.get_invite(body.token)
    if not inv or inv["used"]:
        raise HTTPException(status_code=404, detail="This invitation link is invalid or has already been used.")
    user = store.get_user_by_email(inv["email"])
    if user is None:
        user = store.create_user(inv["email"], body.name, hash_password(body.password))
    elif not verify_password(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="You already have an account with this email: enter your existing password.")
    store.add_membership(user["id"], inv["workspace_id"], inv["role"])
    store.use_invite(body.token)
    for m in store.list_team(inv["workspace_id"]):  # link to a matching people-profile, if there is one
        if m["email"] and m["email"].lower() == inv["email"] and m["user_id"] is None:
            store.update_member(inv["workspace_id"], m["id"], user_id=user["id"])
    store.log(inv["workspace_id"], user["name"], "invite.accepted", f"{inv['email']} as {inv['role']}")
    return _session(user, make_token(user["id"]))


# ================================================================ platform (super admin)
@app.get("/api/platform/workspaces", tags=["platform"])
def platform_workspaces(_: dict = Depends(need_super)) -> list[dict]:
    return [{"id": w["id"], "name": w["name"], "suspended": w["suspended"], "created_at": w["created_at"],
             **store.workspace_counts(w["id"])} for w in store.list_workspaces()]


@app.post("/api/platform/workspaces", tags=["platform"], status_code=201)
def platform_create_workspace(body: PlatformWorkspaceIn, su: dict = Depends(need_super)) -> dict:
    if store.get_user_by_email(body.admin_email):
        raise HTTPException(status_code=409, detail="That admin email already has an account.")
    ws = store.create_workspace(body.name)
    admin = store.create_user(body.admin_email, body.admin_name, hash_password(body.admin_password))
    store.add_membership(admin["id"], ws["id"], "admin")
    store.log(ws["id"], su["name"], "workspace.created", f"{body.name} (by platform admin)")
    return {"id": ws["id"], "name": ws["name"]}


@app.put("/api/platform/workspaces/{ws_id}", tags=["platform"])
def platform_suspend(ws_id: int, body: SuspendIn, su: dict = Depends(need_super)) -> dict:
    if store.get_workspace(ws_id) is None:
        raise HTTPException(status_code=404, detail="Workspace not found.")
    store.update_workspace(ws_id, suspended=body.suspended)
    store.log(ws_id, su["name"], "workspace.suspended" if body.suspended else "workspace.reactivated")
    return {"id": ws_id, "suspended": body.suspended}


# ================================================================ settings (admin)
def _public_settings(ws: dict) -> dict:
    s = ws["settings"]
    return {"name": ws["name"], "roles": s["roles"], "days_per_point": s["days_per_point"],
            "sprint_days": s["sprint_days"], "ai": s["ai"],
            "jira": {"base_url": s["jira"]["base_url"], "email": s["jira"]["email"],
                     "project_key": s["jira"]["project_key"], "token_set": bool(s["jira"]["token_enc"])}}


@app.get("/api/settings", tags=["settings"])
def get_settings(c: Ctx = Depends(ctx)) -> dict:
    out = _public_settings(c.ws)
    if c.role != "admin":  # non-admins only need the basics (roles, units)
        out.pop("jira")
        out.pop("ai")
    out["my_role"] = c.role
    out["size_labels"] = SIZE_LABEL
    out["jira_status"] = jira_info(c.ws)  # connected? which project? (no secrets)
    return out


@app.put("/api/settings", tags=["settings"])
def put_settings(body: SettingsIn, c: Ctx = Depends(need("admin"))) -> dict:
    patch: dict = {}
    if body.roles is not None:
        roles = [r.strip() for r in body.roles if r.strip()]
        if not roles or len(set(x.lower() for x in roles)) != len(roles) or len(roles) > 20:
            raise HTTPException(status_code=400, detail="Give between 1 and 20 different role names.")
        removed = set(c.ws["settings"]["roles"]) - set(roles)
        stranded = [m["name"] for m in store.list_team(c.ws_id) if m["role"] in removed]
        if stranded:
            raise HTTPException(status_code=400, detail=f"{', '.join(stranded[:3])}{' and others' if len(stranded) > 3 else ''} still ha{'s' if len(stranded) == 1 else 've'} a role you're removing. Change their role on the People page first.")
        patch["roles"] = roles
    if body.days_per_point is not None:
        patch["days_per_point"] = body.days_per_point
    if body.sprint_days is not None:
        patch["sprint_days"] = body.sprint_days
    if body.ai is not None:
        ai = body.ai.model_dump(exclude_none=True)
        if "base_url" in ai:
            ai["base_url"] = ai["base_url"].strip()
        patch["ai"] = ai
    if body.jira is not None:
        j = body.jira.model_dump(exclude_none=True)
        out = {}
        if "base_url" in j:
            out["base_url"] = clean_url(j["base_url"])
        if "email" in j:
            out["email"] = j["email"].strip()
        if "project_key" in j:
            out["project_key"] = j["project_key"].strip().upper()
        if j.get("token", "").strip():
            out["token_enc"] = encrypt(j["token"].strip())
        patch["jira"] = out
    ws = store.update_workspace(c.ws_id, name=body.name, settings_patch=patch)
    store.log(c.ws_id, c.name, "settings.updated", ", ".join(list(patch) + (["name"] if body.name else [])))
    return _public_settings(ws)


@app.post("/api/settings/jira/test", tags=["settings"])
def test_jira(body: JiraSettings, c: Ctx = Depends(need("admin"))) -> dict:
    """Try the Jira details (typed or saved) and list projects to pick from."""
    saved = _jira_cfg(c.ws)
    cfg = {"base_url": clean_url(body.base_url) if body.base_url else saved["base_url"],
           "email": (body.email or saved["email"]).strip(),
           "token": (body.token or "").strip() or saved["token"],
           "project_key": body.project_key or saved["project_key"] or "X"}
    if not (cfg["base_url"] and cfg["email"] and cfg["token"]):
        return {"ok": False, "error": "Fill in the Jira address, email and API token first."}
    try:
        info = RealJira(base_url=cfg["base_url"], email=cfg["email"], api_token=cfg["token"],
                        project_key=cfg["project_key"]).check()
        return {"ok": True, **info}
    except Exception as e:
        return {"ok": False, "error": str(e)[:300]}


@app.post("/api/settings/ai/test", tags=["settings"])
def test_ai(body: AISettings, c: Ctx = Depends(need("admin"))) -> dict:
    """Ask the AI server which models it has."""
    base = (body.base_url or c.ws["settings"]["ai"]["base_url"]).rstrip("/")
    try:
        r = httpx.get(f"{base}/models", timeout=5.0)
        r.raise_for_status()
        return {"ok": True, "models": sorted(m["id"] for m in r.json().get("data", []))}
    except Exception:
        return {"ok": False, "error": f"Could not reach an AI server at {base}. Is it running?"}


@app.get("/api/audit", tags=["settings"])
def audit(c: Ctx = Depends(need("admin"))) -> list[dict]:
    return store.list_audit(c.ws_id)


# ================================================================ access: who can log in (admin)
@app.get("/api/access", tags=["access"])
def access(c: Ctx = Depends(need("admin"))) -> dict:
    return {"users": store.list_access(c.ws_id), "invites": store.list_invites(c.ws_id)}


@app.post("/api/access/invite", tags=["access"], status_code=201)
def invite(body: InviteIn, c: Ctx = Depends(need("admin"))) -> dict:
    inv = store.create_invite(c.ws_id, body.email, body.role)
    store.log(c.ws_id, c.name, "invite.created", f"{body.email} as {body.role}")
    return {**inv, "link_path": f"/invite/{inv['token']}"}


def _other_admins(ws_id: int, user_id: int) -> int:
    return sum(1 for u in store.list_access(ws_id) if u["role"] == "admin" and u["user_id"] != user_id)


@app.put("/api/access/{user_id}", tags=["access"])
def change_role(user_id: int, body: RoleIn, c: Ctx = Depends(need("admin"))) -> dict:
    cur = store.get_membership(user_id, c.ws_id)
    if cur is None:
        raise HTTPException(status_code=404, detail="That person isn't in this workspace.")
    if cur == "admin" and body.role != "admin" and _other_admins(c.ws_id, user_id) == 0:
        raise HTTPException(status_code=400, detail="A workspace needs at least one admin.")
    store.add_membership(user_id, c.ws_id, body.role)
    store.log(c.ws_id, c.name, "access.changed", f"user {user_id}: {cur} -> {body.role}")
    return {"user_id": user_id, "role": body.role}


@app.delete("/api/access/{user_id}", tags=["access"])
def remove_access(user_id: int, c: Ctx = Depends(need("admin"))) -> dict:
    cur = store.get_membership(user_id, c.ws_id)
    if cur is None:
        raise HTTPException(status_code=404, detail="That person isn't in this workspace.")
    if cur == "admin" and _other_admins(c.ws_id, user_id) == 0:
        raise HTTPException(status_code=400, detail="A workspace needs at least one admin.")
    store.remove_membership(user_id, c.ws_id)
    store.log(c.ws_id, c.name, "access.removed", f"user {user_id}")
    return {"removed": user_id}


# ================================================================ people (who work can be assigned to)
def _check_role(c: Ctx, role: str) -> None:
    roles = c.ws["settings"]["roles"]
    if role not in roles:
        raise HTTPException(status_code=400, detail=f"'{role}' isn't one of this workspace's roles: {', '.join(roles)}.")


@app.get("/api/team", tags=["team"])
def get_team(c: Ctx = Depends(ctx)) -> list[dict]:
    return [_member_view(m) for m in store.list_team(c.ws_id)]


@app.post("/api/team", tags=["team"], status_code=201)
def add_member(body: MemberIn, c: Ctx = Depends(need("lead"))) -> dict:
    _check_role(c, body.role)
    m = store.add_member(c.ws_id, name=body.name, role=body.role, skills=[s.strip() for s in body.skills if s.strip()],
                         capacity_days=body.capacity_days, email=body.email, user_id=_link_login(c.ws_id, body.email))
    store.log(c.ws_id, c.name, "person.added", f"{body.name} ({body.role})")
    return _member_view(m)


@app.put("/api/team/{member_id}", tags=["team"])
def update_member(member_id: int, body: MemberIn, c: Ctx = Depends(need("lead"))) -> dict:
    _check_role(c, body.role)
    m = store.update_member(c.ws_id, member_id, name=body.name, role=body.role,
                            skills=[s.strip() for s in body.skills if s.strip()],
                            capacity_days=body.capacity_days, email=body.email or None,
                            user_id=_link_login(c.ws_id, body.email))
    if m is None:
        raise HTTPException(status_code=404, detail="Person not found.")
    return _member_view(m)


@app.delete("/api/team/{member_id}", tags=["team"])
def delete_member(member_id: int, c: Ctx = Depends(need("admin"))) -> dict:
    if not store.delete_member(c.ws_id, member_id):
        raise HTTPException(status_code=404, detail="Person not found.")
    store.log(c.ws_id, c.name, "person.removed", f"person {member_id}")
    return {"deleted": member_id}


@app.post("/api/team/sync-jira", tags=["team"])
def sync_team_with_jira(c: Ctx = Depends(need("admin")), jira: JiraAdapter = Depends(jira_dep)) -> list[dict]:
    """Find each person's Jira account (by email, else name) so tickets can be assigned to them."""
    out = []
    for m in store.list_team(c.ws_id):
        if m["jira_account_id"]:
            out.append({"id": m["id"], "name": m["name"], "linked": True, "error": None})
            continue
        try:
            account, error = jira.find_account_id(m["email"] or m["name"]), None
        except Exception as e:
            account, error = None, str(e)[:200]
        if account:
            store.update_member(c.ws_id, m["id"], jira_account_id=account)
        out.append({"id": m["id"], "name": m["name"], "linked": bool(account), "error": error})
    return out


# ================================================================ projects
def _project_summary(c: Ctx, p: dict) -> dict:
    recs = store.list_prds(c.ws_id, p["id"])
    tasks = [t for r in recs for t in r.tasks]
    assigned = sum(1 for r in recs for t in r.tasks if r.assignments.get(t.id))
    return {"id": p["id"], "name": p["name"], "description": p["description"], "team_size": len(p["team"]),
            "prd_count": len(recs), "task_count": len(tasks), "assigned_count": assigned,
            "synced_count": sum(1 for r in recs for j in r.jira if j.get("key"))}


@app.get("/api/projects", tags=["projects"])
def list_projects(c: Ctx = Depends(ctx)) -> list[dict]:
    return [_project_summary(c, p) for p in store.list_projects(c.ws_id)]


def _valid_team(c: Ctx, team: list[TeamEntry]) -> list[dict]:
    ids = {m["id"] for m in store.list_team(c.ws_id)}
    seen, out = set(), []
    for t in team:
        if t.member_id not in ids:
            raise HTTPException(status_code=400, detail=f"Person {t.member_id} isn't in this workspace.")
        if t.member_id not in seen:
            seen.add(t.member_id)
            out.append({"member_id": t.member_id, "share": t.share})
    return out


@app.post("/api/projects", tags=["projects"], status_code=201)
def create_project(body: ProjectIn, c: Ctx = Depends(need("lead"))) -> dict:
    p = store.create_project(c.ws_id, body.name, body.description, _valid_team(c, body.team))
    store.log(c.ws_id, c.name, "project.created", body.name)
    return _project_summary(c, p)


@app.get("/api/projects/{project_id}", tags=["projects"])
def get_project(project_id: int, c: Ctx = Depends(ctx)) -> dict:
    p = _need_project(c, project_id)
    people = {m["id"]: m for m in store.list_team(c.ws_id)}
    return {**_project_summary(c, p), "team": [
        {"member_id": t["member_id"], "share": t["share"], "name": people[t["member_id"]]["name"],
         "role": people[t["member_id"]]["role"]} for t in p["team"] if t["member_id"] in people],
        "prds": [{"id": r.id, "title": r.title, "n_tasks": len(r.tasks),
                  "n_assigned": sum(1 for t in r.tasks if r.assignments.get(t.id)),
                  "n_synced": sum(1 for j in r.jira if j.get("key")), "synced": r.approved}
                 for r in store.list_prds(c.ws_id, p["id"])]}


@app.put("/api/projects/{project_id}", tags=["projects"])
def update_project(project_id: int, body: ProjectPatch, c: Ctx = Depends(need("lead"))) -> dict:
    p = _need_project(c, project_id)
    team = _valid_team(c, body.team) if body.team is not None else None
    store.update_project(c.ws_id, project_id, name=body.name, description=body.description, team=team)
    if team is not None:  # anyone removed from the team loses their assignments on this project
        keep = {str(t["member_id"]) for t in team}
        for r in store.list_prds(c.ws_id, project_id):
            r.assignments = {k: (v if v in keep else None) for k, v in r.assignments.items()}
            store.save(r)
        store.log(c.ws_id, c.name, "project.team_changed", p["name"])
    return get_project(project_id, c)


@app.delete("/api/projects/{project_id}", tags=["projects"])
def delete_project(project_id: int, c: Ctx = Depends(need("admin"))) -> dict:
    p = _need_project(c, project_id)
    store.delete_project(c.ws_id, project_id)
    store.log(c.ws_id, c.name, "project.deleted", p["name"])
    return {"deleted": project_id}


# ---- PRDs
@app.post("/api/projects/{project_id}/prds", tags=["prds"], status_code=201)
def add_prd(project_id: int, body: PRDIn, c: Ctx = Depends(need("lead"))) -> dict:
    _need_project(c, project_id)
    rec = store.add_prd(c.ws_id, project_id, body.title, body.content)
    store.log(c.ws_id, c.name, "prd.added", body.title)
    return {"id": rec.id, "title": rec.title}


@app.post("/api/projects/{project_id}/prds/upload", tags=["prds"], status_code=201)
async def upload_prd(project_id: int, title: str = Form(""), file: UploadFile = File(...),
                     c: Ctx = Depends(need("lead"))) -> dict:
    _need_project(c, project_id)
    try:
        text = extract_text(await file.read(), file.filename or "")
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    rec = store.add_prd(c.ws_id, project_id, title or (file.filename or "Untitled PRD"), text)
    store.log(c.ws_id, c.name, "prd.uploaded", rec.title)
    return {"id": rec.id, "title": rec.title, "chars": len(text)}


def _prd_view(rec) -> dict:
    return {"id": rec.id, "project_id": rec.project_id, "title": rec.title, "content": rec.content,
            "approved": rec.approved,
            "tasks": [{**t.model_dump(mode="json"), "assignee_id": rec.assignments.get(t.id),
                       "reason": rec.reasons.get(t.id, "")} for t in rec.tasks]}


@app.get("/api/prds/{prd_id}", tags=["prds"])
def get_prd(prd_id: int, c: Ctx = Depends(ctx)) -> dict:
    return _prd_view(_need_prd(c, prd_id))


@app.put("/api/prds/{prd_id}", tags=["prds"])
def edit_prd(prd_id: int, body: PRDPatch, c: Ctx = Depends(need("lead"))) -> dict:
    rec = _need_prd(c, prd_id)
    if body.title is not None:
        rec.title = body.title.strip() or rec.title
    if body.content is not None:
        rec.content = body.content
    store.save(rec)
    return _prd_view(rec)


@app.delete("/api/prds/{prd_id}", tags=["prds"])
def delete_prd(prd_id: int, c: Ctx = Depends(need("lead"))) -> dict:
    rec = _need_prd(c, prd_id)
    if any(j.get("key") for j in rec.jira):
        raise HTTPException(status_code=409, detail="This PRD already has Jira tickets, so it can't be deleted here.")
    store.delete_prd(c.ws_id, prd_id)
    store.log(c.ws_id, c.name, "prd.deleted", rec.title)
    return {"deleted": prd_id}


@app.post("/api/prds/{prd_id}/extract", tags=["prds"])
def extract(prd_id: int, c: Ctx = Depends(need("lead")), slm=Depends(slm_dep)) -> dict:
    """The AI reads the PRD and turns it into tasks (replacing any earlier extraction)."""
    rec = _need_prd(c, prd_id)
    if any(j.get("key") for j in rec.jira):
        raise HTTPException(status_code=409, detail="This PRD already has Jira tickets. Re-extracting would replace its tasks and leave those tickets orphaned.")
    try:
        task_list = slm.extract_tasks(rec.content)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"The AI could not read this PRD: {str(e)[:200]}")
    rec.tasks = normalize_roles(task_list.tasks, c.ws["settings"]["roles"])
    rec.assignments = {t.id: None for t in rec.tasks}
    rec.reasons, rec.approved, rec.jira, rec.links = {}, False, [], []
    store.save(rec)
    store.log(c.ws_id, c.name, "prd.extracted", f"{rec.title}: {len(rec.tasks)} tasks")
    return _prd_view(rec)


@app.put("/api/prds/{prd_id}/tasks/{task_id}/status", tags=["prds"])
def set_status(prd_id: int, task_id: str, body: StatusIn, c: Ctx = Depends(need("member"))) -> dict:
    rec = _need_prd(c, prd_id)
    task = next((t for t in rec.tasks if t.id == task_id), None)
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found.")
    if c.role == "member":  # members may only update tasks assigned to them
        owner = rec.assignments.get(task_id)
        mine = {str(m["id"]) for m in store.list_team(c.ws_id) if m["user_id"] == c.user["id"]}
        if owner not in mine:
            raise HTTPException(status_code=403, detail="You can only update tasks assigned to you.")
    task.status = body.status
    store.save(rec)
    return {"task_id": task_id, "status": task.status}


# ---- board, assignment, plan, sync
def _project_prds(c: Ctx, project_id: int):
    return _need_project(c, project_id), store.list_prds(c.ws_id, project_id)


@app.get("/api/projects/{project_id}/board", tags=["board"])
def board(project_id: int, c: Ctx = Depends(ctx)) -> dict:
    p, recs = _project_prds(c, project_id)
    mine = [str(m["id"]) for m in store.list_team(c.ws_id) if m["user_id"] == c.user["id"]]
    return {"project": {"id": p["id"], "name": p["name"]}, "me_member_ids": mine, **build_board(c.ws, p, recs)}


@app.post("/api/projects/{project_id}/auto-assign", tags=["board"])
def auto(project_id: int, body: AutoAssignIn = AutoAssignIn(), c: Ctx = Depends(need("lead"))) -> dict:
    p, recs = _project_prds(c, project_id)
    result = auto_assign(c.ws, p, recs, body.scope)
    store.log(c.ws_id, c.name, "project.auto_assigned", f"{p['name']} ({body.scope}): {result['assigned']} assigned")
    return {**result, "board": board(project_id, c)}


@app.put("/api/projects/{project_id}/assign", tags=["board"])
def assign(project_id: int, body: AssignIn, c: Ctx = Depends(need("lead"))) -> dict:
    """Move a task to a person (or back to Unassigned). Remembers the choice to learn from it."""
    p, recs = _project_prds(c, project_id)
    rec = next((r for r in recs if r.id == body.prd_id), None)
    task = next((t for t in rec.tasks if t.id == body.task_id), None) if rec else None
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found in this project.")
    devs = {d.id: d for d in project_devs(c.ws, p)}
    if body.member_id is not None and body.member_id not in devs:
        raise HTTPException(status_code=400, detail="That person isn't on this project's team.")
    previous = rec.assignments.get(task.id)
    rec.assignments[task.id] = body.member_id
    if body.member_id:
        d = devs[body.member_id]
        rec.reasons[task.id] = "Assigned by hand." + ("" if d.role == task.type else f" Note: this is a {task.type} task and {d.name} is a {d.role}.")
        if previous != body.member_id:
            store.add_override(c.ws_id, task_text(task), body.member_id)
    else:
        rec.reasons.pop(task.id, None)
    store.save(rec)
    store.log(c.ws_id, c.name, "task.assigned", f"{task.title} -> {devs[body.member_id].name if body.member_id else 'unassigned'}")
    return {"board": board(project_id, c),
            "role_mismatch": bool(body.member_id and devs[body.member_id].role != task.type)}


@app.get("/api/projects/{project_id}/plan", tags=["board"])
def plan(project_id: int, c: Ctx = Depends(ctx)) -> dict:
    p, recs = _project_prds(c, project_id)
    return build_plan(c.ws, p, recs)


@app.post("/api/projects/{project_id}/sync-jira", tags=["board"])
def sync_jira(project_id: int, c: Ctx = Depends(need("lead")), jira: JiraAdapter = Depends(jira_dep)) -> dict:
    """Create tickets for new tasks and update assignees on tickets already sent (safe to press again)."""
    p, recs = _project_prds(c, project_id)
    if not any(r.tasks for r in recs):
        raise HTTPException(status_code=400, detail="There are no tasks to send yet.")
    totals = {"created": 0, "updated": 0, "already_synced": 0, "errors": []}
    for r in recs:
        if r.tasks:
            out = sync_prd(r, c.ws, jira)
            totals["created"] += out["created"]
            totals["updated"] += out["updated"]
            totals["already_synced"] += out["already_synced"]
            totals["errors"] += out["errors"]
    totals["demo_mode"] = not isinstance(jira, RealJira)
    store.log(c.ws_id, c.name, "project.synced_to_jira", f"{p['name']}: {totals['created']} created")
    return {**totals, "board": board(project_id, c)}


# ================================================================ my tasks
@app.get("/api/me/tasks", tags=["me"])
def my_tasks(c: Ctx = Depends(ctx)) -> dict:
    mine = {str(m["id"]): m for m in store.list_team(c.ws_id) if m["user_id"] == c.user["id"]}
    projects = {p["id"]: p for p in store.list_projects(c.ws_id)}
    ji = jira_info(c.ws)
    out = []
    for r in store.list_prds(c.ws_id):
        for t in r.tasks:
            if r.assignments.get(t.id) in mine:
                out.append({"prd_id": r.id, "task_id": t.id, "title": t.title, "description": t.description,
                            "acceptance_criteria": t.acceptance_criteria, "status": t.status, "type": t.type,
                            "priority": t.priority.value, "size": SIZE_LABEL[t.estimated_effort.value],
                            "days": round(t.points * dpp(c.ws), 1), "project": projects[r.project_id]["name"],
                            "prd_title": r.title,
                            "jira_key": (k := next((j["key"] for j in r.jira if j["task_id"] == t.id and j.get("key")), None)),
                            "jira_url": f"{ji['base_url']}/browse/{k}" if k and ji["connected"] else None})
    return {"linked": bool(mine), "tasks": out}
