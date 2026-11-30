"""Login, invitations, roles (what each role may do), company separation and the platform admin."""
from app.main import ensure_superadmin
from app.security import hash_password
from app.store import store
from tests.conftest import Api, add_prd, invite_user, make_people, make_project, signup


def test_signup_login_and_wrong_password(client):
    signup(client)
    assert client.post("/api/auth/login", json={"email": "ann@acme.com", "password": "password123"}).status_code == 200
    assert client.post("/api/auth/login", json={"email": "ann@acme.com", "password": "nope-nope"}).status_code == 401
    dup = client.post("/api/auth/signup", json={"workspace_name": "X1", "name": "A", "email": "ann@acme.com", "password": "password123"})
    assert dup.status_code == 409


def test_short_password_rejected(client):
    r = client.post("/api/auth/signup", json={"workspace_name": "Acme", "name": "A", "email": "a@b.co", "password": "short"})
    assert r.status_code == 422


def test_requests_without_login_are_refused(client):
    assert client.get("/api/projects").status_code == 401
    assert client.get("/api/projects", headers={"Authorization": "Bearer garbage"}).status_code == 401


def test_invite_flow_and_single_use(client, admin):
    inv = admin.post("/api/access/invite", {"email": "lee@acme.com", "role": "lead"}).json()
    info = client.get(f"/api/auth/invite/{inv['token']}").json()
    assert info["workspace_name"] == "Acme" and info["role"] == "lead"
    ok = client.post("/api/auth/accept-invite", json={"token": inv["token"], "name": "Lee", "password": "password123"})
    assert ok.status_code == 200
    assert client.get(f"/api/auth/invite/{inv['token']}").status_code == 404  # already used
    assert any(u["email"] == "lee@acme.com" and u["role"] == "lead" for u in admin.get("/api/access").json()["users"])


def test_role_permissions_matrix(client, admin):
    ids = make_people(admin)
    pid = make_project(admin, ids[:4])
    prd = add_prd(admin, pid)
    lead = invite_user(client, admin, "lead@acme.com", "lead")
    member = invite_user(client, admin, "mem@acme.com", "member")
    viewer = invite_user(client, admin, "view@acme.com", "viewer")
    # everyone signed in can read
    for who in (lead, member, viewer):
        assert who.get(f"/api/projects/{pid}/board").status_code == 200
    # only lead+ can change plans
    assert lead.post(f"/api/projects/{pid}/auto-assign", {}).status_code == 200
    assert member.post(f"/api/projects/{pid}/auto-assign", {}).status_code == 403
    assert viewer.post(f"/api/prds/{prd}/extract").status_code == 403
    assert viewer.post("/api/projects", {"name": "X"}).status_code == 403
    # only admins can touch settings / people-access / Jira
    for who in (lead, member, viewer):
        assert who.put("/api/settings", {"sprint_days": 5}).status_code == 403
        assert who.get("/api/access").status_code == 403
        assert who.get("/api/audit").status_code == 403
    assert admin.put("/api/settings", {"sprint_days": 5}).status_code == 200
    # non-admins don't see integration details in settings
    assert "jira" not in member.get("/api/settings").json()


def test_companies_cannot_see_each_other(client):
    a = signup(client, "Acme", "a@acme.com")
    b = signup(client, "Globex", "b@globex.com")
    ids = make_people(a)
    pid = make_project(a, ids)
    prd = add_prd(a, pid)
    assert b.get("/api/projects").json() == []
    assert b.get(f"/api/projects/{pid}").status_code == 404
    assert b.get(f"/api/prds/{prd}").status_code == 404
    assert b.get("/api/team").json() == []
    assert b.post(f"/api/projects/{pid}/auto-assign", {}).status_code == 404
    # even by naming Acme's workspace in the header
    sneaky = Api(client, b.token, a.ws)
    assert sneaky.get("/api/projects").json() == []  # falls back to their own workspace


def test_cannot_remove_or_demote_last_admin(client, admin):
    me_id = admin.get("/api/access").json()["users"][0]["user_id"]
    assert admin.put(f"/api/access/{me_id}", {"role": "lead"}).status_code == 400
    assert admin.delete(f"/api/access/{me_id}").status_code == 400


def test_platform_admin_console(client, monkeypatch):
    from app.config import settings
    monkeypatch.setattr(settings, "superadmin_email", "root@platform.io")
    monkeypatch.setattr(settings, "superadmin_password", "super-secret-1")
    ensure_superadmin()
    tok = client.post("/api/auth/login", json={"email": "root@platform.io", "password": "super-secret-1"}).json()["token"]
    su = Api(client, tok)
    ws = su.post("/api/platform/workspaces", {"name": "Initech", "admin_name": "Bill", "admin_email": "bill@initech.com", "admin_password": "password123"})
    assert ws.status_code == 201
    listing = su.get("/api/platform/workspaces").json()
    assert listing[0]["name"] == "Initech" and listing[0]["users"] == 1
    # suspend -> that company's people are locked out
    bill = client.post("/api/auth/login", json={"email": "bill@initech.com", "password": "password123"}).json()
    billapi = Api(client, bill["token"])
    assert billapi.get("/api/projects").status_code == 200
    su.put(f"/api/platform/workspaces/{listing[0]['id']}", {"suspended": True})
    assert billapi.get("/api/projects").status_code == 403
    # ordinary users can't use the platform console
    assert billapi.get("/api/platform/workspaces").status_code == 403


def test_passwords_are_not_stored_in_plain_text(client, admin):
    u = store.get_user_by_email("ann@acme.com")
    assert "password123" not in u["password_hash"] and u["password_hash"].startswith("scrypt$")
