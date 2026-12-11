import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { parseBulkInput, draftSchemeWithAI } from "../src/lib/byok-ai";

describe("parseBulkInput", () => {
  it("returns structured errors for malformed JSON without throwing", () => {
    const result = parseBulkInput("{ this is not valid json");
    expect(result.valid).toEqual([]);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors[0]).toMatch(/Invalid JSON/);
  });

  it("parses CSV with quoted multi-line fields as a single row", () => {
    const csv = `title,region,category,authority,description,source,evidence
"Help to Save","United Kingdom","Income & savings","HMRC","A savings scheme
that spans multiple lines.","https://www.gov.uk/help-to-save","Official guidance"`;

    const result = parseBulkInput(csv);
    expect(result.errors).toEqual([]);
    expect(result.valid).toHaveLength(1);
    expect(result.valid[0].title).toBe("Help to Save");
    expect(result.valid[0].description).toContain("multiple lines");
  });
});

describe("draftSchemeWithAI timeout", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("rejects with a clear timeout message when the request is aborted", async () => {
    // Mock fetch so it never resolves until aborted
    globalThis.fetch = vi.fn(() => new Promise(() => {})) as typeof fetch;

    const promise = draftSchemeWithAI({
      provider: "gemini",
      apiKey: "test-key",
      sourceUrl: "https://www.gov.uk/example",
      sourceNotes: "Some guidance text",
    });

    // Advance past the 40s timeout
    vi.advanceTimersByTime(41_000);

    await expect(promise).rejects.toThrow(/timed out/i);
  });
});
