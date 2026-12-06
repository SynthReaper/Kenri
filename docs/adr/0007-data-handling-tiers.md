# ADR-0007 · Data boundaries by deployment

- **Status** — Accepted
- **Date** — 2026-12-02
- **Decision owner** — SynthReaper

## Context

A browser checker can evaluate answers without sending them to Kenri. A partner service may need to call an API or render a packet outside the browser. These paths have different data custody and operating requirements.

## Decision

| Tier | Intended boundary | Design implication |
| --- | --- | --- |
| Local browser | Personal inputs stay inside the tab during evaluation. | The host supplies public assets. Optional local persistence needs separate consent and controls. |
| Opt-in API | Inputs cross HTTP to a partner-controlled service. | Operators own transport protection, access, logging and retention. |
| Opt-in packet worker | Templates and packet data cross into a separate processing environment. | The runtime requires scoped templates, filesystem restrictions and tightly defined network access. |

## Alternatives considered

Using the API for all browser checks would simplify some deployments but require trust in an operator for every eligibility question. A separate local path keeps that decision with users and partner deployers.

## Implementation and verification

The [public portal](../../apps/web) currently uses the local path. The [Go API](../../apps/api) and [packet worker](../../apps/worker-packet) are separate modules. The worker includes template-path scaffolding. A production isolation profile and real-data processing require deployment verification. Review the [threat model](../threat-model.md) when changing a boundary.
