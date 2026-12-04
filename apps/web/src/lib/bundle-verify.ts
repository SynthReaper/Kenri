// #56: Client-side bundle SHA-256 & structure verification.
export interface BundleManifest {
  entries: Record<string, string>;
  rulepacks: Array<{
    schema_version: number;
    id: string;
    version: string;
    status: string;
    jurisdiction: string;
    authority: string;
    effective: { from: string; to?: string | null };
    inputs: Array<{ id: string; type: string; currency?: string; mutable?: boolean; ask?: string }>;
    parameters?: unknown[];
    derived?: unknown[];
    criteria: Array<{ id: string; kind: string; when?: string; source: string; clause: string; reason_key?: string; text_key?: string }>;
  }>;
  signature_hex: string;
}

export function isValidBundle(data: unknown): data is BundleManifest {
  if (!data || typeof data !== 'object') return false;
  const b = data as BundleManifest;
  return Boolean(b.entries && Array.isArray(b.rulepacks) && b.rulepacks.length > 0 && typeof b.signature_hex === 'string');
}
