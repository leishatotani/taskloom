"""Persistent store (SQLAlchemy). SQLite by default, PostgreSQL via DATABASE_URL.

Tables: `developers` and `prds`. A PRD row keeps its tasks / assignments / Jira
results as JSON, so nothing is lost when the server restarts. The in-memory
`PRDRecord` objects are the working copy; `store.save(rec)` writes them through.
"""
from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from typing import Optional

from sqlalchemy import Boolean, Column, Integer, String, Text, create_engine, delete, select
from sqlalchemy.orm import DeclarativeBase, Session
from sqlalchemy.pool import StaticPool

from app.config import settings
from app.schemas import Developer, DevType, Task

# Default demo team: 2 Frontend, 2 Backend, 1 DevOps.
DEFAULT_TEAM: list[Developer] = [
    Developer(id="d1", name="Aria", role=DevType.frontend),
    Developer(id="d2", name="Bala", role=DevType.frontend),
    Developer(id="d3", name="Chen", role=DevType.backend),
    Developer(id="d4", name="Devi", role=DevType.backend),
    Developer(id="d5", name="Esa", role=DevType.devops),
]


class Base(DeclarativeBase):
    pass


class DevRow(Base):
    __tablename__ = "developers"
    id = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    role = Column(String, nullable=False)
    capacity_points = Column(Integer, nullable=False, default=20)
    jira_account_id = Column(String, nullable=True)


class PRDRow(Base):
    __tablename__ = "prds"
    id = Column(Integer, primary_key=True, autoincrement=True)
    title = Column(String, nullable=False)
    content = Column(Text, nullable=False)
    tasks_json = Column(Text, nullable=False, default="[]")
    assignments_json = Column(Text, nullable=False, default="{}")
    approved = Column(Boolean, nullable=False, default=False)
    jira_json = Column(Text, nullable=False, default="[]")


class OverrideRow(Base):
    __tablename__ = "overrides"
    id = Column(Integer, primary_key=True, autoincrement=True)
    prd_id = Column(Integer, nullable=False)
    task_id = Column(String, nullable=False)
    text = Column(Text, nullable=False)
    developer_id = Column(String, nullable=False)


@dataclass
class PRDRecord:
    id: int
    title: str
    content: str
    tasks: list[Task] = field(default_factory=list)
    # current assignment state (task_id -> developer_id or None); reflects human edits
    assignments: dict[str, Optional[str]] = field(default_factory=dict)
    approved: bool = False
    jira: list[dict] = field(default_factory=list)  # [{task_id, key, id, assignee}]


def _make_engine(url: str):
    if url.startswith("sqlite"):
        if ":memory:" in url or url in ("sqlite://", "sqlite:///"):
            return create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        path = url.replace("sqlite:///", "", 1)
        if path:
            os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        return create_engine(url, connect_args={"check_same_thread": False})
    return create_engine(url, pool_pre_ping=True)


def _to_record(row: PRDRow) -> PRDRecord:
    return PRDRecord(
        id=row.id, title=row.title, content=row.content,
        tasks=[Task.model_validate(t) for t in json.loads(row.tasks_json)],
        assignments=json.loads(row.assignments_json),
        approved=bool(row.approved), jira=json.loads(row.jira_json),
    )


class Store:
    def __init__(self, url: Optional[str] = None) -> None:
        self.engine = _make_engine(url or settings.database_url)
        Base.metadata.create_all(self.engine)
        self._seed_team()

    # ---- team ----
    def _seed_team(self) -> None:
        with Session(self.engine) as s:
            if s.execute(select(DevRow.id).limit(1)).first() is None:
                for d in DEFAULT_TEAM:
                    s.add(DevRow(id=d.id, name=d.name, role=d.role.value,
                                 capacity_points=d.capacity_points, jira_account_id=d.jira_account_id))
                s.commit()

    @property
    def developers(self) -> list[Developer]:
        with Session(self.engine) as s:
            rows = s.execute(select(DevRow).order_by(DevRow.id)).scalars().all()
            return [Developer(id=r.id, name=r.name, role=DevType(r.role),
                              capacity_points=r.capacity_points, jira_account_id=r.jira_account_id)
                    for r in rows]

    def dev_by_id(self, dev_id: Optional[str]) -> Optional[Developer]:
        if dev_id is None:
            return None
        return next((d for d in self.developers if d.id == dev_id), None)

    def upsert_developer(self, dev: Developer) -> Developer:
        with Session(self.engine) as s:
            row = s.get(DevRow, dev.id)
            if row is None:
                row = DevRow(id=dev.id)
                s.add(row)
            row.name, row.role = dev.name, dev.role.value
            row.capacity_points, row.jira_account_id = dev.capacity_points, dev.jira_account_id
            s.commit()
        return dev

    def delete_developer(self, dev_id: str) -> bool:
        with Session(self.engine) as s:
            row = s.get(DevRow, dev_id)
            if row is None:
                return False
            s.delete(row)
            s.commit()
        # Clear this developer from any saved assignments.
        for rec in self.list_prds():
            if dev_id in rec.assignments.values():
                rec.assignments = {k: (None if v == dev_id else v) for k, v in rec.assignments.items()}
                self.save(rec)
        return True

    def next_dev_id(self) -> str:
        nums = [int(d.id[1:]) for d in self.developers if d.id[1:].isdigit()]
        return f"d{max(nums, default=0) + 1}"

    # ---- PRDs ----
    def add_prd(self, title: str, content: str) -> PRDRecord:
        with Session(self.engine) as s:
            row = PRDRow(title=title, content=content)
            s.add(row)
            s.commit()
            return _to_record(row)

    def get_prd(self, prd_id: int) -> Optional[PRDRecord]:
        with Session(self.engine) as s:
            row = s.get(PRDRow, prd_id)
            return _to_record(row) if row else None

    def list_prds(self) -> list[PRDRecord]:
        with Session(self.engine) as s:
            return [_to_record(r) for r in s.execute(select(PRDRow).order_by(PRDRow.id)).scalars()]

    def save(self, rec: PRDRecord) -> None:
        with Session(self.engine) as s:
            row = s.get(PRDRow, rec.id)
            row.title, row.content = rec.title, rec.content
            row.tasks_json = json.dumps([t.model_dump(mode="json") for t in rec.tasks])
            row.assignments_json = json.dumps(rec.assignments)
            row.approved, row.jira_json = rec.approved, json.dumps(rec.jira)
            s.commit()

    # ---- learned overrides ----
    def add_override(self, prd_id: int, task_id: str, text: str, developer_id: str) -> None:
        with Session(self.engine) as s:
            s.add(OverrideRow(prd_id=prd_id, task_id=task_id, text=text, developer_id=developer_id))
            s.commit()

    def list_overrides(self) -> list[dict]:
        with Session(self.engine) as s:
            rows = s.execute(select(OverrideRow).order_by(OverrideRow.id)).scalars().all()
            return [{"prd_id": r.prd_id, "task_id": r.task_id, "text": r.text,
                     "developer_id": r.developer_id} for r in rows]

    def clear_overrides(self) -> None:
        with Session(self.engine) as s:
            s.execute(delete(OverrideRow))
            s.commit()

    def reset(self) -> None:
        """Test helper — restore a pristine store."""
        with Session(self.engine) as s:
            s.execute(delete(OverrideRow))
            s.execute(delete(PRDRow))
            s.execute(delete(DevRow))
            s.commit()
        self._seed_team()


store = Store()
