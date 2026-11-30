"""Learn from Team Lead overrides.

Idea: every time the lead moves a task to a different developer, we remember
(task text, developer). When a new, similar task shows up, that developer gets a
small "affinity" bonus. The optimizer uses the bonus ONLY to break ties between
equally balanced plans, so learning can never make the workload less fair.
"""
from __future__ import annotations

import re

from app.schemas import Developer, Task

_STOP = {"that", "this", "with", "from", "have", "must", "should", "will", "users", "user", "their",
         "when", "into", "each", "able", "can", "the", "and", "for", "are", "all", "any"}


def tokens(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if len(w) > 3 and w not in _STOP}


def similarity(a: set[str], b: set[str]) -> float:
    """Jaccard overlap of two word sets (0 = nothing shared, 1 = identical)."""
    return len(a & b) / len(a | b) if a and b else 0.0


def task_text(task: Task) -> str:
    return f"{task.title} {task.description}"


def compute_affinity(
    tasks: list[Task], developers: list[Developer], overrides: list[dict], threshold: float = 0.15
) -> dict[tuple[str, str], int]:
    """(task_id, developer_id) -> integer bonus, from past overrides of similar tasks."""
    dev_ids = {d.id for d in developers}
    prepared = [(tokens(o["text"]), o["developer_id"]) for o in overrides if o["developer_id"] in dev_ids]
    out: dict[tuple[str, str], int] = {}
    for t in tasks:
        tt = tokens(task_text(t))
        for toks, dev_id in prepared:
            sim = similarity(tt, toks)
            if sim >= threshold:
                out[(t.id, dev_id)] = out.get((t.id, dev_id), 0) + max(1, round(10 * sim))
    return out
