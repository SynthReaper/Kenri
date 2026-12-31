package rpfile

import (
	"encoding/json"
	"fmt"
	"sort"
	"strings"

	"github.com/SynthReaper/Kenri/packages/engine"
)

func loadInteractions(doc *Document, lines []string, start int) (int, error) {
	var current *engine.Interaction
	var seen map[string]bool
	itemIndent := 0
	for i := start; i < len(lines); i++ {
		line := lines[i]
		content := strings.TrimSpace(line)
		if content == "" || strings.HasPrefix(content, "#") {
			continue
		}
		indent := countIndent(line)
		isItem := content == "-" || strings.HasPrefix(content, "- ") || strings.HasPrefix(content, "-\t")
		if indent == 0 && !isItem {
			return i, nil
		}
		if isItem && (indent == 0 || indent == 2) {
			if current != nil && indent != itemIndent {
				return i, fmt.Errorf("%s:%d: inconsistent indentation for interaction list item", doc.Path, i+1)
			}
			itemIndent = indent
			doc.Rulepack.Interactions = append(doc.Rulepack.Interactions, engine.Interaction{})
			current = &doc.Rulepack.Interactions[len(doc.Rulepack.Interactions)-1]
			seen = make(map[string]bool)
			content = strings.TrimSpace(content[1:])
			if content == "" || strings.HasPrefix(content, "#") {
				continue
			}
		} else if current == nil || indent != itemIndent+2 {
			return i, fmt.Errorf("%s:%d: expected an interaction list item or field", doc.Path, i+1)
		}

		key, value := splitKV(content)
		value = stripInteractionComment(value)
		if seen[key] || value == "" {
			return i, fmt.Errorf("%s:%d: missing value or duplicate field %q in interaction", doc.Path, i+1, key)
		}
		seen[key] = true
		value, err := interactionScalar(value)
		if err != nil {
			return i, fmt.Errorf("%s:%d: invalid interaction field %q: %w", doc.Path, i+1, key, err)
		}
		switch key {
		case "type":
			current.Type = engine.InteractionType(value)
		case "scheme_id":
			current.SchemeID = value
		case "criterion_id":
			current.CriterionID = value
		case "note":
			current.Note = value
		default:
			return i, fmt.Errorf("%s:%d: unknown interaction field %q", doc.Path, i+1, key)
		}
	}
	return len(lines), nil
}

func stripInteractionComment(value string) string {
	if strings.HasPrefix(value, "\"") || strings.HasPrefix(value, "'") {
		return strings.TrimSpace(stripComment(value))
	}
	for i := 0; i < len(value); i++ {
		if value[i] == '#' && (i == 0 || value[i-1] == ' ' || value[i-1] == '\t') {
			return strings.TrimSpace(value[:i])
		}
	}
	return value
}

func interactionScalar(value string) (string, error) {
	switch value[0] {
	case '"':
		var decoded string
		err := json.Unmarshal([]byte(value), &decoded)
		return decoded, err
	case '\'':
		if len(value) >= 2 && value[len(value)-1] == '\'' {
			inner := value[1 : len(value)-1]
			if !strings.ContainsRune(strings.ReplaceAll(inner, "''", ""), '\'') {
				return strings.ReplaceAll(inner, "''", "'"), nil
			}
		}
		return "", fmt.Errorf("expected a single-quoted string with any apostrophes doubled")
	default:
		return value, nil
	}
}

// An eligibility cycle can first appear only when a participating version
// starts. Check the co-effective packs at each such boundary.
func lintInteractionCycles(docs []*Document) []string {
	related := make(map[string]bool)
	for _, doc := range docs {
		rp := &doc.Rulepack
		for _, rel := range rp.Interactions {
			related[rp.ID] = true
			related[rel.SchemeID] = true
		}
	}
	if len(related) == 0 {
		return nil
	}
	startDates := make(map[string]bool)
	var candidates []*engine.Rulepack
	for _, doc := range docs {
		rp := &doc.Rulepack
		if related[rp.ID] && isISODate(rp.Effective.From) && engine.ValidateInteractions(rp) == nil {
			candidates = append(candidates, rp)
			startDates[rp.Effective.From] = true
		}
	}
	dates := make([]string, 0, len(startDates))
	for date := range startDates {
		dates = append(dates, date)
	}
	sort.Strings(dates)
	for _, date := range dates {
		var active []*engine.Rulepack
		for _, rp := range candidates {
			if rp.Effective.From <= date && (rp.Effective.To == nil || date <= *rp.Effective.To) {
				active = append(active, rp)
			}
		}
		if err := engine.ValidateInteractionGraph(active); err != nil {
			return []string{fmt.Sprintf("interactions on %s: %v", date, err)}
		}
	}
	return nil
}
