package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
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
}
