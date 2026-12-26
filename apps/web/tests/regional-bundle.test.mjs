import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";
import { canonicalSignedPayload } from "../src/lib/bundle-verify.ts";
import { cacheRegionalBundle, parseRegionalBundle, serializeRegionalBundle, verifyRegionalBundle } from "../src/lib/regional-bundle.ts";

function fixture() {
  const files = { "rulepacks/in/example/0.1.0.yaml": "id: in.example\n" };
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const pem = publicKey.export({ type: "spki", format: "pem" });
  const manifest = { entries: { "rulepacks/in/example/0.1.0.yaml": createHash("sha256").update(files["rulepacks/in/example/0.1.0.yaml"]).digest("hex") }, rulepacks: [{ id: "in.example", version: "0.1.0", jurisdiction: "IN" }], kid: "test", public_key_pem: pem, signature_hex: "" };
  manifest.signature_hex = sign("sha256", Buffer.from(canonicalSignedPayload(manifest)), { key: privateKey, dsaEncoding: "der" }).toString("hex");
  return { pem, bundle: { format: "kenri-regional-bundle/v1", region: "IN", exported_at: "2026-12-26T00:00:00.000Z", manifest, files } };
}
test("regional bundle verifies, caches metadata, and round-trips export", async () => {
  const { bundle, pem } = fixture();
  const parsed = parseRegionalBundle(JSON.parse(serializeRegionalBundle(bundle)));
  assert.equal((await verifyRegionalBundle(parsed, pem)).status, "verified");
  const cached = cacheRegionalBundle(parsed, "2026-12-26T01:00:00.000Z", "AA==");
  assert.equal(cached.verification_status, "verified");
  assert.equal(cached.last_synced_at, "2026-12-26T01:00:00.000Z");
  assert.equal(parseRegionalBundle(JSON.parse(serializeRegionalBundle(cached))).wasm_base64, "AA==");
});
test("tampered and unverified regional bundles are rejected", async () => {
  const { bundle, pem } = fixture();
  await assert.rejects(() => verifyRegionalBundle(bundle, ""), /unverified/);
  bundle.files["rulepacks/in/example/0.1.0.yaml"] = "tampered";
  await assert.rejects(() => verifyRegionalBundle(bundle, pem), /digest mismatch/);
  assert.throws(() => parseRegionalBundle({ format: "nope" }), /Unsupported/);
});
