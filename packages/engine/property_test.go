package engine

import (
	"testing"
	"testing/quick"
)

func TestMoneyCurrencyMismatch(t *testing.T) {
	if _, err := CompareMoney(Money{Amount: 100, Currency: "INR"}, Money{Amount: 100, Currency: "USD"}); err == nil {
		t.Fatal("expected currency mismatch error")
	}
	cmp, err := CompareMoney(Money{Amount: 500, Currency: "INR"}, Money{Amount: 800, Currency: "INR"})
	if err != nil || cmp >= 0 {
		t.Fatalf("expected < 0 without error, got cmp=%d err=%v", cmp, err)
	}
}

func TestDeterminismProperty(t *testing.T) {
	rp := sampleRulepack()
	fn := func(income int64, enrolled bool) bool {
		inA := Inputs{"dob": "2007-01-01", "annual_family_income": income, "enrolled": enrolled}
		inB := Inputs{"enrolled": enrolled, "annual_family_income": income, "dob": "2007-01-01"}
		d1, err1 := Evaluate(rp, inA, "2026-06-01", Options{IncludeHints: true})
		d2, err2 := Evaluate(rp, inB, "2026-06-01", Options{IncludeHints: true})
		return err1 == nil && err2 == nil && d1.DecisionDigest == d2.DecisionDigest && d1.Outcome == d2.Outcome
	}
	if err := quick.Check(fn, nil); err != nil {
		t.Fatal(err)
	}
}

func TestMonotonicityProperty(t *testing.T) {
	rp := sampleRulepack()
	fn := func(income int64, enrolled bool) bool {
		partial := Inputs{"annual_family_income": income}
		full := Inputs{"dob": "2007-01-01", "annual_family_income": income, "enrolled": enrolled}
		d1, _ := Evaluate(rp, partial, "2026-06-01", Options{})
		d2, _ := Evaluate(rp, full, "2026-06-01", Options{})
		if d1.Outcome == OutcomeIneligible && d2.Outcome == OutcomeEligible {
			return false
		}
		if d1.Outcome == OutcomeEligible && d2.Outcome == OutcomeIneligible {
			return false
		}
		return true
	}
	if err := quick.Check(fn, nil); err != nil {
		t.Fatal(err)
	}
}

func TestCriterionOrderIndependence(t *testing.T) {
	rp1 := sampleRulepack()
	rp2 := sampleRulepack()
	// Reverse criteria order in rp2.
	for i, j := 0, len(rp2.Criteria)-1; i < j; i, j = i+1, j-1 {
		rp2.Criteria[i], rp2.Criteria[j] = rp2.Criteria[j], rp2.Criteria[i]
	}
	in := Inputs{"dob": "2007-01-01", "annual_family_income": 800001, "enrolled": true}
	d1, _ := Evaluate(rp1, in, "2026-06-01", Options{})
	d2, _ := Evaluate(rp2, in, "2026-06-01", Options{})
	if d1.Outcome != d2.Outcome {
		t.Fatalf("criterion order changed outcome: %s vs %s", d1.Outcome, d2.Outcome)
	}
}
