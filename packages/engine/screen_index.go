package engine

import "strings"

// SchemeIndex pre-indexes rulepacks by jurisdiction for fast screening.
type SchemeIndex struct {
	ByJurisdiction map[string][]*Rulepack
}

func normalizeJurisdiction(jurisdiction string) string {
	return strings.ToUpper(strings.TrimSpace(jurisdiction))
}

// BuildSchemeIndex builds an in-memory index of rulepacks
// grouped by normalized jurisdiction.
func BuildSchemeIndex(rps []*Rulepack) *SchemeIndex {
	idx := &SchemeIndex{
		ByJurisdiction: make(map[string][]*Rulepack),
	}

	for _, rp := range rps {
		jurisdiction := normalizeJurisdiction(rp.Jurisdiction)

		idx.ByJurisdiction[jurisdiction] = append(
			idx.ByJurisdiction[jurisdiction],
			rp,
		)
	}

	return idx
}

// declaredScreenInputs copies only inputs explicitly declared
// by the rulepack and excludes reserved or computed bindings.
func declaredScreenInputs(rp *Rulepack, in Inputs) Inputs {
	filtered := make(Inputs)

	reserved := map[string]bool{
		"as_of": true,
	}

	for _, derived := range rp.Derived {
		reserved[derived.ID] = true
	}

	for _, parameter := range rp.Parameters {
		reserved[parameter.ID] = true
	}

	for _, spec := range rp.Inputs {
		if reserved[spec.ID] {
			continue
		}

		if value, exists := in[spec.ID]; exists {
			filtered[spec.ID] = value
		}
	}

	return filtered
}

// Screen evaluates all indexed rulepacks for a jurisdiction
// or all rulepacks when the jurisdiction is empty.
func (idx *SchemeIndex) Screen(
	jurisdiction string,
	in Inputs,
	asOf string,
	opt Options,
) ([]Decision, error) {
	jurisdiction = normalizeJurisdiction(jurisdiction)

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
		filteredInputs := declaredScreenInputs(rp, in)

		dec, err := Evaluate(
			rp,
			filteredInputs,
			asOf,
			opt,
		)

		if err != nil {
			return nil, err
		}

		out = append(out, dec)
	}

	return out, nil
}
