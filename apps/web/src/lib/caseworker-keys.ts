// #398: helpers for the caseworker side of shared receipts. A caseworker holds an
// ECDH P-256 key pair; applicants encrypt receipts to the public key and the
// caseworker decrypts here. Private keys are only ever held in memory for the tab.
import {
  decryptFromSender,
  exportECDHPublicKeyJwk,
  generateECDHKeyPair,
  importECDHPublicKeyJwk,
  type ECDHPublicKeyJwk,
  type SharingEnvelope,
} from "../../../../packages/consent/sharing.mjs";
import { parseEligibilityReceipt } from "../../../../packages/packet/eligibility_receipt.mjs";

export interface CaseworkerKeyPairJwk {
  publicJwk: ECDHPublicKeyJwk;
  privateJwk: JsonWebKey;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Creates a key pair whose JWKs the caseworker copies out. Nothing is stored. */
export async function generateCaseworkerKeyPair(): Promise<CaseworkerKeyPairJwk> {
  const pair = await generateECDHKeyPair();
  const publicJwk = await exportECDHPublicKeyJwk(pair.publicKey);
  const full = await globalThis.crypto.subtle.exportKey("jwk", pair.privateKey);
  const privateJwk: JsonWebKey = { kty: full.kty, crv: full.crv, x: full.x, y: full.y, d: full.d };
  return { publicJwk, privateJwk };
}

/** Imports a pasted private JWK as a non-extractable key, plus its matching public key. */
export async function importCaseworkerPrivateKey(jwkText: string): Promise<{ privateKey: CryptoKey; publicKey: CryptoKey }> {
  const jwk: unknown = JSON.parse(jwkText);
  if (!isRecord(jwk) || jwk.kty !== "EC" || jwk.crv !== "P-256") {
    throw new Error("Expected an EC P-256 private key JWK.");
  }
  for (const field of ["x", "y", "d"] as const) {
    if (typeof jwk[field] !== "string" || !jwk[field]) throw new Error(`Private key JWK is missing "${field}".`);
  }
  const privateKey = await globalThis.crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", x: jwk.x as string, y: jwk.y as string, d: jwk.d as string },
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveBits", "deriveKey"],
  );
  const publicKey = await importECDHPublicKeyJwk({ kty: "EC", crv: "P-256", x: jwk.x as string, y: jwk.y as string });
  return { privateKey, publicKey };
}

/**
 * Decrypts an encrypted receipt with the caseworker's private key and returns the
 * receipt as JSON text, ready for the verifier. Throws if the key does not match,
 * the envelope was changed, or the content is not an eligibility receipt.
 */
export async function decryptCaseworkerReceipt(privateJwkText: string, envelopeText: string): Promise<string> {
  const { privateKey, publicKey } = await importCaseworkerPrivateKey(privateJwkText);
  const envelope = JSON.parse(envelopeText) as SharingEnvelope;
  const receipt = await decryptFromSender(privateKey, publicKey, envelope);
  const json = JSON.stringify(receipt);
  parseEligibilityReceipt(json);
  return json;
}

/** Where a shared receipt link or QR code should open: the standalone verifier. */
export function receiptVerifyUrl(fragment: string, origin?: string | null): string {
  if (!origin || origin === "null") return fragment;
  return `${origin}/verify/${fragment}`;
}
