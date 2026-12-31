package monitor

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// robotsFetchTimeout bounds a detached singleflight robots.txt fetch. It
// comfortably covers the HTTP client timeout plus retry backoff, while
// ensuring a hung origin cannot block waiters (or hold the in-flight slot)
// indefinitely once the initiating caller has gone away.
const robotsFetchTimeout = 30 * time.Second

type robotsEntry struct {
	body      string
	allowAll  bool // robots.txt was 404: everything allowed
	fetchedAt time.Time
	lastUsed  time.Time
}

type robotsCall struct {
	done  chan struct{}
	entry robotsEntry
	err   error
}

// IsAllowedByRobots checks whether a path is allowed by robots.txt rules.
func IsAllowedByRobots(robotsTxt, path string) bool {
	return isAllowedByRobotsRules(robotsTxt, path)
}

func evalRobotsEntry(entry robotsEntry, path string) bool {
	if entry.allowAll {
		return true
	}
	return IsAllowedByRobots(entry.body, path)
}

// CheckRobots checks the origin's robots.txt for the requested URL.
// Concurrent checks for the same uncached origin share one in-flight fetch.
// The shared fetch runs on a context detached from any single caller
// (context.WithoutCancel plus robotsFetchTimeout), so one caller cancelling
// or hitting its deadline neither fails the fetch for the other waiters nor
// prevents the result from being cached; each caller may still abandon
// waiting on its own context.
func (f *Fetcher) CheckRobots(ctx context.Context, rawURL string) (bool, error) {
	u, err := url.Parse(rawURL)
	if err != nil {
		return false, err
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return false, fmt.Errorf("unsupported scheme %q", u.Scheme)
	}
	if u.Host == "" {
		return false, fmt.Errorf("URL has no host")
	}
	if err := f.validateURL(u); err != nil {
		return false, err
	}
	if f.Client == nil {
		return false, fmt.Errorf("fetcher has no HTTP client")
	}

	path := u.EscapedPath()
	if path == "" {
		path = "/"
	}
	if u.RawQuery != "" {
		path += "?" + u.RawQuery
	}
	origin := u.Scheme + "://" + strings.ToLower(u.Host)
	ttl := f.RobotsTTL
	if ttl <= 0 {
		ttl = time.Hour
	}

	f.mu.Lock()
	entry, hit := f.robots[origin]
	if hit && time.Since(entry.fetchedAt) < ttl {
		entry.lastUsed = time.Now()
		f.robots[origin] = entry
		f.mu.Unlock()
		return evalRobotsEntry(entry, path), nil
	}
	if f.robotsCalls == nil {
		f.robotsCalls = map[string]*robotsCall{}
	}
	call, inFlight := f.robotsCalls[origin]
	if !inFlight {
		call = &robotsCall{done: make(chan struct{})}
		f.robotsCalls[origin] = call
		robotsURL := &url.URL{
			Scheme: u.Scheme,
			Host:   u.Host,
			Path:   "/robots.txt",
		}
		// Detach the shared fetch from this caller's cancellation: other
		// waiters must not fail just because the first caller went away.
		// Values on ctx are preserved; only cancellation is dropped, and
		// robotsFetchTimeout bounds the detached fetch.
		fetchCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), robotsFetchTimeout)
		go f.runRobotsCall(call, origin, robotsURL.String(), fetchCtx, cancel)
	}
	f.mu.Unlock()

	select {
	case <-ctx.Done():
		return false, ctx.Err()
	case <-call.done:
		if call.err != nil {
			return false, call.err
		}
		return evalRobotsEntry(call.entry, path), nil
	}
}

// runRobotsCall performs the singleflight robots.txt fetch for one origin,
// caches a successful result, and releases every waiter. It runs in its own
// goroutine on a detached, bounded context (see CheckRobots), so it always
// runs to completion or timeout even if every caller has stopped waiting.
func (f *Fetcher) runRobotsCall(call *robotsCall, origin, robotsURL string, ctx context.Context, cancel context.CancelFunc) {
	defer cancel()
	defer func() {
		if r := recover(); r != nil {
			call.err = fmt.Errorf("robots fetch panic: %v", r)
		}
		if call.err == nil {
			f.storeRobots(origin, call.entry)
		}
		f.mu.Lock()
		delete(f.robotsCalls, origin)
		f.mu.Unlock()
		close(call.done)
	}()
	call.entry, call.err = f.fetchRobotsEntry(ctx, robotsURL)
}

func (f *Fetcher) fetchRobotsEntry(ctx context.Context, robotsURL string) (robotsEntry, error) {
	resp, err := f.doWithRetry(ctx, func() (*http.Request, error) {
		req, reqErr := http.NewRequestWithContext(ctx, http.MethodGet, robotsURL, nil)
		if reqErr != nil {
			return nil, reqErr
		}
		req.Header.Set("User-Agent", UserAgent)
		return req, nil
	})
	if err != nil {
		return robotsEntry{}, err
	}
	defer resp.Body.Close()

	now := time.Now()
	if resp.StatusCode == http.StatusNotFound {
		return robotsEntry{allowAll: true, fetchedAt: now, lastUsed: now}, nil
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return robotsEntry{}, fmt.Errorf("robots.txt returned HTTP status %d", resp.StatusCode)
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, MaxResponseBytes+1))
	if err != nil {
		return robotsEntry{}, err
	}
	if len(body) > MaxResponseBytes {
		return robotsEntry{}, fmt.Errorf("robots.txt exceeds %d bytes", MaxResponseBytes)
	}
	return robotsEntry{body: string(body), fetchedAt: now, lastUsed: now}, nil
}

func (f *Fetcher) storeRobots(origin string, entry robotsEntry) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.robots == nil {
		f.robots = map[string]robotsEntry{}
	}
	if entry.lastUsed.IsZero() {
		entry.lastUsed = time.Now()
	}
	if _, exists := f.robots[origin]; !exists {
		evictOldest(f.robots, MaxRobotsCacheSize, func(r robotsEntry) time.Time { return r.lastUsed })
	}
	f.robots[origin] = entry
}
