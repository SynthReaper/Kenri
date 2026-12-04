"use client";

import { useEffect, useMemo, useState } from "react";
import en from "../i18n/en.json";
import hi from "../i18n/hi.json";
import ta from "../i18n/ta.json";
import bn from "../i18n/bn.json";
import es from "../i18n/es.json";
import { ensureWasmEngine, type WasmDecision } from "../lib/wasm-engine";
import { isValidBundle, type BundleManifest } from "../lib/bundle-verify";
import { saveVaultEnvelope } from "../lib/vault-idb";

type Locale = "en" | "hi" | "ta" | "bn" | "es";
const MESSAGES: Record<Locale, typeof en> = { en, hi, ta, bn, es };

export default function HomePage() {
  const [locale, setLocale] = useState<Locale>("en");
  const [bundle, setBundle] = useState<BundleManifest | null>(null);
  const [jur, setJur] = useState<string>("ALL");
  const [selectedId, setSelectedId] = useState<string>("");
  const [income, setIncome] = useState("450000");
  const [dob, setDob] = useState("2007-01-01");
  const [enrolled, setEnrolled] = useState<string>("true");
  const [pct12, setPct12] = useState("85");
  const [asOf, setAsOf] = useState("2026-06-01");
  const [wasmReady, setWasmReady] = useState(false);
  const [vaultStatus, setVaultStatus] = useState("");

  const t = MESSAGES[locale];

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    fetch("/bundle.json")
      .then((r) => r.json())
      .then((data) => {
        if (isValidBundle(data)) {
          setBundle(data);
          setSelectedId(data.rulepacks[0]?.id || "");
        }
      })
      .catch(() => {});
    ensureWasmEngine().then(setWasmReady);
  }, []);

  const schemes = useMemo(() => {
    if (!bundle) return [];
    return jur === "ALL" ? bundle.rulepacks : bundle.rulepacks.filter((r) => r.jurisdiction === jur);
  }, [bundle, jur]);

  const activeRulepack = useMemo(
    () => schemes.find((s) => s.id === selectedId) || schemes[0] || null,
    [schemes, selectedId],
  );

  const decision: WasmDecision | null = useMemo(() => {
    if (!activeRulepack || !wasmReady || typeof window.kenriEvaluate !== "function") return null;
    const inputs: Record<string, unknown> = {};
    if (income.trim() !== "") inputs.annual_family_income = Number(income);
    if (dob) inputs.dob = dob;
    if (enrolled !== "unknown") inputs.enrolled = enrolled === "true";
    if (pct12.trim() !== "") inputs.percentage_12th = Number(pct12);
    try {
      return JSON.parse(window.kenriEvaluate(JSON.stringify(activeRulepack), JSON.stringify(inputs), asOf));
    } catch {
      return null;
    }
  }, [activeRulepack, wasmReady, income, dob, enrolled, pct12, asOf]);

  async function handleSaveVault() {
    await saveVaultEnvelope("profile", { income, dob, enrolled, savedAt: new Date().toISOString() });
    setVaultStatus("Saved locally to IndexedDB");
  }

  function handleDownloadICS() {
    if (!activeRulepack) return;
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "BEGIN:VEVENT",
      `UID:${activeRulepack.id}@kenri.local`,
      "DTSTART;VALUE=DATE:20261231",
      `SUMMARY:Kenri Deadline: ${activeRulepack.id}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeRulepack.id}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main style={{ maxWidth: "56rem", margin: "2rem auto", padding: "0 1.25rem" }}>
      <article className="zine-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
          <span className="rubber-stamp">
            {wasmReady ? "Tier 0 · Go WASM Active · Zero Server PII" : "Loading Go WASM Engine…"}
          </span>
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
            <select
              aria-label="Language"
              value={locale}
              onChange={(e) => setLocale(e.target.value as Locale)}
              style={{ border: "2px solid #1e1b19", padding: "0.4rem", background: "#fff", fontWeight: 600 }}
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी</option>
              <option value="ta">தமிழ்</option>
              <option value="bn">বাংলা</option>
              <option value="es">Español</option>
            </select>
            <button
              type="button"
              className="zine-button"
              style={{ background: "#37613d" }}
              onClick={() => { setIncome(""); setDob(""); setEnrolled("unknown"); setPct12(""); setVaultStatus(""); }}
            >
              {t["app.operator_clear"]}
            </button>
          </div>
        </div>

        <h1 style={{ fontSize: "2.25rem", marginTop: "1rem", marginBottom: "0.4rem" }}>Kenri (権利)</h1>
        <p style={{ fontSize: "1rem", marginBottom: "1.25rem" }}>{t["app.tagline"]}</p>

        <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", marginBottom: "1.25rem" }}>
          <select
            aria-label="Jurisdiction"
            value={jur}
            onChange={(e) => setJur(e.target.value)}
            style={{ border: "2px solid #1e1b19", padding: "0.5rem", background: "#fff", fontWeight: 600 }}
          >
            <option value="ALL">All Jurisdictions ({bundle?.rulepacks.length || 0})</option>
            <option value="IN">India (IN)</option>
            <option value="US">United States (US)</option>
            <option value="EU">European Union (EU)</option>
            <option value="UK">United Kingdom (UK)</option>
          </select>
          <select
            aria-label="Scheme"
            value={activeRulepack?.id || ""}
            onChange={(e) => setSelectedId(e.target.value)}
            style={{ border: "2px solid #1e1b19", padding: "0.5rem", background: "#fff", flex: 1, minWidth: "220px" }}
          >
            {schemes.map((s) => (
              <option key={s.id} value={s.id}>
                [{s.jurisdiction}] {s.id} ({s.version} · {s.status})
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: "grid", gap: "1rem", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", marginBottom: "1.5rem" }}>
          <label style={{ display: "grid", gap: "0.3rem", fontWeight: 600 }}>
            {t["q.income"]}
            <input type="number" value={income} onChange={(e) => setIncome(e.target.value)} style={{ border: "2px solid #1e1b19", padding: "0.5rem", fontFamily: "monospace" }} />
          </label>
          <label style={{ display: "grid", gap: "0.3rem", fontWeight: 600 }}>
            {t["q.dob"]}
            <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} style={{ border: "2px solid #1e1b19", padding: "0.5rem", fontFamily: "monospace" }} />
          </label>
          <label style={{ display: "grid", gap: "0.3rem", fontWeight: 600 }}>
            {t["q.as_of"]}
            <input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} style={{ border: "2px solid #1e1b19", padding: "0.5rem", fontFamily: "monospace" }} />
          </label>
          <label style={{ display: "grid", gap: "0.3rem", fontWeight: 600 }}>
            {t["q.enrolled"]}
            <select value={enrolled} onChange={(e) => setEnrolled(e.target.value)} style={{ border: "2px solid #1e1b19", padding: "0.5rem", background: "#fff" }}>
              <option value="true">Yes</option>
              <option value="false">No</option>
              <option value="unknown">Unknown</option>
            </select>
          </label>
        </div>

        <section aria-live="polite" style={{ borderTop: "2px solid #1e1b19", paddingTop: "1rem" }}>
          {decision ? (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem", marginBottom: "0.75rem" }}>
                <strong>Outcome: <code style={{ fontSize: "1.15rem" }}>{decision.outcome}</code></strong>
                <code style={{ fontSize: "0.75rem" }}>digest: {decision.decision_digest?.slice(0, 12)}…</code>
              </div>
              {decision.missing_inputs?.length > 0 && (
                <p style={{ fontSize: "0.9rem" }}>Missing inputs: <code>{decision.missing_inputs.join(", ")}</code></p>
              )}
            </>
          ) : (
            <p style={{ fontSize: "0.9rem" }}>Evaluating with Go WASM engine…</p>
          )}
          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", marginTop: "1rem" }}>
            <button type="button" className="zine-button" onClick={handleSaveVault}>Save to Local Vault</button>
            <button type="button" className="zine-button" style={{ background: "#1e1b19" }} onClick={handleDownloadICS}>Download .ics Deadline</button>
            {vaultStatus && <span style={{ alignSelf: "center", fontSize: "0.85rem", fontWeight: 600 }}>{vaultStatus}</span>}
          </div>
          <p style={{ marginTop: "1rem", fontSize: "0.85rem", opacity: 0.85 }}>{t["app.disclaimer"]}</p>
        </section>
      </article>
    </main>
  );
}
