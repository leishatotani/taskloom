const fs = require("fs");
const L = require("./lib");
const { D, FONT, S, reset, P, H1, H2, H3, FRONT, bullets, numbered, code, tbl, tocParas, lofParas, lotParas, center, runs } = L;
const { Document, Packer, Paragraph, TextRun, AlignmentType, Footer, PageNumber, NumberFormat, TabStopType, LevelFormat, Table, TableRow, TableCell, WidthType, BorderStyle, HeadingLevel, SectionType } = D;
const { ch1, ch2 } = require("./ch12"); const { ch3a } = require("./ch3a"); const { ch3b, ch4 } = require("./ch3b");

const TITLE = "Taskloom: A Smart PRD-Based Task Planning and Allocation System";
const ACCESSED = "(accessed Dec. 1, 2026)";
const REFS = {
  jira: `Atlassian, "Rovo AI features in Jira," Atlassian Support. [Online]. Available: https://support.atlassian.com/organization-administration/docs/atlassian-intelligence-features-in-jira-software ${ACCESSED}`,
  linear: `Linear, "Triage Intelligence," Linear Docs. [Online]. Available: https://linear.app/docs/triage-intelligence ${ACCESSED}`,
  clickup: `ClickUp, "Manage Docs with Brain AI," ClickUp Help Center. [Online]. Available: https://help.clickup.com/hc/en-us/articles/25033706599191-Manage-Docs-with-Brain-AI ${ACCESSED}`,
  asana: `Asana, "Inside Asana's AI Studio: Transforming teams with smart, automated workflows," Asana. [Online]. Available: https://asana.com/inside-asana/introducing-ai-studio ${ACCESSED}`,
  brown: `T. B. Brown et al., "Language models are few-shot learners," in Proc. Adv. Neural Inf. Process. Syst. (NeurIPS), vol. 33, 2020, pp. 1877–1901.`,
  llama3: `A. Dubey et al., "The Llama 3 herd of models," arXiv:2407.21783, 2024.`,
  qwen: `Qwen Team, "Qwen2.5 technical report," arXiv:2412.15115, 2024.`,
  lucassen: `G. Lucassen, M. Robeer, F. Dalpiaz, J. M. E. M. van der Werf, and S. Brinkkemper, "Extracting conceptual models from user stories with Visual Narrator," Requirements Eng., vol. 22, no. 3, pp. 339–358, 2017.`,
  graham: `R. L. Graham, "Bounds on multiprocessing timing anomalies," SIAM J. Appl. Math., vol. 17, no. 2, pp. 416–429, 1969.`,
  kuhn: `H. W. Kuhn, "The Hungarian method for the assignment problem," Naval Res. Logistics Quart., vol. 2, nos. 1–2, pp. 83–97, 1955.`,
  rossi: `F. Rossi, P. van Beek, and T. Walsh, Eds., Handbook of Constraint Programming. Amsterdam, The Netherlands: Elsevier, 2006.`,
  ortools: `L. Perron and V. Furnon, "OR-Tools," Google. [Online]. Available: https://developers.google.com/optimization ${ACCESSED}`,
  alba: `E. Alba and J. F. Chicano, "Software project management with GAs," Inf. Sci., vol. 177, no. 11, pp. 2380–2401, 2007.`,
  anvik: `J. Anvik, L. Hiew, and G. C. Murphy, "Who should fix this bug?" in Proc. 28th Int. Conf. Softw. Eng. (ICSE), Shanghai, China, 2006, pp. 361–370.`,
  kahn: `A. B. Kahn, "Topological sorting of large networks," Commun. ACM, vol. 5, no. 11, pp. 558–562, 1962.`,
  kelley: `J. E. Kelley, Jr. and M. R. Walker, "Critical-path planning and scheduling," in Proc. Eastern Joint Comput. Conf., 1959, pp. 160–173.`,
  cohn: `M. Cohn, Agile Estimating and Planning. Upper Saddle River, NJ, USA: Prentice Hall, 2005.`,
  jaccard: `P. Jaccard, "Étude comparative de la distribution florale dans une portion des Alpes et du Jura," Bull. Soc. Vaudoise Sci. Nat., vol. 37, pp. 547–579, 1901.`,
  fielding: `R. T. Fielding, "Architectural styles and the design of network-based software architectures," Ph.D. dissertation, Dept. Inf. Comput. Sci., Univ. California, Irvine, CA, USA, 2000.`,
  scrypt: `C. Percival and S. Josefsson, "The scrypt password-based key derivation function," Internet Eng. Task Force, RFC 7914, Aug. 2016.`,
  fastapi: `S. Ramírez, "FastAPI documentation." [Online]. Available: https://fastapi.tiangolo.com ${ACCESSED}`,
  nextjs: `Vercel, "Next.js documentation." [Online]. Available: https://nextjs.org/docs ${ACCESSED}`,
  ollama: `Ollama, "Ollama: Run large language models locally." [Online]. Available: https://ollama.com ${ACCESSED}`,
  pydantic: `Pydantic Services, "Pydantic documentation." [Online]. Available: https://docs.pydantic.dev ${ACCESSED}`,
  jirarest: `Atlassian, "The Jira Cloud platform REST API (v3)," Atlassian Developer. [Online]. Available: https://developer.atlassian.com/cloud/jira/platform/rest/v3/ ${ACCESSED}`,
  adf: `Atlassian, "Atlassian Document Format," Atlassian Developer. [Online]. Available: https://developer.atlassian.com/cloud/jira/platform/apis/document/structure/ ${ACCESSED}`,
  sdg: `United Nations, "Transforming our world: The 2030 Agenda for Sustainable Development," U.N. General Assembly, Resolution A/RES/70/1, 2015.`,
};

// ---------------------------------------------------------------- appendices and references
const appendix = () => { L.setChapter("A"); return [
  H1("Appendix"),
  H2("Appendix A: Web Service Endpoints"),
  P("The back end offers 41 endpoints, grouped below. Every endpoint except health, sign-up, sign-in and invitation lookup needs a login token, and the chosen company travels in the «X-Workspace» header."),
  ...tbl("tab-api", "Endpoint groups",
    ["Group", "Examples", "Minimum role"],
    [
      ["Sign-in and invitations", "POST /api/auth/signup, /login, /accept-invite; GET /api/auth/me, /invite/{token}", "Public / signed in"],
      ["Platform", "GET and POST /api/platform/workspaces; PUT /api/platform/workspaces/{id}", "Platform admin"],
      ["Settings", "GET and PUT /api/settings; POST /api/settings/jira/test, /ai/test; GET /api/audit", "Any (read) / Admin"],
      ["Access", "GET /api/access; POST /api/access/invite; PUT and DELETE /api/access/{user}", "Admin"],
      ["People", "GET and POST /api/team; PUT and DELETE /api/team/{id}; POST /api/team/sync-jira", "Any / Lead / Admin"],
      ["Projects", "GET and POST /api/projects; GET, PUT, DELETE /api/projects/{id}", "Any / Lead / Admin"],
      ["Documents", "POST /api/projects/{id}/prds and /prds/upload; GET, PUT, DELETE /api/prds/{id}; POST /api/prds/{id}/extract", "Lead"],
      ["Board and planning", "GET /api/projects/{id}/board and /plan; POST /auto-assign and /sync-jira; PUT /assign", "Any / Lead"],
      ["Progress", "PUT /api/prds/{id}/tasks/{task}/status; GET /api/me/tasks", "Member"],
      ["Health", "GET /health", "Public"],
    ], [2000, 5300, 1726], { size: 19 }),
  H2("Appendix B: Instructions Given to the AI Model"),
  P("The model receives the following instruction (shown in outline) together with the PRD text. The list of allowed types is filled in from the company's own roles, and the answer must follow a fixed JSON format."),
  ...code([
    "You are a senior tech lead. Convert the PRD into a complete list of",
    "concrete, independently-assignable engineering tasks.",
    "Rules:",
    "- Every task must be actionable within one sprint and grounded in the PRD.",
    "- Tag each task's type as exactly one of: <the company's roles>.",
    "- Split a requirement into several tasks when it spans layers.",
    "- Fill dependencies with the ids of prerequisite tasks.",
    "- Give a size (XS, S, M, L, XL) and a priority (Low, Medium, High, Critical).",
    "- Every task needs at least one acceptance criterion.",
    "- Return ONLY JSON matching the provided schema.",
  ]),
  P("Each task in the answer has these fields: id, title, description, type, priority, estimated_effort, dependencies, acceptance_criteria and an optional source_requirement."),
  H2("Appendix C: Running the System"),
  ...code([
    "docker compose up --build",
    "docker compose exec backend python scripts/seed_demo.py     (optional demo company)",
    "open http://localhost:3000",
    "",
    "cd backend && python -m pytest --cov=app                    (72 tests)",
    "python backend/scripts/benchmark_allocators.py 200          (optimizer benchmark)",
    "python backend/scripts/benchmark_learning.py                (learning simulation)",
    "python backend/scripts/evaluate_extraction.py rules qwen2.5:3b llama3.2:3b",
    "node e2e/full_flow.mjs ; node e2e/deep_audit.mjs ; node e2e/invite_flow.mjs",
  ]),
  P("Data and settings of each company, including the encrypted Jira key, live in the database. Change the demonstration secret and platform-administrator password in «docker-compose.yml» before any real use."),
  H2("Appendix D: Pilot Study Protocol (not yet run)"),
  P("This protocol is ready for use with three to five team leads or students who have planned a software project. Results must be recorded from the real sessions; none are reported in this document."),
  ...numbered([
    "Give each participant the same two short PRDs and a team of five people with roles and free days.",
    "**Manual condition:** the participant writes tasks and assigns them in a spreadsheet; record the minutes taken.",
    "**Tool condition:** the participant pastes the PRD into Taskloom, reviews the plan and presses send; record the minutes taken and the number of assignments changed.",
    "Compute the gap between the busiest and least busy person for both results.",
    "Questionnaire (1 to 5): the tasks were accurate; the suggested split was fair; I would use this with my team. One free-text question: what was wrong or missing?",
  ], "num4"),
];};

const references = () => [
  H1("References"),
  ...S.cites.map((k, i) => new Paragraph({ spacing: { line: 300, after: 100 }, indent: { left: 540, hanging: 540 }, alignment: AlignmentType.LEFT,
    children: [new TextRun({ text: `[${i + 1}]\t`, font: FONT, size: 22 }), ...runs(REFS[k], { size: 22 })], tabStops: [{ type: TabStopType.LEFT, position: 540 }] })),
];

// ---------------------------------------------------------------- front matter
const NB = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" }; const NBS = { top: NB, bottom: NB, left: NB, right: NB };
const nameCell = (t, w, al) => new TableCell({ borders: NBS, width: { size: w, type: WidthType.DXA }, children: [new Paragraph({ alignment: al, spacing: { after: 40, line: 340 }, children: [new TextRun({ text: t, font: FONT, size: 26 })] })] });
const nameRow = (n, id) => new Table({ width: { size: 4600, type: WidthType.DXA }, columnWidths: [2900, 1700], alignment: AlignmentType.CENTER, rows: [new TableRow({ children: [nameCell(n, 2900, AlignmentType.LEFT), nameCell(id, 1700, AlignmentType.LEFT)] })] });
const titlePage = () => [
  center("uGDX School of Technology", { size: 36, bold: true, after: 600 }),
  center("Project Report on", { size: 28, after: 240 }),
  center(`“${TITLE}”`, { size: 34, bold: true, after: 480, line: 400 }),
  center("Submitted in partial fulfillment of the requirements", { size: 26, after: 0 }),
  center("for the course", { size: 26, after: 240 }),
  center("Course: Design Project Minor (CPT 401)", { size: 26, after: 0 }),
  center("Class: Final Year B. Tech (Semester VII)", { size: 26, after: 360 }),
  center("By", { size: 26, after: 200 }),
  nameRow("Leisha Totani", "2309287"), nameRow("Naren Dey", "2309082"),
  center("Supervisor:", { size: 26, before: 480, after: 0, bold: true }),
  center("Dr Sarika Shekhawat", { size: 26, after: 0 }),
  center("(uGDX School of Technology)", { size: 26, after: 480 }),
  center("AY: 2026-2027", { size: 26, bold: true }),
];
const certPage = () => [
  new Paragraph({ pageBreakBefore: true, alignment: AlignmentType.CENTER, spacing: { after: 240 }, children: [new TextRun({ text: "uGDX School of Technology", font: FONT, size: 32, bold: true })] }),
  center("CERTIFICATE", { size: 32, bold: true, after: 360 }),
  P(`This is to certify that the project entitled “${TITLE}” is a bonafide work of`, { align: AlignmentType.LEFT }),
  nameRow("Leisha Totani", "2309287"), nameRow("Naren Dey", "2309082"),
  P("submitted in partial fulfilment of the requirement for the course “Design Project Minor” of Final Year of Bachelor degree in Technology (CS, AI & ML) during academic year 2026-27.", { align: AlignmentType.LEFT, spacing: { before: 240 } }),
  new Paragraph({ spacing: { before: 1800 }, tabStops: [{ type: TabStopType.RIGHT, position: 9026 }], children: [new TextRun({ text: "Supervisor/Guide\tExaminer", font: FONT, size: 26 })] }),
  new Paragraph({ tabStops: [{ type: TabStopType.RIGHT, position: 9026 }], children: [new TextRun({ text: "(Dr Sarika Shekhawat)\t", font: FONT, size: 26 })] }),
];
const ack = () => [
  FRONT("Acknowledgement"),
  P("We thank our mentor, **Dr Sarika Shekhawat**, for guiding this project from the first idea to the final system, and for the regular reviews that kept us honest about what was finished and what was not."),
  P("We thank the faculty and the panel of **uGDX School of Technology** for their feedback at the mid-term evaluation. The remark that the midterm version was too simple for the credits of this course is the reason this project grew from a single-team demonstration into a multi-company product with a planner, security and a full evaluation."),
  P("We also thank the developers of the open-source tools we rely on, in particular FastAPI, Next.js, Google OR-Tools, Ollama and the open language models we compared, and Atlassian for the Jira Cloud interface used in our tests."),
  P("Finally, we thank our classmates and families for their patience and encouragement."),
  P("Leisha Totani (2309287)\nNaren Dey (2309082)".split("\n")[0], { align: AlignmentType.RIGHT, spacing: { before: 360, after: 0 } }),
  P("Naren Dey (2309082)", { align: AlignmentType.RIGHT }),
];
const abstract = () => [
  FRONT("Abstract"),
  P("A Product Requirements Document (PRD) describes what a new software feature should do. A team lead must read it, split it into tasks, decide who should do each task, and enter everything into a tracker such as Jira. Done by hand this is slow, tends to overload some people and leave others idle, and is hard to repeat across many PRDs. Existing tools add artificial intelligence to single steps, usually in the vendor's cloud, which is not allowed for confidential documents."),
  P("This project presents **Taskloom**, a web application that turns a PRD into a fair, approved plan and real Jira tickets. A small language model that runs on the user's own machine reads the document and produces tasks in a checked format. A constraint solver (Google OR-Tools CP-SAT) then shares the tasks among the people chosen for the project, respecting each person's role, skills and free days and making the busiest person's load as small as possible. Dependencies are checked, the longest chain of work is found, and tasks are laid out in sprints. The lead reviews the plan on a drag-and-drop board, the system learns from the lead's corrections, and on approval creates assigned, linked tickets in Jira, safely and without duplicates. The product serves many companies, each with its own workspace, configurable roles, four access roles, encrypted Jira keys and an activity log, and a separate platform administrator."),
  P("We measured each part against simpler alternatives. On 200 generated teams the optimizer produced a 28 percent smaller gap between the busiest and least busy person than the midterm greedy method and never exceeded anyone's free days. On 12 labelled documents, all four local models found more of the expected tasks than a keyword reader (0.90 to 0.96 against 0.79); the 3-billion-parameter qwen2.5 model gave the best balance of accuracy and speed. In simulation, learning from corrections doubled agreement with the lead without reducing fairness. The system was verified with 72 automated tests, 87 real-browser checks and live runs against a real Jira site, which together found and fixed twelve real problems. A study with real users is not yet done and is prepared as future work."),
  P("**Keywords:** requirements document, task planning, workload balancing, constraint programming, local language model, Jira, human in the loop.", { align: AlignmentType.LEFT }),
];
const abbr = () => [
  FRONT("Abbreviations, Notation and Nomenclature"),
  ...tbl("tab-abbr", "Abbreviations",
    ["Short form", "Meaning"],
    [["AI", "Artificial intelligence"], ["ADF", "Atlassian Document Format (Jira's text format)"], ["API", "Application programming interface"], ["CI", "Continuous integration (automatic tests on every change)"], ["CP-SAT", "Constraint-programming satisfiability solver in OR-Tools"], ["DFD", "Data flow diagram"], ["ER", "Entity-relationship"], ["GUI", "Graphical user interface"], ["HTTPS", "Secure hypertext transfer protocol"], ["IEEE", "Institute of Electrical and Electronics Engineers"], ["JSON", "JavaScript Object Notation (a data format)"], ["LLM", "Large language model"], ["LPT", "Longest Processing Time rule"], ["PDF", "Portable document format"], ["PRD", "Product Requirements Document"], ["REST", "Representational state transfer (web interface style)"], ["SDG", "Sustainable Development Goal"], ["SLM", "Small language model"], ["SQL", "Structured query language"]],
    [2200, 6826], { size: 21, nocap: true }),
  ...tbl("tab-nomen", "Terms used in this report",
    ["Term", "Meaning"],
    [
      ["Workspace", "One company's private space: its people, projects, documents, settings and activity log"],
      ["Person", "Someone work can be assigned to; has a role, skills and free days; may or may not have a login"],
      ["Project team", "The people chosen for one project, each with a share of their time"],
      ["Task", "One small job extracted from a PRD, with a type, size, priority, dependencies and a note on when it is done"],
      ["Size and points", "XS, S, M, L, XL are worth 1, 2, 3, 5 and 8 points; a company setting turns points into days (default half a day per point)"],
      ["Free days", "A person's working days per sprint, multiplied by their share on the project"],
      ["Spread", "The load of the busiest person minus the load of the least busy person (lower is fairer)"],
      ["Board", "The screen with one column per person and a column for tasks nobody owns yet"],
      ["Critical path", "The longest chain of tasks that must happen one after another"],
    ], [2200, 6826], { size: 21, nocap: true }),
];

// ---------------------------------------------------------------- assemble
const NUM = (ref) => ({ reference: ref, levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] });
const footer = () => new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 22 })] })] });
const PAGE = { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } };

const bodyBuild = () => { reset(); return [...ch1(), ...ch2(), ...ch3a(), ...ch3b(), ...ch4(), ...appendix()]; };
bodyBuild(); // pass 1: learn figure and table numbers
const body = bodyBuild(); // pass 2: resolve cross-references
const refs = references();
const frontAfterBody = () => {
  const lofHead = FRONT("List of Figures");
  const lotHead = new Paragraph({ heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER, spacing: { before: 480, after: 240 }, keepNext: true, children: [new TextRun({ text: "List of Tables", bold: true, size: 32, font: FONT })] });
  S.toc.push({ level: 1, text: "List of Tables" });
  return [lofHead, ...lofParas(), lotHead, ...lotParas()];
};
// the contents entries must include the body headings, so build the lists after the body
const tocEntriesBefore = S.toc.slice();
S.toc = [{ level: 1, text: "Acknowledgement" }, { level: 1, text: "Abstract" }, { level: 1, text: "List of Figures" }, { level: 1, text: "List of Tables" }, { level: 1, text: "Abbreviations, Notation and Nomenclature" }, ...tocEntriesBefore];
const tocSection = [FRONT("Table of Contents", false), ...tocParas()];
const lists = (() => { const lofHead = FRONT("List of Figures", false); const lotHead = new Paragraph({ heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER, spacing: { before: 480, after: 240 }, keepNext: true, children: [new TextRun({ text: "List of Tables", bold: true, size: 32, font: FONT })] }); return [lofHead, ...lofParas(), lotHead, ...lotParas()]; })();

const doc = new Document({
  creator: "Leisha Totani and Naren Dey", title: TITLE, description: "Design Project (Minor) report",
  styles: {
    default: { document: { run: { font: FONT, size: 24 } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 32, bold: true, font: FONT, color: "000000" }, paragraph: { spacing: { before: 0, after: 240 }, outlineLevel: 0, keepNext: true } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 28, bold: true, font: FONT, color: "000000" }, paragraph: { spacing: { before: 280, after: 120 }, outlineLevel: 1, keepNext: true } },
      { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 24, bold: true, font: FONT, color: "000000" }, paragraph: { spacing: { before: 200, after: 100 }, outlineLevel: 2, keepNext: true } },
    ],
  },
  numbering: { config: [
    { reference: "bul", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
    NUM("num1"), NUM("num2"), NUM("num3"), NUM("num4"),
  ] },
  sections: [
    { properties: { page: PAGE }, children: [...titlePage(), ...certPage()] },
    { properties: { type: SectionType.NEXT_PAGE, page: { ...PAGE, pageNumbers: { start: 1, formatType: NumberFormat.LOWER_ROMAN } } }, footers: { default: footer() }, children: [...ack(), ...abstract(), ...tocSection, ...lists, ...abbr()] },
    { properties: { type: SectionType.NEXT_PAGE, page: { ...PAGE, pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } } }, footers: { default: footer() }, children: [...body, ...refs] },
  ],
});
fs.writeFileSync(__dirname + "/entries.json", JSON.stringify({ toc: S.toc, lof: S.lof, lot: S.lot }));
Packer.toBuffer(doc).then((b) => { fs.writeFileSync(process.argv[2] || "report.docx", b); console.log("wrote", process.argv[2] || "report.docx", "| figures:", Object.keys(S.figNo).length, "tables:", Object.keys(S.tabNo).length, "refs:", S.cites.length); });
