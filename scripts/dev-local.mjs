import http from "node:http";
import https from "node:https";
import { spawn } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const envPath = join(root, ".env");
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
if (!supabaseUrl) {
  throw new Error("SUPABASE_URL must be set in .env to proxy /workspace-api locally.");
}
const sbTarget = new URL(supabaseUrl);
const nextPort = 3001;
const publicPort = 3000;

const nextDev = spawn("pnpm", ["--dir", "apps/web", "exec", "next", "dev", "-p", String(nextPort)], {
  cwd: root,
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env },
});

function proxyRequest(req, res, targetBase, stripPrefix) {
  const rawUrl = req.url || "/";
  const path = stripPrefix && rawUrl.startsWith(stripPrefix)
    ? rawUrl.slice(stripPrefix.length) || "/"
    : rawUrl;
  const target = new URL(path, targetBase);
  const client = target.protocol === "https:" ? https : http;
  const headers = { ...req.headers, host: target.host };
  delete headers.connection;

  const upstream = client.request(
    target,
    { method: req.method, headers },
    (upRes) => {
      res.writeHead(upRes.statusCode || 502, upRes.headers);
      upRes.pipe(res);
    },
  );
  upstream.on("error", (err) => {
    res.writeHead(502, { "Content-Type": "text/plain" });
    res.end(`Proxy error: ${err.message}`);
  });
  req.pipe(upstream);
}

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
  upstream.on("error", () => socket.destroy());
  upstream.end();
});

server.listen(publicPort, "127.0.0.1", () => {
  console.log(`Kenri local dev proxy ready at http://localhost:${publicPort} (/workspace-api -> ${supabaseUrl})`);
});

process.on("SIGINT", () => { nextDev.kill(); server.close(); process.exit(0); });
process.on("SIGTERM", () => { nextDev.kill(); server.close(); process.exit(0); });
