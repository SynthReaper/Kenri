import assert from "node:assert/strict";
import test from "node:test";
import {
  groupRegions,
  matchesRegionSearch,
  normalizeRegionSearch,
} from "../src/lib/region-search.ts";

test("matches ISO country codes and common aliases", () => {
  const cases = [
    ["India", "IN"],
    ["India", "Bharat"],
    ["United States", "US"],
    ["United States", "USA"],
    ["Canada", "CA"],
    ["European Union", "EU"],
    ["Brazil", "BR"],
    ["Brazil", "Brasil"],
    ["South Africa", "ZA"],
    ["South Africa", "RSA"],
    ["Singapore", "SG"],
    ["Australia", "AU"],
    ["United Kingdom", "UK"],
    ["United Kingdom", "GB"],
  ];

  for (const [region, alias] of cases) {
    assert.equal(
      matchesRegionSearch(region, alias),
      true,
      `${alias} should match ${region}`,
    );
  }
});

test("region matching is case-insensitive", () => {
  assert.equal(matchesRegionSearch("India", "in"), true);
  assert.equal(matchesRegionSearch("India", "BHARAT"), true);
  assert.equal(matchesRegionSearch("United States", "usa"), true);
  assert.equal(matchesRegionSearch("European Union", "eu"), true);
});

test("normalizes accents, whitespace and punctuation", () => {
  assert.equal(normalizeRegionSearch("  Bhārat  "), "bharat");
  assert.equal(normalizeRegionSearch("U.S.A."), "u s a");
  assert.equal(normalizeRegionSearch("South   Africa"), "south africa");
});

test("groups regions by global geographic region", () => {
  const groups = groupRegions([
    "India",
    "Canada",
    "United States",
    "Australia",
    "European Union",
    "South Africa",
    "Singapore",
    "Brazil",
    "Global",
  ]);

  assert.deepEqual(
    groups.map(({ group }) => group),
    ["Africa", "Americas", "Asia", "Europe", "Oceania", "Global"],
  );

  assert.deepEqual(
    groups.find(({ group }) => group === "Asia")?.regions,
    ["India", "Singapore"],
  );

  assert.deepEqual(
    groups.find(({ group }) => group === "Americas")?.regions,
    ["Brazil", "Canada", "United States"],
  );
});

test("unknown regions remain available under Other", () => {
  const groups = groupRegions(["Atlantis", "India"]);
  assert.deepEqual(groups.at(-1), {
    group: "Other",
    regions: ["Atlantis"],
  });
});

test("matches Unicode country aliases", () => {
  assert.equal(matchesRegionSearch("India", "\u092d\u093e\u0930\u0924"), true);
});

test("punctuation-only regions remain under Other", () => {
  const groups = groupRegions(["???", "India"]);

  assert.deepEqual(groups.find(({ group }) => group === "Other"), {
    group: "Other",
    regions: ["???"],
  });
});

test("punctuation-only search does not match every region", () => {
  assert.equal(matchesRegionSearch("India", "???"), false);
  assert.equal(matchesRegionSearch("Canada", "---"), false);
});

test("empty search query still matches all regions", () => {
  assert.equal(matchesRegionSearch("India", ""), true);
  assert.equal(matchesRegionSearch("Canada", "   "), true);
});
