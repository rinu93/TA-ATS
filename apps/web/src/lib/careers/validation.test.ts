// Runs shared/validation-cases.json against the TypeScript validator.
// `npm test` (node --test with type stripping; no extra dependencies).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import type { FieldOption, FieldType } from "./types.ts";
import { validateValue } from "./validation.ts";

interface Case {
  field_type: FieldType;
  required: boolean;
  expect_error: boolean;
  value?: unknown;
  value_repeat?: { char: string; count: number };
}

const shared = JSON.parse(
  readFileSync(new URL("../../../../../shared/validation-cases.json", import.meta.url), "utf8"),
) as { options: FieldOption[]; cases: Case[] };

for (const [i, c] of shared.cases.entries()) {
  const value = c.value_repeat ? c.value_repeat.char.repeat(c.value_repeat.count) : c.value;
  const label = `${i}: ${c.field_type} ${JSON.stringify(value)?.slice(0, 30)} required=${c.required}`;
  test(label, () => {
    const result = validateValue(c.field_type, value ?? null, {
      required: c.required,
      options: shared.options,
    });
    assert.equal(result !== null, c.expect_error, String(result));
  });
}
