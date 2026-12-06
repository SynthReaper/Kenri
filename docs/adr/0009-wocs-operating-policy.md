# ADR-0009 · Auditable WOCS contribution handling

- **Status** — Accepted
- **Date** — 2026-12-02
- **Decision owner** — SynthReaper

## Context

Program credit depends on registration, issue assignment, PR metadata and a successful organizer delivery. Contributors need to know who made an assignment or difficulty decision and how to correct it.

## Decision

Keep assignment public and maintainer-managed. Require exact program labels on scored PRs and match their difficulty to the assigned issue. Use the conflict-of-interest register and independent approvals where specified. Evaluate repository policy in a trusted workflow while the organizers own registration and leaderboard ingestion.

## Alternatives considered

A wholly manual process is easy to start but vulnerable to last-minute label errors and hidden decisions. Automatic first-comment assignment would reduce triage effort but would prevent maintainers from checking scope, current assignments and fit before allocation.

## Consequences

Maintainers must keep issue labels and configured branch rules current. WOCS scoring needs the organizer's webhook and a human pre-merge check even when the guard passes.

## Implementation and verification

Read the [assignment policy](../wocs/ISSUE-POLICY.md), [scoring rubric](../wocs/LABELING.md), [admin runbook](../wocs/ADMIN.md) and [guard tests](../../.github/scripts/wocs-guard.test.js). AI assistance remains subject to disclosure, contributor responsibility and the [standard PR process](../../CONTRIBUTING.md#open-a-pull-request).
