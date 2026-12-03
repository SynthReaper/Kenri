package engine

import (
	"fmt"
	"testing"
)

func TestMonthsBetweenLeapYearAndMonthEndEdgeCases(t *testing.T) {
	cases := []struct {
		name string
		d1   string
		d2   string
		want int64
	}{
		{"leap_day_to_non_leap_feb28", "2024-02-29", "2025-02-28", 11},
		{"leap_day_to_non_leap_mar01", "2024-02-29", "2025-03-01", 12},
		{"leap_day_to_next_leap_day", "2024-02-29", "2028-02-29", 48},
		{"jan31_to_feb28_non_leap", "2025-01-31", "2025-02-28", 0},
		{"jan31_to_feb29_leap", "2024-01-31", "2024-02-29", 0},
		{"jan31_to_mar31", "2026-01-31", "2026-03-31", 2},
		{"jan31_to_apr30", "2026-01-31", "2026-04-30", 2},
		{"apr30_to_may31", "2026-04-30", "2026-05-31", 1},
		{"same_day", "2024-02-29", "2024-02-29", 0},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rp := &Rulepack{
				SchemaVersion: 1,
				ID:            "test.months_between",
				Version:       "0.1.0",
				Status:        "draft",
				Jurisdiction:  "IN",
				Authority:     "Test",
				Effective:     EffectiveInterval{From: "2020-01-01"},
				Inputs: []InputSpec{
					{ID: "start_date", Type: "date"},
					{ID: "end_date", Type: "date"},
				},
				Derived: []DerivedSpec{
					{ID: "elapsed", Expr: "months_between(start_date, end_date)"},
				},
				Criteria: []Criterion{
					{ID: "exact-months", Kind: "require", When: fmt.Sprintf("elapsed == %d", tc.want)},
				},
			}
			d, err := Evaluate(rp, Inputs{"start_date": tc.d1, "end_date": tc.d2}, "2026-06-01", Options{})
			if err != nil {
				t.Fatalf("Evaluate error: %v", err)
			}
			if d.Outcome != OutcomeEligible {
				t.Fatalf("months_between(%q, %q) != %d (outcome=%s)", tc.d1, tc.d2, tc.want, d.Outcome)
			}
		})
	}
}
