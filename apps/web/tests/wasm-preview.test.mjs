import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { programs } from "../src/lib/programs.ts";

test("directory has zero hardcoded programs and dynamic detail route exports", () => {
  assert.equal(programs.length, 0);
  const output = new URL("../out/", import.meta.url);
  assert.ok(existsSync(new URL("programs/detail/index.html", output)));
  const checks = JSON.parse(readFileSync(new URL("checks.json", output)));
  assert.ok(Object.keys(checks).length >= 3);
  for (const [slug, entry] of Object.entries(checks)) {
    assert.ok(entry.rulepack?.id, slug);
    assert.match(entry.review_due, /^\d{4}-\d{2}-\d{2}$/);
  }
});

test("the exported Go WASM evaluates benefit-specific rules", async () => {
  const output = new URL("../out/", import.meta.url);
  const readAsset = (name) => readFileSync(new URL(name, output));
  const checks = JSON.parse(readAsset("checks.json"));
  createRequire(import.meta.url)(fileURLToPath(new URL("kenri-wasm-runtime.js", output)));
  const go = new globalThis.Go();
  const { instance } = await WebAssembly.instantiate(readAsset("kenri.wasm"), go.importObject);
  void go.run(instance);

  const evaluate = (slug, inputs) => {
    const { rulepack } = checks[slug];
    return JSON.parse(globalThis.kenriEvaluate(JSON.stringify(rulepack), JSON.stringify(inputs), rulepack.effective.from));
  };
  assert.equal(evaluate("tv-licence", { age: 75, receives_pension_credit: true }).outcome, "eligible");
  assert.equal(evaluate("tv-licence", { age: 74, receives_pension_credit: true }).outcome, "ineligible");
  assert.deepEqual(evaluate("tv-licence", { age: 80, receives_pension_credit: false }).missing_inputs, ["partner_receives_pension_credit"]);

  const savings = { universal_credit: true, pay_threshold: true, lives_in_uk: false };
  assert.deepEqual(evaluate("help-to-save", savings).missing_inputs, ["overseas_exception"]);
  assert.equal(evaluate("help-to-save", { ...savings, overseas_exception: true }).outcome, "eligible");
  assert.equal(evaluate("help-to-save", { ...savings, lives_in_uk: true, pay_threshold: false }).outcome, "ineligible");

  const dental = { other_private_coverage: false, no_own_pension_coverage: false, tax_returns_filed: true, tax_residency: true, income_below_limit: true };
  assert.deepEqual(evaluate("canada-dental", dental).missing_inputs, ["retired_pension_exception"]);
  assert.equal(evaluate("canada-dental", { ...dental, retired_pension_exception: true }).outcome, "eligible");
  assert.equal(evaluate("canada-dental", { ...dental, other_private_coverage: true, retired_pension_exception: true }).outcome, "ineligible");
  assert.equal(evaluate("canada-dental", { ...dental, no_own_pension_coverage: true, income_below_limit: false }).outcome, "ineligible");
});
