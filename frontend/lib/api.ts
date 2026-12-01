// Typed client for the Taskloom API. Adds the login token and the active workspace to every call.

export const API = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000";

const TOKEN_KEY = "taskloom.token";
const WS_KEY = "taskloom.workspace";

export const session = {
  get token() {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  set token(v: string | null) {
    try { if (v) localStorage.setItem(TOKEN_KEY, v); else localStorage.removeItem(TOKEN_KEY); } catch { /* storage blocked */ }
  },
  get workspace() {
    try { return localStorage.getItem(WS_KEY); } catch { return null; }
  },
  set workspace(v: string | null) {
    try { if (v) localStorage.setItem(WS_KEY, v); else localStorage.removeItem(WS_KEY); } catch { /* storage blocked */ }
  },
};

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown; form?: FormData } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (session.token) headers.Authorization = `Bearer ${session.token}`;
  if (session.workspace) headers["X-Workspace"] = session.workspace;
  let body: BodyInit | undefined;
  if (init.form) body = init.form;
  else if (init.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.json);
  }
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, { ...init, headers: { ...headers, ...(init.headers as object) }, body });
  } catch {
    throw new ApiError(0, "Can't reach the server. Is the backend running?");
  }
  if (res.status === 401 && session.token && !path.startsWith("/api/auth/login")) {
    // The login expired or was revoked: clear it and go to sign-in instead of showing a confusing error.
    session.token = null;
    session.workspace = null;
    // A full page load is intentional here: it resets every in-memory piece of state.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) window.location.href = "/login?expired=1";
  }
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const j = await res.json();
      detail = typeof j.detail === "string" ? j.detail : Array.isArray(j.detail) ? j.detail.map((d: { msg: string }) => d.msg).join("; ") : detail;
    } catch { /* not JSON */ }
    throw new ApiError(res.status, detail);
  }
  return res.json() as Promise<T>;
}

/* ---------- types ---------- */
export type AccessRole = "viewer" | "member" | "lead" | "admin";
export interface WorkspaceRef { workspace_id: number; workspace_name: string; role: AccessRole; suspended: boolean }
export interface User { id: number; name: string; email: string; is_superadmin: boolean }
export interface SessionInfo { user: User; workspaces: WorkspaceRef[]; token?: string }

export interface Settings {
  name: string; roles: string[]; days_per_point: number; sprint_days: number; my_role: AccessRole;
  size_labels: Record<string, string>;
  jira_status: JiraStatus;
  ai?: { mode: "rules" | "llm" | "mock"; base_url: string; model: string };
  jira?: { base_url: string; email: string; project_key: string; token_set: boolean };
}

export interface JiraStatus { connected: boolean; project_key: string | null; base_url: string | null }

export interface Person {
  id: number; name: string; email: string | null; role: string; skills: string[];
  capacity_days: number; jira_linked: boolean; has_login: boolean;
}

export interface ProjectSummary {
  id: number; name: string; description: string; team_size: number; prd_count: number;
  task_count: number; assigned_count: number; synced_count: number;
}
export interface ProjectDetail extends ProjectSummary {
  team: { member_id: number; share: number; name: string; role: string }[];
  prds: { id: number; title: string; n_tasks: number; n_assigned: number; n_synced: number; synced: boolean }[];
}

export interface Card {
  key: string; prd_id: number; prd_title: string; task_id: string; title: string; description: string;
  acceptance_criteria: string[]; type: string; priority: string; size: string; days: number;
  status: "todo" | "doing" | "done"; dependencies: string[]; reason: string; jira_key: string | null;
  jira_url: string | null; jira_stale: boolean; eligible_member_ids: string[];
}
export interface Column {
  member_id: string; name: string; role: string; skills: string[]; share: number;
  capacity_days: number; used_days: number; percent: number; tasks: Card[];
}
export interface Board {
  project: { id: number; name: string };
  members: Column[]; unassigned: Card[];
  warnings: { kind: string; role?: string; text: string }[];
  totals: { tasks: number; unassigned: number; prds: number; days: number };
  insight: string | null;
  jira: JiraStatus;
  me_member_ids: string[];
}

export interface PlanTask { key: string; title: string; prd_title: string; days: number; type: string; member?: string }
export interface Plan {
  ok: boolean; problems: unknown;
  critical_path: { tasks: PlanTask[]; days: number } | null;
  sprints: { sprint: number; days: number; tasks: PlanTask[] }[];
  unscheduled: PlanTask[]; sprint_days?: number;
}

export interface PrdDetail {
  id: number; project_id: number; title: string; content: string; approved: boolean;
  tasks: { id: string; title: string; description: string; type: string; priority: string; estimated_effort: string; status: string; dependencies: string[]; acceptance_criteria: string[]; assignee_id: string | null; reason: string }[];
}

export interface MyTask {
  prd_id: number; task_id: string; title: string; description: string; acceptance_criteria: string[];
  status: "todo" | "doing" | "done"; type: string; priority: string; size: string; days: number;
  project: string; prd_title: string; jira_key: string | null; jira_url: string | null;
}

export interface AccessInfo {
  users: { user_id: number; name: string; email: string; role: AccessRole }[];
  invites: { token: string; email: string; role: AccessRole }[];
}
export interface AuditEntry { id: number; user: string; action: string; detail: string; at: string }
export interface PlatformWorkspace { id: number; name: string; suspended: boolean; created_at: string; users: number; people: number; projects: number; prds: number }
