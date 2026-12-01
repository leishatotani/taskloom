"use client";

import { Building2, Plus } from "lucide-react";
import { useState } from "react";

import { Badge, Button, Card, ConfirmDialog, Dialog, EmptyState, Field, Input, PageHeader, Skeleton } from "@/components/ui";
import { api, PlatformWorkspace } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { attempt, useApi } from "@/lib/hooks";

export default function Platform() {
  const { user, ready } = useAuth();
  const { data, loading, reload } = useApi<PlatformWorkspace[]>(user?.is_superadmin ? "/api/platform/workspaces" : null);
  const [open, setOpen] = useState(false);
  const [suspending, setSuspending] = useState<PlatformWorkspace | null>(null);
  const [f, setF] = useState({ name: "", admin_name: "", admin_email: "", admin_password: "" });

  if (ready && !user?.is_superadmin) return <p className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">The platform console is for platform administrators only.</p>;

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await attempt(() => api("/api/platform/workspaces", { method: "POST", json: f }), "Workspace created")) { setOpen(false); setF({ name: "", admin_name: "", admin_email: "", admin_password: "" }); reload(); }
  };
  const apply = async (w: PlatformWorkspace) => {
    if (await attempt(() => api(`/api/platform/workspaces/${w.id}`, { method: "PUT", json: { suspended: !w.suspended } }), w.suspended ? "Reactivated" : "Suspended")) reload();
    setSuspending(null);
  };
  const toggle = (w: PlatformWorkspace) => (w.suspended ? apply(w) : setSuspending(w));

  return (
    <>
      <PageHeader title="Platform console" subtitle="All customer workspaces on this installation. You can see counts here, never their documents or tasks."
        actions={<Button onClick={() => setOpen(true)}><Plus size={16} />New workspace</Button>} />
      {loading && <Skeleton className="h-48" />}
      {data?.length === 0 && <EmptyState icon={<Building2 size={22} />} title="No workspaces yet" text="Companies can sign themselves up, or you can create one for them here." />}
      {data && data.length > 0 && (
        <Card className="overflow-hidden">
          <div className="hidden grid-cols-[2fr_repeat(4,1fr)_1fr_auto] gap-3 border-b border-line bg-surface-2 px-5 py-2.5 text-xs font-medium text-muted md:grid"><span>Workspace</span><span>Logins</span><span>People</span><span>Projects</span><span>PRDs</span><span>Status</span><span className="w-24" /></div>
          <ul className="divide-y divide-line">
            {data.map((w) => (
              <li key={w.id} className="grid grid-cols-2 items-center gap-3 px-5 py-3.5 text-sm md:grid-cols-[2fr_repeat(4,1fr)_1fr_auto]">
                <div className="col-span-2 font-medium md:col-span-1">{w.name}<div className="text-xs font-normal text-muted">Created {new Date(w.created_at).toLocaleDateString()}</div></div>
                <span className="tabular-nums">{w.users}</span><span className="tabular-nums">{w.people}</span><span className="tabular-nums">{w.projects}</span><span className="tabular-nums">{w.prds}</span>
                <span><Badge tone={w.suspended ? "danger" : "ok"}>{w.suspended ? "Suspended" : "Active"}</Badge></span>
                <span className="w-24 text-right"><Button size="sm" variant="secondary" onClick={() => toggle(w)}>{w.suspended ? "Reactivate" : "Suspend"}</Button></span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <ConfirmDialog open={!!suspending} title={`Suspend ${suspending?.name ?? ""}?`} confirmLabel="Suspend" danger onClose={() => setSuspending(null)} onConfirm={() => suspending && apply(suspending)}>
        Nobody in this company will be able to sign in until you reactivate it. Their data is kept.
      </ConfirmDialog>
      <Dialog open={open} onClose={() => setOpen(false)} title="New workspace">
        <form onSubmit={create} className="space-y-4">
          <Field label="Company name"><Input required autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="First admin's name"><Input required value={f.admin_name} onChange={(e) => setF({ ...f, admin_name: e.target.value })} /></Field>
          <Field label="First admin's email"><Input type="email" required value={f.admin_email} onChange={(e) => setF({ ...f, admin_email: e.target.value })} /></Field>
          <Field label="Temporary password" hint="At least 8 characters. Tell them to change it."><Input type="password" required minLength={8} value={f.admin_password} onChange={(e) => setF({ ...f, admin_password: e.target.value })} /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit">Create workspace</Button></div>
        </form>
      </Dialog>
    </>
  );
}
