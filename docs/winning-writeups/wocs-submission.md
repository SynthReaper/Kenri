# Kenri project overview for Winter of Code Social

## The problem

Public benefits guidance usually tells people what they need to provide, but the relevant sections, dates and exceptions can be difficult to interpret together. Sending sensitive answers to a remote calculator also creates a privacy question before a person has decided whether to apply.

## What Kenri built

Kenri offers a searchable public benefits directory and runs selected checks with a Go evaluator in the browser. The current checks cover the UK free TV Licence, Help to Save and the Canadian Dental Care Plan. Users can leave an answer blank, see which condition is unresolved, and continue to the issuing authority. The three checks remain draft interpretations awaiting independent review.

The same engine runs in native tests and in the WASM distributed with the portal. Automated checks test the age boundary, compare outcomes under mutated thresholds and verify the real exported artifact.

## Reproduce and review

1. [Run the portal](../../README.md#run-kenri-locally) and reproduce the [example decisions](../../README.md#walk-through-a-check) with synthetic answers.
2. [Read the rulepack](../../rulepacks/uk/tv-licensing/over-75/0.1.0.yaml) and compare its criteria with the [official TV Licensing guidance for people aged 74 and over](https://www.tvlicensing.co.uk/check-if-you-need-one/for-your-home/aged-74-and-over-aud3).
3. [Inspect the verification workflow](../../.github/workflows/verify-all.yml) to see how CI builds and tests the shipped app.
4. Check the [roadmap](../../ROADMAP.md) for independent review, deployment evidence and further real schemes.

Use the [participant guide](../wocs/README.md) for project contributions and the [maintainer roster](../../MAINTAINERS.md) for project contacts.
