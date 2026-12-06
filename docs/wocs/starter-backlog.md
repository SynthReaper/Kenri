# Starter backlog

These are issue proposals. Before claiming work, check [open issues](https://github.com/SynthReaper/Kenri/issues) and ask a maintainer to publish or assign the corresponding issue. A usable task has an expected result, a relevant code path and a check that someone else can run.

| Proposal | Entry point | Acceptance check | Difficulty |
| --- | --- | --- | --- |
| Add a both-answers-unknown fixture | [TV Licensing rulepack](../../rulepacks/uk/tv-licensing/over-75/0.1.0.yaml) | A synthetic 75-year-old with both credit answers absent returns `needs_info`. | Beginner |
| Add a case for the final effective day | [Engine conformance tests](../../packages/engine/conformance_test.go) | A fixture with a specified end date evaluates on that date and returns `not_in_force` the following day. | Beginner |
| Verify keyboard and mobile behavior | [Portal source](../../apps/web/src/app/page.tsx) | A keyboard-only user can submit, clear and reach guidance at a narrow viewport. Findings include reproduction details. | Intermediate |
| Automate a complete browser smoke test | [Web tests](../../apps/web/tests) | An exported site passes age boundary, partial answer and zero-network-submit checks in a browser. | Intermediate |
| Review the TV Licensing source mapping | [Rulepack guide](../rulepack-authoring.md) | A PR records scope, independent source evidence, tested boundaries and remaining uncertainty. | Intermediate |
| Report upcoming rule reviews | [Rulepack loader](../../tools/internal/rpfile) | A dated report identifies affected IDs, versions and review dates for a maintainer. | Intermediate |
| Prototype publisher-key pinning | [Distribution ADR](../adr/0008-signed-bundle-distribution.md) | An integration check rejects modified payloads and keys outside the configured trust set. | Advanced |

Maintainers can use the [labeling rubric](LABELING.md) to translate the suggested level into issue metadata. Update acceptance criteria on the published issue when the proposal changes.
