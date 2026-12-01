import puppeteer from "puppeteer-core";
const WEB = "http://localhost:3000", API = "http://localhost:8000";
const OUT = process.argv[2], GAP = process.argv[3];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox"] });
const tokens = {};
const login = async (email, pw) => tokens[email] ??= await (await fetch(`${API}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: pw }) })).json();
const SPECS = [
  { n: "ui-01-landing", path: "/", vw: 1440, vh: 900 },
  { n: "ui-02-landing-full", path: "/", vw: 1440, vh: 900, full: true },
  { n: "ui-03-signup", path: "/signup" },
  { n: "ui-04-signin", path: "/login" },
  { n: "ui-05-signin-dark", path: "/login", theme: "dark" },
  { as: "admin", n: "ui-06-projects", path: "/app/projects" },
  { as: "admin", n: "ui-07-new-project", path: "/app/projects", acts: ["click=New project"] },
  { as: "admin", n: "ui-08-people", path: "/app/people" },
  { as: "admin", n: "ui-09-add-person", path: "/app/people", acts: ["click=Add person"] },
  { as: "admin", n: "ui-10-settings-general", path: "/app/settings" },
  { as: "admin", n: "ui-11-settings-roles", path: "/app/settings", acts: ["click=Roles"] },
  { as: "admin", n: "ui-12-settings-jira", path: "/app/settings", acts: ["click=Jira"] },
  { as: "admin", n: "ui-13-settings-ai", path: "/app/settings", acts: ["click=AI model"] },
  { as: "admin", n: "ui-14-settings-access", path: "/app/settings", acts: ["click=Access"] },
  { as: "admin", n: "ui-15-settings-activity", path: "/app/settings", acts: ["click=Activity"] },
  { as: "member", n: "ui-16-my-tasks", path: "/app/my-tasks" },
  { as: "viewer", n: "ui-17-viewer-board", path: "/app/projects/1" },
  { as: "super", n: "ui-18-platform", path: "/app/platform" },
  { as: "admin", n: "ui-19-board-dark", path: "/app/projects/1", theme: "dark" },
  { as: "admin", n: "ui-20-mobile-board", path: "/app/projects/1", vw: 390, vh: 844 },
  { n: "ui-21-mobile-landing", path: "/", vw: 390, vh: 844 },
  { as: "admin", n: "ui-22-board-warnings", path: "/app/projects/" + GAP },
  { as: "admin", n: "flow-14-sent-to-jira", path: "/app/projects/2", scrollBoard: true },
  { as: "admin", n: "ui-23-board-sent", path: "/app/projects/2", acts: ["click=Documents"] },
];
const ACC = { admin: ["admin@northwind.demo", "demo-pass-123"], member: ["chen@northwind.demo", "demo-pass-123"], viewer: ["vera@northwind.demo", "demo-pass-123"], super: ["super@taskloom.local", "super-pass-123"] };
for (const s of SPECS.filter((x) => ["ui-06-projects", "ui-07-new-project"].includes(x.n))) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  await page.setViewport({ width: s.vw || 1440, height: s.vh || 900, deviceScaleFactor: 1.5 });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: s.theme || "light" }]);
  if (s.as) { const r = await login(...ACC[s.as]); await page.evaluateOnNewDocument((t, w) => { localStorage.setItem("taskloom.token", t); if (w) localStorage.setItem("taskloom.workspace", String(w)); }, r.token, String(r.workspaces[0]?.workspace_id ?? "")); }
  await page.goto(WEB + s.path, { waitUntil: "networkidle2" }); await sleep(1400);
  for (const a of s.acts || []) { const [k, l] = a.split("="); await page.evaluate((l) => { const e = [...document.querySelectorAll("button,[role=tab],a")].find((e) => e.textContent.trim().startsWith(l)); e?.click(); }, l); await sleep(1100); }
  if (s.scrollBoard) { await page.evaluate(() => { const sc = [...document.querySelectorAll("div")].find((d) => d.className.includes("overflow-x-auto") && d.className.includes("pb-4")); if (sc) sc.scrollLeft = sc.scrollWidth; }); await sleep(500); }
  await page.screenshot({ path: `${OUT}/${s.n}.png`, fullPage: !!s.full }); console.log("saved", s.n);
  await ctx.close();
}
await browser.close();
