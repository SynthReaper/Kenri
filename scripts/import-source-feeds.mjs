import { pathToFileURL } from "node:url";

const FEED_ADAPTERS = {
  "data.gov": { region: "United States", authority: "Data.gov", hosts: ["data.gov", "api.data.gov"] },
  canada: { region: "Canada", authority: "Government of Canada", hosts: ["open.canada.ca", "canada.ca", "gc.ca"] },
  india: { region: "India", authority: "Government of India", hosts: ["scholarships.gov.in", "gov.in", "nic.in"] },
  eu: { region: "European Union", authority: "European Union", hosts: ["data.europa.eu", "europa.eu"] },
};

export function validateFeedUrl(value, allowedHosts = []) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Feed URL must be a valid HTTPS URL.");
  }

  if (url.protocol !== "https:" || url.username || url.password ||
      url.hostname === "localhost" || url.hostname.endsWith(".local")) {
    throw new Error("Only public HTTPS feed URLs are allowed.");
  }

  if (allowedHosts.length && !allowedHosts.some((host) =>
    url.hostname === host || url.hostname.endsWith(`.${host}`)
  )) {
    throw new Error(`Feed host ${url.hostname} is not an approved official host.`);
  }

  return url;
}

function firstValue(item, keys) {
  for (const key of keys) {
    const value = item?.[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

export function parseJsonFeed(payload) {
  const records = Array.isArray(payload) ? payload :
    payload?.results ?? payload?.result?.results ??
    payload?.items ?? payload?.data ?? payload?.datasets;

  if (!Array.isArray(records)) throw new Error("JSON feed must contain an array of records.");
  return records;
}

function decodeXmlEntitiesOnce(value) {
  const entities = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
  };

  let output = "";

  for (let i = 0; i < value.length; i++) {
    if (value[i] !== "&") {
      output += value[i];
      continue;
    }

    const semicolon = value.indexOf(";", i + 1);
    if (semicolon < 0 || semicolon - i > 12) {
      output += "&";
      continue;
    }

    const entity = value.slice(i + 1, semicolon);
    let decoded = entities[entity];

    if (decoded === undefined && entity[0] === "#") {
      const hexadecimal = entity[1]?.toLowerCase() === "x";
      const digits = entity.slice(hexadecimal ? 2 : 1);
      const codePoint = digits && /^[0-9a-f]+$/i.test(digits)
        ? Number.parseInt(digits, hexadecimal ? 16 : 10)
        : NaN;

      if (
        Number.isInteger(codePoint) &&
        codePoint > 0 &&
        codePoint <= 0x10ffff &&
        !(codePoint >= 0xd800 && codePoint <= 0xdfff)
      ) {
        decoded = String.fromCodePoint(codePoint);
      }
    }

    output += decoded === undefined
      ? value.slice(i, semicolon + 1)
      : decoded;

    i = semicolon;
  }

  return output;
}

function stripXmlMarkup(value) {
  let output = "";
  let i = 0;

  while (i < value.length) {
    if (value.startsWith("<!--", i)) {
      const commentEnd = value.indexOf("-->", i + 4);
      if (commentEnd < 0) break;
      i = commentEnd + 3;
      continue;
    }

    if (value[i] === "<") {
      let quote = null;
      let end = i + 1;

      for (; end < value.length; end++) {
        const char = value[end];

        if (quote) {
          if (char === quote) quote = null;
        } else if (char === '"' || char === "'") {
          quote = char;
        } else if (char === ">") {
          break;
        }
      }

      if (end >= value.length) break;
      i = end + 1;
      continue;
    }

    output += value[i];
    i++;
  }

  return output.trim();
}

export function parseRssFeed(xml) {
  if (typeof xml !== "string" || !xml.trim() || !/<(?:rss|feed)\b/i.test(xml)) {
    throw new Error("Response is not a valid RSS or Atom feed.");
  }

  const blocks = [...xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)];

  return blocks.map(([, , body]) => {
    const read = (tag) => {
      const pattern = "<" + tag + "\\b[^>]*>([\\s\\S]*?)<\\/" + tag + ">";
      const match = body.match(new RegExp(pattern, "i"));
      if (!match) return "";

      const cdata = match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
      return stripXmlMarkup(decodeXmlEntitiesOnce(cdata));
    };

    const linkMatch = body.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
    const link = linkMatch?.[1] || read("link");

    return {
      title: read("title"),
      description: read("description") || read("summary"),
      link: decodeXmlEntitiesOnce(link),
    };
  });
}

export function normalizeFeedRecords(records, adapter, checkedOn) {
  const output = [];
  const seen = new Set();

  for (const item of records) {
    const title = firstValue(item, ["title", "name", "program_name", "scheme_name"]);
    const description = firstValue(item, ["description", "summary", "notes", "objective"]);
    const source = firstValue(item, ["url", "link", "source", "landingPage", "landing_page"]);
    if (!title || title.length < 3 || !description || description.length < 15 || !source) continue;

    let url;
    try {
      url = validateFeedUrl(source, adapter.hosts);
    } catch {
      continue;
    }

    if (seen.has(url.href)) continue;
    seen.add(url.href);

    const slugBase = title.toLowerCase().normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);
    if (!slugBase) continue;

    output.push({
      slug: `${adapter.slug}-${slugBase}`,
      title: title.slice(0, 150),
      region: adapter.region,
      category: firstValue(item, ["category", "topic"]) || "Other",
      authority: adapter.authority,
      description: description.slice(0, 700),
      source: url.href,
      sourceChecked: checkedOn,
    });
  }

  return output;
}

export async function importSourceFeed({ id, url, format = "json" }) {
  const adapter = FEED_ADAPTERS[id];
  if (!adapter) throw new Error(`Unknown source adapter: ${id}`);

  const endpoint = validateFeedUrl(url, adapter.hosts);
  const response = await fetch(endpoint, {
    signal: AbortSignal.timeout(15000),
    redirect: "error",
    headers: { Accept: format === "rss" ? "application/rss+xml, application/atom+xml, application/xml" : "application/json" },
  });

  if (!response.ok) throw new Error(`${id} feed returned HTTP ${response.status}`);
  const body = await response.text();
  const records = format === "rss" ? parseRssFeed(body) : parseJsonFeed(JSON.parse(body));

  return normalizeFeedRecords(records, { ...adapter, slug: id }, new Date().toISOString().slice(0, 10));
}

async function main() {
  const config = process.env.KENRI_SOURCE_FEEDS;
  if (!config) {
    console.log("No KENRI_SOURCE_FEEDS configured; no external feeds imported.");
    return;
  }

  const feeds = JSON.parse(config);
  if (!Array.isArray(feeds)) throw new Error("KENRI_SOURCE_FEEDS must be a JSON array.");

  const batches = await Promise.all(feeds.map(importSourceFeed));
  process.stdout.write(JSON.stringify(batches.flat(), null, 2) + "\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
