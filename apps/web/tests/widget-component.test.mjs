import assert from "node:assert/strict";
import test from "node:test";

test("widget registers its custom element", async (t) => {
  const registry = new Map();

  t.mock.method(
    globalThis,
    "Object",
    Object,
  );

  const originalHTMLElement =
    Object.getOwnPropertyDescriptor(
      globalThis,
      "HTMLElement",
    );

  const originalCustomElements =
    Object.getOwnPropertyDescriptor(
      globalThis,
      "customElements",
    );

  try {
    globalThis.HTMLElement = class {
      attachShadow(options) {
        this.shadowOptions = options;
        return {};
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

    const module = await import(
      "../../../packages/sdk-ts/widget/kenri-check.mjs"
    );

    assert.equal(
      registry.get("kenri-check"),
      module.KenriCheck,
    );

    const widget = new module.KenriCheck();

    assert.deepEqual(widget.shadowOptions, {
      mode: "open",
    });

    assert.equal(widget.config, null);

  } finally {
    for (const [name, descriptor] of [
      ["HTMLElement", originalHTMLElement],
      ["customElements", originalCustomElements],
    ]) {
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