package main

import (
	"bytes"
	"fmt"
	"net/http"
	"sync"
	"sync/atomic"
	"time"
)

// Metrics tracks payload-free request counts (#65).
type Metrics struct {
	TotalRequests atomic.Int64
	RateLimited   atomic.Int64
}

// RateLimiter implements a simple per-IP token bucket (#63).
type RateLimiter struct {
	mu      sync.Mutex
	buckets map[string]int
	limit   int
}

func NewRateLimiter(limit int) *RateLimiter {
	return &RateLimiter{buckets: make(map[string]int), limit: limit}
}

func (rl *RateLimiter) Allow(ip string) bool {
	rl.mu.Lock()
	defer rl.mu.Unlock()
	count := rl.buckets[ip]
	if count >= rl.limit {
		return false
	}
	rl.buckets[ip] = count + 1
	return true
}

// LogLine formats an allowlisted structured log entry with zero request-body PII (#64).
func LogLine(route string, status int, latency time.Duration) string {
	return fmt.Sprintf("route=%s status=%d latency_ms=%d", route, status, latency.Milliseconds())
}

// WrapWithMiddleware applies rate limiting, metrics, and allowlisted logging.
func WrapWithMiddleware(next http.Handler, rl *RateLimiter, m *Metrics, logBuf *bytes.Buffer) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		m.TotalRequests.Add(1)
		if rl != nil && !rl.Allow(r.RemoteAddr) {
			m.RateLimited.Add(1)
			w.Header().Set("Retry-After", "60")
			writeError(w, http.StatusTooManyRequests, "rate_limited", "too many requests")
			return
		}
		next.ServeHTTP(w, r)
		if logBuf != nil {
			logBuf.WriteString(LogLine(r.URL.Path, http.StatusOK, time.Since(start)) + "\n")
		}
	})
}
