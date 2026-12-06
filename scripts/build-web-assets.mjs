import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const publicDir = join(root, "apps/web/public");
const runGo = (args, options) => execFileSync("go", args, { cwd: root, encoding: "utf8", ...options });

const { programs } = JSON.parse(readFileSync(join(root, "apps/web/src/lib/programs.json"), "utf8"));
const checks = {};
const seenSlugs = new Set();
for (const program of programs) {
  if (!/^[a-z0-9-]+$/.test(program.slug) || seenSlugs.has(program.slug)) {
    throw new Error(`Invalid or duplicate program URL: ${program.slug}`);
  }
  seenSlugs.add(program.slug);
  for (const url of [program.source, program.apply].filter(Boolean)) {
    if (new URL(url).protocol !== "https:") throw new Error(`Expected an HTTPS source for ${program.slug}`);
  }
  if (!program.check) continue;

  const { rulepack, review_due } = JSON.parse(runGo(["run", "./tools/bundle", "web", program.check.path]));
  if (rulepack.id !== program.check.id || !["draft", "reviewed", "source-verified"].includes(rulepack.status)) {
    throw new Error(`Unexpected rulepack identity or status for ${program.slug}`);
  }
  if (rulepack.inputs.length !== Object.keys(program.check.questions).length ||
      rulepack.inputs.some(({ id, type }) => !Object.hasOwn(program.check.questions, id) || !["bool", "int"].includes(type)) ||
      rulepack.criteria.some(({ id, kind }) => kind !== "verify" && !Object.hasOwn(program.check.criteria, id))) {
    throw new Error(`Form metadata does not match rulepack ${rulepack.id}`);
  }
  checks[program.slug] = { rulepack, review_due };
}
const goroot = runGo(["env", "GOROOT"]).trim();
const runtime = ["lib", "misc"].map((dir) => join(goroot, dir, "wasm", "wasm_exec.js")).find(existsSync);
if (!runtime) throw new Error("Go WebAssembly runtime was not found in GOROOT");

runGo(["build", "-ldflags=-s -w", "-o", join(publicDir, "kenri.wasm"), "./packages/engine/cmd/wasm"], {
  env: { ...process.env, GOOS: "js", GOARCH: "wasm" },
  stdio: "inherit",
});
copyFileSync(runtime, join(publicDir, "kenri-wasm-runtime.js"));
writeFileSync(join(publicDir, "checks.json"), JSON.stringify(checks));
