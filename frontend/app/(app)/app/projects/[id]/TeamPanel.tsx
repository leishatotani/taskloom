"use client";

import { Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { Button, Card, EmptyState, RoleChip, Select, Avatar } from "@/components/ui";
import { api, Person, ProjectDetail } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { attempt, useApi } from "@/lib/hooks";

export function TeamPanel({ project, reloadAll }: { project: ProjectDetail; reloadAll: () => void }) {
  const { can } = useAuth();
  const people = useApi<Person[]>("/api/team");
  const initial = Object.fromEntries(project.team.map((t) => [t.member_id, t.share]));
  const [sel, setSel] = useState<Record<number, number>>(initial);
  const [saving, setSaving] = useState(false);
  useEffect(() => setSel(Object.fromEntries(project.team.map((t) => [t.member_id, t.share]))), [project]);
  const dirty = JSON.stringify(Object.entries(sel).sort()) !== JSON.stringify(Object.entries(initial).sort());

  const save = async () => {
    setSaving(true);
    const r = await attempt(() => api(`/api/projects/${project.id}`, { method: "PUT", json: { team: Object.entries(sel).map(([id, share]) => ({ member_id: Number(id), share })) } }), "Project team saved");
    setSaving(false);
    if (r) reloadAll();
  };

  if (people.data?.length === 0)
    return <EmptyState icon={<Users size={22} />} title="Add people first" text="Create the people who can receive work, then choose who is on this project." action={<Link href="/app/people"><Button>Go to People</Button></Link>} />;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Only the people ticked here get work from this project. “Time on this project” is the share of their available days they can give it.</p>
      <Card className="divide-y divide-line">
        {people.data?.map((p) => {
          const on = p.id in sel;
          return (
            <div key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <input type="checkbox" id={`m${p.id}`} disabled={!can("lead")} checked={on} className="h-4 w-4 accent-[var(--primary)]"
                onChange={() => setSel((s) => { const n = { ...s }; if (on) delete n[p.id]; else n[p.id] = 100; return n; })} />
              <label htmlFor={`m${p.id}`} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                <Avatar name={p.name} size={30} /><span className="truncate text-sm font-medium">{p.name}</span><RoleChip role={p.role} />
                <span className="hidden text-xs text-muted sm:inline">{p.capacity_days} days per sprint</span>
              </label>
              {on && (
                <Select value={sel[p.id]} disabled={!can("lead")} onChange={(e) => setSel({ ...sel, [p.id]: Number(e.target.value) })} className="h-9 w-44 text-sm" aria-label={`Time ${p.name} gives this project`}>
                  {[100, 75, 50, 25].map((v) => <option key={v} value={v}>{v}% of their time</option>)}
                </Select>
              )}
            </div>
          );
        })}
      </Card>
      {can("lead") && <div className="flex items-center justify-end gap-3">{dirty && <span className="text-sm text-muted">Unsaved changes</span>}<Button onClick={save} disabled={!dirty || saving}>Save project team</Button></div>}
      {dirty && <p className="text-xs text-muted">Anyone you remove loses their assignments on this project; those tasks go back to “Not assigned”.</p>}
    </div>
  );
}
