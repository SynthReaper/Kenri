package monitor

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"mime"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const (
	MaxResponseBytes = 2 << 20 // 2 MB
	UserAgent        = "KenriSourceMonitor/0.1 (+https://github.com/SynthReaper/Kenri)"
)

// Fetcher performs allowlisted, SSRF-safe HTTP fetches of official source pages.
type Fetcher struct {
	AllowedHosts map[string]bool
	Client       *http.Client
}

// NewFetcher builds a Fetcher with DNS/IP SSRF protections on both initial and redirect hops.
func NewFetcher(allowedHosts []string) *Fetcher {
	allow := make(map[string]bool, len(allowedHosts))
	for _, h := range allowedHosts {
		allow[strings.ToLower(strings.TrimSpace(h))] = true
	}
	f := &Fetcher{AllowedHosts: allow}
	dialer := &net.Dialer{Timeout: 5 * time.Second}
	tr := &http.Transport{
		DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			host, port, err := net.SplitHostPort(addr)
			if err != nil {
				return nil, err
			}
			ips, err := net.DefaultResolver.LookupIPAddr(ctx, host)
			if err != nil {
				return nil, err
			}
			if len(ips) == 0 {
				return nil, fmt.Errorf("no IP addresses for host %s", host)
			}
			var lastErr error
			for _, ip := range ips {
				if isBlockedIP(ip.IP) {
					continue
				}
				conn, err := dialer.DialContext(ctx, network, net.JoinHostPort(ip.IP.String(), port))
				if err == nil {
					return conn, nil
				}
				lastErr = err
			}
			if lastErr != nil {
				return nil, lastErr
			}
			return nil, fmt.Errorf("no reachable public IP for host %s", host)
		},
	}
	f.Client = &http.Client{
		Timeout:   10 * time.Second,
		Transport: tr,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 5 {
				return errors.New("too many redirects")
			}
			return f.validateURL(req.URL)
		},
	}
	return f
}

func isBlockedIP(ip net.IP) bool {
	return ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsUnspecified() || ip.IsMulticast()
}

func (f *Fetcher) validateURL(u *url.URL) error {
	if u.Scheme != "https" && u.Scheme != "http" {
		return fmt.Errorf("unsupported scheme %q", u.Scheme)
	}
	host := strings.ToLower(u.Hostname())
	if !f.AllowedHosts[host] {
		return fmt.Errorf("host %q not in allowlist", host)
	}
	if ip := net.ParseIP(host); ip != nil && isBlockedIP(ip) {
		return fmt.Errorf("blocked IP literal %s", host)
	}
	return nil
}

// FetchDigest fetches an allowlisted URL and returns a SHA-256 digest.
// HTML responses are normalized before hashing.
// Non-HTML responses are hashed as raw bytes.

func (f *Fetcher) FetchDigest(ctx context.Context, rawURL string) (string, error) {
	u, err := url.Parse(rawURL)
	if err != nil {
		return "", err
	}
	if err := f.validateURL(u); err != nil {
		return "", err
	}
	ctx = context.WithValue(ctx, robotsHTTPClientContextKey{}, f.Client)
	allowed, err := IsAllowedByRobots(ctx, rawURL)
	if err != nil {
		return "", fmt.Errorf("robots check failed: %w", err)
	}
	if !allowed {
		return "", fmt.Errorf("disallowed by robots.txt")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", UserAgent)
	resp, err := f.Client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("unexpected HTTP status %d", resp.StatusCode)
	}
	body, err := io.ReadAll(
		io.LimitReader(resp.Body, MaxResponseBytes+1),
	)
	if err != nil {
		return "", err
	}

	if len(body) > MaxResponseBytes {
		return "", fmt.Errorf(
			"source response exceeds %d bytes",
			MaxResponseBytes,
		)
	}

	contentType, _, _ := mime.ParseMediaType(
		resp.Header.Get("Content-Type"),
	)

	if contentType == "text/html" ||
		contentType == "application/xhtml+xml" {
		return NormalizeAndHash(string(body)), nil
	}

	sum := sha256.Sum256(body)
	return hex.EncodeToString(sum[:]), nil
}
