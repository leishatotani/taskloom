"use client";

import { ChevronDown, FileText, Pencil, Plus, RefreshCw, Sparkles, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge, Button, Card, ConfirmDialog, Dialog, EmptyState, Field, Input, RoleChip, Spinner, Tabs, Textarea } from "@/components/ui";
import { api, PrdDetail, ProjectDetail } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { attempt } from "@/lib/hooks";

const SAMPLE = `Users must be able to reset their password by email. The profile page should display name and avatar and let users edit them. Admins can export a monthly sales report as a CSV file. The dashboard should display revenue as a chart. The service must be deployed with a CI pipeline.`;

function PrdRow({ prd, project, reloadAll }: { prd: ProjectDetail["prds"][number]; project: ProjectDetail; reloadAll: () => void }) {
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<PrdDetail | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [eTitle, setETitle] = useState("");
  const [eText, setEText] = useState("");
  const hasTasks = prd.n_tasks > 0;
  const sent = prd.n_synced > 0;
  const names = Object.fromEntries(project.team.map((t) => [String(t.member_id), t.name]));

  const toggle = async () => {
    setOpen(!open);
    if (!open && !detail) setDetail(await attempt(() => api<PrdDetail>(`/api/prds/${prd.id}`)) ?? null);
  };
  const extract = async () => {
    setBusy("extract");
    const r = await attempt(() => api<PrdDetail>(`/api/prds/${prd.id}/extract`, { method: "POST" }));
    setBusy(null);
    if (r) { setDetail(r); toast.success(`Found ${r.tasks.length} tasks. Next: open the Board and assign them.`); reloadAll(); }
  };
  const remove = async () => {
    if (await attempt(() => api(`/api/prds/${prd.id}`, { method: "DELETE" }), "Deleted")) reloadAll();
    setDeleting(false);
  };
  const openEdit = async () => {
    const d = detail ?? (await attempt(() => api<PrdDetail>(`/api/prds/${prd.id}`))) ?? null;
    if (!d) return;
    setDetail(d); setETitle(d.title); setEText(d.content); setEditing(true);
  };
  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await attempt(() => api<PrdDetail>(`/api/prds/${prd.id}`, { method: "PUT", json: { title: eTitle, content: eText } }), hasTasks && eText !== detail?.content ? "Saved. Press Re-extract to update the tasks from the new text." : "Saved");
    if (r) { setDetail(r); setEditing(false); reloadAll(); }
  };

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary"><FileText size={19} /></div>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{prd.title}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {!hasTasks ? <Badge tone="warn">Tasks not extracted yet</Badge> : <Badge>{prd.n_tasks} tasks</Badge>}
            {hasTasks && <Badge tone={prd.n_assigned === prd.n_tasks ? "ok" : "neutral"}>{prd.n_assigned} assigned</Badge>}
            {sent && <Badge tone="primary">{prd.n_synced} in Jira</Badge>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {can("lead") && (
            <Button size="sm" variant={hasTasks ? "secondary" : "primary"} disabled={!!busy || sent} onClick={extract} title={sent ? "Already has Jira tickets, so it can't be re-read" : undefined}>
              {busy === "extract" ? <><Spinner />Reading…</> : hasTasks ? <><RefreshCw size={14} />Re-extract</> : <><Sparkles size={14} />Extract tasks</>}
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={toggle} aria-expanded={open}><ChevronDown size={15} className={open ? "rotate-180" : ""} />{open ? "Hide" : "View"}</Button>
          {can("lead") && !sent && <button onClick={openEdit} aria-label="Edit document" title="Edit title and text" className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-fg"><Pencil size={15} /></button>}
          {can("lead") && !sent && <button onClick={() => setDeleting(true)} aria-label="Delete PRD" className="rounded-md p-1.5 text-muted hover:bg-danger-soft hover:text-danger"><Trash2 size={15} /></button>}
        </div>
      </div>
      <ConfirmDialog open={deleting} title={`Delete “${prd.title}”?`} confirmLabel="Delete document" danger onClose={() => setDeleting(false)} onConfirm={remove}>
        {hasTasks ? `Its ${prd.n_tasks} extracted tasks will be deleted too.` : "This can't be undone."}
      </ConfirmDialog>
      <Dialog open={editing} onClose={() => setEditing(false)} title="Edit document" wide>
        <form onSubmit={saveEdit} className="space-y-4">
          <Field label="Title"><Input required value={eTitle} onChange={(e) => setETitle(e.target.value)} /></Field>
          <Field label="Requirements text" hint={hasTasks ? "Changing the text doesn't change the tasks until you press Re-extract." : undefined}><Textarea rows={10} required value={eText} onChange={(e) => setEText(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setEditing(false)}>Cancel</Button><Button type="submit">Save</Button></div>
        </form>
      </Dialog>
      {open && (
        <div className="space-y-4 border-t border-line bg-surface-2/50 p-4">
          {!detail ? <Spinner /> : (
            <>
              <div><div className="mb-1 text-xs font-medium text-muted">Requirements text</div><p className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg border border-line bg-surface p-3 text-sm leading-relaxed">{detail.content}</p></div>
              {detail.tasks.length > 0 && (
                <div>
                  <div className="mb-1 text-xs font-medium text-muted">Tasks found</div>
                  <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
                    {detail.tasks.map((t) => (
                      <li key={t.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                        <span className="min-w-0 flex-1">{t.title}</span><RoleChip role={t.type} />
                        <span className="text-xs text-muted">{t.assignee_id ? names[t.assignee_id] ?? "Assigned" : "Not assigned"}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </Card>
  );
}

export function PrdsPanel({ project, reloadAll }: { project: ProjectDetail; reloadAll: () => void }) {
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"paste" | "upload">("paste");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await attempt(() => {
      if (mode === "upload" && file) { const f = new FormData(); f.append("title", title); f.append("file", file); return api<{ id: number }>(`/api/projects/${project.id}/prds/upload`, { method: "POST", form: f }); }
      return api<{ id: number }>(`/api/projects/${project.id}/prds`, { method: "POST", json: { title, content: text } });
    }, "Document added. Now extract its tasks.");
    setBusy(false);
    if (r) { setOpen(false); setTitle(""); setText(""); setFile(null); reloadAll(); }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted">Requirements documents (PRDs) for this project. Extract tasks from each, then assign them on the Board.</p>
        {can("lead") && <Button onClick={() => setOpen(true)}><Plus size={16} />Add document</Button>}
      </div>
      {project.prds.length === 0 && <EmptyState icon={<FileText size={22} />} title="No requirements documents yet" text="Paste the text of a PRD, or upload a PDF." action={can("lead") && <Button onClick={() => setOpen(true)}><Plus size={16} />Add the first document</Button>} />}
      {project.prds.map((p) => <PrdRow key={p.id} prd={p} project={project} reloadAll={reloadAll} />)}

      <Dialog open={open} onClose={() => setOpen(false)} title="Add a requirements document" wide>
        <form onSubmit={add} className="space-y-4">
          <Field label="Title"><Input required={mode === "paste"} autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Checkout and orders" /></Field>
          <Tabs tabs={[{ id: "paste", label: "Paste text" }, { id: "upload", label: "Upload a file" }]} value={mode} onChange={setMode} />
          {mode === "paste" ? (
            <div>
              <Textarea required rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the requirements here…" />
              <button type="button" onClick={() => { setText(SAMPLE); if (!title) setTitle("Accounts and reporting"); }} className="mt-1.5 text-xs text-primary hover:underline">Use an example</button>
            </div>
          ) : (
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line px-6 py-10 text-center hover:bg-surface-2">
              <Upload size={22} className="text-muted" />
              <span className="text-sm font-medium">{file ? file.name : "Choose a PDF, .txt or .md file"}</span>
              <span className="text-xs text-muted">Scanned images aren't supported, only PDFs with real text.</span>
              <input type="file" accept=".pdf,.txt,.md,.markdown" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
          )}
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={busy || (mode === "upload" ? !file : !text.trim() || !title.trim())}>{busy ? <Spinner /> : "Add document"}</Button></div>
        </form>
      </Dialog>
    </div>
  );
}
