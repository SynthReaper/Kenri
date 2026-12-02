# WOCS Labeling Rubric

Difficulty levels follow the official [Winter of Code Social (WOCS) guidelines](https://woc.codesocial.tech/guidelines) and reflect **the work required**, never the contributor:

| Level | Label(s) | WOCS Points | Scope & Examples |
|---|---|---|---|
| **Beginner** | `Beginner` + `difficulty/beginner` | **2 points** | Docs, typos, synthetic boundary tests, single-key translations. Documentation and typo fixes are always Beginner. |
| **Intermediate** | `Intermediate` + `difficulty/intermediate` | **5 points** | Moderate features, bug fixes, rulepack lint checks, API endpoints, Playwright/axe audits. |
| **Advanced** | `Advanced` + `difficulty/advanced` | **11 points** | Complex logic, $K_3$ evaluator, cryptography, fuzzing, WASM size/perf, CI hardening. |

## Rules
- Points are awarded **only for merged PRs** linked to an assigned issue (`Closes #N`).
- Every scored issue has **exactly one** `type/*`, **one** `area/*`, **one** `difficulty/*` label (plus its matching `Beginner` / `Intermediate` / `Advanced` level label).
- `difficulty/*` is applied **only by a write-access maintainer who is not the PR author** before assignment (`wocs-guard` enforces this).
- Maintainers and COI-register members (`.github/coi.json`) never carry the `wocs` label.
