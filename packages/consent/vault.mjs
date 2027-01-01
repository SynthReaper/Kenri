// ADR-0006: AES-256-GCM vault with PBKDF2-HMAC-SHA256 (>= 600,000 iterations),
// WebAuthn PRF support, AES-GCM AAD, and dual-slot DEK wrapping (#68, #261).
import { bytesToBase64, base64ToBytes, concatBytes, encodeLengthPrefixed } from './encoding.mjs';

export const MIN_PBKDF2_ITERATIONS = 600_000;
// The same ceiling apps/web/src/lib/vault-backup.ts applies before unlocking a
// backup, so a hostile envelope cannot ask this package for an unbounded
// PBKDF2 count.
export const MAX_PBKDF2_ITERATIONS = 100_000_000;
export const VAULT_VERSION_AAD = 2;
export const VAULT_VERSION_DUAL = 3;
export const VAULT_VERSION_DUAL_AAD = 4;
const SALT_BYTES = 16;
const NONCE_BYTES = 12;
const PRF_BYTES = 32;
const DEK_BYTES = 32;
const GCM_TAG_BYTES = 16;
const DUAL_DATA_AAD_DOMAIN = 'kenri-vault-dual-data';

const subtle = () => globalThis.crypto.subtle;

function toUint8Array(value, name, expectedLength) {
  let bytes;
  if (value instanceof Uint8Array) {
    bytes = value;
  } else if (value instanceof ArrayBuffer) {
    bytes = new Uint8Array(value);
  } else if (ArrayBuffer.isView(value)) {
    bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  } else {
    throw new Error(`Missing or invalid ${name}.`);
  }
  if (expectedLength !== undefined && bytes.byteLength !== expectedLength) {
    throw new Error(`Invalid ${name} length: expected ${expectedLength} bytes.`);
  }
  return bytes;
}

function decodeExactBase64(value, name, expectedLength) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Missing or invalid ${name}.`);
  }
  let bytes;
  try {
    bytes = base64ToBytes(value);
  } catch {
    throw new Error(`Invalid base64 encoding for ${name}.`);
  }
  if (expectedLength !== null && bytes.byteLength !== expectedLength) {
    throw new Error(`Invalid ${name} length: expected ${expectedLength} bytes.`);
  }
  if (expectedLength === null && bytes.byteLength === 0) {
    throw new Error(`Missing or empty ${name}.`);
  }
  return bytes;
}

function buildVaultAAD(version, kdf, iterations, saltBytes) {
  const enc = new TextEncoder();
  const parts = [
    encodeLengthPrefixed(enc.encode(String(version))),
    encodeLengthPrefixed(enc.encode(kdf)),
    encodeLengthPrefixed(enc.encode(String(iterations))),
    encodeLengthPrefixed(saltBytes),
  ];
  return concatBytes(parts);
}

function assertNonEmptyPassphrase(passphrase) {
  if (typeof passphrase !== 'string' || passphrase.length === 0) {
    throw new TypeError('Vault passphrase must be a non-empty string.');
  }
}

// assertPbkdf2Iterations is the single iteration-range rule, applied at the shared
// derivation boundary as well as at the envelope preflight, so this package can
// neither spend nor create an unbounded count (#612).
function assertPbkdf2Iterations(iterations) {
  if (!Number.isInteger(iterations) || iterations < MIN_PBKDF2_ITERATIONS) {
    throw new Error(`PBKDF2 iterations must be an integer >= ${MIN_PBKDF2_ITERATIONS}`);
  }
  if (iterations > MAX_PBKDF2_ITERATIONS) {
    throw new Error(`PBKDF2 iterations must be an integer <= ${MAX_PBKDF2_ITERATIONS}`);
  }
}

export async function deriveVaultKey(passphrase, saltBytes, iterations = MIN_PBKDF2_ITERATIONS) {
  assertNonEmptyPassphrase(passphrase);
  assertPbkdf2Iterations(iterations);
  const baseKey = await subtle().importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return subtle().deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptVault(passphrase, profileObj, iterations = MIN_PBKDF2_ITERATIONS) {
  assertNonEmptyPassphrase(passphrase);
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const nonce = globalThis.crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const key = await deriveVaultKey(passphrase, salt, iterations);
  const kdf = 'PBKDF2-HMAC-SHA256';
  const aad = buildVaultAAD(VAULT_VERSION_AAD, kdf, iterations, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify(profileObj));
  const ciphertext = new Uint8Array(
    await subtle().encrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad }, key, plaintext),
  );
  return {
    version: VAULT_VERSION_AAD,
    kdf,
    iterations,
    salt: bytesToBase64(salt),
    nonce: bytesToBase64(nonce),
    ciphertext: bytesToBase64(ciphertext),
  };
}

export async function decryptVault(passphrase, envelope, options = {}) {
  if (!envelope || typeof envelope !== 'object') {
    throw new Error('Invalid vault envelope.');
  }
  // Legacy v1 envelopes lack AAD; require explicit opt-in via { allowLegacyV1: true }.
  if (envelope.version === undefined) {
    if (!options?.allowLegacyV1) {
      throw new Error('Legacy v1 vault envelope lacks AAD; pass { allowLegacyV1: true } to decrypt.');
    }
    const salt = decodeExactBase64(envelope.salt, 'salt', SALT_BYTES);
    const nonce = decodeExactBase64(envelope.nonce, 'nonce', NONCE_BYTES);
    const ciphertext = decodeExactBase64(envelope.ciphertext, 'ciphertext', null);
    const key = await deriveVaultKey(passphrase, salt, envelope.iterations);
    const plainBuf = await subtle().decrypt({ name: 'AES-GCM', iv: nonce }, key, ciphertext);
    return JSON.parse(new TextDecoder().decode(plainBuf));
  }
  if (envelope.version !== VAULT_VERSION_AAD) {
    throw new Error(`Unsupported vault envelope version: ${envelope.version}`);
  }
  if (envelope.kdf !== 'PBKDF2-HMAC-SHA256') {
    throw new Error(`Unsupported vault KDF: ${envelope.kdf}`);
  }
  if (!Number.isInteger(envelope.iterations) || envelope.iterations < MIN_PBKDF2_ITERATIONS) {
    throw new Error(`PBKDF2 iterations must be an integer >= ${MIN_PBKDF2_ITERATIONS}`);
  }
  const salt = decodeExactBase64(envelope.salt, 'salt', SALT_BYTES);
  const nonce = decodeExactBase64(envelope.nonce, 'nonce', NONCE_BYTES);
  const ciphertext = decodeExactBase64(envelope.ciphertext, 'ciphertext', null);
  const key = await deriveVaultKey(passphrase, salt, envelope.iterations);
  const aad = buildVaultAAD(envelope.version, envelope.kdf, envelope.iterations, salt);
  const plainBuf = await subtle().decrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: aad },
    key,
    ciphertext,
  );
  return JSON.parse(new TextDecoder().decode(plainBuf));
}

// #68, #261: WebAuthn PRF key-derivation option (strict 32-byte PRF output -> HKDF/AES-256-GCM).
export async function deriveVaultKeyFromPRF(prfOutputBytes, saltBytes) {
  const prf = toUint8Array(prfOutputBytes, 'prfOutputBytes', PRF_BYTES);
  const salt = toUint8Array(saltBytes, 'saltBytes', SALT_BYTES);
  const baseKey = await subtle().importKey('raw', prf, 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt, info: new TextEncoder().encode('kenri-vault-v1') },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptVaultWithPRF(prfOutputBytes, profileObj) {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const nonce = globalThis.crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const key = await deriveVaultKeyFromPRF(prfOutputBytes, salt);
  const kdf = 'HKDF-SHA256-PRF';
  const iterations = 0;
  const aad = buildVaultAAD(VAULT_VERSION_AAD, kdf, iterations, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify(profileObj));
  const ciphertext = new Uint8Array(
    await subtle().encrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad }, key, plaintext),
  );
  return {
    version: VAULT_VERSION_AAD,
    kdf,
    iterations,
    salt: bytesToBase64(salt),
    nonce: bytesToBase64(nonce),
    ciphertext: bytesToBase64(ciphertext),
  };
}

export async function decryptVaultWithPRF(prfOutputBytes, envelope) {
  if (!envelope || typeof envelope !== 'object' || envelope.version !== VAULT_VERSION_AAD) {
    throw new Error('Invalid PRF vault envelope version.');
  }
  if (envelope.kdf !== 'HKDF-SHA256-PRF' || envelope.iterations !== 0) {
    throw new Error('Invalid PRF vault envelope metadata.');
  }
  const salt = decodeExactBase64(envelope.salt, 'salt', SALT_BYTES);
  const nonce = decodeExactBase64(envelope.nonce, 'nonce', NONCE_BYTES);
  const ciphertext = decodeExactBase64(envelope.ciphertext, 'ciphertext', null);
  const key = await deriveVaultKeyFromPRF(prfOutputBytes, salt);
  const aad = buildVaultAAD(envelope.version, envelope.kdf, envelope.iterations, salt);
  const plainBuf = await subtle().decrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: aad },
    key,
    ciphertext,
  );
  return JSON.parse(new TextDecoder().decode(plainBuf));
}

function buildDualDataAAD(version) {
  const enc = new TextEncoder();
  const parts = [
    encodeLengthPrefixed(enc.encode(String(version))),
    encodeLengthPrefixed(enc.encode(DUAL_DATA_AAD_DOMAIN)),
  ];
  return concatBytes(parts);
}

async function wrapRawDEK(wrappingKey, rawDEK, kdf, iterations, salt, version = VAULT_VERSION_DUAL_AAD) {
  const nonce = globalThis.crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const aad = buildVaultAAD(version, kdf, iterations, salt);
  const wrapped = new Uint8Array(
    await subtle().encrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad }, wrappingKey, rawDEK),
  );
  return {
    kdf,
    iterations,
    salt: bytesToBase64(salt),
    nonce: bytesToBase64(nonce),
    wrapped_dek: bytesToBase64(wrapped),
  };
}

// unwrapRawDEK takes the slot bytes the preflight already validated and decoded,
// so nothing between the check and the derivation re-reads a live envelope.
async function unwrapRawDEK(wrappingKey, { salt, nonce, wrapped }, expectedKdf, version, iterations) {
  const aad = buildVaultAAD(version, expectedKdf, iterations, salt);
  const rawBuf = await subtle().decrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: aad },
    wrappingKey,
    wrapped,
  );
  if (rawBuf.byteLength !== DEK_BYTES) {
    throw new Error(`Invalid DEK length: expected ${DEK_BYTES} bytes.`);
  }
  return new Uint8Array(rawBuf);
}

// decryptDualData takes the data bytes the preflight already validated and
// decoded. The legacy v3 opt-in is enforced in that preflight, before derivation.
async function decryptDualData(rawDEK, { nonce, ciphertext }, version) {
  const dek = await subtle().importKey('raw', rawDEK, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const params = version === VAULT_VERSION_DUAL_AAD
    ? { name: 'AES-GCM', iv: nonce, additionalData: buildDualDataAAD(version) }
    : { name: 'AES-GCM', iv: nonce };
  const plainBuf = await subtle().decrypt(params, dek, ciphertext);
  return JSON.parse(new TextDecoder().decode(plainBuf));
}

function assertSupportedDualVersion(version) {
  if (version !== VAULT_VERSION_DUAL && version !== VAULT_VERSION_DUAL_AAD) {
    return false;
  }
  return true;
}

export async function encryptVaultDualSlot(profileObj, { passphrase, prfOutputBytes, iterations = MIN_PBKDF2_ITERATIONS } = {}) {
  if (passphrase !== undefined) {
    assertNonEmptyPassphrase(passphrase);
  }
  if (!passphrase && !prfOutputBytes) {
    throw new Error('At least one wrapping slot (passphrase or prfOutputBytes) is required.');
  }
  const version = VAULT_VERSION_DUAL_AAD;
  const rawDEK = globalThis.crypto.getRandomValues(new Uint8Array(DEK_BYTES));
  const dek = await subtle().importKey('raw', rawDEK, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const dataNonce = globalThis.crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const plaintext = new TextEncoder().encode(JSON.stringify(profileObj));
  const ciphertext = new Uint8Array(
    await subtle().encrypt(
      { name: 'AES-GCM', iv: dataNonce, additionalData: buildDualDataAAD(version) },
      dek,
      plaintext,
    ),
  );

  const slots = {};
  if (passphrase) {
    const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
    const key = await deriveVaultKey(passphrase, salt, iterations);
    slots.passphrase = await wrapRawDEK(key, rawDEK, 'PBKDF2-HMAC-SHA256', iterations, salt, version);
  }
  if (prfOutputBytes) {
    const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
    const key = await deriveVaultKeyFromPRF(prfOutputBytes, salt);
    slots.prf = await wrapRawDEK(key, rawDEK, 'HKDF-SHA256-PRF', 0, salt, version);
  }

  return {
    version,
    data: {
      nonce: bytesToBase64(dataNonce),
      ciphertext: bytesToBase64(ciphertext),
    },
    slots,
  };
}

// assertEnvelopeSlot checks what can be decided about the selected slot from the
// envelope itself: the kdf, the iteration range, the exact salt and nonce lengths,
// and that wrapped_dek is valid base64. It runs before any key derivation, so a
// malformed slot fails at once instead of after 600,000 PBKDF2 rounds (#612).
function assertEnvelopeSlot(slot, expectedKdf) {
  if (!slot || typeof slot !== 'object' || slot.kdf !== expectedKdf) {
    throw new Error('Invalid vault key slot.');
  }
  const iterations = slot.iterations;
  if (expectedKdf === 'HKDF-SHA256-PRF') {
    if (iterations !== 0) {
      throw new Error('Invalid PRF slot iterations: must be 0.');
    }
  } else {
    assertPbkdf2Iterations(iterations);
  }
  const salt = decodeExactBase64(slot.salt, 'salt', SALT_BYTES);
  const nonce = decodeExactBase64(slot.nonce, 'nonce', NONCE_BYTES);
  const wrapped = decodeExactBase64(slot.wrapped_dek, 'wrapped_dek', null);
  if (wrapped.byteLength !== DEK_BYTES + GCM_TAG_BYTES) {
    // The wrapped DEK is a 32-byte DEK plus the AES-GCM tag. This keeps the
    // established diagnostic, raised here rather than after the derivation.
    throw new Error(`Invalid DEK length: expected ${DEK_BYTES} bytes.`);
  }
  return { salt, nonce, wrapped, iterations };
}

// assertDualEnvelopeDecryptable applies the checks that need only the envelope:
// the legacy v3 opt-in and the shape of data.nonce and data.ciphertext. Both are
// decided before the derivation, so an unapproved or malformed envelope costs
// nothing (#612).
function assertDualEnvelopeDecryptable(version, data, allowLegacyV3) {
  if (version === VAULT_VERSION_DUAL && !allowLegacyV3) {
    throw new Error('Legacy v3 vault envelope lacks AAD; pass { allowLegacyV3: true } to decrypt.');
  }
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid dual-slot vault data.');
  }
  const nonce = decodeExactBase64(data.nonce, 'nonce', NONCE_BYTES);
  const ciphertext = decodeExactBase64(data.ciphertext, 'ciphertext', null);
  if (ciphertext.byteLength <= GCM_TAG_BYTES) {
    throw new Error('Invalid ciphertext length: expected more than 16 bytes.');
  }
  return { nonce, ciphertext };
}

export async function decryptVaultDualSlotWithPassphrase(passphrase, envelope, options = {}) {
  // Read the live envelope once, then decide and derive from those captured values.
  const version = envelope?.version;
  const slot = envelope?.slots?.passphrase;
  const allowLegacyV3 = options?.allowLegacyV3 === true;
  if (!envelope || !assertSupportedDualVersion(version) || !slot) {
    throw new Error('Vault does not contain a valid passphrase slot.');
  }
  const slotBytes = assertEnvelopeSlot(slot, 'PBKDF2-HMAC-SHA256');
  const dataBytes = assertDualEnvelopeDecryptable(version, envelope.data, allowLegacyV3);
  const key = await deriveVaultKey(passphrase, slotBytes.salt, slotBytes.iterations);
  const rawDEK = await unwrapRawDEK(key, slotBytes, 'PBKDF2-HMAC-SHA256', version, slotBytes.iterations);
  return decryptDualData(rawDEK, dataBytes, version);
}

export async function decryptVaultDualSlotWithPRF(prfOutputBytes, envelope, options = {}) {
  const version = envelope?.version;
  const slot = envelope?.slots?.prf;
  const allowLegacyV3 = options?.allowLegacyV3 === true;
  if (!envelope || !assertSupportedDualVersion(version) || !slot) {
    throw new Error('Vault does not contain a valid passkey PRF slot.');
  }
  const slotBytes = assertEnvelopeSlot(slot, 'HKDF-SHA256-PRF');
  const dataBytes = assertDualEnvelopeDecryptable(version, envelope.data, allowLegacyV3);
  const key = await deriveVaultKeyFromPRF(prfOutputBytes, slotBytes.salt);
  const rawDEK = await unwrapRawDEK(key, slotBytes, 'HKDF-SHA256-PRF', version, slotBytes.iterations);
  return decryptDualData(rawDEK, dataBytes, version);
}
