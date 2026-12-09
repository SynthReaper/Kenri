# Issue difficulty and PR scoring

Maintainers apply Kenri's issue labels and the organizer's PR labels at different stages. Issue labels give contributors an idea of the work. PR labels are the metadata the organizer uses for points.

| Scope and likely verification | Kenri issue difficulty | Eligible scoring PR labels | Points |
| --- | --- | --- | --- |
| One focused documentation, test or logic change with a straightforward check | `difficulty/beginner` | `wocs` and `level 1` | 2 |
| Moderate implementation or analysis across several files or a documented workflow | `difficulty/intermediate` | `wocs` and `level 2` | 5 |
| Substantial change to evaluation, privacy boundaries or release automation with several independent checks | `difficulty/advanced` | `wocs` and `level 3` | 11 |

## When you open or assign an issue

Apply exactly one `type/*`, `area/*` and `difficulty/*` label. A maintainer other than the eventual PR author applies the difficulty label. Explain a later difficulty adjustment on the issue if the work changes in scope.

## Before merging an eligible PR

Confirm the author is registered, the PR closes one issue assigned to that author, and the author is eligible under the [conflict-of-interest policy](../../GOVERNANCE.md#conflicts-of-interest). Automated CI ([labeler](../../.github/workflows/labeler.yml)) mirrors `wocs` and the matching `level 1` / `level 2` / `level 3` label from the linked issue; confirm them before merging manually.

The guard checks repository labels, assignment and reviews. Registration, webhook delivery and leaderboard processing are handled through the organizer. For real scoring, both the project check and the organizer's requirements must be satisfied. [Official guidelines](https://woc.codesocial.tech/guidelines) · [Leaderboard](https://woc.codesocial.tech/leaderboard)
