package main

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func assertBaselineSecurityHeaders(t *testing.T, rec *httptest.ResponseRecorder) {
	t.Helper()
	if got := rec.Header().Get("X-Content-Type-Options"); got != "nosniff" {
		t.Errorf("X-Content-Type-Options = %q, want %q", got, "nosniff")
	}
	if got := rec.Header().Get("Referrer-Policy"); got != "no-referrer" {
		t.Errorf("Referrer-Policy = %q, want %q", got, "no-referrer")
	}
	if got := rec.Header().Get("X-Frame-Options"); got != "DENY" {
		t.Errorf("X-Frame-Options = %q, want %q", got, "DENY")
	}
}

func TestSecurityHeadersOnMetricsAndErrors(t *testing.T) {
	metrics := &Metrics{}
	var logs bytes.Buffer
	mux := NewMuxWithMetrics(metrics, "")
	handler := WrapWithMiddlewareOptions(mux, NewRateLimiter(1), metrics, &logs, nil)

	// /metrics must include all baseline security headers.
	req := httptest.NewRequest(http.MethodGet, "/metrics", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("/metrics status = %d, want 200", rec.Code)
	}
	assertBaselineSecurityHeaders(t, rec)

	// 404 / error responses must include all baseline security headers.
	req404 := httptest.NewRequest(http.MethodGet, "/does-not-exist", nil)
	rec404 := httptest.NewRecorder()
	handler.ServeHTTP(rec404, req404)
	if rec404.Code != http.StatusNotFound {
		t.Fatalf("/does-not-exist status = %d, want 404", rec404.Code)
	}
	assertBaselineSecurityHeaders(t, rec404)

	// 429 rate-limited response must include all baseline security headers.
	req429 := httptest.NewRequest(http.MethodGet, "/v1/schemes", nil)
	rec429 := httptest.NewRecorder()
	handler.ServeHTTP(rec429, req429)
	if rec429.Code != http.StatusTooManyRequests {
		t.Fatalf("second request status = %d, want 429", rec429.Code)
	}
	assertBaselineSecurityHeaders(t, rec429)
}

func TestParseCORSAllowedOrigins(t *testing.T) {
	got, err := ParseCORSAllowedOrigins("")
	if err != nil || len(got) != 0 {
		t.Fatalf("empty input = (%v, %v), want (nil, nil)", got, err)
	}

	got, err = ParseCORSAllowedOrigins(" https://app.kenri.org , http://localhost:3000, https://app.kenri.org ")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(got) != 2 || got[0] != "https://app.kenri.org" || got[1] != "http://localhost:3000" {
		t.Fatalf("got %v, want [https://app.kenri.org http://localhost:3000]", got)
	}

	for _, bad := range []string{"*", "https://app.kenri.org,*", "ftp://example.com", "https://example.com/path", "not-a-url"} {
		if _, err := ParseCORSAllowedOrigins(bad); err == nil {
			t.Errorf("ParseCORSAllowedOrigins(%q) expected error, got nil", bad)
		}
	}
}

func TestWithCORSPreflightAndOrigins(t *testing.T) {
	inner := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"ok": "true"})
	})
	handler := WithCORS(inner, []string{"https://app.kenri.org", "*"})

	// Allowed preflight OPTIONS -> 204 with exact origin and security headers.
	preAllow := httptest.NewRequest(http.MethodOptions, "/v1/evaluate", nil)
	preAllow.Header.Set("Origin", "https://app.kenri.org")
	preAllow.Header.Set("Access-Control-Request-Method", "POST")
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, preAllow)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("allowed preflight status = %d, want 204", rec.Code)
	}
	if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "https://app.kenri.org" {
		t.Fatalf("ACAO = %q, want https://app.kenri.org", got)
	}
	assertBaselineSecurityHeaders(t, rec)

	// Rejected preflight OPTIONS -> 403 and no ACAO header.
	preDeny := httptest.NewRequest(http.MethodOptions, "/v1/evaluate", nil)
	preDeny.Header.Set("Origin", "https://evil.example")
	preDeny.Header.Set("Access-Control-Request-Method", "POST")
	recDeny := httptest.NewRecorder()
	handler.ServeHTTP(recDeny, preDeny)
	if recDeny.Code != http.StatusForbidden {
		t.Fatalf("rejected preflight status = %d, want 403", recDeny.Code)
	}
	if got := recDeny.Header().Get("Access-Control-Allow-Origin"); got != "" {
		t.Fatalf("rejected preflight ACAO = %q, want empty", got)
	}
	assertBaselineSecurityHeaders(t, recDeny)

	// Allowed GET request -> 200 with exact origin.
	getAllow := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	getAllow.Header.Set("Origin", "https://app.kenri.org")
	recGetAllow := httptest.NewRecorder()
	handler.ServeHTTP(recGetAllow, getAllow)
	if recGetAllow.Code != http.StatusOK {
		t.Fatalf("allowed GET status = %d, want 200", recGetAllow.Code)
	}
	if got := recGetAllow.Header().Get("Access-Control-Allow-Origin"); got != "https://app.kenri.org" {
		t.Fatalf("allowed GET ACAO = %q, want https://app.kenri.org", got)
	}

	// Rejected GET request -> no ACAO header (wildcard '*' in slice was ignored).
	getDeny := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	getDeny.Header.Set("Origin", "https://evil.example")
	recGetDeny := httptest.NewRecorder()
	handler.ServeHTTP(recGetDeny, getDeny)
	if got := recGetDeny.Header().Get("Access-Control-Allow-Origin"); got != "" {
		t.Fatalf("rejected GET ACAO = %q, want empty", got)
	}

	// Default empty allowlist -> no ACAO header emitted.
	defaultHandler := WithCORS(inner, nil)
	recDefault := httptest.NewRecorder()
	defaultHandler.ServeHTTP(recDefault, getAllow)
	if got := recDefault.Header().Get("Access-Control-Allow-Origin"); got != "" {
		t.Fatalf("default empty CORS ACAO = %q, want empty", got)
	}
	assertBaselineSecurityHeaders(t, recDefault)
}

func TestParseCORSAllowedOriginsCanonicalization(t *testing.T) {
	origins, err := ParseCORSAllowedOrigins("https://APP.KENRI.ORG, https://app.kenri.org:443, http://LOCALHOST:80, http://localhost:3000")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	want := []string{"https://app.kenri.org", "http://localhost", "http://localhost:3000"}
	if len(origins) != len(want) {
		t.Fatalf("origins = %v, want %v", origins, want)
	}
	for i := range want {
		if origins[i] != want[i] {
			t.Fatalf("origins[%d] = %q, want %q", i, origins[i], want[i])
		}
	}

	// Verify canonicalized config matches lowercase browser Origin header.
	handler := WithCORS(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}), origins)
	req := httptest.NewRequest(http.MethodOptions, "/v1/evaluate", nil)
	req.Header.Set("Origin", "https://app.kenri.org")
	req.Header.Set("Access-Control-Request-Method", "POST")
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("canonicalized preflight status = %d, want 204", rec.Code)
	}
	if got := rec.Header().Get("Access-Control-Expose-Headers"); !strings.Contains(got, "Retry-After") || !strings.Contains(got, "X-RateLimit-Remaining") {
		t.Fatalf("Access-Control-Expose-Headers = %q, want Retry-After and X-RateLimit-*", got)
	}
}

func TestCORSPreflightRateLimitMetricsLoggingAndErrorHeaders(t *testing.T) {
	var logs bytes.Buffer
	metrics := &Metrics{}
	limiter := NewRateLimiter(1)
	origins := []string{"https://app.kenri.org"}

	panicMux := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/panic" {
			panic("boom")
		}
		w.WriteHeader(http.StatusOK)
	})
	handler := WithCORSHeaders(
		WrapWithMiddlewareOptions(
			WithCORSPreflight(panicMux, origins),
			limiter,
			metrics,
			&logs,
			nil,
		),
		origins,
	)

	// 1st preflight -> 204, counted in metrics & logged.
	pre1 := httptest.NewRequest(http.MethodOptions, "/v1/evaluate", nil)
	pre1.RemoteAddr = "198.51.100.10:12345"
	pre1.Header.Set("Origin", "https://app.kenri.org")
	pre1.Header.Set("Access-Control-Request-Method", "POST")
	rec1 := httptest.NewRecorder()
	handler.ServeHTTP(rec1, pre1)
	if rec1.Code != http.StatusNoContent {
		t.Fatalf("first preflight status = %d, want 204", rec1.Code)
	}
	if logs.Len() == 0 {
		t.Fatalf("expected preflight request to be logged")
	}

	// 2nd preflight from same IP -> 429 rate-limited AND retains CORS + expose + security headers.
	pre2 := httptest.NewRequest(http.MethodOptions, "/v1/evaluate", nil)
	pre2.RemoteAddr = "198.51.100.10:12346"
	pre2.Header.Set("Origin", "https://app.kenri.org")
	pre2.Header.Set("Access-Control-Request-Method", "POST")
	rec2 := httptest.NewRecorder()
	handler.ServeHTTP(rec2, pre2)
	if rec2.Code != http.StatusTooManyRequests {
		t.Fatalf("second preflight status = %d, want 429", rec2.Code)
	}
	if got := rec2.Header().Get("Access-Control-Allow-Origin"); got != "https://app.kenri.org" {
		t.Fatalf("429 ACAO = %q, want https://app.kenri.org", got)
	}
	if got := rec2.Header().Get("Access-Control-Expose-Headers"); !strings.Contains(got, "Retry-After") {
		t.Fatalf("429 Access-Control-Expose-Headers = %q, want Retry-After", got)
	}
	assertBaselineSecurityHeaders(t, rec2)
	if metrics.RateLimited.Load() != 1 {
		t.Fatalf("metrics.RateLimited = %d, want 1", metrics.RateLimited.Load())
	}

	// Recovered 500 from different IP -> retains CORS + expose + security headers.
	panicReq := httptest.NewRequest(http.MethodGet, "/v1/panic", nil)
	panicReq.RemoteAddr = "198.51.100.11:12345"
	panicReq.Header.Set("Origin", "https://app.kenri.org")
	recPanic := httptest.NewRecorder()
	handler.ServeHTTP(recPanic, panicReq)
	if recPanic.Code != http.StatusInternalServerError {
		t.Fatalf("panic status = %d, want 500", recPanic.Code)
	}
	if got := recPanic.Header().Get("Access-Control-Allow-Origin"); got != "https://app.kenri.org" {
		t.Fatalf("500 ACAO = %q, want https://app.kenri.org", got)
	}
	assertBaselineSecurityHeaders(t, recPanic)
}

func TestCORSRequestOriginCanonicalization(t *testing.T) {
	handler := WithCORS(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}), []string{"https://app.kenri.org"})

	for origin, allowed := range map[string]bool{
		"HTTPS://APP.Kenri.ORG":      true,
		"https://app.kenri.org:443":  true,
		"https://app.kenri.org:8443": false,
		"http://app.kenri.org":       false,
		"https://app.kenri.org/path": false,
		"null":                       false,
	} {
		for _, method := range []string{http.MethodGet, http.MethodOptions} {
			req := httptest.NewRequest(method, "/v1/evaluate", nil)
			req.Header.Set("Origin", origin)
			req.Header.Set("Access-Control-Request-Method", "POST")
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)

			want, wantStatus := "", http.StatusOK
			if allowed {
				want = origin
			}
			if method == http.MethodOptions {
				wantStatus = http.StatusForbidden
				if allowed {
					wantStatus = http.StatusNoContent
				}
			}
			if got := rec.Header().Get("Access-Control-Allow-Origin"); got != want || rec.Code != wantStatus {
				t.Errorf("%s %q: status=%d ACAO=%q, want %d %q", method, origin, rec.Code, got, wantStatus, want)
			}
		}
	}
}
