// #397: zero-knowledge backup of the local vault. A backup file carries only the
// encrypted envelopes already stored in IndexedDB, keyed by check. It never holds a
// passphrase, PRF bytes or decrypted answers, and import only accepts envelopes whose
// shape matches what packages/consent/vault.mjs writes.

export const VAULT_BACKUP_KIND = "kenri-vault-backup";
export const VAULT_BACKUP_VERSION = 1;
export const VAULT_BACKUP_FILENAME = "kenri-vault-backup.json";
/** Larger files are refused before parsing. */
export const VAULT_BACKUP_MAX_BYTES = 1_000_000;
const MIN_PBKDF2_ITERATIONS = 600_000;
const MAX_PBKDF2_ITERATIONS = 100_000_000;
const SALT_BYTES = 16;
const NONCE_BYTES = 12;
const GCM_TAG_BYTES = 16;
const WRAPPED_DEK_BYTES = 32 + GCM_TAG_BYTES;
/** Most entries one backup file holds; export and import use the same limit. */
export const VAULT_BACKUP_MAX_ENTRIES = 500;
// Vault keys are "answers:" + the check id, and a check id can repeat a long rulepack id
// (for example "bundle:<id>:<id>"), so allow well beyond the longest key Kenri produces.
const ENTRY_KEY = /^answers:[^\s]{1,1024}$/;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

export interface VaultBackupEntry {
  key: string;
  envelope: unknown;
}

export interface VaultBackup {
  kind: typeof VAULT_BACKUP_KIND;
  version: typeof VAULT_BACKUP_VERSION;
  exported_at: string;
  entries: VaultBackupEntry[];
}

export type VaultBackupErrorCode = "too_large" | "invalid" | "unsupported_version" | "empty";

export class VaultBackupError extends Error {
  readonly code: VaultBackupErrorCode;
  constructor(code: VaultBackupErrorCode, message: string) {
    super(message);
    this.name = "VaultBackupError";
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[], required: readonly string[]): boolean {
  const keys = Object.keys(value);
  return keys.every((key) => allowed.includes(key)) && required.every((key) => Object.hasOwn(value, key));
}

function base64Length(value: unknown): number | null {
  if (typeof value !== "string" || value.length === 0 || value.length % 4 !== 0 || !BASE64.test(value)) return null;
  const padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
  return (value.length / 4) * 3 - padding;
}

function isBase64OfLength(value: unknown, bytes: number): boolean {
  return base64Length(value) === bytes;
}

function isCiphertext(value: unknown): boolean {
  const length = base64Length(value);
  return length !== null && length > GCM_TAG_BYTES;
}

function isValidKdf(kdf: unknown, iterations: unknown): boolean {
  if (kdf === "HKDF-SHA256-PRF") return iterations === 0;
  if (kdf === "PBKDF2-HMAC-SHA256") {
    return Number.isInteger(iterations) && (iterations as number) >= MIN_PBKDF2_ITERATIONS
      && (iterations as number) <= MAX_PBKDF2_ITERATIONS;
  }
  return false;
}

function isValidSlot(slot: unknown, kdf: string): boolean {
  return isRecord(slot)
    && hasOnlyKeys(slot, ["kdf", "iterations", "salt", "nonce", "wrapped_dek"], ["kdf", "iterations", "salt", "nonce", "wrapped_dek"])
    && slot.kdf === kdf
    && isValidKdf(slot.kdf, slot.iterations)
    && isBase64OfLength(slot.salt, SALT_BYTES)
    && isBase64OfLength(slot.nonce, NONCE_BYTES)
    && isBase64OfLength(slot.wrapped_dek, WRAPPED_DEK_BYTES);
}

/**
 * True only for an encrypted envelope in a format the vault can unlock:
 * legacy v1 / v2 single-key envelopes, or v3 / v4 dual-slot envelopes.
 * Unknown fields are refused, so a file cannot carry plaintext alongside the ciphertext.
 */
export function isValidVaultEnvelope(envelope: unknown): boolean {
  if (!isRecord(envelope)) return false;
  const { version } = envelope;

  if (version === undefined) {
    // Legacy v1: passphrase only, `kdf` may be absent.
    return hasOnlyKeys(envelope, ["kdf", "iterations", "salt", "nonce", "ciphertext"], ["iterations", "salt", "nonce", "ciphertext"])
      && (envelope.kdf === undefined || envelope.kdf === "PBKDF2-HMAC-SHA256")
      && isValidKdf("PBKDF2-HMAC-SHA256", envelope.iterations)
      && isBase64OfLength(envelope.salt, SALT_BYTES)
      && isBase64OfLength(envelope.nonce, NONCE_BYTES)
      && isCiphertext(envelope.ciphertext);
  }

  if (version === 2) {
    const fields = ["version", "kdf", "iterations", "salt", "nonce", "ciphertext"];
    return hasOnlyKeys(envelope, fields, fields)
      && isValidKdf(envelope.kdf, envelope.iterations)
      && isBase64OfLength(envelope.salt, SALT_BYTES)
      && isBase64OfLength(envelope.nonce, NONCE_BYTES)
      && isCiphertext(envelope.ciphertext);
  }

  if (version === 3 || version === 4) {
    const { data, slots } = envelope;
    if (!hasOnlyKeys(envelope, ["version", "data", "slots"], ["version", "data", "slots"])) return false;
    if (!isRecord(data) || !hasOnlyKeys(data, ["nonce", "ciphertext"], ["nonce", "ciphertext"])) return false;
    if (!isBase64OfLength(data.nonce, NONCE_BYTES) || !isCiphertext(data.ciphertext)) return false;
    if (!isRecord(slots) || !hasOnlyKeys(slots, ["passphrase", "prf"], [])) return false;
    if (slots.passphrase === undefined && slots.prf === undefined) return false;
    if (slots.passphrase !== undefined && !isValidSlot(slots.passphrase, "PBKDF2-HMAC-SHA256")) return false;
    if (slots.prf !== undefined && !isValidSlot(slots.prf, "HKDF-SHA256-PRF")) return false;
    return true;
  }

  return false;
}

export function isValidVaultEntryKey(key: unknown): key is string {
  return typeof key === "string" && ENTRY_KEY.test(key);
}

/**
 * Builds the backup JSON from stored envelopes. Entries that are not valid
 * encrypted envelopes are left out rather than exported.
 */
export interface CreatedVaultBackup {
  json: string;
  /** Entries written to the file. */
  count: number;
  /** Stored entries left out because they are not valid encrypted envelopes. */
  skipped: number;
}

export function createVaultBackup(entries: readonly VaultBackupEntry[], now: Date = new Date()): CreatedVaultBackup {
  const valid = entries.filter((entry) => isValidVaultEntryKey(entry.key) && isValidVaultEnvelope(entry.envelope));
  if (valid.length === 0) throw new VaultBackupError("empty", "There are no encrypted entries to back up.");
  // Never write a file that parseVaultBackup would refuse.
  if (valid.length > VAULT_BACKUP_MAX_ENTRIES) {
    throw new VaultBackupError("too_large", `A backup holds at most ${VAULT_BACKUP_MAX_ENTRIES} entries.`);
  }
  const backup: VaultBackup = {
    kind: VAULT_BACKUP_KIND,
    version: VAULT_BACKUP_VERSION,
    exported_at: now.toISOString(),
    entries: valid.map(({ key, envelope }) => ({ key, envelope })),
  };
  const json = JSON.stringify(backup, null, 2);
  // Measured in UTF-8 bytes: never less than the character count parseVaultBackup checks.
  if (new TextEncoder().encode(json).length > VAULT_BACKUP_MAX_BYTES) {
    throw new VaultBackupError("too_large", "Backup would exceed the maximum file size.");
  }
  return { json, count: valid.length, skipped: entries.length - valid.length };
}

/** Parses and checks a backup file. Throws VaultBackupError; nothing is saved here. */
export function parseVaultBackup(text: string): VaultBackupEntry[] {
  if (typeof text !== "string" || text.length > VAULT_BACKUP_MAX_BYTES) {
    throw new VaultBackupError("too_large", "Backup file is too large.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new VaultBackupError("invalid", "Backup file is not valid JSON.");
  }
  if (!isRecord(parsed) || parsed.kind !== VAULT_BACKUP_KIND) {
    throw new VaultBackupError("invalid", "This is not a Kenri vault backup.");
  }
  if (parsed.version !== VAULT_BACKUP_VERSION) {
    throw new VaultBackupError("unsupported_version", `Unsupported backup version: ${String(parsed.version)}`);
  }
  if (!hasOnlyKeys(parsed, ["kind", "version", "exported_at", "entries"], ["kind", "version", "entries"])) {
    throw new VaultBackupError("invalid", "Backup has unexpected fields.");
  }
  const { entries } = parsed;
  if (!Array.isArray(entries) || entries.length === 0 || entries.length > VAULT_BACKUP_MAX_ENTRIES) {
    throw new VaultBackupError("invalid", "Backup has no usable entries.");
  }
  const seen = new Set<string>();
  return entries.map((entry, index) => {
    if (!isRecord(entry) || !hasOnlyKeys(entry, ["key", "envelope"], ["key", "envelope"])
      || !isValidVaultEntryKey(entry.key) || seen.has(entry.key) || !isValidVaultEnvelope(entry.envelope)) {
      throw new VaultBackupError("invalid", `Backup entry ${index + 1} is not a valid encrypted vault entry.`);
    }
    seen.add(entry.key);
    return { key: entry.key, envelope: entry.envelope };
  });
}

/** Entries in the backup that would replace something already saved on this device. */
export function overlappingVaultKeys(entries: readonly VaultBackupEntry[], existingKeys: readonly string[]): string[] {
  const existing = new Set(existingKeys);
  return entries.map((entry) => entry.key).filter((key) => existing.has(key));
}

export function vaultBackupErrorKey(error: unknown): string {
  if (error instanceof VaultBackupError) {
    if (error.code === "unsupported_version") return "vault.backup_unsupported_version";
    if (error.code === "empty") return "vault.backup_empty";
    if (error.code === "too_large") return "vault.backup_too_large";
  }
  return "vault.backup_invalid";
}
