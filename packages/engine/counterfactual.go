package engine

import "sort"

// computeHints runs deterministic single-input counterfactual search over mutable inputs.
func computeHints(rp *Rulepack, in Inputs, asOf string) []Hint {
	var hints []Hint
	paramVals := make([]int64, 0, len(rp.Parameters))
	for _, p := range rp.Parameters {
		if v, ok := resolveParameterValue(p, asOf); ok {
			if n, ok := toInt64(v); ok {
				paramVals = append(paramVals, n)
			}
		}
	}

	for _, spec := range rp.Inputs {
		if !spec.Mutable {
			continue
		}
		var candidates []struct {
			change string
			val    any
		}
		switch spec.Type {
		case "bool":
			cur, ok := in[spec.ID].(bool)
			if ok {
				candidates = append(candidates, struct {
					change string
					val    any
				}{"set_to", !cur})
			} else {
				candidates = append(candidates, struct {
					change string
					val    any
				}{"set_to", true})
			}
		case "enum":
			for _, ev := range spec.Values {
				candidates = append(candidates, struct {
					change string
					val    any
				}{"set_to", ev})
			}
		case "int", "money", "decimal":
			for _, pv := range paramVals {
				candidates = append(candidates,
					struct {
						change string
						val    any
					}{"at_most", pv},
					struct {
						change string
						val    any
					}{"at_least", pv + 1},
				)
			}
		}

		for _, cand := range candidates {
			cloned := make(Inputs, len(in)+1)
			for k, v := range in {
				cloned[k] = v
			}
			cloned[spec.ID] = cand.val
			dec, err := Evaluate(rp, cloned, asOf, Options{IncludeHints: false})
			if err == nil && dec.Outcome == OutcomeEligible {
				hints = append(hints, Hint{
					Field:      spec.ID,
					Change:     cand.change,
					Value:      cand.val,
					MessageKey: "hint." + spec.ID,
				})
				break
			}
		}
	}

	sort.Slice(hints, func(i, j int) bool {
		return hints[i].Field < hints[j].Field
	})
	return hints
}
