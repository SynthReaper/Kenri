package engine

import (
	"math"
	"testing"
)

// Compile must not hash empty bytes when the rulepack cannot be marshaled
// (e.g. a NaN parameter value), which would silently produce a digest that
// does not bind the rulepack contents.
func TestCompileRejectsUnmarshalableRulepack(t *testing.T) {
	rp := &Rulepack{
		ID: "x", Version: "1", Jurisdiction: "IN",
		Effective: EffectiveInterval{From: "2026-01-01"},
		Inputs:    []InputSpec{{ID: "n", Type: "int"}},
		Parameters: []ParameterSpec{{
			ID: "p", Type: "decimal",
			Values: []ParameterValue{{From: "2026-01-01", Value: math.NaN()}},
		}},
		Criteria: []Criterion{{ID: "c", Kind: "require", When: "n > 0", Source: "s", Clause: "1"}},
	}
	c, err := Compile(rp)
	if err == nil {
		t.Fatalf("Compile accepted a rulepack with an unmarshalable NaN parameter; got digest %q, want error", c.digest)
	}
}
