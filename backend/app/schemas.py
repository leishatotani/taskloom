"""Pydantic data contracts shared across the pipeline.

`Task` / `TaskList` are the fixed JSON contract the SLM must produce (and that
LM Studio's `json_schema` structured-output enforces). `Developer`, `Assignment`,
and `AllocationResult` are the allocation engine's I/O.
"""
from __future__ import annotations

from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field, field_validator


class DevType(str, Enum):
    """Built-in role names. Roles are configurable per workspace, so Task.type / Developer.role
    are plain strings; this enum only provides the default names."""
    frontend = "Frontend"
    backend = "Backend"
    devops = "DevOps"


DEFAULT_ROLES: list[str] = ["Frontend", "Backend", "DevOps", "QA", "Design"]


def _plain(v):
    """Enum member -> its plain string value (so str(role) is always the role name)."""
    return v.value if isinstance(v, Enum) else v


class Priority(str, Enum):
    low = "Low"
    medium = "Medium"
    high = "High"
    critical = "Critical"


class Effort(str, Enum):
    """T-shirt sizes — SLMs estimate categorical buckets far more reliably than hours."""
    xs = "XS"
    s = "S"
    m = "M"
    l = "L"
    xl = "XL"


# Story-point weights used by the allocator to balance *effort*, not just task count.
EFFORT_POINTS: dict[str, int] = {"XS": 1, "S": 2, "M": 3, "L": 5, "XL": 8}
# Ordering weights so higher-priority tasks are placed first (greedy) / cost more to drop.
PRIORITY_WEIGHT: dict[str, int] = {"Low": 1, "Medium": 2, "High": 4, "Critical": 8}


class Task(BaseModel):
    """One development task extracted from a PRD (the SLM output contract)."""
    id: str = Field(..., description="Stable unique id, e.g. BE-001")
    title: str = Field(..., max_length=200)
    description: str = ""
    type: str  # a role name from the workspace's role list
    status: str = "todo"  # todo | doing | done
    priority: Priority = Priority.medium
    estimated_effort: Effort = Effort.m
    dependencies: list[str] = Field(default_factory=list, description="ids of prerequisite tasks")
    acceptance_criteria: list[str] = Field(default_factory=list)
    source_requirement: Optional[str] = Field(
        default=None, description="PRD section/quote this task derives from"
    )

    @field_validator("type", mode="before")
    @classmethod
    def _type_plain(cls, v):
        return _plain(v)

    @property
    def points(self) -> int:
        return EFFORT_POINTS[self.estimated_effort.value]

    @property
    def priority_weight(self) -> int:
        return PRIORITY_WEIGHT[self.priority.value]


class TaskList(BaseModel):
    tasks: list[Task]


class Developer(BaseModel):
    """A team member available for allocation."""
    id: str
    name: str
    role: str
    capacity_points: int = Field(default=20, ge=0, description="Sprint capacity in effort points")
    jira_account_id: Optional[str] = Field(default=None, description="Jira accountId, used to assign tickets")
    skills: list[str] = Field(default_factory=list)

    @field_validator("role", mode="before")
    @classmethod
    def _role_plain(cls, v):
        return _plain(v)


class Assignment(BaseModel):
    task_id: str
    developer_id: Optional[str] = None  # None => left unassigned
    reason: str = ""


class DevLoad(BaseModel):
    developer_id: str
    name: str
    role: str
    assigned_points: int
    task_count: int


class AllocationResult(BaseModel):
    assignments: list[Assignment]
    loads: list[DevLoad]
    unassigned_task_ids: list[str] = Field(default_factory=list)
