import assert from "node:assert/strict";
import test from "node:test";
import {
  validateFeedUrl,
  parseJsonFeed,
  parseRssFeed,
  normalizeFeedRecords,
} from "../../../scripts/import-source-feeds.mjs";

const adapter = {
  slug: "canada",
  region: "Canada",
  authority: "Government of Canada",
  hosts: ["canada.ca"],
};

test("accepts approved HTTPS feed URLs", () => {
  assert.equal(validateFeedUrl("https://open.canada.ca/data", ["canada.ca"]).protocol, "https:");
});

test("rejects HTTP, credentials, and unapproved hosts", () => {
  assert.throws(() => validateFeedUrl("http://canada.ca"));
  assert.throws(() => validateFeedUrl("https://user:pass@canada.ca"));
  assert.throws(() => validateFeedUrl("https://example.com", ["canada.ca"]));
});

test("parses common JSON feed collection shapes", () => {
  assert.equal(parseJsonFeed({ results: [{ title: "A" }] }).length, 1);
  assert.equal(parseJsonFeed([{ title: "B" }]).length, 1);
  assert.throws(() => parseJsonFeed({ invalid: true }));
});

test("parses RSS items and Atom entries", () => {
  const rss = "<rss><channel><item><title>Benefit</title><description>Official benefit description</description><link>https://canada.ca/benefit</link></item></channel></rss>";
  assert.equal(parseRssFeed(rss).length, 1);
  assert.throws(() => parseRssFeed("<html></html>"));
});

test("normalizes records, rejects unsafe sources, and removes duplicates", () => {
  const records = [
    { title: "Family Benefit", description: "Official support for eligible Canadian families.", url: "https://canada.ca/family" },
    { title: "Family Benefit", description: "Official support for eligible Canadian families.", url: "https://canada.ca/family" },
    { title: "Unsafe", description: "This record has an unsafe source URL.", url: "http://canada.ca/unsafe" },
  ];
  const output = normalizeFeedRecords(records, adapter, "2026-12-08");
  assert.equal(output.length, 1);
  assert.equal(output[0].slug, "canada-family-benefit");
  assert.equal(output[0].region, "Canada");
  assert.equal(output[0].sourceChecked, "2026-12-08");
});
