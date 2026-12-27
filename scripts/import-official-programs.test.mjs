import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_OFFICIAL_RESPONSE_BYTES,
  fetchOfficialText,
  isDisallowedHost,
  validateOfficialFetchUrl,
} from "./import-official-programs.mjs";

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
