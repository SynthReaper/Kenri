# Security policy

## Report privately

Use GitHub's **Report a vulnerability** form if you suspect personal data exposure, tampered rules, or a weakness in the engine, hosting or maintainer automation. If the form is unavailable, contact a listed maintainer privately and ask for a secure channel. Share sensitive details inside the agreed private channel. [Report a vulnerability](https://github.com/SynthReaper/Kenri/security/advisories/new) · [Maintainer roster](MAINTAINERS.md)

Include these items where available.

- The affected component, commit or release, and the browser or operating system when relevant.
- What you observed, what behavior you expected, and why the difference matters.
- The smallest safe reproduction on your own instance with synthetic data. Include only sanitized output and screenshots.
- Any workaround or proposed mitigation you have verified, along with your preferred attribution and contact details.

Keep credentials, secrets, real application documents and other people's data out of reports. If you unexpectedly encounter such data during testing, stop and send a minimal description through the private channel.

## What belongs in which channel

| Observation | Channel |
| --- | --- |
| A form answer is transmitted, persisted unexpectedly or exposed in logs | Private vulnerability report |
| A workflow can bypass intended permissions or publish altered artifacts | Private vulnerability report |
| Untrusted inputs can compromise the evaluator, vault, consent functions or optional services | Private vulnerability report |
| A rule is outdated or misstates an official condition | Public scheme bug using synthetic data. Use private reporting if tampering or a review bypass is suspected. [Issue forms](https://github.com/SynthReaper/Kenri/issues/new/choose) |
| A question about a person's own application | The issuing authority. [Support guide](SUPPORT.md) |
| Harassment or another conduct concern | The private reporting route in the [Code of Conduct](CODE_OF_CONDUCT.md) |

## Supported versions

Kenri is in preview. Maintainers prioritize fixes on `main` and the latest published release once one exists. Include the exact build or commit where you can reproduce an issue. For a fork or independently hosted deployment, coordinate with its operator if the concern is specific to that environment.

## Disclosure process

| Stage | Volunteer response target |
| --- | --- |
| Acknowledgement | Within 48 hours |
| Initial assessment | Within five business days |
| Fix, mitigation or follow-up | Shared privately after assessment, with urgent issues prioritized |
| Public advisory | Coordinated with the reporter, normally within 90 days or earlier once a fix is available |

Maintainers may ask for additional context, confirm affected versions, and give downstream users time to apply a fix. Credit is included with the reporter's permission.

## Research boundaries

Use local or separately authorized instances and synthetic inputs. Avoid service disruption, accessing other people's data or testing external infrastructure without permission. Give maintainers a reasonable opportunity to respond before sharing details publicly. Kenri considers good-faith research within this policy authorized and will refrain from pursuing or supporting legal action for such research. Third-party operators control their own systems and policies.

## Security and privacy boundaries

| Surface | Current behavior | Review evidence |
| --- | --- | --- |
| Public portal | Next.js exports static files. Answers stay in the active form and evaluation runs in Go/WASM. CSP restricts scripts, connections and regular form submissions. | [Web checks](apps/web/tests/zero-exfil.test.mjs) and [deployment smoke test](apps/docs/README.md) |
| Rule distribution | The portal trusts its hosting origin to serve the selected rulepack and matching engine. The preview disables checks after the review date. | [Exported WASM test](apps/web/tests/wasm-preview.test.mjs), [distribution design](docs/adr/0008-signed-bundle-distribution.md) |
| Optional components | The Go API receives data across an HTTP boundary. Consent and packet tooling are separate from the public portal. | [API contract](apps/api/openapi.yaml), [consent tests](packages/consent/consent.test.mjs) |
| Repository | PR verification builds the export. Write-capable WOCS automation handles metadata using trusted code. | [Verify workflow](.github/workflows/verify-all.yml), [guard tests](.github/scripts/wocs-guard.test.js), [scan workflows](.github/workflows/security.yml) |

See the [threat model](docs/threat-model.md) for current controls and the review required before broader deployment.
