// usage: node shoot.mjs <email> <password|-> <theme: light|dark> <outPrefix> <path1> [path2...]
import puppeteer from "puppeteer-core";
const [email, pw, theme, prefix, ...paths] = process.argv.slice(2);
const API = "http://localhost:8000", WEB = "http://localhost:3000";
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox"] });
const page = await browser.newPage();
await page.setViewport({ width: Number(process.env.VW || 1440), height: Number(process.env.VH || 900), deviceScaleFactor: 1 });
await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]);
const logs = [];
page.on("console", (m) => ["error", "warning"].includes(m.type()) && logs.push(`[${m.type()}] ${m.text().slice(0, 200)}`));
page.on("pageerror", (e) => logs.push(`[pageerror] ${String(e).slice(0, 200)}`));
if (pw !== "-") {
  const r = await (await fetch(`${API}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: pw }) })).json();
  const ws = r.workspaces[0]?.workspace_id ?? "";
  await page.evaluateOnNewDocument((t, w) => { localStorage.setItem("taskloom.token", t); if (w) localStorage.setItem("taskloom.workspace", String(w)); }, r.token, String(ws));
}
let i = 0;
for (const spec of paths) {
  const [p, ...actions] = spec.split("|");
  await page.goto(WEB + p, { waitUntil: "networkidle2", timeout: 60000 });
  await new Promise((r) => setTimeout(r, 1000));
  for (const a of actions) {   // click=Label  clicks the first button/tab/link whose text starts with Label
    const [kind, label] = a.split("=");
    if (kind === "click") {
      await page.evaluate((l) => { const el = [...document.querySelectorAll("button,[role=tab],a")].find((e) => e.textContent.trim().startsWith(l)); if (el) el.click(); }, label);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  const file = `${process.argv[1].replace("shoot.mjs", "shots/")}${prefix}-${i++}.png`;
  await page.screenshot({ path: file, fullPage: false });
  console.log("saved", file);
}
if (logs.length) console.log("CONSOLE:\n" + [...new Set(logs)].join("\n"));
await browser.close();
