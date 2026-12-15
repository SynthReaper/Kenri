package engine

import (
	"errors"
	"fmt"
	"strings"
)

// OpenFiscaRequest mirrors a minimal OpenFisca entity/period payload.
type OpenFiscaRequest struct {
	Persons    map[string]map[string]map[string]any `json:"persons"`
	Households map[string]map[string]map[string]any `json:"households,omitempty"`
	Period     string                               `json:"period"`
	Person     string                               `json:"person,omitempty"`
	Household  string                               `json:"household,omitempty"`
}

// EvaluateOpenFisca adapts an OpenFisca-style entity/period payload into Kenri Inputs.
func EvaluateOpenFisca(rp *Rulepack, req OpenFiscaRequest, asOf string) (Decision, error) {
	if rp == nil {
		return Decision{}, errors.New("openfisca rulepack is nil")
	}
	if len(req.Persons) == 0 && !(req.Household != "" && rulepackUsesGroupInputs(rp)) {
		return Decision{}, errors.New("openfisca payload has no persons")
	}

	in := make(Inputs)
	if len(req.Persons) > 0 {
		personID := req.Person
		if personID == "" {
			for k := range req.Persons {
				if personID == "" || k < personID {
					personID = k
				}
			}
		}
		vars, ok := req.Persons[personID]
		if !ok {
			return Decision{}, errors.New("requested person not found in openfisca payload")
		}
		mapOpenFiscaEntity(in, vars, req.Period, asOf)
	}

	if req.Household != "" {
		vars, ok := req.Households[req.Household]
		if !ok {
			return Decision{}, fmt.Errorf("requested household %q not found in openfisca payload", req.Household)
		}
		mapOpenFiscaEntity(in, vars, req.Period, asOf)
	}

	return Evaluate(rp, in, asOf, Options{IncludeHints: true})
}

func rulepackUsesGroupInputs(rp *Rulepack) bool {
	for _, input := range rp.Inputs {
		if strings.HasPrefix(input.Type, "list<") {
			return true
		}
	}
	return false
}

func mapOpenFiscaEntity(in Inputs, vars map[string]map[string]any, period, asOf string) {
	for varName, periods := range vars {
		if v, ok := periods[period]; ok {
			in[varName] = v
		} else if v, ok := periods[asOf]; ok {
			in[varName] = v
		}
	}
}
