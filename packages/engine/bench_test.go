package engine

import "testing"

func BenchmarkParseExpr(b *testing.B) {
	for i := 0; i < b.N; i++ {
		if _, err := parseExpr("annual_family_income > income_cap and age >= 17 and enrolled"); err != nil {
			b.Fatal(err)
		}
	}
}

func BenchmarkEvaluate(b *testing.B) {
	rp := sampleRulepack()
	in := Inputs{"dob": "2007-01-01", "annual_family_income": 800000, "enrolled": true}
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := Evaluate(rp, in, "2026-06-01", Options{}); err != nil {
			b.Fatal(err)
		}
	}
}

func BenchmarkSimulateTenYearDaily(b *testing.B) {
	rp := sunsetRulepack("2026-06-30")
	in := Inputs{"income": 900}
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := Simulate(rp, in, "2026-01-01", "2035-12-31", "1d"); err != nil {
			b.Fatal(err)
		}
	}
}
