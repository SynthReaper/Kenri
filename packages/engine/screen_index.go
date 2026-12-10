package engine

import "strings"

// SchemeIndex pre-indexes rulepacks by jurisdiction.
type SchemeIndex struct {
	ByJurisdiction map[string][]*Rulepack
}

func normalizeJurisdiction(jurisdiction string) string {
	return strings.ToUpper(
		strings.TrimSpace(jurisdiction),
	)
}

// BuildSchemeIndex builds an index grouped by
// normalized jurisdiction.
func BuildSchemeIndex(rps []*Rulepack) *SchemeIndex {
	idx := &SchemeIndex{
		ByJurisdiction: make(map[string][]*Rulepack),
	}

	for _, rp := range rps {
		jurisdiction := normalizeJurisdiction(
			rp.Jurisdiction,
		)

		idx.ByJurisdiction[jurisdiction] = append(
			idx.ByJurisdiction[jurisdiction],
			rp,
		)
	}

	return idx
}

// reservedScreenInputs identifies engine-controlled bindings.
func reservedScreenInputs(rp *Rulepack) map[string]bool {
	reserved := map[string]bool{
		"as_of": true,
	}

	for _, derived := range rp.Derived {
		reserved[derived.ID] = true
	}

	for _, parameter := range rp.Parameters {
		reserved[parameter.ID] = true
	}

	return reserved
}

// declaredScreenInputs applies the strict catalog policy.
func declaredScreenInputs(rp *Rulepack, in Inputs) Inputs {
	filtered := make(Inputs)
	reserved := reservedScreenInputs(rp)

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

// explicitScreenInputs preserves legacy non-reserved inputs.
func explicitScreenInputs(rp *Rulepack, in Inputs) Inputs {
	filtered := make(Inputs)
	reserved := reservedScreenInputs(rp)

	for key, value := range in {
		if !reserved[key] {
			filtered[key] = value
		}
	}

	return filtered
}

// Screen evaluates catalog rulepacks using declared inputs only.
func (idx *SchemeIndex) Screen(
	jurisdiction string,
	in Inputs,
	asOf string,
	opt Options,
) ([]Decision, error) {
	return idx.screen(
		jurisdiction,
		in,
		asOf,
		opt,
		declaredScreenInputs,
	)
}

// ScreenExplicit evaluates caller-supplied rulepacks while
// preserving legacy non-reserved inputs.
func (idx *SchemeIndex) ScreenExplicit(
	jurisdiction string,
	in Inputs,
	asOf string,
	opt Options,
) ([]Decision, error) {
	return idx.screen(
		jurisdiction,
		in,
		asOf,
		opt,
		explicitScreenInputs,
	)
}

func (idx *SchemeIndex) screen(
	jurisdiction string,
	in Inputs,
	asOf string,
	opt Options,
	filterInputs func(*Rulepack, Inputs) Inputs,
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
		filteredInputs := filterInputs(rp, in)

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
