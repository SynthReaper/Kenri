package engine

import "testing"

func TestHouseholdAggregatesAndK3(t *testing.T) {
	rp := &Rulepack{
		SchemaVersion: 1,
		ID:            "in.example.household-grant",
		Version:       "0.1.0",
		Status:        "draft",
		Jurisdiction:  "IN",
		Authority:     "Example Welfare Board",
		Effective:     EffectiveInterval{From: "2026-01-01"},
		Inputs: []InputSpec{
			{ID: "members", Type: "list<person>"},
		},
		Criteria: []Criterion{
			{ID: "min-members", Kind: "require", When: "count(members) >= 2", Source: "notif", Clause: "2(a)"},
			{ID: "income-sum", Kind: "exclude", When: `sum(members, "income") > 500000`, Source: "notif", Clause: "2(b)"},
			{ID: "has-senior", Kind: "require", When: `any(members, "is_senior")`, Source: "notif", Clause: "2(c)"},
			{ID: "all-resident", Kind: "require", When: `all(members, "resident")`, Source: "notif", Clause: "2(d)"},
		},
	}

	// 1. Eligible household
	d1, err := Evaluate(rp, Inputs{
		"members": []map[string]any{
			{"income": 200000, "is_senior": true, "resident": true},
			{"income": 250000, "is_senior": false, "resident": true},
		},
	}, "2026-06-01", Options{})
	if err != nil || d1.Outcome != OutcomeEligible {
		t.Fatalf("expected eligible, got %s (err=%v)", d1.Outcome, err)
	}

	// 2. K3 short-circuit: any(is_senior) is True even when second member is missing is_senior;
	// all(resident) is False even when first member is missing resident.
	d2, err := Evaluate(rp, Inputs{
		"members": []map[string]any{
			{"income": 100000, "is_senior": true},
			{"income": 100000, "resident": false},
		},
	}, "2026-06-01", Options{})
	if err != nil || d2.Outcome != OutcomeIneligible {
		t.Fatalf("expected ineligible via K3 all(resident)=false, got %s (err=%v)", d2.Outcome, err)
	}
}
