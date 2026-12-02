package engine

import "testing"

func sampleRulepack() *Rulepack {
	return &Rulepack{
		SchemaVersion: 1,
		ID:            "in.example.merit-scholarship",
		Version:       "0.2.0",
		Status:        "draft",
		Jurisdiction:  "IN",
		Authority:     "Example Education Board (synthetic)",
		Effective:     EffectiveInterval{From: "2026-04-01"},
		Inputs: []InputSpec{
			{ID: "dob", Type: "date", Mutable: false},
			{ID: "annual_family_income", Type: "money", Mutable: true},
			{ID: "enrolled", Type: "bool", Mutable: true},
		},
		Parameters: []ParameterSpec{
			{
				ID:     "income_cap",
				Type:   "money",
				Values: []ParameterValue{{From: "2026-04-01", Value: 800000}},
				Source: "notif",
				Clause: "4(b)",
			},
		},
		Derived: []DerivedSpec{
			{ID: "age", Expr: "years_between(dob, as_of)"},
		},
		Criteria: []Criterion{
			{ID: "income-cap", Kind: "exclude", When: "annual_family_income > income_cap", Source: "notif", Clause: "4(b)", ReasonKey: "r.income_above_cap"},
			{ID: "age-min", Kind: "require", When: "age >= 17", Source: "notif", Clause: "3(a)", ReasonKey: "r.age_below_min"},
			{ID: "enrolled", Kind: "require", When: "enrolled", Source: "notif", Clause: "3(c)", ReasonKey: "r.not_enrolled"},
			{ID: "enrolment-certificate", Kind: "verify", TextKey: "v.enrolment_certificate", Source: "notif", Clause: "5(a)"},
		},
	}
}

func TestEvaluateOutcomesAndDeterminism(t *testing.T) {
	rp := sampleRulepack()

	d1, err := Evaluate(rp, Inputs{"dob": "2007-01-01", "annual_family_income": 800000, "enrolled": true}, "2026-06-01", Options{})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if d1.Outcome != OutcomeEligible {
		t.Fatalf("expected eligible, got %s", d1.Outcome)
	}

	// Byte-identical determinism check (Invariant I1)
	d2, _ := Evaluate(rp, Inputs{"enrolled": true, "annual_family_income": 800000, "dob": "2007-01-01"}, "2026-06-01", Options{})
	if d1.DecisionDigest != d2.DecisionDigest {
		t.Fatalf("decision digest not deterministic: %s vs %s", d1.DecisionDigest, d2.DecisionDigest)
	}

	// Over income cap -> ineligible + counterfactual hints only on mutable inputs
	dOver, _ := Evaluate(rp, Inputs{"dob": "2007-01-01", "annual_family_income": 800001, "enrolled": true}, "2026-06-01", Options{IncludeHints: true})
	if dOver.Outcome != OutcomeIneligible {
		t.Fatalf("expected ineligible, got %s", dOver.Outcome)
	}
	if len(dOver.Hints) != 1 || dOver.Hints[0].Field != "annual_family_income" {
		t.Fatalf("expected hint for annual_family_income, got %+v", dOver.Hints)
	}

	// K3 short-circuit: missing dob & enrolled, but income is over cap -> definite ineligible!
	dDefiniteFail, _ := Evaluate(rp, Inputs{"annual_family_income": 900000}, "2026-06-01", Options{})
	if dDefiniteFail.Outcome != OutcomeIneligible {
		t.Fatalf("K3 failure must stay ineligible even with missing inputs, got %s", dDefiniteFail.Outcome)
	}

	// Missing enrolled -> needs_info with minimal missing_inputs
	dMissing, _ := Evaluate(rp, Inputs{"dob": "2007-01-01", "annual_family_income": 500000}, "2026-06-01", Options{})
	if dMissing.Outcome != OutcomeNeedsInfo || len(dMissing.MissingInputs) != 1 || dMissing.MissingInputs[0] != "enrolled" {
		t.Fatalf("expected needs_info for [enrolled], got %s %v", dMissing.Outcome, dMissing.MissingInputs)
	}

	// Age < 17 -> ineligible
	dYoung, _ := Evaluate(rp, Inputs{"dob": "2012-01-01", "annual_family_income": 500000, "enrolled": true}, "2026-06-01", Options{})
	if dYoung.Outcome != OutcomeIneligible {
		t.Fatalf("expected ineligible for age < 17, got %s", dYoung.Outcome)
	}

	// Before effective date -> not_in_force
	dEarly, _ := Evaluate(rp, Inputs{"dob": "2007-01-01", "annual_family_income": 500000, "enrolled": true}, "2026-03-31", Options{})
	if dEarly.Outcome != OutcomeNotInForce {
		t.Fatalf("expected not_in_force, got %s", dEarly.Outcome)
	}
}
