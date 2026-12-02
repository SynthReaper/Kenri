# Security Policy

Kenri handles questions about people's income, residency and identity, so we treat security and privacy as core features. Thank you for helping keep the project and its users safe.

## Supported versions

Kenri is **pre-alpha** and has not had an independent security audit. Until `v1.0.0`, only the latest release and the `main` branch receive security fixes.

| Version | Supported |
|---|---|
| `main` | Yes |
| Latest `0.x` release | Yes |
| Older `0.x` releases | No |

## Reporting a vulnerability

**Please do not open a public issue, pull request or discussion for a security problem.**

Report it privately using GitHub's **[Report a vulnerability](https://github.com/SynthReaper/Kenri/security/advisories/new)** form on the repository's *Security* tab. If that is unavailable, contact a maintainer listed in [MAINTAINERS.md](MAINTAINERS.md) privately and ask for a secure channel; do not include exploit details in the first message.

Please include:

- a description of the issue and its impact;
- the affected component and version or commit;
- steps to reproduce, proof-of-concept code, or a failing test;
- any suggested fix, and how you would like to be credited.

Use synthetic data only. Never include real personal information.

## What to expect

| Step | Target |
|---|---|
| Acknowledgement | within 48 hours |
| Initial assessment and severity | within 5 business days |
| Fix or mitigation plan | communicated after assessment; critical issues are prioritized above all other work |
| Public disclosure | coordinated with you, by default no later than 90 days after the report, or sooner once a fix is released |

These are targets from a volunteer-run project, not guarantees. We will keep you informed and credit you in the advisory unless you prefer otherwise.

## Scope

**In scope**

- Anything that could cause user data to leave the device in the default web build (the static portal and its CSP).
- Flaws in the vault, key derivation, consent receipts and signed bundle verification.
- Parser or evaluator denial of service, sandbox escapes, or non-determinism that changes decisions.
- Server-side issues in the optional stateless API and packet worker (SSRF, injection, path traversal, unsafe logging of request bodies).
- Supply-chain problems: unpinned or compromised CI actions, dependency confusion, tampered releases.
- Weaknesses in GitHub workflows, including the `wocs-guard` checks.

**Out of scope**

- A wrong or outdated eligibility rule on its own. Report it as a public **scheme-bug** issue so a reviewer can fix it (unless it results from tampering or a bypass of the review process, in which case report it privately).
- Vulnerabilities in third-party services, official government portals or source websites.
- Findings that require physical access to an unlocked device, or a user choosing a weak vault passphrase.
- Social engineering of maintainers or contributors, and volumetric denial of service against hosted infrastructure.
- Reports from automated scanners without a demonstrated impact.

## Safe harbor

If you make a good-faith effort to follow this policy (test only against your own instances and synthetic data, avoid privacy violations and disruption, and give us reasonable time to respond before disclosure), we will consider your research authorized and will not pursue or support legal action against you.

## Security design

These are the project's design goals and controls. Some are still under construction; the [roadmap](ROADMAP.md) shows what has landed.

| Area | Control | How it is checked |
|---|---|---|
| Default privacy | Static export of `apps/web`, CSP with `connect-src 'self'`, no third-party scripts or analytics | CSP headers and Playwright network assertions |
| Vault and receipts | AES-256-GCM with a fresh 96-bit nonce per encryption; PBKDF2-HMAC-SHA256 with at least 600,000 iterations; ECDSA P-256 receipts; WebCrypto only | Unit tests in `packages/consent` |
| Expression safety | Non-Turing-complete language, depth and fuel limits, fixed-point money | Go unit tests and fuzzing |
| Distribution | Signed rulepack bundles verified before use | Bundle verification tests |
| Server components | Stateless API, no request-body logging, sandboxed packet worker without network | Redaction tests, sandbox profile tests |
| Supply chain | Actions pinned by commit SHA, secret scanning, `govulncheck`, `osv-scanner`, CodeQL, signed releases | `.github/workflows/security.yml` |

The full STRIDE analysis is in [`docs/threat-model.md`](docs/threat-model.md).

## Hall of fame

Security researchers who report valid issues are credited in the published advisory and in this section, with their permission.
