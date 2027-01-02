import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function isDirectRun(moduleUrl) {
  if (!process.argv[1]) return false;
  const entry = resolve(process.argv[1]);
  const current = fileURLToPath(moduleUrl);
  return process.platform === "win32"
    ? entry.toLowerCase() === current.toLowerCase()
    : entry === current;
}
