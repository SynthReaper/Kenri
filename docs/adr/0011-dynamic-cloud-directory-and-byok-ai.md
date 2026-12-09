# ADR-0011 · Dynamic cloud directory, moderator role, and browser-memory BYOK AI

- **Status** — Accepted
- **Date** — 2026-12-08
- **Decision owner** — SynthReaper

## Context

Bundling benefit listings in static JSON files (`programs.json`, `programs.govuk.json`) coupled every directory update to a repository commit and Next.js rebuild, and centered the catalog around UK fixtures. Kenri needs a global, multi-region directory where contributors, moderators, reviewers, and admins can publish and update schemes dynamically without touching static code.

## Decision

1. **Dynamic Supabase Directory:** Load 100% of public listings on `/` and `/programs/detail?id=...` from `workspace_live_programs`, including optional `questions_spec` and `rulepack_spec` JSON evaluated locally by `kenri.wasm`.
2. **Moderator Role & Bulk Operations:** Add the `moderator` role alongside `contributor`, `reviewer`, `admin`, and `master_admin` with Row-Level Security (`20261207000000_dynamic_directory_and_moderator.sql`), plus `workspace_save_spec` and `workspace_bulk_submit` RPCs.
3. **Multi-Method Scheme Creation:** Support single-form + interactive Eligibility Rules builder, bulk CSV/JSON upload (up to 200 items), global official URL metadata extraction, and browser-only BYOK AI drafting (Gemini, OpenAI, Anthropic).
4. **Key Isolation:** BYOK AI keys remain strictly in React `useState` memory for the active tab (never written to `localStorage`/`sessionStorage` or sent to Kenri/Supabase), with CSP `connect-src` explicitly scoped to `'self'` plus the three AI provider origins.

## Consequences

New global schemes and interactive eligibility checks go live immediately upon admin publication without rebuilding `apps/web/out`. Citizen eligibility answers continue to evaluate 100% locally in Go WebAssembly with zero network exfiltration.
