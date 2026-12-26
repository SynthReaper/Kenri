"use client";
import { useEffect, useState } from "react";
import { triggerBlobDownload } from "../lib/download";
import {
  cacheRegionalBundle,
  downloadSameOriginWasm,
  parseRegionalBundle,
  REGIONAL_BUNDLES_CHANGED_EVENT,
  serializeRegionalBundle,
  signedBundleRegion,
  verifiedImportedWasm,
  verifyRegionalBundle,
  type CachedRegionalBundle,
} from "../lib/regional-bundle";
import { deleteRegionalBundle, listRegionalBundles, saveRegionalBundle } from "../lib/vault-idb";

function notifyBundlesChanged() {
  window.dispatchEvent(new Event(REGIONAL_BUNDLES_CHANGED_EVENT));
}

export function RegionalBundlePanel() {
  const [bundles, setBundles] = useState<CachedRegionalBundle[]>([]);
  const [online, setOnline] = useState(true);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const publicKey = process.env.NEXT_PUBLIC_BUNDLE_PUBLIC_KEY_PEM;
  const wasmSha256 = process.env.NEXT_PUBLIC_KENRI_WASM_SHA256;

  async function refresh() {
    try { setBundles(await listRegionalBundles<CachedRegionalBundle>()); } catch { setMessage("Offline bundle storage is unavailable in this browser."); }
  }
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update(); void refresh();
    window.addEventListener("online", update); window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);

  async function importBundle(file: File) {
    setBusy(true); setMessage("");
    try {
      const bundle = parseRegionalBundle(JSON.parse(await file.text()));
      await verifyRegionalBundle(bundle, publicKey);
      // The envelope WASM payload is unauthenticated: keep it only if
      // it matches the configured digest, otherwise drop it.
      const importedWasm = await verifiedImportedWasm(bundle, wasmSha256);
      // Save the verified bundle first so a stalled optional WASM
      // download can never delay or block the import.
      let cached = cacheRegionalBundle(bundle, new Date().toISOString(), importedWasm);
      await saveRegionalBundle(cached); await refresh(); notifyBundlesChanged();
      setMessage(`Verified manifest and cached ${bundle.manifest.rulepacks.length} rulepack(s) for ${signedBundleRegion(bundle)}. They are now in the catalog below and open offline.`);
      if (!importedWasm) {
        const downloaded = await downloadSameOriginWasm(5000, wasmSha256);
        if (downloaded) {
          cached = { ...cached, wasm_base64: downloaded.base64, wasm_source: downloaded.source };
          await saveRegionalBundle(cached); await refresh(); notifyBundlesChanged();
        }
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not import regional bundle."); }
    finally { setBusy(false); }
  }

  return <section className="panel" aria-labelledby="regional-bundle-title">
    <h2 id="regional-bundle-title">Air-gapped field-worker mode</h2>
    <p role="status">{online ? "Online" : "Offline: cached regional rulepacks remain available in the catalog and checker."} No telemetry is sent.</p>
    <label>Load signed regional bundle <input type="file" accept="application/json,.json" disabled={busy || !publicKey} onChange={(e) => { const f = e.target.files?.[0]; if (f) void importBundle(f); e.target.value = ""; }} /></label>
    {!publicKey && <p>Bundle import is disabled in this build: no verification key was configured. Maintainers, provision the BUNDLE_PUBLIC_KEY_PEM repository or production-environment variable so NEXT_PUBLIC_BUNDLE_PUBLIC_KEY_PEM reaches the static build (see apps/docs/README.md). Unverified bundles are never cached.</p>}
    {message && <p role="status">{message}</p>}
    {bundles.map((bundle) => <article key={bundle.id} className="checker-message">
      <h3>{signedBundleRegion(bundle)}: {bundle.manifest.rulepacks.length} rulepack(s)</h3>
      <p>Verification: signed manifest and rulepack files verified. The file region label ({bundle.region}) and export time are unauthenticated. Last synced: <time dateTime={bundle.last_synced_at}>{new Date(bundle.last_synced_at).toLocaleString()}</time>. WASM cached: {bundle.wasm_base64 && bundle.wasm_source === "verified-digest" ? "yes, digest verified" : bundle.wasm_base64 && bundle.wasm_source === "same-origin" ? "yes, same-origin download" : "unavailable"}.</p>
      <ul>{bundle.manifest.rulepacks.map((r) => <li key={`${r.id}-${r.version ?? ""}`}>{r.id}{r.version ? ` ${r.version}` : ""}</li>)}</ul>
      <div className="actions">
        <button type="button" className="secondary" onClick={() => triggerBlobDownload(`kenri-${signedBundleRegion(bundle)}-regional-bundle.json`, "application/json", serializeRegionalBundle(bundle))}>Export bundle</button>
        <button type="button" className="secondary" onClick={() => void deleteRegionalBundle(bundle.id).then(async () => { await refresh(); notifyBundlesChanged(); })}>Remove cached bundle</button>
      </div>
    </article>)}
  </section>;
}
