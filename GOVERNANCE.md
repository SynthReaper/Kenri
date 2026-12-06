# Project governance

A change to eligibility rules can affect whether someone applies for a benefit. Kenri asks for public reasoning, reviewable source evidence and independent approval on the changes that carry that risk.

## Who makes decisions

| Role | Responsibilities |
| --- | --- |
| Contributor | Propose changes, report issues, supply evidence and respond to review. |
| Jurisdiction reviewer | Review citations and boundary cases for a scheme listed in an `OWNERS` file. Approve rulepack progression when the evidence supports it. |
| Maintainer | Triage, assign and review work, maintain the checks, and merge changes under the rules below. |
| Lead maintainer | Coordinate releases and external programs, and document decisions when maintainers cannot reach consensus. |

The [maintainer roster](MAINTAINERS.md) records current appointments. Project work is discussed on GitHub. Vulnerabilities and conduct concerns use their [security](SECURITY.md) and [conduct](CODE_OF_CONDUCT.md) reporting channels.

## Propose and decide changes

Use an issue and a PR for ordinary fixes. For changes to evaluator semantics, cryptography, data handling or licensing, record the proposed decision and consequences in an [ADR](docs/adr/README.md). Include the practical alternatives and evidence that would change the decision.

A proposal can proceed after 72 hours of public discussion without a maintainer objection. ADRs normally receive seven days. Maintainers seek agreement, then the lead maintainer records the decision and reasoning if views differ. Reopen the question when new evidence changes the trade-off.

## Rulepack authority

| Status | Evidence required |
| --- | --- |
| `draft` | A schema-valid pack with regression cases, citations and a recorded effective interval. |
| `reviewed` | Lint and boundary mutation checks pass, and a named jurisdiction reviewer approves the rulepack. |
| `source-verified` | A second person independent of the author compares every criterion against official guidance. Record the reviewer, date and archived source hash in the review evidence. |
| `deprecated` | The pack has been superseded or its scheme has closed. Retain the version for historical evaluation when appropriate. |

AI-assisted drafting follows the same requirements. Set a review date independent of the policy's effective interval. The public preview disables its check after the recorded date. See the [authoring guide](docs/rulepack-authoring.md) for what to include in the PR.

## Merge rules on main

- Open a PR from a fork and include the linked issue. The maintainer reviews the latest commit.
- Require the verification job from [verify-all](.github/workflows/verify-all.yml), the [DCO job](.github/workflows/dco.yml) and the [WOCS guard status](.github/workflows/wocs-guard.yml). Confirm the displayed check names when setting GitHub rules.
- Require at least one maintainer approval and the applicable [CODEOWNERS](.github/CODEOWNERS) review. Dismiss previous approvals when a new commit is pushed.
- Use a manual squash merge and linear history. Direct pushes, force pushes and auto-merge are excluded from the policy, including for administrators.

## Conflicts of interest

The [register](.github/coi.json) identifies authors whose changes require two independent maintainer approvals on the latest commit. Their PRs are outside the scored WOCS pool. A reviewer should disclose a personal or financial conflict and recuse themselves even if it falls outside the register.

## WOCS and releases

The [WOCS guide](docs/wocs/README.md) handles event-specific assignment and reporting. Apply the organizer's [guidelines](https://woc.codesocial.tech/guidelines) where they differ from project procedures. Maintainers apply difficulty labels before assignment and explain later scope changes on the issue.

Version rulepacks and published software with [SemVer](https://semver.org/). Maintainers tag releases from `main`. The [tag workflow](.github/workflows/release.yml) builds a WASM artifact. Breaking format or decision changes need an ADR and a migration note in the [changelog](CHANGELOG.md).

## Stewardship

Propose governance changes by PR and leave at least seven days for public discussion. They require approval from a majority of maintainers. If the lead maintainer becomes unavailable, the remaining maintainers select an interim lead by agreement. The [licenses](README.md#license-and-citation) permit independent continuation of the project.
