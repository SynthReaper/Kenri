import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import {
  SOURCE_ADAPTERS,
  parseCliArgs,
  runImport,
  toGovUkPrograms,
} from "./import-official-programs.mjs";

export function toPrograms(batches, curated, checkedOn) {
  return toGovUkPrograms(batches, curated, checkedOn);
}

async function main(args) {
  // Keep `node scripts/import-govuk-programs.mjs [--write]` working while allowing `--source ...`.
  const parsed = args.length === 0 || (args.length === 1 && args[0] === "--write")
    ? parseCliArgs(["--source", "govuk", ...args])
    : parseCliArgs(args);

  const catalogDir = new URL("../apps/web/src/lib/", import.meta.url);
  const { programs: curated } = JSON.parse(await readFile(new URL("programs.json", catalogDir), "utf8"));
  const { programs, errors } = await runImport(parsed, { curated });
  for (const failure of errors) {
    console.error(`[warn] adapter ${failure.source} failed: ${failure.error}`);
  }
  if (!programs.length) throw new Error("No official guides matched the import");

  const snapshot = JSON.stringify(programs, null, 2) + "\n";
  if (parsed.write) {
    const targetName = parsed.sources.length === 1 && parsed.sources[0] === "govuk"
      ? "programs.govuk.json"
      : "programs.imported.json";
    const staged = new URL(`${targetName}.${randomUUID()}.tmp`, catalogDir);
    try {
      await writeFile(staged, snapshot, "utf8");
      await rename(staged, new URL(targetName, catalogDir));
    } finally {
      await rm(staged, { force: true });
    }
    console.log(`Saved ${programs.length} official guides (${Object.keys(SOURCE_ADAPTERS).filter((k) => parsed.sources.includes(k)).join(", ")}). Review the catalog diff before publishing.`);
  } else {
    process.stdout.write(snapshot);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.cause?.message ?? error.message);
    process.exitCode = 1;
  });
}
