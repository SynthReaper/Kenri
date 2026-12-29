import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  detectQrScanSupport,
  getBarcodeDetectorConstructor,
  tryWriteClipboard,
} from "../src/lib/receipt-capabilities.ts";

const panelPath = "apps/web/src/app/programs/detail/eligibility-receipt-panel.tsx";
const NEW_KEYS = [
  "receipt.copy_manual_label",
  "receipt.copy_manual_hint",
  "receipt.qr_scan_unavailable_hint",
  "receipt.qr_scan_partial_hint",
];

class FakeBarcodeDetector {
  async detect() {
    return [];
  }
}

test("tryWriteClipboard writes text when the clipboard API is available", async () => {
  const written = [];
  const scope = { navigator: { clipboard: { writeText: async (text) => { written.push(text); } } } };
  assert.equal(await tryWriteClipboard("receipt-json", scope), true);
  assert.deepEqual(written, ["receipt-json"]);
});

test("tryWriteClipboard returns false instead of throwing when the clipboard is missing", async () => {
  // Non-secure contexts expose no navigator.clipboard at all.
  assert.equal(await tryWriteClipboard("x", { navigator: {} }), false);
  assert.equal(await tryWriteClipboard("x", { navigator: { clipboard: {} } }), false);
  assert.equal(await tryWriteClipboard("x", {}), false);
  assert.equal(await tryWriteClipboard("x", undefined), false);
});

test("tryWriteClipboard returns false when the browser rejects the write", async () => {
  const scope = {
    navigator: { clipboard: { writeText: async () => { throw new DOMException("denied", "NotAllowedError"); } } },
  };
  assert.equal(await tryWriteClipboard("x", scope), false);
});

test("QR scanning is reported unavailable without BarcodeDetector (Firefox, Safari)", () => {
  const scope = {
    createImageBitmap: async () => ({}),
    navigator: { mediaDevices: { getUserMedia: async () => ({}) } },
  };
  assert.equal(getBarcodeDetectorConstructor(scope), null);
  assert.deepEqual(detectQrScanSupport(scope), { image: false, camera: false });
  assert.deepEqual(detectQrScanSupport(undefined), { image: false, camera: false });
});

test("QR scanning paths are reported separately when BarcodeDetector exists", () => {
  const full = {
    BarcodeDetector: FakeBarcodeDetector,
    createImageBitmap: async () => ({}),
    navigator: { mediaDevices: { getUserMedia: async () => ({}) } },
  };
  assert.equal(getBarcodeDetectorConstructor(full), FakeBarcodeDetector);
  assert.deepEqual(detectQrScanSupport(full), { image: true, camera: true });

  const noCamera = { BarcodeDetector: FakeBarcodeDetector, createImageBitmap: async () => ({}), navigator: {} };
  assert.deepEqual(detectQrScanSupport(noCamera), { image: true, camera: false });

  const notAConstructor = { ...full, BarcodeDetector: {} };
  assert.deepEqual(detectQrScanSupport(notAConstructor), { image: false, camera: false });
});

test("receipt panel routes clipboard writes through the guard and gates scan controls", () => {
  const ui = fs.readFileSync(panelPath, "utf8");
  assert.doesNotMatch(ui, /navigator\.clipboard\.writeText/);
  assert.match(ui, /tryWriteClipboard\(/);
  assert.match(ui, /disabled=\{busy \|\| !scanSupport\?\.camera\}/);
  assert.match(ui, /disabled=\{!scanSupport\?\.image\}/);
  assert.match(ui, /readOnly\s+value=\{manualCopyText\}/);
  for (const key of NEW_KEYS) {
    assert.ok(ui.includes(`"${key}"`), `${key} should be used by the panel`);
  }
});

test("new receipt fallback strings exist in every locale", () => {
  for (const file of fs.readdirSync("apps/web/src/i18n").filter((name) => name.endsWith(".json"))) {
    const dict = JSON.parse(fs.readFileSync(`apps/web/src/i18n/${file}`, "utf8"));
    for (const key of NEW_KEYS) {
      assert.equal(typeof dict[key], "string", `${file}:${key}`);
      assert.ok(dict[key].trim().length > 0, `${file}:${key}`);
    }
  }
  const en = JSON.parse(fs.readFileSync("apps/web/src/i18n/en.json", "utf8"));
  assert.match(en["receipt.qr_scan_unavailable_hint"], /#receipt=/);
  assert.match(en["receipt.qr_scan_unavailable_hint"], /JSON/);
});
