# Governance

Kenri is an open-source project governed by the principles and processes below. They exist to keep decisions transparent, protect users from wrong answers, and keep the project fair to every contributor.

## Principles

1. **Users first.** A wrong "ineligible" can stop someone applying for something they are owed. Correctness, clear wording and honest uncertainty outrank feature count.
2. **Open by default.** Discussion, decisions and reviews happen in public, except security reports and conduct matters.
3. **Evidence over opinion.** Rules cite sources; changes show their effect; claims come with tests.
4. **Fair access.** Issues are open to everyone; maintainers do not reserve work for themselves or their circle.

## Roles

| Role | How you get it | Can |
|---|---|---|
| **Contributor** | Anyone who opens an issue or pull request | Propose changes, join discussions |
| **Rulepack reviewer** | Named in a jurisdiction's `OWNERS` file after demonstrated care with sources | Approve `reviewed` / `source-verified` status for that jurisdiction |
| **Maintainer** | Invitation, see [MAINTAINERS.md](MAINTAINERS.md) | Triage, label, review, merge, cut releases |
| **Lead maintainer** | Founding maintainer, or chosen by consensus of maintainers | Breaks ties, coordinates releases and external programs |

## Decision making

- **Everyday changes** (bug fixes, docs, new rulepacks) are decided in pull request review. One maintainer approval on the latest commit is required.
- **Significant changes** need an **Architecture Decision Record** ([`docs/adr/`](docs/adr/README.md)) or RFC ([`docs/rfcs/`](docs/rfcs/)). This includes language semantics, cryptography, data-handling tiers, licensing, and anything that changes what a decision means.
- **Lazy consensus.** A proposal with no objection from a maintainer after **72 hours** of public discussion (longer for ADRs, typically 7 days) may proceed. Anyone may object with reasons.
- **Disagreement.** Maintainers aim for consensus. If it cannot be reached, the lead maintainer decides and records the reasoning in the ADR or issue. Anyone may request reconsideration with new evidence.

## Rulepack authority

Rulepack content has its own lifecycle because it encodes legal facts.

| Status | Requirement |
|---|---|
| `draft` | Schema-valid with tests |
| `reviewed` | Lint and mutation tests pass; **one** jurisdiction reviewer approves |
| `source-verified` | A **second** person, who is not the author, checks every criterion against the official source and records `verified_by`, `verified_on` and the archived `snapshot_sha256` |
| `deprecated` | Superseded or closed; kept for historical dates |

AI-drafted rulepacks remain `draft` until a human completes this process. A rulepack past its `review_due` date is shown as stale until re-verified.

## Merge rules (`main`)

- No direct or force pushes; squash merges only; linear history.
- Auto-merge is disabled.
- Required checks: `verify-all`, `wocs-guard`, `dco`.
- At least one maintainer approval and `CODEOWNERS` review on the **latest** commit; new pushes dismiss earlier approvals.
- Everyone, maintainers included, works from forks. Only maintainers and release automation create branches in the main repository.
- These rules apply to administrators too.

## Conflicts of interest

Authors listed in [`.github/coi.json`](.github/coi.json) (maintainers, mentors, teammates, friends and family) require **two independent maintainer approvals** on the latest commit, and their pull requests are excluded from scored Winter of Code Social pools. Anyone may declare a conflict on a specific review. Reviewers recuse themselves from changes where they have a personal or financial stake.

## Winter of Code Social

Kenri follows the [WOCS guidelines](https://woc.codesocial.tech/guidelines). Where this document and the WOCS guidelines disagree, the WOCS guidelines apply during the program. Project-specific policy is in [`docs/wocs/`](docs/wocs/README.md): labeling rubric, issue and assignment policy, and reporting. Difficulty labels are applied by maintainers, set before assignment, and changed afterwards only when scope genuinely changes, with a public explanation.

## Releases

- Versioning follows [Semantic Versioning](https://semver.org/). Rulepack bundles use date versions, with each rulepack keeping its own semver.
- Releases are cut by maintainers from `main` using automation, and are signed. They include a software bill of materials.
- Breaking changes to the rulepack format or decision schema require an ADR and a migration note in the [CHANGELOG](CHANGELOG.md).

## Code of Conduct

All spaces are covered by the [Code of Conduct](CODE_OF_CONDUCT.md). Enforcement is handled jointly by at least two maintainers, and by a maintainer outside the situation when a maintainer is involved.

## Licensing and contributions

Code and documentation are licensed under [Apache-2.0](LICENSE). Rulepack data is licensed under [CC BY 4.0](LICENSE-DATA). Contributions are accepted under these licenses with a [DCO](CONTRIBUTING.md#sign-off-every-commit-dco) sign-off. There is no CLA.

## Changing this document

Changes to governance are proposed by pull request, discussed publicly for at least 7 days, and require approval from a majority of maintainers.

## Continuity

If the lead maintainer becomes unavailable, the remaining maintainers select an interim lead by consensus. The project's licenses permit anyone to fork and continue the work.
