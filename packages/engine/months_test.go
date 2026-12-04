package engine

import "testing"

func TestMonthsBetweenEdgeCases(t *testing.T) {
	cases := []struct {
		expr string
		want int64
	}{
		{`months_between("2024-02-29", "2025-02-28")`, 11},
		{`months_between("2024-02-29", "2025-03-01")`, 12},
		{`months_between("2024-01-31", "2024-03-31")`, 2},
		{`months_between("2024-01-31", "2024-02-29")`, 0},
	}
	for _, tc := range cases {
		ast, err := parseExpr(tc.expr)
		if err != nil {
			t.Fatalf("parse %s: %v", tc.expr, err)
		}
		kv, err := (&evalCtx{env: map[string]any{}}).eval(ast)
		if err != nil || !kv.known || kv.val.(int64) != tc.want {
			t.Fatalf("%s: expected %d, got %+v (err=%v)", tc.expr, tc.want, kv, err)
		}
	}
}
