# Changelog

All notable changes to Kenri are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Rulepack bundles use date versions (for example `2027.01.15`), and each rulepack carries its own semantic version. Entries are generated and curated with release automation once releases begin.

## [Unreleased]

### Added

- Repository scaffold and governance: `README`, `CONTRIBUTING`, `GOVERNANCE`, `MAINTAINERS`, `SECURITY`, `SUPPORT`, `ROADMAP`, `CODE_OF_CONDUCT` (Contributor Covenant 2.1), `NOTICE` and `CITATION.cff`.
- Dual licensing: Apache-2.0 for code and documentation, CC BY 4.0 for rulepack data.
- Architecture Decision Records `0001`–`0010`, WOCS operating policy and threat model.
- Language-neutral DSL specification and JSON Schemas.
- Baseline Go/WASM engine and CLI tool stubs.
- OpenAPI 3.1 specification for the optional stateless API.
- Next.js static PWA skeleton.
- `wocs-guard` GitHub check with unit tests.
- `Makefile` entry points (`make help`) and an `.editorconfig`.

### Changed

- Replaced the truncated `LICENSE` with the complete, unmodified Apache License 2.0 text.
- Replaced the `LICENSE-DATA` summary with the complete CC BY 4.0 legal text; the licensing scope now lives in `NOTICE` and the README.
- Replaced the abbreviated Code of Conduct with the full Contributor Covenant 2.1.
- Documented the Go workspace layout and how to run tests across modules.

### Fixed

- `make test-go` no longer fails at the workspace root with "directory prefix . does not contain modules listed in go.work"; it now runs tests in every workspace module.
