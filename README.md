<div align="center">

# Kenri

**A public benefits directory with private eligibility checks.**

Find support by region and need, check selected schemes privately, and continue to the official service.

[![Verify](https://github.com/SynthReaper/Kenri/actions/workflows/verify-all.yml/badge.svg)](https://github.com/SynthReaper/Kenri/actions/workflows/verify-all.yml)
[![Code license: Apache 2.0](https://img.shields.io/badge/code-Apache%202.0-145941)](LICENSE)
[![Rulepack license: CC BY 4.0](https://img.shields.io/badge/rulepacks-CC%20BY%204.0-48635a)](LICENSE-DATA)

[Quickstart](#run-kenri-locally) · [Walk through a check](#walk-through-a-check) · [Contribute](CONTRIBUTING.md) · [Report a vulnerability](SECURITY.md)

</div>

## What Kenri does

Kenri is a global, local-first directory for public benefits, scholarships, healthcare, and social support programs across regions worldwide (including India, the United States, Canada, the European Union, the United Kingdom, and any country added by contributors). Listings load dynamically from the cloud editorial database (`workspace_live_programs`) with zero hardcoded UI catalogs.

Contributors, moderators, reviewers, and admins can add and verify schemes through `/workspace` using a single form + interactive eligibility rule builder, bulk CSV/JSON upload, official URL metadata extraction, or browser-memory BYOK AI (Gemini, OpenAI, or Anthropic). Where an eligibility check is attached, the Go WebAssembly engine evaluates answers 100% locally in the browser tab.

<p align="center">
  <img src="docs/images/eligibility-preview.png" alt="Kenri directory with private checks and filters for region and type of support" width="900">
</p>

*The Kenri directory in the production export.*

## Run Kenri locally

| Tool | Version | Used for |
| --- | --- | --- |
| Git | A recent version | Clone the repository and contribute |
| Go | 1.23 or later | Build WebAssembly and run the evaluator and CLI tests |
| Node.js | 24 | Run Next.js and the verification scripts |
| pnpm | 11.10.0 | Install the pinned web dependencies |

The portal needs no account, database, API key or environment file. Run the following in PowerShell, Bash or Zsh.

```sh
git clone https://github.com/SynthReaper/Kenri.git
cd Kenri
npm install --global pnpm@11.10.0
pnpm --dir apps/web install --frozen-lockfile --ignore-scripts
pnpm --dir apps/web dev
```

Open [localhost:3000](http://localhost:3000), or use the URL printed in the terminal. The dev command builds the WASM engine, copies its matching Go runtime and generates the selected checks before Next.js starts. Restart it after changing Go, rulepack or catalog files.

For a deployable build, run `pnpm --dir apps/web build`. Serve `apps/web/out` with an HTTP server and follow the [deployment guide](apps/docs/README.md) for asset checks, hosting and rollback.

## Walk through a check

Open **Free TV Licence for people aged 75 and over** from the directory. Start with the blank form and use synthetic answers. Submit after each change.

| Age | Applicant gets Pension Credit | Partner at the same address gets Pension Credit | What to look for |
| --- | --- | --- | --- |
| 75 | Yes | Blank | Both conditions hold. The partner answer is immaterial. |
| 74 | Yes | Blank | The age condition fails for current free coverage. The official guidance explains how to apply early. |
| 80 | No | Blank | The result asks about the partner's Pension Credit. |
| 80 | No | Yes | The two conditions hold. |
| 80 | No | No | The Pension Credit condition fails. |

**Clear answers** resets the form and result. The form stops evaluating after the rulepack's review date and continues to link to official guidance.

## How a check reaches the browser

```mermaid
flowchart LR
    Y["Versioned YAML rulepack"] --> J["Static rulepack JSON"]
    G["Go evaluator"] --> W["WebAssembly"]
    J --> C["Browser eligibility check"]
    W --> C
    Q["Answers in this tab"] --> C
    C --> R["Conditions, missing answers, official guidance"]
```

A rulepack defines input fields, an effective interval, source citations, parameters and criteria. Missing answers remain unknown, so a blank answer never becomes a no by default. A criterion with a definite failure takes precedence over missing information. The [DSL reference](spec/dsl.md) explains outcomes and the [rulepack guide](docs/rulepack-authoring.md) walks through authoring and review.

| Path | What you will find |
| --- | --- |
| [`apps/web`](apps/web) | Static Next.js portal, `/programs/detail` Go WASM checker, and `/workspace` (bulk import, URL extractor, BYOK AI, moderator/admin panels) |
| [`packages/engine`](packages/engine) | Go evaluator, conformance cases and WASM entry point |
| [`rulepacks`](rulepacks) | Versioned global rules, authoring drafts, and synthetic fixtures compiled into `checks.json` |
| [`tools`](tools) | Rulepack linting, mutation tests, semantic comparison and bundle tooling |
| [`apps/api`](apps/api) | Optional Go API with a separate HTTP data boundary |
| [`apps/monitor`](apps/monitor), [`apps/worker-packet`](apps/worker-packet), [`packages/consent`](packages/consent) | Source-fetching primitives, packet-worker scaffolding and consent libraries. Integration work is tracked in the roadmap. |

## Get involved

Use the [cloud contributor workspace guide](apps/docs/workspace.md) to connect the hosted review queue, contributor accounts and admin controls.

- **First contribution.** Choose a [good first issue](https://github.com/SynthReaper/Kenri/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) or browse the [issue tracker](https://github.com/SynthReaper/Kenri/issues). The [contributor guide](CONTRIBUTING.md) covers setup, assignment, checks and commit sign-off.
- **Eligibility rules.** Learn how to cite guidance and test boundary cases in the [authoring guide](docs/rulepack-authoring.md). Report a discrepancy with the rulepack version and synthetic inputs. [Issue forms](https://github.com/SynthReaper/Kenri/issues/new/choose)
- **Winter of Code Social.** Start with the [participant guide](docs/wocs/README.md) for assignment, reviews and scoring.
- **Project decisions.** Read the [roadmap](ROADMAP.md), [governance](GOVERNANCE.md) and [architecture decisions](docs/adr/README.md). The [threat model](docs/threat-model.md) describes the browser, hosting and repository boundaries.
- **Get help.** Use the [support guide](SUPPORT.md) to choose the right channel. Report suspected data exposure through [private security reporting](SECURITY.md).

## License and citation

Code and documentation use [Apache 2.0](LICENSE). Rulepack data uses [CC BY 4.0](LICENSE-DATA). See [NOTICE](NOTICE) for attribution and material from other sources. Cite Kenri using [CITATION.cff](CITATION.cff) or GitHub's **Cite this repository** action.
