# Starter backlog

These are scoped issue themes for contributors. Before claiming work, check the live [open issues](https://github.com/SynthReaper/Kenri/issues?q=is%3Aissue+is%3Aopen+label%3Astatus%2Fready) tagged `status/ready`, **star** `SynthReaper/Kenri`, and comment `/claim` on an unassigned issue (max **2 open assigned issues** per contributor).

| Proposal | Entry point | Acceptance check | Difficulty |
| --- | --- | --- | --- |
| Author a regional public-benefit rulepack | [Rulepacks corpus](../../rulepacks) | `go run ./tools/rulepack-lint` and `go run ./tools/rulepack-test --mutate` pass with official citations and boundary fixtures. | Beginner (`level 1`) |
| Add locale translations (`hi`, `es`, `bn`, `ta`) | [Web i18n](../../apps/web/src/i18n) | `node scripts/check-i18n.mjs` passes with zero missing keys across directory, workspace, and outcome strings. | Beginner (`level 1`) |
| Add CSV/JSON bulk template & row validation | [Workspace tools](../../apps/web/src/app/workspace/workspace-tools.tsx) | Sample templates download cleanly and invalid rows report line-level errors before submission. | Beginner (`level 1`) |
| Extend `/programs/detail` date & money inputs | [Eligibility check](../../apps/web/src/app/programs/detail/eligibility-check.tsx) | `date` and `money` inputs evaluate deterministically in `kenri.wasm` with zero network requests. | Intermediate (`level 2`) |
| Add multi-country source importers | [Import scripts](../../scripts) | Adapter normalizes official metadata into `workspace_imports` without duplicate records. | Intermediate (`level 2`) |
| Connect `apps/monitor` source-diff alerts | [Source monitor](../../apps/monitor) | Stale `review_by` dates or changed official source pages flag live listings for moderator review. | Advanced (`level 3`) |
| Package `kenri.wasm` as an embeddable widget | [TypeScript SDK](../../packages/sdk-ts) | External static page embeds the checker and evaluates locally with zero tracking or network exfiltration. | Advanced (`level 3`) |

Maintainers use the [labeling rubric](LABELING.md) and [roadmap](../../ROADMAP.md) to keep `status/ready` issues aligned with active milestones.
