import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  existsSync,
  readFileSync,
} from "node:fs";
import test from "node:test";

const output = new URL(
  "../out/",
  import.meta.url,
);

const widget = new URL(
  "widget/",
  output,
);

const requiredAssets = [
  "kenri-check.mjs",
  "checker-core.mjs",
  "wasm-loader.mjs",
  "kenri-wasm-runtime.js",
  "kenri.wasm",
  "index.html",
  "demo.mjs",
  "demo-rulepack.json",
];

test("static export includes all standalone widget assets", () => {
  for (const filename of requiredAssets) {
    assert.ok(
      existsSync(new URL(filename, widget)),
      `Missing widget asset: ${filename}`,
    );
  }
});

function digest(url) {
  return createHash("sha256")
    .update(readFileSync(url))
    .digest("hex");
}

test("widget uses the same Go WASM engine as the portal", () => {
  assert.equal(
    digest(new URL("kenri.wasm", widget)),
    digest(new URL("kenri.wasm", output)),
  );
});

test("widget uses the same Go runtime as the portal", () => {
  assert.equal(
    digest(
      new URL("kenri-wasm-runtime.js", widget),
    ),
    digest(
      new URL("kenri-wasm-runtime.js", output),
    ),
  );
});

test("widget exports a valid WebAssembly binary", () => {
  const binary = readFileSync(
    new URL("kenri.wasm", widget),
  );

  assert.ok(
    WebAssembly.validate(binary),
  );
});

test("standalone demo includes the custom element", () => {
  const html = readFileSync(
    new URL("index.html", widget),
    "utf8",
  );

  assert.match(html, /<kenri-check\b/);

  assert.match(
    html,
    /src="\.\/kenri-check\.mjs"/,
  );

  assert.match(
    html,
    /src="\.\/demo\.mjs"/,
  );
});

test("standalone demo contains a valid checker payload", async () => {
  const { validateConfig } = await import(
    new URL("checker-core.mjs", widget).href
  );

  const config = JSON.parse(
    readFileSync(
      new URL("demo-rulepack.json", widget),
      "utf8",
    ),
  );

  assert.doesNotThrow(
    () => validateConfig(config),
  );
});
test("widget demo preserves the published review deadline", () => {
  const checks = JSON.parse(
    readFileSync(
      new URL("checks.json", output),
      "utf8",
    ),
  );

  const config = JSON.parse(
    readFileSync(
      new URL("demo-rulepack.json", widget),
      "utf8",
    ),
  );

  const published = checks["tv-licence"];

  assert.equal(
    config.review_due,
    published.review_due,
  );

  assert.deepEqual(
    config.rulepack_spec,
    published.rulepack,
    "Widget must preserve the original published rulepack",
  );
});