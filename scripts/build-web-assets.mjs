import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const publicDir = join(root, "apps/web/public");
const runGo = (args, options) => execFileSync("go", args, { cwd: root, encoding: "utf8", ...options });

const guide = "rulepacks/uk/tv-licensing/over-75/0.1.0.yaml";
const rulepack = runGo(["run", "./tools/bundle", "web", guide]);
const goroot = runGo(["env", "GOROOT"]).trim();
const runtime = ["lib", "misc"].map((dir) => join(goroot, dir, "wasm", "wasm_exec.js")).find(existsSync);
if (!runtime) throw new Error("Go WebAssembly runtime was not found in GOROOT");

runGo(["build", "-ldflags=-s -w", "-o", join(publicDir, "kenri.wasm"), "./packages/engine/cmd/wasm"], {
  env: { ...process.env, GOOS: "js", GOARCH: "wasm" },
  stdio: "inherit",
});
copyFileSync(runtime, join(publicDir, "kenri-wasm-runtime.js"));
writeFileSync(join(publicDir, "tv-licence.json"), rulepack);
