import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const files = execFileSync("git", ["ls-files", "-z", "-c", "-o", "--exclude-standard", "--", "*.md"], {
  cwd: root,
  encoding: "utf8",
}).split("\0").filter(Boolean);

let errors = 0;
for (const file of new Set(files)) {
  const absolute = resolve(root, file);
  if (!existsSync(absolute)) continue; // A tracked file may be deleted in the working tree.
  const markdown = readFileSync(absolute, "utf8").replace(/^ *(`{3,}|~{3,})[^\r\n]*\r?\n[\s\S]*?^ *\1 *$/gm, "");
  const targets = [
    ...markdown.matchAll(/\]\((<[^>]+>|[^\s)]+)(?:\s+"[^"]*")?\)/g),
    ...markdown.matchAll(/^\[[^\]]+\]:\s+(<[^>]+>|[^\s]+)/gm),
  ];
  for (const [, target] of targets) {
    const url = target.replace(/^<|>$/g, "");
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(url)) continue;
    const [path] = url.split(/[?#]/);
    if (!existsSync(resolve(dirname(absolute), decodeURIComponent(path)))) {
      console.error(`${file}: missing linked path ${url}`);
      errors += 1;
    }
  }
}
if (errors) process.exitCode = 1;
else console.log(`Relative Markdown paths checked across ${new Set(files).size} files`);
