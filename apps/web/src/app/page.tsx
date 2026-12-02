"use client";

import { useMemo, useState } from "react";
import en from "../i18n/en.json";
import hi from "../i18n/hi.json";

type Locale = "en" | "hi";
type Outcome = "eligible" | "ineligible" | "needs_info" | "not_in_force";

interface CriterionTrace {
  id: string;
  clause: string;
  labelKey: keyof typeof en;
  status: "pass" | "fail" | "unknown";
}

const MESSAGES: Record<Locale, typeof en> = { en, hi };

function evaluateExample(incomeStr: string, dob: string, enrolled: boolean | null, asOf: string) {
  if (asOf < "2026-04-01") {
    return { outcome: "not_in_force" as Outcome, traces: [] as CriterionTrace[], missing: [] as string[] };
  }
  const traces: CriterionTrace[] = [];
  const missing: string[] = [];

  const income = incomeStr.trim() === "" ? null : Number(incomeStr);
  if (income === null || Number.isNaN(income)) {
    traces.push({ id: "income-cap", clause: "4(b)", labelKey: "r.income_above_cap", status: "unknown" });
    missing.push("annual_family_income");
  } else {
    traces.push({ id: "income-cap", clause: "4(b)", labelKey: "r.income_above_cap", status: income <= 800000 ? "pass" : "fail" });
  }

  if (!dob) {
    traces.push({ id: "age-min", clause: "3(a)", labelKey: "r.age_below_min", status: "unknown" });
    missing.push("dob");
  } else {
    const birthYear = Number(dob.slice(0, 4));
    const asOfYear = Number(asOf.slice(0, 4));
    traces.push({ id: "age-min", clause: "3(a)", labelKey: "r.age_below_min", status: asOfYear - birthYear >= 17 ? "pass" : "fail" });
  }

  if (enrolled === null) {
    traces.push({ id: "enrolled", clause: "3(c)", labelKey: "r.not_enrolled", status: "unknown" });
    missing.push("enrolled");
  } else {
    traces.push({ id: "enrolled", clause: "3(c)", labelKey: "r.not_enrolled", status: enrolled ? "pass" : "fail" });
  }

  if (traces.some((t) => t.status === "fail")) {
    return { outcome: "ineligible" as Outcome, traces, missing };
  }
  if (traces.some((t) => t.status === "unknown")) {
    return { outcome: "needs_info" as Outcome, traces, missing };
  }
  return { outcome: "eligible" as Outcome, traces, missing };
}

export default function HomePage() {
  const [locale, setLocale] = useState<Locale>("en");
  const [income, setIncome] = useState("800000");
  const [dob, setDob] = useState("2007-01-01");
  const [enrolled, setEnrolled] = useState<boolean | null>(true);
  const [asOf, setAsOf] = useState("2026-06-01");

  const t = MESSAGES[locale];
  const result = useMemo(() => evaluateExample(income, dob, enrolled, asOf), [income, dob, enrolled, asOf]);

  function clearSession() {
    setIncome("");
    setDob("");
    setEnrolled(null);
  }

  return (
    <main style={{ maxWidth: "52rem", margin: "2.5rem auto", padding: "0 1.25rem" }}>
      <article className="zine-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
          <span className="rubber-stamp">Tier 0 · Local-First · Zero Server PII</span>
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
            <button type="button" className="zine-button" onClick={() => setLocale(locale === "en" ? "hi" : "en")}>
              {locale === "en" ? "हिन्दी" : "English"}
            </button>
            <button type="button" className="zine-button" onClick={clearSession} style={{ background: "#37613d" }}>
              {t["app.operator_clear"]}
            </button>
          </div>
        </div>

        <h1 style={{ fontSize: "2.25rem", marginTop: "1rem", marginBottom: "0.4rem" }}>Kenri (権利)</h1>
        <p style={{ fontSize: "1rem", marginBottom: "1.5rem" }}>{t["app.tagline"]}</p>

        <div style={{ display: "grid", gap: "1rem", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", marginBottom: "1.5rem" }}>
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
            <select
              value={enrolled === null ? "unknown" : String(enrolled)}
              onChange={(e) => setEnrolled(e.target.value === "unknown" ? null : e.target.value === "true")}
              style={{ border: "2px solid #1e1b19", padding: "0.5rem", background: "#fff" }}
            >
              <option value="true">Yes</option>
              <option value="false">No</option>
              <option value="unknown">Unknown</option>
            </select>
          </label>
        </div>

        <section aria-live="polite" style={{ borderTop: "2px solid #1e1b19", paddingTop: "1rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
            <strong>Outcome: <code style={{ fontSize: "1.1rem" }}>{result.outcome}</code></strong>
            <span style={{ fontSize: "0.85rem", fontFamily: "monospace" }}>assurance: self_declared</span>
          </div>
          <ul style={{ margin: 0, paddingLeft: "1.25rem", display: "grid", gap: "0.35rem" }}>
            {result.traces.map((tr) => (
              <li key={tr.id}>
                <code>[{tr.status.toUpperCase()}]</code> {t[tr.labelKey]} — <em>Clause {tr.clause}</em>
              </li>
            ))}
          </ul>
          <p style={{ marginTop: "1rem", fontSize: "0.85rem", opacity: 0.85 }}>{t["app.disclaimer"]}</p>
        </section>
      </article>
    </main>
  );
}
