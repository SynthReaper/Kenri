# What Kenri borrowed from peer projects

The [Winter of Code Social directory](https://woc.codesocial.tech/projects) gives maintainers practical examples of repositories built for contributors. The practices below were adapted to Kenri's smaller scope and eligibility-focused review process.

| Peer | Observed practice | In Kenri |
| --- | --- | --- |
| [SuperPlane](https://github.com/superplanehq/superplane/blob/main/CONTRIBUTING.md) | The contributing guide leads readers from a scoped issue to a focused PR and links deeper technical guides by task. | [Contributor guide](../CONTRIBUTING.md), [PR template](../.github/PULL_REQUEST_TEMPLATE.md), [maintainer runbook](wocs/ADMIN.md) |
| [Civic Connect](https://github.com/chhavikant03/Civic-Connect) | Setup commands are visible from the README, and readers can find separate architecture, security and operations manuals. | [Quickstart](../README.md#run-kenri-locally), [threat model](threat-model.md), [deployment guide](../apps/docs/README.md) |
| [PromptDrift](https://github.com/tanveer-arch/promptdrift/blob/main/.github/workflows/ci.yml) | PR automation smoke-tests a packaged artifact in addition to running development tests. | [Verify workflow](../.github/workflows/verify-all.yml), [exported WASM test](../apps/web/tests/wasm-preview.test.mjs) |
| [PromptDrift monitoring](https://github.com/tanveer-arch/promptdrift) | Scheduled monitoring is documented independently from PR checks. | [Scheduled assignment reminders](../.github/workflows/stale-reminders.yml) and a separate [source-review milestone](../ROADMAP.md) |

Keep the main README useful to someone running the site for the first time. Put repository operations in the corresponding guide, and link to a check or source file whenever a claim depends on the implementation.
