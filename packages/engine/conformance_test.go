package engine

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

type conformanceFile struct {
	Version  string    `json:"version"`
	Rulepack *Rulepack `json:"rulepack"`
	Vectors  []struct {
		Name                   string   `json:"name"`
		SchemeID               string   `json:"scheme_id"`
		AsOf                   string   `json:"as_of"`
		Inputs                 Inputs   `json:"inputs"`
		ExpectedOutcome        string   `json:"expected_outcome"`
		ExpectedMissingInputs  []string `json:"expected_missing_inputs"`
		ExpectedRulepackDigest string   `json:"expected_rulepack_digest"`
		ExpectedDecisionDigest string   `json:"expected_decision_digest"`
	} `json:"vectors"`
}

func TestConformanceV0Basic(t *testing.T) {
	path := filepath.Join(
		"..", "..", "spec", "conformance", "v0-basic.json",
	)

	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read conformance vectors: %v", err)
	}

	var cf conformanceFile

	if err := json.Unmarshal(raw, &cf); err != nil {
		t.Fatalf("parse conformance vectors: %v", err)
	}

	if cf.Rulepack == nil {
		t.Fatal("missing shared rulepack")
	}

	if len(cf.Vectors) == 0 {
		t.Fatal("no conformance vectors found")
	}

	for _, v := range cf.Vectors {
		t.Run(v.Name, func(t *testing.T) {
			if v.SchemeID != cf.Rulepack.ID {
				t.Fatalf("scheme ID mismatch: %s", v.SchemeID)
			}

			if v.ExpectedMissingInputs == nil {
				t.Fatal("missing expected_missing_inputs")
			}

			if v.ExpectedRulepackDigest == "" ||
				v.ExpectedDecisionDigest == "" {
				t.Fatal("missing expected digest")
			}

			dec, err := Evaluate(
				cf.Rulepack,
				v.Inputs,
				v.AsOf,
				Options{},
			)

			if err != nil {
				t.Fatalf("evaluate failed: %v", err)
			}

			if string(dec.Outcome) != v.ExpectedOutcome {
				t.Errorf(
					"outcome: expected %s, got %s",
					v.ExpectedOutcome,
					dec.Outcome,
				)
			}

			if !reflect.DeepEqual(
				dec.MissingInputs,
				v.ExpectedMissingInputs,
			) {
				t.Errorf(
					"missing_inputs: expected %#v, got %#v",
					v.ExpectedMissingInputs,
					dec.MissingInputs,
				)
			}

			if dec.RulepackDigest != v.ExpectedRulepackDigest {
				t.Errorf(
					"rulepack_digest: expected %s, got %s",
					v.ExpectedRulepackDigest,
					dec.RulepackDigest,
				)
			}

			if dec.DecisionDigest != v.ExpectedDecisionDigest {
				t.Errorf(
					"decision_digest: expected %s, got %s",
					v.ExpectedDecisionDigest,
					dec.DecisionDigest,
				)
			}
		})
	}
}
