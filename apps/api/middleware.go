package main

import (
	"fmt"
	"io"
	"net"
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
const defaultRateLimitWindow = time.Minute

type rateLimitBucket struct {
	count     int
	expiresAt time.Time
}

// RateLimiter implements a concurrency-safe,
// fixed-window per-IP rate limiter.
type RateLimiter struct {
	mu          sync.Mutex
	buckets     map[string]rateLimitBucket
	limit       int
	window      time.Duration
	now         func() time.Time
	nextCleanup time.Time
}

func NewRateLimiter(limit int) *RateLimiter {
	return NewRateLimiterWithWindow(
		limit,
		defaultRateLimitWindow,
	)
}

func NewRateLimiterWithWindow(
	limit int,
	window time.Duration,
) *RateLimiter {
	if window <= 0 {
		window = defaultRateLimitWindow
	}

	return &RateLimiter{
		buckets: make(map[string]rateLimitBucket),
		limit:   limit,
		window:  window,
		now:     time.Now,
	}
}

func (rl *RateLimiter) Allow(ip string) bool {
	rl.mu.Lock()
	defer rl.mu.Unlock()

	now := rl.now()

	// Periodically remove expired client buckets.
	if !now.Before(rl.nextCleanup) {
		for key, bucket := range rl.buckets {
			if !now.Before(bucket.expiresAt) {
				delete(rl.buckets, key)
			}
		}

		rl.nextCleanup = now.Add(rl.window)
	}

	if rl.limit <= 0 {
		return false
	}

	bucket, exists := rl.buckets[ip]

	// Start a new window when necessary.
	if !exists || !now.Before(bucket.expiresAt) {
		bucket = rateLimitBucket{
			expiresAt: now.Add(rl.window),
		}
	}

	if bucket.count >= rl.limit {
		return false
	}

	bucket.count++
	rl.buckets[ip] = bucket

	return true
}

// clientIP extracts the network peer IP without its port.
// Forwarded headers are not trusted.
func clientIP(remoteAddr string) string {
	host, _, err := net.SplitHostPort(remoteAddr)

	if err != nil {
		host = remoteAddr
	}

	if ip := net.ParseIP(host); ip != nil {
		return ip.String()
	}

	return host
}

// LogLine formats an allowlisted structured log entry with zero request-body PII (#64).
func LogLine(route string, status int, latency time.Duration) string {
	return fmt.Sprintf("route=%s status=%d latency_ms=%d", route, status, latency.Milliseconds())
}

// WrapWithMiddleware applies rate limiting, metrics,
// and concurrency-safe allowlisted logging.
func WrapWithMiddleware(
	next http.Handler,
	rl *RateLimiter,
	m *Metrics,
	logWriter io.Writer,
) http.Handler {
	var logMu sync.Mutex

	return http.HandlerFunc(
		func(w http.ResponseWriter, r *http.Request) {
			start := time.Now()

			recorder := &statusRecorder{
				ResponseWriter: w,
				status:         http.StatusOK,
			}

			completed := false

			if m != nil {
				m.TotalRequests.Add(1)
			}

			defer func() {
				if logWriter == nil {
					return
				}

				status := recorder.status

				// A handler that aborted before committing
				// a response has no actual HTTP status.
				if !completed && !recorder.wroteHeader {
					status = 0
				}

				line := LogLine(
					logRoute(r),
					status,
					time.Since(start),
				)

				if !completed {
					line += " outcome=aborted"
				}

				logMu.Lock()
				defer logMu.Unlock()

				_, _ = fmt.Fprintln(logWriter, line)
			}()

			if rl != nil && !rl.Allow(clientIP(r.RemoteAddr)) {
				if m != nil {
					m.RateLimited.Add(1)
				}

				seconds := rl.window / time.Second

				if rl.window%time.Second != 0 {
					seconds++
				}

				recorder.Header().Set(
					"Retry-After",
					fmt.Sprintf("%d", seconds),
				)

				writeError(
					recorder,
					http.StatusTooManyRequests,
					"rate_limited",
					"too many requests",
				)

				completed = true
				return
			}

			next.ServeHTTP(recorder, r)

			completed = true
		},
	)
}

// statusRecorder captures the final HTTP response status.
type statusRecorder struct {
	http.ResponseWriter
	status      int
	wroteHeader bool
}

func (sr *statusRecorder) WriteHeader(code int) {
	if sr.wroteHeader {
		return
	}

	// Informational responses do not finalize the status.
	if code >= 100 && code < 200 && code != http.StatusSwitchingProtocols {
		sr.ResponseWriter.WriteHeader(code)
		return
	}

	sr.status = code
	sr.wroteHeader = true

	sr.ResponseWriter.WriteHeader(code)
}

func (sr *statusRecorder) Write(data []byte) (int, error) {
	if !sr.wroteHeader {
		sr.WriteHeader(http.StatusOK)
	}

	return sr.ResponseWriter.Write(data)
}

func (sr *statusRecorder) Unwrap() http.ResponseWriter {
	return sr.ResponseWriter
}
func logRoute(r *http.Request) string {
	switch r.Pattern {
	case "GET /v1/schemes":
		return "/v1/schemes"

	case "GET /v1/schemes/{id}/versions":
		return "/v1/schemes/{id}/versions"

	case "POST /v1/evaluate":
		return "/v1/evaluate"

	case "POST /v1/screen":
		return "/v1/screen"

	case "POST /v1/packets":
		return "/v1/packets"

	default:
		return "unknown"
	}
}
