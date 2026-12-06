import assert from "node:assert/strict";
import test from "node:test";

test("published directory resumes at the last row even if an earlier row is withdrawn", async (context) => {
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_fixture";
  const { fetchLivePrograms } = await import("../src/lib/cloud-programs.ts");
  const publishedAt = "2026-12-06T12:00:00+00:00";
  const rows = Array.from({ length: 101 }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    published_at: publishedAt,
    source: `https://example.gov/guide-${index}`,
  }));
  const requests = context.mock.method(globalThis, "fetch", async (input) => {
    const query = new URL(input, "https://kenri.example").searchParams;
    assert.equal(query.get("order"), "published_at.desc,id.asc");
    assert.equal(query.has("offset"), false);
    if (!query.has("or")) {
      const firstPage = rows.slice(0, 100);
      rows.shift();
      return Response.json(firstPage);
    }
    const boundary = rows[98];
    assert.equal(query.get("or"), `(published_at.lt.${publishedAt},and(published_at.eq.${publishedAt},id.gt.${boundary.id}))`);
    return Response.json(rows.filter(({ id }) => id > boundary.id));
  });

  const listings = await fetchLivePrograms();
  assert.equal(requests.mock.callCount(), 2);
  assert.equal(listings.at(-1).id, rows.at(-1).id);
  assert.equal(new Set(listings.map(({ id }) => id)).size, 101);
});
