import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  MAX_OFFICIAL_RESPONSE_BYTES,
  SOURCE_ADAPTERS,
  fetchOfficialText,
  isDisallowedHost,
  parseCliArgs,
  validateOfficialFetchUrl,
} from "./import-official-programs.mjs";

test("country open-data adapters normalize offline catalog fixtures and filter unrelated datasets", async () => {
  const previousBrazilApiKey = process.env.BRAZIL_OPEN_DATA_API_KEY;
  if (previousBrazilApiKey == null) {
    process.env.BRAZIL_OPEN_DATA_API_KEY = "test-api-key";
  }
  for (const [id, expectedRegion, expectedHost] of [
    ["australia", "Australia", "data.gov.au"],
    ["germany", "Germany", "govdata.de"],
    ["japan", "Japan", "data.e-gov.go.jp"],
    ["brazil", "Brazil", "dados.gov.br"],
  ]) {
    const adapter = SOURCE_ADAPTERS[id];
    const fixtureUrl = new URL(`./fixtures/import-official-programs/${id}.json`, import.meta.url);
    const fixture = JSON.parse(await readFile(fixtureUrl, "utf8"));
    let requestedUrl = "";
    const programs = await adapter.fetch({
      feedUrl: adapter.defaultFeedUrl,
      checkedOn: "2026-12-31",
      fetchImpl: async (url, init) => {
        requestedUrl = url;
        if (id === "brazil") {
          assert.equal(init.headers["chave-api-dados"], process.env.BRAZIL_OPEN_DATA_API_KEY);
        }
        return new Response(JSON.stringify(fixture), { status: 200 });
      },
    });

    assert.equal(programs.length, 2, `${id} should retain only relevant benefit records`);
    const feedHostname = new URL(requestedUrl).hostname;
    assert.equal(new URL(requestedUrl).protocol, "https:");
    assert.ok(feedHostname === expectedHost || feedHostname.endsWith(`.${expectedHost}`));
    for (const program of programs) {
      const sourceHostname = new URL(program.source).hostname;
      assert.equal(program.region, expectedRegion);
      assert.equal(new URL(program.source).protocol, "https:");
      assert.ok(sourceHostname === expectedHost || sourceHostname.endsWith(`.${expectedHost}`));
      assert.ok(program.description.length >= 15);
      assert.equal(program.sourceChecked, "2026-12-31");
    }
    assert.ok(programs.every(({ title }) => !/tender|procurement|contract/i.test(title)));
  }
  if (previousBrazilApiKey == null) {
    delete process.env.BRAZIL_OPEN_DATA_API_KEY;
  }
});

test("country adapters only accept feed URLs hosted by their official portal", async () => {
  const previousBrazilApiKey = process.env.BRAZIL_OPEN_DATA_API_KEY;
  process.env.BRAZIL_OPEN_DATA_API_KEY = "test-api-key";
  await assert.rejects(
    () => SOURCE_ADAPTERS.australia.fetch({
      feedUrl: "https://data.gov.au.attacker.example/catalog.json",
      checkedOn: "2026-12-31",
      fetchImpl: async () => {
        throw new Error("fetch should not run for a non-official host");
      },
    }),
    /official data\.gov\.au domain/,
  );

  const brazilPrograms = await SOURCE_ADAPTERS.brazil.fetch({
    feedUrl: SOURCE_ADAPTERS.brazil.defaultFeedUrl,
    checkedOn: "2026-12-31",
    fetchImpl: async () => new Response(JSON.stringify({
      result: [{
        id: "family-benefit",
        titulo: "Benefício familiar",
        descricao: "Informações sobre benefício social para famílias.",
        url: "https://attacker.example/family-benefit",
      }],
    }), { status: 200 }),
  });
  assert.deepEqual(brazilPrograms, []);

  const brazilDisplayTitlePrograms = await SOURCE_ADAPTERS.brazil.fetch({
    feedUrl: SOURCE_ADAPTERS.brazil.defaultFeedUrl,
    checkedOn: "2026-12-31",
    fetchImpl: async () => new Response(JSON.stringify({
      result: [{
        id: "family-benefit",
        titulo: "Benefício familiar",
        descricao: "Informações sobre benefício social para famílias.",
        url: "https://dados.gov.br/dados/conjuntos-dados/family-benefit",
        organization: {
          name: "dss",
          title: "Department of Social Services",
        },
      }],
    }), { status: 200 }),
  });
  assert.equal(brazilDisplayTitlePrograms[0]?.authority, "Department of Social Services");

  const australiaTagProgram = await SOURCE_ADAPTERS.australia.fetch({
    feedUrl: SOURCE_ADAPTERS.australia.defaultFeedUrl,
    checkedOn: "2026-12-31",
    fetchImpl: async () => new Response(JSON.stringify({
      result: {
        results: [{
          name: "family-support",
          title: "Family support payment",
          notes: "Information about housing and family benefits.",
          tags: [
            { name: "Tag 1" },
            { name: "Tag 2" },
            { name: "Tag 3" },
            { name: "Tag 4" },
            { name: "Tag 5" },
            { name: "Tag 6" },
            { name: "Tag 7" },
            { name: "Tag 8" },
            { name: "awarded housing support contracts" },
          ],
        }, {
          name: "family-benefit",
          title: "Family benefit",
          notes: "Information about family benefits.",
          tags: [
            { name: "Tag 1" },
            { name: "Tag 2" },
            { name: "Tag 3" },
            { name: "Tag 4" },
            { name: "Tag 5" },
            { name: "Tag 6" },
            { name: "Tag 7" },
            { name: "Tag 8" },
            { name: "benefits" },
          ],
        }],
      },
    }), { status: 200 }),
  });
  assert.equal(australiaTagProgram.length, 1);
  assert.equal(australiaTagProgram[0].title, "Family benefit");

  delete process.env.BRAZIL_OPEN_DATA_API_KEY;
  await assert.rejects(
    () =>
      SOURCE_ADAPTERS.brazil.fetch({
        feedUrl: SOURCE_ADAPTERS.brazil.defaultFeedUrl,
        checkedOn: "2026-12-31",
        fetchImpl: async () => new Response("{}", { status: 200 }),
      }),
    /requires BRAZIL_OPEN_DATA_API_KEY/,
  );

  assert.deepEqual(
    parseCliArgs(["--sources", "australia,germany,japan,brazil"]).sources,
    ["australia", "germany", "japan", "brazil"],
  );
  assert.deepEqual(
    parseCliArgs(["--all"]).sources.slice(0, 4),
    ["australia", "germany", "japan", "brazil"],
  );
  if (previousBrazilApiKey == null) {
    delete process.env.BRAZIL_OPEN_DATA_API_KEY;
  } else {
    process.env.BRAZIL_OPEN_DATA_API_KEY = previousBrazilApiKey;
  }
});

test("isDisallowedHost blocks CGNAT, benchmarking, multicast, reserved, private, and IPv4-mapped IPv6 hosts", () => {
  const blocked = [
    // Local / single-label
    "",
    "localhost",
    "localhost.",
    "sub.localhost",
    "printer.local",
    "intranet",
    // Private / loopback / link-local / unspecified IPv4
    "0.0.0.0",
    "10.0.0.1",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.10",
    // CGNAT 100.64.0.0/10
    "100.64.0.0",
    "100.64.0.1",
    "100.127.255.255",
    // Benchmarking 198.18.0.0/15
    "198.18.0.0",
    "198.18.0.1",
    "198.19.255.255",
    // Multicast 224.0.0.0/4 & Reserved 240.0.0.0/4
    "224.0.0.1",
    "239.255.255.255",
    "240.0.0.1",
    "255.255.255.255",
    // IPv6 loopback, unspecified, ULA, link-local, multicast
    "::",
    "::1",
    "[::1]",
    "0:0:0:0:0:0:0:1",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "fe80::1%eth0",
    "ff02::1",
    // IPv4-mapped IPv6 literals (dotted-quad, bracketed, hex, expanded)
    "::ffff:127.0.0.1",
    "[::ffff:127.0.0.1]",
    "::ffff:7f00:1",
    "[::ffff:7f00:1]",
    "0:0:0:0:0:ffff:7f00:1",
    "::ffff:100.64.0.1",
    "::ffff:8.8.8.8",
  ];

  for (const host of blocked) {
    assert.equal(isDisallowedHost(host), true, `expected ${host} to be disallowed`);
  }

  const allowed = [
    "example.com",
    "www.gov.uk",
    "catalog.data.gov",
    "100.63.255.255",
    "100.128.0.0",
    "198.17.255.255",
    "198.20.0.0",
    "93.184.216.34",
    "2606:4700:4700::1111",
  ];

  for (const host of allowed) {
    assert.equal(isDisallowedHost(host), false, `expected ${host} to be allowed`);
  }

  assert.throws(() => validateOfficialFetchUrl("https://100.64.0.1/feed"), /not an allowed public domain/);
  assert.throws(() => validateOfficialFetchUrl("https://[::ffff:127.0.0.1]/feed"), /not an allowed public domain/);
});

test("fetchOfficialText passes redirect: 'error' and surfaces redirect failures", async () => {
  let capturedInit = null;
  const okFetch = async (_url, init) => {
    capturedInit = init;
    return new Response("{\"ok\":true}", { status: 200 });
  };

  const text = await fetchOfficialText("https://example.com/feed.json", { fetchImpl: okFetch });
  assert.equal(text, "{\"ok\":true}");
  assert.equal(capturedInit.redirect, "error");
  assert.ok(capturedInit.signal instanceof AbortSignal);

  const redirectErrorFetch = async (_url, init) => {
    assert.equal(init.redirect, "error");
    throw new TypeError("fetch failed: unexpected redirect");
  };
  await assert.rejects(
    () => fetchOfficialText("https://example.com/redirect", { fetchImpl: redirectErrorFetch }),
    /redirect/i,
  );
});

test("fetchOfficialText rejects oversized streaming responses, cancels reader, and aborts request", async () => {
  assert.equal(MAX_OFFICIAL_RESPONSE_BYTES, 10 * 1024 * 1024);

  let streamCanceled = false;
  let signalAborted = false;
  let chunksPulled = 0;

  const oversizedFetch = async (_url, init) => {
    init.signal.addEventListener("abort", () => {
      signalAborted = true;
    });

    const stream = new ReadableStream({
      pull(controller) {
        chunksPulled += 1;
        controller.enqueue(new Uint8Array(64).fill(0x61)); // 64 bytes of 'a'
      },
      cancel() {
        streamCanceled = true;
      },
    });

    return new Response(stream, { status: 200 });
  };

  await assert.rejects(
    () => fetchOfficialText("https://example.com/huge.json", {
      fetchImpl: oversizedFetch,
      maxBytes: 128,
    }),
    /exceeds maximum allowed size/i,
  );

  assert.equal(streamCanceled, true);
  assert.equal(signalAborted, true);
  assert.ok(chunksPulled <= 4, `expected streaming to stop promptly, pulled ${chunksPulled} chunks`);
});

test("fetchOfficialText fast-fails when Content-Length exceeds maxBytes", async () => {
  let streamCanceled = false;
  let signalAborted = false;
  let pullCalled = false;

  const fastFailFetch = async (_url, init) => {
    init.signal.addEventListener("abort", () => {
      signalAborted = true;
    });
    const stream = new ReadableStream(
      {
        pull() {
          pullCalled = true;
        },
        cancel() {
          streamCanceled = true;
        },
      },
      { highWaterMark: 0 },
    );
    return new Response(stream, {
      status: 200,
      headers: { "Content-Length": "1024" },
    });
  };

  await assert.rejects(
    () => fetchOfficialText("https://example.com/too-big.json", {
      fetchImpl: fastFailFetch,
      maxBytes: 256,
    }),
    /exceeds maximum allowed size/i,
  );

  assert.equal(pullCalled, false);
  assert.equal(streamCanceled, true);
  assert.equal(signalAborted, true);
});

test("fetchOfficialText handles null response.body and multi-byte UTF-8 split across chunks", async () => {
  const nullBodyFetch = async () => new Response(null, { status: 200 });
  assert.equal(
    await fetchOfficialText("https://example.com/empty", { fetchImpl: nullBodyFetch }),
    "",
  );

  // "México" contains é (0xC3 0xA9); split across two chunks to verify streaming UTF-8 decode.
  const fullBytes = new TextEncoder().encode("México");
  const chunkedFetch = async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(fullBytes.slice(0, 2)); // 'M' + first byte of 'é'
        controller.enqueue(fullBytes.slice(2)); // second byte of 'é' + 'xico'
        controller.close();
      },
    });
    return new Response(stream, { status: 200 });
  };

  assert.equal(
    await fetchOfficialText("https://example.com/utf8", { fetchImpl: chunkedFetch, maxBytes: 64 }),
    "México",
  );
});
