package monitor

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestFetcherRejectsNonAllowlistAndLoopback(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte("ok"))
	}))
	defer srv.Close()

	// Even if 127.0.0.1 is in AllowedHosts, SSRF IP guard must block loopback.
	f := NewFetcher([]string{"127.0.0.1", "localhost", "example.gov.in"})

	if _, err := f.FetchDigest(context.Background(), srv.URL); err == nil {
		t.Fatal("expected loopback IP to be blocked by SSRF guard")
	}
	if _, err := f.FetchDigest(context.Background(), "https://evil.example.com/page"); err == nil {
		t.Fatal("expected non-allowlisted host to be rejected")
	}
	if _, err := f.FetchDigest(context.Background(), "http://169.254.169.254/latest/meta-data/"); err == nil {
		t.Fatal("expected link-local metadata IP to be rejected")
	}
}
