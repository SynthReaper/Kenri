package rpfile

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/SynthReaper/Kenri/packages/engine"
)

func TestLoadAndLintInteractions(t *testing.T) {
	path := filepath.Join(t.TempDir(), "rulepack.yaml")
	raw := `schema_version: 1
id: xx.test.primary
status: draft
effective:
  from: 2025-01-01
interactions:
  - type: excludes
    scheme_id: xx.test.alternative
  - type: requires_not
    scheme_id: xx.test.fallback
  - type: passported_by
    scheme_id: xx.test.anchor
    criterion_id: qualifies
  -
    type: offset_note
    scheme_id: xx.test.offset
    note: "See \"award #12\": confirm." # citation
criteria:
  - id: qualifies
    kind: require
    when: "true"
tests:
  - name: example
    as_of: 2025-01-01
    expect: eligible
`
	if err := os.WriteFile(path, []byte(raw), 0600); err != nil {
		t.Fatal(err)
	}
	doc, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	want := []engine.Interaction{
		{Type: engine.InteractionExcludes, SchemeID: "xx.test.alternative"},
		{Type: engine.InteractionRequiresNot, SchemeID: "xx.test.fallback"},
		{Type: engine.InteractionPassportedBy, SchemeID: "xx.test.anchor", CriterionID: "qualifies"},
		{Type: engine.InteractionOffsetNote, SchemeID: "xx.test.offset", Note: "See \"award #12\": confirm."},
	}
	if !reflect.DeepEqual(doc.Rulepack.Interactions, want) {
		t.Fatalf("loaded interactions: %+v", doc.Rulepack.Interactions)
	}
	if errs := Lint(doc); len(errs) != 0 {
		t.Fatalf("valid pack failed lint: %v", errs)
	}
	for _, tc := range []struct {
		name string
		edit func(*engine.Interaction)
		want string
	}{
		{"self-cycle", func(i *engine.Interaction) { i.SchemeID = doc.Rulepack.ID }, "interaction cycle"},
		{"bad criterion", func(i *engine.Interaction) { i.CriterionID = "unknown" }, "must name a require criterion"},
		{"unknown type", func(i *engine.Interaction) { i.Type = "wrong" }, "unknown type"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			bad := *doc
			rel := want[2]
			tc.edit(&rel)
			bad.Rulepack.Interactions = []engine.Interaction{rel}
			if errs := Lint(&bad); !strings.Contains(strings.Join(errs, "\n"), tc.want) {
				t.Errorf("lint = %v, want %q", errs, tc.want)
			}
		})
	}
}

func TestLoadIndentlessInteractionList(t *testing.T) {
	path := filepath.Join(t.TempDir(), "rulepack.yaml")
	raw := `schema_version: 1
id: xx.test.primary
status: draft
effective:
  from: 2025-01-01
interactions:
- type: excludes
  scheme_id: xx.test.alternative
criteria:
  - id: qualifies
    kind: require
    when: "true"
tests:
  - name: example
    as_of: 2025-01-01
    expect: eligible
`
	if err := os.WriteFile(path, []byte(raw), 0600); err != nil {
		t.Fatal(err)
	}
	doc, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	if errs := Lint(doc); len(errs) != 0 {
		t.Fatalf("valid pack failed lint: %v", errs)
	}
	alternative := &engine.Rulepack{ID: "xx.test.alternative"}
	bundle, err := engine.EvaluateBundle([]*engine.Rulepack{&doc.Rulepack, alternative}, nil, "2025-01-01", engine.Options{})
	if err != nil {
		t.Fatal(err)
	}
	if bundle[0].Outcome != engine.OutcomeIneligible || bundle[1].Outcome != engine.OutcomeEligible {
		t.Fatalf("indentless exclusion was not applied: %+v", bundle)
	}
}

func TestLoadInteractionPlainNotes(t *testing.T) {
	const prefix = "id: xx.test.primary\ninteractions:\n  - type: offset_note\n    scheme_id: xx.test.offset\n    note: "
	for _, tc := range []struct{ name, raw, want string }{
		{"fragment", "See https://example.org/award#section-12. # citation", "See https://example.org/award#section-12."},
		{"apostrophe", "Applicant's award. # author-only comment", "Applicant's award."},
		{"embedded quote", `Confirm the "supplemental award. # author-only comment`, `Confirm the "supplemental award.`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "rulepack.yaml")
			if err := os.WriteFile(path, []byte(prefix+tc.raw+"\n"), 0600); err != nil {
				t.Fatal(err)
			}
			doc, err := Load(path)
			if err != nil {
				t.Fatal(err)
			}
			if len(doc.Rulepack.Interactions) != 1 || doc.Rulepack.Interactions[0].Note != tc.want {
				t.Fatalf("loaded interactions = %+v, want note %q", doc.Rulepack.Interactions, tc.want)
			}
		})
	}
}

func TestLoadRejectsUnsupportedInteractionEscape(t *testing.T) {
	path := filepath.Join(t.TempDir(), "rulepack.yaml")
	raw := "id: xx.test.primary\ninteractions:\n  - type: offset_note\n    scheme_id: xx.test.offset\n    note: \"Invalid \\q escape.\"\n"
	if err := os.WriteFile(path, []byte(raw), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := Load(path); err == nil || !strings.Contains(err.Error(), "invalid interaction field \"note\"") {
		t.Fatalf("expected invalid note error, got %v", err)
	}
}

func TestLintCorpusInteractionCycle(t *testing.T) {
	end := "2025-12-31"
	a := &Document{Rulepack: engine.Rulepack{
		ID:           "xx.test.a",
		Effective:    engine.EffectiveInterval{From: "2025-01-01", To: &end},
		Interactions: []engine.Interaction{{Type: engine.InteractionExcludes, SchemeID: "xx.test.b"}},
	}}
	b := &Document{Rulepack: engine.Rulepack{
		ID:           "xx.test.b",
		Effective:    engine.EffectiveInterval{From: "2026-01-01"},
		Interactions: []engine.Interaction{{Type: engine.InteractionExcludes, SchemeID: "xx.test.a"}},
	}}
	if errs := LintCorpus([]*Document{a, b}); len(errs) != 0 {
		t.Fatalf("disjoint versions should pass lint: %v", errs)
	}
	b.Rulepack.Effective.From = end
	if errs := LintCorpus([]*Document{b, a}); !strings.Contains(strings.Join(errs, "\n"), "2025-12-31: interaction cycle") {
		t.Errorf("expected cycle on the shared boundary, got %v", errs)
	}
	b.Rulepack.Interactions = nil
	a.Rulepack.Interactions = append(a.Rulepack.Interactions,
		engine.Interaction{Type: engine.InteractionOffsetNote, SchemeID: b.Rulepack.ID, Note: "Award may be reduced"},
	)
	if errs := LintCorpus([]*Document{b, a}); len(errs) != 0 {
		t.Errorf("advisory note should not create an eligibility dependency: %v", errs)
	}
}
