# Contributing to Kenri

Thank you for helping build Kenri. This guide explains how to propose changes, what we expect from a pull request, and how reviews work. Please also read the [Code of Conduct](CODE_OF_CONDUCT.md) and, if you are taking part in Winter of Code Social, the [WOCS participant guide](docs/wocs/README.md).

**Contents**

- [Ways to contribute](#ways-to-contribute)
- [Before you start](#before-you-start)
- [Set up your environment](#set-up-your-environment)
- [Workflow](#workflow)
- [Commit messages](#commit-messages)
- [Sign off every commit (DCO)](#sign-off-every-commit-dco)
- [Pull request checklist](#pull-request-checklist)
- [Review process and response times](#review-process-and-response-times)
- [Contribution guides by area](#contribution-guides-by-area)
- [Using AI tools](#using-ai-tools)
- [Security issues](#security-issues)
- [Getting help](#getting-help)

## Ways to contribute

| You enjoy… | Try… |
|---|---|
| Reading laws and notifications | Adding or reviewing a **rulepack** (needs a source and tests) |
| Go | The engine, CLI tools, API |
| TypeScript and accessibility | The portal, vault, i18n |
| Languages | Translations and plain-language review |
| Security | Fuzzing, threat-model review, hardening |
| Writing | Docs, tutorials, glossary |

Not sure where to begin? Look for [`good first issue`](https://github.com/SynthReaper/Kenri/issues?q=is%3Aopen+is%3Aissue+label%3A%22good+first+issue%22) and [`help wanted`](https://github.com/SynthReaper/Kenri/issues?q=is%3Aopen+is%3Aissue+label%3A%22help+wanted%22).

## Before you start

1. Search existing issues and pull requests to avoid duplicates.
2. For anything larger than a small fix, **open or comment on an issue first**. Significant design changes (language semantics, cryptography, data handling, licensing) go through an [ADR](docs/adr/README.md).
3. Never include real personal data in issues, tests, fixtures or screenshots. Use synthetic data only.
4. Do not report security problems publicly; see [SECURITY.md](SECURITY.md).

## Set up your environment

**Requirements:** Go 1.23+, Node.js 22+ (with `pnpm` for `apps/web`), Git, `make`.

```bash
# 1. Fork SynthReaper/Kenri on GitHub, then:
git clone https://github.com/<your-username>/Kenri.git
cd Kenri
git remote add upstream https://github.com/SynthReaper/Kenri.git

# 2. Check your toolchain and run the full check suite
make setup
make verify
```

`make verify` runs the same checks as CI, so a green run locally means a green run on your pull request. Run `make help` for every target.

> **Go workspace note.** The repository root is a Go workspace (`go.work`), not a module. `go test ./...` at the root fails by design; use `make test-go`, or `cd` into a module (for example `packages/engine`).

## Workflow

1. **Work from a fork.** Everyone, including maintainers, opens pull requests from a personal fork.
2. **Claim an issue.** Comment with your plan and wait for a maintainer to assign it. Please hold **one active issue at a time** so work stays fairly distributed. Use this template:

   ```markdown
   **Claiming this issue.**
   - Approach: <how you plan to solve it>
   - Files likely touched: <paths>
   - Questions: <anything unclear, or "none">
   ```
3. **Sync and branch** from the latest `main`:

   ```bash
   git fetch upstream
   git switch -c fix/123-short-description upstream/main
   ```

   Branch names: `fix/<issue>-<slug>`, `feat/<issue>-<slug>`, `docs/<issue>-<slug>`, `rulepack/<issue>-<scheme-id>`.
4. **Make focused changes.** Aim for roughly **400 changed lines or fewer**; split larger work or discuss it in the issue first.
5. **Test and verify** with `make verify`.
6. **Push to your fork and open a pull request** against `main`. Fill in the template and include `Closes #<number>`.
7. **Respond to review** by pushing new commits. Maintainers squash on merge. If the claimed issue goes quiet for 7 days you will get a reminder, and a maintainer may reassign it after a further 3 days without a reply, so please tell us if you need more time.

## Commit messages

We use [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary`.

- **Types:** `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `build`, `ci`, `chore`, `revert`
- **Scopes:** `engine`, `tools`, `spec`, `rulepacks`, `consent`, `web`, `api`, `docs`, `ci`, `deps`

```text
feat(engine): add between() builtin

Adds a bounded between(x, lo, hi) function to the expression language
with type checking and K3 semantics for unknown operands.

Signed-off-by: Your Name <you@example.com>
```

Use `!` after the scope (or a `BREAKING CHANGE:` footer) for breaking changes.

## Sign off every commit (DCO)

Kenri uses the [Developer Certificate of Origin](https://developercertificate.org/) instead of a CLA. By adding a `Signed-off-by` line you certify that you have the right to submit the work under the project's license.

```bash
git commit -s -m "fix(tools): reject duplicate criterion ids"
```

Forgot? Fix it before the check fails:

```bash
git commit --amend -s --no-edit            # last commit only
git rebase --signoff upstream/main         # all commits on your branch
git push --force-with-lease
```

## Pull request checklist

The pull request template asks you to confirm each item:

- [ ] Every commit is signed off (`git commit -s`)
- [ ] `Closes #<issue>` is in the description
- [ ] `make verify` passes locally
- [ ] Tests were added or updated
- [ ] Documentation was updated (required for engine, spec and API changes)
- [ ] Rulepack changes include source, clause and boundary tests
- [ ] UI changes include screenshots, and keyboard and screen-reader behavior was checked
- [ ] Fixtures and examples contain only synthetic data
- [ ] AI assistance is disclosed honestly, and you can explain every line

Required status checks on `main`: `verify-all`, `wocs-guard` and `dco`.

## Review process and response times

| What | Target |
|---|---|
| First response on an issue or pull request | within **48 hours** |
| Review of a ready pull request | within **5 days** |

- At least **one maintainer approval** on the **latest commit** is required, and `CODEOWNERS` review applies. New pushes dismiss earlier approvals.
- Authors listed in [`.github/coi.json`](.github/coi.json) (maintainers, mentors, teammates, friends and family) need **two independent maintainer approvals**.
- Pull requests are merged by a human maintainer using **squash merge**. Auto-merge is disabled.
- Reviewers aim to be specific, kind and quick. Authors aim to respond constructively. Disagreement is resolved as described in [GOVERNANCE.md](GOVERNANCE.md).

## Contribution guides by area

### Go (engine, tools, API)

- `gofmt -s` clean, `go vet` clean; `make fmt-check vet lint` before pushing.
- Return errors with context; do not panic on user input. Public behavior needs tests.
- **Engine determinism rules** (the same inputs, rulepack and date must always give the same decision):
  - no `time.Now`, randomness, locale, environment or network access inside evaluation;
  - never rely on map iteration order; sort before output;
  - never use floating point for money or thresholds (`money` is `int64` minor units, `decimal` is fixed-point);
  - every loop and recursion must be bounded.
- Parser or evaluator changes should come with tests, and fuzz seeds where practical.

### TypeScript (portal, vault)

- Strict TypeScript; no `any` without a comment explaining why.
- Accessibility is a requirement, not a polish step: semantic HTML, keyboard operation, visible focus, sufficient contrast (WCAG 2.2 AA).
- Do not add third-party scripts, analytics or network calls; the default build's CSP forbids them.
- Cryptography uses WebCrypto only. Do not implement your own primitives.

### Rulepacks

Rulepacks are **legal facts**, so the bar is high.

- Every criterion in a `reviewed` or `source-verified` rulepack cites a `source` and `clause`.
- Include boundary tests at the threshold and one step beyond it. `rulepack-test --mutate` verifies this.
- `draft` → `reviewed` needs one reviewer who knows the jurisdiction; `source-verified` needs a **second** person who compared every criterion with the official source and recorded the archived snapshot hash. Authors cannot verify their own rulepacks.
- Ambiguous clauses are modelled as `verify` criteria, not guessed.
- A wrong "ineligible" is worse than a wrong "eligible" because people stop applying. When in doubt, ask for more information or link the official source.
- Check the source's reuse terms. Link to official forms rather than copying them unless the license allows it.

### Translations and docs

- Use ICU message keys; do not hard-code user-facing text.
- Write plain language. Avoid jargon and legal certainty ("you qualify") in favour of exact wording ("you appear to meet the published criteria").
- `make verify` checks links and locale completeness once those checks are enabled.

## Using AI tools

**Policy: AI-assisted contributions are allowed with restrictions and mandatory human review.**

- Disclose AI use in the pull request checkbox.
- You must be able to explain every line during review. Unexplained, unverified, or low-effort AI output will be closed.
- Every AI-assisted PR requires **human maintainer review** before merge.
- **AI-drafted rulepacks stay `status: draft`** until a human verifies every criterion against the archived source.

## Claiming issues (WOCS)

- Star the repository (`SynthReaper/Kenri`) before claiming an issue.
- A contributor may hold **at most 2 open assigned issues** at a time.
- Comment `/claim` on an unassigned issue to claim it automatically.

## Security issues

Do **not** open a public issue for a vulnerability. Follow [SECURITY.md](SECURITY.md).

## Getting help

Ask in [GitHub Discussions](https://github.com/SynthReaper/Kenri/discussions), on the issue itself, or in the project's WOCS Discord thread. See [SUPPORT.md](SUPPORT.md).

By contributing, you agree that your contributions are licensed under the [Apache License 2.0](LICENSE) (code and docs) or [CC BY 4.0](LICENSE-DATA) (rulepack data under `rulepacks/`).
