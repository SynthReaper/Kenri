import type { Check } from "./programs";

export const workspaceKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export function saveProgramHref(key: string) {
  return `/workspace/#save=${encodeURIComponent(key)}`;
}

export function programDetailHref(id: string) {
  return `/programs/detail/?id=${encodeURIComponent(id)}`;
}

export interface LiveProgram {
  id: string;
  slug?: string | null;
  title: string;
  region: string;
  category: string;
  authority: string;
  description: string;
  source: string;
  published_at: string;
  questions_spec?: Record<string, { label: string; hint?: string; min?: number; max?: number }>;
  rulepack_spec?: Record<string, unknown>;
}

export function toCheckFromLive(program: LiveProgram): Check | undefined {
  const rp = program.rulepack_spec as { id?: string; criteria?: unknown } | undefined;
  const qs = program.questions_spec;
  if (!rp || typeof rp.id !== "string" || !rp.id || !qs || typeof qs !== "object" || Array.isArray(qs) || Object.keys(qs).length === 0) {
    return undefined;
  }
  const criteria: Record<string, string | undefined> = {};
  if (Array.isArray(rp.criteria)) {
    for (const c of rp.criteria) {
      if (c && typeof c === "object" && typeof (c as { id?: unknown }).id === "string" && typeof (c as { description?: unknown }).description === "string") {
        criteria[(c as { id: string }).id] = (c as { description: string }).description;
      }
    }
  }
  return {
    id: rp.id,
    scope: `Evaluated locally using ${rp.id}.`,
    next: `Follow official guidance from ${program.authority}.`,
    questions: qs,
    criteria,
  };
}

export async function fetchLivePrograms(signal?: AbortSignal): Promise<LiveProgram[]> {
  if (!workspaceKey) return [];
  const entries: LiveProgram[] = [];
  const pageSize = 100;
  let cursor: LiveProgram | undefined;
  for (;;) {
    const query = new URLSearchParams({
      select: "id,slug,title,region,category,authority,description,source,published_at,questions_spec,rulepack_spec",
      order: "published_at.desc,id.asc",
      limit: String(pageSize),
    });
    if (cursor) {
      query.set("or", `(published_at.lt.${cursor.published_at},and(published_at.eq.${cursor.published_at},id.gt.${cursor.id}))`);
    }
    const response = await fetch(`/workspace-api/rest/v1/workspace_live_programs?${query}`, {
      headers: { apikey: workspaceKey },
      cache: "no-store",
      signal,
    });
    if (!response.ok) throw new Error("Published listings are temporarily unavailable.");
    const page: LiveProgram[] = await response.json();
    if (!Array.isArray(page)) throw new Error("Unexpected catalog response.");
    entries.push(...page.filter((item) => /^https:\/\//.test(item.source)));
    if (page.length < pageSize) return entries;
    cursor = page.at(-1);
  }
}

export async function fetchLiveProgramById(idOrSlug: string, signal?: AbortSignal): Promise<LiveProgram | null> {
  if (!workspaceKey || !idOrSlug) return null;
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);
  const query = new URLSearchParams({
    select: "id,slug,title,region,category,authority,description,source,published_at,questions_spec,rulepack_spec",
    limit: "1",
  });
  query.set(isUuid ? "id" : "slug", `eq.${idOrSlug}`);
  const response = await fetch(`/workspace-api/rest/v1/workspace_live_programs?${query}`, {
    headers: { apikey: workspaceKey },
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error("Could not load program details.");
  const rows: LiveProgram[] = await response.json();
  return rows[0] ?? null;
}
