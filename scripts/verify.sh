#!/usr/bin/env bash
set -euo pipefail

step() {
  local needs="$1" name="$2"
  shift 2
  if [ -e "$needs" ]; then
    echo "==> $name"
    "$@"
  else
    echo "--> skip $name ($needs not present yet)"
  fi
}

if command -v go >/dev/null 2>&1; then
  for mod in packages/engine tools apps/api apps/monitor; do
    if [ -f "$mod/go.mod" ]; then
      echo "==> go vet & test $mod"
      (cd "$mod" && go vet ./... && go test -race -cover ./...)
    fi
  done
  step packages/engine/cmd/wasm "wasm + budget" bash scripts/wasm-budget.sh
  step tools/rulepack-lint "rulepack lint" bash -c "cd tools && go run ./rulepack-lint ../rulepacks"
  step tools/rulepack-test "rulepack test (--mutate)" bash -c "cd tools && go run ./rulepack-test --mutate ../rulepacks"
else
  echo "--> skip Go checks (go not in PATH)"
fi

if command -v pnpm >/dev/null 2>&1 && [ -d apps/web/node_modules ]; then
  step apps/web/package.json "web checks" pnpm --filter web lint test
else
  echo "--> skip web checks (pnpm or apps/web/node_modules not present)"
fi

step scripts/check-i18n.mjs "i18n completeness" node scripts/check-i18n.mjs
step apps/api/openapi.yaml "openapi check" bash scripts/oasdiff.sh
step packages/consent/consent.test.mjs "consent tests" node --test packages/consent/consent.test.mjs
step packages/packet/packet.test.mjs "packet tests" node --test packages/packet/packet.test.mjs
step packages/sdk-ts/sdk.test.mjs "sdk-ts tests" node --test packages/sdk-ts/sdk.test.mjs
step apps/web/tests/zero-exfil.test.mjs "web zero-exfil & a11y tests" node --test apps/web/tests/*.test.mjs
step .github/scripts/wocs-guard.test.js "guard tests" node --test .github/scripts/wocs-guard.test.js
