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
