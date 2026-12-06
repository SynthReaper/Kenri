# ADR-0005 · Version rulepacks and cite each condition

- **Status** — Accepted
- **Date** — 2026-12-02
- **Decision owner** — SynthReaper

## Context

A changed age or income threshold can be a legitimate policy update or a mistaken interpretation. The project needs a way to tell the difference, reproduce an old decision and show what an author checked.

## Decision

Keep stable scheme IDs and versioned rulepacks. Cite clauses and date-sensitive sources. Put changing constants in effective-dated parameter values and distinguish policy effective dates from project review dates. Use `draft`, `reviewed`, `source-verified` and `deprecated` states with the evidence described in [governance](../../GOVERNANCE.md#rulepack-authority).

## Alternatives considered

Inline constants and a single mutable rule file are easy to edit. They make it harder to explain why the threshold changed, recover the previous decision and prove that a boundary test covers the correct dates.

## Consequences

Contributors need to track citations and boundary cases along with code. Source freshness needs an owner in addition to automated checks. Human review determines whether a pack accurately reflects its source.

## Implementation and verification

The [rulepack guide](../rulepack-authoring.md) describes schema, lint and mutation steps. The [portal](../../apps/web/src/app/programs) reads each selected version's review date and suspends checks when overdue. Use the [TV Licensing rulepack](../../rulepacks/uk/tv-licensing/over-75/0.1.0.yaml) to trace the age threshold from a source to its regression cases.
