package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/SynthReaper/Kenri/packages/engine"
)

func TestAPISchemesFilteringVersionsAndScreen(t *testing.T) {
	mux := NewMux("../../rulepacks")

	// 1. Filter by jurisdiction=IN & category=scholarship
	req := httptest.NewRequest(http.MethodGet, "/v1/schemes?jurisdiction=IN&category=scholarship&page=1&per_page=10", nil)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /v1/schemes: expected 200, got %d", rec.Code)
	}
	var listResp struct {
		Data []SchemeEntry  `json:"data"`
		Meta map[string]int `json:"meta"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &listResp); err != nil {
		t.Fatal(err)
	}
	if len(listResp.Data) != 3 || listResp.Meta["total"] != 3 {
		t.Fatalf("expected 3 IN scholarship schemes, got %+v", listResp)
	}

	// 2. Non-matching jurisdiction returns empty list
	emptyReq := httptest.NewRequest(http.MethodGet, "/v1/schemes?jurisdiction=JP", nil)
	emptyRec := httptest.NewRecorder()
	mux.ServeHTTP(emptyRec, emptyReq)
	if emptyRec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", emptyRec.Code)
	}

	// 3. Versions endpoint: 200 for known, 404 for unknown
	verReq := httptest.NewRequest(http.MethodGet, "/v1/schemes/in.example.merit-scholarship/versions", nil)
	verRec := httptest.NewRecorder()
	mux.ServeHTTP(verRec, verReq)
	if verRec.Code != http.StatusOK {
		t.Fatalf("versions known: expected 200, got %d", verRec.Code)
	}
	nfReq := httptest.NewRequest(http.MethodGet, "/v1/schemes/unknown/versions", nil)
	nfRec := httptest.NewRecorder()
	mux.ServeHTTP(nfRec, nfReq)
	if nfRec.Code != http.StatusNotFound {
		t.Fatalf("versions unknown: expected 404, got %d", nfRec.Code)
	}

	// 4. POST /v1/evaluate bad JSON -> 400
	badReq := httptest.NewRequest(http.MethodPost, "/v1/evaluate", bytes.NewBufferString("{bad"))
	badRec := httptest.NewRecorder()
	mux.ServeHTTP(badRec, badReq)
	if badRec.Code != http.StatusBadRequest {
		t.Fatalf("POST /v1/evaluate bad JSON: expected 400, got %d", badRec.Code)
	}

	// 5. POST /v1/screen valid
	screenPayload := map[string]any{
		"as_of": "2026-06-01",
		"inputs": map[string]any{
			"enrolled": true,
		},
		"rulepacks": []any{
			map[string]any{
				"schema_version": 1,
				"id":             "in.example.merit-scholarship",
				"version":        "0.2.0",
				"status":         "draft",
				"jurisdiction":   "IN",
				"authority":      "Example",
				"effective":      map[string]any{"from": "2026-04-01"},
				"inputs":         []any{},
				"criteria": []any{
					map[string]any{"id": "enrolled", "kind": "require", "when": "enrolled", "source": "notif", "clause": "3(c)"},
				},
			},
		},
	}
	b, _ := json.Marshal(screenPayload)
	sReq := httptest.NewRequest(http.MethodPost, "/v1/screen", bytes.NewReader(b))
	sRec := httptest.NewRecorder()
	mux.ServeHTTP(sRec, sReq)
	if sRec.Code != http.StatusOK {
		t.Fatalf("POST /v1/screen: expected 200, got %d (%s)", sRec.Code, sRec.Body.String())
	}
	var screenResp struct {
		Data []engine.Decision `json:"data"`
	}

	if err := json.Unmarshal(
		sRec.Body.Bytes(),
		&screenResp,
	); err != nil {
		t.Fatal(err)
	}

	if len(screenResp.Data) != 1 {
		t.Fatalf(
			"expected one decision, got %d",
			len(screenResp.Data),
		)
	}

	if screenResp.Data[0].Outcome != engine.OutcomeEligible {
		t.Fatalf(
			"expected legacy explicit rulepack to remain eligible, got %s",
			screenResp.Data[0].Outcome,
		)
	}
}
func TestScreenUsesCatalogWithoutRulepacks(t *testing.T) {
	mux := NewMux("../../rulepacks")

	body := `{
        "jurisdiction": "IN",
        "as_of": "2026-12-10",
        "inputs": {
            "dob": "2007-01-01",
            "annual_family_income": 500000,
            "enrolled": true
        }
    }`

	req := httptest.NewRequest(
		http.MethodPost,
		"/v1/screen",
		strings.NewReader(body),
	)

	rec := httptest.NewRecorder()

	mux.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf(
			"expected 200, got %d: %s",
			rec.Code,
			rec.Body.String(),
		)
	}

	var response struct {
		Data []engine.Decision `json:"data"`
	}

	if err := json.Unmarshal(
		rec.Body.Bytes(),
		&response,
	); err != nil {
		t.Fatal(err)
	}

	if len(response.Data) == 0 {
		t.Fatal("expected catalog screening decisions")
	}

	found := false

	for _, decision := range response.Data {
		if !strings.HasPrefix(
			decision.SchemeID,
			"in.",
		) {
			t.Errorf(
				"unexpected jurisdiction: %s",
				decision.SchemeID,
			)
		}

		if decision.SchemeID == "in.example.merit-scholarship" {
			found = true
		}
	}

	if !found {
		t.Fatal(
			"expected merit scholarship catalog decision",
		)
	}
}
func TestScreenUnknownJurisdiction(t *testing.T) {
	mux := NewMux("../../rulepacks")

	req := httptest.NewRequest(
		http.MethodPost,
		"/v1/screen",
		strings.NewReader(`{
            "jurisdiction": "UNKNOWN",
            "as_of": "2026-12-10",
            "inputs": {}
        }`),
	)

	rec := httptest.NewRecorder()

	mux.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf(
			"expected 200, got %d",
			rec.Code,
		)
	}

	var response struct {
		Data []engine.Decision `json:"data"`
	}

	if err := json.Unmarshal(
		rec.Body.Bytes(),
		&response,
	); err != nil {
		t.Fatal(err)
	}

	if response.Data == nil || len(response.Data) != 0 {
		t.Fatal("expected an empty JSON array")
	}
}
func TestScreenRejectsInvalidAsOf(t *testing.T) {
	mux := NewMux("../../rulepacks")

	dates := []string{
		"",
		"invalid",
		"2026-02-30",
		"10-12-2026",
	}

	for _, date := range dates {
		t.Run(date, func(t *testing.T) {
			payload, err := json.Marshal(
				map[string]any{
					"jurisdiction": "IN",
					"as_of":        date,
					"inputs":       map[string]any{},
				},
			)

			if err != nil {
				t.Fatal(err)
			}

			req := httptest.NewRequest(
				http.MethodPost,
				"/v1/screen",
				bytes.NewReader(payload),
			)

			rec := httptest.NewRecorder()

			mux.ServeHTTP(rec, req)

			if rec.Code != http.StatusUnprocessableEntity {
				t.Fatalf(
					"expected 422, got %d",
					rec.Code,
				)
			}
		})
	}
}
func TestScreenUnavailableCatalog(t *testing.T) {
	mux := NewMux(t.TempDir())

	req := httptest.NewRequest(
		http.MethodPost,
		"/v1/screen",
		strings.NewReader(`{
            "jurisdiction": "IN",
            "as_of": "2026-12-10",
            "inputs": {}
        }`),
	)

	rec := httptest.NewRecorder()

	mux.ServeHTTP(rec, req)

	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf(
			"expected 503, got %d: %s",
			rec.Code,
			rec.Body.String(),
		)
	}
}
func TestScreenReturnsDeterministicOrder(t *testing.T) {
	mux := NewMux("../../rulepacks")

	screen := func() string {
		t.Helper()

		req := httptest.NewRequest(
			http.MethodPost,
			"/v1/screen",
			strings.NewReader(`{
                "as_of": "2026-12-10",
                "inputs": {}
            }`),
		)

		rec := httptest.NewRecorder()

		mux.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf(
				"expected 200, got %d: %s",
				rec.Code,
				rec.Body.String(),
			)
		}

		return rec.Body.String()
	}

	expected := screen()

	for i := 0; i < 10; i++ {
		if actual := screen(); actual != expected {
			t.Fatal("screening response is not deterministic")
		}
	}
}
func TestPacketEndpoint(t *testing.T) {
	mux := NewMux("../../rulepacks")

	cases := []struct {
		name   string
		body   string
		status int
		code   string
	}{
		{
			name:   "malformed JSON",
			body:   "{bad",
			status: http.StatusBadRequest,
			code:   "invalid_json",
		},
		{
			name:   "missing scheme",
			body:   `{}`,
			status: http.StatusUnprocessableEntity,
			code:   "invalid_packet_request",
		},
		{
			name: "missing consent",
			body: `{
                "scheme_id": "in.example.merit-scholarship",
                "version": "0.2.0",
                "as_of": "2026-12-10"
            }`,
			status: http.StatusUnprocessableEntity,
			code:   "consent_required",
		},
		{
			name: "invalid date",
			body: `{
                "scheme_id": "in.example.merit-scholarship",
                "version": "0.2.0",
                "as_of": "invalid",
                "consent": true
            }`,
			status: http.StatusUnprocessableEntity,
			code:   "invalid_as_of",
		},
		{
			name: "valid request unavailable",
			body: `{
                "scheme_id": "in.example.merit-scholarship",
                "version": "0.2.0",
                "as_of": "2026-12-10",
                "consent": true,
                "inputs": {}
            }`,
			status: http.StatusNotImplemented,
			code:   "packet_generation_unavailable",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(
				http.MethodPost,
				"/v1/packets",
				strings.NewReader(tc.body),
			)

			rec := httptest.NewRecorder()

			mux.ServeHTTP(rec, req)

			if rec.Code != tc.status {
				t.Fatalf(
					"expected %d, got %d: %s",
					tc.status,
					rec.Code,
					rec.Body.String(),
				)
			}

			var response struct {
				Error struct {
					Code string `json:"code"`
				} `json:"error"`
			}

			if err := json.Unmarshal(
				rec.Body.Bytes(),
				&response,
			); err != nil {
				t.Fatal(err)
			}

			if response.Error.Code != tc.code {
				t.Fatalf(
					"expected error %q, got %q",
					tc.code,
					response.Error.Code,
				)
			}
		})
	}
}
func TestScreenRejectsInputOverrides(t *testing.T) {
	mux := NewMux("../../rulepacks")

	evaluate := func(
		t *testing.T,
		extra map[string]any,
	) engine.Decision {
		t.Helper()

		inputs := map[string]any{
			"dob":                  "2015-01-01",
			"annual_family_income": 500000,
			"enrolled":             true,
		}

		for key, value := range extra {
			inputs[key] = value
		}

		payload, err := json.Marshal(
			map[string]any{
				"jurisdiction": "IN",
				"as_of":        "2026-12-10",
				"inputs":       inputs,
			},
		)

		if err != nil {
			t.Fatal(err)
		}

		req := httptest.NewRequest(
			http.MethodPost,
			"/v1/screen",
			bytes.NewReader(payload),
		)

		rec := httptest.NewRecorder()

		mux.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf(
				"expected 200, got %d: %s",
				rec.Code,
				rec.Body.String(),
			)
		}

		var response struct {
			Data []engine.Decision `json:"data"`
		}

		if err := json.Unmarshal(
			rec.Body.Bytes(),
			&response,
		); err != nil {
			t.Fatal(err)
		}

		for _, decision := range response.Data {
			if decision.SchemeID ==
				"in.example.merit-scholarship" {
				return decision
			}
		}

		t.Fatal("merit scholarship decision missing")

		return engine.Decision{}
	}

	// Compute the baseline before any selectable subtest.
	baseline := evaluate(t, nil)

	if baseline.Outcome != engine.OutcomeIneligible {
		t.Fatalf(
			"expected baseline ineligible, got %s",
			baseline.Outcome,
		)
	}

	if baseline.DecisionDigest == "" {
		t.Fatal("baseline decision digest is empty")
	}

	cases := []struct {
		name  string
		extra map[string]any
	}{
		{
			name: "ordinary inputs",
		},
		{
			name: "derived age override",
			extra: map[string]any{
				"age": 99,
			},
		},
		{
			name: "reserved date override",
			extra: map[string]any{
				"as_of": "2040-12-10",
			},
		},
		{
			name: "combined overrides",
			extra: map[string]any{
				"age":   99,
				"as_of": "2040-12-10",
			},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			decision := evaluate(t, tc.extra)

			if decision.Outcome != engine.OutcomeIneligible {
				t.Errorf(
					"expected ineligible, got %s",
					decision.Outcome,
				)
			}

			if decision.AsOf != "2026-12-10" {
				t.Errorf(
					"unexpected evaluation date: %s",
					decision.AsOf,
				)
			}

			if decision.DecisionDigest != baseline.DecisionDigest {
				t.Error(
					"undeclared inputs changed the decision digest",
				)
			}
		})
	}
}
func TestScreenNormalizesExplicitJurisdiction(t *testing.T) {
	mux := NewMux("../../rulepacks")

	body := `{
        "jurisdiction": "in",
        "as_of": "2026-12-10",
        "inputs": {
            "enrolled": true
        },
        "rulepacks": [
            {
                "schema_version": 1,
                "id": "in.example.test",
                "version": "0.1.0",
                "status": "draft",
                "jurisdiction": "in",
                "authority": "Example",
                "effective": {
                    "from": "2026-01-01"
                },
                "inputs": [
                    {
                        "id": "enrolled",
                        "type": "bool"
                    }
                ],
                "criteria": [
                    {
                        "id": "enrolled",
                        "kind": "require",
                        "when": "enrolled",
                        "source": "example",
                        "clause": "1"
                    }
                ]
            }
        ]
    }`

	req := httptest.NewRequest(
		http.MethodPost,
		"/v1/screen",
		strings.NewReader(body),
	)

	rec := httptest.NewRecorder()

	mux.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf(
			"expected 200, got %d: %s",
			rec.Code,
			rec.Body.String(),
		)
	}

	var response struct {
		Data []engine.Decision `json:"data"`
	}

	if err := json.Unmarshal(
		rec.Body.Bytes(),
		&response,
	); err != nil {
		t.Fatal(err)
	}

	if len(response.Data) != 1 {
		t.Fatalf(
			"expected one decision, got %d",
			len(response.Data),
		)
	}

	if response.Data[0].Outcome != engine.OutcomeEligible {
		t.Errorf(
			"expected eligible, got %s",
			response.Data[0].Outcome,
		)
	}
}
func TestSchemesPaginationDoesNotOverflow(t *testing.T) {
	mux := NewMux("../../rulepacks")

	maxInt := int(^uint(0) >> 1)

	path := "/v1/schemes?page=" +
		strconv.Itoa(maxInt) +
		"&per_page=20"

	req := httptest.NewRequest(
		http.MethodGet,
		path,
		nil,
	)

	rec := httptest.NewRecorder()

	mux.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf(
			"expected 200, got %d: %s",
			rec.Code,
			rec.Body.String(),
		)
	}

	var response struct {
		Data []SchemeEntry `json:"data"`
	}

	if err := json.Unmarshal(
		rec.Body.Bytes(),
		&response,
	); err != nil {
		t.Fatal(err)
	}

	if response.Data == nil || len(response.Data) != 0 {
		t.Fatal("expected an empty JSON array")
	}
}
