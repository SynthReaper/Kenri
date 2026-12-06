# ADR-0003 · Preserve uncertainty in eligibility decisions

- **Status** — Accepted
- **Date** — 2026-12-02
- **Decision owner** — SynthReaper

## Context

A person can answer some questions without knowing every fact. Treating a blank as false or zero can produce a confident wrong answer. Asking for all blanks can also add effort when an existing answer already settles the result.

## Decision

Evaluate with strong Kleene three-valued logic. Expressions have true, false and unknown states. A known false settles a conjunction, and a known true settles a disjunction. A definite failed criterion takes precedence over uncertainty. Return `needs_info` only when a still-unknown criterion can affect the outcome. Check the effective interval first.

## Alternatives considered

Two-valued evaluation with defaults is simpler to implement but can silently invert eligibility. An all-fields-required form prevents some errors while asking for answers that may be irrelevant. Three-valued logic lets the evaluator express what can and cannot be concluded from the available facts.

## Consequences

The engine must track unresolved inputs through expressions. The browser should render `needs_info` as actionable follow-up, and the issuing authority remains responsible for the final decision.

## Implementation and verification

The [DSL outcomes table](../../spec/dsl.md#outcomes) defines the public contract. The [WASM test](../../apps/web/tests/wasm-preview.test.mjs) checks that a known no from the applicant and an unanswered partner question produce a targeted missing input. [Native conformance vectors](../../spec/conformance/v0-basic.json) cover thresholds, unknown facts and date boundaries.
