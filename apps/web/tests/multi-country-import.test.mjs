import assert from "node:assert/strict";
import test from "node:test";
import {
  inferAuthorityAndJurisdiction,
  mergeImportedPrograms,
  parseCliArgs,
  parseJsonApiFeed,
  parseRssOrAtomFeed,
  runImport,
  validateOfficialHttpsUrl,
} from "../../../scripts/import-official-programs.mjs";

test("validateOfficialHttpsUrl enforces strict public HTTPS rules matching SQL constraints", () => {
  assert.equal(
    validateOfficialHttpsUrl(" https://Catalog.Data.GOV/dataset/snap-benefits/ "),
    "https://catalog.data.gov/dataset/snap-benefits",
  );
  assert.equal(
    validateOfficialHttpsUrl("https://scholarships.gov.in/"),
    "https://scholarships.gov.in",
  );
  assert.equal(
    validateOfficialHttpsUrl("https://example.gc.ca/grants/?lang=en"),
    "https://example.gc.ca/grants?lang=en",
  );

  for (const bad of [
    "",
    "http://www.gov.uk/benefits",
    "javascript:alert(1)",
    "https://user:pass@data.gov/feed",
    "https://localhost/feed",
    "https://127.0.0.1/feed",
    "https://192.168.1.10/feed",
    "https://169.254.169.254/latest/meta-data",
    "https://intranet/feed",
    "https://data.gov:8443/feed",
    "https://data.gov/space here",
  ]) {
    assert.throws(() => validateOfficialHttpsUrl(bad), /Official URL/, bad);
  }
});

test("inferAuthorityAndJurisdiction identifies US, Canada, India NSP, EU, and UK portals", () => {
  assert.deepEqual(inferAuthorityAndJurisdiction("https://catalog.data.gov/dataset/wic"), {
    authority: "Data.gov",
    region: "United States",
    jurisdiction: "United States",
  });
  assert.deepEqual(inferAuthorityAndJurisdiction("https://open.canada.ca/data/en/dataset/ccb"), {
    authority: "Government of Canada",
    region: "Canada",
    jurisdiction: "Canada",
  });
  assert.deepEqual(inferAuthorityAndJurisdiction("https://scholarships.gov.in/public/nmms"), {
    authority: "National Scholarship Portal (India)",
    region: "India",
    jurisdiction: "India",
  });
  assert.deepEqual(inferAuthorityAndJurisdiction("https://data.europa.eu/data/datasets/eu-youth"), {
    authority: "data.europa.eu",
    region: "European Union",
    jurisdiction: "European Union",
  });
  assert.deepEqual(inferAuthorityAndJurisdiction("https://www.gov.uk/child-benefit"), {
    authority: "GOV.UK",
    region: "United Kingdom",
    jurisdiction: "United Kingdom",
  });
});

test("parseRssOrAtomFeed extracts HTTPS items from RSS 2.0 and Atom feeds cleanly", () => {
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
  <rss version="2.0"><channel>
    <item>
      <title><![CDATA[Central Sector Scheme of Scholarship]]></title>
      <link>https://scholarships.gov.in/schemes/csss/</link>
      <description><![CDATA[<p>Financial support for meritorious college students nationwide.</p>]]></description>
      <category>Education &amp; scholarships</category>
    </item>
    <item>
      <title>Insecure HTTP Item</title>
      <link>http://scholarships.gov.in/insecure</link>
      <description>Should be skipped because HTTP is disallowed.</description>
    </item>
  </channel></rss>`;

  const rssItems = parseRssOrAtomFeed(
    rss,
    { slugPrefix: "in-nsp", region: "India", jurisdiction: "India" },
    "2026-12-26",
  );
  assert.equal(rssItems.length, 1);
  assert.equal(rssItems[0].source, "https://scholarships.gov.in/schemes/csss");
  assert.equal(rssItems[0].region, "India");
  assert.equal(rssItems[0].authority, "National Scholarship Portal (India)");
  assert.equal(rssItems[0].description, "Financial support for meritorious college students nationwide.");

  const atom = `<?xml version="1.0" encoding="UTF-8"?>
  <feed xmlns="http://www.w3.org/2005/Atom">
    <entry>
      <title>EU Erasmus+ Inclusion Grant</title>
      <link rel="alternate" href="https://europa.eu/programmes/erasmus-plus" />
      <summary>Mobility and inclusion grants across European Union member states.</summary>
      <category term="Education" />
    </entry>
  </feed>`;
  const atomItems = parseRssOrAtomFeed(atom, { slugPrefix: "eu" }, "2026-12-26");
  assert.equal(atomItems.length, 1);
  assert.equal(atomItems[0].source, "https://europa.eu/programmes/erasmus-plus");
  assert.equal(atomItems[0].jurisdiction, "European Union");
  assert.equal(atomItems[0].category, "Education");
});

test("parseJsonApiFeed normalizes Data.gov CKAN, EU localized objects, and filters insecure links", () => {
  const ckanPayload = {
    result: {
      results: [
        {
          name: "snap-food-assistance",
          title: "Supplemental Nutrition Assistance Program (SNAP)",
          notes: "Nutrition assistance dataset and official eligibility overview for US households.",
          organization: { title: "U.S. Department of Agriculture" },
          groups: [{ title: "Food & nutrition" }],
        },
        {
          url: "http://insecure.gov/bad",
          title: "Insecure record",
          notes: "Should be skipped completely.",
        },
      ],
    },
  };
  const usItems = parseJsonApiFeed(
    ckanPayload,
    {
      slugPrefix: "us-datagov",
      datasetBaseUrl: "https://catalog.data.gov/dataset",
      region: "United States",
      jurisdiction: "United States",
      authority: "Data.gov",
    },
    "2026-12-26",
  );
  assert.equal(usItems.length, 1);
  assert.equal(usItems[0].source, "https://catalog.data.gov/dataset/snap-food-assistance");
  assert.equal(usItems[0].authority, "U.S. Department of Agriculture");
  assert.equal(usItems[0].region, "United States");

  const euPayload = {
    results: [
      {
        id: "eu-social-fund",
        title: { en: "European Social Fund Plus (ESF+)" },
        description: { en: "Employment, social inclusion, and skills training support across EU countries." },
        landing_page: "https://ec.europa.eu/european-social-fund-plus/",
        publisher: { name: "European Commission" },
        categories: [{ label: { en: "Work & skills" } }],
      },
    ],
  };
  const euItems = parseJsonApiFeed(
    euPayload,
    { slugPrefix: "eu", region: "European Union", jurisdiction: "European Union" },
    "2026-12-26",
  );
  assert.equal(euItems.length, 1);
  assert.equal(euItems[0].source, "https://ec.europa.eu/european-social-fund-plus");
  assert.equal(euItems[0].authority, "European Commission");
  assert.equal(euItems[0].category, "Work & skills");
});

test("runImport orchestrates multi-country adapters, merges duplicates, and honors continueOnError", async () => {
  const mockFetch = async (url, init) => {
    assert.equal(init.redirect, "error");
    if (url.includes("data.gov")) {
      return new Response(
        JSON.stringify({
          result: {
            results: [
              {
                url: "https://www.benefits.gov/benefit/361",
                title: "Low Income Home Energy Assistance Program",
                notes: "Federal assistance with home heating and cooling utility bills.",
                groups: [{ title: "Energy & utilities" }],
              },
            ],
          },
        }),
        { status: 200 },
      );
    }
    if (url.includes("open.canada.ca")) {
      return new Response(
        JSON.stringify({
          result: {
            results: [
              {
                url: "https://www.canada.ca/en/revenue-agency/services/child-family-benefits/canada-child-benefit-overview.html",
                title: "Canada Child Benefit",
                notes: "Tax-free monthly payment for eligible families raising children under 18.",
                groups: [{ title: "Families" }],
              },
            ],
          },
        }),
        { status: 200 },
      );
    }
    return new Response("upstream error", { status: 503 });
  };

  const options = parseCliArgs(["--sources", "datagov,canada,eu", "--continue-on-error"]);
  const result = await runImport(options, { fetchImpl: mockFetch, checkedOn: "2026-12-26" });

  assert.equal(result.errors.length, 1);
  assert.equal(result.errors[0].source, "eu");
  assert.equal(result.programs.length, 2);
  assert.deepEqual(
    result.programs.map((p) => p.jurisdiction).sort(),
    ["Canada", "United States"],
  );
});

test("mergeImportedPrograms deduplicates URLs while keeping distinct multi-topic categories", () => {
  const merged = mergeImportedPrograms(
    [
      {
        slug: "canada-benefit",
        title: "Canada Housing Benefit",
        region: "Canada",
        category: "Housing",
        categories: ["Housing"],
        authority: "Government of Canada",
        jurisdiction: "Canada",
        description: "Rent assistance program for qualifying low-income households.",
        source: "https://www.canada.ca/en/housing-benefit",
        sourceChecked: "2026-12-26",
      },
      {
        slug: "canada-benefit",
        title: "Canada Housing Benefit",
        region: "Canada",
        category: "Income & savings",
        categories: ["Income & savings"],
        authority: "Government of Canada",
        jurisdiction: "Canada",
        description: "Rent assistance program for qualifying low-income households.",
        source: "https://www.canada.ca/en/housing-benefit",
        sourceChecked: "2026-12-26",
      },
    ],
    [],
    "2026-12-26",
  );
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].categories, ["Housing", "Income & savings"]);
});

test("parseCliArgs rejects unknown adapters or non-HTTPS feed URLs", () => {
  assert.throws(() => parseCliArgs(["--source", "unknown-feed"]), /Unknown source adapter/);
  assert.throws(
    () => parseCliArgs(["--source", "rss", "--feed-url", "http://example.gov/feed.xml"]),
    /https:\/\//,
  );
});
