package engine

import (
	"fmt"
	"strings"
)

// Money represents an exact minor-unit monetary amount with an ISO 4217 currency code.
type Money struct {
	Amount   int64  `json:"amount"`
	Currency string `json:"currency"`
}

// Decimal represents a fixed-point decimal value scaled by 10^Scale (no IEEE-754 floats).
type Decimal struct {
	Scaled int64 `json:"scaled"`
	Scale  int   `json:"scale"`
}

// CompareMoney compares two Money values and returns an error on currency mismatch (ADR-0004).
func CompareMoney(a, b Money) (int, error) {
	if !strings.EqualFold(a.Currency, b.Currency) {
		return 0, fmt.Errorf("currency mismatch: %s vs %s", a.Currency, b.Currency)
	}
	switch {
	case a.Amount < b.Amount:
		return -1, nil
	case a.Amount > b.Amount:
		return 1, nil
	default:
		return 0, nil
	}
}
