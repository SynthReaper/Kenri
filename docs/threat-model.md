# Threat model

## Scope and assets

The public directory loads from its hosting origin. When a person opens a private check, the browser fetches a bundle of selected rulepacks and Go WebAssembly, then evaluates the answers in the tab. Official links go to the chosen program's issuing authority without form values.

Protect three things in this flow: the confidentiality of answers, the integrity of the published rule and engine, and the ability to reach official guidance when evaluation is unavailable. The build and GitHub review process are part of the integrity boundary.

## Public portal

| Failure | Existing control | Evidence or residual risk |
| --- | --- | --- |
| Form details are sent or written to persistent storage | The application intercepts submission, evaluates in memory and offers no persistence action. CSP limits connection and submission behavior. | [Source checks](../apps/web/tests/zero-exfil.test.mjs) and [manual network smoke test](../apps/docs/README.md#smoke-test-the-deployed-site). CSP still trusts allowed same-origin resources. |
| The site serves a modified rule or stale assets | Build a specific rulepack from reviewed repository inputs and distribute the export together over HTTPS. The preview stops evaluation after the rule's recorded review date. | The host remains a trust dependency. Publisher key pinning is described in the [distribution ADR](adr/0008-signed-bundle-distribution.md). |
| Correct code returns a misleading answer | The UI identifies the preview's scope, explains conditions and links to official guidance. Synthetic cases cover unknown facts and threshold boundaries. | An outdated source or incomplete interpretation still requires human review. [Authoring process](rulepack-authoring.md) |
| An asset or evaluation fails | The form remains unavailable when required assets fail to load. Official guidance stays visible. | Check the hosted output and mismatched caches using the [deployment runbook](../apps/docs/README.md). |
| Overly complex expressions consume resources | The evaluator uses a restricted language and evaluation fuel. | See the [engine tests](../packages/engine) and [runtime constraints ADR](adr/0004-non-turing-complete-dsl-and-fixed-types.md). |

## Repository & Cloud Workspace Boundaries

- **Untrusted Fork PR Isolation:** Fork PRs run read-only `verify-all` and `wocs-guard-trigger` workflows (`permissions: {}`). Label automation ([`.github/workflows/labeler.yml`](../.github/workflows/labeler.yml)) and policy verification ([`.github/workflows/wocs-guard-rerun.yml`](../.github/workflows/wocs-guard-rerun.yml)) execute via `workflow_run` from `main` without checking out fork code.
- **Supabase Cloud Workspace (`supabase/migrations/`):** Editorial state transitions (`draft` → `submitted` → `approved` → `published` / `withdrawn`), role management (`moderator`, `reviewer`, `admin`, `master_admin`), and bulk imports (`workspace_bulk_submit`, `workspace_save_spec`) are enforced by `SECURITY DEFINER` PostgreSQL RPCs with `SET search_path = ''`, `(select auth.uid())`, and `FOR SHARE` role locks.
- **BYOK AI Key Isolation:** In `/workspace`, user-supplied AI keys (Gemini, OpenAI, Anthropic) stay strictly in React `useState` memory for the current tab and are never persisted to browser storage or transmitted to Kenri/Supabase. CSP `connect-src` restricts outbound connections to `'self'` and the three explicit AI provider APIs, while `/programs/detail` eligibility evaluation makes zero network requests.

[Verify workflow](../.github/workflows/verify-all.yml) · [Guard tests](../.github/scripts/wocs-guard.test.js)

## Optional service boundaries

Running the API sends inputs across HTTP. Its logging middleware and request limits are service controls, separate from a deployment's proxies, logs and authentication. The consent library handles keys and encryption helpers. The packet worker and source monitor contain scaffolding and scoped primitives. Before enabling those paths with real data, review control ownership, retention, network access and the evidence for the chosen deployment. [Data handling ADR](adr/0007-data-handling-tiers.md)

Report suspected vulnerabilities through [private security reporting](../SECURITY.md). Report guidance errors using the [scheme support route](../SUPPORT.md).
