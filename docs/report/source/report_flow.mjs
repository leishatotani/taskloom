import puppeteer from "puppeteer-core";
const WEB = "http://localhost:3000", API = "http://localhost:8000";
const OUT = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox"] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 960, deviceScaleFactor: 1.5 });
await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
const r = await (await fetch(`${API}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "admin@northwind.demo", password: "demo-pass-123" }) })).json();
await page.evaluateOnNewDocument((t, w) => { localStorage.setItem("taskloom.token", t); localStorage.setItem("taskloom.workspace", String(w)); }, r.token, String(r.workspaces[0].workspace_id));
const shot = async (name) => { await sleep(700); await page.screenshot({ path: `${OUT}/${name}.png` }); console.log("saved", name); };
const click = async (l, s = "button,a,[role=tab]") => { const ok = await page.evaluate((l, s) => { const e = [...document.querySelectorAll(s)].find((e) => e.textContent.trim().startsWith(l) && !e.disabled); if (e) { e.click(); return true; } return false; }, l, s); await sleep(800); if (!ok) console.log("  (could not click)", l); return ok; };
const waitT = async (t, ms = 90000) => page.waitForFunction((x) => document.body.innerText.includes(x), { timeout: ms }, t).then(() => true).catch(() => false);
const setField = (label, v) => page.evaluate((l, v) => { const lab = [...document.querySelectorAll("label")].find((x) => x.innerText.trim().startsWith(l)); const el = lab?.querySelector("input,textarea"); if (!el) return; const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); }, label, v);

const PRD = "Customers must be able to submit feedback with a title, a description and an optional screenshot. The feedback page should display all submitted items in a list that can be filtered by status. Support staff can assign each feedback item to a team member and change its status. Customers must receive an email whenever the status of their feedback changes. All feedback data must be encrypted at rest. The service must be deployed to production with a CI pipeline that runs the tests on every pull request.";

const PID = process.argv[3] || "3";
await page.goto(WEB + "/app/projects/" + PID, { waitUntil: "networkidle2" }); await sleep(1200);
await shot("flow-01-empty-board");
await click("Documents", "[role=tab]"); await shot("flow-02-no-documents");
await click("Add the first document"); await sleep(400);
await setField("Title", "Feedback portal requirements"); 
await page.evaluate((t) => { const ta = document.querySelector("[role=dialog] textarea"); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(ta, t); ta.dispatchEvent(new Event("input", { bubbles: true })); }, PRD);
await shot("flow-03-add-document");
await click("Add document", "button[type=submit]"); await waitT("Tasks not extracted yet", 10000); await shot("flow-04-document-added");
await click("Extract tasks"); await sleep(1500); await shot("flow-05-reading");
const done = await page.waitForFunction(() => /\b\d+ tasks\b/.test(document.body.innerText) && !document.body.innerText.includes("Reading"), { timeout: 150000 }).then(() => true).catch(() => false); await sleep(1500);
await click("View"); await sleep(1000); await shot("flow-06-tasks-found");
await click("Board", "[role=tab]"); await sleep(1200); await shot("flow-07-unassigned-board");
await click("Auto-assign the rest"); await sleep(4000); await shot("flow-08-assigned-board");
// task details
await page.evaluate(() => { const c = [...document.querySelectorAll("div")].filter((d) => d.className.includes("cursor-grab"))[1]; c?.click(); }); await sleep(900); await shot("flow-09-task-details");
await page.keyboard.press("Escape"); await sleep(400);
// mid-drag picture
const pos = await page.evaluate(() => { const cards = [...document.querySelectorAll("div")].filter((d) => d.className.includes("cursor-grab")); const cols = [...document.querySelectorAll("div")].filter((d) => d.className.includes("w-[272px]")); const a = cards[0].getBoundingClientRect(); const b = cols[cols.length - 1].getBoundingClientRect(); return { x1: a.x + a.width / 2, y1: a.y + a.height / 2, x2: b.x + b.width / 2, y2: b.y + 160 }; });
await page.mouse.move(pos.x1, pos.y1); await page.mouse.down(); await page.mouse.move(pos.x1 + 20, pos.y1 + 20, { steps: 4 }); await page.mouse.move(pos.x2, pos.y2, { steps: 20 }); await sleep(500); await shot("flow-10-dragging");
await page.mouse.move(pos.x1, pos.y1, { steps: 20 }); await sleep(300); await page.mouse.up(); await sleep(1200);
await click("Sprint plan", "[role=tab]"); await sleep(1500); await shot("flow-11-sprint-plan");
await click("Project team", "[role=tab]"); await shot("flow-12-project-team");
await click("Board", "[role=tab]"); await sleep(1000);
await click("Send to Jira"); await sleep(600); await shot("flow-13-send-to-jira");
await click("Cancel"); await sleep(400);
// the already-sent project (real tickets exist) shows the "after" state
await page.goto(WEB + "/app/projects/2", { waitUntil: "networkidle2" }); await sleep(2500);
await page.evaluate(() => { const sc = [...document.querySelectorAll("div")].find((d) => d.className.includes("overflow-x-auto")); if (sc) sc.scrollLeft = sc.scrollWidth; }); await sleep(600);
await shot("flow-14-sent-to-jira");
console.log("extraction finished:", done);
await browser.close();
