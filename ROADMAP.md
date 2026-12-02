# Roadmap

This roadmap shows where Kenri is going and what "done" means for each stage. It is a plan, not a promise: dates may move, and scope is cut before quality is. Update this file in the same pull request that lands a milestone.

**Legend:** 🟡 in progress · ⚪ planned · 🟢 done

## 2026–2027 milestones (Winter of Code Social window)

| Phase | Window | Status | Deliverables | Exit criteria |
|---|---|---|---|---|
| **0 · Decide** | Dec 2–4, 2026 | 🟡 | ADRs `0001`–`0010`; repository naming (`SynthReaper/Kenri`); conflict-of-interest register; launch scheme selection | Decisions recorded in `docs/adr/`; two co-maintainers recruited; six launch schemes each with a named reviewer |
| **1 · Scaffold and gates** | Dec 4–9, 2026 | 🟡 | Governance files; `wocs-guard` with tests; DSL schemas; baseline Go/WASM engine; starter backlog | Guard rehearsal on a throwaway repo passes; at least 15 well-scoped issues published; project submitted |
| **2 · Engine and corpus** | Dec 9–23, 2026 | ⚪ | Full three-valued evaluator; counterfactual hints; `rulepack-lint`; `rulepack-test --mutate`; `rulepack-diff`; conformance vectors; six launch rulepacks | Native and WASM engines pass every conformance vector; all launch rulepacks lint and test clean |
| **3 · Portal and local-first** | Dec 23, 2026 – Jan 10, 2027 | ⚪ | Static Next.js PWA with WASM; encrypted vault; signed receipts; English and Hindi; client-side PDF packets; signed bundles | Network assertion test proves no third-party or PII-bearing requests; performance and size budgets met |
| **4 · API, monitor and docs** | Jan 10–24, 2027 | ⚪ | Stateless Go API; TypeScript SDK; source-change monitor; documentation site; reviewed threat model; `v0.1.0` | Signed release verifies; docs links clean; SSRF tests green |
| **5 · Freeze and wrap-up** | Jan 24–31, 2027 | ⚪ | Stabilization only; contributor recognition; retrospective; next-quarter plan | Tagged release; all open pull requests reviewed on time |

**Scope discipline.** If Phase 2 slips, EU and UK rulepacks are cut before anything else. No rulepack ships without a named reviewer.

## After the program (2027 and beyond)

| Horizon | Themes |
|---|---|
| **Next** | Household and aggregate rules (`list<person>`); OpenFisca import adapter; more locales; first NGO and Common Service Centre pilots |
| **Later** | Verified-claims adapters under partner and regulatory agreements (DigiLocker, Account Aggregator, SD-JWT VC wallets); independent security review; hosted beta; additional jurisdictions and verticals |
| **Exploring** | Benefit amount calculators; status tracking; messaging channels (WhatsApp, SMS, IVR); neutral governance or fiscal hosting if adoption grows |

## Non-goals

- Legal advice or guarantees of approval
- Automatic submission to government portals in 0.x
- Collecting government-portal credentials
- Machine learning in the decision path

## How to influence the roadmap

Open a [discussion](https://github.com/SynthReaper/Kenri/discussions) or an issue. Changes to scope or semantics go through the [ADR process](GOVERNANCE.md#decision-making). See the [CHANGELOG](CHANGELOG.md) for what has shipped.
