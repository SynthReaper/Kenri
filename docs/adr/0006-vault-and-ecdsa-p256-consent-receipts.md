# ADR-0006 · Cryptography for optional vault and consent receipts

- **Status** — Accepted
- **Date** — 2026-12-02
- **Decision owner** — SynthReaper

## Context

If a future optional feature saves a profile across sessions or shares selected claims, it must define how private data is encrypted and how the user can later identify what they consented to share.

## Decision

Use WebCrypto primitives. For passphrase encryption, derive a non-extractable AES-256 key with PBKDF2-HMAC-SHA256 and at least 600,000 iterations. Use a fresh nonce for AES-GCM encryption and retain the KDF metadata with the ciphertext. Use ECDSA P-256 for signing consent receipts.

## Alternatives considered

Storing ordinary JSON is simple but leaves profile fields readable whenever the storage is accessible. Ed25519 was considered for receipts. P-256 matched the WebCrypto support targeted by this decision.

## Consequences

Before integrating persistence, define key lifetime, passphrase recovery behavior, deletion and cross-browser compatibility. A receipt attests to signed data from the corresponding key. A separate source must establish the truth of a claim. Receipt serialization and trust decisions matter as much as the signing algorithm.

## Implementation and verification

The [vault module](../../packages/consent/vault.mjs) and [receipt module](../../packages/consent/receipts.mjs) implement library primitives. The [consent tests](../../packages/consent/consent.test.mjs) exercise encryption and signature handling. The public preview keeps answers in memory. Browser persistence and a user-facing consent workflow remain integration work.
