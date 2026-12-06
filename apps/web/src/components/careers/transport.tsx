import { Bus, Plane, Sailboat, TrainFront, type LucideIcon } from "lucide-react";

/** Every way people travel with us, each with its own little motion. */
export type TransportKind = "plane" | "train" | "bus" | "boat";

const KINDS: Record<TransportKind, { icon: LucideIcon; motion: string; label: string }> = {
  plane: { icon: Plane, motion: "anim-fly", label: "Flights" },
  train: { icon: TrainFront, motion: "anim-rail", label: "Trains" },
  bus: { icon: Bus, motion: "anim-drive", label: "Buses" },
  boat: { icon: Sailboat, motion: "anim-sail", label: "Cruises" },
};

export const TRANSPORT_ORDER: TransportKind[] = ["plane", "train", "bus", "boat"];

export function transportLabel(kind: TransportKind): string {
  return KINDS[kind].label;
}

/** An animated transport icon. Decorative unless given a label. */
export function TransportIcon({ kind, className = "size-5" }: { kind: TransportKind; className?: string }) {
  const { icon: Icon, motion } = KINDS[kind];
  return (
    <span aria-hidden className={`inline-flex ${motion}`}>
      <Icon className={className} />
    </span>
  );
}

/** A round glass badge holding an animated transport icon. */
export function TransportBadge({ kind, className = "" }: { kind: TransportKind; className?: string }) {
  return (
    <span
      aria-hidden
      className={`glass-card inline-flex size-11 shrink-0 items-center justify-center rounded-2xl text-brand ${className}`}
    >
      <TransportIcon kind={kind} />
    </span>
  );
}

/**
 * A decorative band where a plane, a train and a bus cross the screen on
 * their own lanes: sky, rails and road.
 */
export function TransitBand({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden className={`pointer-events-none relative h-24 overflow-hidden ${className}`}>
      {/* Sky trail */}
      <div className="absolute inset-x-0 top-5 border-t border-dashed border-brand/25" />
      {/* Rails */}
      <div className="absolute inset-x-0 top-[3.25rem] h-1.5 border-y border-brand/30" />
      {/* Road */}
      <div className="absolute inset-x-0 bottom-3 border-t-2 border-dashed border-ink/15" />

      <span className="transit-lane top-1 text-brand" style={{ ["--dur" as string]: "18s" }}>
        <span className="anim-fly inline-flex">
          <Plane className="size-6 rotate-45" />
        </span>
      </span>
      <span className="transit-lane top-[2.15rem] text-accent" style={{ ["--dur" as string]: "26s", ["--delay" as string]: "-9s" }}>
        <span className="anim-rail inline-flex">
          <TrainFront className="size-6" />
        </span>
      </span>
      <span className="transit-lane bottom-4 text-ink/70" style={{ ["--dur" as string]: "34s", ["--delay" as string]: "-20s" }}>
        <span className="anim-drive inline-flex">
          <Bus className="size-6" />
        </span>
      </span>
    </div>
  );
}
