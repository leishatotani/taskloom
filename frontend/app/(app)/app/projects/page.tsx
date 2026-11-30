"use client";

import { FolderKanban, Plus, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, RoleChip, Skeleton, Textarea } from "@/components/ui";
import { api, Person, ProjectSummary } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { attempt, useApi } from "@/lib/hooks";

export default function Projects() {
  const { can } = useAuth();
  const router = useRouter();
  const { data, loading, error } = useApi<ProjectSummary[]>("/api/projects");
  const people = useApi<Person[]>("/api/team");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const p = await attempt(() => api<ProjectSummary>("/api/projects", { method: "POST", json: { name, description: desc, team: picked.map((id) => ({ member_id: id, share: 100 })) } }), "Project created");
    setBusy(false);
    if (p) router.push(`/app/projects/${p.id}`);
  };

  return (
    <>
      <PageHeader title="Projects" subtitle="Each project has its own team, its own requirements documents and its own plan."
        actions={can("lead") && <Button onClick={() => setOpen(true)}><Plus size={16} />New project</Button>} />
      {loading && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-44" />)}</div>}
      {error && <p className="rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
      {data && data.length === 0 && (
        <EmptyState icon={<FolderKanban size={22} />} title="No projects yet"
          text={can("lead") ? "Create a project, choose who works on it, then add a requirements document." : "Your lead hasn't created a project yet."}
          action={can("lead") && <Button onClick={() => setOpen(true)}><Plus size={16} />Create your first project</Button>} />
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data?.map((p) => {
          const pct = p.task_count ? Math.round((100 * p.assigned_count) / p.task_count) : 0;
          return (
            <Link key={p.id} href={`/app/projects/${p.id}`} className="group">
              <Card className="h-full p-5 transition-all group-hover:-translate-y-0.5 group-hover:border-primary/40 group-hover:shadow-pop">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold leading-snug">{p.name}</h3>
                  {p.task_count > 0 && p.synced_count >= p.task_count && <Badge tone="ok">In Jira</Badge>}
                </div>
                <p className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm text-muted">{p.description || "No description"}</p>
                <div className="mt-4 flex items-center gap-4 text-xs text-muted">
                  <span className="inline-flex items-center gap-1"><Users size={13} />{p.team_size} {p.team_size === 1 ? "person" : "people"}</span>
                  <span>{p.prd_count} PRD{p.prd_count === 1 ? "" : "s"}</span>
                  <span>{p.task_count} task{p.task_count === 1 ? "" : "s"}</span>
                </div>
                <div className="mt-3">
                  <div className="mb-1 flex justify-between text-xs"><span className="text-muted">Assigned</span><span className="font-medium">{p.assigned_count} of {p.task_count}</span></div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
                </div>
              </Card>
            </Link>
          );
        })}
      </div>

      <Dialog open={open} onClose={() => setOpen(false)} title="New project" wide>
        <form onSubmit={create} className="space-y-4">
          <Field label="Project name"><Input required autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Online store revamp" /></Field>
          <Field label="What is it about?" hint="Optional."><Textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
          <div>
            <div className="mb-1.5 text-[13px] font-medium">Who works on this project?</div>
            <p className="mb-2 text-xs text-muted">Tasks will be shared only among the people you tick. You can change this any time.</p>
            {people.data?.length === 0 && <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">No people yet. Add them on the People page first, or create the project now and pick the team later.</p>}
            <div className="grid max-h-56 gap-1.5 overflow-y-auto sm:grid-cols-2">
              {people.data?.map((m) => (
                <label key={m.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-surface-2">
                  <input type="checkbox" checked={picked.includes(m.id)} onChange={() => setPicked(picked.includes(m.id) ? picked.filter((x) => x !== m.id) : [...picked, m.id])} className="accent-[var(--primary)]" />
                  <span className="flex-1 truncate">{m.name}</span><RoleChip role={m.role} />
                </label>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={busy || !name.trim()}>Create project</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
