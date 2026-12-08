"use client";

import { MessageSquare, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useOptimistic, useRef, useState, useTransition, useActionState, useEffect } from "react";

import {
  moveApplication,
  rejectApplication,
  reopenApplication,
  setInterviewMode,
  setOfferStep,
  type ActionResult,
} from "@/lib/ats/actions";
import {
  INTERVIEW_MODE_LABELS,
  OFFER_STEP_LABELS,
  OFFER_STEPS,
  type BoardCard,
  type InterviewMode,
  type OfferStep,
  type RejectionReason,
  type Stage,
} from "@/lib/ats/types";

import { buttonClass, cx, inputClass, StageDot } from "./ui";
import { NAV_FORWARD } from "@/components/transitions";

export type BoardCardView = BoardCard & { days_in_stage: number; overdue: boolean; applied_label: string };

type Move = { applicationId: string; stageId: string };

/**
 * Kanban board for one job. Drag a card to another column, or use the card's
 * menu (keyboard and touch friendly). Moves show immediately and roll back if
 * the server refuses them.
 */
export function Board({
  stages,
  cards,
  reasons,
  canEdit,
  canSetMode = canEdit,
}: {
  stages: Stage[];
  cards: BoardCardView[];
  reasons: RejectionReason[];
  canEdit: boolean;
  /** Schedulers can set face to face / virtual without moving candidates. */
  canSetMode?: boolean;
}) {
  const [showClosed, setShowClosed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<BoardCardView | null>(null);
  const [, startTransition] = useTransition();
  const [optimisticCards, applyMove] = useOptimistic(cards, (current: BoardCardView[], move: Move) =>
    current.map((c) =>
      c.application_id === move.applicationId ? { ...c, stage_id: move.stageId, days_in_stage: 0, overdue: false } : c,
    ),
  );
  const [dragOver, setDragOver] = useState<string | null>(null);

  const closedCount = optimisticCards.filter((c) => c.status === "rejected" || c.status === "withdrawn").length;
  const visible = optimisticCards.filter((c) => showClosed || (c.status !== "rejected" && c.status !== "withdrawn"));

  function move(card: BoardCardView, stageId: string) {
    if (card.stage_id === stageId) return;
    setError(null);
    startTransition(async () => {
      applyMove({ applicationId: card.application_id, stageId });
      const result = await moveApplication(card.application_id, stageId);
      if (!result.ok) setError(`${card.name}: ${result.error}`);
    });
  }

  function run(card: BoardCardView, action: () => Promise<ActionResult>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(`${card.name}: ${result.error}`);
    });
  }

  function reopen(card: BoardCardView) {
    setError(null);
    startTransition(async () => {
      const result = await reopenApplication(card.application_id);
      if (!result.ok) setError(`${card.name}: ${result.error}`);
    });
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-muted">
          <input
            type="checkbox"
            checked={showClosed}
            onChange={(e) => setShowClosed(e.target.checked)}
            className="accent-[var(--brand)]"
          />
          Show rejected and withdrawn ({closedCount})
        </label>
        {canEdit && <p className="text-xs text-muted max-sm:hidden">Drag cards between stages, or use ⋯ on a card.</p>}
      </div>
      {error && (
        <p role="alert" className="mb-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="-mx-4 overflow-x-auto px-4 pb-4 md:-mx-8 md:px-8">
        <ol className="flex min-w-max gap-3">
          {stages.map((stage) => {
            const columnCards = visible.filter((c) => c.stage_id === stage.id);
            return (
              <li
                key={stage.id}
                aria-label={`${stage.name}: ${columnCards.length}`}
                onDragOver={(e) => {
                  if (!canEdit) return;
                  e.preventDefault();
                  setDragOver(stage.id);
                }}
                onDragLeave={() => setDragOver((s) => (s === stage.id ? null : s))}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(null);
                  const card = optimisticCards.find((c) => c.application_id === e.dataTransfer.getData("text/plain"));
                  if (card && card.status !== "rejected" && card.status !== "withdrawn") move(card, stage.id);
                }}
                className={cx(
                  "flex w-72 flex-col rounded-2xl border bg-surface",
                  dragOver === stage.id ? "border-brand" : "border-line",
                )}
              >
                <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
                  <StageDot color={stage.color} />
                  <h2 className="truncate text-sm font-semibold">{stage.name}</h2>
                  <span className="ml-auto rounded-full bg-raised px-2 text-xs text-muted tabular-nums">
                    {columnCards.length}
                  </span>
                </div>
                <ul className="flex min-h-24 flex-1 flex-col gap-2 p-2">
                  {columnCards.map((card) => (
                    <CardItem
                      key={card.application_id}
                      card={card}
                      stage={stage}
                      stages={stages}
                      canEdit={canEdit}
                      canSetMode={canSetMode}
                      onMode={(mode) => run(card, () => setInterviewMode(card.application_id, mode))}
                      onOfferStep={(step) => run(card, () => setOfferStep(card.application_id, step))}
                      onMove={(stageId) => move(card, stageId)}
                      onReject={() => setRejecting(card)}
                      onReopen={() => reopen(card)}
                    />
                  ))}
                  {columnCards.length === 0 && (
                    <li className="px-2 py-6 text-center text-xs text-muted">No candidates</li>
                  )}
                </ul>
              </li>
            );
          })}
        </ol>
      </div>
      {rejecting && <RejectDialog card={rejecting} reasons={reasons} onClose={() => setRejecting(null)} />}
    </div>
  );
}

function CardItem({
  card,
  stage,
  stages,
  canEdit,
  canSetMode,
  onMode,
  onOfferStep,
  onMove,
  onReject,
  onReopen,
}: {
  card: BoardCardView;
  stage: Stage;
  stages: Stage[];
  canEdit: boolean;
  canSetMode: boolean;
  onMode: (mode: InterviewMode) => void;
  onOfferStep: (step: OfferStep) => void;
  onMove: (stageId: string) => void;
  onReject: () => void;
  onReopen: () => void;
}) {
  const closed = card.status === "rejected" || card.status === "withdrawn";
  const index = stages.findIndex((s) => s.id === stage.id);
  const next = stages[index + 1];
  const hasMode = stage.interview_mode !== null && stage.interview_mode !== undefined;
  const isOffer = stage.category === "offer";
  const showMenu = canEdit || (canSetMode && hasMode && !closed);
  return (
    <li
      draggable={canEdit && !closed}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", card.application_id);
        e.dataTransfer.effectAllowed = "move";
      }}
      className={cx(
        "group rounded-lg border border-line bg-paper p-3 text-sm",
        canEdit && !closed && "cursor-grab active:cursor-grabbing",
        closed && "opacity-60",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link href={`/ats/candidates/${card.candidate_id}`} transitionTypes={NAV_FORWARD} className="font-medium hover:underline">
            {card.name}
          </Link>
          <p className="truncate text-xs text-muted">{card.location ?? card.email}</p>
        </div>
        {showMenu && (
          <details className="relative">
            <summary
              className="list-none rounded-md p-1 text-muted hover:bg-raised hover:text-ink [&::-webkit-details-marker]:hidden"
              aria-label={`Actions for ${card.name}`}
            >
              <MoreHorizontal aria-hidden className="size-4" />
            </summary>
            <div className="absolute right-0 z-20 mt-1 w-56 rounded-lg border border-line bg-surface p-1 shadow-xl">
              {!closed && hasMode && canSetMode && (
                <>
                  <p className="px-2 pt-1 pb-1 text-xs text-muted">Interview mode</p>
                  {(Object.keys(INTERVIEW_MODE_LABELS) as InterviewMode[]).map((m) => (
                    <MenuButton key={m} onClick={() => onMode(m)}>
                      {INTERVIEW_MODE_LABELS[m]} {card.interview_mode === m && "✓"}
                    </MenuButton>
                  ))}
                  {canEdit && <div className="my-1 border-t border-line" />}
                </>
              )}
              {!closed && isOffer && canEdit && (
                <>
                  <p className="px-2 pt-1 pb-1 text-xs text-muted">Offer step</p>
                  {OFFER_STEPS.map((st) => (
                    <MenuButton key={st} onClick={() => onOfferStep(st)}>
                      {OFFER_STEP_LABELS[st]} {card.offer_step === st && "✓"}
                    </MenuButton>
                  ))}
                  <div className="my-1 border-t border-line" />
                </>
              )}
              {!canEdit ? null : closed ? (
                <MenuButton onClick={onReopen}>Reopen application</MenuButton>
              ) : (
                <>
                  <p className="px-2 pt-1 pb-1 text-xs text-muted">Move to</p>
                  {stages
                    .filter((s) => s.id !== stage.id && s.category !== "rejected")
                    .map((s) => (
                      <MenuButton key={s.id} onClick={() => onMove(s.id)}>
                        <StageDot color={s.color} /> {s.name}
                      </MenuButton>
                    ))}
                  <div className="my-1 border-t border-line" />
                  <MenuButton onClick={onReject} danger>
                    Reject…
                  </MenuButton>
                </>
              )}
            </div>
          </details>
        )}
      </div>
      {!closed && (hasMode || isOffer) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {hasMode && <ModeBadge mode={card.interview_mode} />}
          {isOffer && card.offer_step && <OfferSteps step={card.offer_step} />}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        {closed ? (
          <span className="text-danger">{card.rejection_reason ?? card.status}</span>
        ) : (
          <span className={cx(card.overdue && "font-medium text-warning")} title="Days in this stage">
            {card.days_in_stage}d in stage
          </span>
        )}
        {card.notes > 0 && (
          <span className="flex items-center gap-1" title="Notes">
            <MessageSquare aria-hidden className="size-3" /> {card.notes}
          </span>
        )}
        {card.source && <span>{card.source.replace(/_/g, " ")}</span>}
      </div>
      {canEdit && !closed && next && next.category !== "rejected" && (
        <button
          type="button"
          onClick={() => onMove(next.id)}
          className="mt-2 hidden w-full rounded-md border border-line px-2 py-1 text-xs text-muted group-focus-within:block group-hover:block hover:text-ink max-md:block"
        >
          Move to {next.name} →
        </button>
      )}
    </li>
  );
}

function ModeBadge({ mode }: { mode: InterviewMode | null }) {
  if (!mode) {
    return (
      <span className="rounded-md bg-raised px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide text-muted">
        Mode not set
      </span>
    );
  }
  return (
    <span
      className={cx(
        "rounded-md px-1.5 py-0.5 text-[10.5px] font-bold tracking-wide",
        mode === "f2f" ? "bg-brand-soft text-brand" : "bg-accent-soft text-accent",
      )}
      title={INTERVIEW_MODE_LABELS[mode]}
    >
      {mode === "f2f" ? "F2F" : "VIRTUAL"}
    </span>
  );
}

function OfferSteps({ step }: { step: OfferStep }) {
  const at = OFFER_STEPS.indexOf(step);
  return (
    <span className="flex items-center gap-1.5 text-[11px] text-muted" title="Offer step">
      <span className="flex gap-0.5" aria-hidden>
        {OFFER_STEPS.map((s, i) => (
          <span key={s} className={cx("h-1.5 w-3 rounded-full", i <= at ? "bg-brand" : "bg-raised")} />
        ))}
      </span>
      {OFFER_STEP_LABELS[step]}
    </span>
  );
}

function MenuButton({ onClick, danger, children }: { onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        (e.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open");
        onClick();
      }}
      className={cx(
        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-raised",
        danger && "text-danger",
      )}
    >
      {children}
    </button>
  );
}

export function RejectDialog({
  card,
  reasons,
  onClose,
}: {
  card: { application_id: string; name: string };
  reasons: RejectionReason[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(rejectApplication, null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  useEffect(() => {
    if (state?.ok) onClose();
  }, [state, onClose]);
  const groups: { label: string; items: RejectionReason[] }[] = [
    { label: "We decided", items: reasons.filter((r) => r.rejected_by === "company") },
    { label: "Candidate decided", items: reasons.filter((r) => r.rejected_by === "candidate") },
  ];
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="reject-title"
      className="m-auto w-full max-w-md rounded-xl border border-line bg-surface p-0 text-ink backdrop:bg-black/60"
    >
      <form action={action} className="space-y-4 p-5">
        <input type="hidden" name="application_id" value={card.application_id} />
        <h2 id="reject-title" className="text-lg font-semibold">
          Reject {card.name}
        </h2>
        {state && !state.ok && (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
            {state.error}
          </p>
        )}
        <div>
          <label htmlFor="rejection_reason_id" className="mb-1.5 block text-sm font-medium">
            Reason
          </label>
          <select id="rejection_reason_id" name="rejection_reason_id" required defaultValue="" className={inputClass}>
            <option value="" disabled>
              Choose a reason
            </option>
            {groups.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.items.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="reject-note" className="mb-1.5 block text-sm font-medium">
            Note <span className="font-normal text-muted">(optional, internal)</span>
          </label>
          <textarea id="reject-note" name="note" rows={3} maxLength={2000} className={inputClass} />
        </div>
        <p className="text-xs text-muted">
          The candidate is not emailed. They stay at their current stage so reports show where they left the process.
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => ref.current?.close()} className={buttonClass.secondary}>
            Cancel
          </button>
          <button type="submit" disabled={pending} className={buttonClass.danger}>
            {pending ? "Rejecting…" : "Reject"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
