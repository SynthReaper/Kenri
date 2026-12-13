package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/SynthReaper/Kenri/apps/monitor"
)

type stubFetcher struct {
	digests map[string]string
}

func (s stubFetcher) FetchDigest(ctx context.Context, rawURL string) (string, error) {
	d, ok := s.digests[rawURL]
	if !ok {
		return "", errors.New("missing stub digest")
	}
	return d, nil
}

func writeFixtureFile(t *testing.T) string {
	t.Helper()

	unchanged := monitor.NormalizeAndHash("<p>Unchanged page</p>")
	oldHash := monitor.NormalizeAndHash("<p>Income cap: 800000</p>")

	programs := []monitor.LiveProgram{
		{
			ID:           "id-unchanged",
			Slug:         "unchanged-scheme",
			Source:       "https://www.gov.uk/unchanged",
			ReviewBy:     "2027-06-01",
			SnapshotHash: unchanged,
			RulepackSpec: json.RawMessage(`{"id":"uk.gov.unchanged"}`),
		},
		{
			ID:           "id-modified",
			Slug:         "modified-scheme",
			Source:       "https://www.gov.uk/modified",
			ReviewBy:     "2027-06-01",
			SnapshotHash: oldHash,
			RulepackSpec: json.RawMessage(`{"id":"uk.gov.modified"}`),
		},
		{
			ID:           "id-expiring",
			Slug:         "near-expiry-scheme",
			Source:       "https://www.gov.uk/expiring",
			ReviewBy:     "2026-12-25",
			SnapshotHash: unchanged,
			RulepackSpec: json.RawMessage(`{"id":"uk.gov.near_expiry"}`),
		},
	}

	raw, err := json.Marshal(programs)
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "live_programs.json")
	if err := os.WriteFile(path, raw, 0600); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestRunCLIOutputsActionableSchemesAndURLs(t *testing.T) {
	fixture := writeFixtureFile(t)
	fetcher := stubFetcher{
		digests: map[string]string{
			"https://www.gov.uk/unchanged": monitor.NormalizeAndHash("<p>Unchanged page</p>"),
			"https://www.gov.uk/modified":  monitor.NormalizeAndHash("<p>Income cap: 950000</p>"),
			"https://www.gov.uk/expiring":  monitor.NormalizeAndHash("<p>Unchanged page</p>"),
		},
	}

	var stdout, stderr bytes.Buffer
	code := run(
		[]string{"--input", fixture, "--as-of", "2026-12-13", "--live"},
		&stdout,
		&stderr,
		fetcher,
	)

	if code != 0 {
		t.Fatalf("exit code = %d, stderr = %s", code, stderr.String())
	}

	out := stdout.String()
	for _, want := range []string{
		"SOURCE [uk.gov.modified]: changed url=https://www.gov.uk/modified",
		"REVIEW [uk.gov.near_expiry]: due_soon review_by=2026-12-25 days_remaining=12 url=https://www.gov.uk/expiring",
		"programs=3 flagged=2 review_alerts=1 source_alerts=1 errors=0",
	} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q in output:\n%s", want, out)
		}
	}
	if strings.Contains(out, "uk.gov.unchanged") {
		t.Errorf("unchanged scheme should not appear in alert lines:\n%s", out)
	}
}

func TestRunCLIRequiresAllowedHostsWhenLiveWithoutOverride(t *testing.T) {
	fixture := writeFixtureFile(t)
	var stdout, stderr bytes.Buffer
	code := run([]string{"--input", fixture, "--live"}, &stdout, &stderr, nil)
	if code != 2 {
		t.Fatalf("exit code = %d, want 2", code)
	}
	if !strings.Contains(stderr.String(), "--allowed-hosts") {
		t.Errorf("expected --allowed-hosts error, got: %s", stderr.String())
	}
}

func TestRunCLIFailOnAlerts(t *testing.T) {
	fixture := writeFixtureFile(t)
	var stdout, stderr bytes.Buffer
	code := run(
		[]string{"--input", fixture, "--as-of", "2026-12-13", "--fail-on-alerts"},
		&stdout,
		&stderr,
		nil,
	)
	if code != 1 {
		t.Fatalf("exit code = %d, want 1", code)
	}
}

type failingWriter struct{}

func (failingWriter) Write([]byte) (int, error) {
	return 0, errors.New("write failed")
}

func TestRunCLITextReportWriteFailureReturns1(t *testing.T) {
	fixture := writeFixtureFile(t)
	var stderr bytes.Buffer
	code := run(
		[]string{"--input", fixture, "--as-of", "2026-12-13"},
		failingWriter{},
		&stderr,
		nil,
	)
	if code != 1 {
		t.Fatalf("exit code = %d, want 1", code)
	}
	if !strings.Contains(stderr.String(), "write report:") {
		t.Errorf("expected write report error on stderr, got: %s", stderr.String())
	}
}
