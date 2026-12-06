import assert from "node:assert/strict";
import { test } from "node:test";

import {
  addDays,
  bestOptions,
  buildIcs,
  isoWeekdayOf,
  rangeLabel,
  slotLabel,
  upcomingWorkWeek,
  weekStart,
  zonedParts,
  zonedToInstant,
  type SuggestedSlot,
} from "./time.ts";

const IST = "Asia/Kolkata";

test("zoned parts and instants round-trip in IST", () => {
  const iso = zonedToInstant("2026-12-08", "15:00", IST);
  assert.equal(iso, "2026-12-08T09:30:00.000Z");
  const p = zonedParts(iso!, IST);
  assert.deepEqual(p, { date: "2026-12-08", time: "15:00", minutes: 900, isoWeekday: 2 });
  assert.equal(zonedToInstant("2026-12-08", "25:00", IST), null);
  assert.equal(zonedToInstant("8 Dec", "15:00", IST), null);
});

test("instants respect daylight saving in other zones", () => {
  assert.equal(zonedToInstant("2026-07-01", "09:00", "Europe/London"), "2026-07-01T08:00:00.000Z");
  assert.equal(zonedToInstant("2026-12-01", "09:00", "Europe/London"), "2026-12-01T09:00:00.000Z");
});

test("date arithmetic", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(isoWeekdayOf("2026-12-06"), 7); // a Sunday
  assert.equal(weekStart("2026-12-06"), "2026-11-30");
  assert.equal(weekStart("2026-12-07"), "2026-12-07");
});

test("labels", () => {
  assert.equal(slotLabel("2026-12-08T09:30:00Z", IST), "Tue 8 Dec, 15:00");
  assert.equal(rangeLabel("2026-12-08T09:30:00Z", "2026-12-08T11:00:00Z", IST), "15:00–16:30");
});

function slot(iso: string, load: number): SuggestedSlot {
  return { starts_at: iso, ends_at: iso, room_id: null, room_name: null, panel_load: load };
}

test("best options: earliest, lightest load, another day", () => {
  const slots = [
    slot("2026-12-08T04:30:00Z", 4), // Tue 10:00
    slot("2026-12-08T05:00:00Z", 4),
    slot("2026-12-08T09:30:00Z", 2), // lighter
    slot("2026-12-09T04:30:00Z", 3), // Wed
  ];
  const best = bestOptions(slots, IST);
  assert.deepEqual(
    best.map((b) => [b.slot.starts_at, b.reason]),
    [
      ["2026-12-08T04:30:00Z", "Earliest: best for TAT"],
      ["2026-12-08T09:30:00Z", "Lightest week for the panel"],
      ["2026-12-09T04:30:00Z", "Next day, if today is tight"],
    ],
  );
  assert.deepEqual(bestOptions([], IST), []);
  assert.equal(bestOptions(slots.slice(0, 2), IST).length, 2);
});

test("calendar file is valid, escaped and folded", () => {
  const ics = buildIcs({
    uid: "abc@tripigo",
    start: "2026-12-08T09:30:00Z",
    end: "2026-12-08T11:00:00Z",
    stamp: "2026-12-06T00:00:00Z",
    summary: "HM Interview, Tripigo; Senior Backend Engineer",
    location: "Tripigo HQ, Taramani, Chennai",
    description: "Meet Imran and Arjun.\nBring a photo ID. ".repeat(4),
  });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART:20261208T093000Z\r\n/);
  assert.match(ics, /DTEND:20261208T110000Z\r\n/);
  assert.match(ics, /SUMMARY:HM Interview\\, Tripigo\\; Senior Backend Engineer\r\n/);
  assert.match(ics, /METHOD:PUBLISH/);
  for (const line of ics.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  assert.ok(ics.includes("\r\n "), "long description is folded");
  assert.match(buildIcs({ uid: "x", start: "2026-12-08T09:30:00Z", end: "2026-12-08T11:00:00Z", summary: "x", status: "CANCELLED" }), /METHOD:CANCEL/);
});

test("upcoming work week: skips a week whose working days are over", () => {
  const weekdays = [1, 2, 3, 4, 5];
  assert.deepEqual(upcomingWorkWeek("2026-12-04", weekdays), { monday: "2026-11-30", next: false }); // Friday
  assert.deepEqual(upcomingWorkWeek("2026-12-05", weekdays), { monday: "2026-12-07", next: true }); // Saturday
  assert.deepEqual(upcomingWorkWeek("2026-12-06", weekdays), { monday: "2026-12-07", next: true }); // Sunday
  assert.deepEqual(upcomingWorkWeek("2026-12-05", [1, 2, 3, 4, 5, 6]), { monday: "2026-11-30", next: false });
});
