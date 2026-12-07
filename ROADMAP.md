# Roadmap

Kenri's next release milestone is a reviewed eligibility checker that someone else can verify from the published evidence, build from a checkout and operate after a rule changes.

## What exists today

| Area | Current state |
| --- | --- |
| Public preview | A global, dynamic benefits directory loaded from Supabase (`workspace_live_programs`) with local Go WebAssembly eligibility checks on `/programs/detail` and a multi-role `/workspace` (contributor, moderator, reviewer, admin) supporting bulk CSV/JSON, URL extraction, and browser-memory BYOK AI. |
| Rules engine | Go and WebAssembly evaluation, missing-input handling, checked-in conformance cases and rulepack tooling. |
| Build and repository | Static export, automated rulepack and WASM checks, deployment configuration and WOCS review automation. Hosted configuration is an operational task for maintainers. |
| Companion components | A separate Go API, monitoring primitives, consent and packet libraries, and packet-worker scaffolding. |

## Work toward a first reviewed release

| Priority | Milestone | Evidence for completion |
| --- | --- | --- |
| First | Review the published scheme | A named reviewer records exact source clauses, coverage gaps, effective dates and boundary results. |
| First | Verify a hosted export | The deployed URL loads fresh assets and passes the smoke test for blank, eligible, incomplete, stale and failed-load states. |
| Next | Keep checks current | Maintainers can discover upcoming review dates, confirm a source change and roll back the export if a rule is wrong. |
| Next | Add another real scheme | An owner, official next step and independently reviewed boundary tests are available before connecting the pack to the portal. |
| Later | Review optional workflows for real data | The consent, packet or partner API flow has an agreed scope, threat review and end-to-end evidence before processing actual answers. |

Discuss planned changes on [GitHub Issues](https://github.com/SynthReaper/Kenri/issues). The [starter backlog](docs/wocs/starter-backlog.md) gives scoped proposals. The [changelog](CHANGELOG.md) records delivered changes.
