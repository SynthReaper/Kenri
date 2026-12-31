package engine

import (
	"errors"
	"fmt"
	"sort"
	"strings"
)

// Interaction describes a relationship with another scheme in a bundle.
type Interaction struct {
	Type        InteractionType `json:"type" yaml:"type"`
	SchemeID    string          `json:"scheme_id" yaml:"scheme_id"`
	CriterionID string          `json:"criterion_id,omitempty" yaml:"criterion_id,omitempty"`
	Note        string          `json:"note,omitempty" yaml:"note,omitempty"`
}

type InteractionType string

const (
	InteractionExcludes     InteractionType = "excludes"
	InteractionPassportedBy InteractionType = "passported_by"
	InteractionRequiresNot  InteractionType = "requires_not"
	InteractionOffsetNote   InteractionType = "offset_note"
)

// InteractionResult describes an incoming relationship. Result is the
// eligibility of the referenced scheme, or of both schemes for offset_note.
type InteractionResult struct {
	Interaction
	Result Tri `json:"result"`
}

// BundleDecision extends a decision with the relationships that affected it.
type BundleDecision struct {
	Decision
	Interactions []InteractionResult `json:"interactions,omitempty"`
}

const bundleDecisionDigestDomain = "kenri:bundle_decision_digest:v1\x00"

// ValidateInteractions checks one pack's declarations, including self cycles.
func ValidateInteractions(rp *Rulepack) error {
	if len(rp.Interactions) == 0 {
		return nil
	}
	required := make(map[string]bool)
	for _, c := range rp.Criteria {
		required[c.ID] = c.Kind == "require"
	}
	type key struct {
		kind              InteractionType
		scheme, criterion string
	}
	seen := make(map[key]bool)
	for i, rel := range rp.Interactions {
		prefix := fmt.Sprintf("scheme %q interaction %d", rp.ID, i+1)
		if rel.SchemeID == "" || strings.ContainsAny(rel.SchemeID, " \t\r\n") {
			return fmt.Errorf("%s: scheme_id must be a nonempty ID", prefix)
		}
		if rel.SchemeID == rp.ID {
			return fmt.Errorf("%s: interaction cycle: a scheme cannot reference itself", prefix)
		}
		switch rel.Type {
		case InteractionPassportedBy:
			if !required[rel.CriterionID] || rel.CriterionID == "" {
				return fmt.Errorf("%s: passported_by must name a require criterion", prefix)
			}
		case InteractionExcludes, InteractionRequiresNot, InteractionOffsetNote:
			if rel.CriterionID != "" {
				return fmt.Errorf("%s: criterion_id is only supported for passported_by", prefix)
			}
		default:
			return fmt.Errorf("%s: unknown type %q", prefix, rel.Type)
		}
		if rel.Type == InteractionOffsetNote {
			if strings.TrimSpace(rel.Note) == "" {
				return fmt.Errorf("%s: offset_note requires a note", prefix)
			}
		} else if rel.Note != "" {
			return fmt.Errorf("%s: note is only supported for offset_note", prefix)
		}
		k := key{rel.Type, rel.SchemeID, rel.CriterionID}
		if seen[k] {
			return fmt.Errorf("%s: duplicate interaction", prefix)
		}
		seen[k] = true
	}
	return nil
}

// ValidateInteractionGraph checks for cycles among the supplied packs.
// References outside this set are allowed when linting a partial corpus.
func ValidateInteractionGraph(rulepacks []*Rulepack) error {
	_, err := buildInteractionGraph(rulepacks, "", false)
	return err
}

type interactionNode struct {
	rp       *Rulepack
	incoming []Interaction
	offsets  []Interaction
	inForce  bool
}

type interactionGraph struct {
	nodes map[string]*interactionNode
	ids   []string
	order []string
}

// An empty asOf checks the supplied graph without filtering by date.
func buildInteractionGraph(rulepacks []*Rulepack, asOf string, requireReferences bool) (interactionGraph, error) {
	g := interactionGraph{nodes: make(map[string]*interactionNode, len(rulepacks))}
	for _, rp := range rulepacks {
		if rp == nil || strings.TrimSpace(rp.ID) == "" {
			return g, errors.New("bundle entries must have a scheme ID")
		}
		if g.nodes[rp.ID] != nil {
			return g, fmt.Errorf("duplicate scheme %q in bundle", rp.ID)
		}
		g.nodes[rp.ID] = &interactionNode{rp: rp, inForce: asOf == "" || rp.Effective.contains(asOf)}
		g.ids = append(g.ids, rp.ID)
	}
	sort.Strings(g.ids)
	for _, id := range g.ids {
		node := g.nodes[id]
		if err := ValidateInteractions(node.rp); err != nil {
			return g, err
		}
		for _, rel := range node.rp.Interactions {
			other, exists := g.nodes[rel.SchemeID]
			if !exists {
				if requireReferences {
					return g, fmt.Errorf("scheme %q references missing scheme %q", id, rel.SchemeID)
				}
				continue
			}
			switch rel.Type {
			case InteractionExcludes:
				// The declaring scheme blocks the named scheme.
				rel.SchemeID = id
				other.incoming = append(other.incoming, rel)
			case InteractionOffsetNote:
				node.offsets = append(node.offsets, rel)
			default:
				node.incoming = append(node.incoming, rel)
			}
		}
	}
	dependents := make(map[string][]string)
	remaining := make(map[string]int)
	for _, id := range g.ids {
		node := g.nodes[id]
		for _, rel := range node.incoming {
			if !g.dependsOn(node, rel) {
				continue
			}
			dependents[rel.SchemeID] = append(dependents[rel.SchemeID], id)
			remaining[id]++
		}
		if remaining[id] == 0 {
			g.order = append(g.order, id)
		}
	}
	for i := 0; i < len(g.order); i++ {
		for _, id := range dependents[g.order[i]] {
			remaining[id]--
			if remaining[id] == 0 {
				g.order = append(g.order, id)
			}
		}
	}
	if len(g.order) != len(g.ids) {
		var unresolved []string
		for _, id := range g.ids {
			if remaining[id] > 0 {
				unresolved = append(unresolved, id)
			}
		}
		return g, fmt.Errorf("interaction cycle detected (unresolved schemes: %s)", strings.Join(unresolved, ", "))
	}
	return g, nil
}

func (g interactionGraph) dependsOn(node *interactionNode, rel Interaction) bool {
	return node.inForce && g.nodes[rel.SchemeID].inForce
}

// EvaluateBundle evaluates one version per scheme with a shared input map.
// All referenced schemes must be present. Results are sorted by scheme ID.
// Single-scheme counterfactual hints are disabled for bundle evaluations.
func EvaluateBundle(rulepacks []*Rulepack, in Inputs, asOf string, opt Options) ([]BundleDecision, error) {
	if _, _, _, err := parseISODate(asOf); err != nil {
		return nil, errors.New("as_of must be YYYY-MM-DD")
	}
	graph, err := buildInteractionGraph(rulepacks, asOf, true)
	if err != nil {
		return nil, err
	}
	opt.IncludeHints = false
	decisions := make(map[string]Decision, len(rulepacks))
	for _, id := range graph.order {
		node := graph.nodes[id]
		compiled, err := Compile(node.rp)
		if err != nil {
			return nil, fmt.Errorf("scheme %q: %w", id, err)
		}
		var effects bundleEffects
		for _, rel := range node.incoming {
			if !graph.dependsOn(node, rel) {
				continue
			}
			dependency := decisions[rel.SchemeID]
			effects.add(rel, eligibility(dependency.Outcome), dependency.MissingInputs)
		}
		decision, err := compiled.evaluate(in, asOf, opt, effects)
		if err != nil {
			return nil, fmt.Errorf("scheme %q: %w", id, err)
		}
		decisions[id] = decision
	}

	out := make([]BundleDecision, 0, len(graph.ids))
	for _, id := range graph.ids {
		node := graph.nodes[id]
		decision := BundleDecision{Decision: decisions[id]}
		for _, rel := range node.incoming {
			state := eligibility(decisions[rel.SchemeID].Outcome)
			decision.Interactions = append(decision.Interactions, InteractionResult{Interaction: rel, Result: state})
		}
		for _, rel := range node.offsets {
			state := bothEligible(eligibility(decision.Outcome), eligibility(decisions[rel.SchemeID].Outcome))
			decision.Interactions = append(decision.Interactions, InteractionResult{Interaction: rel, Result: state})
		}
		// Bind the completed bundle output and the original decision digest,
		// which already binds the inputs and date.
		decision.DecisionDigest = sha256HexDomainJSON(bundleDecisionDigestDomain, decision)
		out = append(out, decision)
	}
	return out, nil
}

type bundleEffects struct {
	passports map[string]bundleCondition
	blockers  bundleCondition
}

type bundleCondition struct {
	state   Tri
	missing map[string]struct{}
}

// add combines alternatives with Kleene OR.
func (c bundleCondition) add(state Tri, missing []string) bundleCondition {
	switch {
	case c.state == TriTrue || state == TriTrue:
		return bundleCondition{state: TriTrue}
	case state == TriUnknown:
		if c.missing == nil {
			c.missing = make(map[string]struct{})
		}
		for _, field := range missing {
			c.missing[field] = struct{}{}
		}
		c.state = TriUnknown
	}
	return c
}

func (e *bundleEffects) add(rel Interaction, state Tri, missing []string) {
	if rel.Type == InteractionPassportedBy {
		if e.passports == nil {
			e.passports = make(map[string]bundleCondition)
		}
		e.passports[rel.CriterionID] = e.passports[rel.CriterionID].add(state, missing)
	} else {
		e.blockers = e.blockers.add(state, missing)
	}
}

func eligibility(outcome Outcome) Tri {
	switch outcome {
	case OutcomeEligible:
		return TriTrue
	case OutcomeNeedsInfo:
		return TriUnknown
	default:
		return TriFalse
	}
}

// bothEligible combines two eligibility states with Kleene AND.
func bothEligible(a, b Tri) Tri {
	if a == TriFalse || b == TriFalse {
		return TriFalse
	}
	if a == TriUnknown || b == TriUnknown {
		return TriUnknown
	}
	return TriTrue
}
