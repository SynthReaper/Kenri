package engine

import (
	"strings"
	"testing"
)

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

func TestEvaluateOpenFiscaHouseholdMapping(t *testing.T) {
	rp := householdRulepack()
	req := OpenFiscaRequest{
		Period:    "2026-06",
		Household: "hh1",
		Households: map[string]map[string]map[string]any{
			"hh1": {
				"members": {
					"2026-06": []map[string]any{
						{"income": 100000, "is_senior": true, "resident": true},
						{"income": 100000, "is_senior": false, "resident": true},
					},
				},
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

func TestEvaluateOpenFiscaUnknownHousehold(t *testing.T) {
	req := OpenFiscaRequest{
		Period:    "2026-06",
		Household: "missing",
		Households: map[string]map[string]map[string]any{
			"hh1": {
				"members": {"2026-06": []map[string]any{}},
			},
		},
	}

	_, err := EvaluateOpenFisca(householdRulepack(), req, "2026-06-01")
	if err == nil || !strings.Contains(err.Error(), "household") {
		t.Fatalf("expected clear unknown household error, got %v", err)
	}
}

func TestEvaluateOpenFiscaNilRulepack(t *testing.T) {
	_, err := EvaluateOpenFisca(nil, OpenFiscaRequest{
		Household: "hh1",
	}, "2026-06-01")
	if err == nil || !strings.Contains(err.Error(), "rulepack") {
		t.Fatalf("expected nil rulepack error, got %v", err)
	}
}

func householdRulepack() *Rulepack {
	return &Rulepack{
		SchemaVersion: 1,
		ID:            "in.example.household-openfisca",
		Version:       "0.1.0",
		Status:        "draft",
		Jurisdiction:  "IN",
		Authority:     "Example Welfare Board",
		Effective:     EffectiveInterval{From: "2026-01-01"},
		Inputs:        []InputSpec{{ID: "members", Type: "list<person>"}},
		Criteria: []Criterion{
			{ID: "min-members", Kind: "require", When: "count(members) >= 2", Source: "notif", Clause: "2(a)"},
		},
	}
}
