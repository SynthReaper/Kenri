import assert from "node:assert/strict";
import test from "node:test";

test("widget registration and initialization", async (t) => {
  const registry = new Map();

  const names = [
    "HTMLElement",
    "customElements",
    "kenriEvaluate",
  ];

  const originals = new Map(
    names.map((name) => [
      name,
      Object.getOwnPropertyDescriptor(
        globalThis,
        name,
      ),
    ]),
  );

  try {
    globalThis.HTMLElement = class {
      isConnected = true;

      attachShadow(options) {
        this.shadowOptions = options;

        this.shadowRoot = {
          replaceChildren() {},
        };

        return this.shadowRoot;
      }
    };

    globalThis.customElements = {
      get(name) {
        return registry.get(name);
      },

      define(name, constructor) {
        assert.equal(registry.has(name), false);
        registry.set(name, constructor);
      },
    };

    // Stub the already initialized local WASM evaluator.
    globalThis.kenriEvaluate = () =>
      JSON.stringify({
        outcome: "eligible",
        criteria: [],
        missing_inputs: [],
      });

    const { KenriCheck } = await import(
      "../../../packages/sdk-ts/widget/kenri-check.mjs"
    );

    function fixture(reviewDue) {
      return {
        rulepack_spec: {
          id: "example.widget",
          status: "reviewed",
          inputs: [
            {
              id: "age",
              type: "int",
            },
          ],
        },

        review_due: reviewDue,

        questions_spec: {
          age: {
            label: "Your age",
            min: 0,
          },
        },
      };
    }

    async function initializeWidget(config) {
      const widget = new KenriCheck();

      widget.isConnected = false;

      const messages = [];
      let renderCount = 0;

      // Observe actual initialization behaviour
      // without requiring a browser DOM.
      widget.showMessage = (
        message,
        error = false,
      ) => {
        messages.push({ message, error });
      };

      widget.render = () => {
        renderCount++;
      };

      widget.config = config;
      widget.isConnected = true;

      await widget.initialize();

      return {
        widget,
        messages,
        renderCount,
      };
    }

    await t.test(
      "registers its custom element",
      () => {
        assert.equal(
          registry.get("kenri-check"),
          KenriCheck,
        );

        const widget = new KenriCheck();

        assert.deepEqual(
          widget.shadowOptions,
          { mode: "open" },
        );

        assert.equal(widget.config, null);
      },
    );

    await t.test(
      "initializes with a valid future review deadline",
      async () => {
        const result = await initializeWidget(
          fixture("2099-12-31"),
        );

        assert.equal(
          result.renderCount,
          1,
          "Valid configuration must reach render()",
        );

        assert.equal(
          result.messages.some(
            ({ error }) => error,
          ),
          false,
          "Initialization must not display an error",
        );
      },
    );

    await t.test(
      "blocks initialization after the review deadline",
      async () => {
        const result = await initializeWidget(
          fixture("2000-01-01"),
        );

        assert.equal(result.renderCount, 0);

        assert.ok(
          result.messages.some(
            ({ message, error }) =>
              error &&
              /due for review/i.test(message),
          ),
          "Expired rulepack must display a review warning",
        );
      },
    );

    await t.test(
      "rejects configuration without a review deadline",
      () => {
        const widget = new KenriCheck();

        widget.isConnected = false;

        const messages = [];

        widget.showMessage = (
          message,
          error = false,
        ) => {
          messages.push({ message, error });
        };

        const config = fixture("2099-12-31");

        delete config.review_due;

        widget.config = config;

        assert.equal(widget.config, null);

        assert.ok(
          messages.some(
            ({ message, error }) =>
              error &&
              /invalid.*configuration/i.test(message),
          ),
        );
      },
    );
  } finally {
    for (const [name, descriptor] of originals) {
      if (descriptor) {
        Object.defineProperty(
          globalThis,
          name,
          descriptor,
        );
      } else {
        delete globalThis[name];
      }
    }
  }
});