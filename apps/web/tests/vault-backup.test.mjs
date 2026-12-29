import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  decryptVault,
  decryptVaultDualSlotWithPassphrase,
  decryptVaultDualSlotWithPRF,
  encryptVault,
  encryptVaultDualSlot,
  encryptVaultWithPRF,
  decryptVaultWithPRF,
} from "../../../packages/consent/vault.mjs";
import {
  VAULT_BACKUP_KIND,
  VAULT_BACKUP_MAX_BYTES,
  VAULT_BACKUP_MAX_ENTRIES,
  VAULT_BACKUP_VERSION,
  VaultBackupError,
  createVaultBackup,
  isValidVaultEnvelope,
  overlappingVaultKeys,
  parseVaultBackup,
  vaultBackupErrorKey,
} from "../src/lib/vault-backup.ts";

const passphrase = "correct horse battery";
const prfBytes = new Uint8Array(32).fill(7);
// Synthetic answers only.
const answers = { annual_income: "123456", enrolled: "yes", dob: "2007-01-01" };

const single = await encryptVault(passphrase, answers);
const passkeyOnly = await encryptVaultWithPRF(prfBytes, answers);
const dual = await encryptVaultDualSlot(answers, { passphrase, prfOutputBytes: prfBytes });
const stored = [
  { key: "answers:in.example.merit-scholarship", envelope: single },
  { key: "answers:uk.example.passkey", envelope: passkeyOnly },
  { key: "answers:es.example.dual", envelope: dual },
];

function backupWith(mutate) {
  const backup = JSON.parse(createVaultBackup(stored, new Date("2026-12-29T00:00:00Z")).json);
  mutate(backup);
  return JSON.stringify(backup);
}

function assertRejected(text, code = "invalid") {
  assert.throws(() => parseVaultBackup(text), (error) => error instanceof VaultBackupError && error.code === code);
}

test("export then import round-trips single-key, passkey and dual-slot envelopes", async () => {
  const { json } = createVaultBackup(stored, new Date("2026-12-29T00:00:00Z"));
  const backup = JSON.parse(json);
  assert.equal(backup.kind, VAULT_BACKUP_KIND);
  assert.equal(backup.version, VAULT_BACKUP_VERSION);
  assert.equal(backup.exported_at, "2026-12-29T00:00:00.000Z");

  const imported = parseVaultBackup(json);
  assert.deepEqual(imported, stored.map(({ key, envelope }) => ({ key, envelope: JSON.parse(JSON.stringify(envelope)) })));

  const [a, b, c] = imported.map((entry) => entry.envelope);
  assert.deepEqual(await decryptVault(passphrase, a), answers);
  assert.deepEqual(await decryptVaultWithPRF(prfBytes, b), answers);
  assert.deepEqual(await decryptVaultDualSlotWithPassphrase(passphrase, c), answers);
  assert.deepEqual(await decryptVaultDualSlotWithPRF(prfBytes, c), answers);
});

test("the backup holds ciphertext only: no passphrase, PRF bytes or answers", () => {
  const { json } = createVaultBackup(stored);
  for (const secret of [passphrase, "123456", "2007-01-01", "annual_income", "enrolled", "dob", "AQEBAQEBAQ"]) {
    assert.ok(!json.includes(secret), secret);
  }
  assert.ok(!json.includes(Buffer.from(prfBytes).toString("base64")));
});

test("invalid stored entries are left out of the export, and an empty vault cannot be exported", () => {
  const { json, count, skipped } = createVaultBackup([...stored, { key: "answers:broken", envelope: { plaintext: answers } }, { key: "other", envelope: single }]);
  // The panel reports the skipped entries instead of claiming a full export.
  assert.equal(count, stored.length);
  assert.equal(skipped, 2);
  assert.equal(createVaultBackup(stored).skipped, 0);
  assert.deepEqual(JSON.parse(json).entries.map((entry) => entry.key), stored.map((entry) => entry.key));
  assert.throws(() => createVaultBackup([]), (error) => error.code === "empty");
  assert.equal(vaultBackupErrorKey(new VaultBackupError("empty", "x")), "vault.backup_empty");
});

test("legacy v1 envelopes (no version field) are accepted", () => {
  const { version, kdf, ...legacy } = single;
  assert.equal(version, 2);
  assert.equal(kdf, "PBKDF2-HMAC-SHA256");
  assert.equal(isValidVaultEnvelope(legacy), true);
  assert.equal(isValidVaultEnvelope({ ...legacy, kdf }), true);
});

test("malformed files are rejected before anything is saved", () => {
  assertRejected("not json");
  assertRejected("[]");
  assertRejected(JSON.stringify({ kind: "something-else", version: 1, entries: [] }));
  assertRejected(backupWith((b) => { b.entries = []; }));
  assertRejected(backupWith((b) => { b.passphrase = passphrase; }));
  assertRejected(backupWith((b) => { b.entries.push(b.entries[0]); }));
  assertRejected(backupWith((b) => { b.entries[0].key = "settings"; }));
  assertRejected(backupWith((b) => { b.entries[0].answers = answers; }));
  assertRejected("x".repeat(VAULT_BACKUP_MAX_BYTES + 1), "too_large");
});

test("a backup version this build does not know is reported as unsupported", () => {
  const text = backupWith((b) => { b.version = 2; });
  assertRejected(text, "unsupported_version");
  try {
    parseVaultBackup(text);
  } catch (error) {
    assert.equal(vaultBackupErrorKey(error), "vault.backup_unsupported_version");
  }
  assert.equal(vaultBackupErrorKey(new Error("other")), "vault.backup_invalid");
});

test("envelopes with the wrong shape are rejected", () => {
  const bad = [
    { ...single, version: 9 },
    { ...single, answers },
    { ...single, iterations: 1000 },
    { ...single, kdf: "MD5" },
    { ...single, nonce: "AAAA" },
    { ...single, salt: "not base64!" },
    { ...single, ciphertext: "" },
    { ...passkeyOnly, iterations: 600000 },
    { ...dual, slots: {} },
    { ...dual, slots: { ...dual.slots, extra: dual.slots.prf } },
    { ...dual, slots: { passphrase: dual.slots.prf } },
    { ...dual, data: { ...dual.data, plaintext: "x" } },
    { ...dual, slots: { prf: { ...dual.slots.prf, wrapped_dek: "AAAA" } } },
    null,
    "string",
  ];
  for (const envelope of bad) {
    assert.equal(isValidVaultEnvelope(envelope), false, JSON.stringify(envelope)?.slice(0, 80));
    assertRejected(backupWith((b) => { b.entries[0].envelope = envelope; }));
  }
  assert.equal(isValidVaultEnvelope({ ...dual, slots: { prf: dual.slots.prf } }), true);
});

test("overwrites are detected so the panel can ask first", () => {
  assert.deepEqual(overlappingVaultKeys(stored, ["answers:es.example.dual", "answers:other"]), ["answers:es.example.dual"]);
  assert.deepEqual(overlappingVaultKeys(stored, []), []);
});

test("vault panel validates before saving, asks before overwriting, and stays offline", () => {
  const ui = fs.readFileSync("apps/web/src/app/programs/detail/vault-panel.tsx", "utf8");
  assert.doesNotMatch(ui, /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/);
  assert.match(ui, /entries = parseVaultBackup\(await file\.text\(\)\);/);
  assert.match(ui, /backup = createVaultBackup\(entries\);/);
  assert.match(ui, /backup\.skipped > 0 \? "vault\.backup_exported_partial" : "vault\.backup_exported"/);
  assert.match(ui, /t\("vault\.export_backup"\)/);
  assert.match(ui, /t\("vault\.import_backup"\)/);
  // The passphrase state is never part of the exported file.
  const exportFn = ui.slice(ui.indexOf("function exportBackup"), ui.indexOf("async function saveImportedEntries"));
  assert.doesNotMatch(exportFn, /passphrase/);
});

test("backup strings exist in every locale", () => {
  const keys = [
    "vault.backup_heading", "vault.backup_description", "vault.export_backup", "vault.import_backup",
    "vault.backup_exported", "vault.backup_export_failed", "vault.backup_empty", "vault.backup_imported",
    "vault.backup_invalid", "vault.backup_unsupported_version", "vault.backup_confirm_overwrite",
    "vault.backup_confirm_replace", "vault.backup_import_failed", "vault.backup_import_cancelled",
    "vault.backup_too_large", "vault.backup_exported_partial",
  ];
  for (const file of fs.readdirSync("apps/web/src/i18n").filter((name) => name.endsWith(".json"))) {
    const dict = JSON.parse(fs.readFileSync(`apps/web/src/i18n/${file}`, "utf8"));
    for (const key of keys) assert.ok(typeof dict[key] === "string" && dict[key].trim(), `${file}:${key}`);
    assert.match(dict["vault.backup_confirm_overwrite"], /\{count\}/, file);
    assert.match(dict["vault.backup_exported_partial"], /\{count\}/, file);
    // The description must not claim the whole file is unreadable: IDs and the export time are not encrypted.
    assert.match(dict["vault.backup_description"], /ID/, file);
    // Neutral wording: the same message covers missing, older and newer versions.
    assert.doesNotMatch(dict["vault.backup_unsupported_version"], /newer|नए संस्करण|নতুন সংস্করণ|புதிய பதிப்ப|más reciente|أحدث|نئے ورژن/, file);
  }
});

test("long check ids from offline bundles are kept in the backup", () => {
  // A 100-character rulepack id produces "answers:bundle:<id>:<id>", about 216 characters.
  const id = "r".repeat(100);
  const key = `answers:bundle:${id}:${id}`;
  assert.ok(key.length > 200);
  const { json, count, skipped } = createVaultBackup([{ key, envelope: single }]);
  assert.equal(count, 1);
  assert.equal(skipped, 0);
  assert.deepEqual(parseVaultBackup(json).map((entry) => entry.key), [key]);
  // Whitespace and the answers: prefix are still required.
  assert.equal(createVaultBackup([{ key, envelope: single }, { key: "answers:has space", envelope: single }]).skipped, 1);
  assert.throws(() => createVaultBackup([{ key: `answers:${"x".repeat(1025)}`, envelope: single }]), (error) => error.code === "empty");
});

test("export refuses a file the importer would reject", () => {
  const many = Array.from({ length: VAULT_BACKUP_MAX_ENTRIES + 1 }, (_, i) => ({ key: `answers:c${i}`, envelope: single }));
  assert.throws(() => createVaultBackup(many), (error) => error instanceof VaultBackupError && error.code === "too_large");
  // The largest allowed export still imports.
  const { json } = createVaultBackup(many.slice(0, VAULT_BACKUP_MAX_ENTRIES));
  assert.equal(parseVaultBackup(json).length, VAULT_BACKUP_MAX_ENTRIES);

  // One huge (but well-formed) envelope is over the byte limit.
  const huge = { ...single, ciphertext: "A".repeat(Math.ceil(VAULT_BACKUP_MAX_BYTES / 4) * 4) };
  assert.equal(isValidVaultEnvelope(huge), true);
  assert.throws(() => createVaultBackup([{ key: "answers:big", envelope: huge }]), (error) => error.code === "too_large");
  assert.equal(vaultBackupErrorKey(new VaultBackupError("too_large", "x")), "vault.backup_too_large");
});

test("vault panel imports atomically, re-asks on new conflicts and retires stale prompts", () => {
  const ui = fs.readFileSync("apps/web/src/app/programs/detail/vault-panel.tsx", "utf8");
  const save = ui.slice(ui.indexOf("async function saveImportedEntries"), ui.indexOf("function onImportFile"));
  // One transaction checks for overwrites and writes everything.
  assert.match(save, /await importVaultEnvelopes\(entries, approved\);/);
  assert.doesNotMatch(save, /saveVaultEnvelope/);
  // A conflict (even one another tab created) asks again instead of overwriting.
  assert.match(save, /error instanceof VaultImportConflictError[\s\S]*setPendingImport\(\{ entries, replaces:/);
  // The list is refreshed whether the import worked or not.
  assert.match(save, /finally \{\s+await refreshKeys\(\);/);
  assert.match(ui, /saveImportedEntries\(pending\.entries, pending\.replaces\)/);
  // Starting any other action clears the pending prompt.
  const attempt = ui.slice(ui.indexOf("async function attempt"), ui.indexOf("function restoreAnswersToForm"));
  assert.match(attempt, /setPendingImport\(null\);\s+setBusy\(true\);/);
});
