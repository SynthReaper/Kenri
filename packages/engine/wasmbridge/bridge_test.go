package wasmbridge

import (
	"encoding/json"
	"reflect"
	"testing"

	"github.com/SynthReaper/Kenri/packages/engine"
)

func sampleRulepackForWasmTest() *engine.Rulepack {
	toDate := "2027-12-31"
	return &engine.Rulepack{
		SchemaVersion: 1,
		ID:            "test.scheme.wasm",
		Version:       "1.0.0",
		Status:        "draft",
		Jurisdiction:  "us",
		Authority:     "Test Authority",
		Effective:     engine.EffectiveInterval{From: "2025-01-01", To: &toDate},
		Inputs: []engine.InputSpec{
			{ID: "income", Type: "int"},
		},
		Parameters: []engine.ParameterSpec{
			{
				ID:     "cap",
				Type:   "int",
				Source: "s1",
				Clause: "c1",
				Values: []engine.ParameterValue{
					{From: "2025-01-01", To: "2026-06-30", Value: 1000},
				},
			},
		},
		Criteria: []engine.Criterion{
			{ID: "below_cap", Kind: "require", Source: "s1", Clause: "c1", When: "income <= cap"},
		},
	}
}

func TestParseOptionsForwardsProvenancesAndHints(t *testing.T) {
	opts, err := parseOptionsJSON(`{"include_hints":true,"provenances":{"income":"verified"}}`)
	if err != nil {
		t.Fatal(err)
	}
	if !opts.IncludeHints {
		t.Fatal("expected IncludeHints to be true")
	}
	if opts.Provenances["income"] != "verified" {
		t.Fatalf("expected income provenance verified, got %+v", opts.Provenances)
	}

	rpBytes, err := json.Marshal(sampleRulepackForWasmTest())
	if err != nil {
		t.Fatal(err)
	}
	raw := EvalJSON(string(rpBytes), `{"income":500}`, "2026-06-15", `{"provenances":{"income":"verified"}}`)
	var dec engine.Decision
	if err := json.Unmarshal([]byte(raw), &dec); err != nil {
		t.Fatal(err)
	}
	if dec.Assurance != engine.AssuranceVerified {
		t.Fatalf("expected assurance %q, got %q", engine.AssuranceVerified, dec.Assurance)
	}
}

func TestSimulateJSONMatchesEngineSimulateAndReturnsErrorJSON(t *testing.T) {
	rp := sampleRulepackForWasmTest()
	rpBytes, err := json.Marshal(rp)
	if err != nil {
		t.Fatal(err)
	}
	in := engine.Inputs{"income": 500}
	inBytes, err := json.Marshal(in)
	if err != nil {
		t.Fatal(err)
	}

	expected, err := engine.Simulate(rp, in, "2026-06-29", "2026-07-02", "1d")
	if err != nil {
		t.Fatal(err)
	}

	raw := SimulateJSON(string(rpBytes), string(inBytes), "2026-06-29", "2026-07-02", "1d")
	var got engine.Simulation
	if err := json.Unmarshal([]byte(raw), &got); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, expected) {
		t.Fatalf("SimulateJSON mismatch:\ngot:  %+v\nwant: %+v", got, expected)
	}

	for _, rawErr := range []string{
		SimulateJSON("{bad", `{}`, "2026-06-01", "2026-06-02", "1d"),
		SimulateJSON(string(rpBytes), "{bad", "2026-06-01", "2026-06-02", "1d"),
		SimulateJSON(string(rpBytes), `{"income":500}`, "2026-07-02", "2026-06-01", "1d"),
	} {
		var errObj map[string]string
		if err := json.Unmarshal([]byte(rawErr), &errObj); err != nil {
			t.Fatalf("expected valid JSON error object, got %q: %v", rawErr, err)
		}
		if errObj["error"] == "" {
			t.Fatalf("expected non-empty error field, got %q", rawErr)
		}
	}
}

func TestScreenJSONMatchesSchemeIndexDeclaredInputs(t *testing.T) {
	rp := sampleRulepackForWasmTest()
	bundleBytes, err := json.Marshal([]*engine.Rulepack{rp})
	if err != nil {
		t.Fatal(err)
	}

	// Include undeclared ("unrelated_extra") and reserved ("cap", "as_of") keys.
	// When explicitOnly=false, ScreenJSON must filter to declared inputs only,
	// matching SchemeIndex.Screen in both outcome and decision_digest.
	dirtyInputs := engine.Inputs{
		"income":          500,
		"unrelated_extra": "should-not-pollute-digest",
		"cap":             100,
		"as_of":           "2099-01-01",
	}
	dirtyBytes, err := json.Marshal(dirtyInputs)
	if err != nil {
		t.Fatal(err)
	}

	cleanBytes, err := json.Marshal(engine.Inputs{"income": 500})
	if err != nil {
		t.Fatal(err)
	}

	idx := engine.BuildSchemeIndex([]*engine.Rulepack{rp})
	wantDecisions, err := idx.Screen("US", dirtyInputs, "2026-06-15", engine.Options{})
	if err != nil {
		t.Fatal(err)
	}
	if len(wantDecisions) != 1 {
		t.Fatalf("expected 1 decision from Screen, got %d", len(wantDecisions))
	}

	rawDirty := ScreenJSON(string(bundleBytes), "US", string(dirtyBytes), "2026-06-15", `{}`, false)
	var gotDirty []engine.Decision
	if err := json.Unmarshal([]byte(rawDirty), &gotDirty); err != nil {
		t.Fatalf("unmarshal ScreenJSON dirty: %v (raw=%s)", err, rawDirty)
	}
	if !reflect.DeepEqual(gotDirty, wantDecisions) {
		t.Fatalf("ScreenJSON(explicitOnly=false) diverged from SchemeIndex.Screen:\ngot:  %+v\nwant: %+v", gotDirty, wantDecisions)
	}

	rawClean := ScreenJSON(string(bundleBytes), "US", string(cleanBytes), "2026-06-15", `{}`, false)
	var gotClean []engine.Decision
	if err := json.Unmarshal([]byte(rawClean), &gotClean); err != nil {
		t.Fatalf("unmarshal ScreenJSON clean: %v", err)
	}
	if gotDirty[0].DecisionDigest != gotClean[0].DecisionDigest {
		t.Fatalf("undeclared inputs polluted decision_digest: dirty=%s clean=%s", gotDirty[0].DecisionDigest, gotClean[0].DecisionDigest)
	}
}
