package main

import (
	"fmt"
	"os"

	"github.com/SynthReaper/Kenri/packages/engine"
	"github.com/SynthReaper/Kenri/packages/engine/rpfile"
)

func main() {
	if len(os.Args) > 1 && os.Args[1] == "--freshness" {
		os.Exit(runFreshness(os.Args[2:], os.Stdout, os.Stderr))
	}
	if len(os.Args) < 3 {
		fmt.Fprintln(os.Stderr, "usage: rulepack-diff <old.yaml> <new.yaml>")
		os.Exit(2)
	}
	oldDoc, err := rpfile.Load(os.Args[1])
	if err != nil {
		fmt.Fprintf(os.Stderr, "load old: %v\n", err)
		os.Exit(1)
	}
	newDoc, err := rpfile.Load(os.Args[2])
	if err != nil {
		fmt.Fprintf(os.Stderr, "load new: %v\n", err)
		os.Exit(1)
	}
	gained, lost := 0, 0
	for _, tc := range newDoc.Tests {
		dOld, _ := engine.Evaluate(&oldDoc.Rulepack, tc.Given, tc.AsOf, engine.Options{})
		dNew, _ := engine.Evaluate(&newDoc.Rulepack, tc.Given, tc.AsOf, engine.Options{})
		if dOld.Outcome != dNew.Outcome {
			fmt.Printf("CHANGED [%s]: %s -> %s\n", tc.Name, dOld.Outcome, dNew.Outcome)
			if dNew.Outcome == engine.OutcomeEligible {
				gained++
			} else if dOld.Outcome == engine.OutcomeEligible {
				lost++
			}
		}
	}
	fmt.Printf("rulepack-diff summary: +%d gained, -%d lost\n", gained, lost)
}
