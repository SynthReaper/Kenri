import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

for (const script of ["check-doc-links", "check-i18n", "build-web-assets"]) {
  test(`importing ${script} needs no project data, writes or subprocesses`, () => {
    const output = execFileSync(process.execPath, [
      "--permission", "--allow-fs-read=.",
      "--input-type=module", "--eval", `await import("./${script}.mjs"); console.log("imported");`,
    ], { cwd: new URL(".", import.meta.url), encoding: "utf8" });

    assert.equal(output.trim(), "imported");
  });
}
