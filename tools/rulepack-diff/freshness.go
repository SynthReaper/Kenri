package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"sort"
	"strings"
	"time"

	"github.com/SynthReaper/Kenri/apps/monitor"
	"github.com/SynthReaper/Kenri/packages/engine/rpfile"
)

func runFreshness(
	args []string,
	stdout io.Writer,
	stderr io.Writer,
) int {
	fs := flag.NewFlagSet("freshness", flag.ContinueOnError)
	fs.SetOutput(stderr)

	asOf := fs.String(
		"as-of",
		time.Now().UTC().Format(time.DateOnly),
		"Evaluation date (YYYY-MM-DD)",
	)

	live := fs.Bool(
		"live",
		false,
		"Enable live upstream source checks",
	)

	allowedHosts := fs.String(
		"allowed-hosts",
		"",
		"Comma-separated trusted source hosts",
	)

	if err := fs.Parse(args); err != nil {
		if err == flag.ErrHelp {
			return 0
		}
		return 2
	}

	if fs.NArg() != 1 {
		fmt.Fprintln(stderr,
			"usage: rulepack-diff --freshness [options] <rulepacks-dir>")
		return 2
	}

	now, err := time.Parse(time.DateOnly, *asOf)
	if err != nil {
		fmt.Fprintf(stderr, "invalid as-of date: %v\n", err)
		return 2
	}

	var fetcher monitor.DigestFetcher

	if *live {
		var hosts []string

		for _, host := range strings.Split(*allowedHosts, ",") {
			host = strings.TrimSpace(host)
			if host != "" {
				hosts = append(hosts, host)
			}
		}

		if len(hosts) == 0 {
			fmt.Fprintln(stderr,
				"live checks require an explicit host allowlist")
			return 2
		}

		fetcher = monitor.NewFetcher(hosts)
	}

	return checkFreshness(
		context.Background(),
		fs.Arg(0),
		now,
		fetcher,
		stdout,
		stderr,
	)
}

func checkFreshness(
	ctx context.Context,
	root string,
	now time.Time,
	fetcher monitor.DigestFetcher,
	stdout io.Writer,
	stderr io.Writer,
) int {

	files, err := rpfile.FindRulepacks(root)

	if err != nil {
		fmt.Fprintf(stderr, "find rulepacks: %v\n", err)
		return 1
	}

	if len(files) == 0 {
		fmt.Fprintln(stderr, "no rulepacks found")
		return 1
	}

	sort.Strings(files)

	reviewAlerts := 0
	sourceAlerts := 0
	failures := 0

	for _, path := range files {
		doc, err := rpfile.Load(path)

		if err != nil {
			fmt.Fprintf(stderr, "load %s: %v\n", path, err)
			failures++
			continue
		}

		label := fmt.Sprintf(
			"%s@%s",
			doc.Rulepack.ID,
			doc.Rulepack.Version,
		)

		deadline := doc.ReviewDeadline()

		if deadline == "" {
			fmt.Fprintf(
				stdout,
				"REVIEW [%s]: missing deadline\n",
				label,
			)
			reviewAlerts++
		} else {
			alert, err := monitor.CheckReviewDeadline(
				deadline,
				now,
			)

			if err != nil {
				fmt.Fprintf(stderr,
					"REVIEW ERROR [%s]: %v\n",
					label, err)
				failures++
			} else if alert.NeedsReview() {
				fmt.Fprintf(
					stdout,
					"REVIEW [%s]: %s review_by=%s days_remaining=%d\n",
					label,
					alert.Status,
					alert.ReviewBy,
					alert.DaysRemaining,
				)
				reviewAlerts++
			}
		}

		// Offline checks never make HTTP requests.
		if fetcher == nil {
			continue
		}

		for _, source := range doc.Sources {
			alert, err := monitor.CheckSourceDiff(
				ctx,
				fetcher,
				source.URL,
				source.SnapshotSHA256,
			)

			if err != nil {
				fmt.Fprintf(
					stderr,
					"SOURCE ERROR [%s/%s]: %v\n",
					label,
					source.ID,
					err,
				)
				failures++
				continue
			}

			if alert.NeedsReview() {
				fmt.Fprintf(
					stdout,
					"SOURCE [%s/%s]: %s url=%s previous=%s current=%s\n",
					label,
					source.ID,
					alert.Status,
					alert.URL,
					alert.PreviousDigest,
					alert.CurrentDigest,
				)
				sourceAlerts++
			}
		}
	}

	fmt.Fprintf(
		stdout,
		"freshness summary: rulepacks=%d review_alerts=%d source_alerts=%d errors=%d\n",
		len(files),
		reviewAlerts,
		sourceAlerts,
		failures,
	)

	if failures > 0 {
		return 1
	}

	return 0
}
