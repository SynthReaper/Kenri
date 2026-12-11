import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../..", import.meta.url));

test("checks.json includes all 9 compiled global rulepacks", () => {
  const checks = JSON.parse(readFileSync(join(root, "apps/web/public/checks.json"), "utf8"));
  for (const slug of [
    "help-to-save",
    "canada-dental",
    "tv-licence",
    "erasmus-plus",
    "in-csss",
    "in-post-matric",
    "uk-universal-credit",
    "us-pell-grant",
    "us-snap",
  ]) {
    assert.ok(checks[slug]?.rulepack?.id, `expected ${slug} in checks.json`);
    assert.match(checks[slug].review_due, /^\d{4}-\d{2}-\d{2}$/);
  }
});

test("home page renders #browse, #checks, and #updates matching layout nav anchors", () => {
  const pageSrc = readFileSync(join(root, "apps/web/src/app/page.tsx"), "utf8");
  const overviewSrc = readFileSync(join(root, "apps/web/src/app/checks-overview.tsx"), "utf8");
  assert.match(pageSrc, /id="browse"/);
  assert.match(overviewSrc, /id="checks"/);
  assert.match(overviewSrc, /id="updates"/);
});
