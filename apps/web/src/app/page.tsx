"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ensureWasmEngine, type WasmDecision } from "../lib/wasm-engine";

const source = "https://www.tvlicensing.co.uk/check-if-you-need-one/for-your-home/aged-74-and-over-aud3";
const questions = {
  age: "How old is the person applying for the licence?",
  receives_pension_credit: "Does the person applying receive Pension Credit?",
  partner_receives_pension_credit: "Does their partner at the same address receive Pension Credit?",
};
const criteria: Record<string, string> = {
  "minimum-age": "The person applying is 75 or older",
  "pension-credit": "The person applying or their live-in partner receives Pension Credit",
};
const outcomes: Record<WasmDecision["outcome"], string> = {
  eligible: "Your answers meet the published conditions",
  ineligible: "Your answers fall outside the conditions for free coverage today",
  needs_info: "More information would help",
  not_in_force: "This rule version does not cover today's date",
};

function localDate() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, "0")).join("-");
}

export default function HomePage() {
  const [rulepack, setRulepack] = useState<{ payload: string; reviewDue: string }>();
  const [loadError, setLoadError] = useState(false);
  const [decision, setDecision] = useState<WasmDecision>();
  const [evaluationError, setEvaluationError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/tv-licence.json", { signal: controller.signal }).then((response) => {
        if (!response.ok) throw new Error("Could not load the rulepack");
        return response.json();
      }),
      ensureWasmEngine(),
    ]).then(([pack, engineReady]) => {
      if (controller.signal.aborted) return;
      if (!engineReady) throw new Error("Could not load the eligibility engine");
      if (pack.rulepack?.id !== "uk.tv-licensing.over-75" || typeof pack.review_due !== "string") {
        throw new Error("Unexpected rulepack");
      }
      setRulepack({ payload: JSON.stringify(pack.rulepack), reviewDue: pack.review_due });
    }).catch(() => {
      if (!controller.signal.aborted) setLoadError(true);
    });
    return () => controller.abort();
  }, []);

  const expired = rulepack !== undefined && localDate() > rulepack.reviewDue;

  function clearResult() {
    setDecision(undefined);
    setEvaluationError(false);
  }

  function checkEligibility(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearResult();
    const today = localDate();
    if (!rulepack || !window.kenriEvaluate || today > rulepack.reviewDue) {
      setEvaluationError(true);
      return;
    }

    const form = new FormData(event.currentTarget);
    const age = form.get("age");
    const inputs: Record<string, number | boolean> = {};
    if (typeof age === "string" && age !== "") inputs.age = Number(age);
    for (const key of ["receives_pension_credit", "partner_receives_pension_credit"]) {
      const answer = form.get(key);
      if (answer === "yes" || answer === "no") inputs[key] = answer === "yes";
    }
    try {
      const result = JSON.parse(window.kenriEvaluate(rulepack.payload, JSON.stringify(inputs), today)) as WasmDecision;
      if (!Object.hasOwn(outcomes, result.outcome)) throw new Error("Invalid result");
      setDecision(result);
    } catch {
      setEvaluationError(true);
    }
  }

  return (
    <main className="page">
      <header className="site-header">
        <span className="brand">Kenri</span>
        <span>Public benefit checks</span>
      </header>
      <div className="content">
        <section className="intro">
          <p className="region">United Kingdom</p>
          <h1>Free TV Licence for people aged 75 and over</h1>
          <p>Check whether your household meets the published conditions for free coverage today. Your answers stay in this tab.</p>
          <p className="scope">This preview covers the UK rules for age and Pension Credit. The Isle of Man and Channel Islands have separate arrangements.</p>
        </section>

        <div className="columns">
          <form className="panel" onSubmit={checkEligibility} onChange={clearResult} onReset={clearResult}>
            <h2>Your circumstances</h2>
            <p className="muted">Leave anything you are unsure about unanswered.</p>
            <fieldset disabled={!rulepack || expired}>
              <label>
                {questions.age}
                <input name="age" type="number" min="0" max="130" step="1" inputMode="numeric" className="age-input" />
              </label>
              {(Object.keys(questions) as Array<keyof typeof questions>).filter((key) => key !== "age").map((key) => (
                <label key={key}>
                  {questions[key]}
                  <select name={key} defaultValue="">
                    <option value="">Choose an answer</option>
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                </label>
              ))}
              <div className="actions">
                <button className="primary" type="submit">Check eligibility</button>
                <button className="secondary" type="reset">Clear answers</button>
              </div>
            </fieldset>
            {loadError && <p role="alert">The checker could not load. Reload this page or use the official guidance.</p>}
            {expired && <p role="status">This rulepack is due for review. Use the official guidance for current conditions.</p>}
            {!rulepack && !loadError && <p role="status">Loading the eligibility checker…</p>}
            {evaluationError && <p role="alert">The checker could not return a result. Try again or use the official guidance.</p>}
          </form>

          <aside className="panel guidance">
            <h2>Official guidance</h2>
            <p>TV Licensing explains how to apply, including how to apply early if you are 74 and receive Pension Credit. Keep any current payments in place until TV Licensing confirms your coverage.</p>
            <a href={source} rel="noreferrer">Read the TV Licensing guidance</a>
          </aside>
        </div>

        <section aria-live="polite" aria-atomic="true">
          {decision && (
            <div className="panel result">
              <h2>{outcomes[decision.outcome]}</h2>
              {decision.criteria?.length > 0 && (
                <ul className="criteria">
                  {decision.criteria.map((item) => (
                    <li key={item.id}><strong>{["Does not meet condition", "Meets condition", "Unknown"][item.result]}</strong>{criteria[item.id] ?? item.id}</li>
                  ))}
                </ul>
              )}
              {decision.missing_inputs?.length > 0 && (
                <ul>{decision.missing_inputs.map((id) => <li key={id}>{questions[id as keyof typeof questions] ?? id}</li>)}</ul>
              )}
              <p>TV Licensing makes the final decision and checks Pension Credit as part of the application.</p>
              <p className="muted">Rule version {decision.version} · Draft · Checked on {decision.as_of}</p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
