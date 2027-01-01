package engine

import (
	"strings"
	"testing"
)

// Malformed identifiers (leading, trailing or consecutive dots) must be syntax
// errors, not identifiers that silently resolve to unknown.
func TestTokenizeRejectsMalformedIdentifiers(t *testing.T) {
	for _, src := range []string{"foo.", "foo..bar", "household..income", "a.b..c", "income.", "sum..(income)", "true."} {
		if _, err := tokenize(src); err == nil {
			t.Errorf("tokenize(%q) accepted a malformed identifier", src)
		} else if !strings.Contains(err.Error(), "malformed identifier") {
			t.Errorf("tokenize(%q) error = %v, want a malformed identifier error", src, err)
		}
	}
}

// Valid dotted identifiers are part of the DSL and must keep working.
func TestTokenizeKeepsValidDottedIdentifiers(t *testing.T) {
	toks, err := tokenize("household.income <= applicant.age")
	if err != nil {
		t.Fatalf("tokenize rejected a valid dotted identifier: %v", err)
	}
	var idents []string
	for _, tok := range toks {
		if tok.kind == tokIdent {
			idents = append(idents, tok.val)
		}
	}
	want := []string{"household.income", "applicant.age"}
	if len(idents) != len(want) {
		t.Fatalf("identifiers = %v, want %v", idents, want)
	}
	for i := range want {
		if idents[i] != want[i] {
			t.Fatalf("identifiers = %v, want %v", idents, want)
		}
	}
}

// Overreach guards: decimals and quoted strings carry dots that are not
// identifier dots, and a leading dot on a name is still the parser's own
// clear error rather than a new one.
func TestTokenizeKeepsDotsThatAreNotIdentifierDots(t *testing.T) {
	for _, src := range []string{".5", "1.25", "income > 1.5", "label == 'foo..bar'", "a.b.c"} {
		if _, err := tokenize(src); err != nil {
			t.Errorf("tokenize(%q) rejected a valid expression: %v", src, err)
		}
	}
	if _, err := tokenize(".foo"); err == nil {
		t.Fatal("tokenize accepted a leading-dot identifier")
	}
	// The numeric lexer owns this one; pinned so a later identifier change
	// cannot quietly turn "1." into a name.
	if _, err := tokenize("income > 1."); err == nil {
		t.Fatal("tokenize accepted a trailing decimal point")
	}
}

// A valid but undeclared dotted name must still evaluate to needs_info, not to
// a syntax error: the fix rejects stray dots, not dotted names.
func TestEvaluateKeepsUndeclaredDottedNameUnknown(t *testing.T) {
	rp := sampleRulepack()
	rp.Criteria[0].When = "household.income > income_cap"

	dec, err := Evaluate(rp, Inputs{"dob": "2007-01-01", "annual_family_income": 900000, "enrolled": true}, "2026-06-01", Options{})
	if err != nil {
		t.Fatalf("Evaluate rejected a valid dotted name: %v", err)
	}
	if dec.Outcome != OutcomeNeedsInfo {
		t.Fatalf("outcome = %q, want %q", dec.Outcome, OutcomeNeedsInfo)
	}
	found := false
	for _, m := range dec.MissingInputs {
		if m == "household.income" {
			found = true
		}
	}
	if !found {
		t.Fatalf("missing inputs = %v, want household.income", dec.MissingInputs)
	}
}

// The parser's own messages quote the whole token the author wrote, so a lint
// line that echoes them cannot show a truncated spelling.
func TestParserQuotesWholeMalformedToken(t *testing.T) {
	cases := []struct{ src, want string }{
		{".5.income > 1", `malformed numeric literal near ".5.income"`},
		{".income > 1", `unexpected character '.' in ".income"`},
		{"1abc > 1", `malformed numeric literal near "1abc"`},
	}
	for _, tc := range cases {
		_, err := parseExpr(tc.src)
		if err == nil {
			t.Errorf("parseExpr(%q) accepted a malformed token", tc.src)
			continue
		}
		if !strings.Contains(err.Error(), tc.want) {
			t.Errorf("parseExpr(%q) error = %v, want it to contain %q", tc.src, err, tc.want)
		}
	}
}

func TestParseExprRejectsMalformedIdentifier(t *testing.T) {
	if _, err := parseExpr("income. > 100"); err == nil {
		t.Fatal("parseExpr accepted a trailing-dot identifier")
	}
}

// The silent path: a criterion carrying a malformed identifier used to compile
// and evaluate to needs_info with a phantom missing input. It must fail instead.
// The malformed name sits inside an argument list, and the old lexer accepts it
// as a plain identifier, so the test is evidence for the dot rule rather than
// for numeric-literal handling.
func TestCompileRejectsMalformedIdentifierInDerived(t *testing.T) {
	rp := sampleRulepack()
	rp.Derived[0].Expr = "years_between(dob., as_of)"

	if _, err := Compile(rp); err == nil {
		t.Fatal("Compile accepted a derived expression with a malformed identifier")
	}
}

func TestCompileRejectsMalformedIdentifierInCriterion(t *testing.T) {
	rp := sampleRulepack()
	rp.Criteria[0].When = "annual_family_income. > income_cap"

	if _, err := Compile(rp); err == nil {
		t.Fatal("Compile accepted a criterion with a malformed identifier")
	}

	dec, err := Evaluate(rp, Inputs{"dob": "2007-01-01", "annual_family_income": 900000, "enrolled": true}, "2026-06-01", Options{})
	if err == nil {
		t.Fatalf("Evaluate returned %q with no error; want a parse error", dec.Outcome)
	}
	if len(dec.MissingInputs) != 0 {
		t.Fatalf("Evaluate reported missing inputs %v for a malformed identifier", dec.MissingInputs)
	}
}
