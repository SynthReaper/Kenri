package main

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestMiddlewareRateLimitAndCanaryRedaction(t *testing.T) {
	var logBuf bytes.Buffer
	rl := NewRateLimiter(1)
	m := &Metrics{}
	h := WrapWithMiddleware(NewMux("../../rulepacks"), rl, m, &logBuf)

	canary := "CANARY_SECRET_AADHAAR_9999"
	req1 := httptest.NewRequest(http.MethodPost, "/v1/evaluate", bytes.NewBufferString(`{"canary":"`+canary+`"}`))
	req1.RemoteAddr = "10.0.0.1:1234"
	rec1 := httptest.NewRecorder()
	h.ServeHTTP(rec1, req1)

	if strings.Contains(logBuf.String(), canary) {
		t.Fatal("canary PII leaked into structured log")
	}
	if m.TotalRequests.Load() != 1 {
		t.Fatalf("expected 1 total request, got %d", m.TotalRequests.Load())
	}

	// Second request from same IP hits rate limit -> 429
	req2 := httptest.NewRequest(http.MethodGet, "/v1/schemes", nil)
	req2.RemoteAddr = "10.0.0.1:1234"
	rec2 := httptest.NewRecorder()
	h.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429, got %d", rec2.Code)
	}
}
