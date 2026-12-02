package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestAPISchemesAndEvaluate(t *testing.T) {
	mux := NewMux()

	req := httptest.NewRequest(http.MethodGet, "/v1/schemes", nil)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /v1/schemes: expected 200, got %d", rec.Code)
	}

	badReq := httptest.NewRequest(http.MethodPost, "/v1/evaluate", bytes.NewBufferString("{bad"))
	badRec := httptest.NewRecorder()
	mux.ServeHTTP(badRec, badReq)
	if badRec.Code != http.StatusBadRequest {
		t.Fatalf("POST /v1/evaluate bad JSON: expected 400, got %d", badRec.Code)
	}

	payload := map[string]any{
		"as_of": "2026-06-01",
		"inputs": map[string]any{
			"dob":                  "2007-01-01",
			"annual_family_income": 800000,
			"enrolled":             true,
		},
		"rulepack": map[string]any{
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
	}
	b, _ := json.Marshal(payload)
	okReq := httptest.NewRequest(http.MethodPost, "/v1/evaluate", bytes.NewReader(b))
	okRec := httptest.NewRecorder()
	mux.ServeHTTP(okRec, okReq)
	if okRec.Code != http.StatusOK {
		t.Fatalf("POST /v1/evaluate valid: expected 200, got %d (%s)", okRec.Code, okRec.Body.String())
	}
}
