// ADR-0006: ECDSA P-256 signed consent receipts via WebCrypto.
const subtle = () => globalThis.crypto.subtle;

export async function generateReceiptKeyPair() {
  return subtle().generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign', 'verify'],
  );
}

export async function signReceipt(privateKey, payload) {
  const canonical = JSON.stringify(payload, Object.keys(payload).sort());
  const data = new TextEncoder().encode(canonical);
  const sig = await subtle().sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, data);
  return {
    payload,
    alg: 'ES256',
    signature: Buffer.from(new Uint8Array(sig)).toString('base64'),
  };
}

export async function verifyReceipt(publicKey, signedReceipt) {
  const canonical = JSON.stringify(
    signedReceipt.payload,
    Object.keys(signedReceipt.payload).sort(),
  );
  const data = new TextEncoder().encode(canonical);
  const sig = Uint8Array.from(Buffer.from(signedReceipt.signature, 'base64'));
  return subtle().verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, sig, data);
}
