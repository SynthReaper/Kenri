"use client";

import { useMemo, useState } from "react";

type Outcome = "eligible" | "ineligible" | "needs_info" | "not_in_force";

interface CriterionTrace {
  id: string;
  clause: string;
  label: string;
  status: "pass" | "fail" | "unknown";
}

function evaluateExample(incomeStr: string, dob: string, enrolled: boolean | null, asOf: string) {
  if (asOf < "2026-04-01") {
    return { outcome: "not_in_force" as Outcome, traces: [] as CriterionTrace[], missing: [] as string[] };
  }
  const traces: CriterionTrace[] = [];
  const missing: string[] = [];

  const income = incomeStr.trim() === "" ? null : Number(incomeStr);
  if (income === null || Number.isNaN(income)) {
    traces.push({ id: "income-cap", clause: "4(b)", label: "Annual family income <= 800,000 INR", status: "unknown" });
    missing.push("annual_family_income");
  } else {
    traces.push({
      id: "income-cap",
      clause: "4(b)",
      label: "Annual family income <= 800,000 INR",
      status: income <= 800000 ? "pass" : "fail",
    });
  }

  if (!dob) {
    traces.push({ id: "age-min", clause: "3(a)", label: "Age >= 17 years", status: "unknown" });
    missing.push("dob");
  } else {
    const birthYear = Number(dob.slice(0, 4));
    const asOfYear = Number(asOf.slice(0, 4));
    const approxAge = asOfYear - birthYear;
    traces.push({
      id: "age-min",
      clause: "3(a)",
      label: "Age >= 17 years",
      status: approxAge >= 17 ? "pass" : "fail",
    });
  }

  if (enrolled === null) {
    traces.push({ id: "enrolled", clause: "3(c)", label: "Currently enrolled", status: "unknown" });
    missing.push("enrolled");
  } else {
    traces.push({
      id: "enrolled",
      clause: "3(c)",
      label: "Currently enrolled",
      status: enrolled ? "pass" : "fail",
    });
  }

  // Kleene K3: definite failure overrides missing inputs.
  if (traces.some((t) => t.status === "fail")) {
    return { outcome: "ineligible" as Outcome, traces, missing };
  }
  if (traces.some((t) => t.status === "unknown")) {
    return { outcome: "needs_info" as Outcome, traces, missing };
  }
  return { outcome: "eligible" as Outcome, traces, missing };
}

export default function HomePage() {
  const [income, setIncome] = useState("800000");
  const [dob, setDob] = useState("2007-01-01");
  const [enrolled, setEnrolled] = useState<boolean | null>(true);
  const [asOf, setAsOf] = useState("2026-06-01");

  const result = useMemo(() => evaluateExample(income, dob, enrolled, asOf), [income, dob, enrolled, asOf]);

  return (
    <main style={{ maxWidth: "52rem", margin: "2.5rem auto", padding: "0 1.25rem" }}>
      <article className="zine-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}>
          <span className="rubber-stamp">Tier 0 · Local-First · Zero Server PII</span>
          <code style={{ fontSize: "0.8rem" }}>in.example.merit-scholarship@0.2.0 (draft)</code>
        </div>

        <h1 style={{ fontSize: "2.25rem", marginTop: "1rem", marginBottom: "0.4rem" }}>
          Kenri (権利)
        </h1>
        <p style={{ fontSize: "1rem", marginBottom: "1.5rem" }}>
          Deterministic eligibility checker with clause-level legal citations. Everything below evaluates locally in your browser.
        </p>

        <div style={{ display: "grid", gap: "1rem", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", marginBottom: "1.5rem" }}>
          <label style={{ display: "grid", gap: "0.3rem", fontWeight: 600 }}>
            Annual Family Income (INR)
            <input
              type="number"
              value={income}
              onChange={(e) => setIncome(e.target.value)}
              style={{ border: "2px solid #1e1b19", padding: "0.5rem", fontFamily: "monospace" }}
            />
          </label>
          <label style={{ display: "grid", gap: "0.3rem", fontWeight: 600 }}>
            Date of Birth
            <input
              type="date"
              value={dob}
              onChange={(e) => setDob(e.target.value)}
              style={{ border: "2px solid #1e1b19", padding: "0.5rem", fontFamily: "monospace" }}
            />
          </label>
          <label style={{ display: "grid", gap: "0.3rem", fontWeight: 600 }}>
            Evaluation Date (as_of)
            <input
              type="date"
              value={asOf}
              onChange={(e) => setAsOf(e.target.value)}
              style={{ border: "2px solid #1e1b19", padding: "0.5rem", fontFamily: "monospace" }}
            />
          </label>
          <label style={{ display: "grid", gap: "0.3rem", fontWeight: 600 }}>
            Currently Enrolled
            <select
              value={enrolled === null ? "unknown" : String(enrolled)}
              onChange={(e) => setEnrolled(e.target.value === "unknown" ? null : e.target.value === "true")}
              style={{ border: "2px solid #1e1b19", padding: "0.5rem", background: "#fff" }}
            >
              <option value="true">Yes</option>
              <option value="false">No</option>
              <option value="unknown">Not sure (Unknown)</option>
            </select>
          </label>
        </div>

        <section style={{ borderTop: "2px solid #1e1b19", paddingTop: "1rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
            <strong>Outcome: <code style={{ fontSize: "1.1rem" }}>{result.outcome}</code></strong>
            <span style={{ fontSize: "0.85rem", fontFamily: "monospace" }}>assurance: self_declared</span>
          </div>
          <ul style={{ margin: 0, paddingLeft: "1.25rem", display: "grid", gap: "0.35rem" }}>
            {result.traces.map((t) => (
              <li key={t.id}>
                <code>[{t.status.toUpperCase()}]</code> {t.label} — <em>Clause {t.clause}</em>
              </li>
            ))}
          </ul>
          <p style={{ marginTop: "1rem", fontSize: "0.85rem", opacity: 0.85 }}>
            &ldquo;Eligible&rdquo; means you meet published machine-checkable criteria, never a guarantee of approval.
          </p>
        </section>
      </article>
    </main>
  );
}
