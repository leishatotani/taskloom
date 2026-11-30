"""Helpers around task extraction: cleanup, chunking and an offline rule-based extractor.

Why these exist (plain English):
  * `sanitize_tasks`  - small models make small mistakes (duplicate ids, a dependency on a
    task that does not exist, a loop A->B->A). We repair what we can instead of failing.
  * `split_prd`       - a long PRD can overflow a small model's memory, so we cut it into
    pieces, extract from each piece, then merge the results.
  * `RuleBasedExtractor` - no AI at all: keyword rules. Works offline, reacts to whatever
    PRD you paste, and serves as the baseline the AI models must beat.
"""
from __future__ import annotations

import re
from collections import Counter

from app.planning import validate_dependencies
from app.schemas import DevType, Effort, Priority, Task, TaskList

# ---------------------------------------------------------------- cleanup


def sanitize_tasks(tasks: list[Task]) -> tuple[list[Task], list[str]]:
    """Return (cleaned tasks, human-readable notes about what was fixed)."""
    notes: list[str] = []
    seen: Counter = Counter()
    fixed: list[Task] = []
    rename: dict[str, str] = {}
    for t in tasks:
        seen[t.id] += 1
        if seen[t.id] > 1:
            new_id = f"{t.id}-{seen[t.id]}"
            notes.append(f"duplicate id {t.id} renamed to {new_id}")
            fixed.append(t.model_copy(update={"id": new_id}))
        else:
            fixed.append(t)
        rename.setdefault(t.id, fixed[-1].id)
    ids = {t.id for t in fixed}
    cleaned: list[Task] = []
    for t in fixed:
        deps = []
        for d in dict.fromkeys(t.dependencies):  # de-duplicate, keep order
            if d == t.id:
                notes.append(f"{t.id}: removed self-dependency")
            elif d not in ids:
                notes.append(f"{t.id}: removed unknown dependency {d}")
            else:
                deps.append(d)
        crit = t.acceptance_criteria or [f"{t.title} works as described in the PRD"]
        if not t.acceptance_criteria:
            notes.append(f"{t.id}: added default acceptance criterion")
        cleaned.append(t.model_copy(update={"dependencies": deps, "acceptance_criteria": crit}))
    # Break loops by dropping the back-edge of each cycle.
    for _ in range(len(cleaned)):
        cycles = validate_dependencies(cleaned)["cycles"]
        if not cycles:
            break
        a, b = cycles[0][-2], cycles[0][-1]  # edge a -> b closes the loop (a depends on b)
        cleaned = [t.model_copy(update={"dependencies": [d for d in t.dependencies if d != b]}) if t.id == a else t
                   for t in cleaned]
        notes.append(f"{a}: removed dependency {b} to break a cycle")
    return cleaned, notes


# ---------------------------------------------------------------- chunking


def split_prd(text: str, max_chars: int = 3500) -> list[str]:
    """Cut a PRD into chunks at paragraph boundaries, each at most ~max_chars."""
    text = text.strip()
    if len(text) <= max_chars:
        return [text]
    paras = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    chunks: list[str] = []
    cur = ""
    for p in paras:
        # a single huge paragraph is cut at sentence boundaries
        pieces = [p] if len(p) <= max_chars else re.split(r"(?<=[.!?])\s+", p)
        for piece in pieces:
            if cur and len(cur) + len(piece) + 2 > max_chars:
                chunks.append(cur)
                cur = ""
            cur = f"{cur}\n\n{piece}" if cur else piece
    if cur:
        chunks.append(cur)
    return chunks


def merge_task_lists(lists: list[list[Task]]) -> list[Task]:
    """Merge per-chunk results: renumber clashing ids, drop near-duplicate titles."""
    merged: list[Task] = []
    titles: set[str] = set()
    for tasks in lists:
        for t in tasks:
            key = re.sub(r"[^a-z0-9 ]", "", t.title.lower()).strip()
            if key in titles:
                continue
            titles.add(key)
            merged.append(t)
    cleaned, _ = sanitize_tasks(merged)
    return cleaned


# ---------------------------------------------------------------- rule-based extractor

_FRONTEND = r"\b(page|screen|ui|ux|form|button|display|view|dashboard|responsive|accessib\w*|mobile app|layout|navigation|menu|chart|modal|notification bell|profile page|theme|dark mode|search bar)\b"
_DEVOPS = r"\b(deploy\w*|ci|cd|pipeline|docker\w*|kubernetes|monitor\w*|infrastructure|secrets?|backup\w*|logging|uptime|scal(?:e|able|ing)|rollback|environment|staging|production|load balanc\w*|alerting|observability)\b"
_REQ = r"\b(must|should|shall|will|can|needs? to|has to|allow\w*|support\w*|enable\w*|provide\w*|ability|able to|require\w*)\b"
_HIGH = r"\b(must|critical|secur\w*|password|payment|encrypt\w*|legal|compliance|gdpr|auth\w*)\b"
_BIG = r"\b(integrat\w*|real-time|realtime|payment|search|recommend\w*|migrat\w*|multi-?\w*|analytics|report\w*|workflow)\b"


_GENERIC_SUBJECT = re.compile(
    r"^(?:the\s+|a\s+|an\s+)?(?:users?|shoppers?|customers?|managers?|patients?|employees?|admins?|doctors?|"
    r"people|team|system|service|app|site|platform|product|application|it)$", re.I)
_MODAL = re.compile(r"^(?P<subj>.+?)\s+(?:must|should|shall|will|can|needs? to|has to)\b(?:\s+be\s+able\s+to|\s+be)?\s+(?P<rest>.+)$", re.I)


def _clean_title(sentence: str) -> str:
    """Turn 'The orders page should display all orders' into 'Orders page: display all orders'."""
    s = re.sub(r"\s+", " ", sentence).strip(" ,.;:-")
    m = _MODAL.match(s)
    if m:
        subj = re.sub(r"^(?:the|a|an)\s+", "", m.group("subj").strip(), flags=re.I)
        rest = re.sub(r"^(?:be able to|able to)\s+", "", m.group("rest").strip(), flags=re.I)
        rest = rest[:1].lower() + rest[1:]
        if _GENERIC_SUBJECT.match(subj) or len(subj.split()) > 4:
            title = rest[:1].upper() + rest[1:]
        else:
            title = f"{subj[:1].upper() + subj[1:]}: {rest}"
        return title[:120]
    s = re.sub(_REQ, "", s, flags=re.I)
    s = re.sub(r"\s+", " ", s).strip(" ,.;:-")
    return (s[:1].upper() + s[1:])[:120] or sentence[:120]


class RuleBasedExtractor:
    """Keyword-rule extraction. Same interface as SLMClient.extract_tasks."""

    model = "rule-based"

    def extract_tasks(self, prd_text: str, max_retries: int = 0) -> TaskList:
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", prd_text) if len(s.strip()) > 12]
        tasks: list[Task] = []
        counters = {DevType.frontend: 0, DevType.backend: 0, DevType.devops: 0}
        prefix = {DevType.frontend: "FE", DevType.backend: "BE", DevType.devops: "DO"}

        def make(sentence: str, kind: DevType, suffix: str = "") -> Task:
            counters[kind] += 1
            effort = Effort.l if re.search(_BIG, sentence, re.I) else (Effort.s if len(sentence) < 60 else Effort.m)
            prio = Priority.high if re.search(_HIGH, sentence, re.I) else Priority.medium
            return Task(
                id=f"{prefix[kind]}-{counters[kind]:03d}",
                title=(_clean_title(sentence) + suffix)[:200],
                description=sentence,
                type=kind, priority=prio, estimated_effort=effort,
                acceptance_criteria=[f"Behaviour matches the PRD: \"{sentence[:90]}\""],
                source_requirement=sentence[:120],
            )

        for s in sentences:
            if not re.search(_REQ, s, re.I):
                continue
            is_fe = bool(re.search(_FRONTEND, s, re.I))
            is_do = bool(re.search(_DEVOPS, s, re.I))
            if is_do:
                tasks.append(make(s, DevType.devops))
            if is_fe:
                tasks.append(make(s, DevType.frontend, " (UI)"))
                tasks.append(make(s, DevType.backend, " (API)"))
            elif not is_do:
                tasks.append(make(s, DevType.backend))
        # Each UI task waits for the matching API task created just before it.
        api_by_title = {t.title.rsplit(" (", 1)[0]: t for t in tasks if t.title.endswith("(API)")}
        for t in tasks:
            base = t.title.rsplit(" (", 1)[0]
            if t.title.endswith("(UI)") and base in api_by_title:
                t.dependencies = [api_by_title[base].id]
        if not tasks:  # nothing recognisable: one generic backend task so the flow still works
            tasks.append(make(prd_text.strip()[:200] or "Implement PRD", DevType.backend))
        cleaned, _ = sanitize_tasks(tasks)
        return TaskList(tasks=cleaned)


# ---------------------------------------------------------------- map task types onto a workspace's roles
_ROLE_HINTS = {
    "frontend": ["front", "ui", "web", "mobile", "design"],
    "backend": ["back", "api", "server", "data", "platform"],
    "devops": ["devops", "ops", "infra", "sre", "platform", "cloud"],
    "qa": ["qa", "test", "quality"],
    "design": ["design", "ux", "ui"],
}


def normalize_roles(tasks: list[Task], roles: list[str]) -> list[Task]:
    """Make every task's `type` one of the workspace's roles (best fuzzy match, else the first role)."""
    if not roles:
        return tasks
    lower = {r.lower(): r for r in roles}
    out = []
    for t in tasks:
        label = t.type
        if label in roles:
            out.append(t)
            continue
        if label.lower() in lower:
            out.append(t.model_copy(update={"type": lower[label.lower()]}))
            continue
        hints = _ROLE_HINTS.get(label.lower(), [label.lower()])
        match = next((r for r in roles if any(h in r.lower() for h in hints)), roles[0])
        out.append(t.model_copy(update={"type": match}))
    return out
