import puppeteer from "puppeteer-core";
const WEB = "http://localhost:3000", API = "http://localhost:8000";
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox"] });
const results = []; const consoleErrors = new Set();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (name, cond, extra = "") => { results.push([cond ? "PASS" : "FAIL", name, extra]); console.log(cond ? "PASS" : "FAIL", name, extra); };

async function newPage(theme = "light") {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]);
  page.on("console", (m) => m.type() === "error" && consoleErrors.add(m.text().slice(0, 160)));
  page.on("pageerror", (e) => consoleErrors.add("pageerror " + String(e).slice(0, 160)));
  return page;
}
const text = (page) => page.evaluate(() => document.body.innerText);
const has = async (page, t) => (await text(page)).includes(t);
async function waitText(page, t, ms = 8000) { try { await page.waitForFunction((x) => document.body.innerText.includes(x), { timeout: ms }, t); return true; } catch { return false; } }
async function clickText(page, label, sel = "button,a,[role=tab]") {
  const done = await page.evaluate((l, s) => { const el = [...document.querySelectorAll(s)].find((e) => e.textContent.trim().startsWith(l) && !e.disabled); if (el) { el.click(); return true; } return false; }, label, sel);
  await sleep(500); return done;
}
async function fillByLabel(page, label, value) {
  const done = await page.evaluate((l, v) => {
    const lab = [...document.querySelectorAll("label")].find((x) => x.innerText.trim().startsWith(l));
    const el = lab && lab.querySelector("input,textarea,select"); if (!el) return false;
    const proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v); el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true })); return true;
  }, label, value); return done;
}
const api = async (path, token, ws, opts = {}) => (await fetch(API + path, { ...opts, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Workspace": String(ws), ...(opts.headers || {}) } })).json();
async function loginUI(page, email, pw) {
  await page.goto(WEB + "/login", { waitUntil: "networkidle2" });
  await page.type('input[type=email]', email); await page.type('input[type=password]', pw);
  await clickText(page, "Sign in", "button[type=submit]"); await page.waitForFunction(() => location.pathname.startsWith("/app"), { timeout: 15000 }).catch(() => {});
  await sleep(1200);
}
const stamp = Date.now() % 100000;

// ---------- 1. landing + theme
let p = await newPage("light");
await p.goto(WEB, { waitUntil: "networkidle2" });
ok("landing shows headline", await has(p, "From requirements to a fair plan"));
const before = await p.evaluate(() => document.documentElement.className);
await p.click('button[aria-label*="dark mode"]'); await sleep(400);
const after = await p.evaluate(() => document.documentElement.className);
ok("theme toggle switches light -> dark", !before.includes("dark") && after.includes("dark"), `${before} -> ${after}`);
await p.reload({ waitUntil: "networkidle2" }); await sleep(500);
ok("theme choice is remembered after reload", (await p.evaluate(() => document.documentElement.className)).includes("dark"));
await clickText(p, "Get started", "a"); await sleep(1200);
ok("'Get started' opens sign-up", p.url().endsWith("/signup"));

// ---------- 2. sign up a brand-new company through the UI
await fillByLabel(p, "Company or team name", `E2E Co ${stamp}`); await fillByLabel(p, "Your name", "Erin Tester");
await fillByLabel(p, "Work email", `erin${stamp}@e2e.test`); await fillByLabel(p, "Password", "password123");
await clickText(p, "Create workspace", "button[type=submit]"); await waitText(p, "No projects yet");
ok("sign-up lands in app with empty state", p.url().includes("/app/projects") && await has(p, "No projects yet"));
ok("admin sees Settings in sidebar", await has(p, "Settings"));

// ---------- 3. add people via UI
await clickText(p, "People", "a"); await waitText(p, "No people yet");
for (const [n, role, sk] of [["Fran Front", "Frontend", "charts"], ["Bo Back", "Backend", "payments"], ["Dee Ops", "DevOps", ""]]) {
  await clickText(p, "Add person"); await sleep(400);
  await fillByLabel(p, "Name", n); await fillByLabel(p, "Role", role); await fillByLabel(p, "Skills", sk);
  await clickText(p, "Save", "button[type=submit]"); await sleep(900);
}
ok("three people added", (await has(p, "Fran Front")) && (await has(p, "Bo Back")) && (await has(p, "Dee Ops")));

// ---------- 4. project + team + document + extract
await clickText(p, "Projects", "a"); await sleep(800); await clickText(p, "Create your first project"); await sleep(400);
await fillByLabel(p, "Project name", "Shop"); 
await p.evaluate(() => [...document.querySelectorAll('input[type=checkbox]')].slice(0, 2).forEach((c) => c.click())); // Fran + Bo only
await clickText(p, "Create project", "button[type=submit]"); await waitText(p, "No tasks yet");
ok("project created, empty board explains next step", await has(p, "No tasks yet") && await has(p, "Add a requirements document"));
await clickText(p, "Add a requirements document"); await sleep(600);
await clickText(p, "Add the first document"); await sleep(500);
await fillByLabel(p, "Title", "Checkout"); await clickText(p, "Use an example"); await sleep(300);
await clickText(p, "Add document", "button[type=submit]"); await waitText(p, "Tasks not extracted yet");
ok("document added, shows 'not extracted'", await has(p, "Tasks not extracted yet"));
await clickText(p, "Extract tasks"); await waitText(p, "tasks", 10000); await sleep(1200);
ok("extract creates tasks", /\d+ tasks/.test(await text(p)) && !(await has(p, "Tasks not extracted yet")));
const token = await p.evaluate(() => localStorage.getItem("taskloom.token")); const ws = await p.evaluate(() => localStorage.getItem("taskloom.workspace"));

// ---------- 5. board: auto-assign + gaps explained (DevOps person Dee is NOT on the project)
await clickText(p, "Board", "[role=tab]"); await sleep(1000);
await clickText(p, "Auto-assign the rest"); await sleep(2500);
const proj = (await api("/api/projects", token, ws))[0];
const board = await api(`/api/projects/${proj.id}/board`, token, ws);
ok("auto-assign gives work only to project team", board.members.length === 2 && board.members.every((m) => ["Fran Front", "Bo Back"].includes(m.name)));
ok("task needing a role nobody has is left unassigned with a clear note", board.unassigned.length > 0 && (await has(p, "nobody on this project has that role") || board.warnings.length > 0), `${board.unassigned.length} unassigned`);
ok("plain-language fairness line shown", await has(p, "evenly spread") || board.insight !== null);

// ---------- 6. drag and drop
const src = board.members.find((m) => m.tasks.length > 0); const dst = board.members.find((m) => m.name !== src.name);
const movedTitle = src.tasks[0].title;
const pos = await p.evaluate((t, dstName) => {
  const card = [...document.querySelectorAll("div")].find((d) => d.className.includes("cursor-grab") && d.innerText.includes(t));
  const col = [...document.querySelectorAll("div")].find((d) => d.className.includes("w-[272px]") && d.innerText.includes(dstName));
  const a = card.getBoundingClientRect(), b = col.getBoundingClientRect(); return { x1: a.x + a.width / 2, y1: a.y + a.height / 2, x2: b.x + b.width / 2, y2: b.y + b.height / 2 + 80 };
}, movedTitle.slice(0, 30), dst.name);
await p.mouse.move(pos.x1, pos.y1); await p.mouse.down(); await p.mouse.move(pos.x1 + 20, pos.y1 + 20, { steps: 4 }); await p.mouse.move(pos.x2, pos.y2, { steps: 15 }); await sleep(300); await p.mouse.up(); await sleep(1500);
const after2 = await api(`/api/projects/${proj.id}/board`, token, ws);
const nowAt = after2.members.find((m) => m.tasks.some((t) => t.title === movedTitle));
ok("drag-and-drop reassigns a task", nowAt && nowAt.name === dst.name, `${movedTitle.slice(0, 30)} -> ${nowAt?.name}`);
ok("the app shows a mismatch warning or accepts (no crash)", !(await has(p, "Application error")));

// ---------- 7. task dialog
await p.evaluate((t) => { const card = [...document.querySelectorAll("div")].find((d) => d.className.includes("cursor-") && d.innerText.includes(t)); card.click(); }, movedTitle.slice(0, 30)); await sleep(600);
ok("clicking a card opens details", await has(p, "Task details") && await has(p, "Assigned to"));
await p.keyboard.press("Escape"); await sleep(300);
ok("Escape closes the dialog", !(await has(p, "Task details")));

// ---------- 8. other tabs
await clickText(p, "Sprint plan", "[role=tab]"); await sleep(1500);
ok("sprint plan tab renders", await has(p, "Sprints") || await has(p, "No plan yet"));
await clickText(p, "Project team", "[role=tab]"); await sleep(900);
ok("project team tab lists everyone with Dee unticked", (await has(p, "Dee Ops")) && await p.evaluate(() => { const d = [...document.querySelectorAll("label")].find((l) => l.innerText.includes("Dee Ops")); return d && !document.getElementById(d.htmlFor).checked; }));
await clickText(p, "Board", "[role=tab]"); await sleep(600);

// ---------- 9. send to Jira (this workspace has no Jira connected -> simulated, said so)
await clickText(p, "Send to Jira"); await sleep(500);
ok("send-to-Jira asks for confirmation first", await has(p, "Send to Jira?"));
await clickText(p, "Simulate tickets"); await sleep(2000);
ok("without Jira connected, user is told tickets were simulated", await has(p, "simulated") || await has(p, "Jira isn't connected"));
ok("after sending, nothing left to send (no duplicates possible)", !(await p.evaluate(() => [...document.querySelectorAll("button")].some((b) => b.textContent.includes("Send to Jira (") ))));

// ---------- 10. settings pages
await clickText(p, "Settings", "a"); await sleep(1000);
for (const tab of ["Roles", "Jira", "AI model", "Access", "Activity"]) { await clickText(p, tab, "[role=tab]"); await sleep(700); }
ok("settings tabs render, activity log has entries", await has(p, "created") || await has(p, "workspace"));
await p.close();

// ---------- 11. role-based access with the seeded demo company
for (const [email, role, expectSettings, expectActions] of [["chen@northwind.demo", "member", false, false], ["vera@northwind.demo", "viewer", false, false], ["lena@northwind.demo", "lead", false, true]]) {
  const q = await newPage(); await loginUI(q, email, "demo-pass-123");
  const t = await text(q);
  ok(`${role}: signed in, role badge shown`, t.includes(role[0].toUpperCase() + role.slice(1)));
  ok(`${role}: Settings ${expectSettings ? "visible" : "hidden"}`, t.includes("Settings") === expectSettings);
  await q.goto(WEB + "/app/projects/1", { waitUntil: "networkidle2" }); await sleep(1500);
  const bt = await text(q);
  ok(`${role}: board ${expectActions ? "has" : "has no"} edit buttons`, bt.includes("Auto-assign the rest") === expectActions && bt.includes("Re-plan everything") === expectActions);
  ok(`${role}: can read the board`, bt.includes("Online Store Revamp") && bt.includes("Chen Wu"));
  if (role === "member") { await q.goto(WEB + "/app/my-tasks", { waitUntil: "networkidle2" }); await sleep(1200); const mt = await text(q); ok("member: My tasks lists their own work", mt.includes("To do") && !mt.includes("isn't linked")); await q.goto(WEB + "/app/settings", { waitUntil: "networkidle2" }); await sleep(800); ok("member: opening /settings directly is refused", (await has(q, "Only admins can open Settings")) ); }
  if (role === "viewer") { await q.goto(WEB + "/app/projects", { waitUntil: "networkidle2" }); await sleep(800); ok("viewer: no 'New project' button", !(await has(q, "New project"))); }
  await q.close();
}

// ---------- 12. platform admin
const su = await newPage(); await loginUI(su, "super@taskloom.local", "super-pass-123");
await su.goto(WEB + "/app/platform", { waitUntil: "networkidle2" }); await sleep(1200);
const st = await text(su);
ok("platform admin sees all workspaces, counts only", st.includes("Northwind Labs") && st.includes("Platform console"));
ok("platform admin has no access to customer projects menu", !st.includes("My tasks"));
await su.close();

// ---------- 13. signed-out visitors are bounced
const anon = await newPage(); await anon.goto(WEB + "/app/projects", { waitUntil: "networkidle2" }); await sleep(1500);
ok("signed-out visit to /app goes to sign-in", anon.url().includes("/login")); await anon.close();

console.log("\nCONSOLE ERRORS:", [...consoleErrors].length ? [...consoleErrors].join("\n  ") : "none");
const failed = results.filter((r) => r[0] === "FAIL");
console.log(`\n${results.length - failed.length}/${results.length} passed`); if (failed.length) console.log("FAILED:\n" + failed.map((f) => " - " + f[1] + " " + f[2]).join("\n"));
await browser.close();
