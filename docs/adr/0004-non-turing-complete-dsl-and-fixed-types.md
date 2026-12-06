# ADR-0004 · Restricted expressions and numeric types

- **Status** — Accepted
- **Date** — 2026-12-02
- **Decision owner** — SynthReaper

## Context

Eligibility expressions come from versioned rules. Reviewers must be able to trace them to public guidance and predict whether a one-unit change affects a decision.

## Decision

Use a declarative expression language with a fixed set of operators and functions, parser depth limits and an evaluation fuel budget. Policy authors express monetary amounts in integer minor units with currency information. The engine defines explicit fixed-point representations for decimal and monetary values.

## Alternatives considered

An embedded scripting language would give authors more expressive control, but arbitrary programs are harder to inspect for resource use and missing inputs. Using formatted currency or plain floating-point thresholds throughout would make some boundaries depend on conversion and rounding.

## Consequences

New policy constructs need a reviewed built-in, a change to the DSL or a separate authority verification step. Review callers' handling of numeric values at transport boundaries. The existence of an exact representation does not guarantee every transport validates or preserves it.

## Implementation and verification

See the [expression parser](../../packages/engine/expr.go), [evaluator](../../packages/engine/eval_k3.go), [money types](../../packages/engine/money.go) and [DSL reference](../../spec/dsl.md). The current [rulepack linter](../../tools/rulepack-lint) checks structural and reference rules. Engine and rulepack tests supply stronger evidence about particular expressions and thresholds.
