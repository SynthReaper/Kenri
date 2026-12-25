package engine

import (
	"strings"
	"testing"
)

func TestDecimalHelpersRejectOutOfRangeScale(t *testing.T) {
	ok := Decimal{Scaled: 15, Scale: 1}
	bad := []Decimal{
		{Scaled: 1, Scale: -1},
		{Scaled: 1, Scale: MaxDecimalScale + 1},
		{Scaled: 1, Scale: 1 << 30},
		{Scaled: 1, Scale: -(1 << 30)},
	}
	ops := map[string]func(a, b Decimal) (Decimal, error){
		"AddDecimal": AddDecimal,
		"SubDecimal": SubDecimal,
		"MulDecimal": MulDecimal,
		"DivDecimal": DivDecimal,
	}
	for name, op := range ops {
		for _, b := range bad {
			for _, pair := range [][2]Decimal{{ok, b}, {b, ok}} {
				if _, err := op(pair[0], pair[1]); err == nil || !strings.Contains(err.Error(), "scale") {
					t.Errorf("%s(%+v, %+v) err = %v, want a scale error", name, pair[0], pair[1], err)
				}
			}
		}
	}
}

func TestDecimalHelpersAcceptScaleBounds(t *testing.T) {
	zero := Decimal{Scaled: 3, Scale: 0}
	top := Decimal{Scaled: 1, Scale: MaxDecimalScale}
	if got, err := AddDecimal(zero, top); err != nil || got.String() != "3.000000001" {
		t.Fatalf("AddDecimal = %v, %v; want 3.000000001", got, err)
	}
	if got, err := SubDecimal(zero, top); err != nil || got.String() != "2.999999999" {
		t.Fatalf("SubDecimal = %v, %v; want 2.999999999", got, err)
	}
	if got, err := MulDecimal(zero, top); err != nil || got.String() != "0.000000003" {
		t.Fatalf("MulDecimal = %v, %v; want 0.000000003", got, err)
	}
	if got, err := DivDecimal(top, zero); err != nil || got.String() != "0" {
		t.Fatalf("DivDecimal = %v, %v; want 0 (1e-9/3 rounds to 0 at scale 9)", got, err)
	}
}

func TestMulDecimalRoundsPastMaxScaleSoResultsChain(t *testing.T) {
	a := Decimal{Scaled: 123456789, Scale: 9} // 0.123456789
	b := Decimal{Scaled: 1, Scale: 1}         // 0.1
	prod, err := MulDecimal(a, b)
	if err != nil {
		t.Fatal(err)
	}
	// 0.0123456789 rounds half-to-even to 0.012345679.
	if prod != (Decimal{Scaled: 12345679, Scale: 9}) {
		t.Fatalf("MulDecimal = %+v (%s), want 0.012345679", prod, prod)
	}
	// The product must be usable as an operand again.
	if sum, err := AddDecimal(prod, Decimal{Scaled: 1, Scale: 0}); err != nil || sum.String() != "1.012345679" {
		t.Fatalf("AddDecimal(product, 1) = %v, %v", sum, err)
	}
	// Exact products are unchanged, and ties go to the even digit.
	if got, _ := MulDecimal(Decimal{Scaled: 25, Scale: 1}, Decimal{Scaled: 4, Scale: 0}); got.String() != "10" {
		t.Fatalf("2.5 * 4 = %s, want 10", got)
	}
	if got, _ := MulDecimal(Decimal{Scaled: 5, Scale: 9}, Decimal{Scaled: 5, Scale: 1}); got.String() != "0.000000002" {
		t.Fatalf("0.000000005 * 0.5 = %s, want 0.000000002 (tie to even)", got)
	}
	if got, _ := MulDecimal(Decimal{Scaled: -5, Scale: 9}, Decimal{Scaled: 3, Scale: 1}); got.String() != "-0.000000002" {
		t.Fatalf("-0.000000005 * 0.3 = %s, want -0.000000002", got)
	}
}

func FuzzDecimalArithAnyScale(f *testing.F) {
	f.Add(int64(15), 1, int64(3), 0)
	f.Add(int64(1), -1, int64(1), 0)
	f.Add(int64(1), 0, int64(1), MaxDecimalScale+1)
	f.Add(int64(7), 1<<30, int64(-2), 2)
	f.Add(int64(-9), -(1 << 30), int64(5), 1<<20)
	f.Fuzz(func(t *testing.T, aScaled int64, aScale int, bScaled int64, bScale int) {
		a := Decimal{Scaled: aScaled, Scale: aScale}
		b := Decimal{Scaled: bScaled, Scale: bScale}
		inRange := aScale >= 0 && aScale <= MaxDecimalScale && bScale >= 0 && bScale <= MaxDecimalScale
		for name, op := range map[string]func(a, b Decimal) (Decimal, error){
			"add": AddDecimal, "sub": SubDecimal, "mul": MulDecimal, "div": DivDecimal,
		} {
			res, err := op(a, b)
			if !inRange {
				if err == nil {
					t.Fatalf("%s accepted out-of-range scales %d, %d", name, aScale, bScale)
				}
				continue
			}
			if err == nil && (res.Scale < 0 || res.Scale > MaxDecimalScale) {
				t.Fatalf("%s(%+v, %+v) = %+v: result scale out of range", name, a, b, res)
			}
		}
	})
}
