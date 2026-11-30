"""Persistent store (SQLAlchemy). SQLite by default, PostgreSQL via DATABASE_URL.

Everything a company owns is tagged with its `workspace_id`, and every query here is filtered
by it, so one company can never see another's data.

Tables: users, workspaces, memberships (who has which access role in which workspace), invites,
team members (the people work is assigned to), projects (with their chosen project team),
prds, overrides (the lead's corrections, for learning) and an audit log.
"""
from __future__ import annotations

import json
import os
import re
import secrets
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import (Boolean, Column, DateTime, Float, Integer, String, Text, UniqueConstraint,
                        create_engine, delete, inspect, select, text)
from sqlalchemy.orm import DeclarativeBase, Session
from sqlalchemy.pool import StaticPool

from app.config import settings
from app.schemas import DEFAULT_ROLES, Task

ACCESS_ROLES = ["viewer", "member", "lead", "admin"]  # lowest -> highest
RANK = {r: i + 1 for i, r in enumerate(ACCESS_ROLES)}

DEFAULT_SETTINGS = {
    "roles": DEFAULT_ROLES,
    "days_per_point": 0.5,      # 1 effort point = half a working day
    "sprint_days": 10,          # working days in a sprint
    "ai": {"mode": "rules", "base_url": "http://localhost:11434/v1", "model": "qwen2.5:3b"},
    "jira": {"base_url": "", "email": "", "token_enc": "", "project_key": ""},
}


def _now():
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class UserRow(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, autoincrement=True)
    email = Column(String, unique=True, nullable=False, index=True)
    name = Column(String, nullable=False)
    password_hash = Column(String, nullable=False)
    is_superadmin = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), default=_now)


class WorkspaceRow(Base):
    __tablename__ = "workspaces"
    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String, nullable=False)
    settings_json = Column(Text, nullable=False, default="{}")
    suspended = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), default=_now)


class MembershipRow(Base):
    __tablename__ = "memberships"
    __table_args__ = (UniqueConstraint("user_id", "workspace_id"),)
    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, nullable=False, index=True)
    workspace_id = Column(Integer, nullable=False, index=True)
    role = Column(String, nullable=False)


class InviteRow(Base):
    __tablename__ = "invites"
    token = Column(String, primary_key=True)
    workspace_id = Column(Integer, nullable=False)
    email = Column(String, nullable=False)
    role = Column(String, nullable=False)
    used = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), default=_now)


class MemberRow(Base):
    """A person work can be assigned to (may or may not have a login)."""
    __tablename__ = "team_members"
    id = Column(Integer, primary_key=True, autoincrement=True)
    workspace_id = Column(Integer, nullable=False, index=True)
    name = Column(String, nullable=False)
    email = Column(String, nullable=True)
    role = Column(String, nullable=False)
    skills_json = Column(Text, nullable=False, default="[]")
    capacity_days = Column(Float, nullable=False, default=8.0)
    jira_account_id = Column(String, nullable=True)
    user_id = Column(Integer, nullable=True)


class ProjectRow(Base):
    __tablename__ = "projects"
    id = Column(Integer, primary_key=True, autoincrement=True)
    workspace_id = Column(Integer, nullable=False, index=True)
    name = Column(String, nullable=False)
    description = Column(Text, nullable=False, default="")
    team_json = Column(Text, nullable=False, default="[]")  # [{"member_id": 3, "share": 50}]
    created_at = Column(DateTime(timezone=True), default=_now)


class PRDRow(Base):
    __tablename__ = "prds"
    id = Column(Integer, primary_key=True, autoincrement=True)
    workspace_id = Column(Integer, nullable=False, index=True)
    project_id = Column(Integer, nullable=False, index=True)
    title = Column(String, nullable=False)
    content = Column(Text, nullable=False)
    tasks_json = Column(Text, nullable=False, default="[]")
    assignments_json = Column(Text, nullable=False, default="{}")
    reasons_json = Column(Text, nullable=False, default="{}")
    approved = Column(Boolean, nullable=False, default=False)
    jira_json = Column(Text, nullable=False, default="[]")
    links_json = Column(Text, nullable=False, default="[]")
    created_at = Column(DateTime(timezone=True), default=_now)


class OverrideRow(Base):
    __tablename__ = "overrides"
    id = Column(Integer, primary_key=True, autoincrement=True)
    workspace_id = Column(Integer, nullable=False, index=True)
    text = Column(Text, nullable=False)
    member_id = Column(String, nullable=False)


class AuditRow(Base):
    __tablename__ = "audit_log"
    id = Column(Integer, primary_key=True, autoincrement=True)
    workspace_id = Column(Integer, nullable=True, index=True)
    user_name = Column(String, nullable=False, default="")
    action = Column(String, nullable=False)
    detail = Column(Text, nullable=False, default="")
    created_at = Column(DateTime(timezone=True), default=_now)


@dataclass
class PRDRecord:
    id: int
    workspace_id: int
    project_id: int
    title: str
    content: str
    tasks: list[Task] = field(default_factory=list)
    assignments: dict[str, Optional[str]] = field(default_factory=dict)  # task_id -> member id (str) or None
    reasons: dict[str, str] = field(default_factory=dict)                # task_id -> plain-words explanation
    approved: bool = False
    jira: list[dict] = field(default_factory=list)                       # [{task_id, key, id, ...}]
    links: list[str] = field(default_factory=list)                       # "KEY-1>KEY-2" links already created


def _make_engine(url: str):
    if url.startswith("sqlite"):
        if ":memory:" in url or url in ("sqlite://", "sqlite:///"):
            return create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        path = url.replace("sqlite:///", "", 1)
        if path:
            os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        return create_engine(url, connect_args={"check_same_thread": False})
    return create_engine(url, pool_pre_ping=True)


def _prd(row: PRDRow) -> PRDRecord:
    return PRDRecord(
        id=row.id, workspace_id=row.workspace_id, project_id=row.project_id, title=row.title, content=row.content,
        tasks=[Task.model_validate(t) for t in json.loads(row.tasks_json)],
        assignments=json.loads(row.assignments_json), reasons=json.loads(row.reasons_json),
        approved=bool(row.approved), jira=json.loads(row.jira_json), links=json.loads(row.links_json),
    )


def _user(r: UserRow) -> dict:
    return {"id": r.id, "email": r.email, "name": r.name, "is_superadmin": bool(r.is_superadmin),
            "password_hash": r.password_hash}


def _member(r: MemberRow) -> dict:
    return {"id": r.id, "workspace_id": r.workspace_id, "name": r.name, "email": r.email, "role": r.role,
            "skills": json.loads(r.skills_json), "capacity_days": r.capacity_days,
            "jira_account_id": r.jira_account_id, "user_id": r.user_id}


def _project(r: ProjectRow) -> dict:
    return {"id": r.id, "workspace_id": r.workspace_id, "name": r.name, "description": r.description,
            "team": json.loads(r.team_json), "created_at": r.created_at.isoformat() if r.created_at else None}


def _merge(base: dict, extra: dict) -> dict:
    out = json.loads(json.dumps(base))
    for k, v in extra.items():
        out[k] = _merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else v
    return out


class Store:
    def __init__(self, url: Optional[str] = None) -> None:
        self.engine = _make_engine(url or settings.database_url)
        self._drop_legacy_tables()
        Base.metadata.create_all(self.engine)

    def _drop_legacy_tables(self) -> None:
        """The pre-workspace prototype had a `prds` table without workspace_id; drop old tables."""
        insp = inspect(self.engine)
        if "prds" in insp.get_table_names() and "workspace_id" not in [c["name"] for c in insp.get_columns("prds")]:
            with self.engine.begin() as c:
                for t in ("prds", "developers", "overrides"):
                    c.execute(text(f"DROP TABLE IF EXISTS {t}"))

    # ------------------------------------------------------------- users
    def create_user(self, email: str, name: str, password_hash: str, is_superadmin: bool = False) -> dict:
        with Session(self.engine) as s:
            row = UserRow(email=email.strip().lower(), name=name.strip(), password_hash=password_hash,
                          is_superadmin=is_superadmin)
            s.add(row)
            s.commit()
            return _user(row)

    def get_user_by_email(self, email: str) -> Optional[dict]:
        with Session(self.engine) as s:
            row = s.execute(select(UserRow).where(UserRow.email == email.strip().lower())).scalar_one_or_none()
            return _user(row) if row else None

    def get_user(self, user_id: int) -> Optional[dict]:
        with Session(self.engine) as s:
            row = s.get(UserRow, user_id)
            return _user(row) if row else None

    def has_superadmin(self) -> bool:
        with Session(self.engine) as s:
            return s.execute(select(UserRow.id).where(UserRow.is_superadmin.is_(True)).limit(1)).first() is not None

    # ------------------------------------------------------------- workspaces
    def create_workspace(self, name: str) -> dict:
        with Session(self.engine) as s:
            row = WorkspaceRow(name=name.strip(), settings_json=json.dumps(DEFAULT_SETTINGS))
            s.add(row)
            s.commit()
            return self._ws(row)

    @staticmethod
    def _ws(row: WorkspaceRow) -> dict:
        return {"id": row.id, "name": row.name, "suspended": bool(row.suspended),
                "settings": _merge(DEFAULT_SETTINGS, json.loads(row.settings_json or "{}")),
                "created_at": row.created_at.isoformat() if row.created_at else None}

    def get_workspace(self, ws_id: int) -> Optional[dict]:
        with Session(self.engine) as s:
            row = s.get(WorkspaceRow, ws_id)
            return self._ws(row) if row else None

    def list_workspaces(self) -> list[dict]:
        with Session(self.engine) as s:
            return [self._ws(r) for r in s.execute(select(WorkspaceRow).order_by(WorkspaceRow.id)).scalars()]

    def update_workspace(self, ws_id: int, *, name: Optional[str] = None, settings_patch: Optional[dict] = None,
                         suspended: Optional[bool] = None) -> dict:
        with Session(self.engine) as s:
            row = s.get(WorkspaceRow, ws_id)
            if name is not None:
                row.name = name.strip()
            if suspended is not None:
                row.suspended = suspended
            if settings_patch:
                cur = json.loads(row.settings_json or "{}")
                row.settings_json = json.dumps(_merge(_merge(DEFAULT_SETTINGS, cur), settings_patch))
            s.commit()
            return self._ws(row)

    def workspace_counts(self, ws_id: int) -> dict:
        with Session(self.engine) as s:
            def n(model, col=None):
                return len(s.execute(select(model.id).where(model.workspace_id == ws_id)).all())
            return {"users": n(MembershipRow), "people": n(MemberRow), "projects": n(ProjectRow), "prds": n(PRDRow)}

    # ------------------------------------------------------------- memberships / invites
    def add_membership(self, user_id: int, ws_id: int, role: str) -> None:
        with Session(self.engine) as s:
            row = s.execute(select(MembershipRow).where(MembershipRow.user_id == user_id,
                                                        MembershipRow.workspace_id == ws_id)).scalar_one_or_none()
            if row:
                row.role = role
            else:
                s.add(MembershipRow(user_id=user_id, workspace_id=ws_id, role=role))
            s.commit()

    def get_membership(self, user_id: int, ws_id: int) -> Optional[str]:
        with Session(self.engine) as s:
            row = s.execute(select(MembershipRow).where(MembershipRow.user_id == user_id,
                                                        MembershipRow.workspace_id == ws_id)).scalar_one_or_none()
            return row.role if row else None

    def user_workspaces(self, user_id: int) -> list[dict]:
        with Session(self.engine) as s:
            rows = s.execute(select(MembershipRow).where(MembershipRow.user_id == user_id)
                             .order_by(MembershipRow.id)).scalars().all()
            out = []
            for m in rows:
                ws = s.get(WorkspaceRow, m.workspace_id)
                if ws:
                    out.append({"workspace_id": ws.id, "workspace_name": ws.name, "role": m.role,
                                "suspended": bool(ws.suspended)})
            return out

    def list_access(self, ws_id: int) -> list[dict]:
        with Session(self.engine) as s:
            rows = s.execute(select(MembershipRow).where(MembershipRow.workspace_id == ws_id)
                             .order_by(MembershipRow.id)).scalars().all()
            out = []
            for m in rows:
                u = s.get(UserRow, m.user_id)
                out.append({"user_id": u.id, "name": u.name, "email": u.email, "role": m.role})
            return out

    def remove_membership(self, user_id: int, ws_id: int) -> None:
        with Session(self.engine) as s:
            s.execute(delete(MembershipRow).where(MembershipRow.user_id == user_id,
                                                  MembershipRow.workspace_id == ws_id))
            s.commit()

    def create_invite(self, ws_id: int, email: str, role: str) -> dict:
        token = secrets.token_urlsafe(24)
        with Session(self.engine) as s:
            s.add(InviteRow(token=token, workspace_id=ws_id, email=email.strip().lower(), role=role))
            s.commit()
        return {"token": token, "email": email.strip().lower(), "role": role, "workspace_id": ws_id}

    def get_invite(self, token: str) -> Optional[dict]:
        with Session(self.engine) as s:
            row = s.get(InviteRow, token)
            if row is None:
                return None
            return {"token": row.token, "workspace_id": row.workspace_id, "email": row.email,
                    "role": row.role, "used": bool(row.used)}

    def use_invite(self, token: str) -> None:
        with Session(self.engine) as s:
            row = s.get(InviteRow, token)
            row.used = True
            s.commit()

    def list_invites(self, ws_id: int) -> list[dict]:
        with Session(self.engine) as s:
            rows = s.execute(select(InviteRow).where(InviteRow.workspace_id == ws_id, InviteRow.used.is_(False))
                             .order_by(InviteRow.created_at)).scalars().all()
            return [{"token": r.token, "email": r.email, "role": r.role} for r in rows]

    # ------------------------------------------------------------- team members (people work is assigned to)
    def list_team(self, ws_id: int) -> list[dict]:
        with Session(self.engine) as s:
            rows = s.execute(select(MemberRow).where(MemberRow.workspace_id == ws_id).order_by(MemberRow.id)).scalars()
            return [_member(r) for r in rows]

    def get_member(self, ws_id: int, member_id: int) -> Optional[dict]:
        with Session(self.engine) as s:
            row = s.get(MemberRow, member_id)
            return _member(row) if row and row.workspace_id == ws_id else None

    def add_member(self, ws_id: int, *, name: str, role: str, skills: list[str], capacity_days: float,
                   email: Optional[str] = None, jira_account_id: Optional[str] = None,
                   user_id: Optional[int] = None) -> dict:
        with Session(self.engine) as s:
            row = MemberRow(workspace_id=ws_id, name=name.strip(), role=role, skills_json=json.dumps(skills),
                            capacity_days=capacity_days, email=(email or None), jira_account_id=jira_account_id,
                            user_id=user_id)
            s.add(row)
            s.commit()
            return _member(row)

    def update_member(self, ws_id: int, member_id: int, **fields) -> Optional[dict]:
        with Session(self.engine) as s:
            row = s.get(MemberRow, member_id)
            if row is None or row.workspace_id != ws_id:
                return None
            for k, v in fields.items():
                if k == "skills":
                    row.skills_json = json.dumps(v)
                elif k in ("name", "role", "capacity_days", "email", "jira_account_id", "user_id"):
                    setattr(row, k, v)
            s.commit()
            return _member(row)

    def delete_member(self, ws_id: int, member_id: int) -> bool:
        with Session(self.engine) as s:
            row = s.get(MemberRow, member_id)
            if row is None or row.workspace_id != ws_id:
                return False
            s.delete(row)
            s.commit()
        # remove from project teams and clear their assignments
        for p in self.list_projects(ws_id):
            if any(t["member_id"] == member_id for t in p["team"]):
                self.update_project(ws_id, p["id"], team=[t for t in p["team"] if t["member_id"] != member_id])
        for rec in self.list_prds(ws_id):
            if str(member_id) in rec.assignments.values():
                rec.assignments = {k: (None if v == str(member_id) else v) for k, v in rec.assignments.items()}
                self.save(rec)
        return True

    # ------------------------------------------------------------- projects
    def create_project(self, ws_id: int, name: str, description: str = "", team: Optional[list] = None) -> dict:
        with Session(self.engine) as s:
            row = ProjectRow(workspace_id=ws_id, name=name.strip(), description=description,
                             team_json=json.dumps(team or []))
            s.add(row)
            s.commit()
            return _project(row)

    def list_projects(self, ws_id: int) -> list[dict]:
        with Session(self.engine) as s:
            rows = s.execute(select(ProjectRow).where(ProjectRow.workspace_id == ws_id)
                             .order_by(ProjectRow.id.desc())).scalars()
            return [_project(r) for r in rows]

    def get_project(self, ws_id: int, project_id: int) -> Optional[dict]:
        with Session(self.engine) as s:
            row = s.get(ProjectRow, project_id)
            return _project(row) if row and row.workspace_id == ws_id else None

    def update_project(self, ws_id: int, project_id: int, *, name: Optional[str] = None,
                       description: Optional[str] = None, team: Optional[list] = None) -> Optional[dict]:
        with Session(self.engine) as s:
            row = s.get(ProjectRow, project_id)
            if row is None or row.workspace_id != ws_id:
                return None
            if name is not None:
                row.name = name.strip()
            if description is not None:
                row.description = description
            if team is not None:
                row.team_json = json.dumps(team)
            s.commit()
            return _project(row)

    def delete_project(self, ws_id: int, project_id: int) -> bool:
        with Session(self.engine) as s:
            row = s.get(ProjectRow, project_id)
            if row is None or row.workspace_id != ws_id:
                return False
            s.execute(delete(PRDRow).where(PRDRow.project_id == project_id, PRDRow.workspace_id == ws_id))
            s.delete(row)
            s.commit()
            return True

    # ------------------------------------------------------------- PRDs
    def add_prd(self, ws_id: int, project_id: int, title: str, content: str) -> PRDRecord:
        with Session(self.engine) as s:
            row = PRDRow(workspace_id=ws_id, project_id=project_id, title=title.strip(), content=content)
            s.add(row)
            s.commit()
            return _prd(row)

    def get_prd(self, ws_id: int, prd_id: int) -> Optional[PRDRecord]:
        with Session(self.engine) as s:
            row = s.get(PRDRow, prd_id)
            return _prd(row) if row and row.workspace_id == ws_id else None

    def list_prds(self, ws_id: int, project_id: Optional[int] = None) -> list[PRDRecord]:
        with Session(self.engine) as s:
            q = select(PRDRow).where(PRDRow.workspace_id == ws_id)
            if project_id is not None:
                q = q.where(PRDRow.project_id == project_id)
            return [_prd(r) for r in s.execute(q.order_by(PRDRow.id)).scalars()]

    def save(self, rec: PRDRecord) -> None:
        with Session(self.engine) as s:
            row = s.get(PRDRow, rec.id)
            row.title, row.content = rec.title, rec.content
            row.tasks_json = json.dumps([t.model_dump(mode="json") for t in rec.tasks])
            row.assignments_json = json.dumps(rec.assignments)
            row.reasons_json = json.dumps(rec.reasons)
            row.approved, row.jira_json = rec.approved, json.dumps(rec.jira)
            row.links_json = json.dumps(rec.links)
            s.commit()

    def delete_prd(self, ws_id: int, prd_id: int) -> bool:
        with Session(self.engine) as s:
            row = s.get(PRDRow, prd_id)
            if row is None or row.workspace_id != ws_id:
                return False
            s.delete(row)
            s.commit()
            return True

    # ------------------------------------------------------------- learned overrides
    def add_override(self, ws_id: int, text_: str, member_id: str) -> None:
        with Session(self.engine) as s:
            s.add(OverrideRow(workspace_id=ws_id, text=text_, member_id=member_id))
            s.commit()

    def list_overrides(self, ws_id: int) -> list[dict]:
        with Session(self.engine) as s:
            rows = s.execute(select(OverrideRow).where(OverrideRow.workspace_id == ws_id)
                             .order_by(OverrideRow.id)).scalars().all()
            return [{"text": r.text, "developer_id": r.member_id} for r in rows]

    def clear_overrides(self, ws_id: int) -> None:
        with Session(self.engine) as s:
            s.execute(delete(OverrideRow).where(OverrideRow.workspace_id == ws_id))
            s.commit()

    # ------------------------------------------------------------- audit log
    def log(self, ws_id: Optional[int], user_name: str, action: str, detail: str = "") -> None:
        with Session(self.engine) as s:
            s.add(AuditRow(workspace_id=ws_id, user_name=user_name, action=action, detail=detail))
            s.commit()

    def list_audit(self, ws_id: Optional[int], limit: int = 100) -> list[dict]:
        with Session(self.engine) as s:
            q = select(AuditRow).where(AuditRow.workspace_id == ws_id).order_by(AuditRow.id.desc()).limit(limit)
            return [{"id": r.id, "user": r.user_name, "action": r.action, "detail": r.detail,
                     "at": r.created_at.isoformat() if r.created_at else None} for r in s.execute(q).scalars()]

    # ------------------------------------------------------------- test helper
    def reset(self) -> None:
        with Session(self.engine) as s:
            for model in (AuditRow, OverrideRow, PRDRow, ProjectRow, MemberRow, InviteRow, MembershipRow,
                          WorkspaceRow, UserRow):
                s.execute(delete(model))
            s.commit()


store = Store()


def slugify(text_: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text_.lower()).strip("-")
