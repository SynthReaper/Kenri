# ADR 0012: Benefit interaction bundles

- **Status** — Proposed
- **Date** — 2026-12-31
- **Discussion** — [Issue #546](https://github.com/SynthReaper/Kenri/issues/546)

## Context

A single scheme decision cannot express how eligibility changes when other schemes enter the same screening scenario. Issue #546 requests exclusions, passported criteria, dependencies on another scheme's ineligibility and advisory offset notes. The engine needs to give the same answer in Go and the browser while keeping user inputs local.

## Decision

Add optional relationships to the versioned rulepack and expose a dedicated bundle operation in Go and WASM. Evaluate eligibility dependencies in topological order using the existing three-valued logic. A pack must name the exact local criterion a passport can satisfy. Evaluate offset notes once both sides have a decision. See the [rulepack DSL](../../spec/dsl.md#scheme-interactions).

A bundle supplies one version of every referenced scheme.

## Alternatives considered

Applying interactions in the single-scheme evaluator would require programs that its callers do not supply. With a dedicated operation the caller supplies the full bundle and gets an error if a dependency is missing. A cyclic evaluator would need a priority rule to settle mutual exclusions. Rejecting cycles lets authors express priorities through the direction of their dependencies.

## Consequences

Existing evaluation and screening entry points continue to evaluate individual criteria. A bundle models joint screening eligibility. The engine has no award amount contract, so the offset result provides an authored note and an applicability status. Single-scheme counterfactual hints are disabled in a bundle because a changed answer can also change upstream eligibility.

Bundle processing uses the same in-memory Go engine in native and WASM builds.

## Implementation and verification

Both runtimes check [shared synthetic vectors](../../spec/conformance/bundles/v1-interactions.json) for ordering, the inclusive effective-date boundary and propagation of missing inputs. The [Go tests](../../packages/engine/interactions_test.go) also fuzz cycle detection and benchmark a 64-scheme bundle.
