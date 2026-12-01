"use client";

import { CheckCircle2, CircleDashed, Clock, ListChecks } from "lucide-react";

import { Badge, Card, EmptyState, PageHeader, RoleChip, Select, Skeleton } from "@/components/ui";
import { api, MyTask } from "@/lib/api";
import { attempt, useApi } from "@/lib/hooks";

const COLS = [
  { id: "todo", label: "To do", icon: CircleDashed },
  { id: "doing", label: "In progress", icon: Clock },
  { id: "done", label: "Done", icon: CheckCircle2 },
] as const;

export default function MyTasks() {
  const { data, loading, reload } = useApi<{ linked: boolean; tasks: MyTask[] }>("/api/me/tasks");

  const setStatus = async (t: MyTask, status: string) => {
    await attempt(() => api(`/api/prds/${t.prd_id}/tasks/${t.task_id}/status`, { method: "PUT", json: { status } }));
    reload();
  };

  return (
    <>
      <PageHeader title="My tasks" subtitle="Everything that's been given to you, in plain words. Update the status as you go." />
      {loading && <Skeleton className="h-48" />}
      {data && !data.linked && (
        <EmptyState icon={<ListChecks size={22} />} title="Your login isn't linked to a person yet"
          text="Ask a lead or admin to add your work email on the People page. Then your tasks will appear here." />
      )}
      {data?.linked && data.tasks.length === 0 && <EmptyState icon={<ListChecks size={22} />} title="Nothing assigned to you right now" text="When a lead assigns you work, it will show up here." />}
      {data?.linked && data.tasks.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-3">
          {COLS.map((col) => {
            const items = data.tasks.filter((t) => t.status === col.id);
            return (
              <div key={col.id}>
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><col.icon size={16} className="text-muted" />{col.label}<span className="text-muted">{items.length}</span></div>
                <div className="space-y-3">
                  {items.map((t) => (
                    <Card key={`${t.prd_id}:${t.task_id}`} className="p-4">
                      <div className="flex items-start justify-between gap-2"><h3 className="text-sm font-medium leading-snug">{t.title}</h3><RoleChip role={t.type} /></div>
                      <p className="mt-1 text-xs text-muted">{t.project} · {t.prd_title}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs"><Badge>{t.size}</Badge><Badge>about {t.days} day{t.days === 1 ? "" : "s"}</Badge>{t.priority !== "Medium" && <Badge tone={t.priority === "Low" ? "neutral" : "warn"}>{t.priority} priority</Badge>}{t.jira_key && (t.jira_url ? <a href={t.jira_url} target="_blank" rel="noreferrer" className="inline-flex items-center rounded-full bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary hover:underline">{t.jira_key} ↗</a> : <Badge tone="primary">{t.jira_key}</Badge>)}</div>
                      {t.acceptance_criteria.length > 0 && <ul className="mt-3 list-disc space-y-0.5 pl-4 text-xs text-muted">{t.acceptance_criteria.slice(0, 3).map((a, i) => <li key={i}>{a}</li>)}</ul>}
                      <Select value={t.status} onChange={(e) => setStatus(t, e.target.value)} className="mt-3 h-8 text-xs" aria-label="Status">
                        <option value="todo">To do</option><option value="doing">In progress</option><option value="done">Done</option>
                      </Select>
                    </Card>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
