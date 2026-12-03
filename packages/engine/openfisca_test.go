package engine

import "testing"

func TestEvaluateOpenFisca(t *testing.T) {
	rp := sampleRulepack()
	req := OpenFiscaRequest{
		Period: "2026-06",
		Person: "applicant",
		Persons: map[string]map[string]map[string]any{
			"applicant": {
				"dob":                  {"2026-06": "2007-01-01"},
				"annual_family_income": {"2026-06": 800000},
				"enrolled":             {"2026-06": true},
			},
		},
	}
	dec, err := EvaluateOpenFisca(rp, req, "2026-06-01")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if dec.Outcome != OutcomeEligible {
		t.Fatalf("expected eligible, got %s", dec.Outcome)
	}
}
