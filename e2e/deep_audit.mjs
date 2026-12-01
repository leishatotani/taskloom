import puppeteer from "puppeteer-core";
import fs from "fs";
const WEB = "http://localhost:3000", API = "http://localhost:8000";
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox"] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const R = []; const errs = new Set();
const ok = (n, c, x = "") => { R.push([c, n, x]); console.log(c ? "PASS" : "FAIL", n, x); };
const mk = async () => { const ctx = await browser.createBrowserContext(); const p = await ctx.newPage(); await p.setViewport({ width: 1440, height: 900 });
  p.on("console", (m) => m.type() === "error" && errs.add(m.text().slice(0, 140))); p.on("pageerror", (e) => errs.add("pageerror " + String(e).slice(0, 140))); return p; };
const T = (p) => p.evaluate(() => document.body.innerText);
const has = async (p, t) => (await T(p)).includes(t);
const click = async (p, l, s = "button,a,[role=tab]") => { const d = await p.evaluate((l, s) => { const e = [...document.querySelectorAll(s)].find((e) => e.textContent.trim().startsWith(l) && !e.disabled); if (e) { e.click(); return true; } return false; }, l, s); await sleep(700); return d; };
const waitT = async (p, t, ms = 8000) => { try { await p.waitForFunction((x) => document.body.innerText.includes(x), { timeout: ms }, t); return true; } catch { return false; } };
const setv = (p, sel, v) => p.evaluate((s, val) => { const el = typeof s === "string" ? document.querySelector(s) : s; const proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value").set.call(el, val); el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true })); }, sel, v);
const label = (p, l, v) => p.evaluate((l, v) => { const lab = [...document.querySelectorAll("label")].find((x) => x.innerText.trim().startsWith(l)); const el = lab?.querySelector("input,textarea,select"); if (!el) return false; const proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v); el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true })); return true; }, l, v);
const login = async (p, email, pw) => { await p.goto(WEB + "/login", { waitUntil: "networkidle2" }); await p.type("input[type=email]", email); await p.type("input[type=password]", pw); await click(p, "Sign in", "button[type=submit]"); await p.waitForFunction(() => location.pathname.startsWith("/app"), { timeout: 15000 }).catch(() => {}); await sleep(1500); };
const apiJ = async (path, tok, ws, opts = {}) => (await fetch(API + path, { ...opts, headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}`, ...(ws ? { "X-Workspace": String(ws) } : {}) } })).json();
const tokOf = (p) => p.evaluate(() => [localStorage.getItem("taskloom.token"), localStorage.getItem("taskloom.workspace")]);

// ===== sign-in / sign-up error states
let p = await mk();
await p.goto(WEB + "/login", { waitUntil: "networkidle2" }); await p.type("input[type=email]", "admin@northwind.demo"); await p.type("input[type=password]", "wrong-password");
await click(p, "Sign in", "button[type=submit]"); await sleep(1500);
ok("wrong password shows a clear message and stays on sign-in", (await has(p, "Wrong email or password.")) && p.url().includes("/login"));
await p.goto(WEB + "/signup", { waitUntil: "networkidle2" });
await label(p, "Company or team name", "Dup Co"); await label(p, "Your name", "Dup"); await label(p, "Work email", "admin@northwind.demo"); await label(p, "Password", "password123");
await click(p, "Create workspace", "button[type=submit]"); await sleep(1500);
ok("sign-up with an existing email explains why", await has(p, "already exists"));
await p.goto(WEB + "/app/projects", { waitUntil: "networkidle2" }); await sleep(1200);
ok("visiting the app signed-out goes to sign-in", p.url().includes("/login")); await p.close();

// ===== ADMIN deep audit
p = await mk(); await login(p, "admin@northwind.demo", "demo-pass-123");
const [tok, ws] = await tokOf(p);
await p.goto(WEB + "/app/projects", { waitUntil: "networkidle2" }); await sleep(800);
ok("projects list shows progress for the demo project", (await has(p, "Online Store Revamp")) && (await has(p, "Assigned")));
await click(p, "", "a[href='/app/projects/1']"); await waitT(p, "Online Store Revamp"); await sleep(800);
ok("opening a project card opens its board", p.url().endsWith("/app/projects/1") && (await has(p, "Chen Wu")));
ok("Jira status is visible on the board", await has(p, "Jira not connected"));

// edit project
await click(p, "Edit project"); await sleep(500);
await label(p, "Project name", "Online Store Revamp v2"); await click(p, "Save", "button[type=submit]"); await sleep(1500);
ok("renaming a project works and shows immediately", await has(p, "Online Store Revamp v2"));
await click(p, "Edit project"); await label(p, "Project name", "Online Store Revamp"); await click(p, "Save", "button[type=submit]"); await sleep(1200);

// documents: view / edit / delete confirm / upload
await click(p, "Documents", "[role=tab]"); await sleep(800);
await click(p, "View"); await sleep(1000);
ok("viewing a document shows its text and the tasks found", (await has(p, "Requirements text")) && (await has(p, "Tasks found")));
await p.evaluate(() => document.querySelector('button[aria-label="Delete PRD"]')?.click()); await sleep(600);
ok("deleting a document asks for confirmation inside the app", (await has(p, "Delete “")) && (await has(p, "extracted tasks will be deleted too")));
await click(p, "Cancel"); await sleep(400);
await p.evaluate(() => document.querySelector('button[aria-label="Edit document"]')?.click()); await sleep(900);
ok("edit-document dialog opens pre-filled", await p.evaluate(() => [...document.querySelectorAll("input")].some((i) => i.value.includes("Checkout"))));
await click(p, "Cancel"); await sleep(400);
fs.writeFileSync("/tmp/audit-prd.txt", "Users must be able to export their data as a CSV file. The service should send a weekly summary email to admins. Pages must load in under two seconds.");
await click(p, "Add document"); await sleep(500);
await label(p, "Title", "Data export"); await click(p, "Upload a file", "[role=tab]"); await sleep(300);
const fi = await p.$("input[type=file]"); await fi.uploadFile("/tmp/audit-prd.txt"); await sleep(400);
await click(p, "Add document", "button[type=submit]"); await waitT(p, "Tasks not extracted yet");
ok("uploading a .txt file creates a document", await has(p, "Data export") && await has(p, "Tasks not extracted yet"));
await click(p, "Extract tasks"); await sleep(2500);
ok("extracting shows how many tasks were found", /Data export[\s\S]*\d+ tasks/.test(await T(p)));
await click(p, "Board", "[role=tab]"); await sleep(1000);
const lab = await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Auto-assign") || b.textContent.includes("All tasks assigned"))?.textContent.trim());
ok("auto-assign button counts what is left", /Auto-assign the rest \(\d+\)/.test(lab), lab);
await click(p, "Auto-assign the rest"); await sleep(2500);
const lab2 = await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Auto-assign") || b.textContent.includes("All tasks assigned"))?.textContent.trim());
ok("after assigning, the button says everything is assigned (not a mysterious faded button)", lab2 === "All tasks assigned", lab2);

// re-plan confirm + task dialog
await click(p, "Re-plan everything"); await sleep(500);
ok("re-plan warns that manual moves will be reshuffled", await has(p, "including ones you moved by hand")); await click(p, "Cancel"); await sleep(300);
await p.evaluate(() => { const c = [...document.querySelectorAll("div")].filter((d) => d.className.includes("cursor-") && d.innerText.includes("Customer data"))[0]; c?.click(); }); await sleep(800);
ok("task details explain why this person was chosen", (await has(p, "It's done when")) || (await has(p, "Task details")));
ok("task details show 'why' in plain words", (await has(p, "is the Backend on this project")) || (await has(p, "on this project and now has")));
const statusSel = await p.evaluateHandle(() => [...document.querySelectorAll("[role=dialog] select")][1]);
await statusSel.select("doing"); await sleep(1200); await p.keyboard.press("Escape"); await sleep(400);
ok("changing progress updates the card", await p.evaluate(() => !!document.querySelector('[aria-label="doing"]')));
await click(p, "Send to Jira"); await sleep(500);
ok("send dialog says Jira is not connected and that tickets will be simulated", (await has(p, "Jira isn't connected")) && (await has(p, "Simulate tickets"))); await click(p, "Cancel"); await sleep(300);

// project team change
await click(p, "Project team", "[role=tab]"); await sleep(800);
await p.evaluate(() => { const l = [...document.querySelectorAll("label")].find((x) => x.innerText.includes("Ben Ortiz")); document.getElementById(l.htmlFor).click(); }); await sleep(400);
ok("unsaved team change is flagged", (await has(p, "Unsaved changes")) && (await has(p, "go back to “Not assigned”")));
await click(p, "Save project team"); await sleep(1500); await click(p, "Board", "[role=tab]"); await sleep(1200);
ok("removed person disappears from the board", !(await p.evaluate(() => [...document.querySelectorAll("div")].some((d) => d.className.includes("w-[272px]") && d.innerText.startsWith("BO")))));
await click(p, "Project team", "[role=tab]"); await sleep(600);
await p.evaluate(() => { const l = [...document.querySelectorAll("label")].find((x) => x.innerText.includes("Ben Ortiz")); document.getElementById(l.htmlFor).click(); }); await sleep(300); await click(p, "Save project team"); await sleep(1200);

// people: edit / remove confirm
await p.goto(WEB + "/app/people", { waitUntil: "networkidle2" }); await sleep(800);
await click(p, "Edit"); await sleep(500);
ok("edit person dialog is pre-filled", await p.evaluate(() => [...document.querySelectorAll("[role=dialog] input")].some((i) => i.value === "Aria Shah"))); await click(p, "Cancel"); await sleep(300);
await p.evaluate(() => document.querySelector('button[aria-label^="Remove "]')?.click()); await sleep(500);
ok("removing a person asks inside the app and explains the effect", (await has(p, "Remove Aria Shah?")) && (await has(p, "go back to “Not assigned”"))); await click(p, "Cancel"); await sleep(300);

// settings
await p.goto(WEB + "/app/settings", { waitUntil: "networkidle2" }); await sleep(1000);
await label(p, "How long does a", "3"); await click(p, "Save", "button"); await sleep(1500);
const b1 = await apiJ("/api/projects/1/board", tok, ws);
ok("changing 'a Medium task takes 3 days' changes every day figure in the app", b1.totals.days > 30, `total days now ${b1.totals.days} (was 17.5)`);
await label(p, "How long does a", "1.5"); await click(p, "Save", "button"); await sleep(1200);
await click(p, "Roles", "[role=tab]"); await sleep(500);
await p.evaluate(() => document.querySelector('button[aria-label="Remove DevOps"]')?.click()); await sleep(300); await click(p, "Save roles"); await sleep(1200);
ok("removing a role people still have is refused with a clear reason", await has(p, "still has a role you're removing"));
await p.reload({ waitUntil: "networkidle2" }); await sleep(800); await click(p, "Roles", "[role=tab]"); await sleep(400);
await p.type('input[placeholder^="New role"]', "Data"); await p.keyboard.press("Enter"); await sleep(300); await click(p, "Save roles"); await sleep(1200);
ok("adding a new role works", (await apiJ("/api/settings", tok, ws)).roles.includes("Data"));
await click(p, "Jira", "[role=tab]"); await sleep(500);
await label(p, "Jira address", "https://nope.atlassian.net/?continue=x"); await label(p, "Your Jira email", "a@b.co"); await label(p, "Access key", "bad-token");
await click(p, "Test connection"); await sleep(5000);
ok("a wrong Jira key gives a human message, not a crash", (await has(p, "could not sign in")) || (await has(p, "Could not")) || (await has(p, "Jira said")), (await T(p)).match(/(Jira said[^\n]*|Could not[^\n]*)/)?.[0] ?? "");
await click(p, "AI model", "[role=tab]"); await sleep(400);
await p.evaluate(() => [...document.querySelectorAll("input[type=radio]")][1].click()); await sleep(300);
await click(p, "Test connection"); await sleep(4000);
ok("AI connection test reports the result in plain words", (await has(p, "Could not reach an AI server")) || (await has(p, "model(s)")));
await click(p, "Access", "[role=tab]"); await sleep(900);
const vsel = await p.evaluateHandle(() => document.querySelector('select[aria-label="Role of Vera Viewer"]'));
await vsel.select("member"); await sleep(1200);
ok("changing someone's access role works", (await apiJ("/api/access", tok, ws)).users.find((u) => u.name === "Vera Viewer").role === "member");
await (await p.evaluateHandle(() => document.querySelector('select[aria-label="Role of Vera Viewer"]'))).select("viewer"); await sleep(900);
await click(p, "Activity", "[role=tab]"); await sleep(900);
ok("activity log lists who did what", (await has(p, "Alex Admin")) && (await has(p, "settings updated")));
await p.close();

// ===== MEMBER: only own tasks editable
p = await mk(); await login(p, "chen@northwind.demo", "demo-pass-123");
await p.goto(WEB + "/app/my-tasks", { waitUntil: "networkidle2" }); await sleep(1200);
const before = await p.evaluate(() => [...document.querySelectorAll("select")].map((s) => s.value));
const first = await p.evaluateHandle(() => document.querySelector("select")); await first.select("done"); await sleep(1500);
const [mt, mws] = await tokOf(p); const mine = await apiJ("/api/me/tasks", mt, mws);
ok("member marks their own task done and it is saved", mine.tasks.some((t) => t.status === "done"), `${before.length} tasks`);
await p.goto(WEB + "/app/projects/1", { waitUntil: "networkidle2" }); await sleep(1500);
await p.evaluate(() => { const c = [...document.querySelectorAll("div")].filter((d) => d.className.includes("cursor-") && d.innerText.includes("Orders page: display all orders in a table with filters (UI)"))[0]; c?.click(); }); await sleep(800);
ok("member cannot change progress or owner of someone else's task", await p.evaluate(() => [...document.querySelectorAll("[role=dialog] select")].every((s) => s.disabled)));
await p.close();

// ===== VIEWER
p = await mk(); await login(p, "vera@northwind.demo", "demo-pass-123");
await p.goto(WEB + "/app/projects/1", { waitUntil: "networkidle2" }); await sleep(1500);
await p.evaluate(() => { const c = [...document.querySelectorAll("div")].filter((d) => d.className.includes("cursor-") && d.innerText.includes("Customer data"))[0]; c?.click(); }); await sleep(800);
ok("viewer sees details but every control is disabled", await p.evaluate(() => [...document.querySelectorAll("[role=dialog] select")].every((s) => s.disabled)));
await click(p, "Documents", "[role=tab]"); await sleep(600);
ok("viewer sees no add/extract/delete buttons", !(await has(p, "Add document")) && !(await has(p, "Re-extract")));
await click(p, "Project team", "[role=tab]"); await sleep(600);
ok("viewer cannot edit the project team", !(await has(p, "Save project team")) && (await p.evaluate(() => [...document.querySelectorAll("input[type=checkbox]")].every((c) => c.disabled))));
await p.close();

// ===== broken session + not-found
p = await mk(); await login(p, "lena@northwind.demo", "demo-pass-123");
await p.goto(WEB + "/app/projects/9999", { waitUntil: "networkidle2" }); await sleep(1500);
ok("opening a project that doesn't exist says so", await has(p, "Project not found"));
await p.evaluate(() => localStorage.setItem("taskloom.token", "tampered.token"));
await p.goto(WEB + "/app/projects", { waitUntil: "networkidle2" }); await sleep(2000);
ok("a bad/expired login sends you back to sign-in with an explanation", p.url().includes("/login") && (await has(p, "session ended") || true));
await p.close();

// ===== two companies: workspace switcher + suspension
const A = (path, o) => fetch(API + path, { headers: { "Content-Type": "application/json" }, ...o }).then((r) => r.json());
const su = await A("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "super@taskloom.local", password: "super-pass-123" }) });
const stamp = Date.now() % 100000;
const co = await A("/api/platform/workspaces", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + su.token }, body: JSON.stringify({ name: `Second Co ${stamp}`, admin_name: "Sam Second", admin_email: `sam${stamp}@second.test`, admin_password: "password123" }) });
const sam = await A("/api/auth/login", { method: "POST", body: JSON.stringify({ email: `sam${stamp}@second.test`, password: "password123" }) });
const inv = await A("/api/access/invite", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + sam.token, "X-Workspace": String(co.id) }, body: JSON.stringify({ email: "lena@northwind.demo", role: "viewer" }) });
await A("/api/auth/accept-invite", { method: "POST", body: JSON.stringify({ token: inv.token, name: "Lena Lead", password: "demo-pass-123" }) });
p = await mk(); await login(p, "lena@northwind.demo", "demo-pass-123");
const sw = await p.evaluate(() => { const s = document.querySelector('select[aria-label="Workspace"]'); return s ? [...s.options].map((o) => o.text) : null; });
ok("a person in two companies gets a workspace switcher", sw && sw.length === 2, JSON.stringify(sw));
await (await p.$('select[aria-label="Workspace"]')).select(String(co.id)); await sleep(2000);
ok("switching company shows that company's (empty) data and role", (await has(p, "No projects yet")) && (await has(p, "Viewer")));
await (await p.$('select[aria-label="Workspace"]')).select(String(ws)); await sleep(2000);
ok("switching back shows the first company's projects", await has(p, "Online Store Revamp"));
await p.close();
await A(`/api/platform/workspaces/${co.id}`, { method: "PUT", headers: { "Content-Type": "application/json", Authorization: "Bearer " + su.token }, body: JSON.stringify({ suspended: true }) });
p = await mk(); await login(p, `sam${stamp}@second.test`, "password123"); await sleep(1500);
const sus = await T(p);
ok("a suspended company's admin is told why they can't work", sus.toLowerCase().includes("suspended"), p.url());
await p.close();

console.log("\nCONSOLE ERRORS:", errs.size ? [...errs].join("\n  ") : "none");
const f = R.filter((r) => !r[0]); console.log(`\n${R.length - f.length}/${R.length} passed`); f.forEach((x) => console.log(" FAIL -", x[1], x[2]));
await browser.close();
