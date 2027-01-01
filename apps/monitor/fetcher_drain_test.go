package monitor

import (
	"context"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func getRequest(ctx context.Context, url string) func() (*http.Request, error) {
	return func() (*http.Request, error) {
		return http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	}
}

func TestDoWithRetryReusesConnection(t *testing.T) {
	var hits, newConns atomic.Int32
	srv := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch hits.Add(1) {
		case 1:
			w.WriteHeader(http.StatusTooManyRequests)
		case 2:
			w.WriteHeader(http.StatusServiceUnavailable)
		default:
			return
		}
		// Go 1.27 drains closed bodies itself, but only for 50ms. Sending the
		// body later than that keeps this test meaningful on every version.
		w.(http.Flusher).Flush()
		time.Sleep(100 * time.Millisecond)
		_, _ = io.WriteString(w, "busy")
	}))
	srv.Config.ConnState = func(_ net.Conn, state http.ConnState) {
		if state == http.StateNew {
			newConns.Add(1)
		}
	}
	srv.Start()
	defer srv.Close()

	f := &Fetcher{Client: srv.Client(), MaxRetries: 2, BaseRetryDelay: time.Millisecond}
	resp, err := f.doWithRetry(context.Background(), getRequest(context.Background(), srv.URL))
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK || hits.Load() != 3 {
		t.Fatalf("status = %d after %d requests, want 200 after 3", resp.StatusCode, hits.Load())
	}
	if got := newConns.Load(); got != 1 {
		t.Fatalf("opened %d connections, want 1 reused for both retries", got)
	}
}

func TestDoWithRetryDrainsAtMostLimit(t *testing.T) {
	const bodySize = 3 * maxRetryDrainBytes
	body := strings.NewReader(strings.Repeat("x", bodySize))
	closed := false
	attempts := 0
	f := &Fetcher{MaxRetries: 1, BaseRetryDelay: time.Millisecond}
	f.Client = &http.Client{Transport: roundTripFunc(func(*http.Request) (*http.Response, error) {
		attempts++
		if attempts > 1 {
			return &http.Response{StatusCode: http.StatusOK, Body: http.NoBody}, nil
		}
		return &http.Response{
			StatusCode: http.StatusServiceUnavailable,
			Body: struct {
				io.Reader
				io.Closer
			}{body, closerFunc(func() error { closed = true; return nil })},
		}, nil
	})}

	resp, err := f.doWithRetry(context.Background(), getRequest(context.Background(), "https://example.gov.in/scheme"))
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if read := bodySize - body.Len(); read != maxRetryDrainBytes {
		t.Errorf("drained %d bytes, want %d", read, maxRetryDrainBytes)
	}
	if !closed {
		t.Error("503 body was not closed before the retry")
	}
}

func TestDoWithRetryDoesNotWaitForStalledBody(t *testing.T) {
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if hits.Add(1) > 1 {
			return
		}
		w.WriteHeader(http.StatusServiceUnavailable)
		w.(http.Flusher).Flush()
		<-r.Context().Done() // never send the body
	}))
	defer srv.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	f := &Fetcher{Client: srv.Client(), MaxRetries: 1, BaseRetryDelay: time.Millisecond}
	resp, err := f.doWithRetry(ctx, getRequest(ctx, srv.URL))
	if err != nil {
		t.Fatalf("stalled 503 body blocked the retry: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200 from the retry", resp.StatusCode)
	}
}

type closerFunc func() error

func (fn closerFunc) Close() error { return fn() }
