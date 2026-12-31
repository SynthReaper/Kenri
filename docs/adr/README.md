# Architecture decision records

ADRs record the constraints, trade-offs and decision that shaped Kenri. An accepted record may describe an intended design. Read its implementation section for what ships today.

| Record | Decision |
| --- | --- |
| [0001](0001-local-first-static-export-csp.md) | Evaluate personal answers locally in a static portal |
| [0002](0002-go-and-typescript-only-wasm.md) | Share one Go engine between native and browser callers |
| [0003](0003-three-valued-logic-and-outcome-algorithm.md) | Keep missing information unknown and define outcome precedence |
| [0004](0004-non-turing-complete-dsl-and-fixed-types.md) | Restrict expressions and represent numeric policy carefully |
| [0005](0005-rulepack-lifecycle-provenance-parameters.md) | Version rulepacks, citation evidence and dated parameters |
| [0006](0006-vault-and-ecdsa-p256-consent-receipts.md) | Use standard cryptography for optional profile storage and consent |
| [0007](0007-data-handling-tiers.md) | Define privacy boundaries for browser and optional services |
| [0008](0008-signed-bundle-distribution.md) | Verify distributed rulepacks against a publisher trust root |
| [0009](0009-wocs-operating-policy.md) | Keep issue assignment, scoring and review policy auditable |
| [0010](0010-licensing-apache2-ccby4-dco.md) | License code and rulepack data separately |
| [0011](0011-dynamic-cloud-directory-and-byok-ai.md) | Serve global schemes dynamically from Supabase with moderator and browser-memory BYOK AI |
| [0012](0012-benefit-interaction-bundles.md) | Evaluate opt-in scheme interactions in a deterministic bundle |

## Record a decision

Discuss the problem and alternatives on an issue, then open a PR based on the [ADR template](template.md). Use the next available number and identify the impact on users, callers and operators. Add the record to this index. If an earlier record is superseded, link each record to the other so readers can follow the decision history. Ordinary implementation fixes use issue and PR history. [Governance](../../GOVERNANCE.md)
