import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

test("dynamic detail route and bundled checks are exported", () => {
  const output = new URL("../out/", import.meta.url);
  assert.ok(existsSync(new URL("programs/detail/index.html", output)));
  const checks = JSON.parse(readFileSync(new URL("checks.json", output)));
  assert.ok(Object.keys(checks).length >= 3);
  for (const [slug, entry] of Object.entries(checks)) {
    assert.ok(entry.rulepack?.id, slug);
    assert.match(entry.review_due, /^\d{4}-\d{2}-\d{2}$/);
  }
});

test("the exported Go WASM evaluates benefit-specific rules", async (t) => {
  const output = new URL("../out/", import.meta.url);
  const readAsset = (name) => readFileSync(new URL(name, output));
  const checks = JSON.parse(readAsset("checks.json"));
  createRequire(import.meta.url)(fileURLToPath(new URL("kenri-wasm-runtime.js", output)));
  const go = new globalThis.Go();
  const { instance } = await WebAssembly.instantiate(readAsset("kenri.wasm"), go.importObject);
  void go.run(instance);

  await t.test("WASM exports reject non-string arguments without stopping the runtime", () => {
    const { rulepack } = checks["tv-licence"];
    const pack = JSON.stringify(rulepack);
    const packs = JSON.stringify([rulepack]);
    const inputs = JSON.stringify({ age: 75, receives_pension_credit: true });
    const date = rulepack.effective.from;
    const calls = {
      kenriEvaluate: [pack, inputs, date],
      kenriScreen: [packs, "", inputs, date],
      kenriScreenExplicit: [packs, "", inputs, date],
      kenriEvaluateBundle: [packs, inputs, date],
      kenriSimulate: [pack, inputs, date, date],
    };

    const badValues = [null, 42, undefined, false, {}];
    for (const [name, args] of Object.entries(calls)) {
      const call = globalThis[name];
      assert.match(JSON.parse(call(...args.slice(0, -1))).error, /^expected \(/, name);
      for (let i = 0; i <= args.length; i++) {
        const invalid = [...args];
        invalid[i] = badValues[i];
        assert.deepEqual(JSON.parse(call(...invalid)), { error: `argument ${i + 1} must be a string` }, name);
      }
      const result = call(...args);
      assert.equal(JSON.parse(result).error, undefined, name);
      assert.equal(call(...args, undefined), result, name);
      assert.equal(call(...args, null), result, name);
    }

    assert.deepEqual(JSON.parse(globalThis.kenriEvaluate(1n, inputs, date)), { error: "argument 1 must be a string" });
    assert.equal(JSON.parse(globalThis.kenriEvaluate(pack, inputs, date)).outcome, "eligible");
  });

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

  const screened = JSON.parse(globalThis.kenriScreen(
    JSON.stringify([checks["tv-licence"].rulepack, checks["help-to-save"].rulepack, checks["canada-dental"].rulepack]),
    "",
    JSON.stringify({ age: 80, receives_pension_credit: true }),
    checks["tv-licence"].rulepack.effective.from,
  ));
  assert.equal(screened.length, 3);
  const byScheme = Object.fromEntries(screened.map((decision) => [decision.scheme_id, decision]));
  assert.equal(byScheme["uk.tv-licensing.over-75"].outcome, "eligible");
  assert.equal(byScheme["uk.hmrc.help-to-save"].outcome, "needs_info");
  assert.ok(byScheme["uk.hmrc.help-to-save"].missing_inputs.includes("universal_credit"));
  assert.equal(byScheme["ca.federal.dental-care"].outcome, "needs_info");
  const verifiedDecision = JSON.parse(
    globalThis.kenriEvaluate(
      JSON.stringify(checks["tv-licence"].rulepack),
      JSON.stringify({ age: 75, receives_pension_credit: true }),
      checks["tv-licence"].rulepack.effective.from,
      JSON.stringify({ provenances: { age: "verified", receives_pension_credit: "verified" } }),
    ),
  );
  assert.equal(verifiedDecision.assurance, "verified");

  const simRulepack = {
    schema_version: 1,
    id: "test.wasm.simulate",
    version: "1.0.0",
    status: "draft",
    jurisdiction: "us",
    authority: "Test Authority",
    effective: { from: "2025-01-01", to: "2027-12-31" },
    inputs: [{ id: "income", type: "int" }],
    parameters: [
      {
        id: "cap",
        type: "int",
        source: "s1",
        clause: "c1",
        values: [{ from: "2025-01-01", to: "2026-06-30", value: 1000 }],
      },
    ],
    criteria: [{ id: "below_cap", kind: "require", source: "s1", clause: "c1", when: "income <= cap" }],
  };
  const sim = JSON.parse(
    globalThis.kenriSimulate(
      JSON.stringify(simRulepack),
      JSON.stringify({ income: 500 }),
      "2026-06-29",
      "2026-07-02",
      "1d",
    ),
  );
  assert.equal(sim.points[0].outcome, "eligible");
  assert.deepEqual(sim.upcoming_cliff_dates, ["2026-07-01"]);

  const simErr = JSON.parse(
    globalThis.kenriSimulate(
      JSON.stringify(simRulepack),
      JSON.stringify({ income: 500 }),
      "2026-07-02",
      "2026-06-01",
      "1d",
    ),
  );
  assert.match(simErr.error, /from must be on or before to/);

  await t.test("shared JSON interaction bundle conformance", async (t) => {
    const fixture = JSON.parse(readFileSync(
      new URL("../../../spec/conformance/bundles/v1-interactions.json", import.meta.url),
      "utf8",
    ));
    assert.ok(fixture.vectors.length > 0, "Missing bundle vectors");
    const evaluateBundle = (rulepacks, inputs, asOf) => JSON.parse(
      globalThis.kenriEvaluateBundle(JSON.stringify(rulepacks), JSON.stringify(inputs), asOf),
    );
    for (const vector of fixture.vectors) {
      await t.test(vector.name, () => {
        const result = evaluateBundle(fixture.rulepacks, vector.inputs, vector.as_of);
        assert.ok(Array.isArray(result), result.error);
        assert.deepEqual(result.map(({ scheme_id, outcome, missing_inputs, interactions }) => ({
          scheme_id, outcome, missing_inputs,
          ...(interactions ? { interactions } : {}),
        })), vector.expected);
        assert.deepEqual(
          evaluateBundle([...fixture.rulepacks].reverse(), vector.inputs, vector.as_of),
          result,
        );
      });
    }
    const [a, b] = fixture.rulepacks.slice(0, 2).map((rp) => ({ ...rp }));
    a.interactions = [{ type: "excludes", scheme_id: b.id }];
    b.interactions = [{ type: "excludes", scheme_id: a.id }];
    assert.match(evaluateBundle([a, b], {}, "2026-06-30").error, /interaction cycle/);
    assert.match(evaluateBundle([a], {}, "2026-06-30").error, /missing scheme/);
    a.effective = { from: "2025-01-01", to: "2026-06-30" };
    b.effective = { from: "2026-07-01" };
    const disjoint = evaluateBundle([b, a], { local_path: true }, "2026-06-30");
    assert.deepEqual(disjoint.map(({ outcome, interactions }) => [outcome, interactions[0].result]), [
      ["eligible", 0],
      ["not_in_force", 1],
    ]);
  });

  await t.test("shared JSON decision conformance", async (t) => {
    const conformanceDir = new URL("../../../spec/conformance/", import.meta.url);
    const fixtureNames = readdirSync(conformanceDir).filter((name) => name.endsWith(".json")).sort();
    assert.ok(fixtureNames.length >= 4, `Expected v0 + v1 conformance files, found ${fixtureNames.join(", ")}`);

    for (const fixtureName of fixtureNames) {
      await t.test(fixtureName, async (t) => {
        const fixture = JSON.parse(readFileSync(new URL(fixtureName, conformanceDir), "utf8"));
        assert.ok(fixture.rulepack, "Missing shared rulepack");
        assert.ok(Array.isArray(fixture.vectors) && fixture.vectors.length > 0, "No conformance vectors found");

        for (const vector of fixture.vectors) {
          await t.test(vector.name, () => {
            assert.equal(vector.scheme_id, fixture.rulepack.id);
            const decision = JSON.parse(
              globalThis.kenriEvaluate(
                JSON.stringify(fixture.rulepack),
                JSON.stringify(vector.inputs),
                vector.as_of,
                vector.options ? JSON.stringify(vector.options) : undefined,
              ),
            );

            if (vector.expected_error) {
              assert.ok(Object.hasOwn(decision, "error"), "Expected WASM error payload");
              assert.match(decision.error, new RegExp(vector.expected_error));
              return;
            }

            assert.equal(typeof vector.expected_outcome, "string");
            assert.ok(Array.isArray(vector.expected_missing_inputs), "Missing expected_missing_inputs");
            assert.match(vector.expected_rulepack_digest, /^[a-f0-9]{64}$/);
            assert.match(vector.expected_decision_digest, /^[a-f0-9]{64}$/);
            assert.ok(!Object.hasOwn(decision, "error"), `WASM evaluation failed: ${decision.error}`);
            assert.equal(decision.outcome, vector.expected_outcome, "Outcome mismatch");
            assert.deepEqual(decision.missing_inputs, vector.expected_missing_inputs, "Missing inputs mismatch");
            assert.equal(decision.rulepack_digest, vector.expected_rulepack_digest, "Rulepack digest mismatch");
            assert.equal(decision.decision_digest, vector.expected_decision_digest, "Decision digest mismatch");

            if (Array.isArray(vector.expected_hints)) {
              assert.equal(decision.hints?.length, vector.expected_hints.length, "Hint count mismatch");
              for (let i = 0; i < vector.expected_hints.length; i += 1) {
                assert.equal(decision.hints[i].field, vector.expected_hints[i].field);
                assert.equal(decision.hints[i].change, vector.expected_hints[i].change);
                assert.equal(decision.hints[i].value, vector.expected_hints[i].value);
              }
            }
          });
        }
      });
    }
  });
});
