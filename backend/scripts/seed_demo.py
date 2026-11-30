"""Create a demo company with people, a project and two PRDs, so the app has something to show.

Run with the backend running:
    .venv/bin/python backend/scripts/seed_demo.py [http://localhost:8000]

Creates:  workspace "Northwind Labs"  (admin@northwind.demo / demo-pass-123)
          plus a lead, a member and a viewer to try each role (all password: demo-pass-123).
These are DEMO accounts for local use only.
"""
import sys

import httpx

API = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000"
PW = "demo-pass-123"
c = httpx.Client(base_url=API, timeout=60)

PRD1 = ("Shoppers can add products to a cart and change quantities. Checkout must accept card payments and send a "
        "confirmation email. The orders page should display all orders in a table with filters. Customer data must be "
        "encrypted at rest. The service must be deployed to production with a CI pipeline that runs tests on every pull request.")
PRD2 = ("Users must be able to reset their password by email. The profile page should display name and avatar and let "
        "users edit them. Admins can export a monthly sales report as a CSV file. The dashboard should display revenue as a chart. "
        "Alerts must be sent to the team when the service is down.")

r = c.post("/api/auth/signup", json={"workspace_name": "Northwind Labs", "name": "Alex Admin",
                                     "email": "admin@northwind.demo", "password": PW})
if r.status_code == 409:
    print("Demo data already exists. Sign in as admin@northwind.demo /", PW)
    sys.exit(0)
r.raise_for_status()
H = {"Authorization": "Bearer " + r.json()["token"]}
ws = r.json()["workspaces"][0]["workspace_id"]
H["X-Workspace"] = str(ws)

people = [("Aria Shah", "Frontend", ["dashboard", "charts"], "aria@northwind.demo"),
          ("Ben Ortiz", "Frontend", ["profile", "forms"], "ben@northwind.demo"),
          ("Chen Wu", "Backend", ["payments", "orders"], "chen@northwind.demo"),
          ("Dina Roy", "Backend", ["email", "reports"], "dina@northwind.demo"),
          ("Eli Park", "DevOps", ["deploy", "monitoring"], "eli@northwind.demo"),
          ("Farah Khan", "QA", ["testing"], "farah@northwind.demo"),
          ("Gus Lind", "Design", ["ux"], "gus@northwind.demo")]
ids = {}
for name, role, skills, email in people:
    ids[name] = c.post("/api/team", headers=H, json={"name": name, "role": role, "skills": skills,
                                                      "capacity_days": 8, "email": email}).json()["id"]

for email, role, name in [("lena@northwind.demo", "lead", "Lena Lead"), ("chen@northwind.demo", "member", "Chen Wu"),
                          ("vera@northwind.demo", "viewer", "Vera Viewer")]:
    tok = c.post("/api/access/invite", headers=H, json={"email": email, "role": role}).json()["token"]
    c.post("/api/auth/accept-invite", json={"token": tok, "name": name, "password": PW}).raise_for_status()

team = [{"member_id": ids[n], "share": s} for n, s in
        [("Aria Shah", 100), ("Ben Ortiz", 50), ("Chen Wu", 100), ("Dina Roy", 100), ("Eli Park", 60)]]
proj = c.post("/api/projects", headers=H, json={"name": "Online Store Revamp", "description": "Checkout, orders and reporting.", "team": team}).json()
for title, text in [("Checkout & orders", PRD1), ("Accounts & reporting", PRD2)]:
    prd = c.post(f"/api/projects/{proj['id']}/prds", headers=H, json={"title": title, "content": text}).json()
    c.post(f"/api/prds/{prd['id']}/extract", headers=H).raise_for_status()
c.post(f"/api/projects/{proj['id']}/auto-assign", headers=H, json={}).raise_for_status()
print("Demo ready. Sign in with password", PW, "as: admin@northwind.demo (admin), lena@northwind.demo (lead),")
print("chen@northwind.demo (member), vera@northwind.demo (viewer)")
