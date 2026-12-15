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

func run(args []string, stdout, stderr io.Writer) int {
	flags := flag.NewFlagSet("monitor", flag.ContinueOnError)
	flags.SetOutput(stderr)
	urls := flags.String("urls", "", "comma-separated URLs to check")
	rulepacks := flags.String("rulepacks", "", "comma-separated rulepack paths")
	allowedHosts := flags.String(
		"allowed-hosts",
		"",
		"comma-separated fetcher host allowlist",
	)
	if err := flags.Parse(args); err != nil {
		return 2
	}

	rulepackPaths := splitCommaSeparated(*rulepacks)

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

	allowedHostValues := splitCommaSeparated(*allowedHosts)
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

	for _, raw := range strings.Split(*urls, ",") {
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
