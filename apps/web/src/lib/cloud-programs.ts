export const workspaceKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export function saveProgramHref(key: string) {
  return `/workspace/#save=${encodeURIComponent(key)}`;
}

export interface LiveProgram {
  id: string;
  title: string;
  region: string;
  category: string;
  authority: string;
  description: string;
  source: string;
  published_at: string;
}

export async function fetchLivePrograms(signal?: AbortSignal): Promise<LiveProgram[]> {
  if (!workspaceKey) return [];
  const entries: LiveProgram[] = [];
  const pageSize = 100;
  let cursor: LiveProgram | undefined;
  for (;;) {
    const query = new URLSearchParams({
      select: "id,title,region,category,authority,description,source,published_at",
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
