# ADR-0010 · Separate code and rulepack licensing

- **Status** — Accepted
- **Date** — 2026-12-02
- **Decision owner** — SynthReaper

## Context

Kenri contains software and a curated representation of eligibility rules. People may reuse an evaluator or adapt a rulepack independently, and official sources can have their own copyright and reuse terms.

## Decision

Use [Apache 2.0](../../LICENSE) for code and documentation and [CC BY 4.0](../../LICENSE-DATA) for rulepack data. Require each contributor to sign off commits under the Developer Certificate of Origin. Record attribution and third-party scope in [NOTICE](../../NOTICE).

## Alternatives considered

A single software license would simplify repository labeling but make attribution for adapted datasets less direct. A separate contributor license agreement would add an administrative step before contributions. DCO sign-off keeps the attestation with each commit.

## Consequences

Authors must respect source terms, cite official documents and keep attribution when adapting rulepack data. For published forms or documents with separate terms, use references and mappings unless redistribution is allowed.

## Implementation and verification

The [contributor guide](../../CONTRIBUTING.md#sign-off-every-commit-dco) explains the sign-off process. The [DCO workflow](../../.github/workflows/dco.yml) checks PR commits. [CITATION.cff](../../CITATION.cff) describes how to cite the project.
