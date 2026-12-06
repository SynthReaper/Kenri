# ADR-0002 · One Go evaluator for native and browser callers

- **Status** — Accepted
- **Date** — 2026-12-02
- **Decision owner** — SynthReaper

## Context

The CLI needs to test eligibility rules, and the portal needs to run them in a browser. Separately implementing the DSL creates two interpreters that could disagree on a threshold, an unknown input or a date boundary.

## Decision

Use Go for the evaluator and CLI tooling. Compile the evaluator with standard Go for `GOOS=js` and `GOARCH=wasm`. Use TypeScript for the portal and load the Go runtime shim from the same compiler installation. Keep a Brotli size budget of 1,228,800 bytes for the shipped binary.

## Alternatives considered

A Rust or TinyGo runtime could shrink the WASM binary. Introducing another implementation or compilation target adds portability, interoperability and contributor training concerns. The standard Go path gives the project a single evaluator while its size stays within budget.

## Consequences

The portal must load Go's runtime before instantiating WASM. Build checks should verify the exported files themselves. Growth in compiler output or engine features is visible at the size gate.

## Implementation and verification

The [asset builder](../../scripts/build-web-assets.mjs) generates both WASM files and the rulepack. The [verification script](../../scripts/verify.mjs) measures the compressed binary. The [WASM test](../../apps/web/tests/wasm-preview.test.mjs) loads the built engine and runs real rulepack cases. For the native contract, see [engine conformance](../../packages/engine/conformance_test.go).
