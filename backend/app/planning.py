"""Dependency-aware planning: validation, critical path and sprint scheduling.

Plain-English idea: tasks can say "I need task X first". That makes a graph. We
  1. check the graph is sane (no unknown ids, no loops like A->B->A),
  2. find the critical path = the longest chain of work (it limits how fast the
     whole project can finish, no matter how many developers you add),
  3. place tasks into sprints so a task is never scheduled before the tasks it
     needs, and nobody is given more than their per-sprint capacity.
"""
from __future__ import annotations

from collections import defaultdict, deque
from typing import Optional

from app.schemas import Developer, Task


def validate_dependencies(tasks: list[Task]) -> dict:
    """Return {unknown: [...], self_dependencies: [...], cycles: [[ids...]]}."""
    ids = {t.id for t in tasks}
    unknown = [
        {"task_id": t.id, "missing": d} for t in tasks for d in t.dependencies if d not in ids
    ]
    selfdep = [t.id for t in tasks if t.id in t.dependencies]
    graph = {t.id: [d for d in t.dependencies if d in ids and d != t.id] for t in tasks}

    # Depth-first search with colours: 0 = unseen, 1 = on current path, 2 = done.
    colour = {i: 0 for i in graph}
    cycles: list[list[str]] = []

    def visit(node: str, path: list[str]) -> None:
        colour[node] = 1
        path.append(node)
        for nxt in graph[node]:
            if colour[nxt] == 1:
                cycles.append(path[path.index(nxt):] + [nxt])
            elif colour[nxt] == 0:
                visit(nxt, path)
        path.pop()
        colour[node] = 2

    for n in graph:
        if colour[n] == 0:
            visit(n, [])
    return {"unknown": unknown, "self_dependencies": selfdep, "cycles": cycles,
            "ok": not (unknown or selfdep or cycles)}


def topological_order(tasks: list[Task]) -> list[str]:
    """Prerequisites first (Kahn's algorithm). Ignores unknown ids; raises on a cycle."""
    ids = [t.id for t in tasks]
    known = set(ids)
    indeg = {i: 0 for i in ids}
    out: dict[str, list[str]] = defaultdict(list)
    for t in tasks:
        for d in set(t.dependencies):
            if d in known and d != t.id:
                out[d].append(t.id)
                indeg[t.id] += 1
    queue = deque(i for i in ids if indeg[i] == 0)
    order: list[str] = []
    while queue:
        n = queue.popleft()
        order.append(n)
        for m in out[n]:
            indeg[m] -= 1
            if indeg[m] == 0:
                queue.append(m)
    if len(order) != len(ids):
        raise ValueError("dependency cycle detected")
    return order


def critical_path(tasks: list[Task]) -> dict:
    """Longest chain by effort points. Returns {path: [ids], points: int}."""
    by_id = {t.id: t for t in tasks}
    order = topological_order(tasks)
    best: dict[str, int] = {}
    prev: dict[str, Optional[str]] = {}
    for tid in order:
        deps = [d for d in by_id[tid].dependencies if d in by_id and d != tid]
        if deps:
            p = max(deps, key=lambda d: best[d])
            best[tid] = best[p] + by_id[tid].points
            prev[tid] = p
        else:
            best[tid] = by_id[tid].points
            prev[tid] = None
    if not best:
        return {"path": [], "points": 0}
    end = max(best, key=lambda k: best[k])
    path = []
    cur: Optional[str] = end
    while cur is not None:
        path.append(cur)
        cur = prev[cur]
    return {"path": list(reversed(path)), "points": best[end]}


def schedule_sprints(
    tasks: list[Task],
    developers: list[Developer],
    assignments: dict[str, Optional[str]],
) -> dict:
    """Place assigned tasks into sprints.

    Rules: a task goes in a sprint no earlier than any task it depends on, and a
    developer's points in one sprint stay within their capacity (a single task
    bigger than capacity gets a sprint of its own). Unassigned tasks are listed
    separately. Higher-priority tasks are placed first among ready tasks.
    """
    dev = {d.id: d for d in developers}
    by_id = {t.id: t for t in tasks}
    order = topological_order(tasks)
    rank = {tid: i for i, tid in enumerate(order)}
    # Process in dependency order, but among independent tasks do important ones first.
    ready_key = lambda tid: (-by_id[tid].priority_weight, rank[tid])

    placed: dict[str, int] = {}
    used: dict[tuple[str, int], int] = defaultdict(int)
    remaining = [tid for tid in order if assignments.get(tid) in dev]
    skipped = [tid for tid in order if assignments.get(tid) not in dev]

    while remaining:
        # Tasks whose (assigned) prerequisites are all placed.
        ready = [
            tid for tid in remaining
            if all(d in placed or d in skipped or d not in by_id for d in by_id[tid].dependencies)
        ]
        if not ready:  # only possible with a cycle
            raise ValueError("dependency cycle detected")
        tid = min(ready, key=ready_key)
        remaining.remove(tid)
        t, d = by_id[tid], dev[assignments[tid]]
        sprint = max([placed[x] for x in t.dependencies if x in placed], default=1)
        cap = max(d.capacity_points, 1)
        while used[(d.id, sprint)] > 0 and used[(d.id, sprint)] + t.points > cap:
            sprint += 1
        used[(d.id, sprint)] += t.points
        placed[tid] = sprint

    n_sprints = max(placed.values(), default=0)
    sprints = []
    for s in range(1, n_sprints + 1):
        items = [tid for tid in order if placed.get(tid) == s]
        sprints.append({
            "sprint": s,
            "tasks": [{"task_id": i, "developer_id": assignments[i], "points": by_id[i].points} for i in items],
            "points": sum(by_id[i].points for i in items),
        })
    return {"sprints": sprints, "n_sprints": n_sprints, "unscheduled": skipped}
