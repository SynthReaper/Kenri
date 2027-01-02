# Kenri developer entry points. Run `make help` to list them.
#
# The repository root is a Go *workspace* (go.work), not a module, so
# `go test ./...` at the root does not work. Targets below iterate over
# the workspace modules reported by `go list -m`.

SHELL        := /bin/bash
.DEFAULT_GOAL := help

GO_MODULES   := $(shell go list -m -f '{{.Dir}}' 2>/dev/null)
GOTEST_FLAGS ?= -race -cover

.PHONY: help setup verify test test-go test-guard test-node vet fmt fmt-check lint \
        rulepack-lint rulepack-test build-wasm tidy clean

help: ## Show this help
	@awk 'BEGIN {FS = ":.*## "; printf "Usage: make \033[36m<target>\033[0m\n\nTargets:\n"} \
	  /^[a-zA-Z0-9_-]+:.*## / {printf "  \033[36m%-15s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)

setup: ## Check that the required toolchain is installed
	@echo "==> Checking toolchain..."
	@command -v git  >/dev/null 2>&1 || { echo "git is required";  exit 1; }
	@command -v node >/dev/null 2>&1 || { echo "node is required (22+)"; exit 1; }
	@command -v go   >/dev/null 2>&1 && go version || echo "WARN: go not found in PATH (1.23+ required)"
	@command -v pnpm >/dev/null 2>&1 || echo "WARN: pnpm not found (needed for apps/web)"
	@echo "==> Workspace modules:"; for d in $(GO_MODULES); do echo "    $$d"; done

verify: ## Run every check CI runs (identical locally and in CI)
	@node scripts/verify.mjs

test: test-go test-guard test-node ## Run Go, WOCS-guard and Node tests

test-go: ## Run Go tests in every workspace module (override flags: GOTEST_FLAGS=-cover)
	@for d in $(GO_MODULES); do \
	  echo "==> go test $$d"; \
	  (cd "$$d" && go test $(GOTEST_FLAGS) ./...) || exit 1; \
	 done

test-guard: ## Run the wocs-guard unit tests
	@node --test .github/scripts/wocs-guard.test.js
test-node: ## Run transparency, dev-local and importer tests
	@node --test packages/consent/transparency.test.mjs \
		scripts/dev-local.test.mjs \
		scripts/import-official-programs.test.mjs
vet: ## Run go vet in every workspace module
	@for d in $(GO_MODULES); do echo "==> go vet $$d"; (cd "$$d" && go vet ./...) || exit 1; done

fmt: ## Format Go code with gofmt -s
	@gofmt -s -w $(GO_MODULES)

fmt-check: ## Fail if any Go file is not gofmt-clean
	@out="$$(gofmt -s -l $(GO_MODULES))"; \
	  if [ -n "$$out" ]; then echo "Not gofmt-clean:"; echo "$$out"; exit 1; fi

lint: ## Run golangci-lint in every workspace module (if installed)
	@command -v golangci-lint >/dev/null 2>&1 || { echo "golangci-lint not installed: https://golangci-lint.run"; exit 1; }
	@for d in $(GO_MODULES); do echo "==> golangci-lint $$d"; (cd "$$d" && golangci-lint run ./...) || exit 1; done

rulepack-lint: ## Lint every rulepack (schema, citations, types, coverage)
	@go run ./tools/rulepack-lint ./rulepacks

rulepack-test: ## Run rulepack tests including boundary mutation testing
	@go run ./tools/rulepack-test --mutate ./rulepacks

build-wasm: ## Build the WASM engine and enforce the size budget
	@bash scripts/wasm-budget.sh

tidy: ## Run go mod tidy in every workspace module, then sync the workspace
	@for d in $(GO_MODULES); do echo "==> go mod tidy $$d"; (cd "$$d" && go mod tidy) || exit 1; done
	@go work sync

clean: ## Remove Go test caches
	@go clean -testcache
