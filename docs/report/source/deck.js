const pptxgen = require("pptxgenjs");
const FIG = process.env.FIG_DIR;
const p = new pptxgen(); p.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 in
p.title = "Taskloom"; p.author = "Leisha Totani, Naren Dey";
const BLACK = "000000", GRAY = "555555", F = "Arial";
const slide = (title) => { const s = p.addSlide(); s.background = { color: "FFFFFF" }; if (title) s.addText(title, { x: 0.6, y: 0.35, w: 12.1, h: 0.8, fontFace: F, fontSize: 34, bold: true, color: BLACK }); s.addShape(p.ShapeType.line, { x: 0.6, y: 1.2, w: 12.1, h: 0, line: { color: BLACK, width: 1.25 } }); return s; };
const bullets = (s, items, o = {}) => s.addText(items.map((t) => ({ text: t, options: { bullet: true, breakLine: true } })), { x: o.x ?? 0.6, y: o.y ?? 1.5, w: o.w ?? 12.1, h: o.h ?? 5.2, fontFace: F, fontSize: o.size ?? 22, color: BLACK, paraSpaceAfter: 12, valign: "top" });
const img = (s, f, x, y, w, h) => s.addImage({ path: `${FIG}/${f}`, x, y, w, h });
const cap = (s, t, x, y, w) => s.addText(t, { x, y, w, h: 0.4, fontFace: F, fontSize: 14, italic: true, color: GRAY, align: "center" });

// 1 title
let s = p.addSlide(); s.background = { color: "FFFFFF" };
s.addText("Taskloom", { x: 0.8, y: 1.6, w: 11.7, h: 1.1, fontFace: F, fontSize: 60, bold: true, color: BLACK });
s.addText("From requirements document to a fair plan and real Jira tickets", { x: 0.8, y: 2.8, w: 11.7, h: 0.8, fontFace: F, fontSize: 28, color: BLACK });
s.addShape(p.ShapeType.line, { x: 0.8, y: 3.9, w: 11.7, h: 0, line: { color: BLACK, width: 1.5 } });
s.addText("Design Project (Minor), CPT 401 · uGDX School of Technology\nLeisha Totani (2309287) · Naren Dey (2309082)\nSupervisor: Dr Sarika Shekhawat", { x: 0.8, y: 4.1, w: 11.7, h: 1.6, fontFace: F, fontSize: 20, color: BLACK });

// 2 problem
s = slide("The problem");
bullets(s, ["A team lead reads a requirements document (PRD), splits it into tasks, and gives each task to a person.", "By hand this is slow, work ends up uneven, and tasks go to the wrong people.", "Many PRDs and a small team make it worse.", "Confidential documents cannot be pasted into cloud AI tools.", "Then every task is typed into Jira by hand."]);

// 3 who + viable
s = slide("Who it is for, and why it is viable");
bullets(s, ["Team leads and managers in teams that use Jira.", "Companies with confidential requirements (the AI runs on their own machine).", "Student and start-up teams: no per-use AI fees.", "Fits existing habits: it writes into Jira, and the lead approves everything.", "Each company gets its own private workspace with roles and settings.", "Honest note: no paying customers yet; viability rests on measured results."], { size: 21 });

// 4 competitors
s = slide("What exists today, and how we differ");
const th = { bold: true, fontFace: F, fontSize: 15, color: BLACK, fill: { color: "E5E7EB" } }, td = { fontFace: F, fontSize: 14, color: BLACK };
const rows = [
  [{ text: "Tool", options: th }, { text: "What its AI does", options: th }, { text: "Plans around free days", options: th }, { text: "AI runs", options: th }],
  [{ text: "Jira (Atlassian AI)", options: td }, { text: "Suggests sub-tasks for a work item", options: td }, { text: "Not described", options: td }, { text: "Vendor cloud", options: td }],
  [{ text: "Linear", options: td }, { text: "Suggests owner, labels, team for new issues", options: td }, { text: "Not described", options: td }, { text: "Vendor cloud", options: td }],
  [{ text: "ClickUp Brain", options: td }, { text: "Makes tasks from a document", options: td }, { text: "Not described", options: td }, { text: "Vendor cloud", options: td }],
  [{ text: "Asana AI Studio", options: td }, { text: "Routes requests with rules", options: td }, { text: "Not described", options: td }, { text: "Vendor cloud", options: td }],
  [{ text: "Taskloom", options: { ...td, bold: true } }, { text: "PRD to tasks, fair split, Jira tickets", options: { ...td, bold: true } }, { text: "Yes (hard limit)", options: { ...td, bold: true } }, { text: "Your own machine", options: { ...td, bold: true } }],
];
s.addTable(rows, { x: 0.6, y: 1.5, w: 12.1, colW: [2.6, 4.7, 2.4, 2.4], border: { type: "solid", color: "777777", pt: 0.75 }, rowH: 0.62 });
s.addText("Based on public documentation read on 1 December 2026. \"Not described\" means we did not find it.", { x: 0.6, y: 6.2, w: 12.1, h: 0.5, fontFace: F, fontSize: 14, italic: true, color: GRAY });

// 5 how it works
s = slide("How it works: four steps");
img(s, "dia-flow-main.png", 0.6, 1.45, 12.1, 4.6);
s.addText("Nothing reaches Jira until a person approves it.", { x: 0.6, y: 6.3, w: 12.1, h: 0.6, fontFace: F, fontSize: 22, bold: true, color: BLACK, align: "center" });

// 6 board screenshot
s = slide("The board: see, drag, approve");
img(s, "flow-08-assigned-board.png", 0.6, 1.4, 8.1, 5.4);
bullets(s, ["One column per person, with days booked.", "Drag a task to change its owner.", "Each task explains why it was given to that person.", "Warnings in plain words when the team cannot cover a task."], { x: 8.9, y: 1.7, w: 4.0, size: 20 });

// 7 algorithm
s = slide("How the fair split works");
bullets(s, ["Each task can go only to someone with the right role, who has free days left.", "First goal: assign as much important work as possible.", "Second goal: make the busiest person's load as small as possible.", "Last: use skills and the lead's past corrections to break ties.", "A free solver (Google OR-Tools) finds the best answer.", "Learning from corrections can never make the plan less fair."], { size: 21 });

// 8 results
s = slide("Results: we measured against simpler methods");
img(s, "chart-allocators.png", 0.6, 1.4, 7.4, 2.47);
img(s, "chart-models.png", 0.6, 4.0, 5.2, 2.3);
img(s, "chart-learning.png", 6.0, 4.0, 4.1, 2.3);
bullets(s, ["200 teams: the gap between busiest and least busy person is 28% smaller than the midterm method; nobody over their limit.", "12 documents: AI models find 90–96% of tasks vs 79% for keywords; qwen2.5 (3B) chosen.", "Learning doubles agreement with the lead (33% to 68%), with no loss of fairness."], { x: 8.2, y: 1.4, w: 4.8, h: 2.7, size: 15 });
s.addText("Generated teams and a simulated lead, not real users.", { x: 10.2, y: 4.3, w: 2.9, h: 1.4, fontFace: F, fontSize: 14, italic: true, color: GRAY });

// 9 jira
s = slide("The Jira flow, with a real Jira site");
img(s, "flow-13-send-to-jira.png", 0.6, 1.45, 6.0, 4.0);
img(s, "flow-14-sent-to-jira.png", 6.8, 1.45, 6.0, 4.0);
bullets(s, ["Settings: paste the Jira address and key once; the key is stored encrypted.", "Press Send: tickets are created with assignee and dependency links. Press again: nothing is duplicated, assignees update."], { y: 5.55, h: 1.6, size: 17 });

// 10 roles security
s = slide("Companies, roles and security");
bullets(s, ["Each company is a separate workspace: it can never see another's data.", "Four roles: Admin (settings), Lead (plans and sends), Member (own tasks), Viewer (read only).", "A platform administrator manages companies but sees no documents.", "Passwords stored as salted hashes; the Jira key is encrypted and never shown again.", "An activity log records who did what."], { size: 21 });

// 11 testing
s = slide("How we know it works");
bullets(s, ["72 automated tests (about 89% of the back end).", "87 real-browser checks, run as every role, all passed.", "Live runs against a real Jira site; reading tickets back found a bug, now fixed.", "Clicking through every screen found 12 real problems; all fixed.", "Still missing: a study with real users (protocol prepared)."], { size: 22 });

// 12 conclusion
s = slide("Conclusion and future work");
bullets(s, ["Taskloom turns a requirements document into a fair, approved plan and real Jira tickets.", "A local AI keeps documents private; a solver shares work fairly; the lead stays in control.", "Next: pilot with real teams, company single sign-on, two-way Jira sync, other trackers."], { size: 22, h: 3.4 });
s.addText("Thank you. Questions?", { x: 0.6, y: 5.3, w: 12.1, h: 1, fontFace: F, fontSize: 36, bold: true, color: BLACK, align: "center" });
p.writeFile({ fileName: process.argv[2] || "deck.pptx" }).then((f) => console.log("wrote", f));
