# Maintainers

Kenri is maintained by the people below. Roles and decision-making are described in [GOVERNANCE.md](GOVERNANCE.md).

## Current maintainers

| GitHub | Role | Focus |
|---|---|---|
| [@SynthReaper](https://github.com/SynthReaper) | Lead maintainer | Engine, architecture, WOCS coordination |
| *Open seat* | Maintainer | Rulepacks and jurisdiction review |
| *Open seat* | Maintainer | Web portal, accessibility and security |

> **Why two seats are open.** Kenri's conflict-of-interest rule requires **two independent maintainer approvals** for any pull request authored by a maintainer, mentor, teammate, friend or family member. That needs at least **three** people with write access. The project will not be submitted to Winter of Code Social until these seats are filled.

## Responsibilities

Maintainers:

- triage issues and respond within 48 hours; review pull requests within 5 days;
- apply `difficulty/*` labels honestly, following the [labeling rubric](docs/wocs/LABELING.md);
- uphold the [Code of Conduct](CODE_OF_CONDUCT.md) and handle reports with at least one other maintainer;
- keep `main` releasable and never merge their own pull requests without the required independent approvals;
- declare conflicts of interest in [`.github/coi.json`](.github/coi.json).

## Becoming a maintainer

Maintainers are invited by existing maintainers after a track record of constructive, sustained contribution. Typical signs:

- several merged pull requests across more than one area, with good judgement in review;
- reliable, kind communication and adherence to the [Code of Conduct](CODE_OF_CONDUCT.md);
- for rulepack maintainers, demonstrated care with sources and boundary tests.

Nominations are made privately to the lead maintainer. Approval requires consensus among current maintainers. Access is added to this file in the same pull request that grants it.

## Rulepack reviewers

Each jurisdiction directory under `rulepacks/` has an `OWNERS` file naming the people who review its rulepacks. They are not necessarily maintainers. Their approval is required for `reviewed` and `source-verified` status.

## Stepping down and emeritus

Maintainers may step down at any time. After about six months of inactivity, a maintainer may be moved to **Emeritus** after a private check-in. Emeritus maintainers are credited and are welcome to return.

## Contact

For general questions use [GitHub Discussions](https://github.com/SynthReaper/Kenri/discussions). For security reports use [private vulnerability reporting](SECURITY.md). For conduct concerns see [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
