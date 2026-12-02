package engine

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

type conformanceFile struct {
	Version string `json:"version"`
	Vectors []struct {
		Name            string `json:"name"`
		SchemeID        string `json:"scheme_id"`
		AsOf            string `json:"as_of"`
		Inputs          Inputs `json:"inputs"`
		ExpectedOutcome string `json:"expected_outcome"`
	} `json:"vectors"`
}

func TestConformanceV0Basic(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "spec", "conformance", "v0-basic.json"))
	if err != nil {
		t.Fatalf("read conformance vectors: %v", err)
	}
	var cf conformanceFile
	if err := json.Unmarshal(raw, &cf); err != nil {
		t.Fatalf("parse conformance vectors: %v", err)
	}
	rp := sampleRulepack()
	for _, v := range cf.Vectors {
		t.Run(v.Name, func(t *testing.T) {
			dec, err := Evaluate(rp, v.Inputs, v.AsOf, Options{})
			if err != nil {
				t.Fatalf("evaluate failed: %v", err)
			}
			if string(dec.Outcome) != v.ExpectedOutcome {
				t.Fatalf("expected %s, got %s", v.ExpectedOutcome, dec.Outcome)
			}
		})
	}
}
