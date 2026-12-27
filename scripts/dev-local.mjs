import http from "node:http";
import https from "node:https";
import { execFileSync, spawn } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const nextPort = 3001;
const publicPort = 3000;

export const DEFAULT_PROXY_TIMEOUT_MS = 30_000;

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailers",
  "transfer-encoding",
  "upgrade",
]);

function parseTimeoutMs(value, fallback = DEFAULT_PROXY_TIMEOUT_MS) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function loadDotEnv(repoRoot) {
  const envPath = join(repoRoot, ".env");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    let val = m[2].trim();
    if (val.startsWith('"') && val.endsWith('"') && val.length >= 2) {
      val = val.slice(1, -1).replace(/\\n/g, "\n").replace(/\\r/g, "\r").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
    } else if (val.startsWith("'") && val.endsWith("'") && val.length >= 2) {
      val = val.slice(1, -1);
    } else {
      val = val.replace(/\s+#.*$/, "").trim();
    }
    process.env[m[1]] = val;
  }
}

export function stripHopByHopHeaders(headers) {
  const toStrip = new Set(HOP_BY_HOP_HEADERS);
  for (const [key, value] of Object.entries(headers || {})) {
    if (key.toLowerCase() !== "connection" || value == null) continue;
    const values = Array.isArray(value) ? value : [String(value)];
    for (const entry of values) {
      for (const token of String(entry).split(",")) {
        const name = token.trim().toLowerCase();
        if (name) toStrip.add(name);
      }
    }
  }

  const cleaned = {};
  for (const [key, value] of Object.entries(headers || {})) {
    if (value === undefined) continue;
    if (toStrip.has(key.toLowerCase())) continue;
    cleaned[key] = value;
  }
  return cleaned;
}

function hasDotDotSegment(pathCandidate) {
  return pathCandidate.split(/[\\/]/).some((segment) => segment === "..");
}

export function resolveProxyTarget(rawUrl, targetBase, stripPrefix = "") {
  const url = rawUrl || "/";
  const stripped = stripPrefix && url.startsWith(stripPrefix)
    ? url.slice(stripPrefix.length) || "/"
    : url;

  const pathOnly = stripped.split(/[?#]/, 1)[0];
  if (hasDotDotSegment(pathOnly)) {
    return null;
  }

  let decoded;
  try {
    decoded = decodeURIComponent(pathOnly);
  } catch {
    return null;
  }
  if (hasDotDotSegment(decoded)) {
    return null;
  }

  let current = decoded;
  for (let pass = 0; pass < 3; pass += 1) {
    let next;
    try {
      next = decodeURIComponent(current);
    } catch {
      break;
    }
    if (next === current) break;
    if (hasDotDotSegment(next)) {
      return null;
    }
    current = next;
  }

  const safePath = "/" + stripped.replace(/^\/+/, "");
  let target;
  try {
    target = new URL(safePath, targetBase);
  } catch {
    return null;
  }
  if (target.origin !== targetBase.origin) {
    return null;
  }
  return target;
}

export function proxyRequest(
  req,
  res,
  targetBase,
  stripPrefix = "",
  { timeoutMs = parseTimeoutMs(process.env.DEV_PROXY_TIMEOUT_MS) } = {},
) {
  const target = resolveProxyTarget(req.url || "/", targetBase, stripPrefix);
  if (!target) {
    res.writeHead(400, { "Content-Type": "text/plain" });
    res.end("Invalid proxy path");
    return;
  }
  const client = targetBase.protocol === "https:" ? https : http;
  const headers = { ...stripHopByHopHeaders(req.headers), host: targetBase.host };

  const upstream = client.request(
    {
      protocol: targetBase.protocol,
      hostname: targetBase.hostname,
      port: targetBase.port || undefined,
      path: `${target.pathname}${target.search}`,
      method: req.method,
      headers,
      timeout: timeoutMs,
    },
    (upRes) => {
      res.writeHead(upRes.statusCode || 502, stripHopByHopHeaders(upRes.headers));
      upRes.pipe(res);
    },
  );
  let timedOut = false;
  upstream.on("timeout", () => {
    timedOut = true;
    upstream.destroy();
    if (!res.headersSent) {
      res.writeHead(504, { "Content-Type": "text/plain" });
      res.end("Gateway Timeout");
    } else if (!res.writableEnded) {
      res.destroy();
    }
  });
  upstream.on("error", (err) => {
    if (timedOut) return;
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "text/plain" });
      res.end(`Proxy error: ${err.message}`);
    } else if (!res.writableEnded) {
      res.destroy(err);
    }
  });
  req.pipe(upstream);
}

export function terminateChildTree(
  child,
  {
    platform = process.platform,
    execFileSyncFn = execFileSync,
    killFn = process.kill,
  } = {},
) {
  if (!child || !Number.isInteger(child.pid) || child.pid <= 0) return;
  if (child.exitCode != null || child.signalCode != null) return;

  if (platform === "win32") {
    try {
      execFileSyncFn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
      return;
    } catch {
      // Child may have already exited; fall back to child.kill() below.
    }
  } else {
    try {
      killFn(-child.pid, "SIGTERM");
      return;
    } catch {
      // Fall back to direct child termination if process group does not exist.
    }
  }

  try {
    child.kill("SIGTERM");
  } catch {
    // Process already exited.
  }
}

export function createShutdownHandler({
  child,
  server,
  exit = process.exit,
  terminate = terminateChildTree,
}) {
  let shuttingDown = false;
  return () => {
    if (shuttingDown) return;
    shuttingDown = true;
    terminate(child);
    if (server) {
      try {
        server.close();
      } catch {
        // Server may already be closed or not listening.
      }
    }
    exit(0);
  };
}

function startDevLocal() {
  loadDotEnv(root);

  const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
  if (!supabaseUrl) {
    throw new Error("SUPABASE_URL must be set in .env to proxy /workspace-api locally.");
  }
  const sbTarget = new URL(supabaseUrl);

  const nextDev = spawn("pnpm", ["--dir", "apps/web", "run", "dev", "--", "-p", String(nextPort)], {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32",
    detached: process.platform !== "win32",
    env: { ...process.env },
  });

  const server = http.createServer((req, res) => {
    if ((req.url || "").startsWith("/workspace-api")) {
      proxyRequest(req, res, sbTarget, "/workspace-api");
      return;
    }
    proxyRequest(req, res, new URL(`http://127.0.0.1:${nextPort}`), "");
  });

  server.on("upgrade", (req, socket, head) => {
    const upstream = http.request({
      hostname: "127.0.0.1",
      port: nextPort,
      path: req.url,
      method: req.method,
      headers: req.headers,
    });
    upstream.on("upgrade", (upRes, upSocket, upHead) => {
      socket.write(`HTTP/1.1 101 Switching Protocols\r\n` +
        Object.entries(upRes.headers).map(([k, v]) => `${k}: ${v}`).join("\r\n") + "\r\n\r\n");
      if (upHead.length) socket.write(upHead);
      upSocket.pipe(socket);
      socket.pipe(upSocket);
    });
    upstream.on("response", (upRes) => {
      upRes.resume();
      socket.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n");
    });
    upstream.on("error", () => socket.destroy());
    upstream.end();
  });

  server.listen(publicPort, "127.0.0.1", () => {
    console.log(`Kenri local dev proxy ready at http://localhost:${publicPort} (/workspace-api -> ${supabaseUrl})`);
  });

  const shutdown = createShutdownHandler({ child: nextDev, server });
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

const currentFile = fileURLToPath(import.meta.url);
const isDirectRun =
  Boolean(process.argv[1]) &&
  (process.platform === "win32"
    ? resolve(process.argv[1]).toLowerCase() === currentFile.toLowerCase()
    : resolve(process.argv[1]) === currentFile);

if (isDirectRun) {
  startDevLocal();
}
