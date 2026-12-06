import assert from "node:assert/strict";
import test from "node:test";
import { toPrograms } from "../../../scripts/import-govuk-programs.mjs";

function guide(link, title) {
  return { link, title, description: `Official guidance for ${title}.`, content_store_document_type: "guide" };
}

test("GOV.UK import merges topic labels and gives curated programs priority", () => {
  const approved = [{ source: "https://www.gov.uk/help-to-save/eligibility", slug: "help-to-save" }];
  const entries = toPrograms([
    ["Income & savings", [guide("/help-to-save", "Help to Save"), guide("/universal-credit", "Universal Credit")]],
    ["Carers", [guide("/universal-credit", "Universal Credit"), guide("//example.org", "Outside GOV.UK")]],
  ], approved, "2026-12-06");

  assert.equal(entries.length, 1);
  assert.equal(entries[0].source, "https://www.gov.uk/universal-credit");
  assert.equal(entries[0].slug, "govuk-universal-credit");
  assert.deepEqual(entries[0].categories, ["Income & savings", "Carers"]);
  assert.equal(entries[0].sourceChecked, "2026-12-06");
  assert.equal(entries[0].check, undefined);
});
