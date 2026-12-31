package monitor

import (
	"context"
	"errors"
	"net/http"
	"sync/atomic"
	"testing"
	"time"
)

// Cancelling the caller that started the singleflight robots.txt fetch must
// not fail concurrent waiters for the same origin, and the completed fetch
// must still be cached. The initiating caller itself returns promptly with
// its own context error instead of waiting for the detached fetch.
func TestCheckRobotsSingleflightSurvivesLeaderCancellation(t *testing.T) {
	var robotsHits atomic.Int32
	entered := make(chan struct{})
	release := make(chan struct{})
	fetchCtxErr := make(chan error, 1)

	f := NewFetcher([]string{"example.gov.in"})
	f.Client.Transport = roundTripFunc(func(req *http.Request) (*http.Response, error) {
		if req.URL.Path != "/robots.txt" {
			t.Errorf("unexpected request path %q", req.URL.Path)
			return response(http.StatusNotFound, "", nil), nil
		}
		if robotsHits.Add(1) == 1 {
			close(entered)
		}
		<-release
		// By now the initiating caller has cancelled; the detached fetch
		// context must still be live.
		fetchCtxErr <- req.Context().Err()
		return response(http.StatusOK, "User-agent: *\nDisallow: /private/\n", nil), nil
	})

	type result struct {
		allowed bool
		err     error
	}
	leaderCtx, cancelLeader := context.WithCancel(context.Background())
	leaderDone := make(chan result, 1)
	go func() {
		allowed, err := f.CheckRobots(leaderCtx, "https://example.gov.in/private/doc.pdf")
		leaderDone <- result{allowed, err}
	}()

	<-entered

	waiterDone := make(chan result, 1)
	go func() {
		allowed, err := f.CheckRobots(context.Background(), "https://example.gov.in/private/doc.pdf")
		waiterDone <- result{allowed, err}
	}()
	// Give the waiter a brief window to join the in-flight fetch.
	time.Sleep(20 * time.Millisecond)

	cancelLeader()
	select {
	case got := <-leaderDone:
		if !errors.Is(got.err, context.Canceled) {
			t.Fatalf("leader err = %v, want context.Canceled", got.err)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("leader did not return promptly after cancellation")
	}

	close(release)
	select {
	case got := <-waiterDone:
		if got.err != nil {
			t.Fatalf("waiter err = %v, want nil (leader cancellation must not propagate)", got.err)
		}
		if got.allowed {
			t.Fatal("waiter allowed = true, want false for /private/ per robots.txt")
		}
	case <-time.After(2 * time.Second):
		t.Fatal("waiter did not return after robots.txt fetch completed")
	}

	if err := <-fetchCtxErr; err != nil {
		t.Fatalf("detached fetch context err = %v, want nil after leader cancellation", err)
	}
	if got := robotsHits.Load(); got != 1 {
		t.Fatalf("robots.txt fetches = %d, want 1 (singleflight)", got)
	}

	// The detached fetch populated the cache despite the leader cancelling.
	allowed, err := f.CheckRobots(context.Background(), "https://example.gov.in/public/doc.pdf")
	if err != nil {
		t.Fatal(err)
	}
	if !allowed {
		t.Fatal("expected /public/doc.pdf to be allowed from cached robots.txt")
	}
	if got := robotsHits.Load(); got != 1 {
		t.Fatalf("robots.txt fetches after cache hit = %d, want 1", got)
	}
}
