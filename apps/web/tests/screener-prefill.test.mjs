import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  PREFILL_STORAGE_KEY,
  buildPrefillFromProfile,
  clearScreenerPrefill,
  loadScreenerPrefill,
  matchPrefillToInputs,
  saveScreenerPrefill,
} from "../src/lib/screener-prefill.ts";

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    size: () => map.size,
  };
}

const SAMPLE_PROFILE = {
  region: "Global",
  age: "29",
  incomeBand: "25_45k",
  incomeAmount: "32000",
  incomeCurrency: "USD",
  student: "yes",
  senior: "no",
  lifeEvent: "",
};

test("buildPrefillFromProfile extracts only valid non-empty fields", () => {
  assert.deepEqual(buildPrefillFromProfile(SAMPLE_PROFILE), {
    age: 29,
    incomeAmount: 32000,
    incomeCurrency: "USD",
    student: true,
    senior: false,
  });
  assert.deepEqual(
    buildPrefillFromProfile({ ...SAMPLE_PROFILE, age: "200", incomeAmount: "-5", student: "", senior: "" }),
    {},
  );
});

test("save, load, and clear use tab-scoped storage key and reject malformed payloads", () => {
  const store = createMemoryStorage();
  assert.equal(saveScreenerPrefill(SAMPLE_PROFILE, store), true);
  assert.equal(store.size(), 1);
  assert.deepEqual(loadScreenerPrefill(store), {
    age: 29,
    incomeAmount: 32000,
    incomeCurrency: "USD",
    student: true,
    senior: false,
  });

  clearScreenerPrefill(store);
  assert.equal(loadScreenerPrefill(store), null);
  assert.equal(store.size(), 0);

  store.setItem(PREFILL_STORAGE_KEY, "{broken json");
  assert.equal(loadScreenerPrefill(store), null);
});

test("matchPrefillToInputs respects input types and currency matching", () => {
  const prefill = buildPrefillFromProfile(SAMPLE_PROFILE);
  const matched = matchPrefillToInputs(prefill, [
    { id: "age", type: "int" },
    { id: "annual_income", type: "money", currency: "USD" },
    { id: "household_income", type: "money", currency: "EUR" },
    { id: "is_student", type: "bool" },
    { id: "over_65", type: "bool" },
    { id: "unrelated", type: "bool" },
  ]);
  assert.deepEqual(matched, {
    age: 29,
    annual_income: 32000,
    is_student: true,
    over_65: false,
  });
});

test("UI integrates opt-in checkbox and Clear pre-filled answers banner without URL PII", () => {
  const screener = fs.readFileSync("apps/web/src/app/life-event-screener.tsx", "utf8");
  const checker = fs.readFileSync("apps/web/src/app/programs/detail/eligibility-check.tsx", "utf8");
  assert.match(screener, /Reuse my answers on program pages for this tab/);
  assert.match(screener, /useState\(false\)/);
  assert.match(checker, /t\("checker\.prefilled_clear"\)/);
  assert.match(checker, /clearScreenerPrefill\(\)/);
});

test("restoring saved answers drops the pre-filled IDs, so Clear cannot wipe them", () => {
  const checker = fs.readFileSync("apps/web/src/app/programs/detail/eligibility-check.tsx", "utf8");
  const onRestore = checker.match(/onRestore=\{\(count\) => \{([^}]*)\}\}/);
  assert.ok(onRestore);
  assert.match(onRestore[1], /setPrefilledIds\(\[\]\)/);
});
