package main

import (
	"flag"
	"fmt"
	"os"

	"github.com/SynthReaper/Kenri/packages/engine"
	"github.com/SynthReaper/Kenri/packages/engine/rpfile"
)

func main() {
	mutate := flag.Bool("mutate", false, "run boundary mutation tests on parameters")
	flag.Parse()
	target := "./rulepacks"
	if flag.NArg() > 0 {
		target = flag.Arg(0)
	}
	files, err := rpfile.FindRulepacks(target)
	if err != nil {
		fmt.Fprintf(os.Stderr, "rulepack-test: %v\n", err)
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
		for _, tc := range doc.Tests {
			dec, err := engine.Evaluate(&doc.Rulepack, tc.Given, tc.AsOf, engine.Options{})
			if err != nil || string(dec.Outcome) != tc.Expect {
				fmt.Fprintf(os.Stderr, "FAIL %s [%s]: expected %s, got %s (err=%v)\n", f, tc.Name, tc.Expect, dec.Outcome, err)
				failed = true
			}
		}
		if *mutate {
			for pi := range doc.Rulepack.Parameters {
				for vi := range doc.Rulepack.Parameters[pi].Values {
					orig := doc.Rulepack.Parameters[pi].Values[vi].Value
					n, ok := orig.(int64)
					if !ok {
						continue
					}
					for _, delta := range []int64{-1, 1} {
						doc.Rulepack.Parameters[pi].Values[vi].Value = n + delta
						killed := false
						for _, tc := range doc.Tests {
							dec, err := engine.Evaluate(&doc.Rulepack, tc.Given, tc.AsOf, engine.Options{})
							if err != nil || string(dec.Outcome) != tc.Expect {
								killed = true
								break
							}
						}
						if !killed {
							fmt.Fprintf(os.Stderr, "SURVIVED MUTANT %s param=%s (%d -> %d)\n", f, doc.Rulepack.Parameters[pi].ID, n, n+delta)
							failed = true
						}
					}
					doc.Rulepack.Parameters[pi].Values[vi].Value = orig
				}
			}
		}
		fmt.Printf("PASS %s (%d tests, mutate=%v)\n", f, len(doc.Tests), *mutate)
	}
	if failed {
		os.Exit(1)
	}
}
