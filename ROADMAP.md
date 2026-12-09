# Roadmap

Kenri is a privacy-first, global public-benefits eligibility platform: eligibility evaluation runs locally in the browser via Go WebAssembly with zero personal data leaving the device, backed by a moderated, multi-role cloud workspace (`Supabase`) for authoring, reviewing, and publishing official programs worldwide.

This roadmap reflects the current state of the repository and aligns with our active [GitHub Milestones](https://github.com/SynthReaper/Kenri/milestones).

## What exists today

| Area | Current state |
| --- | --- |
| **Public portal & local checker** | Next.js static export (`apps/web`) loading global programs from `workspace_live_programs` (`Supabase`), evaluating eligibility locally in Go WebAssembly (`kenri.wasm`) on `/programs/detail`, and enforcing zero-exfiltration guarantees. |
| **Multi-role workspace** | `/workspace` supports `contributor`, `moderator`, `reviewer`, `admin`, and `master_admin` roles, bulk CSV/JSON import, official URL metadata extraction, an interactive Eligibility Rules builder, and browser-memory BYOK AI drafting (Gemini, OpenAI, Anthropic). |
| **Rules engine & corpus** | Deterministic 3-valued logic Go engine (`packages/engine`), conformance fixtures (`spec/conformance`), CLI tooling (`tools/rulepack-lint`, `tools/rulepack-test`, `tools/rulepack-diff`, `tools/bundle`, `tools/scheme-scaffold`), and multi-region rulepacks (`rulepacks/` across UK, US, IN, CA, EU). |
| **Companion services & SDKs** | Tier 1 Go API (`apps/api`), source-change monitor (`apps/monitor`), packet worker (`apps/worker-packet`), ECDSA P-256 consent/vault primitives (`packages/consent`), application packet builders (`packages/packet`), and TypeScript/Python SDKs (`packages/sdk-ts`, `packages/sdk-py`). |
| **CI, security & WOCS automation** | Automated Go/Web/RLS verification, CodeQL, `govulncheck`, `gitleaks`, Markdown link/anchor checks, DCO, and WOCS `/claim` / `/unclaim` / `/status` lifecycle automation. |

## Active milestones

### M1: Reviewed Rulepack Catalog & Verification
*Goal: Expand and independently verify global rulepacks with deterministic conformance and boundary tests.*

- Author and review regional public benefit rulepacks across Africa, Asia, Europe, and Latin America (`rulepacks/`).
- Enforce signed bundle verification and key-rotation documentation in `tools/bundle`.
- Keep Go engine and browser WASM evaluation outputs 100% aligned against shared JSON conformance fixtures (`spec/conformance`).

### M2: Dynamic Workspace, Moderator & BYOK AI
*Goal: Make `/workspace` a complete, self-serve editorial pipeline for contributors, moderators, and admins.*

- **Authoring & validation:** Validate BYOK AI-generated `rulepack_spec` payloads in Go WASM before loading drafts, support `exclude` and `verify` document-checklist criteria, and allow live rule testing with min/max bounds and condition removal.
- **Bulk & multi-country intake:** Downloadable CSV/JSON templates with row-by-row validation previews, plus multi-country source importers beyond GOV.UK (Data.gov, Canada, India NSP, EU).
- **Moderation & lifecycle:** Moderator bulk-triage actions (multi-select approve / request changes), in-place revision drafts for live listings without downtime, editorial coverage/freshness dashboards, and admin team search/role filtering.

### M3: Accessibility, Multi-Locale & Citizen UX
*Goal: Deliver a fast, accessible, multilingual citizen experience without compromising local privacy.*

- **Multi-scheme screening:** Local Life-Event screening across all regional programs in `kenri.wasm` without transmitting answers.
- **Input & output polish:** Support `date` and `money` input types on `/programs/detail`, preserve search/region filters on navigation, and generate print-friendly official next-steps checklists free of personal answers.
- **Global reach & A11y:** Global region grouping with ISO/local country search aliases, complete Hindi (`hi`) and Spanish (`es`) translations, and WCAG 2.2 AA keyboard and screen-reader compliance across `/programs/detail` and `/workspace`.

### M4: Source Freshness & Production Operations
*Goal: Keep live program rules accurate over time and package Kenri for external distribution.*

- **Automated freshness:** Connect `apps/monitor` source-diff and `review_by` checks to automatically flag stale live programs for moderator review.
- **Embeddable distribution:** Package the local Go WASM checker as an embeddable, zero-tracking widget (`packages/sdk-ts` / `apps/web`) for partner civic portals.
- **Release discipline:** Maintain hosted Vercel static-export verification, `oasdiff` API compatibility checks, and Supabase RLS policy verification.

## Future horizon (`Later`)

- **Tier 2/3 encrypted citizen workflows:** End-to-end threat-reviewed integration of `packages/consent`, `packages/packet`, and `apps/worker-packet` for optional, user-consented application packet generation and vault storage.
- **Signed rulepack distribution:** Publisher-key pinning and offline-verifiable rulepack bundles for air-gapped or low-connectivity civic deployments.
- **Expanded language & region coverage:** Additional locales beyond `en`, `hi`, `es`, `bn`, and `ta`, plus community-maintained regional rulepack registries.

## Get involved

- Browse open tasks in [GitHub Issues](https://github.com/SynthReaper/Kenri/issues) or check [Milestones](https://github.com/SynthReaper/Kenri/milestones).
- Review the [Contributor Guide](CONTRIBUTING.md) and [WOCS Starter Backlog](docs/wocs/starter-backlog.md) before claiming an issue.
- Read [Architecture Decision Records](docs/adr/README.md) and the [Changelog](CHANGELOG.md) for historical context.
