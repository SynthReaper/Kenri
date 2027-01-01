package rpfile

import (
	"strings"
	"testing"

	"github.com/SynthReaper/Kenri/packages/engine"
)

// The dot rule is applied where the dot is scanned, so a leading dot cannot be
// dropped before the check and a malformed name cannot reach the caller.
func TestScanIdentifiersRejectsMalformedDots(t *testing.T) {
	cases := []struct{ expr, bad string }{
		{".income <= 1", ".income"},
		{"income. <= 1", "income."},
		{"a..b > 1", "a..b"},
		{"household..income > 1", "household..income"},
		{"income . > 1", "."},
	}
	for _, tc := range cases {
		ids, bad, badNumbers := scanIdentifiers(tc.expr, false)
		if len(badNumbers) != 0 {
			t.Errorf("scanIdentifiers(%q) reported numeric defects %v for a dot case", tc.expr, badNumbers)
		}
		if len(bad) != 1 || bad[0] != tc.bad {
			t.Errorf("scanIdentifiers(%q) malformed = %v, want exactly [%q]", tc.expr, bad, tc.bad)
		}
		// The whole malformed span is consumed, so no suffix of it comes back
		// as a clean identifier: .income must not also yield income.
		for _, id := range ids {
			if strings.Contains(tc.bad, id) {
				t.Errorf("scanIdentifiers(%q) reported %q and also returned its suffix %q as an identifier", tc.expr, tc.bad, id)
			}
		}
	}
}

// Overreach guards: a decimal number, a quoted string and a dotted name all
// contain dots that are not malformed identifier dots.
func TestScanIdentifiersKeepsValidDots(t *testing.T) {
	cases := []struct {
		expr string
		want []string
	}{
		{"income > 1.5", []string{"income"}},
		{"label == 'a.b' and note == \"c.d\"", []string{"label", "and", "note"}},
		{"household.income <= applicant.age", []string{"household.income", "applicant.age"}},
		{"sum(household.members, 'income') > cap", []string{"sum", "household.members", "cap"}},
		{"income > .5", []string{"income"}},
		{"label == 'foo..bar'", []string{"label"}},
		{"a.b.c >= 1", []string{"a.b.c"}},
	}
	for _, tc := range cases {
		ids, bad, badNumbers := scanIdentifiers(tc.expr, false)
		if len(bad) != 0 || len(badNumbers) != 0 {
			t.Errorf("scanIdentifiers(%q) reported malformed dots %v numbers %v", tc.expr, bad, badNumbers)
		}
		if len(ids) != len(tc.want) {
			t.Fatalf("scanIdentifiers(%q) = %v, want %v", tc.expr, ids, tc.want)
		}
		for i := range tc.want {
			if ids[i] != tc.want[i] {
				t.Fatalf("scanIdentifiers(%q) = %v, want %v", tc.expr, ids, tc.want)
			}
		}
	}
}

// Derived expressions skip call names; that must not skip a malformed name
// inside the call arguments, nor a malformed call name itself.
func TestScanIdentifiersDerivedModeStillChecksArguments(t *testing.T) {
	ids, bad, _ := scanIdentifiers("sum(household..members, 'income') > cap", true)
	if len(bad) == 0 {
		t.Fatalf("derived scan missed a malformed argument; ids = %v", ids)
	}
	for _, id := range ids {
		if id == "sum" {
			t.Fatalf("derived scan kept the call name: %v", ids)
		}
	}

	_, badCall, _ := scanIdentifiers("foo..bar(age)", true)
	if len(badCall) == 0 {
		t.Fatal("derived scan skipped a malformed call name")
	}
}

// The extractor itself must never hand back a malformed name.
func TestExtractIdentifiersDropsMalformedNames(t *testing.T) {
	for _, expr := range []string{"foo. <= 1", "foo..bar > 1", ".income > 1"} {
		for _, id := range extractIdentifiers(expr) {
			if strings.HasPrefix(id, ".") || strings.HasSuffix(id, ".") || strings.Contains(id, "..") {
				t.Errorf("extractIdentifiers(%q) returned malformed name %q", expr, id)
			}
		}
	}
}

// End to end: lint reports the malformed token instead of calling it unknown.
func TestLintRejectsMalformedIdentifier(t *testing.T) {
	doc := lintFixture()
	doc.Rulepack.Criteria[0].When = "income. > income_cap"

	want := []string{
		`criterion "cap" references malformed identifier "income.": leading, trailing or consecutive dots are not allowed`,
		`compile: criterion "cap": malformed identifier "income.": leading, trailing or consecutive dots are not allowed`,
	}
	if got := Lint(doc); !equalStrings(got, want) {
		t.Fatalf("Lint = %v, want exactly %v", got, want)
	}
}

func TestLintRejectsMalformedDerivedIdentifier(t *testing.T) {
	doc := lintFixture()
	doc.Rulepack.Derived[0].Expr = "age.. >= 18"

	want := []string{
		`derived "adult" references malformed identifier "age..": leading, trailing or consecutive dots are not allowed`,
		`compile: derived "adult": malformed identifier "age..": leading, trailing or consecutive dots are not allowed`,
	}
	if got := Lint(doc); !equalStrings(got, want) {
		t.Fatalf("Lint = %v, want exactly %v", got, want)
	}
}

// A leading dot never reached the old returned-name check; lint must catch it.
func TestLintRejectsLeadingDotIdentifier(t *testing.T) {
	doc := lintFixture()
	doc.Rulepack.Criteria[0].When = ".income > income_cap"

	want := []string{
		`criterion "cap" references malformed identifier ".income": leading, trailing or consecutive dots are not allowed`,
		`compile: criterion "cap": unexpected character '.' in ".income"`,
	}
	if got := Lint(doc); !equalStrings(got, want) {
		t.Fatalf("Lint = %v, want exactly %v", got, want)
	}
}

// A verify criterion is never compiled, so the lint scan is the only guard for
// its expression; a leading dot must not pass silently there.
func TestLintRejectsMalformedVerifyExpression(t *testing.T) {
	doc := lintFixture()
	doc.Rulepack.Criteria = append(doc.Rulepack.Criteria, engine.Criterion{
		ID: "docs", Kind: "verify", TextKey: "v.docs", Source: "notif", Clause: "3", When: ".income",
	})

	want := []string{`criterion "docs" references malformed identifier ".income": leading, trailing or consecutive dots are not allowed`}
	if got := Lint(doc); !equalStrings(got, want) {
		t.Fatalf("Lint = %v, want exactly %v", got, want)
	}
}

// Both diagnostics survive on purpose, in the same expression: the scan states
// the dot defect in the author's terms and Compile states an unrelated defect
// it reaches in the parser's terms. Neither may be swallowed.
func TestLintReportsBothDiagnosticsInOneExpression(t *testing.T) {
	doc := lintFixture()
	doc.Rulepack.Criteria[0].When = "! income. > income_cap"

	want := []string{
		`criterion "cap" references malformed identifier "income.": leading, trailing or consecutive dots are not allowed`,
		`compile: criterion "cap": unexpected operator '!'`,
	}
	if got := Lint(doc); !equalStrings(got, want) {
		t.Fatalf("Lint = %v, want exactly %v", got, want)
	}
}

// The counterexample that showed why expression-keyed suppression is unsafe:
// one criterion, a malformed name and a separate syntax error. Both must
// surface, and the compile error must not be attributed to the dot defect.
func TestLintKeepsCompileErrorBesideMalformedInSameExpression(t *testing.T) {
	doc := lintFixture()
	doc.Rulepack.Criteria[0].When = "income = 1 and age.."

	want := []string{
		`criterion "cap" references malformed identifier "age..": leading, trailing or consecutive dots are not allowed`,
		`compile: criterion "cap": unexpected operator '='`,
	}
	if got := Lint(doc); !equalStrings(got, want) {
		t.Fatalf("Lint = %v, want exactly %v", got, want)
	}
}

// A trailing decimal point is the numeric lexer's rule, and the scan must
// decide it the same way: 1. is a malformed number, not a name with a stray dot.
func TestScanIdentifiersRejectsTrailingDecimalPoint(t *testing.T) {
	ids, badDots, badNumbers := scanIdentifiers("income > 1.", false)
	if !equalStrings(ids, []string{"income"}) {
		t.Fatalf("ids = %v, want exactly [income]", ids)
	}
	if len(badDots) != 0 {
		t.Fatalf("reported a dot defect %v for a numeric defect", badDots)
	}
	if !equalStrings(badNumbers, []string{"1."}) {
		t.Fatalf("numbers = %v, want exactly [1.]", badNumbers)
	}
}

// A number with name-like text attached and no dot at all is a numeric defect:
// its message must not mention dots.
func TestScanIdentifiersReportsNumericReasonWithoutDot(t *testing.T) {
	ids, badDots, badNumbers := scanIdentifiers("1abc > 1", false)
	if len(ids) != 0 {
		t.Fatalf("ids = %v, want none", ids)
	}
	if len(badDots) != 0 {
		t.Fatalf("reported dot defects %v for input with no dot", badDots)
	}
	if !equalStrings(badNumbers, []string{"1abc"}) {
		t.Fatalf("numbers = %v, want exactly [1abc]", badNumbers)
	}
}

// A token keeps the leading dot the author wrote, even when the number branch
// is the one that catches it.
func TestScanIdentifiersKeepsLeadingDotInToken(t *testing.T) {
	_, _, badNumbers := scanIdentifiers(".5.income", false)
	if !equalStrings(badNumbers, []string{".5.income"}) {
		t.Fatalf("numbers = %v, want exactly [.5.income]", badNumbers)
	}
}

// One diagnostic per distinct malformed name per expression: the same bad name
// written twice must not print the same line twice.
func TestLintDeduplicatesRepeatedMalformedName(t *testing.T) {
	doc := lintFixture()
	doc.Rulepack.Criteria[0].When = "income. > income."

	want := []string{
		`criterion "cap" references malformed identifier "income.": leading, trailing or consecutive dots are not allowed`,
		`compile: criterion "cap": malformed identifier "income.": leading, trailing or consecutive dots are not allowed`,
	}
	if got := Lint(doc); !equalStrings(got, want) {
		t.Fatalf("Lint = %v, want exactly %v", got, want)
	}
}

// A number followed by a dotted name is malformed on both paths. Verify
// expressions are never compiled, so the lint scan is the only gate there.
func TestLintRejectsNumberFollowedByDottedName(t *testing.T) {
	doc := lintFixture()
	doc.Rulepack.Criteria = append(doc.Rulepack.Criteria, engine.Criterion{
		ID: "docs", Kind: "verify", TextKey: "v.docs", Source: "notif", Clause: "3", When: "1.income",
	})

	want := []string{`criterion "docs" references malformed numeric literal "1.income"`}
	if got := Lint(doc); !equalStrings(got, want) {
		t.Fatalf("Lint = %v, want exactly %v", got, want)
	}
}

// A malformed number with no dot reports the numeric reason only.
func TestLintReportsNumericReasonWithoutDot(t *testing.T) {
	doc := lintFixture()
	doc.Rulepack.Criteria[0].When = "1abc > income_cap"

	got := Lint(doc)
	for _, e := range got {
		if strings.Contains(e, "leading, trailing or consecutive dots") {
			t.Fatalf("numeric defect reported with the dot wording: %v", got)
		}
	}
	want := []string{
		`criterion "cap" references malformed numeric literal "1abc"`,
		`compile: criterion "cap": malformed numeric literal near "1abc"`,
	}
	if !equalStrings(got, want) {
		t.Fatalf("Lint = %v, want exactly %v", got, want)
	}
}

// Suppressing the duplicate must not suppress anything else: an unrelated
// compile error is still reported when no malformed identifier is present.
func TestLintKeepsUnrelatedCompileError(t *testing.T) {
	doc := lintFixture()
	doc.Rulepack.Criteria[0].When = "income >"

	errs := Lint(doc)
	foundCompile := false
	for _, e := range errs {
		if strings.HasPrefix(e, "compile: ") {
			foundCompile = true
		}
		if strings.Contains(e, "malformed identifier") {
			t.Fatalf("unexpected malformed diagnostic: %v", errs)
		}
	}
	if !foundCompile {
		t.Fatalf("unrelated compile error was suppressed, got %v", errs)
	}
}

// Mixed expression: one defect that is the dot rule and one that is not, in
// the same rulepack. Neither may be swallowed and neither may be repeated.
func TestLintMixedMalformedAndUnrelatedError(t *testing.T) {
	doc := lintFixture()
	doc.Rulepack.Criteria[0].When = "income. > income_cap"
	doc.Rulepack.Criteria[0].Kind = "banana"

	ids, bad, badNumbers := scanIdentifiers(doc.Rulepack.Criteria[0].When, false)
	if !equalStrings(ids, []string{"income_cap"}) {
		t.Fatalf("ids = %v, want exactly [income_cap]", ids)
	}
	if !equalStrings(bad, []string{"income."}) || len(badNumbers) != 0 {
		t.Fatalf("malformed dots = %v numbers = %v, want exactly [income.] and none", bad, badNumbers)
	}

	want := []string{
		`criterion "cap" has invalid kind "banana" (must be require, exclude, or verify)`,
		`criterion "cap" references malformed identifier "income.": leading, trailing or consecutive dots are not allowed`,
		`compile: criterion "cap": malformed identifier "income.": leading, trailing or consecutive dots are not allowed`,
	}
	if got := Lint(doc); !equalStrings(got, want) {
		t.Fatalf("Lint = %v, want exactly %v", got, want)
	}
}

// Mixed rulepack with a duplicate id: Compile stops at the malformed
// expression, so the duplicate is reported by Lint's own check instead. Both
// defects must appear, once each.
func TestLintMixedMalformedAndDuplicateID(t *testing.T) {
	doc := lintFixture()
	doc.Rulepack.Criteria[0].When = "income. > income_cap"
	doc.Rulepack.Criteria = append(doc.Rulepack.Criteria, engine.Criterion{
		ID: "cap", Kind: "require", When: "income > income_cap", Source: "notif", Clause: "1",
	})

	want := []string{
		`criterion "cap" references malformed identifier "income.": leading, trailing or consecutive dots are not allowed`,
		`duplicate criterion id "cap"`,
		`compile: criterion "cap": malformed identifier "income.": leading, trailing or consecutive dots are not allowed`,
	}
	if got := Lint(doc); !equalStrings(got, want) {
		t.Fatalf("Lint = %v, want exactly %v", got, want)
	}
}

// The numeric scan must agree with the engine's lexer on the same input. This
// is a comparison, not an assertion about one side.
func TestScanAgreesWithEngineOnNumericInputs(t *testing.T) {
	accepts := func(expr string) bool {
		rp := engine.Rulepack{
			SchemaVersion: 1,
			ID:            "x.y", Version: "0.1.0", Status: "draft",
			Criteria: []engine.Criterion{{ID: "c", Kind: "require", When: expr}},
		}
		_, err := engine.Compile(&rp)
		return err == nil
	}
	inputs := []string{".5", "1.5", ".5.5", "1..5", "1.2.3", "1e", "1abc", "1.", ".", "5", "income", "household.income", "a.1b"}
	for _, in := range inputs {
		_, badDots, badNumbers := scanIdentifiers(in, false)
		scanAccepts := len(badDots) == 0 && len(badNumbers) == 0
		if got := accepts(in); got != scanAccepts {
			t.Errorf("%q: engine accepts = %v, scan accepts = %v (dots %v numbers %v)", in, got, scanAccepts, badDots, badNumbers)
		}
	}
}

// A repeated fractional separator after a leading decimal point is malformed on
// both paths; the scan must not swallow it as one number.
func TestScanRejectsRepeatedFractionalSeparator(t *testing.T) {
	_, badDots, badNumbers := scanIdentifiers(".5.5", false)
	if len(badDots) != 0 {
		t.Fatalf("reported dot defects %v for a numeric defect", badDots)
	}
	if !equalStrings(badNumbers, []string{".5.5"}) {
		t.Fatalf("numbers = %v, want exactly [.5.5]", badNumbers)
	}
}

func equalStrings(got, want []string) bool {
	if len(got) != len(want) {
		return false
	}
	for i := range want {
		if got[i] != want[i] {
			return false
		}
	}
	return true
}

// Dotted identifiers are valid and must stay in the scan unchanged.
func TestExtractIdentifiersKeepsDottedNames(t *testing.T) {
	got := extractIdentifiers("household.income <= applicant.age and cap")
	want := map[string]bool{"household.income": true, "applicant.age": true, "and": true, "cap": true}
	if len(got) != len(want) {
		t.Fatalf("extractIdentifiers = %v, want %v", got, want)
	}
	for _, id := range got {
		if !want[id] {
			t.Fatalf("extractIdentifiers = %v, want %v", got, want)
		}
	}
}
