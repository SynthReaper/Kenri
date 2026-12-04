package monitor

import "testing"

func TestNormalizeAndRobots(t *testing.T) {
	h1 := NormalizeAndHash(`<html><body><script>var token="123";</script><p>Income cap: 800000</p></body></html>`)
	h2 := NormalizeAndHash(`<html><body><script>var token="999";</script><p>Income   cap: 800000</p></body></html>`)
	if h1 != h2 {
		t.Fatalf("expected identical normalized hash despite script/whitespace changes")
	}

	robots := "User-agent: *\nDisallow: /private/\n"
	if IsAllowedByRobots(robots, "/private/doc.pdf") {
		t.Fatal("expected /private/doc.pdf to be disallowed")
	}
	if !IsAllowedByRobots(robots, "/public/scheme.pdf") {
		t.Fatal("expected /public/scheme.pdf to be allowed")
	}
}
