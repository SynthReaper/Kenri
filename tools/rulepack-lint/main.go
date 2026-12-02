package main

import (
	"fmt"
	"os"

	"github.com/SynthReaper/Kenri/tools/internal/rpfile"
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
	for _, f := range files {
		doc, err := rpfile.Load(f)
		if err != nil {
			fmt.Fprintf(os.Stderr, "FAIL %s: %v\n", f, err)
			failed = true
			continue
		}
		if errs := rpfile.Lint(doc); len(errs) > 0 {
			for _, e := range errs {
				fmt.Fprintf(os.Stderr, "FAIL %s: %s\n", f, e)
			}
			failed = true
			continue
		}
		fmt.Printf("OK   %s (%s@%s)\n", f, doc.Rulepack.ID, doc.Rulepack.Version)
	}
	if failed {
		os.Exit(1)
	}
}
