package engine

import "testing"

func FuzzParseExpr(f *testing.F) {
	seeds := []string{
		"annual_family_income > income_cap",
		"age >= 17 and enrolled",
		"not (a == 1 or b in [1, 2, 3])",
		"years_between(dob, as_of) >= 18",
		"(((",
		"",
	}
	for _, s := range seeds {
		f.Add(s)
	}
	f.Fuzz(func(t *testing.T, src string) {
		ast, err := parseExpr(src)
		if err == nil && ast != nil {
			ctx := &evalCtx{env: map[string]any{"as_of": "2026-06-01"}}
			_, _ = ctx.eval(ast)
		}
	})
}

func FuzzEvaluate(f *testing.F) {
	f.Add(int64(800000), true, "2026-06-01")
	f.Add(int64(-1), false, "2026-03-31")
	f.Fuzz(func(t *testing.T, income int64, enrolled bool, asOf string) {
		rp := sampleRulepack()
		_, _ = Evaluate(rp, Inputs{
			"dob":                  "2007-01-01",
			"annual_family_income": income,
			"enrolled":             enrolled,
		}, asOf, Options{IncludeHints: true})
	})
}
