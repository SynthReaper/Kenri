import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { webcrypto } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildConsistencyProof,
  canonicalSTHPayload,
  checkAndAdvanceLogState,
  merkleRoot,
  verifyConsistencyProof,
  verifyFederatedMirrors,
  verifyInclusionProof,
  verifySTH,
} from "./transparency.mjs";

const subtle = webcrypto.subtle;

async function signP256(privateKey, sth) {
  const sig = await subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    canonicalSTHPayload(sth),
  );
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

test("merkleRoot and verifyInclusionProof validate leaves and reject tampering/malformed proofs", async () => {
  const leaves = ["rp-a", "rp-b"];
  const root = await merkleRoot(leaves);
  const leafB = await (await import("./transparency.mjs")).hashLeaf("rp-b");
  const leafBHex = Array.from(leafB, (b) => b.toString(16).padStart(2, "0")).join("");
  const proof = { leaf_index: 0, tree_size: 2, hashes: [leafBHex] };

  assert.equal(await verifyInclusionProof("rp-a", proof, root), true);
  await assert.rejects(() => verifyInclusionProof("tampered", proof, root), /mismatch/i);
  await assert.rejects(() => verifyInclusionProof("rp-a", { leaf_index: 0, tree_size: 2, hashes: [] }, root), /truncated/i);
  await assert.rejects(() => verifyInclusionProof("rp-a", { leaf_index: 2, tree_size: 2, hashes: [] }, root), /bounds/i);
  await assert.rejects(() => verifyInclusionProof("rp-a", proof, "bad-hex"), /encoding/i);
});

test("verifySTH, rollback protection, consistency proofs, and split-view detection", async () => {
  const keyPair = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const trusted = new Map([["k1", keyPair.publicKey]]);
  const r1 = await merkleRoot(["a", "b"]);
  const r2 = await merkleRoot(["a", "b", "c"]);
  const rAlt = await merkleRoot(["a", "x"]);
  const consistency2to3 = await buildConsistencyProof(["a", "b", "c"], 2);

  const sth2 = { log_id: "log1", tree_size: 2, root_hash: r1, timestamp: "2027-01-01T00:00:00Z", key_id: "k1" };
  sth2.signature_hex = await signP256(keyPair.privateKey, sth2);
  const sth3 = { log_id: "log1", tree_size: 3, root_hash: r2, timestamp: "2027-01-01T01:00:00Z", key_id: "k1" };
  sth3.signature_hex = await signP256(keyPair.privateKey, sth3);
  const sth2Alt = { log_id: "log1", tree_size: 2, root_hash: rAlt, timestamp: "2027-01-01T00:00:00Z", key_id: "k1" };
  sth2Alt.signature_hex = await signP256(keyPair.privateKey, sth2Alt);

  assert.equal(await verifySTH(sth2, trusted), true);
  await assert.rejects(() => verifySTH({ ...sth2, key_id: "unknown" }, trusted), /unknown/i);
  const flippedFirstByte = (parseInt(sth2.signature_hex.slice(0, 2), 16) ^ 0xff).toString(16).padStart(2, "0");
  await assert.rejects(() => verifySTH({ ...sth2, signature_hex: flippedFirstByte + sth2.signature_hex.slice(2) }, trusted), /invalid/i);

  assert.equal(await verifyConsistencyProof({ first_size: 2, second_size: 2, first_root: r1, second_root: r1, hashes: [] }), true);
  await assert.rejects(() => verifyConsistencyProof({ first_size: 2, second_size: 2, first_root: r1, second_root: rAlt, hashes: [] }), /conflicting/i);
  await assert.rejects(() => verifyConsistencyProof({ first_size: 2, second_size: 3, first_root: r1, second_root: r2, hashes: [] }), /truncated/i);
  assert.equal(await verifyConsistencyProof(consistency2to3), true);
  // Arbitrary valid-hex hash must be rejected mathematically.
  await assert.rejects(() => verifyConsistencyProof({ ...consistency2to3, hashes: ["0".repeat(64)] }), /mismatch/i);

  const state = { entries: {} };
  await assert.rejects(() => verifyFederatedMirrors([sth2, sth2Alt], trusted, state), /split-view/i);
  assert.deepEqual(state.entries, {});

  // Missing consistency proof across different tree sizes must fail closed.
  await assert.rejects(() => verifyFederatedMirrors([sth2, sth3], trusted, state), /missing consistency proof/i);
  assert.deepEqual(state.entries, {});

  // Valid consistency proof allows advancing state.
  assert.equal(await verifyFederatedMirrors([sth2, sth3], trusted, state, [consistency2to3]), true);
  assert.throws(() => checkAndAdvanceLogState(state, sth2), /rollback/i);
  assert.equal(checkAndAdvanceLogState(state, sth3).entries.log1.tree_size, 3);
});

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");

function pemToSpkiBuffer(pemText) {
  const body = pemText
    .replace(/-----BEGIN PUBLIC KEY-----/g, "")
    .replace(/-----END PUBLIC KEY-----/g, "")
    .replace(/\s+/g, "");
  return Buffer.from(body, "base64");
}

function spkiBufferToPem(spkiBuffer) {
  const b64 = Buffer.from(spkiBuffer).toString("base64");
  const lines = b64.match(/.{1,64}/g) ?? [b64];
  return `-----BEGIN PUBLIC KEY-----\n${lines.join("\n")}\n-----END PUBLIC KEY-----\n`;
}

test("cross-runtime parity: Go generates/signs STH & Merkle proofs verified in Node WebCrypto and vice versa", async () => {
  const leaves = ["rp<a&1>", "rp-b", "rp-c", "rp-d", "rp-e"];

  // 1. Go -> Node/WebCrypto
  const genRes = spawnSync("go", ["run", "./bundle", "sth-gen"], {
    cwd: join(repoRoot, "tools"),
    input: JSON.stringify({
      leaves,
      leaf_index: 2,
      log_id: "kenri-log<1>",
      key_id: "kid&alpha",
      timestamp: "2027-01-01T12:00:00Z",
    }),
    encoding: "utf8",
    env: process.env,
  });
  assert.equal(genRes.status, 0, genRes.stderr || genRes.stdout);
  const goOut = JSON.parse(genRes.stdout);

  const jsRoot = await merkleRoot(leaves);
  assert.equal(jsRoot, goOut.root_hash);
  assert.equal(
    Buffer.from(canonicalSTHPayload(goOut.sth)).toString("utf8"),
    goOut.canonical_sth_payload,
  );

  const goPubKey = await subtle.importKey(
    "spki",
    pemToSpkiBuffer(goOut.public_key_pem),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  assert.equal(await verifySTH(goOut.sth, new Map([[goOut.sth.key_id, goPubKey]])), true);
  assert.equal(await verifyInclusionProof(leaves[2], goOut.inclusion_proof, jsRoot), true);
  await assert.rejects(
    () => verifySTH({ ...goOut.sth, tree_size: 99 }, new Map([[goOut.sth.key_id, goPubKey]])),
    /invalid/i,
  );

  // 2. Node/WebCrypto -> Go
  const keyPair = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const spki = await subtle.exportKey("spki", keyPair.publicKey);
  const jsPubPem = spkiBufferToPem(spki);

  const jsLeaves = ["bundle-1", "bundle-2", "bundle-3"];
  const rootHex = await merkleRoot(jsLeaves);
  const h0 = await (await import("./transparency.mjs")).hashLeaf(jsLeaves[0]);
  const h1 = await (await import("./transparency.mjs")).hashLeaf(jsLeaves[1]);
  const h2 = await (await import("./transparency.mjs")).hashLeaf(jsLeaves[2]);
  const h01 = await (await import("./transparency.mjs")).hashNode(h0, h1);
  const jsProof = {
    leaf_index: 2,
    tree_size: 3,
    hashes: [Array.from(h01, (b) => b.toString(16).padStart(2, "0")).join("")],
  };
  assert.equal(await verifyInclusionProof(jsLeaves[2], jsProof, rootHex), true);

  const jsSth = {
    log_id: "js-log>primary",
    tree_size: 3,
    root_hash: rootHex,
    timestamp: "2027-01-01T18:30:00Z",
    key_id: "webcrypto-k1",
  };
  jsSth.signature_hex = await signP256(keyPair.privateKey, jsSth);

  const verifyRes = spawnSync("go", ["run", "./bundle", "sth-verify"], {
    cwd: join(repoRoot, "tools"),
    input: JSON.stringify({
      public_key_pem: jsPubPem,
      leaves: jsLeaves,
      leaf: jsLeaves[2],
      inclusion_proof: jsProof,
      sth: jsSth,
    }),
    encoding: "utf8",
    env: process.env,
  });
  assert.equal(verifyRes.status, 0, verifyRes.stderr || verifyRes.stdout);

  const tamperedVerifyRes = spawnSync("go", ["run", "./bundle", "sth-verify"], {
    cwd: join(repoRoot, "tools"),
    input: JSON.stringify({
      public_key_pem: jsPubPem,
      leaves: jsLeaves,
      leaf: "tampered",
      inclusion_proof: jsProof,
      sth: jsSth,
    }),
    encoding: "utf8",
    env: process.env,
  });
  assert.notEqual(tamperedVerifyRes.status, 0);
});
