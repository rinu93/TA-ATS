import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseJobForm, safeNext, slugify } from "./job-input.ts";

const LOC = "11111111-1111-4111-8111-111111111111";
const NOW = new Date("2026-12-06T10:00:00Z");

function form(fields: Record<string, string | string[]>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    for (const item of Array.isArray(v) ? v : [v]) fd.append(k, item);
  }
  return fd;
}

const base = {
  title: "Senior Travel Consultant – Europe",
  employment_type: "full_time",
  workplace_type: "hybrid",
  status: "draft",
};

describe("slugify", () => {
  it("makes URL-safe slugs", () => {
    assert.equal(slugify("Senior Travel Consultant – Europe"), "senior-travel-consultant-europe");
    assert.equal(slugify("  Café Ops / Night Shift!! "), "cafe-ops-night-shift");
    assert.equal(slugify("!!!"), "");
  });
});

describe("parseJobForm", () => {
  it("reads the req open date and Expected TAT", () => {
    const r = parseJobForm(form({ ...base, opened_at: "2026-11-18", expected_tat_days: "45" }), NOW);
    assert.ok(r.ok);
    assert.equal(r.value.opened_at, "2026-11-18");
    assert.equal(r.value.expected_tat_days, 45);
  });

  it("leaves the open date to the database when blank", () => {
    const r = parseJobForm(form(base), NOW);
    assert.ok(r.ok);
    assert.equal("opened_at" in r.value, false);
    assert.equal(r.value.expected_tat_days, null);
  });

  it("rejects a bad Expected TAT or open date", () => {
    const r = parseJobForm(form({ ...base, opened_at: "18/11/2026", expected_tat_days: "0" }), NOW);
    assert.ok(!r.ok);
    assert.ok(r.errors.opened_at);
    assert.ok(r.errors.expected_tat_days);
  });

  it("accepts a minimal draft and derives the slug", () => {
    const r = parseJobForm(form(base), NOW);
    assert.ok(r.ok);
    assert.equal(r.value.slug, "senior-travel-consultant-europe");
    assert.equal(r.value.headcount, 1);
    assert.equal(r.value.show_salary, false);
    assert.deepEqual(r.value.location_ids, []);
  });

  it("requires a title and valid enums", () => {
    const r = parseJobForm(form({ employment_type: "forever", workplace_type: "moon" }), NOW);
    assert.ok(!r.ok);
    assert.ok(r.errors.title);
    assert.ok(r.errors.employment_type);
    assert.ok(r.errors.workplace_type);
  });

  it("asks for locations and a description before opening", () => {
    const r = parseJobForm(form({ ...base, status: "open" }), NOW);
    assert.ok(!r.ok);
    assert.ok(r.errors.location_ids);
    assert.ok(r.errors.description_md);
    const ok = parseJobForm(
      form({ ...base, status: "open", location_ids: [LOC], description_md: "x".repeat(60) }),
      NOW,
    );
    assert.ok(ok.ok);
  });

  it("checks salary consistency", () => {
    const r = parseJobForm(
      form({ ...base, salary_min: "20,00,000", salary_max: "10", salary_currency: "rupees", show_salary: "on" }),
      NOW,
    );
    assert.ok(!r.ok);
    assert.ok(r.errors.salary_max);
    assert.ok(r.errors.salary_currency);
    assert.ok(r.errors.show_salary);
    const ok = parseJobForm(
      form({
        ...base,
        salary_min: "2,800,000",
        salary_max: "4200000",
        salary_currency: "inr",
        salary_period: "year",
        show_salary: "on",
      }),
      NOW,
    );
    assert.ok(ok.ok);
    assert.equal(ok.value.salary_min, 2800000);
    assert.equal(ok.value.salary_currency, "INR");
  });

  it("rejects past closing dates for open jobs and bad ids", () => {
    const r = parseJobForm(
      form({
        ...base,
        status: "open",
        location_ids: [LOC],
        description_md: "x".repeat(60),
        closes_at: "2026-01-01",
        department_id: "not-a-uuid",
      }),
      NOW,
    );
    assert.ok(!r.ok);
    assert.ok(r.errors.closes_at);
    assert.ok(r.errors.department_id);
  });

  it("ignores injected location values that are not ids", () => {
    const r = parseJobForm(form({ ...base, location_ids: [LOC, "x' or 1=1"] }), NOW);
    assert.ok(r.ok);
    assert.deepEqual(r.value.location_ids, [LOC]);
  });
});

describe("safeNext", () => {
  it("only allows ATS paths", () => {
    assert.equal(safeNext("/ats/jobs?x=1"), "/ats/jobs?x=1");
    assert.equal(safeNext("https://evil.example/ats"), "/ats");
    assert.equal(safeNext("//evil.example/ats"), "/ats");
    assert.equal(safeNext("/ats\\..\\evil"), "/ats");
    assert.equal(safeNext("/jobs"), "/ats");
    assert.equal(safeNext("/ats/login"), "/ats");
    assert.equal(safeNext(null), "/ats");
  });
});
