package rpfile

import (
	"path/filepath"
	"testing"

	"github.com/SynthReaper/Kenri/packages/engine"
)

func TestLoadAndLintExampleRulepack(t *testing.T) {
	p := filepath.Join("..", "..", "..", "rulepacks", "in", "example", "merit-scholarship", "0.2.0.yaml")
	doc, err := Load(p)
	if err != nil {
		t.Fatalf("load failed: %v", err)
	}
	if errs := Lint(doc); len(errs) != 0 {
		t.Fatalf("unexpected lint errors: %v", errs)
	}
	if len(doc.Tests) != 2 {
		t.Fatalf("expected 2 tests, got %d", len(doc.Tests))
	}
	for _, tc := range doc.Tests {
		dec, err := engine.Evaluate(&doc.Rulepack, tc.Given, tc.AsOf, engine.Options{})
		if err != nil {
			t.Fatalf("evaluate %q failed: %v", tc.Name, err)
		}
		if string(dec.Outcome) != tc.Expect {
			t.Fatalf("test %q: expected %s, got %s", tc.Name, tc.Expect, dec.Outcome)
		}
	}
}

func TestLintDetectsUnknownIdentifierAndOverlap(t *testing.T) {
	bad := &Document{
		Rulepack: engine.Rulepack{
			SchemaVersion: 1,
			ID:            "in.example.bad",
			Version:       "0.1.0",
			Effective:     engine.EffectiveInterval{From: "2026-01-01"},
			Inputs:        []engine.InputSpec{{ID: "income", Type: "money"}},
			Criteria:      []engine.Criterion{{ID: "c1", Kind: "require", When: "unknown_var > 0"}},
		},
		Tests: []TestCase{{Name: "t", AsOf: "2026-02-01", Expect: "needs_info"}},
	}
	if errs := Lint(bad); len(errs) == 0 {
		t.Fatal("expected unknown identifier lint error")
	}

	d1 := &Document{Rulepack: engine.Rulepack{ID: "s1", Version: "0.1.0", Effective: engine.EffectiveInterval{From: "2026-01-01"}}}
	d2 := &Document{Rulepack: engine.Rulepack{ID: "s1", Version: "0.2.0", Effective: engine.EffectiveInterval{From: "2026-06-01"}}}
	if errs := LintCorpus([]*Document{d1, d2}); len(errs) == 0 {
		t.Fatal("expected overlapping effective interval error")
	}
}
