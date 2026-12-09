# ADR-0009 · Auditable WOCS contribution handling

- **Status** — Accepted (Updated 2026-12-08)
- **Date** — 2026-12-02
- **Decision owner** — SynthReaper

## Context

Program credit depends on registration, issue assignment, PR metadata, and a successful organizer delivery. Contributors need a fast, fair way to claim issues while maintainers keep difficulty scoring, review routing, and repo governance auditable.

## Decision

Automate issue claiming via `/claim`, `/unclaim`, and `/status` in `.github/workflows/issue-claim.yml` under a repository-wide `wocs-assignments` concurrency lock:
- Contributors must star `SynthReaper/Kenri` and hold **at most 2 open assigned issues** at a time.
- Inactive automated `/claim` assignments receive a reminder at 7 days and expire after 10 days if no qualifying linked PR is opened (`stale-reminders.yml`), while preserving manual maintainer assignments.
- Fork PR labeling (`labeler.yml`) and policy verification (`wocs-guard-rerun.yml`) run via `workflow_run` on `wocs-guard-trigger` so untrusted fork code never executes with write tokens.
- Maintainer difficulty labels (`difficulty/*` → `level 1`/`2`/`3`), conflict-of-interest checks, and exact head-SHA approvals remain enforced before merge.

## Consequences

Contributors get immediate assignment feedback without waiting on manual triage, race conditions between concurrent `/claim` and expiry runs are eliminated, and WOCS scoring labels are applied and re-checked automatically.

## Implementation and verification

Read the [assignment policy](../wocs/ISSUE-POLICY.md), [scoring rubric](../wocs/LABELING.md), [admin runbook](../wocs/ADMIN.md), and [guard tests](../../.github/scripts/wocs-guard.test.js). AI assistance remains subject to disclosure, contributor responsibility, and mandatory human maintainer review ([CONTRIBUTING.md](../../CONTRIBUTING.md)).
