// ADR-0006: ECDH P-256 + AES-256-GCM recipient-bound encrypted receipt sharing (#69).
const subtle = () => globalThis.crypto.subtle;

export async function generateECDHKeyPair() {
  return subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
}

export async function encryptForRecipient(senderPrivateKey, recipientPublicKey, receiptObj) {
  const sharedKey = await subtle().deriveKey(
    { name: 'ECDH', public: recipientPublicKey },
    senderPrivateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  );
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const pt = new TextEncoder().encode(JSON.stringify(receiptObj));
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, sharedKey, pt));
  return {
    alg: 'ECDH-P256+AES-256-GCM',
    iv: Buffer.from(iv).toString('base64'),
    ciphertext: Buffer.from(ct).toString('base64'),
  };
}

export async function decryptFromSender(recipientPrivateKey, senderPublicKey, envelope) {
  const sharedKey = await subtle().deriveKey(
    { name: 'ECDH', public: senderPublicKey },
    recipientPrivateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );
  const iv = Uint8Array.from(Buffer.from(envelope.iv, 'base64'));
  const ct = Uint8Array.from(Buffer.from(envelope.ciphertext, 'base64'));
  const pt = await subtle().decrypt({ name: 'AES-GCM', iv }, sharedKey, ct);
  return JSON.parse(new TextDecoder().decode(pt));
}
