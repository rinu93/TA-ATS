// Time helpers for scheduling, with the time zone passed in explicitly so the
// same code serves the ATS and the public self-schedule page. Pure: no
// framework imports, so it is unit-tested with node --test.

export interface ZonedParts {
  /** YYYY-MM-DD in the zone. */
  date: string;
  /** HH:MM (24h) in the zone. */
  time: string;
  /** Minutes since local midnight. */
  minutes: number;
  /** ISO weekday, 1 = Monday ... 7 = Sunday. */
  isoWeekday: number;
}

const WEEKDAY: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

export function zonedParts(iso: string | Date, timeZone: string): ZonedParts {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
    })
      .formatToParts(typeof iso === "string" ? new Date(iso) : iso)
      .map((p) => [p.type, p.value]),
  );
  const hour = Number(parts.hour) % 24;
  const minute = Number(parts.minute);
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${String(hour).padStart(2, "0")}:${parts.minute}`,
    minutes: hour * 60 + minute,
    isoWeekday: WEEKDAY[parts.weekday] ?? 0,
  };
}

/** Minutes the zone is ahead of UTC at an instant. */
export function zoneOffsetMinutes(at: Date, timeZone: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return Math.round((asUtc - at.getTime()) / 60_000);
}

/** Wall time in the zone ("YYYY-MM-DD", "HH:MM") as an ISO instant. */
export function zonedToInstant(date: string, time: string, timeZone: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const guess = Date.parse(`${date}T${time}:00Z`);
  if (Number.isNaN(guess)) return null;
  // Two passes handle a DST change between the guess and the answer.
  let at = guess - zoneOffsetMinutes(new Date(guess), timeZone) * 60_000;
  at = guess - zoneOffsetMinutes(new Date(at), timeZone) * 60_000;
  return new Date(at).toISOString();
}

/** Add days to a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** ISO weekday of a YYYY-MM-DD date. */
export function isoWeekdayOf(date: string): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

/** The Monday of the week containing `date`. */
export function weekStart(date: string): string {
  return addDays(date, 1 - isoWeekdayOf(date));
}

/**
 * The Monday of the week a "this week" summary should cover: this week while
 * any of its working days are left, otherwise next week. On a Sunday with
 * Monday to Friday working days, that is tomorrow's week.
 */
export function upcomingWorkWeek(today: string, workDays: number[]): { monday: string; next: boolean } {
  const monday = weekStart(today);
  const weekday = isoWeekdayOf(today);
  return workDays.some((d) => d >= weekday) ? { monday, next: false } : { monday: addDays(monday, 7), next: true };
}

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function minutesToTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** "Tue 9 Dec" */
export function dayLabel(date: string): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

/** "Tue 9 Dec, 15:00" in the zone. */
export function slotLabel(iso: string, timeZone: string): string {
  const p = zonedParts(iso, timeZone);
  return `${dayLabel(p.date)}, ${p.time}`;
}

/** "15:00–16:30" in the zone. */
export function rangeLabel(startIso: string, endIso: string, timeZone: string): string {
  return `${zonedParts(startIso, timeZone).time}–${zonedParts(endIso, timeZone).time}`;
}

export function durationLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

// ---------------------------------------------------------------------------
// Ranking suggested slots
// ---------------------------------------------------------------------------
export interface SuggestedSlot {
  starts_at: string;
  ends_at: string;
  room_id: string | null;
  room_name: string | null;
  panel_load: number;
}

export interface RankedOption {
  slot: SuggestedSlot;
  reason: string;
}

/**
 * Up to three distinct options: the earliest slot (fastest for TAT), the
 * lightest panel load, and the earliest on a different day. Slots arrive
 * sorted by time.
 */
export function bestOptions(slots: SuggestedSlot[], timeZone: string): RankedOption[] {
  if (slots.length === 0) return [];
  const picked: RankedOption[] = [];
  const has = (s: SuggestedSlot) => picked.some((p) => p.slot.starts_at === s.starts_at);

  const earliest = slots[0];
  picked.push({ slot: earliest, reason: "Earliest: best for TAT" });

  const minLoad = Math.min(...slots.map((s) => s.panel_load));
  const lightest = slots.find((s) => s.panel_load === minLoad && !has(s));
  if (lightest && lightest.panel_load < earliest.panel_load) {
    picked.push({ slot: lightest, reason: "Lightest week for the panel" });
  }

  const firstDay = zonedParts(earliest.starts_at, timeZone).date;
  const otherDay = slots.find((s) => !has(s) && zonedParts(s.starts_at, timeZone).date !== firstDay);
  if (otherDay) picked.push({ slot: otherDay, reason: "Next day, if today is tight" });

  for (const s of slots) {
    if (picked.length >= 3) break;
    if (!has(s)) picked.push({ slot: s, reason: "Also free" });
  }
  return picked.slice(0, 3);
}

// ---------------------------------------------------------------------------
// Calendar files (RFC 5545)
// ---------------------------------------------------------------------------
export interface CalendarEvent {
  uid: string;
  start: string;
  end: string;
  summary: string;
  description?: string;
  location?: string;
  url?: string;
  status?: "CONFIRMED" | "CANCELLED";
  sequence?: number;
  stamp?: string;
}

function icsDate(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function icsText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Fold lines longer than 75 octets, as the spec requires. */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let current = "";
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > (out.length === 0 ? 75 : 74)) {
      out.push(current);
      current = "";
      size = 0;
    }
    current += ch;
    size += n;
  }
  out.push(current);
  return out.join("\r\n ");
}

export function buildIcs(event: CalendarEvent): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Tripigo//Talent Scheduler//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${event.status === "CANCELLED" ? "CANCEL" : "PUBLISH"}`,
    "BEGIN:VEVENT",
    `UID:${event.uid}`,
    `DTSTAMP:${icsDate(event.stamp ?? new Date().toISOString())}`,
    `DTSTART:${icsDate(event.start)}`,
    `DTEND:${icsDate(event.end)}`,
    `SUMMARY:${icsText(event.summary)}`,
    ...(event.description ? [`DESCRIPTION:${icsText(event.description)}`] : []),
    ...(event.location ? [`LOCATION:${icsText(event.location)}`] : []),
    ...(event.url ? [`URL:${event.url}`] : []),
    `STATUS:${event.status ?? "CONFIRMED"}`,
    `SEQUENCE:${event.sequence ?? 0}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Whole days from now until `iso` (negative when past), rounded up. */
export function daysUntil(iso: string, now: number = Date.now()): number {
  return Math.ceil((Date.parse(iso) - now) / 86_400_000);
}
