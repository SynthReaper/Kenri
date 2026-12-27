import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";
import { canonicalSignedPayload } from "../src/lib/bundle-verify.ts";
import {
  bundlePrograms,
  cacheRegionalBundle,
  downloadSameOriginWasm,
  findBundleProgram,
  mergeBundlePrograms,
  parseRegionalBundle,
  searchBundlePrograms,
  serializeRegionalBundle,
  signedBundleRegion,
  trustedBundleWasm,
  verifiedImportedWasm,
  verifyRegionalBundle,
} from "../src/lib/regional-bundle.ts";
import { toCheckFromLive } from "../src/lib/cloud-programs.ts";

function fixture() {
  const files = { "rulepacks/in/example/0.1.0.yaml": "id: in.example\n" };
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const pem = publicKey.export({ type: "spki", format: "pem" });
  const manifest = {
    entries: { "rulepacks/in/example/0.1.0.yaml": createHash("sha256").update(files["rulepacks/in/example/0.1.0.yaml"]).digest("hex") },
    rulepacks: [{
      schema_version: 1,
      id: "in.example",
      version: "0.1.0",
      status: "draft",
      jurisdiction: "IN",
      authority: "Example Authority",
      effective: { from: "2026-01-01" },
      inputs: [
        { id: "annual_income", type: "money", currency: "INR" },
        { id: "enrolled", type: "bool" },
      ],
      criteria: [{ id: "enrolled", kind: "require", when: "enrolled", source: "official", clause: "1" }],
    }],
    kid: "test",
    public_key_pem: pem,
    signature_hex: "",
  };
  manifest.signature_hex = sign("sha256", Buffer.from(canonicalSignedPayload(manifest)), { key: privateKey, dsaEncoding: "der" }).toString("hex");
  return { pem, bundle: { format: "kenri-regional-bundle/v1", region: "IN", exported_at: "2026-12-26T00:00:00.000Z", manifest, files } };
}

test("regional bundle verifies, caches metadata, and round-trips export", async () => {
  const { bundle, pem } = fixture();
  const parsed = parseRegionalBundle(JSON.parse(serializeRegionalBundle(bundle)));
  assert.equal((await verifyRegionalBundle(parsed, pem)).status, "verified");
  const cached = cacheRegionalBundle(parsed, "2026-12-26T01:00:00.000Z", { base64: "AA==", source: "same-origin" });
  assert.equal(cached.verification_status, "manifest-verified");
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

test("unsigned envelope region and WASM are never trusted", async () => {
  const { bundle } = fixture();
  bundle.region = "XX-attacker-label";
  bundle.wasm_base64 = Buffer.from("evil-wasm").toString("base64");
  assert.equal(signedBundleRegion(bundle), "IN");
  assert.equal(await verifiedImportedWasm(bundle, undefined), undefined);
  const wrongDigest = createHash("sha256").update("other").digest("hex");
  assert.equal(await verifiedImportedWasm(bundle, wrongDigest), undefined);
  const rightDigest = createHash("sha256").update("evil-wasm").digest("hex");
  assert.deepEqual(await verifiedImportedWasm(bundle, rightDigest), { base64: bundle.wasm_base64, source: "verified-digest" });
  const cached = cacheRegionalBundle(bundle, "2026-12-26T01:00:00.000Z");
  assert.equal(cached.wasm_base64, undefined);
  assert.equal(cached.wasm_source, undefined);
  assert.equal(JSON.parse(serializeRegionalBundle({ ...bundle })).wasm_base64, undefined);
  assert.equal(trustedBundleWasm([cached]), undefined);
  assert.equal(trustedBundleWasm([{ ...cached, wasm_base64: bundle.wasm_base64 }]), undefined);
});

test("undeclared files and envelope labels do not propagate", () => {
  const { bundle } = fixture();
  bundle.region = "XX-attacker-label";
  bundle.files["undeclared.txt"] = "not signed";
  const cached = cacheRegionalBundle(bundle, "2026-12-26T01:00:00.000Z");
  assert.deepEqual(Object.keys(cached.files), ["rulepacks/in/example/0.1.0.yaml"]);
  const exported = JSON.parse(serializeRegionalBundle(cached));
  assert.equal(exported.region, "IN");
  assert.deepEqual(Object.keys(exported.files), ["rulepacks/in/example/0.1.0.yaml"]);
  const relabelled = cacheRegionalBundle(
    { ...bundle, region: "YY", exported_at: "2027-01-01T00:00:00.000Z" },
    "2026-12-26T02:00:00.000Z",
  );
  assert.equal(relabelled.id, cached.id);
});

test("signed rulepacks become offline catalog and checker programs", () => {
  const { bundle } = fixture();
  const cached = cacheRegionalBundle(bundle, "2026-12-26T01:00:00.000Z");
  const [program] = bundlePrograms(cached);
  assert.equal(program.id, "bundle:in.example");
  assert.equal(program.slug, "in.example");
  assert.equal(program.region, "IN");
  assert.equal(program.authority, "Example Authority");
  assert.equal(program.published_at, "2026-01-01");
  assert.deepEqual(Object.keys(program.questions_spec), ["annual_income", "enrolled"]);
  const check = toCheckFromLive(program);
  assert.equal(check.id, "in.example");
  assert.equal(program.rulepack_spec.id, "in.example");
  assert.equal(findBundleProgram([cached], "bundle:in.example").slug, "in.example");
  assert.equal(findBundleProgram([cached], "in.example").id, "bundle:in.example");
  assert.equal(findBundleProgram([cached], "missing"), null);
  assert.equal(searchBundlePrograms([cached], { query: "example" }).total_count, 1);
  assert.equal(searchBundlePrograms([cached], { region: "IN", hasCheck: true }).total_count, 1);
  assert.equal(searchBundlePrograms([cached], { region: "US" }).total_count, 0);
  assert.deepEqual(searchBundlePrograms([cached]).facets.regions, ["IN"]);
});

test("bundle programs merge into the directory without replacing live listings", () => {
  const { bundle } = fixture();
  const cached = cacheRegionalBundle(bundle, "2026-12-26T01:00:00.000Z");
  const empty = { programs: [], total_count: 0, catalog_count: 0, facets: { regions: [], categories: [] }, has_more: false, next_cursor: null };
  const merged = mergeBundlePrograms(empty, [cached], {});
  assert.equal(merged.programs.length, 1);
  assert.equal(merged.total_count, 1);
  assert.deepEqual(merged.facets.regions, ["IN"]);
  const live = { ...empty, programs: [{ ...bundlePrograms(cached)[0], id: "live-uuid" }], total_count: 1, catalog_count: 1 };
  const deduped = mergeBundlePrograms(live, [cached], {});
  assert.equal(deduped.programs.length, 1);
  assert.equal(deduped.programs[0].id, "live-uuid");
  assert.equal(deduped.total_count, 1);
});

test("optional WASM download is bounded by a deadline", async () => {
  const stalled = (url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener("abort", () => reject(new Error("aborted")));
  });
  const started = Date.now();
  assert.equal(await downloadSameOriginWasm(20, undefined, stalled), undefined);
  assert.ok(Date.now() - started < 1000, "stalled download must settle at the deadline");
  const okFetch = async () => ({ ok: true, arrayBuffer: async () => new Uint8Array([0, 97, 115, 109]).buffer });
  const downloaded = await downloadSameOriginWasm(1000, undefined, okFetch);
  assert.equal(downloaded.source, "same-origin");
  const digest = createHash("sha256").update(Buffer.from([0, 97, 115, 109])).digest("hex");
  assert.equal((await downloadSameOriginWasm(1000, digest, okFetch)).source, "verified-digest");
  assert.equal(await downloadSameOriginWasm(1000, "0".repeat(64), okFetch), undefined);
});
