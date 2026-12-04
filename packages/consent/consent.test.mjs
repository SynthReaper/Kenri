import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptVault, decryptVault } from './vault.mjs';
import { generateReceiptKeyPair, signReceipt, verifyReceipt } from './receipts.mjs';
import { looksLikeNationalId } from './guard.mjs';
import { MockClaimProvider, computeDecisionAssurance } from './claims.mjs';
import { generateECDHKeyPair, encryptForRecipient, decryptFromSender } from './sharing.mjs';

test('vault AES-256-GCM encrypt/decrypt roundtrip and wrong-passphrase rejection', async () => {
  const profile = { dob: '2007-01-01', annual_family_income: 500000 };
  const env = await encryptVault('correct-horse-battery-staple', profile, 600_000);
  assert.equal(env.kdf, 'PBKDF2-HMAC-SHA256');
  const decoded = await decryptVault('correct-horse-battery-staple', env);
  assert.deepEqual(decoded, profile);
  await assert.rejects(() => decryptVault('wrong-passphrase', env));
});

test('ECDSA P-256 consent receipt sign and verify', async () => {
  const kp = await generateReceiptKeyPair();
  const receipt = await signReceipt(kp.privateKey, {
    purpose: 'eligibility-check',
    scope: ['dob', 'annual_family_income'],
    recipient: 'local-wasm',
    issued_at: '2026-12-02T00:00:00Z',
  });
  assert.equal(await verifyReceipt(kp.publicKey, receipt), true);
  const tampered = { ...receipt, payload: { ...receipt.payload, recipient: 'other' } };
  assert.equal(await verifyReceipt(kp.publicKey, tampered), false);
});

test('national identifier guard blocks SSN and Verhoeff-valid Aadhaar', () => {
  assert.equal(looksLikeNationalId('123-45-6789'), 'US_SSN');
  assert.equal(looksLikeNationalId('234123412346'), 'IN_AADHAAR');
  assert.equal(looksLikeNationalId('500000'), null);
});

test('MockClaimProvider verifies receipt and computeDecisionAssurance uses weakest provenance', async () => {
  const kp = await generateReceiptKeyPair();
  const receipt = await signReceipt(kp.privateKey, {
    purpose: 'income-verification',
    scope: ['annual_family_income'],
    recipient: 'mock',
    issued_at: '2026-12-02T00:00:00Z',
  });
  const provider = new MockClaimProvider();
  const claims = await provider.request(['annual_family_income'], receipt, kp.publicKey, { annual_family_income: 500000 });
  assert.equal(claims[0].provenance, 'issuer_verified');
  assert.equal(computeDecisionAssurance(['issuer_verified', 'issuer_verified']), 'verified');
  assert.equal(computeDecisionAssurance(['issuer_verified', 'self_declared']), 'self_declared');
});

test('ECDH P-256 + AES-GCM recipient-bound receipt sharing', async () => {
  const sender = await generateECDHKeyPair();
  const recipient = await generateECDHKeyPair();
  const receipt = { purpose: 'share', scope: ['dob'], recipient: 'ngo-1' };
  const env = await encryptForRecipient(sender.privateKey, recipient.publicKey, receipt);
  const dec = await decryptFromSender(recipient.privateKey, sender.publicKey, env);
  assert.deepEqual(dec, receipt);
});
