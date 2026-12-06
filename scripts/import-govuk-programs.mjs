import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";

const origin = "https://www.gov.uk";
const pageSize = 100;
const topics = [
  ["families", "Families"],
  ["disability", "Disability"],
  ["help-for-carers", "Carers"],
  ["looking-for-work", "Work"],
  ["unable-to-work", "Work"],
  ["low-income", "Income & savings"],
  ["bereavement", "Bereavement"],
];

function sourceKey(source) {
  const url = new URL(source);
  if (url.origin === origin) return `${origin}/${url.pathname.split("/")[1]}`;
  return `${url.origin}${url.pathname.replace(/\/$/, "")}`;
}

export function toPrograms(batches, curated, checkedOn) {
  const sources = new Set(curated.map(({ source }) => sourceKey(source)));
  const slugs = new Set(curated.map(({ slug }) => slug));
  const programs = [];
  const imported = new Map();

  for (const [category, results] of batches) {
    for (const item of results) {
      const { link, title, description, content_store_document_type: type } = item;
      if (type !== "guide" || typeof link !== "string" || !/^\/[a-z0-9][a-z0-9-]*$/.test(link) ||
          typeof title !== "string" || !title.trim() || typeof description !== "string" || !description.trim()) continue;

      const source = origin + link;
      const slug = `govuk-${link.slice(1)}`;
      const existing = imported.get(source);
      if (existing) {
        if (!existing.categories.includes(category)) existing.categories.push(category);
        continue;
      }
      if (sources.has(source) || slugs.has(slug)) continue;
      sources.add(source);
      slugs.add(slug);
      const program = {
        slug,
        title: title.trim(),
        region: "United Kingdom",
        category,
        categories: [category],
        authority: "GOV.UK",
        description: description.trim(),
        source,
        sourceChecked: checkedOn,
      };
      imported.set(source, program);
      programs.push(program);
    }
  }
  return programs.sort((a, b) => a.slug.localeCompare(b.slug, "en"));
}

async function fetchTopic(topic) {
  const entries = [];
  let total;
  do {
    const url = new URL("/api/search.json", origin);
    url.search = new URLSearchParams({
      filter_mainstream_browse_pages: `benefits/${topic}`,
      fields: "title,description,link,content_store_document_type",
      order: "title",
      count: String(pageSize),
      start: String(entries.length),
    }).toString();
    const response = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: "error" });
    if (!response.ok) throw new Error(`GOV.UK topic ${topic} returned ${response.status}`);

    const payload = await response.json();
    if (!Number.isSafeInteger(payload.total) || payload.total < 1 ||
        (total !== undefined && payload.total !== total) ||
        !Array.isArray(payload.results) || !payload.results.length ||
        entries.length + payload.results.length > payload.total) {
      throw new Error(`Incomplete or inconsistent GOV.UK response for ${topic}`);
    }
    total = payload.total;
    entries.push(...payload.results);
  } while (entries.length < total);
  return entries;
}

async function main(args) {
  if (args.length > 1 || (args.length === 1 && args[0] !== "--write")) {
    throw new Error("Usage: node scripts/import-govuk-programs.mjs [--write]");
  }
  const date = new Date().toISOString().slice(0, 10);
  const catalogDir = new URL("../apps/web/src/lib/", import.meta.url);
  const { programs: curated } = JSON.parse(await readFile(new URL("programs.json", catalogDir), "utf8"));
  const batches = await Promise.all(topics.map(async ([topic, category]) => [category, await fetchTopic(topic)]));
  const programs = toPrograms(batches, curated, date);
  if (!programs.length) throw new Error("No GOV.UK guides matched the import");
  const snapshot = JSON.stringify(programs, null, 2) + "\n";
  if (args[0] === "--write") {
    const staged = new URL(`programs.govuk.${randomUUID()}.tmp`, catalogDir);
    try {
      await writeFile(staged, snapshot);
      await rename(staged, new URL("programs.govuk.json", catalogDir));
    } finally {
      await rm(staged, { force: true });
    }
    console.log(`Saved ${programs.length} GOV.UK guides. Review the catalog diff before publishing.`);
  } else {
    process.stdout.write(snapshot);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.cause?.message ?? error.message);
    process.exitCode = 1;
  });
}
