# Kenri Glossary

| Term | Definition | Reference |
|---|---|---|
| **Rulepack** | A versioned, effective-dated YAML file describing a single scheme's inputs, parameters, cited criteria, and boundary tests. | [`spec/dsl.md`](../spec/dsl.md) |
| **Criterion (`require`)** | A machine-checkable condition that must evaluate to `True`; if `False`, the outcome is `ineligible`. | [`spec/dsl.md`](../spec/dsl.md) |
| **Criterion (`exclude`)** | A disqualifying condition that must evaluate to `False`; if `True`, the outcome is `ineligible`. | [`spec/dsl.md`](../spec/dsl.md) |
| **Criterion (`verify`)** | A requirement checked by the issuing authority (e.g., an enrolment certificate). Never blocks eligibility; always listed in the packet checklist. | [`spec/dsl.md`](../spec/dsl.md) |
| **Kleene $K_3$** | Strong three-valued logic (`True`, `False`, `Unknown`) where missing inputs never default to `0` or `false`, and `False and Unknown = False`. | [ADR-0003](adr/0003-three-valued-logic-and-outcome-algorithm.md) |
| **Outcome (`eligible`)** | Every machine-checkable criterion holds. **Never** a guarantee of official approval. | [ADR-0003](adr/0003-three-valued-logic-and-outcome-algorithm.md) |
| **Outcome (`ineligible`)** | At least one `require` is `False` or `exclude` is `True`. | [ADR-0003](adr/0003-three-valued-logic-and-outcome-algorithm.md) |
| **Outcome (`needs_info`)** | No definite failure, but at least one criterion is `Unknown`; `missing_inputs` lists the minimal inputs needed. | [ADR-0003](adr/0003-three-valued-logic-and-outcome-algorithm.md) |
| **Outcome (`not_in_force`)** | The evaluation date (`as_of`) falls outside the rulepack's `effective` interval. | [ADR-0005](adr/0005-rulepack-lifecycle-provenance-parameters.md) |
| **Assurance** | Weakest provenance among inputs used: `self_declared`, `partially_verified`, or `verified`. | [ADR-0005](adr/0005-rulepack-lifecycle-provenance-parameters.md) |
| **Status Ladder** | Lifecycle state of a rulepack: `draft` → `reviewed` → `source-verified` → `deprecated`. | [ADR-0005](adr/0005-rulepack-lifecycle-provenance-parameters.md) |
| **Consent Receipt** | An `ECDSA P-256` signed JSON record of purpose, scope, recipient, and `rulepack_digest`. | [ADR-0006](adr/0006-vault-and-ecdsa-p256-consent-receipts.md) |
