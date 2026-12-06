import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

test("the exported portal uses the Go engine and the sourced rulepack", async () => {
  const output = new URL("../out/", import.meta.url);
  const readAsset = (name) => readFileSync(new URL(name, output));
  const { rulepack, review_due: reviewDue } = JSON.parse(readAsset("tv-licence.json"));
  assert.equal(rulepack.id, "uk.tv-licensing.over-75");
  assert.equal(rulepack.status, "draft");
  assert.match(reviewDue, /^\d{4}-\d{2}-\d{2}$/);

  createRequire(import.meta.url)(fileURLToPath(new URL("kenri-wasm-runtime.js", output)));
  const go = new globalThis.Go();
  const { instance } = await WebAssembly.instantiate(readAsset("kenri.wasm"), go.importObject);
  void go.run(instance);

  const evaluate = (inputs) => JSON.parse(globalThis.kenriEvaluate(
    JSON.stringify(rulepack), JSON.stringify(inputs), rulepack.effective.from,
  ));
  assert.equal(evaluate({ age: 75, receives_pension_credit: true }).outcome, "eligible");
  assert.equal(evaluate({ age: 74, receives_pension_credit: true }).outcome, "ineligible");
  assert.equal(evaluate({ age: 80, partner_receives_pension_credit: true }).outcome, "eligible");
  assert.deepEqual(evaluate({ age: 80, receives_pension_credit: false }).missing_inputs, ["partner_receives_pension_credit"]);
});
