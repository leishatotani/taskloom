"use client";

import { ArrowRight, CalendarRange, Route } from "lucide-react";

import { Badge, Card, EmptyState, RoleChip, Skeleton } from "@/components/ui";
import { Plan } from "@/lib/api";
import { useApi } from "@/lib/hooks";

export function PlanPanel({ projectId, version }: { projectId: number; version: string }) {
  const { data, loading } = useApi<Plan>(`/api/projects/${projectId}/plan?v=${version}`);
  if (loading) return <Skeleton className="h-64" />;
  if (!data || (data.sprints.length === 0 && !data.critical_path && data.ok))
    return <EmptyState icon={<CalendarRange size={22} />} title="No plan yet" text="Extract tasks and assign them on the Board. The sprint plan appears here." />;
  if (!data.ok) return <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">Some tasks depend on each other in a loop (A needs B, B needs A), so they can't be ordered. Re-extract the PRD or edit its text.</p>;

  return (
    <div className="space-y-6">
      {data.critical_path && data.critical_path.tasks.length > 0 && (
        <Card className="p-5">
          <div className="mb-1 flex items-center gap-2 font-semibold"><Route size={17} className="text-primary" />Longest chain of dependent work: about {data.critical_path.days} days</div>
          <p className="mb-4 text-sm text-muted">These tasks must happen one after another, so they set the earliest possible finish, however many people you add.</p>
          <div className="flex flex-wrap items-center gap-2">
            {data.critical_path.tasks.map((t, i) => (
              <span key={t.key} className="flex items-center gap-2">
                <span className="rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-xs font-medium">{t.title}<span className="ml-1.5 text-muted">{t.days}d</span></span>
                {i < data.critical_path!.tasks.length - 1 && <ArrowRight size={14} className="text-muted" />}
              </span>
            ))}
          </div>
        </Card>
      )}
      <div>
        <div className="mb-3 flex items-center gap-2 font-semibold"><CalendarRange size={17} className="text-primary" />Sprints <span className="text-sm font-normal text-muted">(a sprint is about {data.sprint_days} working days)</span></div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.sprints.map((s) => (
            <Card key={s.sprint} className="p-4">
              <div className="mb-3 flex items-center justify-between"><span className="font-semibold">Sprint {s.sprint}</span><Badge>{s.days} days of work</Badge></div>
              <ul className="space-y-2">
                {s.tasks.map((t) => (
                  <li key={t.key} className="rounded-lg border border-line bg-surface-2/50 p-2.5 text-[13px]">
                    <div className="font-medium leading-snug">{t.title}</div>
                    <div className="mt-1.5 flex items-center gap-2 text-xs text-muted"><RoleChip role={t.type} />{t.member}<span className="ml-auto">{t.days}d</span></div>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
        {data.unscheduled.length > 0 && <p className="mt-4 text-sm text-warn">Not scheduled because nobody owns them yet: {data.unscheduled.map((t) => t.title).join(", ")}.</p>}
      </div>
    </div>
  );
}
