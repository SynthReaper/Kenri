package engine

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
)

func TestBundleConformance(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "spec", "conformance", "bundles", "v1-interactions.json"))
	if err != nil {
		t.Fatal(err)
	}
	type outcome struct {
		SchemeID      string              `json:"scheme_id"`
		Outcome       Outcome             `json:"outcome"`
		MissingInputs []string            `json:"missing_inputs"`
		Interactions  []InteractionResult `json:"interactions"`
	}
	var fixture struct {
		Rulepacks []*Rulepack `json:"rulepacks"`
		Vectors   []struct {
			Name     string    `json:"name"`
			AsOf     string    `json:"as_of"`
			Inputs   Inputs    `json:"inputs"`
			Expected []outcome `json:"expected"`
		} `json:"vectors"`
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.UseNumber()
	if err := decoder.Decode(&fixture); err != nil {
		t.Fatal(err)
	}
	if len(fixture.Vectors) == 0 {
		t.Fatal("missing bundle vectors")
	}
	for _, v := range fixture.Vectors {
		t.Run(v.Name, func(t *testing.T) {
			decisions, err := EvaluateBundle(fixture.Rulepacks, v.Inputs, v.AsOf, Options{})
			if err != nil {
				t.Fatal(err)
			}
			got := make([]outcome, 0, len(decisions))
			for _, d := range decisions {
				got = append(got, outcome{d.SchemeID, d.Outcome, d.MissingInputs, d.Interactions})
			}
			if !reflect.DeepEqual(got, v.Expected) {
				t.Errorf("bundle decisions = %+v, want %+v", got, v.Expected)
			}
			reversed := slices.Clone(fixture.Rulepacks)
			slices.Reverse(reversed)
			again, err := EvaluateBundle(reversed, v.Inputs, v.AsOf, Options{})
			if err != nil || !reflect.DeepEqual(again, decisions) {
				t.Fatalf("reordering changed decisions: %+v, %v", again, err)
			}
		})
	}
}

func TestBundleRejectsInvalidGraphs(t *testing.T) {
	a := &Rulepack{ID: "a", Interactions: []Interaction{{Type: InteractionExcludes, SchemeID: "b"}}}
	b := &Rulepack{ID: "b", Interactions: []Interaction{{Type: InteractionExcludes, SchemeID: "a"}}}
	for _, tc := range []struct {
		name, want string
		packs      []*Rulepack
	}{
		{"duplicate", "duplicate scheme", []*Rulepack{a, a}},
		{"missing", "missing scheme", []*Rulepack{a}},
		{"null", "must have a scheme ID", []*Rulepack{nil}},
		{"cycle", "interaction cycle", []*Rulepack{b, a}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := EvaluateBundle(tc.packs, nil, "2026-01-01", Options{}); err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Errorf("got %v, want error containing %q", err, tc.want)
			}
		})
	}
}

func TestBundleOrdersOnlyCoEffectiveDependencies(t *testing.T) {
	end := "2025-12-31"
	a := &Rulepack{
		ID: "a", Effective: EffectiveInterval{From: "2025-01-01", To: &end},
		Interactions: []Interaction{{Type: InteractionExcludes, SchemeID: "b"}},
	}
	b := &Rulepack{
		ID: "b", Effective: EffectiveInterval{From: "2026-01-01"},
		Interactions: []Interaction{{Type: InteractionExcludes, SchemeID: "a"}},
	}
	for _, date := range []string{end, b.Effective.From} {
		t.Run(date, func(t *testing.T) {
			got, err := EvaluateBundle([]*Rulepack{b, a}, nil, date, Options{})
			if err != nil {
				t.Fatal(err)
			}
			active, inactive := got[0], got[1]
			if date == b.Effective.From {
				active, inactive = got[1], got[0]
			}
			if active.Outcome != OutcomeEligible || inactive.Outcome != OutcomeNotInForce {
				t.Fatalf("unexpected outcomes: %+v", got)
			}
			if active.Interactions[0].Result != TriFalse || inactive.Interactions[0].Result != TriTrue {
				t.Fatalf("unexpected exclusion results: %+v", got)
			}
		})
	}
	b.Effective.From = end
	if _, err := EvaluateBundle([]*Rulepack{a, b}, nil, end, Options{}); err == nil || !strings.Contains(err.Error(), "interaction cycle") {
		t.Fatalf("expected a cycle at the inclusive boundary, got %v", err)
	}
}

func TestBundleDigestCoversDependencyResults(t *testing.T) {
	anchor := &Rulepack{ID: "anchor", Criteria: []Criterion{{ID: "qualifies", Kind: "require", When: "old_answer"}}}
	dependent := &Rulepack{
		ID:       "dependent",
		Criteria: []Criterion{{ID: "qualifies", Kind: "require", When: "false"}},
		Interactions: []Interaction{
			{Type: InteractionPassportedBy, SchemeID: anchor.ID, CriterionID: "qualifies"},
		},
	}
	offset := &Rulepack{
		ID: "offset",
		Interactions: []Interaction{
			{Type: InteractionOffsetNote, SchemeID: anchor.ID, Note: "Confirm award amount."},
		},
	}
	evaluate := func() []BundleDecision {
		t.Helper()
		got, err := EvaluateBundle([]*Rulepack{anchor, dependent, offset}, nil, "2026-01-01", Options{})
		if err != nil {
			t.Fatal(err)
		}
		return got
	}
	original := evaluate()
	anchor.Criteria[0].When = "new_answer"
	renamed := evaluate()
	if !slices.Equal(renamed[1].MissingInputs, []string{"new_answer"}) ||
		original[1].DecisionDigest == renamed[1].DecisionDigest {
		t.Fatalf("dependent digest should change with missing inputs: %+v", renamed[1])
	}
	anchor.Criteria[0].When = "true"
	eligible := evaluate()
	if eligible[2].Interactions[0].Result != TriTrue || renamed[2].DecisionDigest == eligible[2].DecisionDigest {
		t.Fatalf("offset digest should change with applicability: %+v", eligible[2])
	}
}

func TestBundlePassportKeepsOtherCriteriaAndPrecedence(t *testing.T) {
	anchor := &Rulepack{ID: "anchor"}
	unresolved := &Rulepack{ID: "unresolved", Criteria: []Criterion{{ID: "other", Kind: "require", When: "other_input"}}}
	dependent := &Rulepack{
		ID: "dependent",
		Criteria: []Criterion{
			{ID: "path", Kind: "require", When: "local_path"},
			{ID: "guard", Kind: "require", When: "guard_ok"},
		},
		Interactions: []Interaction{
			{Type: InteractionPassportedBy, SchemeID: unresolved.ID, CriterionID: "path"},
			{Type: InteractionPassportedBy, SchemeID: anchor.ID, CriterionID: "path"},
			{Type: InteractionRequiresNot, SchemeID: unresolved.ID},
		},
	}
	bundle, err := EvaluateBundle([]*Rulepack{anchor, dependent, unresolved}, Inputs{"guard_ok": false}, "2026-01-01", Options{})
	if err != nil {
		t.Fatal(err)
	}
	got := bundle[1]
	if got.Outcome != OutcomeIneligible || len(got.MissingInputs) != 0 ||
		got.Criteria[0].Result != TriTrue || got.Criteria[1].Result != TriFalse {
		t.Errorf("unexpected dependent decision: %+v", got)
	}
	single, err := Evaluate(dependent, Inputs{"guard_ok": true}, "2026-01-01", Options{})
	if err != nil || single.Outcome != OutcomeNeedsInfo || !slices.Equal(single.MissingInputs, []string{"local_path"}) {
		t.Errorf("single-scheme evaluation: %+v, %v", single, err)
	}
}

func FuzzInteractionGraph(f *testing.F) {
	f.Add([]byte{0, 1, 1, 2})
	f.Add([]byte{0, 1, 1, 0})
	f.Add([]byte{4, 4})
	f.Fuzz(func(t *testing.T, edges []byte) {
		if len(edges) > 128 {
			return
		}
		const size = 8
		packs := make([]*Rulepack, size)
		reaches := [size][size]bool{}
		for i := range packs {
			packs[i] = &Rulepack{ID: fmt.Sprint(i)}
		}
		for i := 1; i < len(edges); i += 2 {
			from, to := int(edges[i-1])%size, int(edges[i])%size
			if reaches[from][to] {
				continue
			}
			reaches[from][to] = true
			packs[from].Interactions = append(packs[from].Interactions, Interaction{
				Type: InteractionExcludes, SchemeID: packs[to].ID,
			})
		}
		// Transitive closure gives an independent cycle oracle for the small graph.
		for k := range size {
			for i := range size {
				for j := range size {
					reaches[i][j] = reaches[i][j] || (reaches[i][k] && reaches[k][j])
				}
			}
		}
		hasCycle := false
		for i := range size {
			hasCycle = hasCycle || reaches[i][i]
		}
		decisions, err := EvaluateBundle(packs, nil, "2026-01-01", Options{})
		if hasCycle {
			if err == nil || !strings.Contains(err.Error(), "interaction cycle") {
				t.Fatalf("cycle accepted: %v", err)
			}
			return
		}
		if err != nil {
			t.Fatal(err)
		}
		slices.Reverse(packs)
		again, err := EvaluateBundle(packs, nil, "2026-01-01", Options{})
		if err != nil || !reflect.DeepEqual(again, decisions) {
			t.Fatalf("reordering changed decisions: %+v, %v", again, err)
		}
	})
}

func BenchmarkEvaluateInteractionBundle(b *testing.B) {
	packs := make([]*Rulepack, 64)
	for i := range packs {
		packs[i] = &Rulepack{
			ID:       fmt.Sprintf("scheme-%02d", i),
			Criteria: []Criterion{{ID: "qualifies", Kind: "require", When: "qualifies"}},
		}
		if i > 0 {
			packs[i].Interactions = []Interaction{{Type: InteractionRequiresNot, SchemeID: packs[i-1].ID}}
		}
	}
	inputs := Inputs{"qualifies": true}
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		if _, err := EvaluateBundle(packs, inputs, "2026-01-01", Options{}); err != nil {
			b.Fatal(err)
		}
	}
}
