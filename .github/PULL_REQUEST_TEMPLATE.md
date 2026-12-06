## Summary

Closes #

<!--
  Required: replace `#` above with the open issue number assigned to you (for example, `#42`).
  Do not link another PR. PRs without a linked open issue are blocked by CI.
-->

Describe the behavior **before** and **after** this change, who is affected, and why this approach was chosen.

## Type of change

- [ ] Bug fix
- [ ] New feature
- [ ] Rulepack addition or update
- [ ] Documentation
- [ ] CI / tooling / tests
- [ ] Accessibility / localization (i18n)

## Verification & evidence

Commands run locally (for example, `node scripts/verify.mjs` or `node scripts/verify.mjs --no-race`):

```text
# Paste command(s) and pass/fail summary here
```

| Scenario | How to reproduce | Observed result |
| --- | --- | --- |
| Main user path | | |
| Boundary, unknown-input, or failure case | | |

> **UI changes:** Attach before/after screenshots (desktop and mobile widths) using **synthetic data only**.

## Area-specific notes (complete what applies)

| Area | Details for reviewers |
| --- | --- |
| **Rulepack / catalog** | Scheme ID & version, official source URL + clause, effective/review dates, uncovered edge cases |
| **Privacy / accessibility** | Data boundaries, keyboard navigation, screen-reader labels, `prefers-reduced-motion` |
| **CI / automation** | Trigger, `permissions`, idempotency/retry behavior, hosted run URL |

## AI assistance disclosure

> **Policy:** AI-assisted contributions are allowed with restrictions and **mandatory human maintainer review**. You must understand and be able to explain every line in your diff. AI-drafted rulepacks remain `status: draft` until independently verified against the official source.

- [ ] No AI tools were used
- [ ] AI tools were used (describe what was generated, what you changed, and how you verified it below)

Details (if used):

## Checklist before requesting review

- [ ] I am assigned to the linked issue and have one active issue unless a maintainer agreed to an exception.
- [ ] Every commit is signed off for DCO (`git commit -s`).
- [ ] All relevant local checks pass (`node scripts/verify.mjs` / `--no-race`), and any skipped checks are noted above.
- [ ] Diff, screenshots, and fixtures contain **no** secrets, real PII, or real citizen data.
- [ ] *(Maintainers)* WOCS labels (`wocs` + one of `level 1` / `level 2` / `level 3`) verified before merge.
