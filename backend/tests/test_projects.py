"""Project flow: team gating, board, auto-assign, learning, Jira sync, status updates, settings."""
import pymupdf

from app.store import store
from tests.conftest import add_prd, invite_user, make_people, make_project


def board(admin, pid):
    return admin.get(f"/api/projects/{pid}/board").json()


def titles(col):
    return [t["title"] for t in col["tasks"]]


def test_only_the_project_team_gets_work_and_gaps_are_explained(admin):
    ids = make_people(admin)               # Aria, Bala (FE), Chen, Devi (BE), Esa (DevOps)
    pid = make_project(admin, ids[:4])     # Esa (the only DevOps person) is NOT on this project
    add_prd(admin, pid)
    out = admin.post(f"/api/projects/{pid}/auto-assign", {}).json()
    b = out["board"]
    assert {m["name"] for m in b["members"]} == {"Aria", "Bala", "Chen", "Devi"}  # nobody outside the team
    assert [u["type"] for u in b["unassigned"]] == ["DevOps"]
    assert any(w["kind"] == "no_role" and w["role"] == "DevOps" for w in b["warnings"])
    # adding Esa to the project fixes it
    team = [{"member_id": i, "share": 100} for i in ids]
    admin.put(f"/api/projects/{pid}", {"team": team})
    b = admin.post(f"/api/projects/{pid}/auto-assign", {}).json()["board"]
    assert b["unassigned"] == [] and b["warnings"] == []


def test_capacity_share_limits_a_person(admin):
    ids = make_people(admin)
    pid = admin.post("/api/projects", {"name": "P", "team": [{"member_id": ids[2], "share": 25}]}).json()["id"]  # Chen at 25% of 8d = 2d
    add_prd(admin, pid)
    b = admin.post(f"/api/projects/{pid}/auto-assign", {}).json()["board"]
    chen = b["members"][0]
    assert chen["capacity_days"] == 2.0 and chen["used_days"] <= 2.0
    assert any(u for u in b["unassigned"])  # not everything fits
    assert any(w["kind"] == "no_capacity" and "free day" in w["text"] for w in b["warnings"])  # and the board says why


def test_skills_steer_matching_tasks(admin):
    ids = make_people(admin)
    pid = make_project(admin, ids[:4])
    add_prd(admin, pid)
    b = admin.post(f"/api/projects/{pid}/auto-assign", {}).json()["board"]
    chen = next(m for m in b["members"] if m["name"] == "Chen")
    assert any("payments" in t["title"].lower() for t in chen["tasks"])  # Chen lists the 'payments' skill


def test_auto_assign_keeps_manual_choices_unless_replanning_all(admin):
    ids = make_people(admin)
    pid = make_project(admin, ids[:4])
    prd = add_prd(admin, pid)
    admin.post(f"/api/projects/{pid}/auto-assign", {})
    first = next(t for t in admin.get(f"/api/prds/{prd}").json()["tasks"] if t["type"] == "Backend")
    other = str(ids[3] if first["assignee_id"] == str(ids[2]) else ids[2])
    admin.put(f"/api/projects/{pid}/assign", {"prd_id": prd, "task_id": first["id"], "member_id": other})
    admin.post(f"/api/projects/{pid}/auto-assign", {"scope": "unassigned"})
    kept = next(t for t in admin.get(f"/api/prds/{prd}").json()["tasks"] if t["id"] == first["id"])
    assert kept["assignee_id"] == other                       # manual choice survives
    admin.post(f"/api/projects/{pid}/auto-assign", {"scope": "all"})  # "re-plan everything" is allowed to move it


def test_assign_rules_and_role_mismatch_note(admin):
    ids = make_people(admin)
    pid = make_project(admin, ids[:4])
    prd = add_prd(admin, pid)
    t = next(t for t in admin.get(f"/api/prds/{prd}").json()["tasks"] if t["type"] == "Backend")
    bad = admin.put(f"/api/projects/{pid}/assign", {"prd_id": prd, "task_id": t["id"], "member_id": str(ids[4])})
    assert bad.status_code == 400  # Esa isn't on this project's team
    r = admin.put(f"/api/projects/{pid}/assign", {"prd_id": prd, "task_id": t["id"], "member_id": str(ids[0])}).json()
    assert r["role_mismatch"] is True                        # a Backend task given to a Frontend person is allowed, with a note
    assert admin.put(f"/api/projects/{pid}/assign", {"prd_id": prd, "task_id": t["id"], "member_id": None}).status_code == 200


def test_overrides_are_remembered(admin):
    ids = make_people(admin)
    pid = make_project(admin, ids[:4])
    prd = add_prd(admin, pid)
    t = next(t for t in admin.get(f"/api/prds/{prd}").json()["tasks"] if t["type"] == "Backend")
    admin.put(f"/api/projects/{pid}/assign", {"prd_id": prd, "task_id": t["id"], "member_id": str(ids[3])})
    assert len(store.list_overrides(admin.ws)) == 1


def test_jira_sync_is_safe_to_repeat_and_links_dependencies(admin, jira):
    ids = make_people(admin)
    pid = make_project(admin, ids)
    add_prd(admin, pid)
    admin.post(f"/api/projects/{pid}/auto-assign", {})
    first = admin.post(f"/api/projects/{pid}/sync-jira").json()
    assert first["created"] == 5 and first["demo_mode"] is True
    again = admin.post(f"/api/projects/{pid}/sync-jira").json()
    assert again["created"] == 0 and again["already_synced"] == 5
    assert len(jira.created) == 5                    # no duplicates
    assert len(jira.links) == 1                      # the UI task waits for the API task
    blocker, blocked = jira.links[0]
    titles_by_key = {c["key"]: c["summary"] for c in jira.created}
    assert titles_by_key[blocker].endswith("(API)") and titles_by_key[blocked].endswith("(UI)")


def test_cannot_reextract_or_delete_after_tickets_exist(admin):
    ids = make_people(admin)
    pid = make_project(admin, ids)
    prd = add_prd(admin, pid)
    admin.post(f"/api/projects/{pid}/auto-assign", {})
    admin.post(f"/api/projects/{pid}/sync-jira")
    assert admin.post(f"/api/prds/{prd}/extract").status_code == 409
    assert admin.delete(f"/api/prds/{prd}").status_code == 409


def test_task_status_permissions_and_my_tasks(client, admin):
    ids = make_people(admin)
    pid = make_project(admin, ids[:4])
    prd = add_prd(admin, pid)
    admin.post(f"/api/projects/{pid}/auto-assign", {})
    chen_id = ids[2]
    member = invite_user(client, admin, "chen@acme.com", "member", "Chen")
    admin.put(f"/api/team/{chen_id}", {"name": "Chen", "role": "Backend", "skills": ["payments"], "capacity_days": 8, "email": "chen@acme.com"})
    mine = member.get("/api/me/tasks").json()
    assert mine["linked"] is True and len(mine["tasks"]) >= 1
    ok = mine["tasks"][0]
    assert member.put(f"/api/prds/{prd}/tasks/{ok['task_id']}/status", {"status": "doing"}).status_code == 200
    theirs = next(t for t in admin.get(f"/api/prds/{prd}").json()["tasks"] if t["assignee_id"] != str(chen_id) and t["assignee_id"])
    assert member.put(f"/api/prds/{prd}/tasks/{theirs['id']}/status", {"status": "done"}).status_code == 403
    assert admin.put(f"/api/prds/{prd}/tasks/{theirs['id']}/status", {"status": "done"}).status_code == 200


def test_my_tasks_for_unlinked_user(client, admin):
    member = invite_user(client, admin, "x@acme.com", "member")
    assert member.get("/api/me/tasks").json() == {"linked": False, "tasks": []}


def test_removing_people_clears_their_work(admin):
    ids = make_people(admin)
    pid = make_project(admin, ids[:4])
    prd = add_prd(admin, pid)
    admin.post(f"/api/projects/{pid}/auto-assign", {})
    admin.put(f"/api/projects/{pid}", {"team": [{"member_id": i, "share": 100} for i in ids[2:4]]})  # drop the two Frontend people
    tasks = admin.get(f"/api/prds/{prd}").json()["tasks"]
    assert all(t["assignee_id"] in (None, str(ids[2]), str(ids[3])) for t in tasks)
    admin.delete(f"/api/team/{ids[2]}")
    assert all(t["assignee_id"] != str(ids[2]) for t in admin.get(f"/api/prds/{prd}").json()["tasks"])


def test_plan_orders_sprints_by_dependency(admin):
    ids = make_people(admin)
    pid = make_project(admin, ids)
    add_prd(admin, pid)
    admin.post(f"/api/projects/{pid}/auto-assign", {})
    plan = admin.get(f"/api/projects/{pid}/plan").json()
    assert plan["ok"] and plan["critical_path"]["days"] > 0
    sprint_of = {t["key"]: s["sprint"] for s in plan["sprints"] for t in s["tasks"]}
    api_key = next(k for k, _ in sprint_of.items() if k.endswith("BE-003"))
    ui_key = next(k for k in sprint_of if k.endswith("FE-001"))
    assert sprint_of[ui_key] >= sprint_of[api_key]


def test_settings_secret_is_encrypted_masked_and_url_cleaned(admin):
    messy = "https://acme.atlassian.net?continue=https%3A%2F%2Facme.atlassian.net%2Fwelcome&atlOrigin=abc"
    out = admin.put("/api/settings", {"jira": {"base_url": messy, "email": "me@acme.com", "token": "SECRET-TOKEN-123", "project_key": "kan"}}).json()
    assert out["jira"] == {"base_url": "https://acme.atlassian.net", "email": "me@acme.com", "project_key": "KAN", "token_set": True}
    assert "SECRET-TOKEN-123" not in str(admin.get("/api/settings").json())      # never sent back
    raw = store.get_workspace(admin.ws)["settings"]["jira"]["token_enc"]
    assert raw and "SECRET-TOKEN-123" not in raw                                  # encrypted at rest


def test_custom_roles_flow_through_people_and_extraction(admin):
    assert admin.put("/api/settings", {"roles": ["Mobile", "Server", "QA"]}).status_code == 200
    assert admin.post("/api/team", {"name": "Zed", "role": "Frontend", "capacity_days": 8}).status_code == 400  # not a role here
    ids = [admin.post("/api/team", {"name": n, "role": r, "capacity_days": 8}).json()["id"] for n, r in [("Mo", "Mobile"), ("Sam", "Server")]]
    pid = make_project(admin, ids)
    add_prd(admin, pid)   # extraction output is mapped onto this company's own role names
    b = admin.post(f"/api/projects/{pid}/auto-assign", {}).json()["board"]
    assert {t["type"] for m in b["members"] for t in m["tasks"]} <= {"Mobile", "Server", "QA"}
    assert admin.put("/api/settings", {"roles": ["A", "a"]}).status_code == 400  # duplicates


def test_pdf_upload_into_project(admin):
    pid = make_project(admin, make_people(admin))
    doc = pymupdf.open()
    doc.new_page().insert_text((72, 72), "Users must be able to log in")
    r = admin.c.post(f"/api/projects/{pid}/prds/upload", headers=admin.h, data={"title": "From PDF"}, files={"file": ("a.pdf", doc.tobytes(), "application/pdf")})
    assert r.status_code == 201
    bad = admin.c.post(f"/api/projects/{pid}/prds/upload", headers=admin.h, data={"title": "x"}, files={"file": ("a.exe", b"zz", "application/octet-stream")})
    assert bad.status_code == 400


def test_audit_log_records_key_actions(admin):
    ids = make_people(admin)
    pid = make_project(admin, ids)
    add_prd(admin, pid)
    actions = {a["action"] for a in admin.get("/api/audit").json()}
    assert {"workspace.created", "project.created", "prd.extracted", "person.added"} <= actions


def test_health_is_public(client):
    assert client.get("/health").json()["status"] == "ok"


def test_jira_status_is_visible_to_everyone_and_cards_link_to_jira(client, admin):
    from tests.conftest import invite_user
    ids = make_people(admin)
    pid = make_project(admin, ids)
    add_prd(admin, pid)
    admin.post(f"/api/projects/{pid}/auto-assign", {})
    viewer = invite_user(client, admin, "v@acme.com", "viewer")
    assert viewer.get("/api/settings").json()["jira_status"] == {"connected": False, "project_key": None, "base_url": None}
    admin.put("/api/settings", {"jira": {"base_url": "https://acme.atlassian.net/?x=1", "email": "a@acme.com", "token": "tok", "project_key": "kan"}})
    st = viewer.get("/api/settings").json()["jira_status"]
    assert st == {"connected": True, "project_key": "KAN", "base_url": "https://acme.atlassian.net"}
    admin.post(f"/api/projects/{pid}/sync-jira")  # uses the mock adapter in tests, but keys are recorded
    cards = [t for m in admin.get(f"/api/projects/{pid}/board").json()["members"] for t in m["tasks"]]
    assert cards and all(c["jira_url"] == f"https://acme.atlassian.net/browse/{c['jira_key']}" for c in cards)


def test_board_tells_each_user_which_person_they_are(client, admin):
    from tests.conftest import invite_user
    ids = make_people(admin)
    pid = make_project(admin, ids)
    admin.put(f"/api/team/{ids[2]}", {"name": "Chen", "role": "Backend", "skills": [], "capacity_days": 8, "email": "chen@acme.com"})
    chen = invite_user(client, admin, "chen@acme.com", "member")
    assert chen.get(f"/api/projects/{pid}/board").json()["me_member_ids"] == [str(ids[2])]
    assert admin.get(f"/api/projects/{pid}/board").json()["me_member_ids"] == []


def test_cannot_remove_a_role_people_still_have(admin):
    make_people(admin)
    r = admin.put("/api/settings", {"roles": ["Frontend", "Backend"]})  # DevOps (Esa) would be stranded
    assert r.status_code == 400 and "Esa" in r.json()["detail"]
    assert admin.put("/api/settings", {"roles": ["Frontend", "Backend", "DevOps", "Data"]}).status_code == 200


def test_resync_updates_the_assignee_of_tickets_already_sent(admin, jira):
    ids = make_people(admin)
    admin.put(f"/api/team/{ids[3]}", {"name": "Devi", "role": "Backend", "skills": [], "capacity_days": 8, "email": "d@acme.com"})
    store.update_member(admin.ws, ids[3], jira_account_id="acc-devi")
    pid = make_project(admin, ids)
    prd = add_prd(admin, pid)
    admin.post(f"/api/projects/{pid}/sync-jira")                      # tickets created while unassigned
    assert all(v is None for v in jira.assigned.values()) and len(jira.created) == 5
    admin.post(f"/api/projects/{pid}/auto-assign", {})                # now people get tasks
    b = admin.get(f"/api/projects/{pid}/board").json()
    assert any(c["jira_stale"] for m in b["members"] for c in m["tasks"])   # the board knows tickets are out of date
    out = admin.post(f"/api/projects/{pid}/sync-jira").json()
    assert out["created"] == 0 and out["updated"] > 0 and len(jira.created) == 5   # no duplicates, assignees updated
    assert "acc-devi" in jira.assigned.values()
    again = admin.post(f"/api/projects/{pid}/sync-jira").json()
    assert again["updated"] == 0                                       # nothing left to update
    assert not any(c["jira_stale"] for m in admin.get(f"/api/projects/{pid}/board").json()["members"] for c in m["tasks"])
