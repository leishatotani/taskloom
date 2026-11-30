// Typed client for the FastAPI backend (the JSON contract mirrors backend/app/schemas.py).

const API = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000";

export type DevType = "Frontend" | "Backend" | "DevOps";

export interface Developer {
  id: string;
  name: string;
  role: DevType;
  capacity_points: number;
  jira_account_id?: string | null;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  type: DevType;
  priority: "Low" | "Medium" | "High" | "Critical";
  estimated_effort: "XS" | "S" | "M" | "L" | "XL";
  dependencies: string[];
  acceptance_criteria: string[];
  source_requirement?: string | null;
}

export interface AssignmentView {
  task_id: string;
  developer_id: string | null;
  developer_name: string | null;
}

export interface DevLoad {
  developer_id: string;
  name: string;
  role: DevType;
  assigned_points: number;
  task_count: number;
}

export interface JiraResult {
  task_id: string;
  key: string | null;
  id: string | null;
  assignee: string | null;
  assigned_in_jira?: boolean;
  error: string | null;
}

export interface PRDView {
  id: number;
  title: string;
  approved: boolean;
  developers: Developer[];
  tasks: Task[];
  assignments: AssignmentView[];
  loads: DevLoad[];
  stats: Record<string, number>;
  unassigned_task_ids: string[];
  jira: JiraResult[];
  method?: Method;
}

export type Method = "optimal" | "greedy" | "round_robin" | "random";

export interface CompareRow {
  method: Method;
  spread: number;
  max_load: number;
  stdev: number;
  over_capacity: number;
  unassigned: number;
}

export interface Plan {
  dependencies: {
    ok: boolean;
    unknown: { task_id: string; missing: string }[];
    self_dependencies: string[];
    cycles: string[][];
  };
  critical_path: { path: string[]; points: number } | null;
  schedule: {
    n_sprints: number;
    unscheduled: string[];
    sprints: { sprint: number; points: number; tasks: { task_id: string; developer_id: string; points: number }[] }[];
  } | null;
}

export interface PrdSummary {
  id: number;
  title: string;
  n_tasks: number;
  approved: boolean;
}

export interface PortfolioResult {
  method: Method;
  prd_ids: number[];
  n_tasks: number;
  loads: DevLoad[];
  stats: Record<string, number>;
  unassigned: string[];
}

async function jf<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = body.detail ?? detail;
    } catch {
      /* non-JSON error body */
    }
    throw new Error(`${res.status}: ${detail}`);
  }
  return res.json() as Promise<T>;
}

export function createPrd(title: string, content: string): Promise<{ id: number; title: string }> {
  return jf(`${API}/api/prds`, { method: "POST", body: JSON.stringify({ title, content }) });
}

export function extract(id: number): Promise<PRDView> {
  return jf(`${API}/api/prds/${id}/extract`, { method: "POST" });
}

export function allocate(id: number, method: Method = "optimal"): Promise<PRDView> {
  return jf(`${API}/api/prds/${id}/allocate?method=${method}`, { method: "POST" });
}

export function compare(id: number): Promise<{ methods: CompareRow[] }> {
  return jf(`${API}/api/prds/${id}/compare`);
}

export function getPlan(id: number): Promise<Plan> {
  return jf(`${API}/api/prds/${id}/plan`);
}

export function listPrds(): Promise<PrdSummary[]> {
  return jf(`${API}/api/prds`);
}

export function getPrd(id: number): Promise<PRDView> {
  return jf(`${API}/api/prds/${id}`);
}

export async function uploadPrd(title: string, file: File): Promise<{ id: number; title: string; chars: number }> {
  const form = new FormData();
  form.append("title", title);
  form.append("file", file);
  const res = await fetch(`${API}/api/prds/upload`, { method: "POST", body: form });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      detail = (await res.json()).detail ?? detail;
    } catch {
      /* non-JSON error body */
    }
    throw new Error(`${res.status}: ${detail}`);
  }
  return res.json();
}

export function allocatePortfolio(prdIds: number[], method: Method): Promise<PortfolioResult> {
  return jf(`${API}/api/portfolio/allocate`, {
    method: "POST",
    body: JSON.stringify({ prd_ids: prdIds, method }),
  });
}

export function getTeam(): Promise<Developer[]> {
  return jf(`${API}/api/team`);
}

export type DeveloperInput = { name: string; role: DevType; capacity_points: number; jira_account_id?: string | null };

export function addDeveloper(d: DeveloperInput): Promise<Developer> {
  return jf(`${API}/api/team`, { method: "POST", body: JSON.stringify(d) });
}

export function updateDeveloper(id: string, d: DeveloperInput): Promise<Developer> {
  return jf(`${API}/api/team/${id}`, { method: "PUT", body: JSON.stringify(d) });
}

export function deleteDeveloper(id: string): Promise<{ deleted: string }> {
  return jf(`${API}/api/team/${id}`, { method: "DELETE" });
}

export function syncTeamWithJira(): Promise<{ developer_id: string; name: string; jira_account_id: string | null; error: string | null }[]> {
  return jf(`${API}/api/team/sync-jira`, { method: "POST" });
}

export function reassign(id: number, taskId: string, developerId: string | null): Promise<PRDView> {
  return jf(`${API}/api/prds/${id}/assignments/${taskId}`, {
    method: "PUT",
    body: JSON.stringify({ developer_id: developerId }),
  });
}

export function approve(id: number): Promise<PRDView> {
  return jf(`${API}/api/prds/${id}/approve`, { method: "POST" });
}

export function getLearning(): Promise<{ n_overrides: number; per_developer: Record<string, number> }> {
  return jf(`${API}/api/learning`);
}

export function resetLearning(): Promise<{ cleared: boolean }> {
  return jf(`${API}/api/learning`, { method: "DELETE" });
}

export interface Health {
  status: string;
  extractor: "llm" | "rules" | "mock";
  model: string;
  jira_configured: boolean;
  jira_project: string | null;
  database: string;
}

export function getHealth(): Promise<Health> {
  return jf(`${API}/health`);
}
