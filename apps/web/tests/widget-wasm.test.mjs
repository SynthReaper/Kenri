import assert from "node:assert/strict";
import {
  existsSync,
  readFileSync,
} from "node:fs";
import test from "node:test";

const output = new URL(
  "../out/widget/",
  import.meta.url,
);

if (!existsSync(new URL("kenri.wasm", output))) {
  throw new Error(
    "Widget build output is missing. Run " +
      "'pnpm --dir apps/web build' before running web tests.",
  );
}

const core = await import(
  new URL("checker-core.mjs", output).href
);

const { loadWasmEngine } = await import(
  new URL("wasm-loader.mjs", output).href
);

test("standalone widget evaluates real Go WASM decisions", async (t) => {
  const fetchMock = t.mock.method(
    globalThis,
    "fetch",
    async (url, options) => {
      assert.equal(
        String(url),
        new URL("kenri.wasm", output).href,
      );

      assert.equal(
        options.credentials,
        "omit",
      );

      assert.equal(
        options.referrerPolicy,
        "no-referrer",
      );

      return new Response(
        readFileSync(new URL(url)),
      );
    },
  );

  const first = loadWasmEngine();
  const second = loadWasmEngine();

  assert.equal(
    first,
    second,
    "Widget instances must share initialization",
  );

  const evaluator = await first;

  assert.equal(
    typeof evaluator,
    "function",
  );

  assert.equal(
    fetchMock.mock.callCount(),
    1,
  );

  const fixture = JSON.parse(
    readFileSync(
      new URL(
        "../../../spec/conformance/v0-basic.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );

  const config = {
    rulepack_spec: fixture.rulepack,

    // Explicit deadline for historical conformance test cases.
    review_due: fixture.vectors
      .map((vector) => vector.as_of)
      .sort()
      .at(-1),

    questions_spec: Object.fromEntries(
      fixture.rulepack.inputs.map(
        ({ id }) => [
          id,
          { label: id },
        ],
      ),
    ),
  };

  for (const vector of fixture.vectors) {
    await t.test(vector.name, () => {
      const form = new FormData();

      for (const [id, value] of Object.entries(vector.inputs)) {
        form.set(
          id,
          typeof value === "boolean"
            ? value
              ? "yes"
              : "no"
            : String(value),
        );
      }

      const answers = core.collectAnswers(
        config,
        form,
      );

      assert.deepEqual(
        { ...answers },
        vector.inputs,
        "Form conversion must preserve engine inputs",
      );

      const result = core.evaluateLocal(
        config,
        answers,
        evaluator,
        vector.as_of,
      );

      assert.equal(
        result.outcome,
        vector.expected_outcome,
      );

      assert.deepEqual(
        result.missing_inputs,
        vector.expected_missing_inputs,
      );

      assert.equal(
        result.rulepack_digest,
        vector.expected_rulepack_digest,
      );

      assert.equal(
        result.decision_digest,
        vector.expected_decision_digest,
      );
    });
  }

  assert.equal(
    fetchMock.mock.callCount(),
    1,
    "Evaluation must not request additional assets",
  );
});