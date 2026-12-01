"use client";

import { DndContext, DragEndEvent, DragOverlay, DragStartEvent, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { AlertTriangle, CircleCheck, CircleDot, ExternalLink, GripVertical, Link2, Send, Sparkles, UserX, Wand2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Avatar, Badge, Button, Card, cx, Dialog, EmptyState, Meter, RoleChip } from "@/components/ui";
import { api, Board, Card as TaskCard, Column } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { attempt } from "@/lib/hooks";

import { TaskDialog } from "./TaskDialog";

const STATUS_DOT = { todo: "text-muted", doing: "text-warn", done: "text-ok" } as const;

function TaskCardView({ card, ghost }: { card: TaskCard; ghost?: boolean }) {
  return (
    <div className={cx("rounded-xl border border-line bg-surface p-3 text-left shadow-card", ghost && "rotate-1 shadow-pop")}>
      <div className="flex items-start gap-1.5">
        <CircleDot size={13} className={cx("mt-0.5 shrink-0", STATUS_DOT[card.status])} aria-label={card.status} />
        <span className="text-[13px] font-medium leading-snug">{card.title}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <RoleChip role={card.type} />
        <span className="text-[11px] text-muted">{card.size} · {card.days}d</span>
        {(card.priority === "High" || card.priority === "Critical") && <Badge tone="warn" className="!px-1.5 !py-0 text-[10px]">{card.priority}</Badge>}
        {card.dependencies.length > 0 && <span title={`Waits for ${card.dependencies.join(", ")}`} className="inline-flex items-center gap-0.5 text-[11px] text-muted"><Link2 size={11} />{card.dependencies.length}</span>}
        {card.jira_key && (card.jira_url
          ? <a href={card.jira_url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()} title="Open this ticket in Jira" className="ml-auto inline-flex items-center gap-0.5 text-[10px] font-semibold text-primary hover:underline">{card.jira_key}<ExternalLink size={9} /></a>
          : <span title="Simulated ticket (Jira not connected)" className="ml-auto text-[10px] font-semibold text-muted">{card.jira_key}</span>)}
      </div>
    </div>
  );
}

function DraggableCard({ card, enabled, onOpen }: { card: TaskCard; enabled: boolean; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: card.key, disabled: !enabled });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} onClick={onOpen}
      className={cx("group relative cursor-pointer touch-manipulation", enabled && "cursor-grab active:cursor-grabbing", isDragging && "opacity-30")}>
      {enabled && <GripVertical size={14} className="absolute right-1.5 top-1.5 text-muted opacity-0 transition-opacity group-hover:opacity-60" />}
      <TaskCardView card={card} />
    </div>
  );
}

function DropColumn({ id, children, highlight }: { id: string; children: React.ReactNode; highlight?: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return <div ref={setNodeRef} className={cx("flex min-h-[8rem] flex-col gap-2 rounded-b-2xl p-2.5 transition-colors", isOver ? "bg-primary-soft" : highlight ? "bg-surface-2/60" : "")}>{children}</div>;
}

function PersonColumn({ col, canDrag, onOpen }: { col: Column; canDrag: boolean; onOpen: (c: TaskCard) => void }) {
  return (
    <Card className="flex w-[272px] shrink-0 flex-col">
      <div className="space-y-2.5 border-b border-line p-3.5">
        <div className="flex items-center gap-2.5">
          <Avatar name={col.name} size={30} />
          <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{col.name}</div><RoleChip role={col.role} /></div>
          <div className="text-right text-[11px] leading-tight text-muted"><div className={cx("text-sm font-semibold", col.percent > 100 ? "text-danger" : "text-fg")}>{col.used_days}<span className="font-normal text-muted"> / {col.capacity_days}d</span></div>{col.share < 100 ? `${col.share}% on this project` : "available"}</div>
        </div>
        <Meter percent={col.percent} />
      </div>
      <DropColumn id={`col:${col.member_id}`}>
        {col.tasks.map((t) => <DraggableCard key={t.key} card={t} enabled={canDrag} onOpen={() => onOpen(t)} />)}
        {col.tasks.length === 0 && <p className="px-2 py-6 text-center text-xs text-muted">Available. No matching tasks yet.{canDrag && <><br />Drag a task here to give them one.</>}</p>}
      </DropColumn>
    </Card>
  );
}

export function BoardPanel({ board, setBoard, projectId, reloadAll, onGoTo }: { board: Board; setBoard: (b: Board) => void; projectId: number; reloadAll: () => void; onGoTo: (tab: "prds" | "team") => void }) {
  const { can, role } = useAuth();
  const canEdit = can("lead");
  const jira = board.jira;
  const [open, setOpen] = useState<TaskCard | null>(null);
  const [dragging, setDragging] = useState<TaskCard | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"replan" | "jira" | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const all = [...board.unassigned, ...board.members.flatMap((m) => m.tasks)];
  const find = (key: string) => all.find((c) => c.key === key) ?? null;
  const openCard = open ? find(open.key) : null;
  const ownerOf = (c: TaskCard) => board.members.find((m) => m.tasks.some((t) => t.key === c.key))?.member_id;
  const canStatus = (c: TaskCard | null) => !!c && (can("lead") || (role === "member" && !!ownerOf(c) && board.me_member_ids.includes(ownerOf(c)!)));

  const move = async (card: TaskCard, memberId: string | null) => {
    const r = await attempt(() => api<{ board: Board; role_mismatch: boolean }>(`/api/projects/${projectId}/assign`, { method: "PUT", json: { prd_id: card.prd_id, task_id: card.task_id, member_id: memberId } }));
    if (r) {
      setBoard(r.board);
      if (r.role_mismatch) toast.warning("That person has a different role from what this task needs. It's assigned, but worth a check.");
    }
  };

  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const card = find(String(e.active.id));
    const target = e.over ? String(e.over.id).replace("col:", "") : null;
    if (!card || !target) return;
    const current = board.members.find((m) => m.tasks.some((t) => t.key === card.key))?.member_id ?? "unassigned";
    if (target === current) return;
    move(card, target === "unassigned" ? null : target);
  };

  const setStatus = async (card: TaskCard, status: string) => {
    if (await attempt(() => api(`/api/prds/${card.prd_id}/tasks/${card.task_id}/status`, { method: "PUT", json: { status } }))) {
      const r = await attempt(() => api<Board>(`/api/projects/${projectId}/board`));
      if (r) setBoard(r);
    }
  };

  const autoAssign = async (scope: "unassigned" | "all") => {
    setBusy("assign");
    const r = await attempt(() => api<{ assigned: number; left_unassigned: number; board: Board }>(`/api/projects/${projectId}/auto-assign`, { method: "POST", json: { scope } }));
    setBusy(null);
    setConfirm(null);
    if (r) {
      setBoard(r.board);
      toast.success(r.left_unassigned ? `${r.assigned} tasks assigned. ${r.left_unassigned} couldn't be (see the notes above the board).` : `All ${r.assigned} tasks assigned.`);
    }
  };

  const sendToJira = async () => {
    setBusy("jira");
    const r = await attempt(() => api<{ created: number; updated: number; already_synced: number; errors: { title: string; error: string }[]; demo_mode: boolean; board: Board }>(`/api/projects/${projectId}/sync-jira`, { method: "POST" }));
    setBusy(null);
    setConfirm(null);
    if (!r) return;
    setBoard(r.board);
    reloadAll();
    const parts = [r.created ? `${r.created} ticket${r.created === 1 ? "" : "s"} created` : "", r.updated ? `${r.updated} updated with a new assignee` : ""].filter(Boolean).join(", ");
    if (r.errors.length) toast.error(`${parts || "Nothing changed"}, ${r.errors.length} failed: ${r.errors[0].error}`);
    else if (r.demo_mode) toast.info(`Jira isn't connected, so ${parts || "nothing"} was only simulated. An admin can connect Jira in Settings.`);
    else toast.success(parts ? `${parts} in Jira project ${r.board.jira.project_key}. Click a ticket number on the board to open it.` : "Jira is already up to date. Nothing to send.", r.board.jira.base_url && parts ? { action: { label: "Open Jira", onClick: () => window.open(`${r.board.jira.base_url}/browse/${r.board.jira.project_key}`, "_blank") } } : undefined);
  };

  if (board.totals.tasks === 0)
    return <EmptyState icon={<Sparkles size={22} />} title="No tasks yet" text="Add a requirements document and let the AI turn it into tasks. They'll appear here on the board." action={<Button onClick={() => onGoTo("prds")}>Add a requirements document</Button>} />;

  const fresh = all.filter((c) => !c.jira_key).length;                 // no ticket yet
  const stale = all.filter((c) => c.jira_key && c.jira_stale).length;  // ticket exists but its assignee is out of date
  const pending = fresh + stale;
  return (
    <div className="space-y-4">
      {board.members.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warn/30 bg-warn-soft px-4 py-3 text-sm text-warn">
          <span className="flex items-center gap-2"><UserX size={16} />Nobody is on this project yet, so there's no one to give work to.</span>
          <Button size="sm" variant="secondary" onClick={() => onGoTo("team")}>Choose the project team</Button>
        </div>
      )}
      {board.insight && <div className="flex items-start gap-2 rounded-xl bg-ok-soft px-4 py-2.5 text-sm text-ok"><CircleCheck size={16} className="mt-0.5 shrink-0" />{board.insight}</div>}
      {board.warnings.map((w, i) => (
        <div key={i} className="flex items-start gap-2 rounded-xl bg-warn-soft px-4 py-2.5 text-sm text-warn"><AlertTriangle size={16} className="mt-0.5 shrink-0" />{w.text}{(w.kind === "no_role" || w.kind === "no_capacity") && canEdit && <button onClick={() => onGoTo("team")} className="ml-1 font-medium underline">Edit team</button>}</div>
      ))}

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted">{board.totals.tasks} tasks · about {board.totals.days} days of work{board.totals.unassigned ? ` · ${board.totals.unassigned} not yet assigned` : ""}</span>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${jira.connected ? "bg-ok-soft text-ok" : "bg-surface-2 text-muted"}`} title={jira.connected ? "Tickets go to this Jira project" : "Ask an admin to connect Jira in Settings"}>
          <span className={`h-1.5 w-1.5 rounded-full ${jira.connected ? "bg-ok" : "bg-muted"}`} />{jira.connected ? `Jira connected · project ${jira.project_key}` : "Jira not connected · tickets are simulated"}
        </span>
        {canEdit && (
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" disabled={!!busy || board.members.length === 0} onClick={() => setConfirm("replan")}><Wand2 size={14} />Re-plan everything</Button>
            <Button size="sm" disabled={!!busy || board.members.length === 0 || board.unassigned.length === 0} onClick={() => autoAssign("unassigned")} title={board.unassigned.length === 0 ? "Every task already has an owner" : undefined}><Sparkles size={14} />{busy === "assign" ? "Assigning…" : board.unassigned.length === 0 ? "All tasks assigned" : `Auto-assign the rest (${board.unassigned.length})`}</Button>
            <Button size="sm" variant="secondary" disabled={!!busy || pending === 0} onClick={() => setConfirm("jira")}><Send size={14} />Send to Jira{pending ? ` (${pending})` : ""}</Button>
          </div>
        )}
      </div>

      <DndContext sensors={sensors} onDragStart={(e: DragStartEvent) => setDragging(find(String(e.active.id)))} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
        <div className="flex gap-4 overflow-x-auto pb-4">
          <Card className="flex w-[272px] shrink-0 flex-col border-dashed bg-transparent shadow-none">
            <div className="border-b border-line p-3.5"><div className="text-sm font-semibold">Not assigned</div><div className="text-xs text-muted">{board.unassigned.length} task{board.unassigned.length === 1 ? "" : "s"} waiting</div></div>
            <DropColumn id="col:unassigned" highlight>
              {board.unassigned.map((t) => <DraggableCard key={t.key} card={t} enabled={canEdit} onOpen={() => setOpen(t)} />)}
              {board.unassigned.length === 0 && <p className="px-2 py-6 text-center text-xs text-muted">Everything has an owner.</p>}
            </DropColumn>
          </Card>
          {board.members.map((m) => <PersonColumn key={m.member_id} col={m} canDrag={canEdit} onOpen={setOpen} />)}
        </div>
        <DragOverlay>{dragging && <div className="w-[248px]"><TaskCardView card={dragging} ghost /></div>}</DragOverlay>
      </DndContext>
      {canEdit && <p className="text-xs text-muted">Tip: drag a task to another person to reassign it, or click it for details. Taskloom remembers your changes and leans towards them next time.</p>}

      <TaskDialog card={openCard} board={board} canAssign={canEdit} canStatus={canStatus(openCard)} onClose={() => setOpen(null)} onMove={move} onStatus={setStatus} />

      <Dialog open={confirm === "replan"} onClose={() => setConfirm(null)} title="Re-plan everything?">
        <p className="text-sm text-muted">This reshuffles <b className="text-fg">all</b> tasks, including ones you moved by hand. If you only want to place the unassigned tasks, use “Auto-assign the rest”.</p>
        <div className="mt-5 flex justify-end gap-2"><Button variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button><Button onClick={() => autoAssign("all")} disabled={!!busy}>Re-plan everything</Button></div>
      </Dialog>
      <Dialog open={confirm === "jira"} onClose={() => setConfirm(null)} title="Send to Jira?">
        {jira.connected
          ? <p className="text-sm text-muted">This creates <b className="text-fg">{fresh} new ticket{fresh === 1 ? "" : "s"}</b>{stale > 0 && <> and updates the assignee on <b className="text-fg">{stale} ticket{stale === 1 ? "" : "s"}</b> already sent</>} in the Jira project <b className="text-fg">{jira.project_key}</b> ({jira.base_url?.replace("https://", "")}), assigned to the people shown on the board where their Jira account is linked, with a “blocks” link between tasks that depend on each other. Nothing is duplicated, so it's safe to press again later.</p>
          : <p className="rounded-lg bg-warn-soft px-3 py-2.5 text-sm text-warn">Jira isn't connected for this workspace, so nothing real will be created. {pending} ticket{pending === 1 ? "" : "s"} will only be <b>simulated</b> so you can see how it works. An admin can connect Jira in Settings.</p>}
        <div className="mt-5 flex justify-end gap-2"><Button variant="secondary" onClick={() => setConfirm(null)}>Not yet</Button><Button onClick={sendToJira} disabled={!!busy}>{busy === "jira" ? "Sending…" : jira.connected ? "Create tickets in Jira" : "Simulate tickets"}</Button></div>
      </Dialog>
    </div>
  );
}
