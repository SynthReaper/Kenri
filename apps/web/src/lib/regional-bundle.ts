import { verifyConfiguredBundle, type BundleManifest } from "./bundle-verify.ts";

export interface RegionalBundle {
  format: "kenri-regional-bundle/v1";
  region: string;
  exported_at: string;
  manifest: BundleManifest;
  files: Record<string, string>;
  wasm_base64?: string;
}

export interface CachedRegionalBundle extends RegionalBundle {
  id: string;
  last_synced_at: string;
  verification_status: "verified";
}

export function parseRegionalBundle(value: unknown): RegionalBundle {
  if (!value || typeof value !== "object") throw new Error("Regional bundle must be a JSON object.");
  const b = value as Partial<RegionalBundle>;
  if (b.format !== "kenri-regional-bundle/v1") throw new Error("Unsupported regional bundle format.");
  if (!b.region?.trim()) throw new Error("Regional bundle is missing its region.");
  if (!b.exported_at || Number.isNaN(Date.parse(b.exported_at))) throw new Error("Regional bundle has an invalid export time.");
  if (!b.manifest || typeof b.manifest !== "object") throw new Error("Regional bundle is missing its signed manifest.");
  if (!b.files || typeof b.files !== "object" || Array.isArray(b.files)) throw new Error("Regional bundle is missing its rulepack files.");
  for (const [path, content] of Object.entries(b.files)) {
    if (typeof content !== "string") throw new Error(`Regional bundle file ${path} is not text.`);
  }
  if (b.wasm_base64 !== undefined && typeof b.wasm_base64 !== "string") throw new Error("Cached WASM payload is invalid.");
  return b as RegionalBundle;
}

export async function verifyRegionalBundle(bundle: RegionalBundle, publicKeyPem?: string) {
  const result = await verifyConfiguredBundle(bundle.manifest, bundle.files, publicKeyPem);
  if (result.status !== "verified") {
    const detail = result.errors.length ? `: ${result.errors.join("; ")}` : " (no configured public key)";
    throw new Error(`Regional bundle verification ${result.status}${detail}`);
  }
  return result;
}

export function cacheRegionalBundle(bundle: RegionalBundle, lastSyncedAt = new Date().toISOString(), wasmBase64?: string): CachedRegionalBundle {
  return {
    ...bundle,
    ...(wasmBase64 ? { wasm_base64: wasmBase64 } : {}),
    id: `${bundle.region}:${bundle.manifest.kid ?? "bundle"}:${bundle.exported_at}`,
    last_synced_at: lastSyncedAt,
    verification_status: "verified",
  };
}

export function serializeRegionalBundle(bundle: RegionalBundle): string {
  const { format, region, exported_at, manifest, files, wasm_base64 } = bundle;
  return JSON.stringify({ format, region, exported_at, manifest, files, ...(wasm_base64 ? { wasm_base64 } : {}) }, null, 2);
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
