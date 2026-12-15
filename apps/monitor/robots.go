package monitor

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
)

type robotsHTTPClientContextKey struct{}

// IsAllowedByRobots checks the origin's robots.txt for the requested URL.
func IsAllowedByRobots(ctx context.Context, rawURL string) (bool, error) {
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

	robotsURL := &url.URL{
		Scheme: u.Scheme,
		Host:   u.Host,
		Path:   "/robots.txt",
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, robotsURL.String(), nil)
	if err != nil {
		return false, err
	}
	req.Header.Set("User-Agent", UserAgent)

	client := http.DefaultClient
	if contextClient, ok := ctx.Value(robotsHTTPClientContextKey{}).(*http.Client); ok && contextClient != nil {
		client = contextClient
	}
	resp, err := client.Do(req)
	if err != nil {
		return false, err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotFound {
		return true, nil
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return false, fmt.Errorf("robots.txt returned HTTP status %d", resp.StatusCode)
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, MaxResponseBytes+1))
	if err != nil {
		return false, err
	}
	if len(body) > MaxResponseBytes {
		return false, fmt.Errorf("robots.txt exceeds %d bytes", MaxResponseBytes)
	}

	path := u.EscapedPath()
	if path == "" {
		path = "/"
	}
	if u.RawQuery != "" {
		path += "?" + u.RawQuery
	}
	return isAllowedByRobotsRules(string(body), path), nil
}
