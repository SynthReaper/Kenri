package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestNewCatalogLookupIndexesEveryEntry(t *testing.T) {
	entries := []SchemeEntry{
		{ID: "uk.universal-credit", Jurisdiction: "UK", Authority: "Department for Work and Pensions (UK)"},
		{ID: "eu.erasmus-plus", Jurisdiction: "EU", Authority: "European Commission"},
	}
	lookup := newCatalogLookup(entries)

	if len(lookup.search) != len(entries) {
		t.Fatalf("search index has %d entries, want %d", len(lookup.search), len(entries))
	}
	for i, entry := range entries {
		got, ok := lookup.byID[entry.ID]
		if !ok {
			t.Fatalf("byID is missing %q", entry.ID)
		}
		if got.Authority != entry.Authority || got.Jurisdiction != entry.Jurisdiction {
			t.Fatalf("byID[%q] = %+v, want %+v", entry.ID, got, entry)
		}
		want := strings.ToLower(entry.ID + " " + entry.Authority)
		if lookup.search[i] != want {
			t.Fatalf("search[%d] = %q, want %q", i, lookup.search[i], want)
		}
	}

	// The map is keyed by the exact ID: the search field is the only
	// case-insensitive part, so a differently spelled path stays a 404.
	if _, ok := lookup.byID["UK.Universal-Credit"]; ok {
		t.Fatal("byID matched a differently cased ID")
	}
}

func TestSchemesEndpointsKeepTheirResultsWithTheLookup(t *testing.T) {
	mux := NewMux("../../rulepacks")

	list := func(query string) ([]SchemeEntry, map[string]int) {
		t.Helper()
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/schemes"+query, nil))
		if rec.Code != http.StatusOK {
			t.Fatalf("GET /v1/schemes%s: expected 200, got %d", query, rec.Code)
		}
		var body struct {
			Data []SchemeEntry  `json:"data"`
			Meta map[string]int `json:"meta"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		return body.Data, body.Meta
	}

	all, _ := list("")
	if len(all) < 2 {
		t.Fatalf("expected the rulepack catalog to have at least 2 schemes, got %d", len(all))
	}

	// A search term is matched against "ID Authority" in any letter case,
	// and the same entry comes back whether the term is upper or lower case.
	for _, term := range []string{"UNIVERSAL", "universal", "  Universal  "} {
		got, meta := list("?q=" + strings.ReplaceAll(term, " ", "%20"))
		if len(got) != 1 || got[0].ID != "uk.universal-credit" {
			t.Fatalf("q=%q returned %+v, want only uk.universal-credit", term, got)
		}
		if meta["total"] != 1 || meta["page"] != 1 {
			t.Fatalf("q=%q meta = %+v, want total 1 on page 1", term, meta)
		}
	}

	// Searching by the authority's wording still works.
	if got, _ := list("?q=department%20for%20work"); len(got) != 1 || got[0].ID != "uk.universal-credit" {
		t.Fatalf("authority search returned %+v", got)
	}

	// A term that matches nothing returns an empty list, not the whole catalog.
	if got, meta := list("?q=nothing-matches-this"); len(got) != 0 || meta["total"] != 0 {
		t.Fatalf("no-match search returned %+v (meta %+v)", got, meta)
	}

	// Pagination is unchanged: the second page of a one-per-page listing is
	// the second entry of the full catalog.
	page1, meta1 := list("?per_page=1&page=1")
	page2, _ := list("?per_page=1&page=2")
	if len(page1) != 1 || len(page2) != 1 || page1[0].ID != all[0].ID || page2[0].ID != all[1].ID {
		t.Fatalf("pagination returned %+v then %+v, want %q then %q", page1, page2, all[0].ID, all[1].ID)
	}
	if meta1["total"] != len(all) || meta1["total_pages"] != len(all) {
		t.Fatalf("page meta = %+v, want total and total_pages %d", meta1, len(all))
	}

	// The versions endpoint answers from the same index.
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/schemes/uk.universal-credit/versions", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("known scheme: expected 200, got %d", rec.Code)
	}
	var ver struct {
		Data struct {
			SchemeID string   `json:"scheme_id"`
			Versions []string `json:"versions"`
		} `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &ver); err != nil {
		t.Fatal(err)
	}
	if ver.Data.SchemeID != "uk.universal-credit" || len(ver.Data.Versions) == 0 {
		t.Fatalf("versions body = %+v", ver.Data)
	}

	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/schemes/UK.Universal-Credit/versions", nil))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("differently cased ID: expected 404, got %d", rec.Code)
	}
}

func BenchmarkListSchemes(b *testing.B) {
	mux := NewMux("../../rulepacks")
	req := httptest.NewRequest(http.MethodGet, "/v1/schemes?q=credit&per_page=10", nil)
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			b.Fatalf("expected 200, got %d", rec.Code)
		}
	}
}

func BenchmarkSchemeVersionsByID(b *testing.B) {
	mux := NewMux("../../rulepacks")
	req := httptest.NewRequest(http.MethodGet, "/v1/schemes/uk.universal-credit/versions", nil)
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			b.Fatalf("expected 200, got %d", rec.Code)
		}
	}
}
