export type AiProvider = "gemini" | "openai" | "anthropic";

const AI_TIMEOUT_MS = 40_000;

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);

  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const originalJson = res.json.bind(res);
    res.json = async () => {
      try {
        return await originalJson();
      } finally {
        clearTimeout(timer);
      }
    };
    return res;
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("AI request timed out. Try again or shorten the guidance text.");
    }
    throw err;
  }
}

export interface BulkSchemeRow {
  slug?: string;
  title: string;
  region: string;
  category: string;
  authority: string;
  description: string;
  source: string;
  evidence: string;
  questions_spec?: Record<string, { label: string; hint?: string; min?: number; max?: number }>;
  rulepack_spec?: Record<string, unknown>;
}

const PROVIDER_HOSTS: Record<AiProvider, string> = {
  gemini: "generativelanguage.googleapis.com",
  openai: "api.openai.com",
  anthropic: "api.anthropic.com",
};

function providerOrigin(provider: AiProvider): string {
  return ["https:", "", PROVIDER_HOSTS[provider]].join("/");
}

export async function draftSchemeWithAI({
  provider,
  apiKey,
  sourceUrl,
  sourceNotes,
}: {
  provider: AiProvider;
  apiKey: string;
  sourceUrl: string;
  sourceNotes: string;
}): Promise<BulkSchemeRow> {
  if (!apiKey.trim()) throw new Error("Enter your API key first.");
  if (!/^https:\/\//.test(sourceUrl.trim())) throw new Error("Enter a valid https:// official URL.");

  const prompt = [
    "Extract a structured public benefit scheme from the official guidance below.",
    "Return ONLY valid JSON with keys: slug, title, region, category, authority, source, description, evidence, questions_spec, rulepack_spec.",
    "Keep title 3-150 chars, description 15-700 chars, evidence 15-3000 chars.",
    "questions_spec maps input_id to { label, hint?, min?, max? }.",
    "rulepack_spec follows { id, version: '0.1.0', status: 'draft', effective: { from: '2026-01-01', to: '2099-12-31' }, provenance: { review_by: '2099-12-31' }, inputs: [{ id, type: 'bool'|'int' }], criteria: [{ id, description, kind: 'require', when }] }.",
    `Official URL: ${sourceUrl.trim()}`,
    `Guidance text:\n${sourceNotes.trim().slice(0, 8000)}`,
  ].join("\n\n");

  const origin = providerOrigin(provider);
  let rawText = "";
  const controller = new AbortController();
  const timeoutMs = 40000;
  const timer = setTimeout(() => controller.abort(new Error("AI request timed out after 40 seconds.")), timeoutMs);

  if (provider === "gemini") {
    const endpoint = new URL("/v1beta/models/gemini-2.5-flash:generateContent", origin);
    endpoint.searchParams.set("key", apiKey.trim());
    const res = await fetch(endpoint.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" },
      }),
    });
    if (!res.ok) throw new Error(`Gemini API returned ${res.status}`);
    const data = await res.json();
    rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  } else if (provider === "openai") {
    const endpoint = new URL("/v1/chat/completions", origin);
    const res = await fetch(endpoint.toString(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (!res.ok) throw new Error(`Anthropic API returned ${res.status}`);
    const data = await res.json();
    rawText = data?.choices?.[0]?.message?.content ?? "";
  } else {
    const endpoint = new URL("/v1/messages", origin);
    const res = await fetch(endpoint.toString(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey.trim(),
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model: "claude-3-5-haiku-latest",
        max_tokens: 1500,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (!res.ok) throw new Error(`Anthropic API returned ${res.status}`);
    const data = await res.json();
    rawText = data?.content?.[0]?.text ?? "";
  }

  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error("AI response did not contain valid JSON.");
  const parsed = JSON.parse(jsonMatch[0]) as Partial<BulkSchemeRow>;
  return {
    slug: parsed.slug,
    title: String(parsed.title ?? "").slice(0, 150),
    region: String(parsed.region ?? "Global").slice(0, 60),
    category: String(parsed.category ?? "Income & savings").slice(0, 60),
    authority: String(parsed.authority ?? "Official Agency").slice(0, 100),
    source: sourceUrl.trim(),
    description: String(parsed.description ?? "").slice(0, 700),
    evidence: String(parsed.evidence ?? `Official source: ${sourceUrl.trim()}`).slice(0, 3000),
    questions_spec: parsed.questions_spec,
    rulepack_spec: parsed.rulepack_spec,
  };
}

export function extractMetadataFromText(sourceUrl: string, rawText: string): Partial<BulkSchemeRow> {
  const cleanUrl = sourceUrl.trim();
  let authority = "Official Agency";
  let region = "Global";
  try {
    const host = new URL(cleanUrl).hostname.toLowerCase();
    if (host === "gov.uk" || host.endsWith(".gov.uk")) { authority = "GOV.UK"; region = "United Kingdom"; }
    else if (host === "canada.ca" || host.endsWith(".canada.ca") || host.endsWith(".gc.ca")) { authority = "Government of Canada"; region = "Canada"; }
    else if (host.endsWith(".gov")) { authority = host; region = "United States"; }
    else if (host === "gov.in" || host.endsWith(".gov.in") || host.endsWith(".nic.in")) { authority = "Government of India"; region = "India"; }
    else if (host === "europa.eu" || host.endsWith(".europa.eu")) { authority = "European Union"; region = "European Union"; }
    else if (host.endsWith(".gov.au")) { authority = "Australian Government"; region = "Australia"; }
    else if (host.endsWith(".gov.sg")) { authority = "Singapore Government"; region = "Singapore"; }
    else if (host === "gov.za" || host.endsWith(".gov.za")) { authority = "South African Government"; region = "South Africa"; }
    else if (host.endsWith(".gov.br")) { authority = "Governo Federal do Brasil"; region = "Brazil"; }
    else if (host.endsWith(".gob.mx")) { authority = "Gobierno de México"; region = "Mexico"; }
    else if (host.endsWith(".go.ke")) { authority = "Government of Kenya"; region = "Kenya"; }
    else if (host.endsWith(".gov.ph")) { authority = "Philippine Government"; region = "Philippines"; }
    else if (host.endsWith(".go.jp")) { authority = "Government of Japan"; region = "Japan"; }
    else if (host.endsWith(".govt.nz")) { authority = "New Zealand Government"; region = "New Zealand"; }
    else if (host.endsWith(".gov.ng")) { authority = "Federal Government of Nigeria"; region = "Nigeria"; }
    else if (host.endsWith(".gouv.fr")) { authority = "Gouvernement français"; region = "France"; }
    else if (host.endsWith(".bund.de")) { authority = "Bundesregierung"; region = "Germany"; }
    else { authority = host; }
  } catch { /* Keep defaults if URL is incomplete. */ }

  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const title = (lines[0] ?? "").replace(/^#+\s*/, "").slice(0, 150);
  const body = lines.slice(1).join(" ").trim() || title;
  return {
    title,
    region,
    authority,
    source: cleanUrl,
    description: body.slice(0, 700),
    evidence: `Extracted from ${cleanUrl}: ${body.slice(0, 400)}`,
  };
}

export const MAX_BULK_ROWS = 200;

function splitCsvLine(line: string): { cols: string[]; unclosedQuote: boolean } {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"' && inQuotes && line[i + 1] === '"') {
      cur += '"';
      i += 1;
    } else if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return { cols: out, unclosedQuote: inQuotes };
}

function parseCsvRows(raw: string): { rows: string[][]; errors: string[] } {
  const lines = raw.split(/\r?\n/);
  const rows: string[][] = [];
  const errors: string[] = [];
  let buffer = "";

  for (const line of lines) {
    buffer = buffer ? `${buffer}\n${line}` : line;
    const parsed = splitCsvLine(buffer);
    if (!parsed.unclosedQuote) {
      if (buffer.trim()) rows.push(parsed.cols);
      buffer = "";
    }
  }

  if (buffer.trim()) {
    errors.push("Malformed CSV: unclosed quote at end of input.");
  }

  return { rows, errors };
}

export function parseBulkInput(raw: string): { valid: BulkSchemeRow[]; errors: string[] } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: [], errors: ["Paste CSV or JSON rows first."] };

  const valid: BulkSchemeRow[] = [];
  const errors: string[] = [];
  const rows: Array<{ rowNumber: number; data: Record<string, unknown> }> = [];

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      const detail = err instanceof Error ? err.message : "malformed JSON";
      return { valid: [], errors: [`Invalid JSON syntax: ${detail}`] };
    }
    if (!Array.isArray(parsed)) {
      return { valid: [], errors: ["JSON root must be an array."] };
    }
    if (parsed.length > MAX_BULK_ROWS) {
      return {
        valid: [],
        errors: [`Batch size exceeds maximum of ${MAX_BULK_ROWS} rows (received ${parsed.length}). Split into smaller batches.`],
      };
    }
    parsed.forEach((item, idx) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        errors.push(`Row ${idx + 1}: expected a JSON object.`);
        return;
      }
      rows.push({ rowNumber: idx + 1, data: item as Record<string, unknown> });
    });
  } else {
    const lines = trimmed.split(/\r?\n/);
    const logicalRows: string[] = [];
    let buffer = "";

    for (const line of lines) {
      if (!buffer && !line.trim()) continue;
      buffer = buffer ? `${buffer}\n${line}` : line;
      const parsed = splitCsvLine(buffer);
      if (!parsed.unclosedQuote) {
        logicalRows.push(buffer);
        buffer = "";
      }
    }

    if (buffer) {
      if (logicalRows.length === 0) {
        return { valid: [], errors: ["Header row: malformed CSV (unclosed quote)."] };
      }
      errors.push(`Row ${logicalRows.length}: malformed CSV (unclosed quote).`);
    }

    if (logicalRows.length < 2) {
      return { valid: [], errors: ["CSV needs a header row and at least one data row.", ...errors] };
    }
    if (logicalRows.length - 1 > MAX_BULK_ROWS) {
      return {
        valid: [],
        errors: [`Batch size exceeds maximum of ${MAX_BULK_ROWS} rows (received ${logicalRows.length - 1}). Split into smaller batches.`, ...errors],
      };
    }

    const headerParse = splitCsvLine(logicalRows[0]);
    if (headerParse.unclosedQuote) {
      return { valid: [], errors: ["Header row: malformed CSV (unclosed quote)."] };
    }
    const headers = headerParse.cols.map((h) => h.toLowerCase());

    for (let i = 1; i < logicalRows.length; i++) {
      const parsedLine = splitCsvLine(logicalRows[i]);
      if (parsedLine.unclosedQuote) {
        errors.push(`Row ${i}: malformed CSV (unclosed quote).`);
        continue;
      }
      const obj: Record<string, unknown> = {};
      headers.forEach((h, idx) => { obj[h] = parsedLine.cols[idx] ?? ""; });
      rows.push({ rowNumber: i, data: obj });
    }
  }

  const scalarFields = ["slug", "title", "region", "category", "authority", "description", "source", "evidence"] as const;
  rows.forEach(({ rowNumber, data: row }) => {
    const invalidScalar = scalarFields.find((field) => {
      const value = row[field];
      return value !== undefined && value !== null && typeof value === "object";
    });
    if (invalidScalar) {
      errors.push(`Row ${rowNumber}: field "${invalidScalar}" must be a primitive value, not an object or array.`);
      return;
    }
    const title = String(row.title ?? "").trim();
    const region = String(row.region ?? "").trim();
    const category = String(row.category ?? "").trim();
    const authority = String(row.authority ?? "").trim();
    const description = String(row.description ?? "").trim();
    const source = String(row.source ?? "").trim();
    const evidence = String(row.evidence ?? "").trim() || `Official source: ${source}`;
    if (title.length < 3 || region.length < 2 || category.length < 2 || authority.length < 2 || description.length < 15 || !/^https:\/\//.test(source)) {
      errors.push(`Row ${rowNumber}: invalid or missing required fields (title, region, category, authority, description >= 15 chars, https:// source).`);
      return;
    }
    valid.push({
      slug: row.slug ? String(row.slug).trim() : undefined,
      title, region, category, authority, description, source, evidence,
      questions_spec: typeof row.questions_spec === "object" && row.questions_spec && !Array.isArray(row.questions_spec)
        ? row.questions_spec as BulkSchemeRow["questions_spec"]
        : undefined,
      rulepack_spec: typeof row.rulepack_spec === "object" && row.rulepack_spec && !Array.isArray(row.rulepack_spec)
        ? row.rulepack_spec as BulkSchemeRow["rulepack_spec"]
        : undefined,
    });
  });

  return { valid, errors };
}



