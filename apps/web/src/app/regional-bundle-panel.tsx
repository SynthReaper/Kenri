"use client";
import { useEffect, useState } from "react";
import { triggerBlobDownload } from "../lib/download";
import { bytesToBase64, cacheRegionalBundle, parseRegionalBundle, serializeRegionalBundle, verifyRegionalBundle, type CachedRegionalBundle } from "../lib/regional-bundle";
import { deleteRegionalBundle, listRegionalBundles, saveRegionalBundle } from "../lib/vault-idb";

export function RegionalBundlePanel() {
  const [bundles, setBundles] = useState<CachedRegionalBundle[]>([]);
  const [online, setOnline] = useState(true);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const publicKey = process.env.NEXT_PUBLIC_BUNDLE_PUBLIC_KEY_PEM;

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
      let wasm: string | undefined;
      try {
        const response = await fetch("/kenri.wasm");
        if (response.ok) wasm = bytesToBase64(new Uint8Array(await response.arrayBuffer()));
      } catch { /* Bundle itself remains usable; service worker also precaches WASM. */ }
      const cached = cacheRegionalBundle(bundle, new Date().toISOString(), wasm);
      await saveRegionalBundle(cached); await refresh();
      setMessage(`Verified and cached ${bundle.manifest.rulepacks.length} rulepack(s) for ${bundle.region}.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not import regional bundle."); }
    finally { setBusy(false); }
  }

  return <section className="panel" aria-labelledby="regional-bundle-title">
    <h2 id="regional-bundle-title">Air-gapped field-worker mode</h2>
    <p role="status">{online ? "Online" : "Offline: cached regional rulepacks remain available."} No telemetry is sent.</p>
    <label>Load signed regional bundle <input type="file" accept="application/json,.json" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void importBundle(f); e.target.value = ""; }} /></label>
    {!publicKey && <p>Signature verification needs NEXT_PUBLIC_BUNDLE_PUBLIC_KEY_PEM configured; unverified bundles are not cached.</p>}
    {message && <p role="status">{message}</p>}
    {bundles.map((bundle) => <article key={bundle.id} className="checker-message">
      <h3>{bundle.region}: {bundle.manifest.rulepacks.length} rulepack(s)</h3>
      <p>Verification: {bundle.verification_status}. Last synced: <time dateTime={bundle.last_synced_at}>{new Date(bundle.last_synced_at).toLocaleString()}</time>. WASM cached: {bundle.wasm_base64 ? "yes" : "service worker cache"}.</p>
      <ul>{bundle.manifest.rulepacks.map((r) => <li key={`${r.id}-${r.version ?? ""}`}>{r.id}{r.version ? ` ${r.version}` : ""}</li>)}</ul>
      <div className="actions">
        <button type="button" className="secondary" onClick={() => triggerBlobDownload(`kenri-${bundle.region}-regional-bundle.json`, "application/json", serializeRegionalBundle(bundle))}>Export bundle</button>
        <button type="button" className="secondary" onClick={() => void deleteRegionalBundle(bundle.id).then(refresh)}>Remove cached bundle</button>
      </div>
    </article>)}
  </section>;
}
