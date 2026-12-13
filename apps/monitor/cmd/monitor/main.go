package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"strings"
	"time"

	"github.com/SynthReaper/Kenri/apps/monitor"
)

func main() {
	os.Exit(run(os.Args[1:], os.Stdout, os.Stderr, nil))
}

func run(
	args []string,
	stdout io.Writer,
	stderr io.Writer,
	overrideFetcher monitor.DigestFetcher,
) int {
	fs := flag.NewFlagSet("monitor", flag.ContinueOnError)
	fs.SetOutput(stderr)

	inputPath := fs.String("input", "", "Path to JSON file of workspace_live_programs entries (optional; defaults to Supabase REST)")
	supabaseURL := fs.String("supabase-url", os.Getenv("SUPABASE_URL"), "Supabase project URL")
	supabaseKey := fs.String("supabase-key", firstNonEmpty(
		os.Getenv("SUPABASE_PUBLISHABLE_KEY"),
		os.Getenv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
		os.Getenv("SUPABASE_ANON_KEY"),
	), "Supabase publishable/anon API key")
	asOf := fs.String("as-of", time.Now().UTC().Format(time.DateOnly), "Evaluation date (YYYY-MM-DD)")
	live := fs.Bool("live", false, "Enable live upstream source-diff checks")
	allowedHosts := fs.String("allowed-hosts", "", "Comma-separated trusted source hosts for live checks")
	jsonOut := fs.Bool("json", false, "Emit JSON report instead of text")
	failOnAlerts := fs.Bool("fail-on-alerts", false, "Exit non-zero when stale or changed programs are flagged")

	if err := fs.Parse(args); err != nil {
		if err == flag.ErrHelp {
			return 0
		}
		return 2
	}

	now, err := time.Parse(time.DateOnly, *asOf)
	if err != nil {
		fmt.Fprintf(stderr, "invalid as-of date %q: %v\n", *asOf, err)
		return 2
	}

	fetcher := overrideFetcher
	if *live && fetcher == nil {
		hosts := splitCSV(*allowedHosts)
		if len(hosts) == 0 {
			fmt.Fprintln(stderr, "live checks require --allowed-hosts")
			return 2
		}
		fetcher = monitor.NewFetcher(hosts)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()

	var programs []monitor.LiveProgram
	if strings.TrimSpace(*inputPath) != "" {
		programs, err = loadProgramsFromFile(*inputPath)
	} else {
		programs, err = monitor.FetchLivePrograms(ctx, nil, *supabaseURL, *supabaseKey)
	}
	if err != nil {
		fmt.Fprintf(stderr, "load live programs: %v\n", err)
		return 1
	}

	report := monitor.CheckLivePrograms(ctx, programs, now, fetcher)

	if *jsonOut {
		enc := json.NewEncoder(stdout)
		enc.SetIndent("", "  ")
		if err := enc.Encode(report); err != nil {
			fmt.Fprintf(stderr, "encode report: %v\n", err)
			return 1
		}
	} else {
		if err := writeTextReport(stdout, stderr, report); err != nil {
			fmt.Fprintf(stderr, "write report: %v\n", err)
			return 1
		}
	}

	if report.Errors > 0 || (*failOnAlerts && report.FlaggedCount > 0) {
		return 1
	}
	return 0
}

func writeTextReport(stdout, stderr io.Writer, report monitor.MonitorReport) error {
	for _, f := range report.Findings {
		if f.ReviewError != "" {
			if _, err := fmt.Fprintf(stderr, "REVIEW ERROR [%s]: %s\n", f.SchemeID, f.ReviewError); err != nil {
				return err
			}
		} else if f.ReviewAlert != nil && f.ReviewAlert.NeedsReview() {
			if _, err := fmt.Fprintf(
				stdout,
				"REVIEW [%s]: %s review_by=%s days_remaining=%d url=%s\n",
				f.SchemeID,
				f.ReviewAlert.Status,
				f.ReviewAlert.ReviewBy,
				f.ReviewAlert.DaysRemaining,
				f.SourceURL,
			); err != nil {
				return err
			}
		}

		for _, sa := range f.SourceAlerts {
			if sa.NeedsReview() {
				if _, err := fmt.Fprintf(
					stdout,
					"SOURCE [%s]: %s url=%s previous=%s current=%s\n",
					f.SchemeID,
					sa.Status,
					sa.URL,
					sa.PreviousDigest,
					sa.CurrentDigest,
				); err != nil {
					return err
				}
			}
		}

		for _, se := range f.SourceErrors {
			if _, err := fmt.Fprintf(stderr, "SOURCE ERROR [%s]: %s\n", f.SchemeID, se); err != nil {
				return err
			}
		}
	}

	_, err := fmt.Fprintf(
		stdout,
		"monitor summary: programs=%d flagged=%d review_alerts=%d source_alerts=%d errors=%d\n",
		report.Total,
		report.FlaggedCount,
		report.ReviewAlerts,
		report.SourceAlerts,
		report.Errors,
	)
	return err
}

func loadProgramsFromFile(path string) ([]monitor.LiveProgram, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var programs []monitor.LiveProgram
	if err := json.Unmarshal(data, &programs); err != nil {
		return nil, err
	}
	return programs, nil
}

func splitCSV(raw string) []string {
	var out []string
	for _, part := range strings.Split(raw, ",") {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if trimmed := strings.TrimSpace(v); trimmed != "" {
			return trimmed
		}
	}
	return ""
}
