package monitor

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestNormalizeAndRobots(t *testing.T) {
	h1 := NormalizeAndHash(`<html><body><script>var token="123";</script><p>Income cap: 800000</p></body></html>`)
	h2 := NormalizeAndHash(`<html><body><script>var token="999";</script><p>Income   cap: 800000</p></body></html>`)
	if h1 != h2 {
		t.Fatalf("expected identical normalized hash despite script/whitespace changes")
	}

	robots := "User-agent: *\nDisallow: /private/\n"
	if isAllowedByRobotsRules(robots, "/private/doc.pdf") {
		t.Fatal("expected /private/doc.pdf to be disallowed")
	}
	if !isAllowedByRobotsRules(robots, "/public/scheme.pdf") {
		t.Fatal("expected /public/scheme.pdf to be allowed")
	}
}

func TestNormalizeAndHashStripsComments(t *testing.T) {
	tests := []struct {
		name string
		html string
		want string
	}{
		{"no comment", `<p>Income cap: 800000</p>`, "Income cap: 800000"},
		{"simple comment", `<p>Income cap: 800000</p><!-- build 123 -->`, "Income cap: 800000"},
		{"comment containing an arrow", `<!-- v1 -> v2 build 123 --><p>Income cap: 800000</p>`, "Income cap: 800000"},
		{"comment wrapping tags", `<p>Income cap: 800000</p><!-- <b>build</b> 123 -->`, "Income cap: 800000"},
		{"multi-line comment", "<!--\n<p>commit</p>\nabc123\n--><p>Income cap: 800000</p>", "Income cap: 800000"},
		{"comment wrapping a script", `<!-- <script>var a = 1;</script> > 123 --><p>Income cap: 800000</p>`, "Income cap: 800000"},
		{"text between comments is kept", `<!-- a > b --><p>Income cap: 800000</p><!-- c > d -->`, "Income cap: 800000"},
		{"comment opener inside a script", `<script>var a = "<!--";</script><p>Income cap: 800000</p><!-- x -->`, "Income cap: 800000"},
		{"empty comment does not hide text", `<!--><p>Income cap: 800000</p><!-- x -->`, "Income cap: 800000"},
		{"empty dashed comment does not hide text", `<!---><p>Income cap: 800000</p><!-- x -->`, "Income cap: 800000"},
		{"comment closed with a bang", `<!-- x --!><p>Income cap: 800000</p><!-- y -->`, "Income cap: 800000"},
		{"unclosed comment does not hide text", `<!-- x <p>Income cap: 800000</p>`, "Income cap: 800000"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got, want := NormalizeAndHash(tt.html), rawSHA256Hex(tt.want); got != want {
				t.Fatalf("NormalizeAndHash(%q) = %s, want hash of %q (%s)", tt.html, got, tt.want, want)
			}
		})
	}
}

func TestRobotsMostSpecificRule(t *testing.T) {
	tests := []struct {
		name    string
		robots  string
		path    string
		allowed bool
	}{
		{
			name:    "longer allow overrides disallow",
			robots:  "User-agent: *\nDisallow: /private/\nAllow: /private/public/",
			path:    "/private/public/doc.pdf",
			allowed: true,
		},
		{
			name:    "longer disallow overrides allow",
			robots:  "User-agent: *\nAllow: /private/\nDisallow: /private/secret/",
			path:    "/private/secret/doc.pdf",
			allowed: false,
		},
		{
			name:    "allow wins equal specificity",
			robots:  "User-agent: *\nDisallow: /private/\nAllow: /private/",
			path:    "/private/doc.pdf",
			allowed: true,
		},
		{
			name:    "inline comment is ignored",
			robots:  "User-agent: *\nDisallow: /private/ # explanation",
			path:    "/private/doc.pdf",
			allowed: false,
		},
		{
			name:    "wildcard matches",
			robots:  "User-agent: *\nDisallow: /private/*/secret",
			path:    "/private/a/b/secret",
			allowed: false,
		},
		{
			name:    "end anchor does not block longer paths",
			robots:  "User-agent: *\nDisallow: /private/file$",
			path:    "/private/file.pdf",
			allowed: true,
		},
		{
			name:    "end anchor matches exact path",
			robots:  "User-agent: *\nDisallow: /private/file$",
			path:    "/private/file",
			allowed: false,
		},
		{
			name:    "anchored allow does not override broader disallow",
			robots:  "User-agent: *\nDisallow: /private/\nAllow: /private/file$",
			path:    "/private/file.pdf",
			allowed: false,
		},
		{
			name:    "anchored allow matches exact path",
			robots:  "User-agent: *\nDisallow: /private/\nAllow: /private/file$",
			path:    "/private/file",
			allowed: true,
		},
		{
			name:    "multiple wildcards match in order",
			robots:  "User-agent: *\nDisallow: /private/*/secret/*/final",
			path:    "/private/a/secret/b/final",
			allowed: false,
		},
		{
			name:    "consecutive user agents accumulate star membership",
			robots:  "User-agent: *\nUser-agent: other\nDisallow: /private/",
			path:    "/private/doc.pdf",
			allowed: false,
		},
		{
			name:    "unreserved percent escape is normalized",
			robots:  "User-agent: *\nDisallow: /private/%70df",
			path:    "/private/pdf",
			allowed: false,
		},
		{
			name:    "reserved percent escape remains encoded",
			robots:  "User-agent: *\nDisallow: /private/%2Fsecret",
			path:    "/private//secret",
			allowed: true,
		},
		{
			name:    "encoded wildcard remains literal",
			robots:  "User-agent: *\nDisallow: /private/%2A",
			path:    "/private/foo",
			allowed: true,
		},
		{
			name:    "normalized specificity ranks before original length",
			robots:  "User-agent: *\nAllow: /%61\nDisallow: /ab",
			path:    "/ab",
			allowed: false,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := isAllowedByRobotsRules(tt.robots, tt.path); got != tt.allowed {
				t.Fatalf("isAllowedByRobotsRules(%q, %q) = %v, want %v", tt.robots, tt.path, got, tt.allowed)
			}
		})
	}
}

func TestIsAllowedByRobotsIncludesQuery(t *testing.T) {
	f := NewFetcher([]string{"example.gov.in"})
	f.Client.Transport = roundTripFunc(func(req *http.Request) (*http.Response, error) {
		if req.URL.Path != "/robots.txt" {
			t.Fatalf("robots request path = %q, want /robots.txt", req.URL.Path)
		}
		return &http.Response{
			StatusCode: http.StatusOK,
			Header:     make(http.Header),
			Body:       io.NopCloser(strings.NewReader("User-agent: *\nDisallow: /page?mode=private\n")),
		}, nil
	})

	allowed, err := f.CheckRobots(context.Background(), "https://example.gov.in/page?mode=private")
	if err != nil {
		t.Fatal(err)
	}
	if allowed {
		t.Fatal("expected query-specific robots rule to disallow request")
	}
}

func TestIsAllowedByRobots(t *testing.T) {
	robots := "User-agent: *\nDisallow: /private/\n"
	if IsAllowedByRobots(robots, "/private/doc.pdf") {
		t.Fatal("expected /private/doc.pdf to be disallowed")
	}
	if !IsAllowedByRobots(robots, "/public/doc.pdf") {
		t.Fatal("expected /public/doc.pdf to be allowed")
	}
}

func TestRobotsSpecificUserAgentGroup(t *testing.T) {
	tests := []struct {
		name    string
		robots  string
		path    string
		allowed bool
	}{
		{
			name:    "specific disallow overrides star allow",
			robots:  "User-agent: *\nAllow: /\n\nUser-agent: KenriSourceMonitor\nDisallow: /private/\n",
			path:    "/private/doc.pdf",
			allowed: false,
		},
		{
			name:    "specific group leaves other paths allowed",
			robots:  "User-agent: *\nAllow: /\n\nUser-agent: KenriSourceMonitor\nDisallow: /private/\n",
			path:    "/public/doc.pdf",
			allowed: true,
		},
		{
			name:    "specific allow overrides star disallow",
			robots:  "User-agent: *\nDisallow: /\n\nUser-agent: KenriSourceMonitor\nAllow: /\n",
			path:    "/private/doc.pdf",
			allowed: true,
		},
		{
			name:    "specific group before star group still wins",
			robots:  "User-agent: KenriSourceMonitor\nDisallow: /private/\n\nUser-agent: *\nAllow: /\n",
			path:    "/private/doc.pdf",
			allowed: false,
		},
		{
			name:    "product token match is case-insensitive",
			robots:  "User-agent: *\nAllow: /\n\nuser-agent: kenrisourcemonitor\nDisallow: /private/\n",
			path:    "/private/doc.pdf",
			allowed: false,
		},
		{
			name:    "version suffix still names the product token",
			robots:  "User-agent: *\nAllow: /\n\nUser-agent: KenriSourceMonitor/0.1\nDisallow: /private/\n",
			path:    "/private/doc.pdf",
			allowed: false,
		},
		{
			name:    "specific group with only an empty disallow overrides star disallow",
			robots:  "User-agent: KenriSourceMonitor\nDisallow:\n\nUser-agent: *\nDisallow: /\n",
			path:    "/private/doc.pdf",
			allowed: true,
		},
		{
			name:    "crawl-delay does not end the agent group",
			robots:  "User-agent: KenriSourceMonitor\nCrawl-delay: 10\n\nUser-agent: *\nDisallow: /\n",
			path:    "/private/doc.pdf",
			allowed: false,
		},
		{
			name:    "sitemap does not end the agent group",
			robots:  "User-agent: *\nSitemap: https://example.org/sitemap.xml\nUser-agent: OtherBot\nDisallow: /private/\n",
			path:    "/private/doc.pdf",
			allowed: false,
		},
		{
			name:    "multiple specific groups are combined",
			robots:  "User-agent: KenriSourceMonitor\nDisallow: /a/\n\nUser-agent: *\nAllow: /\n\nUser-agent: KenriSourceMonitor\nDisallow: /b/\n",
			path:    "/b/doc.pdf",
			allowed: false,
		},
		{
			name:    "group naming both star and specific applies",
			robots:  "User-agent: *\nUser-agent: KenriSourceMonitor\nDisallow: /private/\n",
			path:    "/private/doc.pdf",
			allowed: false,
		},
		{
			name:    "other bot group is ignored in favour of star",
			robots:  "User-agent: OtherBot\nDisallow: /\n\nUser-agent: *\nDisallow: /private/\n",
			path:    "/public/doc.pdf",
			allowed: true,
		},
		{
			name:    "similar product name does not match",
			robots:  "User-agent: KenriSourceMonitorBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n",
			path:    "/private/doc.pdf",
			allowed: true,
		},
		{
			name:    "star group still applies without a specific group",
			robots:  "User-agent: OtherBot\nAllow: /\n\nUser-agent: *\nDisallow: /private/\n",
			path:    "/private/doc.pdf",
			allowed: false,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := IsAllowedByRobots(tt.robots, tt.path); got != tt.allowed {
				t.Fatalf("IsAllowedByRobots(%q, %q) = %v, want %v", tt.robots, tt.path, got, tt.allowed)
			}
		})
	}
}
