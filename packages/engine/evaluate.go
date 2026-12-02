package engine

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"sort"
)

// Evaluate deterministically evaluates a Rulepack against Inputs at an ISO date (YYYY-MM-DD).
// No wall clock, RNG, or map iteration order affects the output (Invariant I1).
func Evaluate(rp *Rulepack, in Inputs, asOf string, opt Options) (Decision, error) {
	if rp == nil {
		return Decision{}, errors.New("rulepack is nil")
	}
	if _, _, _, err := parseISODate(asOf); err != nil {
		return Decision{}, errors.New("as_of must be YYYY-MM-DD")
	}

	rpDigest := sha256HexJSON(rp)
	dec := Decision{
		SchemeID:       rp.ID,
		Version:        rp.Version,
		Status:         rp.Status,
		AsOf:           asOf,
		MissingInputs:  []string{},
		Criteria:       []CriterionResult{},
		Verify:         []VerifyItem{},
		Assurance:      AssuranceSelfDeclared,
		RulepackDigest: rpDigest,
	}

	for _, c := range rp.Criteria {
		if c.Kind == "verify" {
			dec.Verify = append(dec.Verify, VerifyItem{
				ID:       c.ID,
				TextKey:  c.TextKey,
				SourceID: c.Source,
				Clause:   c.Clause,
			})
		}
	}

	// 1. Check effective interval.
	if asOf < rp.Effective.From || (rp.Effective.To != nil && asOf > *rp.Effective.To) {
		dec.Outcome = OutcomeNotInForce
		dec.DecisionDigest = computeDecisionDigest(rpDigest, in, asOf, dec.Outcome)
		return dec, nil
	}

	// 2. Build evaluation environment with inputs, effective-dated parameters, and derived ASTs.
	env := make(map[string]any, len(in)+len(rp.Parameters)+1)
	env["as_of"] = asOf
	for k, v := range in {
		env[k] = v
	}
	for _, p := range rp.Parameters {
		if v, ok := resolveParameterValue(p, asOf); ok {
			env[p.ID] = v
		}
	}
	derivedAST := make(map[string]*exprNode, len(rp.Derived))
	for _, d := range rp.Derived {
		node, err := parseExpr(d.Expr)
		if err != nil {
			return Decision{}, err
		}
		derivedAST[d.ID] = node
	}

	// 3. Evaluate each require/exclude criterion under Kleene K3.
	missingSet := make(map[string]struct{})
	hasIneligible := false
	hasUnknown := false

	for _, c := range rp.Criteria {
		if c.Kind == "verify" {
			continue
		}
		ast, err := parseExpr(c.When)
		if err != nil {
			return Decision{}, err
		}
		ctx := &evalCtx{env: env, derived: derivedAST}
		kv, err := ctx.eval(ast)
		if err != nil {
			return Decision{}, err
		}

		var tri Tri
		var used []string
		if !kv.known {
			tri = TriUnknown
			hasUnknown = true
			for k := range kv.deps {
				if _, isDerived := derivedAST[k]; !isDerived && k != "as_of" {
					missingSet[k] = struct{}{}
				}
			}
		} else {
			b, ok := kv.val.(bool)
			if !ok {
				return Decision{}, errors.New("criterion expression must evaluate to bool")
			}
			if b {
				tri = TriTrue
			} else {
				tri = TriFalse
			}
			used = sortedKeys(kv.deps)
			if (c.Kind == "require" && tri == TriFalse) || (c.Kind == "exclude" && tri == TriTrue) {
				hasIneligible = true
			}
		}

		dec.Criteria = append(dec.Criteria, CriterionResult{
			ID:         c.ID,
			Kind:       c.Kind,
			SourceID:   c.Source,
			Clause:     c.Clause,
			ReasonKey:  c.ReasonKey,
			Result:     tri,
			InputsUsed: used,
		})
	}

	switch {
	case hasIneligible:
		dec.Outcome = OutcomeIneligible
		if opt.IncludeHints {
			dec.Hints = computeHints(rp, in, asOf)
		}
	case hasUnknown:
		dec.Outcome = OutcomeNeedsInfo
		dec.MissingInputs = sortedKeys(missingSet)
	default:
		dec.Outcome = OutcomeEligible
	}

	dec.DecisionDigest = computeDecisionDigest(rpDigest, in, asOf, dec.Outcome)
	return dec, nil
}

func toInt64(v any) (int64, bool) {
	switch n := v.(type) {
	case int:
		return int64(n), true
	case int64:
		return n, true
	case float64:
		return int64(n), true
	default:
		return 0, false
	}
}

func computeDecisionDigest(rpDigest string, in Inputs, asOf string, outcome Outcome) string {
	keys := make([]string, 0, len(in))
	for k := range in {
		keys = append(keys, k)
	}
	sort.Strings(keys)

	ordered := make([]any, 0, len(keys)*2)
	for _, k := range keys {
		ordered = append(ordered, k, in[k])
	}
	return sha256HexJSON(struct {
		RulepackDigest string  `json:"rulepack_digest"`
		Inputs         []any   `json:"inputs"`
		AsOf           string  `json:"as_of"`
		Outcome        Outcome `json:"outcome"`
	}{
		RulepackDigest: rpDigest,
		Inputs:         ordered,
		AsOf:           asOf,
		Outcome:        outcome,
	})
}

func sha256HexJSON(v any) string {
	b, _ := json.Marshal(v)
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:])
}
