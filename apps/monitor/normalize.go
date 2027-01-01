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
	// Browsers also end a comment at "--!>" and treat "<!-->" and "<!--->" as
	// empty comments. Matching those stops a comment from hiding real text.
	reComment = regexp.MustCompile(`(?s)<!--(?:-?>|.*?--!?>)`)
	reTags    = regexp.MustCompile(`<[^>]+>`)
	reSpace   = regexp.MustCompile(`\s+`)
)

// NormalizeAndHash strips scripts, styles, comments, and tags before SHA-256 hashing (#66).
// Scripts and styles go first because their code may contain "<!--".
func NormalizeAndHash(html string) string {
	s := reScript.ReplaceAllString(html, " ")
	s = reStyle.ReplaceAllString(s, " ")
	s = reComment.ReplaceAllString(s, " ")
	s = reTags.ReplaceAllString(s, " ")
	s = strings.TrimSpace(reSpace.ReplaceAllString(s, " "))
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

func matchesRobotsPattern(pattern, path string) bool {
	pattern = normalizeUnreservedPercentEscapes(pattern)
	path = normalizeUnreservedPercentEscapes(path)

	anchored := strings.HasSuffix(pattern, "$")
	pattern = strings.TrimSuffix(pattern, "$")

	parts := strings.Split(pattern, "*")
	if !strings.HasPrefix(path, parts[0]) {
		return false
	}
	if len(parts) == 1 {
		if anchored {
			return path == parts[0]
		}
		return true
	}

	pos := len(parts[0])
	for i := 1; i < len(parts); i++ {
		part := parts[i]
		if i == len(parts)-1 && anchored {
			return strings.HasSuffix(path[pos:], part)
		}
		idx := strings.Index(path[pos:], part)
		if idx < 0 {
			return false
		}
		pos += idx + len(part)
	}
	return true
}

func normalizeUnreservedPercentEscapes(value string) string {
	var normalized strings.Builder
	normalized.Grow(len(value))

	for i := 0; i < len(value); i++ {
		if value[i] != '%' || i+2 >= len(value) {
			normalized.WriteByte(value[i])
			continue
		}
		high, highOK := hexDigit(value[i+1])
		low, lowOK := hexDigit(value[i+2])
		if !highOK || !lowOK {
			normalized.WriteByte(value[i])
			continue
		}
		decoded := high<<4 | low
		if isUnreservedByte(decoded) {
			normalized.WriteByte(decoded)
			i += 2
			continue
		}
		normalized.WriteString(value[i : i+3])
		i += 2
	}
	return normalized.String()
}

func hexDigit(char byte) (byte, bool) {
	switch {
	case char >= '0' && char <= '9':
		return char - '0', true
	case char >= 'a' && char <= 'f':
		return char - 'a' + 10, true
	case char >= 'A' && char <= 'F':
		return char - 'A' + 10, true
	default:
		return 0, false
	}
}

func isUnreservedByte(char byte) bool {
	return char >= 'a' && char <= 'z' ||
		char >= 'A' && char <= 'Z' ||
		char >= '0' && char <= '9' ||
		char == '-' || char == '.' || char == '_' || char == '~'
}

type robotsRule struct {
	path  string
	allow bool
}

func isAllowedByRules(path string, rules []robotsRule) bool {
	var bestAllowLen, bestDisallowLen int
	hasAllow, hasDisallow := false, false

	for _, r := range rules {
		if !matchesRobotsPattern(r.path, path) {
			continue
		}
		l := len(normalizeUnreservedPercentEscapes(r.path))
		if r.allow {
			if l > bestAllowLen {
				bestAllowLen = l
				hasAllow = true
			}
		} else {
			if l > bestDisallowLen {
				bestDisallowLen = l
				hasDisallow = true
			}
		}
	}

	if hasAllow && bestAllowLen >= bestDisallowLen {
		return true
	}
	if hasDisallow {
		return false
	}
	return true
}

// robotsProductToken is the product token of our User-Agent header, derived
// from UserAgent so the two cannot drift apart. RFC 9309 group matching is
// by product token, case-insensitively.
var robotsProductToken = strings.ToLower(strings.SplitN(UserAgent, "/", 2)[0])

// matchesRobotsProductToken reports whether a User-agent group value names
// this crawler. A version suffix ("KenriSourceMonitor/0.1") still names the
// same product token; a merely similar name ("KenriSourceMonitorBot") does not.
func matchesRobotsProductToken(agent string) bool {
	agent = strings.TrimSpace(strings.ToLower(agent))
	agent = strings.SplitN(agent, "/", 2)[0]
	return agent == robotsProductToken
}

// isAllowedByRobotsRules checks Allow and Disallow rules for this crawler.
// Per RFC 9309 section 2.2.1, a group naming our product token
// (KenriSourceMonitor) takes precedence over the "*" group: when such a
// group exists, only its rules apply, even if it carries no rules at all.
// Rules from multiple groups for the same token are combined.
func isAllowedByRobotsRules(robotsTxt, path string) bool {
	var specificRules, starRules []robotsRule
	sawSpecificGroup := false
	// Membership of the group currently being read. Consecutive User-agent
	// lines form one group; the next User-agent line after an Allow or
	// Disallow rule starts a new group. Other records (Sitemap,
	// Crawl-delay, ...) do not terminate a group (RFC 9309 section 2.2.4).
	groupSpecific, groupStar, groupHasDirectives := false, false, false
	for _, raw := range strings.Split(strings.ReplaceAll(robotsTxt, "\r\n", "\n"), "\n") {
		line := raw
		if i := strings.Index(line, "#"); i >= 0 {
			line = line[:i]
		}
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		lower := strings.ToLower(line)
		if strings.HasPrefix(lower, "user-agent:") {
			if groupHasDirectives {
				groupSpecific, groupStar, groupHasDirectives = false, false, false
			}
			agent := strings.TrimSpace(line[len("user-agent:"):])
			switch {
			case matchesRobotsProductToken(agent):
				groupSpecific = true
				sawSpecificGroup = true
			case agent == "*":
				groupStar = true
			}
			continue
		}
		if !strings.Contains(line, ":") {
			continue
		}
		var rule robotsRule
		switch {
		case strings.HasPrefix(lower, "allow:"):
			groupHasDirectives = true
			rule = robotsRule{path: strings.TrimSpace(line[len("allow:"):]), allow: true}
		case strings.HasPrefix(lower, "disallow:"):
			groupHasDirectives = true
			rule = robotsRule{path: strings.TrimSpace(line[len("disallow:"):])}
		default:
			// Other directives (Crawl-delay, Sitemap, ...) do not
			// affect allow/disallow evaluation.
			continue
		}
		if rule.path == "" {
			continue
		}
		switch {
		case groupSpecific:
			specificRules = append(specificRules, rule)
		case groupStar:
			starRules = append(starRules, rule)
		}
	}
	if sawSpecificGroup {
		return isAllowedByRules(path, specificRules)
	}
	return isAllowedByRules(path, starRules)
}
