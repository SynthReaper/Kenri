import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  exportReceiptPublicKeyJwk,
  generateReceiptKeyPair,
  importReceiptPublicKeyJwk,
  signEligibilityReceipt,
  verifyEligibilityReceipt,
} from "../../../packages/consent/receipts.mjs";
import { encryptForRecipient, importECDHPublicKeyJwk } from "../../../packages/consent/sharing.mjs";
import {
  decodeReceiptFragment,
  encodeReceiptFragment,
  parseEligibilityReceipt,
  serializeEligibilityReceipt,
} from "../../../packages/packet/eligibility_receipt.mjs";
import {
  decryptCaseworkerReceipt,
  generateCaseworkerKeyPair,
  importCaseworkerPrivateKey,
  receiptVerifyUrl,
} from "../src/lib/caseworker-keys.ts";

const panelPath = "apps/web/src/app/programs/detail/eligibility-receipt-panel.tsx";
const verifierPath = "apps/web/src/app/receipt-verifier.tsx";
const routePath = "apps/web/src/app/verify/page.tsx";

// Synthetic decision; only the six approved fields are signed.
const decision = {
  scheme_id: "sample.scheme", version: "1.0", rulepack_digest: "a".repeat(64),
  decision_digest: "b".repeat(64), outcome: "eligible", as_of: "2026-12-29",
};

async function signedReceiptJson() {
  const keys = await generateReceiptKeyPair();
  const receipt = await signEligibilityReceipt(keys.privateKey, decision);
  return serializeEligibilityReceipt(receipt, await exportReceiptPublicKeyJwk(keys.publicKey));
}

test("a caseworker can decrypt a receipt encrypted to their public key, and it still verifies", async () => {
  const json = await signedReceiptJson();
  const { publicJwk, privateJwk } = await generateCaseworkerKeyPair();
  assert.equal(publicJwk.d, undefined);
  assert.equal(typeof privateJwk.d, "string");

  const envelope = await encryptForRecipient(await importECDHPublicKeyJwk(publicJwk), JSON.parse(json));
  const decrypted = await decryptCaseworkerReceipt(JSON.stringify(privateJwk), JSON.stringify(envelope));

  assert.deepEqual(JSON.parse(decrypted), JSON.parse(json));
  const { receipt, publicKey } = parseEligibilityReceipt(decrypted);
  assert.equal(await verifyEligibilityReceipt(await importReceiptPublicKeyJwk(publicKey), receipt), true);
});

test("decryption fails with the wrong private key or a changed envelope", async () => {
  const json = await signedReceiptJson();
  const intended = await generateCaseworkerKeyPair();
  const other = await generateCaseworkerKeyPair();
  const envelope = await encryptForRecipient(await importECDHPublicKeyJwk(intended.publicJwk), JSON.parse(json));

  await assert.rejects(decryptCaseworkerReceipt(JSON.stringify(other.privateJwk), JSON.stringify(envelope)));
  const tampered = { ...envelope, ciphertext: envelope.ciphertext.slice(0, -4) + "AAAA" };
  await assert.rejects(decryptCaseworkerReceipt(JSON.stringify(intended.privateJwk), JSON.stringify(tampered)));
  await assert.rejects(decryptCaseworkerReceipt(JSON.stringify(intended.privateJwk), "not json"));
});

test("decrypted content must be an eligibility receipt", async () => {
  const { publicJwk, privateJwk } = await generateCaseworkerKeyPair();
  const envelope = await encryptForRecipient(await importECDHPublicKeyJwk(publicJwk), { answers: { income: 1 } });
  await assert.rejects(decryptCaseworkerReceipt(JSON.stringify(privateJwk), JSON.stringify(envelope)));
});

test("only an EC P-256 private JWK is accepted, and it is imported as non-extractable", async () => {
  const { publicJwk, privateJwk } = await generateCaseworkerKeyPair();
  await assert.rejects(importCaseworkerPrivateKey(JSON.stringify(publicJwk)), /missing "d"/);
  await assert.rejects(importCaseworkerPrivateKey(JSON.stringify({ ...privateJwk, crv: "P-384" })), /P-256/);
  const { privateKey, publicKey } = await importCaseworkerPrivateKey(JSON.stringify(privateJwk));
  assert.equal(privateKey.extractable, false);
  assert.equal(publicKey.type, "public");
});

test("shared links and QR codes open the standalone /verify/ page", async () => {
  const fragment = encodeReceiptFragment(await signedReceiptJson());
  const url = receiptVerifyUrl(fragment, "https://kenri.example");
  assert.ok(url.startsWith("https://kenri.example/verify/#receipt="));
  assert.equal(decodeReceiptFragment(url).json.length > 0, true);
  assert.equal(receiptVerifyUrl(fragment, null), fragment);
  assert.equal(receiptVerifyUrl(fragment, "null"), fragment);
});

test("the /verify/ route is a static client page that hosts only the verifier", () => {
  const route = fs.readFileSync(routePath, "utf8");
  assert.match(route, /^"use client";/);
  assert.match(route, /export default function VerifyPage\(\)/);
  assert.match(route, /<ReceiptVerifier \/>/);
  assert.match(route, /t\("verify\.title"\)/);
  assert.doesNotMatch(route, /generateStaticParams|EligibilityCheck|EligibilityReceiptPanel/);
});

test("the panel is split into Create & share and Verify sections", () => {
  const panel = fs.readFileSync(panelPath, "utf8");
  const create = panel.indexOf('t("receipt.create_heading")');
  const verify = panel.indexOf('t("receipt.verify_section")');
  assert.ok(create > 0 && verify > create, "Create & share comes before Verify");
  assert.equal((panel.match(/<details className="receipt-section"/g) ?? []).length, 2);
  // The verify side lives in the shared component; the panel keeps no scanner code of its own.
  assert.match(panel.slice(verify), /<ReceiptVerifier onFragmentLoaded=/);
  assert.match(panel.slice(verify), /href="\/verify\/"/);
  assert.doesNotMatch(panel, /getUserMedia|BarcodeDetector|decodeReceiptFragment|verifyEligibilityReceipt/);
  assert.match(panel, /receiptVerifyUrl\(fragment,/);
  // Creating and sharing stay together in the first section.
  const createSection = panel.slice(create, verify);
  for (const key of ["receipt.export", "receipt.copy_fragment", "receipt.encrypt_button", "receipt.download_encrypted"]) {
    assert.ok(createSection.includes(`t("${key}")`), key);
  }
});

test("the shared verifier keeps the caseworker private key in memory only", () => {
  const verifier = fs.readFileSync(verifierPath, "utf8");
  assert.match(verifier, /decryptCaseworkerReceipt\(privateKeyText\.trim\(\), envelopeText\.trim\(\)\)/);
  assert.doesNotMatch(verifier, /localStorage|sessionStorage|indexedDB|saveVaultEnvelope|triggerBlobDownload/);
  assert.match(verifier, /const scanHintId = `\$\{idPrefix\}-scan-hint`;/);
  assert.doesNotMatch(verifier, /id="receipt-scan-hint"/);
});

test("new verify and decrypt strings exist in every locale", () => {
  const keys = [
    "receipt.create_heading", "receipt.verify_section", "receipt.open_verify_page", "receipt.decrypt_heading",
    "receipt.decrypt_description", "receipt.private_key_label", "receipt.envelope_label", "receipt.decrypt_button",
    "receipt.decrypt_ok", "receipt.decrypt_failed", "receipt.generate_keys", "receipt.generate_keys_note",
    "receipt.generated_public_label", "receipt.generated_private_label", "verify.eyebrow", "verify.title", "verify.intro",
  ];
  for (const file of fs.readdirSync("apps/web/src/i18n").filter((name) => name.endsWith(".json"))) {
    const dict = JSON.parse(fs.readFileSync(`apps/web/src/i18n/${file}`, "utf8"));
    for (const key of keys) assert.ok(typeof dict[key] === "string" && dict[key].trim(), `${file}:${key}`);
  }
});
