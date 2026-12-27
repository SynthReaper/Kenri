import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {
  createShutdownHandler,
  proxyRequest,
  resolveProxyTarget,
  stripHopByHopHeaders,
  terminateChildTree,
} from "./dev-local.mjs";

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve(addr.port);
    });
  });
}

function close(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

function rawHttpRequest({ port, path, method = "GET", headers = {} }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port, path, method, headers }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks).toString("utf8"),
        });
      });
    });
    req.on("error", reject);
    req.end();
  });
}

test("stripHopByHopHeaders removes RFC hop-by-hop and Connection-listed headers case-insensitively", () => {
  const cleaned = stripHopByHopHeaders({
    Connection: "Keep-Alive, X-Custom-Hop, x-other-hop",
    "Keep-Alive": "timeout=5",
    "Proxy-Authenticate": "Basic",
    "Proxy-Authorization": "Basic secret",
    TE: "trailers",
    Trailers: "Expires",
    "Transfer-Encoding": "chunked",
    Upgrade: "h2c",
    "x-custom-hop": "drop-1",
    "X-Other-Hop": "drop-2",
    Authorization: "Bearer token",
    apikey: "sb_publishable_test",
    "set-cookie": ["a=1", "b=2"],
  });

  assert.deepEqual(cleaned, {
    Authorization: "Bearer token",
    apikey: "sb_publishable_test",
    "set-cookie": ["a=1", "b=2"],
  });
});

test("stripHopByHopHeaders handles array Connection values", () => {
  const cleaned = stripHopByHopHeaders({
    connection: ["keep-alive", "x-hop-a, x-hop-b"],
    "x-hop-a": "1",
    "x-hop-b": "2",
    "content-type": "application/json",
  });

  assert.deepEqual(cleaned, { "content-type": "application/json" });
});

test("resolveProxyTarget rejects raw, encoded, double-encoded, backslash traversal, and malformed encoding", () => {
  const base = new URL("https://example.supabase.co");

  const rejected = [
    "/workspace-api/../admin",
    "/workspace-api/rest/v1/..%2f..%2fadmin",
    "/workspace-api/%2e%2e/admin",
    "/workspace-api/%2E%2E%2Fadmin",
    "/workspace-api/%252e%252e%252fadmin",
    "/workspace-api/rest/v1/..%5cadmin",
    "/workspace-api/rest/v1/..\\admin",
    "/workspace-api/%2e%2e",
    "/workspace-api/%zz",
    "/workspace-api/%E0%A4%A",
    "/workspace-api/\\evil.example/path",
  ];

  for (const path of rejected) {
    assert.equal(resolveProxyTarget(path, base, "/workspace-api"), null, `expected reject for ${path}`);
  }

  const allowed = [
    ["/workspace-api/rest/v1/programs?select=id&note=..%2fok", "/rest/v1/programs?select=id&note=..%2fok"],
    ["/workspace-api/rest/v1/items/100%25", "/rest/v1/items/100%25"],
    ["/workspace-api/rest/v1/programs#../frag", "/rest/v1/programs"],
    ["/_next/static/chunks/[...slug].js", "/_next/static/chunks/[...slug].js"],
  ];

  for (const [input, expectedPathAndSearch] of allowed) {
    const strip = input.startsWith("/workspace-api") ? "/workspace-api" : "";
    const resolved = resolveProxyTarget(input, base, strip);
    assert.ok(resolved, `expected allow for ${input}`);
    assert.equal(`${resolved.pathname}${resolved.search}`, expectedPathAndSearch);
  }
});

test("proxyRequest strips hop-by-hop headers on request and response", async () => {
  let seenUpstreamHeaders = null;
  const upstream = http.createServer((req, res) => {
    seenUpstreamHeaders = req.headers;
    res.writeHead(200, {
      "Content-Type": "text/plain",
      Connection: "keep-alive, x-resp-hop",
      "Keep-Alive": "timeout=99, max=100",
      "Proxy-Authenticate": "Basic",
      "X-Resp-Hop": "should-not-forward",
      "X-End-To-End": "ok",
    });
    res.end("hello");
  });
  const upstreamPort = await listen(upstream);

  const proxy = http.createServer((req, res) => {
    proxyRequest(req, res, new URL(`http://127.0.0.1:${upstreamPort}`), "/workspace-api");
  });
  const proxyPort = await listen(proxy);

  try {
    const response = await rawHttpRequest({
      port: proxyPort,
      path: "/workspace-api/rest/v1/test",
      headers: {
        Connection: "keep-alive, x-req-hop",
        "Keep-Alive": "timeout=5",
        "Proxy-Authorization": "Basic abc",
        TE: "trailers",
        "X-Req-Hop": "drop-me",
        "X-Keep-Me": "present",
      },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.body, "hello");

    assert.equal(seenUpstreamHeaders["x-keep-me"], "present");
    assert.equal(seenUpstreamHeaders["x-req-hop"], undefined);
    assert.equal(seenUpstreamHeaders["keep-alive"], undefined);
    assert.equal(seenUpstreamHeaders["proxy-authorization"], undefined);
    assert.equal(seenUpstreamHeaders.te, undefined);

    assert.equal(response.headers["x-end-to-end"], "ok");
    assert.equal(response.headers["x-resp-hop"], undefined);
    assert.equal(response.headers["proxy-authenticate"], undefined);
    assert.notEqual(response.headers["keep-alive"], "timeout=99, max=100");
  } finally {
    await close(proxy);
    await close(upstream);
  }
});

test("proxyRequest rejects encoded traversal with 400 without forwarding upstream", async () => {
  let upstreamHits = 0;
  const upstream = http.createServer((req, res) => {
    upstreamHits += 1;
    res.writeHead(200);
    res.end("should-not-be-reached");
  });
  const upstreamPort = await listen(upstream);

  const proxy = http.createServer((req, res) => {
    proxyRequest(req, res, new URL(`http://127.0.0.1:${upstreamPort}`), "/workspace-api");
  });
  const proxyPort = await listen(proxy);

  try {
    for (const badPath of [
      "/workspace-api/..%2fsecret",
      "/workspace-api/%2e%2e/secret",
      "/workspace-api/%252e%252e%252fsecret",
      "/workspace-api/..%5csecret",
      "/workspace-api/%zz",
    ]) {
      const response = await rawHttpRequest({ port: proxyPort, path: badPath });
      assert.equal(response.statusCode, 400, `expected 400 for ${badPath}`);
    }
    assert.equal(upstreamHits, 0);
  } finally {
    await close(proxy);
    await close(upstream);
  }
});

test("proxyRequest returns 504 Gateway Timeout and destroys stalled upstream request", async () => {
  let upstreamAborted = false;
  const upstream = http.createServer((req) => {
    req.on("close", () => {
      upstreamAborted = true;
    });
    // Intentionally never respond to trigger timeout.
  });
  const upstreamPort = await listen(upstream);

  const proxy = http.createServer((req, res) => {
    proxyRequest(req, res, new URL(`http://127.0.0.1:${upstreamPort}`), "/workspace-api", {
      timeoutMs: 80,
    });
  });
  const proxyPort = await listen(proxy);

  try {
    const response = await rawHttpRequest({
      port: proxyPort,
      path: "/workspace-api/rest/v1/slow",
    });

    assert.equal(response.statusCode, 504);
    assert.match(response.body, /Gateway Timeout/i);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(upstreamAborted, true);
  } finally {
    await close(proxy);
    await close(upstream);
  }
});

test("terminateChildTree uses taskkill /t /f on win32 and falls back gracefully on error", () => {
  const execCalls = [];
  let killCalls = 0;
  const child = {
    pid: 4242,
    exitCode: null,
    signalCode: null,
    kill: () => { killCalls += 1; },
  };

  terminateChildTree(child, {
    platform: "win32",
    execFileSyncFn: (cmd, args, opts) => {
      execCalls.push({ cmd, args, opts });
    },
  });

  assert.deepEqual(execCalls, [
    { cmd: "taskkill", args: ["/pid", "4242", "/t", "/f"], opts: { stdio: "ignore" } },
  ]);
  assert.equal(killCalls, 0);

  // If taskkill throws (e.g. already exited or unavailable), falls back without throwing.
  terminateChildTree(child, {
    platform: "win32",
    execFileSyncFn: () => {
      throw new Error("ERROR: The process was not found.");
    },
  });
  assert.equal(killCalls, 1);

  // Already-exited child is ignored.
  let skippedCalls = 0;
  terminateChildTree(
    { pid: 4242, exitCode: 0, signalCode: null, kill: () => { skippedCalls += 1; } },
    { platform: "win32", execFileSyncFn: () => { skippedCalls += 1; } },
  );
  assert.equal(skippedCalls, 0);
});

test("terminateChildTree sends SIGTERM to process group on POSIX with direct fallback", () => {
  const groupKills = [];
  let directKills = 0;
  const child = {
    pid: 5150,
    exitCode: null,
    signalCode: null,
    kill: () => { directKills += 1; },
  };

  terminateChildTree(child, {
    platform: "linux",
    killFn: (pid, sig) => groupKills.push({ pid, sig }),
  });
  assert.deepEqual(groupKills, [{ pid: -5150, sig: "SIGTERM" }]);
  assert.equal(directKills, 0);

  terminateChildTree(child, {
    platform: "linux",
    killFn: () => {
      throw new Error("ESRCH");
    },
  });
  assert.equal(directKills, 1);
});

test("createShutdownHandler runs cleanup only once across repeated signals", () => {
  let terminateCount = 0;
  let closeCount = 0;
  let exitCodes = [];
  const shutdown = createShutdownHandler({
    child: { pid: 1234 },
    server: { close: () => { closeCount += 1; } },
    terminate: () => { terminateCount += 1; },
    exit: (code) => { exitCodes.push(code); },
  });

  shutdown();
  shutdown();
  shutdown();

  assert.equal(terminateCount, 1);
  assert.equal(closeCount, 1);
  assert.deepEqual(exitCodes, [0]);
});
