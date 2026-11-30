"""Greedy allocation engine (midterm MVP).

The OR-Tools CP-SAT optimizer is the post-midterm replacement; this greedy
allocator is both the shippable MVP and the permanent baseline to compare against.
"""
from __future__ import annotations

import statistics
from collections import defaultdict

from app.schemas import Assignment, AllocationResult, DevLoad, Developer, Task


def greedy_allocate(tasks: list[Task], developers: list[Developer]) -> AllocationResult:
    """Role-aware, load-balanced allocation via Longest-Processing-Time-first (LPT).

    Within each role, tasks are placed heaviest-first onto the least-loaded eligible
    developer. LPT is a (4/3 - 1/(3m))-approximation for min-makespan scheduling on
    identical machines, so even the MVP carries a provable quality bound (cite this
    in the report). Tasks whose role has no available developer are left unassigned.
    """
    devs_by_role: dict[str, list[Developer]] = defaultdict(list)
    for d in developers:
        devs_by_role[d.role].append(d)

    load_points: dict[str, int] = {d.id: 0 for d in developers}
    task_count: dict[str, int] = {d.id: 0 for d in developers}

    # Priority first (Critical before Low), then largest effort first (LPT).
    ordered = sorted(tasks, key=lambda t: (t.priority_weight, t.points), reverse=True)

    assignment_by_task: dict[str, Assignment] = {}
    unassigned: list[str] = []

    for t in ordered:
        eligible = devs_by_role.get(t.type, [])
        if not eligible:
            assignment_by_task[t.id] = Assignment(
                task_id=t.id,
                developer_id=None,
                reason=f"No {t.type.value} developer available",
            )
            unassigned.append(t.id)
            continue

        # Least-loaded eligible dev; ties broken by fewest tasks then id (deterministic).
        chosen = min(eligible, key=lambda d: (load_points[d.id], task_count[d.id], d.id))
        load_points[chosen.id] += t.points
        task_count[chosen.id] += 1
        assignment_by_task[t.id] = Assignment(
            task_id=t.id,
            developer_id=chosen.id,
            reason=(
                f"least-loaded {t.type.value} dev '{chosen.name}' "
                f"(load now {load_points[chosen.id]} pts)"
            ),
        )

    # Emit assignments in the original task order for a stable UI.
    assignments = [assignment_by_task[t.id] for t in tasks]
    loads = [
        DevLoad(
            developer_id=d.id,
            name=d.name,
            role=d.role,
            assigned_points=load_points[d.id],
            task_count=task_count[d.id],
        )
        for d in developers
    ]
    return AllocationResult(assignments=assignments, loads=loads, unassigned_task_ids=unassigned)


def loads_from_assignments(
    tasks: list[Task],
    developers: list[Developer],
    assignments: dict[str, str | None],
) -> AllocationResult:
    """Recompute loads/unassigned from an explicit task_id -> developer_id map (after human edits)."""
    load_points: dict[str, int] = {d.id: 0 for d in developers}
    task_count: dict[str, int] = {d.id: 0 for d in developers}
    out: list[Assignment] = []
    unassigned: list[str] = []

    for t in tasks:
        dev_id = assignments.get(t.id)
        out.append(Assignment(task_id=t.id, developer_id=dev_id))
        if dev_id is None or dev_id not in load_points:
            unassigned.append(t.id)
            continue
        load_points[dev_id] += t.points
        task_count[dev_id] += 1

    loads = [
        DevLoad(
            developer_id=d.id, name=d.name, role=d.role,
            assigned_points=load_points[d.id], task_count=task_count[d.id],
        )
        for d in developers
    ]
    return AllocationResult(assignments=out, loads=loads, unassigned_task_ids=unassigned)


def load_balance_stats(result: AllocationResult) -> dict:
    """Balance metrics for the demo/evaluation (lower spread & stdev = better balance)."""
    pts = [load.assigned_points for load in result.loads]
    if not pts:
        return {"n_devs": 0, "total_points": 0, "max_load": 0, "min_load": 0, "spread": 0, "stdev": 0.0}
    return {
        "n_devs": len(pts),
        "total_points": sum(pts),
        "max_load": max(pts),
        "min_load": min(pts),
        "spread": max(pts) - min(pts),
        "stdev": round(statistics.pstdev(pts), 2),
    }
