<div align="center">

# Kenri · 権利

**Rules-as-code eligibility for public benefits, scholarships and grants.**<br>
**Private by default. Deterministic. Traceable to the law.**

[![CI](https://github.com/SynthReaper/Kenri/actions/workflows/verify-all.yml/badge.svg)](https://github.com/SynthReaper/Kenri/actions/workflows/verify-all.yml)
[![Code: Apache-2.0](https://img.shields.io/badge/code-Apache--2.0-1e1b19.svg)](LICENSE)
[![Data: CC BY 4.0](https://img.shields.io/badge/rulepacks-CC%20BY%204.0-37613d.svg)](LICENSE-DATA)
[![Go 1.23+](https://img.shields.io/badge/engine-Go%201.23%2B%20%2F%20WASM-00ADD8.svg)](packages/engine)
[![Status: pre-alpha](https://img.shields.io/badge/status-pre--alpha-orange.svg)](ROADMAP.md)
[![DCO](https://img.shields.io/badge/DCO-signed--off-cb4914.svg)](CONTRIBUTING.md#sign-off-every-commit-dco)
[![WOCS 2026](https://img.shields.io/badge/WOCS-2026-6b4fbb.svg)](docs/wocs/README.md)

[Quickstart](#quickstart) ·
[How it works](#how-a-decision-is-made) ·
[Write a rulepack](#write-a-rulepack) ·
[Roadmap](ROADMAP.md) ·
[Contributing](CONTRIBUTING.md) ·
[Security](SECURITY.md)

</div>

> [!WARNING]
> **Pre-alpha software, and not legal advice.** Kenri is under active construction. Rulepacks are `draft` unless their status says otherwise, and the repository currently includes synthetic examples. Do not use any output to decide whether to apply for, or forgo, a real benefit. Always confirm with the official authority.

---

## Contents

- [What is Kenri?](#what-is-kenri)
- [Why it exists](#why-it-exists)
- [Key ideas](#key-ideas)
- [How a decision is made](#how-a-decision-is-made)
- [Architecture](#architecture)
- [Quickstart](#quickstart)
- [Write a rulepack](#write-a-rulepack)
- [Project status](#project-status)
- [Privacy and security](#privacy-and-security)
- [Contributing](#contributing)
- [FAQ](#faq)
- [Community and support](#community-and-support)
- [Citing Kenri](#citing-kenri)
- [License](#license)

---

## What is Kenri?

Kenri (権利, *"a right, an entitlement"*) is an open-source toolkit that answers one question: **what are you entitled to, and why?**

- A **rules engine** evaluates versioned, source-cited YAML *rulepacks* against a person's facts and returns a decision with a full explanation.
- A **local-first portal** runs that engine in the browser through WebAssembly, so personal data stays on the user's device by default.
- **Quality tooling** treats rulepacks like safety-critical code: linting, boundary mutation tests, semantic diffs and a status ladder from `draft` to `source-verified`.
- Later milestones add **application packets** (filled forms, document checklists, deadline calendars) and a **verified-claims layer** so people stop re-proving the same facts to every office.

An abridged decision looks like this (the authoritative schema lives in [`spec/`](spec/dsl.md)):

```json
{
  "scheme_id": "in.example.merit-scholarship",
  "outcome": "needs_info",
  "missing_inputs": ["enrolled"],
  "criteria": [
    { "id": "income-cap", "result": "pass",    "source": "notif", "clause": "4(b)" },
    { "id": "enrolled",   "result": "unknown", "source": "notif", "clause": "3(c)" }
  ],
  "rulepack_digest": "sha256:…",
  "decision_digest": "sha256:…"
}
```

## Why it exists

Eligibility rules are scattered across gazette notifications, PDFs and fragmented portals. Checking whether you qualify usually means uploading sensitive documents to someone else's server and re-entering the same facts for every application. People miss benefits they are entitled to, and wrong answers are costly in both directions.

Kenri separates **rule verification** (public, reviewable, versioned) from **data custody** (private, on your device).

## Key ideas

| Idea | What it means | Where |
|---|---|---|
| **Local-first** | The portal is a static export with a strict content security policy. Evaluation, the encrypted vault and packet assembly run in the browser. | [`apps/web`](apps/web), [ADR-0001](docs/adr/README.md) |
| **Three-valued logic** | Missing inputs are `Unknown`, never silently `0` or `false`. A definite failure still wins: `False and Unknown = False`. | [`packages/engine`](packages/engine), [`spec/`](spec/dsl.md) |
| **Clause-level provenance** | Non-draft criteria cite a `source` and `clause`. Decisions carry a rulepack digest and a decision digest, so results are reproducible and auditable. | [`spec/`](spec/dsl.md) |
| **Rulepack lifecycle** | `draft` → `reviewed` → `source-verified`, each with named human reviewers and a review-due date. | [Governance](GOVERNANCE.md) |
| **Boundary mutation testing** | Tooling mutates every threshold and requires a test to fail, forcing tests at `cap` and `cap + 1`. | [`tools/`](tools) |
| **Semantic diff** | A rule change shows who gains or loses eligibility, not just which lines changed. | [`tools/`](tools) |
| **No LLM in the decision path** | Evaluation is deterministic, bounded-time and fixed-point (money is `int64` minor units, never floats). | [`packages/engine`](packages/engine) |

## How a decision is made

Every expression evaluates to **True, False or Unknown** (Kleene's strong three-valued logic).

| `and` | T | F | U |  | `or` | T | F | U |
|---|---|---|---|---|---|---|---|---|
| **T** | T | F | U |  | **T** | T | T | T |
| **F** | F | F | F |  | **F** | T | F | U |
| **U** | U | F | U |  | **U** | T | U | U |

Criteria come in three kinds: **`require`** (must hold), **`exclude`** (must not hold) and **`verify`** (checked by the authority; listed to the user but never decides the outcome). The outcome follows from the criteria:

| Outcome | When |
|---|---|
| `not_in_force` | The scheme is not active on the evaluation date |
| `ineligible` | At least one criterion is definitely failed |
| `needs_info` | No criterion has definitely failed, but some are `Unknown` (only the inputs that can still change the answer are requested) |
| `eligible` | Every machine-checkable criterion holds |

`eligible` means *meets the published, machine-checkable criteria*. It never means "approved".

## Architecture

```mermaid
flowchart LR
    subgraph Device["User device (default: Tier 0)"]
        UI["Next.js static PWA"]
        Vault["Encrypted vault + signed receipts"]
        WASM["Go engine (WASM)"]
        UI --> Vault
        Vault --> WASM
    end

    subgraph Corpus["Rulepack registry"]
        YAML["rulepacks/ (YAML, CC BY 4.0)"]
        Bundle["Signed bundles"]
        YAML --> Bundle
    end

    subgraph Optional["Opt-in partner services (Tier 1)"]
        API["Stateless Go API"]
    end

    Bundle --> WASM
    UI -.->|"opt-in only"| API
```

| Path | Language | Purpose | State |
|---|---|---|---|
| [`spec/`](spec/dsl.md) | YAML / JSON | DSL specification, JSON Schemas, conformance vectors | v0 Conformance |
| [`packages/engine/`](packages/engine) | Go (+ WASM) | $K_3$ parser, evaluator, counterfactual hints, digests | Implemented |
| [`tools/`](tools) | Go | `rulepack-lint`, `rulepack-test` (`--mutate`), `rulepack-diff`, `scheme-scaffold`, `bundle` | Implemented |
| [`rulepacks/`](rulepacks) | YAML | Versioned, source-cited scheme rules (CC BY 4.0) | Synthetic examples |
| [`packages/consent/`](packages/consent) | TypeScript / JS | WebCrypto AES-256-GCM vault, ECDSA P-256 receipts, identifier guards | Implemented |
| [`apps/web/`](apps/web) | TypeScript | Static Next.js PWA (Tactile Newsprint + Apple Fluidity) | Interactive Alpha |
| [`apps/api/`](apps/api) | Go / OpenAPI 3.1 | Optional stateless Tier 1 partner API | Implemented |
| [`docs/`](docs/adr/README.md) | Markdown | ADRs (`0001`–`0010`), threat model, authoring guide, WOCS policy | Complete |

*"State" reflects the current phase; the [roadmap](ROADMAP.md) is the source of truth.*

## Quickstart

**Prerequisites:** Go 1.23+, Node.js 22+ (and `pnpm` for `apps/web`), Git.

```bash
git clone https://github.com/SynthReaper/Kenri.git
cd Kenri
make setup     # checks your toolchain
make verify    # runs the same checks as CI
```

Everyday commands (run `make help` for the full list):

| Command | What it does |
|---|---|
| `make test` | Go tests in every workspace module plus the WOCS-guard tests |
| `make rulepack-lint` | Lint all rulepacks: schema, types, citations, effective dates |
| `make rulepack-test` | Run rulepack tests including boundary mutation testing |
| `make build-wasm` | Build the WASM engine and enforce the size budget (≤ 1.2 MB brotli) |
| `make fmt` / `make lint` | Format and lint Go code |

> The repository root is a Go **workspace** (`go.work`), not a module, so `go test ./...` at the root does not work. Use `make test-go`, or `cd` into a module first.

## Write a rulepack

A rulepack describes one scheme: typed inputs, effective-dated parameters, cited criteria and tests. This synthetic example is complete and valid:

```yaml
schema_version: 1
id: in.example.merit-scholarship          # stable and never reused
version: 0.2.0
status: draft                              # draft | reviewed | source-verified
jurisdiction: IN
effective: { from: 2026-04-01, to: null }

sources:
  - id: notif
    title: "Official notification (synthetic example)"
    url: "https://example.org/notification.pdf"

inputs:
  - { id: annual_family_income, type: money, currency: INR, mutable: true, ask: q.income }
  - { id: enrolled,             type: bool,  mutable: true, ask: q.enrolled }

parameters:                                # constants live apart from logic
  - id: income_cap
    type: money
    currency: INR
    values: [{ from: 2026-04-01, value: 800000 }]
    source: notif
    clause: "4(b)"

criteria:
  - { id: income-cap, kind: exclude, when: "annual_family_income > income_cap", source: notif, clause: "4(b)", reason_key: r.income_above_cap }
  - { id: enrolled,   kind: require, when: "enrolled",                          source: notif, clause: "3(c)", reason_key: r.not_enrolled }

tests:
  - { name: at the cap is eligible,      as_of: 2026-06-01, given: { annual_family_income: 800000, enrolled: true }, expect: eligible }
  - { name: one unit over is ineligible, as_of: 2026-06-01, given: { annual_family_income: 800001, enrolled: true }, expect: ineligible }
```

1. Scaffold: `go run ./tools/scheme-scaffold` generates a starter rulepack, tests and reviewer file.
2. Check: `make rulepack-lint rulepack-test`. Mutation testing fails the build if a threshold can change without a test noticing.
3. Open a pull request. Rulepack PRs get a semantic-diff comment showing who gains or loses eligibility.

Read the [rulepack authoring guide](docs/rulepack-authoring.md) before adding a real scheme. Every scheme needs a named reviewer who can read the source and knows the jurisdiction.

## Project status

| Phase | Window | Focus |
|---|---|---|
| 0 · Decide | Dec 2–4, 2026 | ADRs, naming, conflict-of-interest register, launch scheme selection |
| 1 · Scaffold and gates | Dec 4–9, 2026 | Governance, `wocs-guard`, DSL schemas, baseline engine, starter backlog |
| 2 · Engine and corpus | Dec 9–23, 2026 | Full evaluator, hints, lint, mutation tests, semantic diff, launch rulepacks |
| 3 · Portal and local-first | Dec 23, 2026 – Jan 10, 2027 | PWA with WASM, vault, receipts, English + Hindi |
| 4 · API, monitor and docs | Jan 10–24, 2027 | Stateless API, TypeScript SDK, source monitor, docs site, `v0.1.0` |
| 5 · Freeze and wrap-up | Jan 24–31, 2027 | Stabilization and release |

Details, exit criteria and post-WOCS plans are in [ROADMAP.md](ROADMAP.md). Notable changes are recorded in [CHANGELOG.md](CHANGELOG.md).

## Privacy and security

- **Default build cannot send user data off-device:** static export, `connect-src 'self'`, no third-party scripts, no analytics.
- **Encrypted local vault** using AES-256-GCM, with keys derived by PBKDF2-HMAC-SHA256 (600,000+ iterations), and ECDSA P-256 signed consent receipts ([`packages/consent`](packages/consent)).
- **Bounded evaluation:** a non-Turing-complete expression language with depth and fuel limits, fuzz-tested.
- **Supply chain:** pinned CI actions, secret scanning, vulnerability scanning and signed releases.

Kenri has not been independently audited. Report vulnerabilities privately; see [SECURITY.md](SECURITY.md). The design is analysed in the [threat model](docs/threat-model.md).

## Contributing

Contributions are welcome, from fixing a typo to adding a scheme to hardening the engine. Kenri participates in **[Winter of Code Social](https://woc.codesocial.tech) (WOCS)**.

- Start with the [Contributing guide](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).
- Browse [`good first issue`](https://github.com/SynthReaper/Kenri/issues?q=is%3Aopen+is%3Aissue+label%3A%22good+first+issue%22) and [`help wanted`](https://github.com/SynthReaper/Kenri/issues?q=is%3Aopen+is%3Aissue+label%3A%22help+wanted%22).
- WOCS participants: read the [participant guide](docs/wocs/README.md) and the [labeling rubric](docs/wocs/LABELING.md).
- Domain terminology: see the [Glossary](docs/glossary.md).
- Everyone, maintainers included, works from forks, signs off commits (`git commit -s`) and links the issue they resolve.

## FAQ

<details>
<summary><b>Is this legal advice?</b></summary>

No. Kenri summarizes published rules and shows its reasoning. Rules change, and officials may apply discretion the rules do not capture. Always confirm with the issuing authority.
</details>

<details>
<summary><b>Why no machine learning or LLM in the decision?</b></summary>

Eligibility is a legal determination that must be reproducible and explainable. The same inputs, rulepack and date always produce the same decision, and every step cites a clause. AI tools may help humans *draft* rulepacks, but those stay `draft` until a person verifies each criterion against the source.
</details>

<details>
<summary><b>What happens to my data?</b></summary>

By default it never leaves your browser. The optional partner API (Tier 1) is stateless and does not log request bodies; it exists for organizations that cannot run WebAssembly.
</details>

<details>
<summary><b>Does Kenri submit applications for me?</b></summary>

Not in the current roadmap. Kenri prepares a packet and a checklist; a human submits.
</details>

<details>
<summary><b>How do I add a scheme or jurisdiction?</b></summary>

Follow the [authoring guide](docs/rulepack-authoring.md). You need the official source, tests at every boundary, and a reviewer who knows the jurisdiction.
</details>

<details>
<summary><b>Why Go and WebAssembly?</b></summary>

One engine implementation runs natively and in the browser, avoiding two implementations that drift. A conformance suite pins behavior, and CI enforces a size budget for the WASM binary.
</details>

## Community and support

- Questions and ideas: [GitHub Discussions](https://github.com/SynthReaper/Kenri/discussions)
- Bugs and scheme issues: use an [issue template](https://github.com/SynthReaper/Kenri/issues/new/choose)
- Security: [SECURITY.md](SECURITY.md) (private reporting)
- More options: [SUPPORT.md](SUPPORT.md)

## Citing Kenri

If Kenri supports your research or publication, cite it using [`CITATION.cff`](CITATION.cff) (GitHub's *Cite this repository* button).

## License

- Code, tooling and documentation: [Apache License 2.0](LICENSE)
- Rulepack data and scheme metadata under `rulepacks/`: [CC BY 4.0](LICENSE-DATA)
- Scope and third-party notes: [NOTICE](NOTICE)

Kenri is inspired by the rules-as-code community, including projects such as OpenFisca, PolicyEngine and Catala.
