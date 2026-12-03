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
