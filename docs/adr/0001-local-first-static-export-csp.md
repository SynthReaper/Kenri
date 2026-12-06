# ADR-0001 · Local-first evaluation in a static portal

- **Status** — Accepted
- **Date** — 2026-12-02
- **Decision owner** — SynthReaper

## Context

Eligibility answers can disclose age, income or other personal circumstances. A remote evaluator needs data transfer, request retention decisions and hosting infrastructure before it can return a result.

## Decision

Use a static Next.js export and evaluate personal answers in the browser with Go WebAssembly. Fetch public assets from the site's own origin. Use Content Security Policy to limit scripts, connections and normal form submissions. Keep third-party analytics out of the public page.

## Alternatives considered

A server-side evaluator could simplify older-client support and centralize updates, but every check would cross a network boundary. Duplicating rules in frontend code would reduce the WASM dependency but could make native tools and browser outcomes diverge.

## Consequences

The static host distributes the policy and engine. Those files must remain compatible through deployment and cache updates. The app needs clear failure behavior if it cannot load an asset. Persistence and packet generation can be considered separately under their own consent and threat models.

## Implementation and verification

The [portal](../../apps/web) keeps the form in memory, and the [Vercel configuration](../../vercel.json) supplies response CSP headers. The earlier cache-first worker is retired through the [deployment migration](../../apps/docs/README.md#update-and-roll-back). The [web privacy checks](../../apps/web/tests/zero-exfil.test.mjs) verify selected source-level protections, and the [deployment smoke test](../../apps/docs/README.md#smoke-test-the-deployed-site) checks network behavior in a browser.
