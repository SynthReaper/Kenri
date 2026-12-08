# Rulepack Diff

The `rulepack-diff` tool compares rulepack eligibility decisions and reports rulepack freshness alerts.

## Compare rulepack versions

```sh
go run ./tools/rulepack-diff old.yaml new.yaml
```

Replace the example filenames with actual rulepack paths.

## Check review deadlines

```sh
go run ./tools/rulepack-diff --freshness ./rulepacks
```

The monitor identifies rulepacks approaching their review deadline within 30 days, due today, overdue, or missing review metadata.

## Repeatable offline verification

```sh
go run ./tools/rulepack-diff --freshness --as-of 2026-12-08 ./rulepacks
```

A fixed evaluation date allows repeatable verification without external network requests.

## Source monitoring

The live mode compares fetched source fingerprints with recorded source snapshot digests. It requires an explicit trusted host allowlist.

Live monitoring must follow upstream access restrictions and use compatible snapshot digest formats.

Source alerts indicate that a maintainer should review a rulepack. They do not automatically modify eligibility rules.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Check completed successfully |
| 1 | Loading, fetching, or validation error |
| 2 | Invalid command-line arguments |

## Tests

```sh
go test ./apps/monitor/... -count=1
go test ./tools/rulepack-diff/... -count=1
```

The automated tests use fixed evaluation dates and mocked source responses to avoid external network dependencies.