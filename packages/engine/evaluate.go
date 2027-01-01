package engine

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math"
	"math/big"
	"sort"
)

// Evaluate deterministically evaluates a Rulepack against Inputs at an ISO date (YYYY-MM-DD).
// No wall clock, RNG, or map iteration order affects the output (Invariant I1).
// Callers evaluating the same rulepack repeatedly should Compile it once and
// use (*CompiledRulepack).Evaluate instead of re-parsing on every call.
func Evaluate(rp *Rulepack, in Inputs, asOf string, opt Options) (Decision, error) {
	compiled, err := Compile(rp)
	if err != nil {
		return Decision{}, err
	}
	return compiled.Evaluate(in, asOf, opt)
}

// Evaluate runs a compiled rulepack against Inputs at an ISO date
// (YYYY-MM-DD), validating provided values against the declared input specs.
func (c *CompiledRulepack) Evaluate(in Inputs, asOf string, opt Options) (Decision, error) {
	return c.evaluate(in, asOf, opt, bundleEffects{})
}

func (c *CompiledRulepack) evaluate(in Inputs, asOf string, opt Options, effects bundleEffects) (Decision, error) {
	rp := c.rp
	if _, _, _, err := parseISODate(asOf); err != nil {
		return Decision{}, errors.New("as_of must be YYYY-MM-DD")
	}
	if err := c.validateInputs(in); err != nil {
		return Decision{}, err
	}
	in = withoutReservedAsOf(in)

	dec := Decision{
		SchemeID:       rp.ID,
		Version:        rp.Version,
		Status:         rp.Status,
		AsOf:           asOf,
		MissingInputs:  []string{},
		Criteria:       []CriterionResult{},
		Verify:         append([]VerifyItem{}, c.verify...),
		Assurance:      c.assuranceFor(in, opt.Provenances),
		RulepackDigest: c.digest,
	}

	// 1. Check effective interval.
	if !rp.Effective.contains(asOf) {
		dec.Outcome = OutcomeNotInForce
		dec.DecisionDigest = computeDecisionDigest(c.digest, in, asOf, &dec)
		return dec, nil
	}

	// 2. Build evaluation environment with inputs and effective-dated
	// parameters. Derived/criteria ASTs come from Compile.
	env := make(map[string]any, len(in)+len(rp.Parameters)+1)
	env["as_of"] = asOf
	for k, v := range in {
		if m, ok := asMoney(v); ok {
			env[k] = m
		} else {
			env[k] = v
		}
	}
	for _, spec := range rp.Inputs {
		if spec.Type != "decimal" {
			continue
		}
		v, ok := env[spec.ID]
		if !ok || v == nil {
			continue
		}
		if d, dok := toDecimal(v); dok {
			env[spec.ID] = d
		}
	}
	for _, p := range rp.Parameters {
		if v, ok := resolveParameterValue(p, asOf); ok {
			if m, mok := asMoney(v); mok {
				env[p.ID] = m
			} else if p.Type == "decimal" {
				if d, dok := toDecimal(v); dok {
					env[p.ID] = d
				} else {
					env[p.ID] = v
				}
			} else {
				env[p.ID] = v
			}
		}
	}

	// 3. Evaluate each require/exclude criterion under Kleene K3. One
	// evalCtx is shared across criteria so derived values memoize for the
	// whole evaluation; fuel is therefore a per-evaluation budget.
	ctx := &evalCtx{
		env:     env,
		derived: c.derived,
		memo:    make(map[string]k3Val, len(c.derived)),
		active:  make(map[string]bool, len(c.derived)),
	}
	missingSet := make(map[string]struct{})
	hasIneligible := effects.blockers.state == TriTrue
	hasUnknown := effects.blockers.state == TriUnknown
	for field := range effects.blockers.missing {
		missingSet[field] = struct{}{}
	}

	for _, cc := range c.criteria {
		crit := cc.criterion
		if crit.Kind == "verify" {
			continue
		}
		passport := effects.passports[crit.ID]
		var kv k3Val
		if passport.state == TriTrue {
			kv = knownVal(true)
		} else {
			var err error
			kv, err = ctx.eval(cc.ast)
			if err != nil {
				return Decision{}, err
			}
			if passport.state == TriUnknown && kv.known && kv.val == false {
				kv = unknownVal()
			}
		}

		var tri Tri
		var used []string
		if !kv.known {
			tri = TriUnknown
			hasUnknown = true
			for k := range kv.deps {
				if _, isDerived := c.derived[k]; !isDerived && k != "as_of" {
					missingSet[k] = struct{}{}
				}
			}
			for field := range passport.missing {
				missingSet[field] = struct{}{}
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
			if (crit.Kind == "require" && tri == TriFalse) || (crit.Kind == "exclude" && tri == TriTrue) {
				hasIneligible = true
			}
		}

		dec.Criteria = append(dec.Criteria, CriterionResult{
			ID:         crit.ID,
			Kind:       crit.Kind,
			SourceID:   crit.Source,
			Clause:     crit.Clause,
			ReasonKey:  crit.ReasonKey,
			Result:     tri,
			InputsUsed: used,
		})
	}

	switch {
	case hasIneligible:
		dec.Outcome = OutcomeIneligible
		if opt.IncludeHints {
			dec.Hints = computeHints(c, in, asOf)
		}
	case hasUnknown:
		dec.Outcome = OutcomeNeedsInfo
		dec.MissingInputs = sortedKeys(missingSet)
	default:
		dec.Outcome = OutcomeEligible
	}

	dec.DecisionDigest = computeDecisionDigest(c.digest, in, asOf, &dec)
	return dec, nil
}

// toInt64 converts integral values only. A non-integer float is rejected
// rather than silently truncated (1.9 must not become 1 in a money/int
// comparison); use Decimal for fractional values.
func toInt64(v any) (int64, bool) {
	switch n := v.(type) {
	case int:
		return int64(n), true
	case int64:
		return n, true
	case float64:
		if math.IsNaN(n) || math.IsInf(n, 0) || n != math.Trunc(n) ||
			n < math.MinInt64 || n >= 9223372036854775808.0 { // 2^63, first float above MaxInt64
			return 0, false
		}
		return int64(n), true
	case json.Number:
		if i, err := n.Int64(); err == nil {
			return i, true
		}
		rat, ok := new(big.Rat).SetString(string(n))
		if !ok || !rat.IsInt() || !rat.Num().IsInt64() {
			return 0, false
		}
		return rat.Num().Int64(), true
	case Decimal:
		if n.Normalize().Scale == 0 {
			return n.Normalize().Scaled, true
		}
		return 0, false
	default:
		return 0, false
	}
}

const decisionDigestDomain = "kenri:decision_digest:v1\x00"

// computeDecisionDigest binds the digest to everything a reader relies on:
// the rulepack, the inputs, the date, and the resulting outcome, per-
// criterion results, verify list, and assurance — not just the outcome.
// It uses an explicit domain-separation prefix so unrelated JSON hashes
// cannot collide with a decision digest.
// withoutReservedAsOf drops a caller-supplied "as_of" binding. The engine
// binds as_of to the evaluation date itself, as Screen and ScreenExplicit do
// (reservedScreenInputs), so a caller input must not override it inside
// expressions or change the decision digest. The caller's map is not modified.
func withoutReservedAsOf(in Inputs) Inputs {
	if _, ok := in["as_of"]; !ok {
		return in
	}
	out := make(Inputs, len(in)-1)
	for k, v := range in {
		if k != "as_of" {
			out[k] = v
		}
	}
	return out
}

func computeDecisionDigest(rpDigest string, in Inputs, asOf string, dec *Decision) string {
	keys := make([]string, 0, len(in))
	for k := range in {
		keys = append(keys, k)
	}
	sort.Strings(keys)

	ordered := make([]any, 0, len(keys)*2)
	for _, k := range keys {
		ordered = append(ordered, k, in[k])
	}
	criteria := dec.Criteria
	if criteria == nil {
		criteria = []CriterionResult{}
	}
	verify := dec.Verify
	if verify == nil {
		verify = []VerifyItem{}
	}
	return sha256HexDomainJSON(decisionDigestDomain, struct {
		RulepackDigest string            `json:"rulepack_digest"`
		Inputs         []any             `json:"inputs"`
		AsOf           string            `json:"as_of"`
		Outcome        Outcome           `json:"outcome"`
		Criteria       []CriterionResult `json:"criteria"`
		Verify         []VerifyItem      `json:"verify"`
		Assurance      string            `json:"assurance"`
	}{
		RulepackDigest: rpDigest,
		Inputs:         ordered,
		AsOf:           asOf,
		Outcome:        dec.Outcome,
		Criteria:       criteria,
		Verify:         verify,
		Assurance:      dec.Assurance,
	})
}

func sha256HexJSON(v any) (string, error) {
	b, err := json.Marshal(v)
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:]), nil
}

func sha256HexDomainJSON(domain string, v any) string {
	b, _ := json.Marshal(v)
	h := sha256.New()
	_, _ = h.Write([]byte(domain))
	_, _ = h.Write(b)
	return hex.EncodeToString(h.Sum(nil))
}
