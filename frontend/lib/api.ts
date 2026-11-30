// Typed client for the FastAPI backend (the JSON contract mirrors backend/app/schemas.py).

const API = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000";

export type DevType = "Frontend" | "Backend" | "DevOps";

export interface Developer {
  id: string;
  name: string;
  role: DevType;
  capacity_points: number;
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

export function allocate(id: number): Promise<PRDView> {
  return jf(`${API}/api/prds/${id}/allocate`, { method: "POST" });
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
