import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const workspacePath = path.resolve("apps/web/src/app/workspace/workspace.tsx");
const i18nDir = path.resolve("apps/web/src/i18n");
const REQUIRED_KEYS = [
  "workspace.discard_unsaved_title",
  "workspace.discard_unsaved_body",
  "workspace.discard_unsaved_confirm",
  "workspace.discard_unsaved_cancel",
];

test("Workspace guards unsaved edits with beforeunload and cleans up", () => {
  const source = fs.readFileSync(workspacePath, "utf8");
  assert.match(source, /window\.addEventListener\("beforeunload",\s*handleBeforeUnload\)/);
  assert.match(source, /window\.removeEventListener\("beforeunload",\s*handleBeforeUnload\)/);
  assert.match(source, /if \(!edits\) return;/);
});

test("Workspace replaces blocking window.confirm with an accessible localized alertdialog", () => {
  const source = fs.readFileSync(workspacePath, "utf8");
  assert.doesNotMatch(source, /window\.confirm\s*\(/);
  assert.match(source, /role="alertdialog"/);
  assert.match(source, /aria-modal="true"/);
  assert.match(source, /aria-labelledby="workspace-discard-title"/);
  assert.match(source, /aria-describedby="workspace-discard-body"/);
  assert.match(source, /event\.key === "Escape"/);
  for (const key of REQUIRED_KEYS) {
    assert.match(source, new RegExp(`t\\("${key.replace(/\./g, "\\.")}"\\)`));
  }
});

test("Discard confirmation i18n keys exist across every locale file", () => {
  const locales = fs.readdirSync(i18nDir).filter((file) => file.endsWith(".json")).sort();
  assert.ok(locales.includes("en.json"));
  for (const locale of locales) {
    const data = JSON.parse(fs.readFileSync(path.join(i18nDir, locale), "utf8"));
    for (const key of REQUIRED_KEYS) {
      assert.equal(typeof data[key], "string", `${locale} missing ${key}`);
      assert.ok(data[key].trim().length > 0, `${locale} has blank ${key}`);
    }
  }
});
