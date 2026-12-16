package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/SynthReaper/Kenri/apps/monitor"
)

func main() {
	os.Exit(run(os.Args[1:], os.Stdout, os.Stderr))
}

func run(
	args []string,
	stdout io.Writer,
	stderr io.Writer,
	overrideFetcher ...monitor.DigestFetcher,
) int {
	fs := flag.NewFlagSet("monitor", flag.ContinueOnError)
	fs.SetOutput(stderr)

	urls := fs.String("urls", "", "comma-separated URLs to check")
	rulepacks := fs.String("rulepacks", "", "comma-separated rulepack paths")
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

	if (strings.TrimSpace(*urls) != "" || strings.TrimSpace(*rulepacks) != "") && strings.TrimSpace(*inputPath) == "" {
		return runURLAndRulepackChecks(*urls, *rulepacks, *allowedHosts, stdout, stderr)
	}

	now, err := time.Parse(time.DateOnly, *asOf)
	if err != nil {
		fmt.Fprintf(stderr, "invalid as-of date %q: %v\n", *asOf, err)
		return 2
	}

	var fetcher monitor.DigestFetcher
	if len(overrideFetcher) > 0 {
		fetcher = overrideFetcher[0]
	}
	if *live && fetcher == nil {
		hosts := splitCommaSeparated(*allowedHosts)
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

func runURLAndRulepackChecks(urlsRaw, rulepacksRaw, allowedHostsRaw string, stdout, stderr io.Writer) int {
	rulepackPaths := splitCommaSeparated(rulepacksRaw)

	rulepackURLs := []string{}
	hadRulepackError := false
	for _, path := range rulepackPaths {
		urlsFromPack, err := extractSourceURLsFromRulepack(path)
		if err != nil {
			fmt.Fprintf(stderr, "error loading rulepack %s: %v\n", path, err)
			hadRulepackError = true
			continue
		}
		rulepackURLs = append(rulepackURLs, urlsFromPack...)
	}

	allowedHostValues := splitCommaSeparated(allowedHostsRaw)
	if len(allowedHostValues) == 0 {
		allowedHostValues = sourceHosts(rulepackURLs)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	f := monitor.NewFetcher(allowedHostValues)

	results := []map[string]string{}
	checkURL := func(raw string) map[string]string {
		u := strings.TrimSpace(raw)
		digest, err := f.FetchDigest(ctx, u)
		status := "ok"
		if err != nil {
			status = err.Error()
			digest = ""
		}
		return map[string]string{"url": u, "digest": digest, "status": status}
	}

	for _, raw := range strings.Split(urlsRaw, ",") {
		raw = strings.TrimSpace(raw)
		if raw == "" {
			continue
		}
		results = append(results, checkURL(raw))
	}

	for _, u := range rulepackURLs {
		results = append(results, checkURL(u))
	}

	enc := json.NewEncoder(stdout)
	enc.SetIndent("", "  ")
	if err := enc.Encode(results); err != nil {
		fmt.Fprintf(stderr, "error writing results: %v\n", err)
		return 1
	}
	if hadRulepackError {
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

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if trimmed := strings.TrimSpace(v); trimmed != "" {
			return trimmed
		}
	}
	return ""
}

func sourceHosts(rawURLs []string) []string {
	var hosts []string
	seen := make(map[string]bool)
	for _, rawURL := range rawURLs {
		u, err := url.Parse(rawURL)
		if err != nil || u.Hostname() == "" {
			continue
		}
		host := strings.ToLower(u.Hostname())
		if !seen[host] {
			seen[host] = true
			hosts = append(hosts, host)
		}
	}
	return hosts
}

func splitCommaSeparated(raw string) []string {
	var values []string
	for _, value := range strings.Split(raw, ",") {
		value = strings.TrimSpace(value)
		if value != "" {
			values = append(values, value)
		}
	}
	return values
}

func extractSourceURLsFromRulepack(path string) ([]string, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}

	var urls []string
	for _, line := range strings.Split(string(data), "\n") {
		line = strings.TrimSpace(line)
		line = stripYAMLCommentOutsideQuotes(line)
		line = strings.TrimPrefix(line, "- ")
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "source:") ||
			strings.HasPrefix(line, "url:") ||
			strings.HasPrefix(line, "official_url:") {
			parts := strings.SplitN(line, ":", 2)
			if len(parts) == 2 {
				u := unquoteYAMLString(strings.TrimSpace(parts[1]))
				if strings.HasPrefix(u, "http") {
					urls = append(urls, u)
				}
			}
		}
	}
	return urls, nil
}

func stripYAMLCommentOutsideQuotes(line string) string {
	var quote byte
	escaped := false
	for i := 0; i < len(line); i++ {
		char := line[i]
		if quote != 0 {
			if escaped {
				escaped = false
				continue
			}
			if quote == '"' && char == '\\' {
				escaped = true
				continue
			}
			if char == quote {
				quote = 0
			}
			continue
		}
		if char == '"' || char == '\'' {
			quote = char
		} else if char == '#' && (i == 0 || line[i-1] == ' ' || line[i-1] == '\t') {
			return strings.TrimSpace(line[:i])
		}
	}
	return strings.TrimSpace(line)
}

func unquoteYAMLString(value string) string {
	if len(value) < 2 || value[0] != value[len(value)-1] {
		return value
	}
	if value[0] == '"' {
		if unquoted, err := strconv.Unquote(value); err == nil {
			return unquoted
		}
	}
	if value[0] == '\'' {
		return strings.ReplaceAll(value[1:len(value)-1], "''", "'")
	}
	return value
}