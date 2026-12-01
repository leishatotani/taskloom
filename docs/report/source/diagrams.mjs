import puppeteer from "puppeteer-core";
const OUT = process.argv[2];
const D = {
"dia-usecase": `flowchart LR
  AD["Admin"]:::actor
  LD["Lead"]:::actor
  MB["Member"]:::actor
  VW["Viewer"]:::actor
  PA["Platform admin"]:::actor
  AI["Local AI model"]:::ext
  JI["Jira Cloud"]:::ext
  subgraph SYS["Taskloom"]
    direction TB
    U1(["Sign up, sign in, switch company"])
    U2(["Set roles, Jira, AI model, units"])
    U3(["Invite people and set their access"])
    U4(["Manage people, roles and skills"])
    U5(["Create project and choose its team"])
    U6(["Add or upload requirements document"])
    U7(["Extract tasks"])
    U8(["Auto-assign and move tasks"])
    U9(["View board and sprint plan"])
    U10(["Update progress on own tasks"])
    U11(["Send or update tickets in Jira"])
    U12(["Create and suspend company workspaces"])
  end
  AD --- U2 & U3 & U4 & U1
  LD --- U4 & U5 & U6 & U7 & U8 & U9 & U11 & U1
  MB --- U10 & U9 & U1
  VW --- U9 & U1
  PA --- U12
  U7 --- AI
  U11 --- JI
  classDef actor fill:#fff,stroke:#111,stroke-width:2px,font-weight:bold
  classDef ext fill:#eee,stroke:#111,stroke-dasharray:4 3`,
"dia-er": `erDiagram
  WORKSPACE ||--o{ MEMBERSHIP : "has logins"
  USER ||--o{ MEMBERSHIP : "belongs to"
  WORKSPACE ||--o{ INVITE : issues
  WORKSPACE ||--o{ PERSON : "has people"
  WORKSPACE ||--o{ PROJECT : owns
  PROJECT ||--o{ PRD : contains
  PROJECT }o--o{ PERSON : "project team"
  PRD ||--o{ TASK : "is split into"
  PERSON ||--o{ TASK : "is assigned"
  WORKSPACE ||--o{ OVERRIDE : "learns from"
  WORKSPACE ||--o{ AUDIT_LOG : records
  USER { int id PK
    string email
    string name
    string password_hash
    bool is_superadmin }
  WORKSPACE { int id PK
    string name
    json settings
    bool suspended }
  MEMBERSHIP { int user_id FK
    int workspace_id FK
    string role }
  INVITE { string token PK
    int workspace_id FK
    string email
    string role
    bool used }
  PERSON { int id PK
    int workspace_id FK
    string name
    string role
    json skills
    float capacity_days
    string jira_account_id
    int user_id }
  PROJECT { int id PK
    int workspace_id FK
    string name
    json team }
  PRD { int id PK
    int project_id FK
    string title
    text content
    json tasks
    json assignments
    json jira }
  TASK { string id
    string title
    string type
    string priority
    string effort
    string status
    json dependencies }
  OVERRIDE { int id PK
    int workspace_id FK
    text task_text
    string person_id }
  AUDIT_LOG { int id PK
    int workspace_id FK
    string user_name
    string action
    text detail }`,
"dia-dfd0": `flowchart LR
  U["Company users<br/>(Admin, Lead, Member, Viewer)"]:::ent
  P["Platform admin"]:::ent
  AIM["Local AI model"]:::ent
  JR["Jira Cloud"]:::ent
  SYS(("Taskloom<br/>system")):::proc
  U -- "documents, team choices, edits, approvals" --> SYS
  SYS -- "board, plans, warnings, my tasks" --> U
  P -- "create or suspend workspace" --> SYS
  SYS -- "workspace counts" --> P
  SYS -- "document text and role list" --> AIM
  AIM -- "tasks as structured data" --> SYS
  SYS -- "tickets, assignees, links" --> JR
  JR -- "ticket keys, project list, accounts" --> SYS
  classDef ent fill:#fff,stroke:#111,stroke-width:2px
  classDef proc fill:#f3f4f6,stroke:#111,stroke-width:3px`,
"dia-dfd1": `flowchart TB
  U["Company users"]:::ent
  P["Platform admin"]:::ent
  AIM["Local AI model"]:::ent
  JR["Jira Cloud"]:::ent
  P1(("1.0<br/>Sign in and<br/>check access")):::proc
  P2(("2.0<br/>Manage company,<br/>people, projects")):::proc
  P3(("3.0<br/>Extract<br/>tasks")):::proc
  P4(("4.0<br/>Assign and<br/>plan sprints")):::proc
  P5(("5.0<br/>Sync with<br/>Jira")):::proc
  P6(("6.0<br/>Record<br/>activity")):::proc
  D1[("D1 Users, workspaces,<br/>access, invites")]:::store
  D2[("D2 People, projects,<br/>settings")]:::store
  D3[("D3 Documents, tasks,<br/>assignments")]:::store
  D4[("D4 Learned corrections<br/>and activity log")]:::store
  U -- "email, password" --> P1
  P -- "company requests" --> P1
  P1 <--> D1
  P1 -- "who, role, company" --> P2
  U -- "people, teams, settings" --> P2
  P2 <--> D2
  U -- "document" --> P3
  P3 <--> D3
  P3 -- "text, roles" --> AIM
  AIM -- "tasks" --> P3
  D2 --> P4
  D3 <--> P4
  U -- "moves, auto-assign" --> P4
  P4 -- "corrections" --> D4
  D4 --> P4
  D3 --> P5
  P5 -- "tickets, assignees, links" --> JR
  JR -- "keys" --> P5
  P5 --> D3
  P2 --> P6
  P4 --> P6
  P5 --> P6
  P6 --> D4
  P4 -- "board, plan, warnings" --> U
  classDef ent fill:#fff,stroke:#111,stroke-width:2px
  classDef proc fill:#f3f4f6,stroke:#111,stroke-width:2px
  classDef store fill:#fff,stroke:#111,stroke-dasharray:4 3`,
"dia-arch": `flowchart LR
  subgraph B["Browser"]
    UI["Next.js and React screens<br/>Landing, Sign in, Projects, Board,<br/>Plan, People, Settings, Platform"]
  end
  subgraph S["Backend (Python, FastAPI)"]
    direction TB
    API["main.py<br/>endpoints"]
    DEP["deps.py<br/>who are you, what may you do"]
    LOG["logic.py<br/>board, auto-assign, Jira sync"]
    OPT["optimizer.py<br/>planning.py, learning.py"]
    EXT["slm.py, extraction.py<br/>read documents"]
    JC["jira_client.py"]
    ST["store.py"]
    SEC["security.py<br/>hashing, tokens, encryption"]
  end
  DB[("SQLite or PostgreSQL")]
  AI["Ollama or LM Studio<br/>(AI model on your machine)"]
  JIRA["Jira Cloud"]
  UI -- "HTTPS and JSON, login token" --> API
  API --> DEP --> LOG
  LOG --> OPT
  LOG --> EXT
  LOG --> JC
  LOG --> ST
  API --> SEC
  ST --> DB
  EXT -- "OpenAI-compatible API" --> AI
  JC -- "REST v3" --> JIRA`,
"dia-flow-main": `flowchart TD
  A(["Lead opens a project"]) --> B["Add requirements document<br/>(paste text or upload file)"]
  B --> C["Extract tasks<br/>AI reads the document"]
  C --> D{"Tasks look right?"}
  D -- "No" --> E["Edit document text<br/>and extract again"] --> C
  D -- "Yes" --> F["Choose project team<br/>people and share of time"]
  F --> G["Auto-assign<br/>fair split within free days"]
  G --> H{"Any warnings?<br/>missing role or no free days"}
  H -- "Yes" --> I["Add a person, give more time,<br/>or assign by hand"] --> G
  H -- "No" --> J["Review the board<br/>drag tasks to change owners"]
  J --> K["View sprint plan<br/>and longest chain"]
  K --> L{"Approve?"}
  L -- "No" --> J
  L -- "Yes" --> M["Send to Jira<br/>create tickets and links"]
  M --> N(["Tickets appear in Jira<br/>assigned where accounts are linked"])
  N --> O["Later changes: press again,<br/>assignees update, nothing duplicates"]`,
"dia-extract": `flowchart TD
  A["Document text"] --> B{"Longer than<br/>about 3,500 characters?"}
  B -- "Yes" --> C["Split at paragraph breaks<br/>into chunks"]
  B -- "No" --> D["One chunk"]
  C --> E
  D --> E["Ask the AI model<br/>(company's role list,<br/>fixed output format)"]
  E --> F{"Output valid?"}
  F -- "No, up to 2 retries" --> G["Tell the model what was wrong<br/>and ask again"] --> E
  F -- "Yes" --> H["Merge chunks and<br/>remove duplicate titles"]
  H --> I["Repair small mistakes<br/>duplicate ids, missing steps,<br/>loops in dependencies"]
  I --> J["Map task types onto<br/>the company's roles"]
  J --> K(["Tasks saved with sizes,<br/>priorities, dependencies"])`,
"dia-assign": `flowchart TD
  A["Project team<br/>(people, role, skills, free days)"] --> E
  B["Tasks of all documents<br/>in the project"] --> C{"Re-plan everything?"}
  C -- "No" --> D["Keep hand-made assignments<br/>count them as work already carried"] --> E
  C -- "Yes" --> E
  E["Build the puzzle:<br/>yes/no switch for each task and person"] --> F["Hard rules<br/>right role, one owner,<br/>no one over free days"]
  F --> G["Goal 1: assign as much<br/>important work as possible"]
  G --> H["Goal 2: make the busiest<br/>person's load as small as possible"]
  H --> I["Goal 3: tie-breaks<br/>skills and past corrections"]
  I --> J["Solver finds the best answer"]
  J --> K["Write each task's owner<br/>and a plain-words reason"]
  K --> L{"Tasks left over?"}
  L -- "Yes" --> M["Explain why on the board<br/>(missing role or no free days)"]
  L -- "No" --> N(["Board is complete"])
  M --> N`,
"dia-access": `flowchart TD
  A["Request arrives with<br/>login token and company"] --> B{"Token valid<br/>and not expired?"}
  B -- "No" --> X1(["401: please sign in"])
  B -- "Yes" --> C{"Member of that company?"}
  C -- "No" --> X2(["403: not in a workspace"])
  C -- "Yes" --> D{"Company suspended?"}
  D -- "Yes" --> X3(["403: workspace suspended"])
  D -- "No" --> E{"Role high enough<br/>for this action?"}
  E -- "No" --> X4(["403: needs a higher role"])
  E -- "Yes" --> F["Run the action using<br/>only this company's data"]
  F --> G["Write to the activity log"]`,
"dia-sequence": `sequenceDiagram
  autonumber
  actor L as Lead
  participant UI as Browser
  participant API as Backend
  participant AI as AI model
  participant DB as Database
  participant J as Jira
  L->>UI: Add document, press Extract
  UI->>API: POST extract (login token)
  API->>API: Check token, company, role
  API->>AI: Document text and role list
  AI-->>API: Tasks (fixed format)
  API->>API: Validate, repair, map roles
  API->>DB: Save tasks
  API-->>UI: Tasks
  L->>UI: Press Auto-assign
  UI->>API: POST auto-assign
  API->>DB: Read project team and tasks
  API->>API: Solve fair split
  API->>DB: Save owners and reasons
  API-->>UI: Board, warnings, fairness note
  L->>UI: Drag a task, then Send to Jira
  UI->>API: PUT assign, POST sync-jira
  API->>J: Create tickets, set assignees, link tasks
  J-->>API: Ticket keys
  API->>DB: Save keys and owners
  API-->>UI: Board with ticket links`,
"dia-jirasync": `flowchart TD
  A["For each task in the project"] --> B{"Has a Jira ticket<br/>already?"}
  B -- "No" --> C["Create ticket<br/>title, description, labels,<br/>assignee if Jira account linked"]
  B -- "Yes" --> D{"Owner changed since<br/>the ticket was sent?"}
  D -- "Yes" --> E["Update the ticket's assignee"]
  D -- "No" --> F["Skip, already up to date"]
  C --> G
  E --> G
  F --> G["Next task"]
  G --> H["Create 'blocks' links between<br/>tickets of dependent tasks<br/>(only the new ones)"]
  H --> I(["Report: created, updated,<br/>already up to date, errors"])`,
};
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox"] });
const html = (code) => `<!doctype html><html><body style="margin:0;background:#fff"><div id="wrap" style="display:inline-block;padding:18px;background:#fff"><pre class="mermaid">${code.replace(/</g, "&lt;")}</pre></div>
<script src="https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.min.js"></script>
<script>mermaid.initialize({startOnLoad:true,theme:"base",securityLevel:"loose",flowchart:{curve:"basis",htmlLabels:true,useMaxWidth:false,padding:14},sequence:{useMaxWidth:false,actorMargin:50,messageFontSize:14},er:{useMaxWidth:false},
 themeVariables:{fontFamily:"Times New Roman, serif",fontSize:"16px",primaryColor:"#ffffff",primaryTextColor:"#111111",primaryBorderColor:"#111111",lineColor:"#111111",secondaryColor:"#f3f4f6",tertiaryColor:"#ffffff",background:"#ffffff",noteBkgColor:"#f3f4f6",noteTextColor:"#111",actorBkg:"#ffffff",actorBorder:"#111111",actorTextColor:"#111111",signalColor:"#111111",signalTextColor:"#111111",labelBoxBkgColor:"#ffffff",labelBoxBorderColor:"#111111",attributeBackgroundColorOdd:"#ffffff",attributeBackgroundColorEven:"#f3f4f6"}});</script></body></html>`;
for (const [name, code] of Object.entries(D)) {
  const page = await browser.newPage(); await page.setViewport({ width: 1500, height: 900, deviceScaleFactor: 2 });
  await page.setContent(html(code), { waitUntil: "networkidle0" });
  await page.waitForSelector(".mermaid svg", { timeout: 20000 }).catch(() => console.log("no svg for", name));
  await new Promise((r) => setTimeout(r, 600));
  const el = await page.$("#wrap"); await el.screenshot({ path: `${OUT}/${name}.png` }); console.log("saved", name);
  await page.close();
}
await browser.close();
