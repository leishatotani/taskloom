"use client";

import { Link2, Plus, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Avatar, Badge, Button, Card, ConfirmDialog, Dialog, EmptyState, Field, Input, PageHeader, RoleChip, Select, Skeleton } from "@/components/ui";
import { api, Person } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { attempt, useApi } from "@/lib/hooks";

const blank = { name: "", role: "", skills: "", capacity_days: 8, email: "" };

export default function People() {
  const { can, settings } = useAuth();
  const { data, loading, reload } = useApi<Person[]>("/api/team");
  const [editing, setEditing] = useState<Person | "new" | null>(null);
  const [f, setF] = useState(blank);
  const roles = settings?.roles ?? [];
  const [removing, setRemoving] = useState<Person | null>(null);

  const openNew = () => { setF({ ...blank, role: roles[0] ?? "" }); setEditing("new"); };
  const openEdit = (p: Person) => { setF({ name: p.name, role: p.role, skills: p.skills.join(", "), capacity_days: p.capacity_days, email: p.email ?? "" }); setEditing(p); };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { name: f.name, role: f.role, skills: f.skills.split(",").map((s) => s.trim()).filter(Boolean), capacity_days: Number(f.capacity_days), email: f.email || null };
    const ok = await attempt(() => editing === "new" ? api("/api/team", { method: "POST", json: body }) : api(`/api/team/${(editing as Person).id}`, { method: "PUT", json: body }), "Saved");
    if (ok) { setEditing(null); reload(); }
  };

  const remove = async () => {
    if (!removing) return;
    if (await attempt(() => api(`/api/team/${removing.id}`, { method: "DELETE" }), "Removed")) reload();
    setRemoving(null);
  };

  const linkJira = async () => {
    const r = await attempt(() => api<{ linked: boolean }[]>("/api/team/sync-jira", { method: "POST" }));
    if (r) { toast.success(`${r.filter((x) => x.linked).length} of ${r.length} people are linked to Jira accounts`); reload(); }
  };

  return (
    <>
      <PageHeader title="People" subtitle="Everyone work can be given to. A person can be on several projects. Choose who is on which project inside the project."
        actions={<>
          {can("admin") && <Button variant="secondary" onClick={linkJira}><Link2 size={16} />Link to Jira</Button>}
          {can("lead") && <Button onClick={openNew}><Plus size={16} />Add person</Button>}
        </>} />
      {loading && <Skeleton className="h-56" />}
      {data?.length === 0 && <EmptyState icon={<Users size={22} />} title="No people yet" text="Add the people who will receive work: their role, skills and how many days they have per sprint." action={can("lead") && <Button onClick={openNew}><Plus size={16} />Add the first person</Button>} />}
      {data && data.length > 0 && (
        <Card className="overflow-hidden">
          <div className="hidden grid-cols-[2fr_1fr_2fr_1fr_1.2fr_auto] gap-3 border-b border-line bg-surface-2 px-5 py-2.5 text-xs font-medium text-muted md:grid">
            <span>Person</span><span>Role</span><span>Skills</span><span>Days / sprint</span><span>Connected</span><span className="w-16" />
          </div>
          <ul className="divide-y divide-line">
            {data.map((p) => (
              <li key={p.id} className="grid grid-cols-1 items-center gap-2 px-5 py-3.5 md:grid-cols-[2fr_1fr_2fr_1fr_1.2fr_auto] md:gap-3">
                <div className="flex items-center gap-3"><Avatar name={p.name} /><div className="min-w-0"><div className="truncate text-sm font-medium">{p.name}</div><div className="truncate text-xs text-muted">{p.email ?? "no email"}</div></div></div>
                <div><RoleChip role={p.role} /></div>
                <div className="flex flex-wrap gap-1">{p.skills.length ? p.skills.map((s) => <Badge key={s}>{s}</Badge>) : <span className="text-xs text-muted">—</span>}</div>
                <div className="text-sm tabular-nums">{p.capacity_days}</div>
                <div className="flex gap-1.5"><Badge tone={p.has_login ? "ok" : "neutral"}>{p.has_login ? "Has login" : "No login"}</Badge><Badge tone={p.jira_linked ? "ok" : "neutral"}>{p.jira_linked ? "Jira" : "No Jira"}</Badge></div>
                <div className="flex w-16 justify-end gap-1">
                  {can("lead") && <Button size="sm" variant="ghost" onClick={() => openEdit(p)}>Edit</Button>}
                  {can("admin") && <button onClick={() => setRemoving(p)} aria-label={`Remove ${p.name}`} className="rounded-md p-1.5 text-muted hover:bg-danger-soft hover:text-danger"><Trash2 size={15} /></button>}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <ConfirmDialog open={!!removing} title={`Remove ${removing?.name ?? ""}?`} confirmLabel="Remove" danger onConfirm={remove} onClose={() => setRemoving(null)}>
        They will be taken off every project, and any tasks they had go back to “Not assigned”. This can't be undone.
      </ConfirmDialog>
      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? "Add person" : "Edit person"}>
        <form onSubmit={save} className="space-y-4">
          <Field label="Name"><Input required autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Work email" hint="Used to connect their login (so they see 'My tasks') and their Jira account."><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Role"><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{roles.map((r) => <option key={r}>{r}</option>)}</Select></Field>
            <Field label="Days per sprint" hint="Available working days."><Input type="number" min={0} max={60} step={0.5} value={f.capacity_days} onChange={(e) => setF({ ...f, capacity_days: Number(e.target.value) })} /></Field>
          </div>
          <Field label="Skills" hint="Comma separated, e.g. payments, charts. Tasks mentioning a skill lean towards this person."><Input value={f.skills} onChange={(e) => setF({ ...f, skills: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-1"><Button type="button" variant="secondary" onClick={() => setEditing(null)}>Cancel</Button><Button type="submit">Save</Button></div>
        </form>
      </Dialog>
    </>
  );
}
