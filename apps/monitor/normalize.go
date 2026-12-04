package monitor

import (
	"crypto/sha256"
	"encoding/hex"
	"regexp"
	"strings"
)

var (
	reScript = regexp.MustCompile(`(?is)<script[^>]*>.*?</script>`)
	reStyle  = regexp.MustCompile(`(?is)<style[^>]*>.*?</style>`)
	reTags   = regexp.MustCompile(`<[^>]+>`)
	reSpace  = regexp.MustCompile(`\s+`)
)

// NormalizeAndHash strips scripts, styles, and tags before SHA-256 hashing (#66).
func NormalizeAndHash(html string) string {
	s := reScript.ReplaceAllString(html, " ")
	s = reStyle.ReplaceAllString(s, " ")
	s = reTags.ReplaceAllString(s, " ")
	s = strings.TrimSpace(reSpace.ReplaceAllString(s, " "))
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

// IsAllowedByRobots checks Disallow rules for User-agent: * (#67).
func IsAllowedByRobots(robotsTxt, path string) bool {
	inStar := false
	for _, raw := range strings.Split(strings.ReplaceAll(robotsTxt, "\r\n", "\n"), "\n") {
		line := strings.TrimSpace(raw)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		lower := strings.ToLower(line)
		if strings.HasPrefix(lower, "user-agent:") {
			agent := strings.TrimSpace(lower[len("user-agent:"):])
			inStar = agent == "*"
			continue
		}
		if inStar && strings.HasPrefix(lower, "disallow:") {
			rule := strings.TrimSpace(line[len("disallow:"):])
			if rule != "" && strings.HasPrefix(path, rule) {
				return false
			}
		}
	}
	return true
}
