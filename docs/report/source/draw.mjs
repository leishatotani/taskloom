import puppeteer from "puppeteer-core";
const OUT = process.argv[2];
const INK = "#111", GRAY = "#555";
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const text = (x, y, lines, o = {}) => { const fs = o.fs || 15, lh = fs * 1.25; const y0 = y - ((lines.length - 1) * lh) / 2;
  return `<text x="${x}" y="${y0}" text-anchor="${o.anchor || "middle"}" font-size="${fs}" font-weight="${o.bold ? 700 : 400}" font-style="${o.italic ? "italic" : "normal"}" fill="${o.fill || INK}" dominant-baseline="middle">${lines.map((l, i) => `<tspan x="${x}" dy="${i ? lh : 0}">${esc(l)}</tspan>`).join("")}</text>`; };
const rect = (x, y, w, h, o = {}) => `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${o.r ?? 4}" fill="${o.fill || "#fff"}" stroke="${INK}" stroke-width="${o.sw || 1.6}" ${o.dash ? 'stroke-dasharray="6 4"' : ""}/>`;
const diamond = (x, y, w, h) => `<polygon points="${x},${y - h / 2} ${x + w / 2},${y} ${x},${y + h / 2} ${x - w / 2},${y}" fill="#fff" stroke="${INK}" stroke-width="1.6"/>`;
const ellipse = (x, y, w, h, o = {}) => `<ellipse cx="${x}" cy="${y}" rx="${w / 2}" ry="${h / 2}" fill="${o.fill || "#fff"}" stroke="${INK}" stroke-width="${o.sw || 1.4}"/>`;
const arrow = (pts, o = {}) => { const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0]},${p[1]}`).join(" "); return `<path d="${d}" fill="none" stroke="${INK}" stroke-width="1.5" ${o.dash ? 'stroke-dasharray="5 4"' : ""} marker-end="url(#ah)" ${o.both ? 'marker-start="url(#ahs)"' : ""}/>`; };
const defs = `<defs><marker id="ah" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto"><path d="M0,0 L10,4 L0,8 z" fill="${INK}"/></marker><marker id="ahs" markerWidth="10" markerHeight="8" refX="1" refY="4" orient="auto-start-reverse"><path d="M0,0 L10,4 L0,8 z" fill="${INK}"/></marker></defs>`;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="Times New Roman, serif">${defs}<rect width="100%" height="100%" fill="#fff"/>${body}</svg>`;

// ---------- snake flowchart: row 1 goes left to right, row 2 right to left, and so on
function snake(nodes, cols, title) {
  const PX = 255, PY = 175, M = 40, W = 196, H = 78, DW = 214, DH = 108;
  const TOP = nodes.some((n, i) => n.noteAbove && i < cols) ? 56 : 0;
  const pos = nodes.map((n, i) => { const r = Math.floor(i / cols), idx = i % cols, c = r % 2 === 0 ? idx : cols - 1 - idx; return { ...n, x: M + W / 2 + 10 + c * PX, y: M + 38 + TOP + r * PY, r, c }; });
  const rows = Math.ceil(nodes.length / cols), width = M * 2 + 20 + (cols - 1) * PX + W, height = M * 2 + 30 + TOP + (rows - 1) * PY + 70 + 30;
  let b = "";
  pos.forEach((p, i) => {
    b += p.t === "?" ? diamond(p.x, p.y, DW, DH) : rect(p.x, p.y, W, H, { r: p.t === "end" ? 38 : 4, fill: p.t === "end" ? "#f3f4f6" : "#fff" });
    b += text(p.x, p.y, p.l, { fs: p.t === "?" ? 13.5 : 15, bold: p.t === "end" });
    b += `<circle cx="${p.x - (p.t === "?" ? DW / 2 - 14 : W / 2 - 2)}" cy="${p.y - (p.t === "?" ? DH / 2 - 14 : H / 2 - 2)}" r="11" fill="#111"/>` + text(p.x - (p.t === "?" ? DW / 2 - 14 : W / 2 - 2), p.y - (p.t === "?" ? DH / 2 - 14 : H / 2 - 2), [String(i + 1)], { fs: 12, fill: "#fff", bold: true });
    if (p.note) { const side = p.noteAbove ? -1 : 1; const ny = p.y + side * ((p.t === "?" ? DH : H) / 2 + 20 + (p.note.length - 1) * 8 * (side === -1 ? 1 : 0)); b += text(p.x, ny + (side === -1 ? -(p.note.length - 1) * 8 : (p.note.length - 1) * 8), p.note, { fs: 12.5, italic: true, fill: GRAY }); }
  });
  pos.forEach((p, i) => { if (i === nodes.length - 1) return; const q = pos[i + 1]; const hw = (p.t === "?" ? DW : W) / 2, hq = (q.t === "?" ? DW : W) / 2;
    if (p.r === q.r) { const dir = q.x > p.x ? 1 : -1; b += arrow([[p.x + dir * hw, p.y], [q.x - dir * hq, q.y]]); }
    else b += arrow([[p.x, p.y + (p.t === "?" ? DH : H) / 2], [q.x, q.y - (q.t === "?" ? DH : H) / 2]]); });
  if (title) b += text(width / 2, 22, [title], { fs: 17, bold: true });
  return svg(width, height + (title ? 10 : 0), b);
}
const N = (l, o = {}) => ({ l: l.split("|"), ...o });
const D = {};
D["dia-flow-main"] = snake([
  N("Add requirements|document (paste text|or upload a file)"), N("Extract tasks|(the AI reads|the document)"),
  N("Tasks look|right?", { t: "?", note: ["No: edit the text and", "extract again"] }), N("Choose the project team|(people and share|of their time)"),
  N("Auto-assign|(fair split within|free days)"), N("Any warnings?|(missing role or|no free days)", { t: "?", note: ["Yes: add a person, give more", "time, or assign by hand"] }),
  N("Review the board;|drag tasks to|change owners"), N("View the sprint plan|and the longest|chain of work"),
  N("Approve?", { t: "?", note: ["No: go back to the board"] }), N("Send to Jira|(tickets, assignees,|dependency links)"),
  N("Tickets appear in Jira|assigned where accounts|are linked", { t: "end" }), N("Later changes: press again|(assignees update,|nothing is duplicated)", { t: "end" }),
], 4);
D["dia-extract"] = snake([
  N("Document text"), N("Longer than|about 3,500|characters?", { t: "?", note: ["Yes: split at paragraph", "breaks into chunks"] }), N("Ask the AI model|(company's roles,|fixed output format)"),
  N("Output|valid?", { t: "?", note: ["No: say what was wrong and", "ask again (up to 2 times)"] }), N("Merge the chunks and|remove duplicate|titles"), N("Repair small mistakes|(duplicate ids, missing|steps, loops)"),
  N("Map task types onto|the company's roles"), N("Tasks saved with sizes,|priorities and|dependencies", { t: "end" }),
], 3);
D["dia-assign"] = snake([
  N("Collect the tasks of|every document in|the project"), N("Re-plan|everything?", { t: "?", note: ["No: keep hand-made choices,", "counted as work already carried"] }), N("Collect the project team|(role, skills, free days,|share of time)"),
  N("Hard rules:|right role, one owner,|nobody over free days"), N("Goal 1: assign as much|important work|as possible"), N("Goal 2: make the busiest|person's load as|small as possible"),
  N("Goal 3: break ties|using skills and|past corrections"), N("The solver finds|the best answer"), N("Save each owner and a|plain-words reason|(leftovers are explained)", { t: "end" }),
], 3);
D["dia-access"] = snake([
  N("Request arrives|with login token|and company"), N("Token valid|and not|expired?", { t: "?", note: ["No: refused (401),", "please sign in"] }), N("Member of|that company?", { t: "?", note: ["No: refused (403)"], noteAbove: true }),
  N("Company|suspended?", { t: "?", note: ["Yes: refused (403)"] }), N("Role high enough|for this action?", { t: "?", note: ["No: refused (403)"] }), N("Run the action using|only this company's|data"),
  N("Write it to the|activity log", { t: "end" }),
], 3);
D["dia-jirasync"] = snake([
  N("For each task|in the project"), N("Has a ticket|already?", { t: "?", note: ["No: create the ticket (title,", "description, labels, assignee)"] }), N("Owner changed|since it was sent?", { t: "?", noteAbove: true, note: ["Yes: update the assignee", "No: skip, already up to date"] }),
  N("Create 'blocks' links|between new tickets|of dependent tasks"), N("Report: created, updated,|up to date, errors", { t: "end" }),
], 3);

// ---------- architecture (hand placed, no crossing lines)
(() => { let b = ""; const box = (x, y, w, h, l, o = {}) => (b += rect(x, y, w, h, o) + text(x, y, l, { fs: o.fs || 14.5, bold: o.bold }));
  b += `<rect x="20" y="40" width="250" height="520" rx="8" fill="#fafafa" stroke="#999" stroke-dasharray="5 4"/>` + text(145, 24, ["Browser"], { bold: true, fs: 16 });
  b += `<rect x="330" y="40" width="500" height="520" rx="8" fill="#fafafa" stroke="#999" stroke-dasharray="5 4"/>` + text(580, 24, ["Backend (Python, FastAPI)"], { bold: true, fs: 16 });
  b += text(985, 24, ["Outside the backend"], { bold: true, fs: 16 });
  box(145, 300, 210, 300, ["Next.js and React", "screens", "", "Landing, Sign in,", "Projects, Board,", "Sprint plan, People,", "Settings, Platform,", "My tasks"]);
  box(440, 100, 200, 74, ["main.py", "all the endpoints"]);
  box(720, 100, 200, 84, ["deps.py, security.py", "who are you, what may", "you do; passwords,", "tokens, encryption"], { fs: 13.5 });
  box(440, 330, 200, 84, ["logic.py", "board, auto-assign,", "Jira sync"]);
  box(440, 460, 200, 84, ["optimizer.py,", "planning.py,", "learning.py"]);
  box(720, 215, 200, 84, ["slm.py, extraction.py", "read documents", "with the AI model"], { fs: 13.5 });
  box(720, 330, 200, 74, ["jira_client.py", "calls to Jira"]);
  box(720, 445, 200, 74, ["store.py", "database access"]);
  b += rect(985, 215, 200, 90, { fill: "#f3f4f6" }) + text(985, 215, ["Ollama or LM Studio", "(AI model on", "your own machine)"], { fs: 14 });
  b += rect(985, 330, 200, 70, { fill: "#f3f4f6" }) + text(985, 330, ["Jira Cloud"], { fs: 14.5 });
  b += `<ellipse cx="985" cy="445" rx="100" ry="42" fill="#f3f4f6" stroke="#111" stroke-width="1.6"/>` + text(985, 445, ["SQLite or", "PostgreSQL"], { fs: 14 });
  b += arrow([[250, 190], [338, 100]], { both: true }) + text(292, 70, ["HTTPS + JSON,", "login token"], { fs: 11.5, italic: true, fill: GRAY });
  b += arrow([[540, 100], [620, 100]]);
  b += arrow([[440, 137], [440, 288]]);
  b += arrow([[440, 372], [440, 418]]);
  b += arrow([[540, 315], [620, 235]]) + arrow([[540, 330], [620, 330]]) + arrow([[540, 345], [620, 425]]);
  b += arrow([[820, 215], [885, 215]]) + text(852, 196, ["OpenAI-", "compatible"], { fs: 11, italic: true, fill: GRAY });
  b += arrow([[820, 330], [885, 330]]) + text(852, 311, ["REST v3"], { fs: 11, italic: true, fill: GRAY });
  b += arrow([[820, 445], [885, 445]]);
  D["dia-arch"] = svg(1110, 580, b); })();

// ---------- use-case diagram (roles build on each other)
(() => { let b = ""; const UX = 640, UW = 340, UH = 44; let y = 70; const rows = {};
  const uc = (id, l) => { rows[id] = y; b += ellipse(UX, y, UW, UH) + text(UX, y, l, { fs: 14 }); y += 58; };
  uc("pa", ["Create and suspend company workspaces"]);
  y += 14; uc("ad1", ["Set roles, Jira, AI model, units"]); uc("ad2", ["Invite people, set access, read activity log"]);
  y += 14; uc("ld1", ["Manage people, roles and skills"]); uc("ld2", ["Create project, choose its team"]); uc("ld3", ["Add or upload requirements document"]); uc("ld4", ["Extract tasks"]); uc("ld5", ["Auto-assign and move tasks"]); uc("ld6", ["Send or update tickets in Jira"]);
  y += 14; uc("mb", ["Update progress on own tasks"]);
  y += 54; uc("vw1", ["View board, sprint plan and own tasks"]); uc("vw2", ["Sign up, sign in, switch company"]);
  const H = y + 10;
  b += `<rect x="440" y="38" width="400" height="${H - 38}" rx="6" fill="none" stroke="#999"/>` + text(640, 24, ["Taskloom"], { bold: true, fs: 16 });
  const actor = (x, yy, l) => { b += `<circle cx="${x}" cy="${yy - 30}" r="9" fill="#fff" stroke="#111" stroke-width="1.6"/><path d="M${x},${yy - 21} v22 M${x - 16},${yy - 12} h32 M${x},${yy + 1} l-13,20 M${x},${yy + 1} l13,20" stroke="#111" stroke-width="1.6" fill="none"/>` + text(x, yy + 36, [l], { bold: true, fs: 14.5 }); };
  const ay = { pa: rows.pa, ad: (rows.ad1 + rows.ad2) / 2, ld: (rows.ld1 + rows.ld6) / 2, mb: rows.mb, vw: (rows.vw1 + rows.vw2) / 2 };
  actor(90, ay.pa, "Platform admin"); actor(90, ay.ad, "Admin"); actor(90, ay.ld, "Lead"); actor(90, ay.mb, "Member"); actor(90, ay.vw, "Viewer");
  const link = (a, id) => (b += `<line x1="112" y1="${ay[a] - 5}" x2="${UX - UW / 2}" y2="${rows[id]}" stroke="#111" stroke-width="1.2"/>`);
  link("pa", "pa"); ["ad1", "ad2"].forEach((i) => link("ad", i)); ["ld1", "ld2", "ld3", "ld4", "ld5", "ld6"].forEach((i) => link("ld", i)); link("mb", "mb"); ["vw1", "vw2"].forEach((i) => link("vw", i));
  // role hierarchy: Admin > Lead > Member > Viewer (hollow triangle points at the role being extended)
  const gen = (fromY, toY) => { b += `<line x1="90" y1="${fromY}" x2="90" y2="${toY - 12}" stroke="#111" stroke-width="1.5"/><polygon points="90,${toY} 83,${toY - 12} 97,${toY - 12}" fill="#fff" stroke="#111" stroke-width="1.5"/>`; };
  gen(ay.ad + 52, ay.ld - 50); gen(ay.ld + 52, ay.mb - 50); gen(ay.mb + 52, ay.vw - 50);
  b += text(38, 12, [""], {});
  b += text(90, H + 28, ["A hollow arrow means the role above also has everything the role it points to can do"], { fs: 12.5, italic: true, fill: GRAY, anchor: "start" });
  b += rect(1010, rows.ld4, 150, 56, { fill: "#f3f4f6", dash: true }) + text(1010, rows.ld4, ["Local AI model"], { fs: 14.5 }) + `<line x1="${UX + UW / 2}" y1="${rows.ld4}" x2="935" y2="${rows.ld4}" stroke="#111" stroke-width="1.2"/>`;
  b += rect(1010, rows.ld6, 150, 56, { fill: "#f3f4f6", dash: true }) + text(1010, rows.ld6, ["Jira Cloud"], { fs: 14.5 }) + `<line x1="${UX + UW / 2}" y1="${rows.ld6}" x2="935" y2="${rows.ld6}" stroke="#111" stroke-width="1.2"/>`;
  D["dia-usecase"] = svg(1120, H + 50, b); })();

// ---------- context diagram (DFD level 0)
(() => { let b = ""; const ent = (x, y, l) => (b += rect(x, y, 230, 70) + text(x, y, l, { fs: 14.5 }));
  ent(200, 60, ["Company users", "Admin, Lead, Member, Viewer"]); ent(640, 60, ["Platform admin"]); ent(200, 520, ["Local AI model"]); ent(640, 520, ["Jira Cloud"]);
  b += `<circle cx="420" cy="290" r="95" fill="#f3f4f6" stroke="#111" stroke-width="2.4"/>` + text(420, 290, ["Taskloom", "system"], { bold: true, fs: 18 });
  b += arrow([[170, 95], [370, 210]]) + text(215, 168, ["documents, team choices,", "edits, approvals"], { fs: 12, italic: true, fill: GRAY, anchor: "start" });
  b += arrow([[270, 95], [395, 200]], {}) ;
  b += text(330, 130, [""], {});
  b += arrow([[395, 200], [255, 98]], { dash: true }) + text(330, 118, ["board, plans, warnings,", "my tasks"], { fs: 12, italic: true, fill: GRAY, anchor: "start" });
  b += arrow([[610, 95], [470, 215]]) + text(560, 150, ["create or suspend", "a workspace"], { fs: 12, italic: true, fill: GRAY, anchor: "start" });
  b += arrow([[200, 485], [360, 365]]) + text(150, 410, ["document text,", "company roles"], { fs: 12, italic: true, fill: GRAY, anchor: "start" });
  b += arrow([[275, 485], [395, 378]], { dash: true }) + text(300, 450, ["tasks"], { fs: 12, italic: true, fill: GRAY, anchor: "start" });
  b += arrow([[640, 485], [480, 365]]) + text(560, 420, ["tickets, assignees,", "links"], { fs: 12, italic: true, fill: GRAY, anchor: "start" });
  b += arrow([[585, 485], [450, 382]], { dash: true }) + text(500, 460, ["keys, accounts"], { fs: 12, italic: true, fill: GRAY, anchor: "start" });
  D["dia-dfd0"] = svg(860, 580, b); })();

const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox"] });
for (const [name, s] of Object.entries(D)) {
  const page = await browser.newPage(); await page.setViewport({ width: 1600, height: 1200, deviceScaleFactor: 2 });
  await page.setContent(`<body style="margin:0;background:#fff"><div id="w" style="display:inline-block">${s}</div></body>`);
  await (await page.$("#w")).screenshot({ path: `${OUT}/${name}.png` }); console.log("saved", name); await page.close();
}
await browser.close();
