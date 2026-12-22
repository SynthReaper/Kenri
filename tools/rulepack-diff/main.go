package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/SynthReaper/Kenri/packages/engine/rpfile"
)

const usage = "usage: rulepack-diff [--format text|json|markdown] [--fail-on-lost] <old.yaml> <new.yaml>"

func main() {
	if len(os.Args) > 1 && os.Args[1] == "--freshness" {
		os.Exit(runFreshness(os.Args[2:], os.Stdout, os.Stderr))
	}
	os.Exit(runDiff(os.Args[1:], os.Stdout, os.Stderr))
}

// runDiff compares two rulepack files. Exit codes: 0 success, 1 load,
// evaluation, or output error (or lost eligibility with --fail-on-lost),
// 2 invalid arguments.
func runDiff(args []string, stdout, stderr io.Writer) int {
	fs := flag.NewFlagSet("rulepack-diff", flag.ContinueOnError)
	fs.SetOutput(stderr)
	fs.Usage = func() { fmt.Fprintln(stderr, usage) }
	format := fs.String("format", "text", "Output format: text, json, or markdown")
	failOnLost := fs.Bool("fail-on-lost", false, "Exit with code 1 if any test loses eligibility")
	if err := fs.Parse(args); err != nil {
		if err == flag.ErrHelp {
			return 0
		}
		return 2
	}
	switch *format {
	case "text", "json", "markdown":
	default:
		fmt.Fprintf(stderr, "rulepack-diff: unsupported --format %q (want text, json, or markdown)\n", *format)
		return 2
	}
	if fs.NArg() != 2 {
		fmt.Fprintln(stderr, usage)
		return 2
	}
	oldPath, newPath := fs.Arg(0), fs.Arg(1)
	oldDoc, err := rpfile.Load(oldPath)
	if err != nil {
		fmt.Fprintf(stderr, "load old: %v\n", err)
		return 1
	}
	newDoc, err := rpfile.Load(newPath)
	if err != nil {
		fmt.Fprintf(stderr, "load new: %v\n", err)
		return 1
	}
	report, diffErr := diffDocuments(oldDoc, newDoc)
	if err := writeReport(stdout, report, oldPath, newPath, *format, diffErr); err != nil {
		fmt.Fprintf(stderr, "rulepack-diff: write output: %v\n", err)
		return 1
	}
	if diffErr != nil {
		fmt.Fprintf(stderr, "rulepack-diff: %v\n", diffErr)
		return 1
	}
	if *failOnLost && report.Lost > 0 {
		fmt.Fprintf(stderr, "rulepack-diff: --fail-on-lost: %d test(s) lost eligibility\n", report.Lost)
		return 1
	}
	return 0
}

func summaryLine(r Report) string {
	return fmt.Sprintf("rulepack-diff summary: +%d gained, -%d lost, %d changed, %d tests added, %d removed, %d renamed",
		r.Gained, r.Lost, r.Changed,
		r.AddedTests, r.RemovedTests, r.RenamedTests)
}

func writeReport(w io.Writer, r Report, oldPath, newPath, format string, diffErr error) error {
	switch format {
	case "json":
		return writeJSON(w, r, oldPath, newPath, diffErr)
	case "markdown":
		return writeMarkdown(w, r, oldPath, newPath, diffErr)
	}
	for _, line := range r.Lines {
		fmt.Fprintln(w, line)
	}
	if diffErr != nil {
		// Partial text output is printed, but no summary, as before.
		return nil
	}
	_, err := fmt.Fprintln(w, summaryLine(r))
	return err
}

type jsonSummary struct {
	Gained       int `json:"gained"`
	Lost         int `json:"lost"`
	Changed      int `json:"changed"`
	AddedTests   int `json:"tests_added"`
	RemovedTests int `json:"tests_removed"`
	RenamedTests int `json:"tests_renamed"`
}

type jsonReport struct {
	Old        string      `json:"old"`
	New        string      `json:"new"`
	Structural []string    `json:"structural"`
	Tests      []TestDiff  `json:"tests"`
	Summary    jsonSummary `json:"summary"`
	Error      string      `json:"error,omitempty"`
}

func structuralOf(r Report) []string {
	// Structural lines precede all test lines; test lines start with a
	// status keyword or are indented detail lines.
	out := []string{}
	for _, line := range r.Lines {
		if isTestLine(line) {
			break
		}
		out = append(out, line)
	}
	return out
}

func isTestLine(line string) bool {
	for _, p := range []string{"CHANGED [", "ADDED TEST [", "REMOVED TEST [", "RENAMED TEST [", "  "} {
		if strings.HasPrefix(line, p) {
			return true
		}
	}
	return false
}

func writeJSON(w io.Writer, r Report, oldPath, newPath string, diffErr error) error {
	tests := r.Tests
	if tests == nil {
		tests = []TestDiff{}
	}
	out := jsonReport{
		Old: oldPath, New: newPath,
		Structural: structuralOf(r),
		Tests:      tests,
		Summary:    jsonSummary{r.Gained, r.Lost, r.Changed, r.AddedTests, r.RemovedTests, r.RenamedTests},
	}
	if diffErr != nil {
		out.Error = diffErr.Error()
	}
	enc := json.NewEncoder(w)
	enc.SetIndent("", "  ")
	enc.SetEscapeHTML(false)
	return enc.Encode(out)
}

var mdEscaper = strings.NewReplacer("|", `\|`, "`", "'")

func mdEscape(s string) string { return mdEscaper.Replace(s) }

func writeMarkdown(w io.Writer, r Report, oldPath, newPath string, diffErr error) error {
	var b strings.Builder
	fmt.Fprintf(&b, "## Rulepack diff: `%s` -> `%s`\n\n", mdEscape(oldPath), mdEscape(newPath))
	structural := structuralOf(r)
	b.WriteString("### Structure\n\n")
	if len(structural) == 0 {
		b.WriteString("No structural changes.\n")
	}
	for _, line := range structural {
		fmt.Fprintf(&b, "- %s\n", mdEscape(line))
	}
	b.WriteString("\n### Tests\n\n")
	b.WriteString("| Test | Status | Old outcome | New outcome | Details |\n| --- | --- | --- | --- | --- |\n")
	rows := 0
	for _, t := range r.Tests {
		if t.Status == "unchanged" {
			continue
		}
		rows++
		name := mdEscape(t.Name)
		if t.RenamedFrom != "" {
			name = mdEscape(t.RenamedFrom) + " -> " + name
		}
		var details []string
		if !t.OutcomeChanged && len(t.Criteria)+boolLen(t.MissingInputs) > 0 {
			details = append(details, "outcome unchanged")
		}
		for _, c := range t.Criteria {
			details = append(details, fmt.Sprintf("criterion `%s`: %s -> %s", mdEscape(c.ID), c.Old, c.New))
		}
		if m := t.MissingInputs; m != nil {
			details = append(details, fmt.Sprintf("missing_inputs %s -> %s", formatSet(m.Old), formatSet(m.New)))
		}
		fmt.Fprintf(&b, "| %s | %s | %s | %s | %s |\n", name, t.Status, t.OldOutcome, t.NewOutcome, strings.Join(details, "; "))
	}
	if rows == 0 {
		b.WriteString("| - | unchanged | - | - | No test changes. |\n")
	}
	fmt.Fprintf(&b, "\n**Summary:** +%d gained, -%d lost, %d changed, %d tests added, %d removed, %d renamed\n",
		r.Gained, r.Lost, r.Changed, r.AddedTests, r.RemovedTests, r.RenamedTests)
	if diffErr != nil {
		fmt.Fprintf(&b, "\n**Error:** %s\n", mdEscape(diffErr.Error()))
	}
	_, err := io.WriteString(w, b.String())
	return err
}

func boolLen(m *MissingInputsChange) int {
	if m == nil {
		return 0
	}
	return 1
}
