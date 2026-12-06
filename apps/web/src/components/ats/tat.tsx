import { Plane } from "lucide-react";

import { TAT_LABELS, type RequisitionTat, type TatStatus } from "@/lib/ats/types";

import { Badge, cx } from "./ui";

const TAT_STYLE: Record<TatStatus, string> = {
  no_target: "bg-raised text-muted",
  awaiting_signoff: "bg-accent-soft text-accent",
  on_track: "bg-success-soft text-success",
  at_risk: "bg-warning-soft text-warning",
  delayed: "bg-danger-soft text-danger",
  met: "bg-success-soft text-success",
  missed: "bg-danger-soft text-danger",
};

export function TatBadge({ status }: { status: TatStatus }) {
  return <Badge className={TAT_STYLE[status]}>{TAT_LABELS[status]}</Badge>;
}

/**
 * The flight track: the plane sits at the share of Expected TAT used. The
 * target pin is at 80% of the width so a delay has room to show past it.
 */
export function TatTrack({ req }: { req: RequisitionTat }) {
  if (!req.expected_tat_days) {
    return <p className="text-xs text-muted">Set an Expected TAT at the kick-off to track this req.</p>;
  }
  const used = req.days_elapsed / req.expected_tat_days;
  const TARGET = 80;
  const at = Math.max(0, Math.min(100, used * TARGET));
  const late = used > 1;
  const closed = req.status === "closed" || req.status === "archived";
  return (
    <div>
      <div className="tat-track" role="img" aria-label={`${req.days_elapsed} of ${req.expected_tat_days} days used`}>
        <span className="rail" />
        <span className={cx("done", late && "late")} style={{ width: `${at}%` }} />
        <span className="pin" style={{ left: "0%" }} />
        <span className="pin target" style={{ left: `${TARGET}%` }} />
        {!closed && (
          <span className="jet" style={{ left: `${at}%` }}>
            <Plane aria-hidden className="size-[18px]" fill="currentColor" />
          </span>
        )}
      </div>
      <div className="relative mt-0.5 h-4 text-[10.5px] text-muted">
        <span className="absolute left-0">Opened</span>
        <span className="absolute -translate-x-1/2" style={{ left: `${TARGET}%` }}>
          Target
        </span>
      </div>
    </div>
  );
}

export function tatSummary(req: RequisitionTat): string {
  if (!req.expected_tat_days) return `Day ${req.days_elapsed}`;
  if (req.tat_status === "met" || req.tat_status === "missed") {
    const past = req.days_past_target ?? 0;
    return past > 0 ? `Closed ${past}d after target` : `Closed in ${req.days_elapsed}d`;
  }
  const left = req.expected_tat_days - req.days_elapsed;
  return left >= 0
    ? `Day ${req.days_elapsed} of ${req.expected_tat_days} · ${left}d left`
    : `Day ${req.days_elapsed} of ${req.expected_tat_days} · ${-left}d past target`;
}
