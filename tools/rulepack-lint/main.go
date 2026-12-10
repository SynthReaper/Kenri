package main

import (
	"fmt"
	"os"

	"github.com/SynthReaper/Kenri/packages/engine/rpfile"
)

func main() {
	target := "./rulepacks"
	if len(os.Args) > 1 {
		target = os.Args[1]
	}
	files, err := rpfile.FindRulepacks(target)
	if err != nil {
		fmt.Fprintf(os.Stderr, "rulepack-lint: %v\n", err)
		os.Exit(1)
	}
	failed := false
	var docs []*rpfile.Document
	for _, f := range files {
		doc, err := rpfile.Load(f)
		if err != nil {
			fmt.Fprintf(os.Stderr, "FAIL %s: %v\n", f, err)
			failed = true
			continue
		}
		docs = append(docs, doc)
		if errs := rpfile.Lint(doc); len(errs) > 0 {
			for _, e := range errs {
				fmt.Fprintf(os.Stderr, "FAIL %s: %s\n", f, e)
			}
			failed = true
			continue
		}
		fmt.Printf("OK   %s (%s@%s)\n", f, doc.Rulepack.ID, doc.Rulepack.Version)
	}
	for _, e := range rpfile.LintCorpus(docs) {
		fmt.Fprintf(os.Stderr, "FAIL corpus: %s\n", e)
		failed = true
	}
	if failed {
		os.Exit(1)
	}
}
