import assert from "node:assert/strict";
import test from "node:test";
import {
  isValidOfficialHttpsUrl,
  extractMetadataFromText,
  parseBulkInput,
} from "../src/lib/byok-ai.ts";

test("accepts valid public HTTPS URLs", () => {
  assert.equal(isValidOfficialHttpsUrl("https://www.gov.uk/benefits"), true);
  assert.equal(isValidOfficialHttpsUrl("https://www.canada.ca/benefits"), true);
});

test("rejects unsafe and malformed URLs", () => {
  for (const url of [
    "http://gov.uk",
    "https://",
    "https://user:pass@gov.uk",
    "https://localhost",
    "https://example.local",
    "https://127.0.0.1",
    "javascript:alert(1)",
  ]) {
    assert.equal(isValidOfficialHttpsUrl(url), false, url);
  }
});

test("extracts country metadata for international government sources", () => {
  assert.equal(extractMetadataFromText("https://www.canada.ca/benefits", "Benefits\nOfficial Canadian support").region, "Canada");
  assert.equal(extractMetadataFromText("https://www.gov.in/benefits", "Benefits\nOfficial Indian support").region, "India");
  assert.equal(extractMetadataFromText("https://data.europa.eu/benefits", "Benefits\nOfficial EU support").region, "European Union");
});

test("rejects invalid URLs in metadata extraction", () => {
  assert.throws(() => extractMetadataFromText("http://example.com", "Some content"));
});

test("bulk input rejects malformed HTTPS source URLs", () => {
  const result = parseBulkInput(JSON.stringify([{
    title: "Example benefit",
    region: "Global",
    category: "Income",
    authority: "Official Agency",
    description: "Official information about this public benefit.",
    source: "https://user:pass@example.com/benefit"
  }]));
  assert.equal(result.valid.length, 0);
  assert.equal(result.errors.length, 1);
});
