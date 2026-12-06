# WOCS admin operations

This runbook follows Kenri's repository workflow and the organizer's admin guidance. Use the organizer's current setup material for private registration and webhook details. [Program guidelines](https://woc.codesocial.tech/guidelines)

## Prepare the repository

- Confirm the repository is public and the [quickstart](../../README.md#run-kenri-locally) works from a new checkout.
- Publish scoped issues with verification steps, clear availability and one type, area and difficulty label. Include some tasks people can reproduce without partner credentials.
- Create GitHub's exact program PR labels `wocs`, `level 1`, `level 2` and `level 3`. Review the [label rubric](LABELING.md) with mentors.
- Confirm assigned mentors and give them appropriate repository access. Record who handles assignment, reviews and event escalation.
- Set up the project discussion space through official Code Social channels. Keep issue decisions and acceptance criteria in GitHub.
- Confirm the displayed branch protection checks against the [merge policy](../../GOVERNANCE.md#merge-rules-on-main).

## Connect leaderboard tracking

Use the private instructions from Code Social to configure the GitHub webhook and confirm a successful delivery in **Recent Deliveries**. Follow the organizer's acceptance-email instructions. Keep the endpoint and delivery details in the admin channel. Use the first eligible merge as a check that the labels and organizer ingestion agree.

## Process a scored PR

| Stage | Admin check |
| --- | --- |
| Triage | The linked issue is assigned to the contributor and its difficulty was set independently of the PR author. |
| Review | The change stays in scope, sign-off is present and checks pass on the latest commit. Apply the [conflict-of-interest policy](../../GOVERNANCE.md#conflicts-of-interest) where relevant. |
| Label | Confirm event registration and add `wocs` with the single matching level label before merge. |
| Merge | Confirm latest approvals and merge manually under the repository rules. |
| Follow-through | Check delivery or leaderboard status when an eligible merge is missing. Send the relevant links to the organizer through the [reporting route](REPORTING.md). |

If you edit linked issue metadata after a PR check runs, use the **wocs-guard** workflow's manual dispatch with the PR number. Open the new summary to verify the current state. The guard does not receive organizer registration or delivery records.
