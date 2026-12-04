package engine

// SchemeIndex pre-indexes rulepacks by jurisdiction for fast screening (#53).
type SchemeIndex struct {
	ByJurisdiction map[string][]*Rulepack
}

// BuildSchemeIndex builds an in-memory index of rulepacks grouped by jurisdiction.
func BuildSchemeIndex(rps []*Rulepack) *SchemeIndex {
	idx := &SchemeIndex{ByJurisdiction: make(map[string][]*Rulepack)}
	for _, rp := range rps {
		idx.ByJurisdiction[rp.Jurisdiction] = append(idx.ByJurisdiction[rp.Jurisdiction], rp)
	}
	return idx
}

// Screen evaluates all indexed rulepacks for a jurisdiction (or all if empty).
func (idx *SchemeIndex) Screen(jurisdiction string, in Inputs, asOf string, opt Options) ([]Decision, error) {
	var targets []*Rulepack
	if jurisdiction != "" {
		targets = idx.ByJurisdiction[jurisdiction]
	} else {
		for _, list := range idx.ByJurisdiction {
			targets = append(targets, list...)
		}
	}
	out := make([]Decision, 0, len(targets))
	for _, rp := range targets {
		dec, err := Evaluate(rp, in, asOf, opt)
		if err != nil {
			return nil, err
		}
		out = append(out, dec)
	}
	return out, nil
}
