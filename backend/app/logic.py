"""Project-level logic: who is on a project, the board, auto-assign, plan quality, Jira sync."""
from __future__ import annotations

from typing import Optional

from fastapi import HTTPException

from app.allocation import load_balance_stats, loads_from_assignments
from app.jira_client import JiraAdapter
from app.learning import compute_affinity, task_text, tokens
from app.optimizer import optimal_allocate, round_robin_allocate
from app.planning import critical_path, schedule_sprints, validate_dependencies
from app.schemas import PRIORITY_WEIGHT, Developer, Task
from app.store import PRDRecord, store

SIZE_LABEL = {"XS": "Tiny", "S": "Small", "M": "Medium", "L": "Large", "XL": "Very large"}


def jira_info(ws: dict) -> dict:
    """Non-secret facts about the workspace's Jira connection (safe to show to every role)."""
    j = ws["settings"]["jira"]
    connected = bool(j.get("base_url") and j.get("email") and j.get("token_enc") and j.get("project_key"))
    return {"connected": connected, "project_key": j.get("project_key") or None,
            "base_url": j.get("base_url") if connected else None}


def ns(prd_id: int, task_id: str) -> str:
    return f"{prd_id}:{task_id}"


def dpp(ws: dict) -> float:
    return float(ws["settings"].get("days_per_point", 0.5)) or 0.5


def project_devs(ws: dict, project: dict) -> list[Developer]:
    """The project team as allocator inputs. A person's capacity here = their sprint days x their share."""
    members = {m["id"]: m for m in store.list_team(ws["id"])}
    out = []
    for t in project["team"]:
        m = members.get(t["member_id"])
        if not m:
            continue
        pts = max(1, round(m["capacity_days"] * t["share"] / 100 / dpp(ws)))
        out.append(Developer(id=str(m["id"]), name=m["name"], role=m["role"], capacity_points=pts,
                             jira_account_id=m["jira_account_id"], skills=m["skills"]))
    return out


def combined(recs: list[PRDRecord]) -> tuple[list[Task], dict[str, Optional[str]]]:
    tasks, assign = [], {}
    for r in recs:
        for t in r.tasks:
            nid = ns(r.id, t.id)
            tasks.append(t.model_copy(update={"id": nid, "dependencies": [ns(r.id, d) for d in t.dependencies]}))
            assign[nid] = r.assignments.get(t.id)
    return tasks, assign


def _card(rec: PRDRecord, t: Task, ws: dict, devs_by_role: dict[str, list[Developer]]) -> dict:
    jira = next((j for j in rec.jira if j["task_id"] == t.id and j.get("key")), None)
    return {
        "key": ns(rec.id, t.id), "prd_id": rec.id, "prd_title": rec.title, "task_id": t.id, "title": t.title,
        "description": t.description, "acceptance_criteria": t.acceptance_criteria, "type": t.type,
        "priority": t.priority.value, "size": SIZE_LABEL[t.estimated_effort.value],
        "days": round(t.points * dpp(ws), 1), "status": t.status, "dependencies": t.dependencies,
        "reason": rec.reasons.get(t.id, ""), "jira_key": jira["key"] if jira else None,
        "jira_stale": bool(jira and jira.get("member_id") != rec.assignments.get(t.id)),
        "jira_url": (f"{jira_info(ws)['base_url']}/browse/{jira['key']}" if jira and jira_info(ws)["connected"] else None),
        "eligible_member_ids": [d.id for d in devs_by_role.get(t.type, [])],
    }


def build_board(ws: dict, project: dict, recs: list[PRDRecord]) -> dict:
    devs = project_devs(ws, project)
    shares = {str(t["member_id"]): t["share"] for t in project["team"]}
    by_role: dict[str, list[Developer]] = {}
    for d in devs:
        by_role.setdefault(d.role, []).append(d)
    cols = {d.id: [] for d in devs}
    unassigned = []
    for r in recs:
        for t in sorted(r.tasks, key=lambda x: -PRIORITY_WEIGHT[x.priority.value]):
            card = _card(r, t, ws, by_role)
            owner = r.assignments.get(t.id)
            (cols[owner] if owner in cols else unassigned).append(card)
    d_pp = dpp(ws)
    members = []
    for d in devs:
        used_pts = sum(round(c["days"] / d_pp) for c in cols[d.id])
        cap_days = round(d.capacity_points * d_pp, 1)
        used_days = round(used_pts * d_pp, 1)
        members.append({
            "member_id": d.id, "name": d.name, "role": d.role, "skills": d.skills, "share": shares[d.id],
            "capacity_days": cap_days, "used_days": used_days,
            "percent": round(100 * used_days / cap_days) if cap_days else 0, "tasks": cols[d.id],
        })
    warnings = []
    roles_needed = {c["type"] for c in unassigned}
    for role in sorted(roles_needed):
        n = sum(1 for c in unassigned if c["type"] == role)
        if role not in by_role:
            warnings.append({"kind": "no_role", "role": role, "count": n,
                             "text": f"{n} task{'s' if n != 1 else ''} {'need' if n != 1 else 'needs'} a {role} person, but nobody on this project has that role. Add someone in the Team tab, or assign it by hand."})
    # Tasks whose role IS on the team but who still have no owner: everyone with that role is out of free days.
    for role in sorted(roles_needed & set(by_role)):
        left = [c for c in unassigned if c["type"] == role]
        free = sum(max(0.0, m["capacity_days"] - m["used_days"]) for m in members if m["role"] == role)
        need = round(sum(c["days"] for c in left), 1)
        warnings.append({"kind": "no_capacity", "role": role, "count": len(left),
                         "text": f"{len(left)} {role} task{'s' if len(left) != 1 else ''} ({need} days of work) {'don' if len(left) != 1 else 'doesn'}'t fit: the {role} people on this project have about {round(free, 1)} free day{'s' if round(free, 1) != 1 else ''} left. Give them more of their time, add another {role} person, or assign by hand."})
    over = [m["name"] for m in members if m["percent"] > 100]
    if over:
        warnings.append({"kind": "over", "text": f"{', '.join(over)} {'is' if len(over) == 1 else 'are'} booked beyond their available days."})
    return {"members": members, "unassigned": unassigned, "warnings": warnings,
            "totals": {"tasks": sum(len(r.tasks) for r in recs), "unassigned": len(unassigned),
                       "prds": len(recs), "days": round(sum(c["days"] for m in members for c in m["tasks"]) + sum(c["days"] for c in unassigned), 1)},
            "insight": plan_insight(ws, project, recs), "jira": jira_info(ws)}


def plan_insight(ws: dict, project: dict, recs: list[PRDRecord]) -> Optional[str]:
    """One plain sentence on how fair the current assignment is."""
    devs = project_devs(ws, project)
    tasks, assign = combined(recs)
    if not devs or not tasks or not any(assign.values()):
        return None
    ours = load_balance_stats(loads_from_assignments(tasks, devs, assign))
    base = load_balance_stats(round_robin_allocate(tasks, devs))
    cap = {d.id: d.capacity_points for d in devs}
    loads = loads_from_assignments(tasks, devs, assign).loads
    over = sum(1 for l in loads if l.assigned_points > cap[l.developer_id])
    if ours["spread"] < base["spread"] and base["spread"] > 0:
        pct = round(100 * (base["spread"] - ours["spread"]) / base["spread"])
        text = f"This plan is about {pct}% more evenly spread than handing tasks out in turn."
    elif ours["spread"] == base["spread"]:
        text = "This plan is as evenly spread as handing tasks out in turn."
    else:
        text = "Some manual changes made the workload a little less even than an automatic split."
    return text + (" Nobody is booked beyond their available days." if over == 0 else f" {over} person{'s are' if over != 1 else ' is'} over their available days.")


def auto_assign(ws: dict, project: dict, recs: list[PRDRecord], scope: str) -> dict:
    devs = project_devs(ws, project)
    if not devs:
        raise HTTPException(status_code=400, detail="Choose who works on this project first (Team tab).")
    tasks, assign = combined(recs)
    if not tasks:
        raise HTTPException(status_code=400, detail="Add a PRD and extract its tasks first.")
    valid = {d.id for d in devs}
    fixed = {} if scope == "all" else {tid: a for tid, a in assign.items() if a in valid}
    todo = [t for t in tasks if t.id not in fixed]
    by_id = {t.id: t for t in tasks}
    base = {d.id: sum(by_id[tid].points for tid, a in fixed.items() if a == d.id) for d in devs}
    aff = compute_affinity(todo, devs, store.list_overrides(ws["id"]))
    for t in todo:  # a person's listed skills nudge matching tasks their way
        tt = tokens(task_text(t))
        for d in devs:
            hits = sum(1 for s in d.skills if tokens(s) & tt)
            if hits:
                aff[(t.id, d.id)] = aff.get((t.id, d.id), 0) + 6 * hits
    res = optimal_allocate(todo, devs, affinity=aff, base_load=base) if todo else None
    final = dict(fixed)
    if res:
        final.update({a.task_id: a.developer_id for a in res.assignments})
    d_pp = dpp(ws)
    used = {d.id: 0 for d in devs}
    for tid, dev in final.items():
        if dev:
            used[dev] += by_id[tid].points
    dev_by_id = {d.id: d for d in devs}
    for r in recs:
        new_assign, reasons = {}, {}
        for t in r.tasks:
            owner = final.get(ns(r.id, t.id))
            new_assign[t.id] = owner
            if owner and (scope == "all" or ns(r.id, t.id) not in fixed):
                d = dev_by_id[owner]
                reasons[t.id] = (f"{d.name} is the {d.role} on this project and now has "
                                 f"{round(used[owner] * d_pp, 1)} of {round(d.capacity_points * d_pp, 1)} days booked.")
            elif owner:
                reasons[t.id] = r.reasons.get(t.id, "Assigned by hand.")
        r.assignments, r.reasons = new_assign, reasons
        store.save(r)
    return {"assigned": sum(1 for tid in final if final[tid]), "left_unassigned": sum(1 for t in tasks if not final.get(t.id))}


def build_plan(ws: dict, project: dict, recs: list[PRDRecord]) -> dict:
    devs = project_devs(ws, project)
    tasks, assign = combined(recs)
    if not tasks:
        return {"ok": True, "critical_path": None, "sprints": [], "unscheduled": [], "problems": None}
    check = validate_dependencies(tasks)
    if not check["ok"]:
        return {"ok": False, "problems": check, "critical_path": None, "sprints": [], "unscheduled": []}
    by_id = {t.id: t for t in tasks}
    name = {d.id: d.name for d in devs}
    d_pp = dpp(ws)
    cp = critical_path(tasks)
    sched = schedule_sprints(tasks, devs, assign)
    prd_title = {r.id: r.title for r in recs}

    def describe(nid: str) -> dict:
        t = by_id[nid]
        return {"key": nid, "title": t.title, "prd_title": prd_title[int(nid.split(":")[0])],
                "days": round(t.points * d_pp, 1), "type": t.type}

    return {
        "ok": True, "problems": None,
        "critical_path": {"tasks": [describe(i) for i in cp["path"]], "days": round(cp["points"] * d_pp, 1)},
        "sprints": [{"sprint": s["sprint"], "days": round(s["points"] * d_pp, 1),
                     "tasks": [{**describe(i["task_id"]), "member": name.get(i["developer_id"], "")} for i in s["tasks"]]}
                    for s in sched["sprints"]],
        "unscheduled": [describe(i) for i in sched["unscheduled"]],
        "sprint_days": ws["settings"].get("sprint_days", 10),
    }


def issue_description(task: Task, ws: dict, person: Optional[str], prd_title: str) -> str:
    lines = [task.description or task.title, ""]
    if task.acceptance_criteria:
        lines.append("Acceptance criteria:")
        lines += [f"- {c}" for c in task.acceptance_criteria]
        lines.append("")
    lines.append(f"Role: {task.type} | Priority: {task.priority.value} | "
                 f"Size: {SIZE_LABEL[task.estimated_effort.value]} (about {round(task.points * dpp(ws), 1)} days)")
    lines.append(f"Suggested assignee: {person or 'Unassigned'}")
    lines.append(f"From PRD: {prd_title}")
    return "\n".join(lines)


def sync_prd(rec: PRDRecord, ws: dict, jira: JiraAdapter) -> dict:
    """Create tickets for tasks that have none; update the assignee of tickets whose owner changed;
    then link new dependencies. Safe to run again: nothing is duplicated."""
    members = {str(m["id"]): m for m in store.list_team(ws["id"])}
    done = {j["task_id"]: j for j in rec.jira if j.get("key")}
    created, updated, errors = 0, 0, []
    for t in rec.tasks:
        owner = rec.assignments.get(t.id)
        m = members.get(owner or "")
        if t.id in done:
            entry = done[t.id]
            if entry.get("member_id") != owner:  # the lead changed the owner after the ticket was sent
                try:
                    account = m["jira_account_id"] if m else None
                    jira.assign_issue(entry["key"], account)
                    entry.update({"member_id": owner, "assignee": m["name"] if m else None,
                                  "assigned_in_jira": bool(account)})
                    updated += 1
                except Exception as e:
                    errors.append({"task_id": t.id, "title": t.title, "error": str(e)[:300]})
            continue
        try:
            out = jira.create_issue(
                summary=t.title, description=issue_description(t, ws, m["name"] if m else None, rec.title),
                assignee_account_id=m["jira_account_id"] if m else None,
                labels=[t.type.lower().replace(" ", "-"), f"prd-{rec.id}"])
            done[t.id] = {"task_id": t.id, "key": out["key"], "id": out["id"], "member_id": owner,
                          "assignee": m["name"] if m else None,
                          "assigned_in_jira": bool(m and m["jira_account_id"]), "error": None}
            created += 1
        except Exception as e:
            errors.append({"task_id": t.id, "title": t.title, "error": str(e)[:300]})
    for t in rec.tasks:
        for dep in t.dependencies:
            if t.id in done and dep in done:
                pair = f"{done[dep]['key']}>{done[t.id]['key']}"
                if pair not in rec.links:
                    try:
                        jira.link_issues(blocker_key=done[dep]["key"], blocked_key=done[t.id]["key"])
                        rec.links.append(pair)
                    except Exception:
                        pass  # linking is best-effort
    rec.jira = list(done.values())
    rec.approved = bool(rec.tasks) and all(t.id in done for t in rec.tasks)
    store.save(rec)
    return {"created": created, "updated": updated, "already_synced": len(done) - created - updated, "errors": errors}
