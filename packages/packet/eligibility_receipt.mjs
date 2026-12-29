// Portable JSON and QR-ready text for a signed, answer-free eligibility receipt.
// Signing never requires or serializes citizen inputs or personal profiles.
import { base64UrlToBytes, bytesToBase64Url } from '../consent/encoding.mjs';
import { canonicalJson, validEligibilityReceiptPayload } from '../consent/receipts.mjs';

const KEY_FIELDS = ['kty', 'crv', 'x', 'y'];
const MAX_RECEIPT_JSON_BYTES = 8192;
const MAX_RECEIPT_FRAGMENT_BYTES = 16384;
const UTF8_ENCODER = new TextEncoder();
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

export function serializeEligibilityReceipt(receipt, publicJwk) {
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt) ||
      Object.keys(receipt).sort().join(',') !== 'alg,payload,signature' ||
      receipt.alg !== 'ES256' || typeof receipt.signature !== 'string' ||
      !validEligibilityReceiptPayload(receipt.payload)) {
    throw new TypeError('Invalid eligibility receipt');
  }
  if (!publicJwk || publicJwk.kty !== 'EC' || publicJwk.crv !== 'P-256' ||
      typeof publicJwk.x !== 'string' || typeof publicJwk.y !== 'string') {
    throw new TypeError('Expected a public P-256 JWK');
  }
  if ('d' in publicJwk) {
    throw new TypeError('Refusing to serialize a private key where a public key is required');
  }
  const key = Object.fromEntries(KEY_FIELDS.map((field) => [field, publicJwk[field]]));
  return canonicalJson({ alg: 'ES256', payload: receipt.payload, signature: receipt.signature, public_key: key });
}

export function parseEligibilityReceipt(serialized) {
  if (
    typeof serialized !== 'string'
    || serialized.length > MAX_RECEIPT_JSON_BYTES
    || UTF8_ENCODER.encode(serialized).byteLength > MAX_RECEIPT_JSON_BYTES
  ) {
    throw new TypeError('Receipt JSON is missing or too large');
  }
  const value = JSON.parse(serialized);
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).sort().join(',') !== 'alg,payload,public_key,signature') {
    throw new TypeError('Unexpected receipt fields');
  }
  // Canonical serialization also drops any unapproved key metadata.
  const json = serializeEligibilityReceipt(
    { alg: value.alg, payload: value.payload, signature: value.signature }, value.public_key);
  if (Object.keys(value.public_key).sort().join(',') !== 'crv,kty,x,y') {
    throw new TypeError('Unexpected public-key fields');
  }
  const clean = JSON.parse(json);
  return { receipt: { alg: clean.alg, payload: clean.payload, signature: clean.signature }, publicKey: clean.public_key };
}

function fromBase64Url(encoded) {
  if (typeof encoded !== 'string' || !/^[A-Za-z0-9_-]+$/.test(encoded)) {
    throw new TypeError('Invalid base64url receipt fragment');
  }
  let bytes;
  try {
    bytes = base64UrlToBytes(encoded);
  } catch {
    throw new TypeError('Invalid base64url receipt fragment');
  }
  return UTF8_DECODER.decode(bytes);
}

export function encodeReceiptFragment(serialized) {
  const parsed = parseEligibilityReceipt(serialized);
  const canonical = serializeEligibilityReceipt(parsed.receipt, parsed.publicKey);
  const bytes = UTF8_ENCODER.encode(canonical);
  return `#receipt=${bytesToBase64Url(bytes)}`;
}

export function decodeReceiptFragment(input) {
  if (
    typeof input !== 'string'
    || input.length > MAX_RECEIPT_FRAGMENT_BYTES
    || UTF8_ENCODER.encode(input).byteLength > MAX_RECEIPT_FRAGMENT_BYTES
  ) {
    throw new TypeError('Receipt URL fragment is missing or too large');
  }
  const hashIndex = input.indexOf('#');
  const rawHash = hashIndex >= 0 ? input.slice(hashIndex + 1) : input;
  const params = new URLSearchParams(rawHash);
  const token = params.get('receipt');
  if (!token) {
    throw new TypeError('Missing receipt fragment parameter');
  }
  const json = fromBase64Url(token);
  const parsed = parseEligibilityReceipt(json);
  const canonical = serializeEligibilityReceipt(parsed.receipt, parsed.publicKey);
  return { ...parsed, json: canonical };
}
