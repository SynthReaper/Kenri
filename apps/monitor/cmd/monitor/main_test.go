package main

import (
	"bytes"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestExtractSourceURLsFromRulepack(t *testing.T) {
	path := filepath.Join(t.TempDir(), "rulepack.yaml")
	data := `schema_version: 1
sources:
  - id: notif
    title: "Official guidelines"
    url: "https://example.org/eligibility#guidance" # keep fragment
    retrieved: 2026-12-04
  - url: 'https://example.org/other#fragment'
official_url: https://example.org/official
source: not-a-url
`
	if err := os.WriteFile(path, []byte(data), 0o600); err != nil {
		t.Fatal(err)
	}

	got, err := extractSourceURLsFromRulepack(path)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{
		"https://example.org/eligibility#guidance",
		"https://example.org/other#fragment",
		"https://example.org/official",
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("extractSourceURLsFromRulepack() = %#v, want %#v", got, want)
	}
}

func TestExtractSourceURLsPreservesFragmentAndStripsWhitespaceComment(t *testing.T) {
	path := filepath.Join(t.TempDir(), "rulepack.yaml")
	data := `sources:
  - url: https://example.org/page#section
  - url: https://example.org/page # note
`
	if err := os.WriteFile(path, []byte(data), 0o600); err != nil {
		t.Fatal(err)
	}

	got, err := extractSourceURLsFromRulepack(path)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{
		"https://example.org/page#section",
		"https://example.org/page",
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("extractSourceURLsFromRulepack() = %#v, want %#v", got, want)
	}
}

func TestExtractSourceURLsFromRulepackListItem(t *testing.T) {
	path := filepath.Join(t.TempDir(), "rulepack.yaml")
	data := `sources:
  - url: https://example.org/list-item
`
	if err := os.WriteFile(path, []byte(data), 0o600); err != nil {
		t.Fatal(err)
	}

	got, err := extractSourceURLsFromRulepack(path)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"https://example.org/list-item"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("extractSourceURLsFromRulepack() = %#v, want %#v", got, want)
	}
}

func TestRunReturnsFailureAfterWritingRulepackError(t *testing.T) {
	var stdout, stderr bytes.Buffer
	code := run(
		[]string{"-rulepacks=" + filepath.Join(t.TempDir(), "missing.yaml")},
		&stdout,
		&stderr,
	)

	if code != 1 {
		t.Fatalf("run() exit code = %d, want 1", code)
	}
	if !strings.Contains(stdout.String(), "[]") {
		t.Fatalf("run() stdout = %q, want written results", stdout.String())
	}
	if !strings.Contains(stderr.String(), "error loading rulepack") {
		t.Fatalf("run() stderr = %q, want rulepack error", stderr.String())
	}
}
