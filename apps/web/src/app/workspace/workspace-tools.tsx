"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState, type ChangeEvent } from "react";
import {
  draftSchemeWithAI,
  extractMetadataFromText,
  parseBulkInput,
  type AiProvider,
  type BulkSchemeRow,
} from "../../lib/byok-ai";

export interface CriteriaRule {
  id: string;
  label: string;
  type: "bool" | "int";
  minAgeOrVal: number;
  expectedBool: boolean;
}

export function buildSpecsFromRules(slug: string, rules: CriteriaRule[]) {
  if (rules.length === 0) return { questions_spec: {}, rulepack_spec: {} };
  const cleanSlug = (slug || "custom-scheme").toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  const questions_spec: Record<string, { label: string }> = {};
  const inputs: Array<{ id: string; type: "bool" | "int" }> = [];
  const criteria: Array<{ id: string; description: string; kind: string; when: string }> = [];

  for (const r of rules) {
    const id = r.id.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_");
    if (!id) continue;
    questions_spec[id] = { label: r.label.trim() || id };
    inputs.push({ id, type: r.type });
    criteria.push({
      id: `check_${id}`,
      description: r.label.trim() || id,
      kind: "require",
      when: r.type === "int" ? `${id} >= ${r.minAgeOrVal}` : `${id} == ${r.expectedBool ? "true" : "false"}`,
    });
  }

  return {
    questions_spec,
    rulepack_spec: {
      id: `community.${cleanSlug}`,
      version: "0.1.0",
      status: "draft",
      effective: { from: "2026-01-01", to: "2099-12-31" },
      provenance: { review_by: "2099-12-31" },
      inputs,
      criteria,
    },
  };
}

export function WorkspaceTools({
  client,
  onApplyDraft,
  onBulkDone,
}: {
  client: SupabaseClient;
  onApplyDraft: (draft: Partial<BulkSchemeRow>) => void;
  onBulkDone: () => void;
}) {
  const [tab, setTab] = useState<"ai" | "bulk" | "url" | "rules">("ai");
  const [provider, setProvider] = useState<AiProvider>("gemini");
  const [apiKey, setApiKey] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceNotes, setSourceNotes] = useState("");
  const [bulkText, setBulkText] = useState("");
  const [rules, setRules] = useState<CriteriaRule[]>([
    { id: "resident", label: "Does the applicant live in the qualifying region?", type: "bool", minAgeOrVal: 0, expectedBool: true },
  ]);
  const [ruleSlug, setRuleSlug] = useState("custom-scheme");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      const savedProvider = (sessionStorage.getItem("kenri-byok-provider") as AiProvider | null) ?? "gemini";
      setProvider(savedProvider);
    } catch { /* Ignore storage restrictions. */ }
  }, []);

  function updateKey(nextKey: string, nextProvider: AiProvider) {
    setApiKey(nextKey);
    setProvider(nextProvider);
    try {
      sessionStorage.setItem("kenri-byok-provider", nextProvider);
    } catch { /* Ignore storage restrictions. */ }
  }

  async function runAiDraft() {
    setBusy(true); setError(""); setStatus("");
    try {
      const draft = await draftSchemeWithAI({ provider, apiKey, sourceUrl, sourceNotes });
      onApplyDraft(draft);
      setStatus("AI draft loaded into the proposal editor below.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI drafting failed.");
    } finally {
      setBusy(false);
    }
  }

  function runUrlExtract() {
    setError(""); setStatus("");
    const extracted = extractMetadataFromText(sourceUrl, sourceNotes);
    onApplyDraft(extracted);
    setStatus("Metadata extracted into the proposal editor below.");
  }

  async function handleFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBulkText(await file.text());
  }

  async function submitBulk(submitImmediately: boolean) {
    setBusy(true); setError(""); setStatus("");
    try {
      const { valid, errors } = parseBulkInput(bulkText);
      if (errors.length > 0 && valid.length === 0) {
        setError(errors[0]);
        return;
      }
      const res = await client.rpc("workspace_bulk_submit", { items: valid, submit_immediately: submitImmediately });
      if (res.error) throw new Error(res.error.message);
      setStatus(`Submitted ${res.data} scheme(s).${errors.length ? ` Skipped ${errors.length} invalid row(s).` : ""}`);
      setBulkText("");
      onBulkDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bulk import failed.");
    } finally {
      setBusy(false);
    }
  }

  function applyRulesToEditor() {
    const specs = buildSpecsFromRules(ruleSlug, rules);
    onApplyDraft({ slug: ruleSlug, ...specs });
    setStatus("Interactive eligibility questions and rules attached to the current draft.");
  }

  return (
    <section className="panel" aria-labelledby="workspace-tools-heading">
      <h2 id="workspace-tools-heading">Multi-method scheme builder</h2>
      <p>Create schemes with your own AI key (browser-only), bulk CSV/JSON upload, URL extraction, or custom eligibility rules.</p>
      <div className="actions" role="tablist" aria-label="Creation methods">
        <button type="button" role="tab" aria-selected={tab === "ai"} className={tab === "ai" ? "primary" : "secondary"} onClick={() => setTab("ai")}>BYOK AI Assistant</button>
        <button type="button" role="tab" aria-selected={tab === "bulk"} className={tab === "bulk" ? "primary" : "secondary"} onClick={() => setTab("bulk")}>Bulk CSV / JSON</button>
        <button type="button" role="tab" aria-selected={tab === "url"} className={tab === "url" ? "primary" : "secondary"} onClick={() => setTab("url")}>URL Extractor</button>
        <button type="button" role="tab" aria-selected={tab === "rules"} className={tab === "rules" ? "primary" : "secondary"} onClick={() => setTab("rules")}>Eligibility Rules</button>
      </div>

      {tab === "ai" && (
        <div className="workspace-fields">
          <label>AI Provider
            <select value={provider} onChange={(e) => updateKey(apiKey, e.target.value as AiProvider)}>
              <option value="gemini">Google Gemini (gemini-2.5-flash)</option>
              <option value="openai">OpenAI (gpt-4o-mini)</option>
              <option value="anthropic">Anthropic (claude-3-5-haiku)</option>
            </select>
          </label>
          <label>Your API Key (kept in memory for this tab only)
            <input type="password" value={apiKey} onChange={(e) => updateKey(e.target.value, provider)} placeholder="Paste your personal API key…" />
          </label>
          <label>Official HTTPS URL
            <input type="url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://www.gov.uk/..." />
          </label>
          <label>Guidance text or notes
            <textarea rows={4} value={sourceNotes} onChange={(e) => setSourceNotes(e.target.value)} placeholder="Paste eligibility rules from the official page…" />
          </label>
          <div className="actions">
            <button type="button" className="primary" disabled={busy} onClick={() => void runAiDraft()}>Generate scheme with AI</button>
            {apiKey && <button type="button" className="secondary" onClick={() => updateKey("", provider)}>Clear API key</button>}
          </div>
        </div>
      )}

      {tab === "bulk" && (
        <div className="workspace-fields">
          <label>Upload CSV or JSON file
            <input type="file" accept=".csv,.json,text/csv,application/json" onChange={(e) => void handleFileUpload(e)} />
          </label>
          <label>Or paste CSV / JSON rows (headers: title,region,category,authority,source,description,evidence)
            <textarea rows={6} value={bulkText} onChange={(e) => setBulkText(e.target.value)} placeholder='[{"title":"...","region":"...","category":"...","authority":"...","source":"https://...","description":"...","evidence":"..."}]' />
          </label>
          <div className="actions">
            <button type="button" className="primary" disabled={busy} onClick={() => void submitBulk(true)}>Bulk submit for review</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => void submitBulk(false)}>Save all as drafts</button>
          </div>
        </div>
      )}

      {tab === "url" && (
        <div className="workspace-fields">
          <label>Official HTTPS URL
            <input type="url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://www.canada.ca/..." />
          </label>
          <label>Paste page title on first line and guidance summary below
            <textarea rows={4} value={sourceNotes} onChange={(e) => setSourceNotes(e.target.value)} placeholder="Program Title&#10;Summary of eligibility conditions..." />
          </label>
          <button type="button" className="primary" onClick={runUrlExtract}>Extract metadata to editor</button>
        </div>
      )}

      {tab === "rules" && (
        <div className="workspace-fields">
          <label>Scheme slug (used for rulepack ID)
            <input value={ruleSlug} onChange={(e) => setRuleSlug(e.target.value)} placeholder="e.g. winter-fuel-payment" />
          </label>
          {rules.map((r, idx) => (
            <div key={idx} className="filters">
              <label>Input ID <input value={r.id} onChange={(e) => setRules(rules.map((x, i) => i === idx ? { ...x, id: e.target.value } : x))} /></label>
              <label>Question <input value={r.label} onChange={(e) => setRules(rules.map((x, i) => i === idx ? { ...x, label: e.target.value } : x))} /></label>
              <label>Type
                <select value={r.type} onChange={(e) => setRules(rules.map((x, i) => i === idx ? { ...x, type: e.target.value as "bool" | "int" } : x))}>
                  <option value="bool">Yes / No</option>
                  <option value="int">Number (&gt;=)</option>
                </select>
              </label>
              {r.type === "int" ? (
                <label>Minimum value
                  <input type="number" value={r.minAgeOrVal} onChange={(e) => setRules(rules.map((x, i) => i === idx ? { ...x, minAgeOrVal: Number(e.target.value) || 0 } : x))} />
                </label>
              ) : (
                <label>Required answer
                  <select value={r.expectedBool ? "true" : "false"} onChange={(e) => setRules(rules.map((x, i) => i === idx ? { ...x, expectedBool: e.target.value === "true" } : x))}>
                    <option value="true">Yes</option>
                    <option value="false">No</option>
                  </select>
                </label>
              )}
            </div>
          ))}
          <div className="actions">
            <button type="button" className="secondary" onClick={() => setRules([...rules, { id: `q_${rules.length + 1}`, label: "New condition", type: "bool", minAgeOrVal: 0, expectedBool: true }])}>Add condition</button>
            <button type="button" className="primary" onClick={applyRulesToEditor}>Attach rules to draft</button>
          </div>
        </div>
      )}

      {status && <p className="checker-message" role="status">{status}</p>}
      {error && <p className="checker-message" role="alert">{error}</p>}
    </section>
  );
}
