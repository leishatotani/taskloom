"use client";

import { ExternalLink, Link2, Lightbulb } from "lucide-react";

import { Badge, Dialog, RoleChip, Select } from "@/components/ui";
import { Board, Card as TaskCard } from "@/lib/api";

export function TaskDialog({
  card, board, canAssign, canStatus, onClose, onMove, onStatus,
}: {
  card: TaskCard | null; board: Board; canAssign: boolean; canStatus: boolean; onClose: () => void;
  onMove: (card: TaskCard, memberId: string | null) => void; onStatus: (card: TaskCard, status: string) => void;
}) {
  if (!card) return null;
  const owner = board.members.find((m) => m.tasks.some((t) => t.key === card.key));
  return (
    <Dialog open onClose={onClose} title="Task details" wide>
      <div className="space-y-5">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <RoleChip role={card.type} /><Badge>{card.size}</Badge><Badge>about {card.days} day{card.days === 1 ? "" : "s"}</Badge>
            <Badge tone={card.priority === "Critical" || card.priority === "High" ? "warn" : "neutral"}>{card.priority} priority</Badge>
            {card.jira_key && (card.jira_url
              ? <a href={card.jira_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary hover:underline">{card.jira_key} <ExternalLink size={11} /></a>
              : <Badge tone="primary">{card.jira_key}</Badge>)}
          </div>
          <h3 className="text-lg font-semibold leading-snug">{card.title}</h3>
          <p className="mt-1 text-xs text-muted">From “{card.prd_title}”</p>
        </div>
        {card.description && <p className="text-sm leading-relaxed">{card.description}</p>}
        {card.acceptance_criteria.length > 0 && (
          <div>
            <div className="mb-1.5 text-[13px] font-medium">It's done when</div>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted">{card.acceptance_criteria.map((a, i) => <li key={i}>{a}</li>)}</ul>
          </div>
        )}
        {card.dependencies.length > 0 && (
          <p className="flex items-start gap-2 text-sm text-muted"><Link2 size={15} className="mt-0.5 shrink-0" />Waits for: {card.dependencies.join(", ")}</p>
        )}
        {card.reason && (
          <p className="flex items-start gap-2 rounded-lg bg-primary-soft px-3 py-2.5 text-sm text-primary"><Lightbulb size={15} className="mt-0.5 shrink-0" />{card.reason}</p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-medium">Assigned to</span>
            <Select value={owner?.member_id ?? ""} disabled={!canAssign} onChange={(e) => onMove(card, e.target.value || null)}>
              <option value="">Unassigned</option>
              {board.members.map((m) => <option key={m.member_id} value={m.member_id}>{m.name} ({m.role}){card.eligible_member_ids.includes(m.member_id) ? "" : " · different role"}</option>)}
            </Select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-medium">Progress</span>
            <Select value={card.status} disabled={!canStatus} title={canStatus ? undefined : "Only the person who owns this task, or a lead, can change its progress"} onChange={(e) => onStatus(card, e.target.value)}>
              <option value="todo">To do</option><option value="doing">In progress</option><option value="done">Done</option>
            </Select>
          </label>
        </div>
      </div>
    </Dialog>
  );
}
