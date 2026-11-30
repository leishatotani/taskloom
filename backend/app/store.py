"""In-memory store for the midterm slice.

Deliberately simple so the slice runs without a database server. The PostgreSQL
schema (prd / task / developer / allocation / jira_sync) is the post-midterm
refinement; this mirrors those entities in process memory.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from itertools import count
from typing import Optional

from app.schemas import Developer, DevType, Task

# Default demo team: 2 Frontend, 2 Backend, 1 DevOps.
DEFAULT_TEAM: list[Developer] = [
    Developer(id="d1", name="Aria", role=DevType.frontend),
    Developer(id="d2", name="Bala", role=DevType.frontend),
    Developer(id="d3", name="Chen", role=DevType.backend),
    Developer(id="d4", name="Devi", role=DevType.backend),
    Developer(id="d5", name="Esa", role=DevType.devops),
]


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


class Store:
    def __init__(self) -> None:
        self.developers: list[Developer] = list(DEFAULT_TEAM)
        self._prds: dict[int, PRDRecord] = {}
        self._seq = count(1)

    def add_prd(self, title: str, content: str) -> PRDRecord:
        rec = PRDRecord(id=next(self._seq), title=title, content=content)
        self._prds[rec.id] = rec
        return rec

    def get_prd(self, prd_id: int) -> Optional[PRDRecord]:
        return self._prds.get(prd_id)

    def list_prds(self) -> list[PRDRecord]:
        return list(self._prds.values())

    def dev_by_id(self, dev_id: Optional[str]) -> Optional[Developer]:
        if dev_id is None:
            return None
        return next((d for d in self.developers if d.id == dev_id), None)

    def reset(self) -> None:
        """Test helper — restore a pristine store."""
        self.developers = list(DEFAULT_TEAM)
        self._prds = {}
        self._seq = count(1)


store = Store()
