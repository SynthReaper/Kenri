package engine

import (
	"reflect"
	"testing"
)

func TestSimulateDetectsUpcomingSunsetCliff(t *testing.T) {
	rp := sunsetRulepack("2026-06-30")
	in := Inputs{"income": 900}

	sim, err := Simulate(rp, in, "2026-06-28", "2026-07-02", "1d")
	if err != nil {
		t.Fatal(err)
	}
	if len(sim.Points) < 5 {
		t.Fatalf("expected daily points, got %+v", sim.Points)
	}
	if sim.Points[0].Outcome != OutcomeEligible {
		t.Fatalf("window start should be eligible, got %s", sim.Points[0].Outcome)
	}

	found := false
	for _, cliff := range sim.Cliffs {
		if cliff.Date == "2026-07-01" && cliff.Kind == "loss" && cliff.Timing == "upcoming" {
			found = true
		}
	}
	if !found {
		t.Fatalf("expected upcoming loss cliff on 2026-07-01, got %+v", sim.Cliffs)
	}
	if !reflect.DeepEqual(sim.UpcomingCliffDates, []string{"2026-07-01"}) {
		t.Fatalf("upcoming cliff dates: %v", sim.UpcomingCliffDates)
	}
	if len(sim.RetroactiveCliffDates) != 0 {
		t.Fatalf("did not expect retroactive cliffs, got %v", sim.RetroactiveCliffDates)
	}
}

func TestSimulateMarksCliffOnWindowStartAsRetroactive(t *testing.T) {
	rp := sunsetRulepack("2026-06-30")
	sim, err := Simulate(rp, Inputs{"income": 900}, "2026-07-01", "2026-07-03", "1d")
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(sim.RetroactiveCliffDates, []string{"2026-07-01"}) {
		t.Fatalf("expected retroactive cliff on window start, got %+v", sim)
	}
	if len(sim.UpcomingCliffDates) != 0 {
		t.Fatalf("did not expect upcoming cliffs, got %v", sim.UpcomingCliffDates)
	}
}

func TestSimulateIncludesSunsetBoundaryWhenStepIsCoarse(t *testing.T) {
	rp := sunsetRulepack("2026-06-30")
	sim, err := Simulate(rp, Inputs{"income": 900}, "2026-06-01", "2026-08-01", "1m")
	if err != nil {
		t.Fatal(err)
	}
	foundBoundary := false
	for _, point := range sim.Points {
		if point.AsOf == "2026-07-01" {
			foundBoundary = true
			if point.Outcome == OutcomeEligible {
				t.Fatal("day after sunset should not stay eligible")
			}
		}
	}
	if !foundBoundary {
		t.Fatalf("monthly step must still evaluate the day after sunset, points=%+v", sim.Points)
	}
}

func TestSimulateIsDeterministicAndValidatesWindow(t *testing.T) {
	rp := sunsetRulepack("2026-06-30")
	in := Inputs{"income": 900}
	a, err := Simulate(rp, in, "2026-06-01", "2026-07-15", "7d")
	if err != nil {
		t.Fatal(err)
	}
	b, err := Simulate(rp, in, "2026-06-01", "2026-07-15", "7d")
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(a, b) {
		t.Fatal("simulation must be deterministic")
	}

	if _, err := Simulate(rp, in, "2026-07-15", "2026-06-01", "1d"); err == nil {
		t.Fatal("expected error when from is after to")
	}
	if _, err := Simulate(rp, in, "2026-02-31", "2026-03-01", "1d"); err == nil {
		t.Fatal("expected error for impossible from date")
	}
	if _, err := Simulate(rp, in, "2026-06-01", "2026-06-10", "0d"); err == nil {
		t.Fatal("expected error for a zero step")
	}
}

func TestSimulateEmptyToDoesNotInventASunsetCliff(t *testing.T) {
	rp := sunsetRulepack("")
	sim, err := Simulate(rp, Inputs{"income": 900}, "2026-06-01", "2026-07-15", "1d")
	if err != nil {
		t.Fatal(err)
	}
	if len(sim.Cliffs) != 0 {
		t.Fatalf("open-ended parameter should not create a sunset cliff, got %+v", sim.Cliffs)
	}
}

func TestSimulateAcceptsSingleDayAtCalendarEnd(t *testing.T) {
	rp := sunsetRulepack("")
	sim, err := Simulate(rp, Inputs{"income": 900}, "9999-12-31", "9999-12-31", "1d")
	if err != nil {
		t.Fatalf("single-date window at the calendar end should succeed: %v", err)
	}
	if len(sim.Points) != 1 || sim.Points[0].AsOf != "9999-12-31" {
		t.Fatalf("expected one point on 9999-12-31, got %+v", sim.Points)
	}
}

func TestSimulateSkipsInvalidSunsetBoundaryDates(t *testing.T) {
	rp := sunsetRulepack("2026-02-31")
	sim, err := Simulate(rp, Inputs{"income": 900}, "2026-02-28", "2026-03-01", "1d")
	if err != nil {
		t.Fatalf("invalid sunset must not abort simulation: %v", err)
	}
	for _, point := range sim.Points {
		if point.AsOf == "2026-02-31" {
			t.Fatal("invalid sunset date must not become an evaluation point")
		}
	}
}

func TestAddDaysAndMonthsCalendarBounds(t *testing.T) {
	got, err := addDays("2024-02-28", 1)
	if err != nil || got != "2024-02-29" {
		t.Fatalf("leap day: got %s err=%v", got, err)
	}
	got, err = addDays("2026-02-28", 1)
	if err != nil || got != "2026-03-01" {
		t.Fatalf("non-leap February: got %s err=%v", got, err)
	}
	got, err = addMonths("2026-01-31", 1)
	if err != nil || got != "2026-02-28" {
		t.Fatalf("month clamp: got %s err=%v", got, err)
	}
	got, err = addDays("2026-01-01", -1)
	if err != nil || got != "2025-12-31" {
		t.Fatalf("year boundary: got %s err=%v", got, err)
	}
}

func TestValidateSimulationDatesRejectsRepeatsAndBackwardsDates(t *testing.T) {
	cases := map[string][]string{
		"duplicate":  {"2026-01-01", "2026-01-02", "2026-01-02"},
		"backwards":  {"2026-01-01", "2026-01-03", "2026-01-02"},
		"empty":      {},
		"single day": {"2026-01-01"},
	}
	for name, dates := range cases {
		err := validateSimulationDates(dates)
		switch name {
		case "empty", "single day":
			if err != nil {
				t.Fatalf("%s: expected no error, got %v", name, err)
			}
		default:
			if err == nil {
				t.Fatalf("%s: expected an error for %v", name, dates)
			}
		}
	}
}

func TestSimulateSkipsProbeOnFirstSupportedDay(t *testing.T) {
	rp := sunsetRulepack("2026-06-30")
	sim, err := Simulate(rp, Inputs{"income": 900}, minSimulationDate, "0001-01-03", "1d")
	if err != nil {
		t.Fatalf("window starting at the calendar start should simulate: %v", err)
	}
	if len(sim.Points) != 3 {
		t.Fatalf("expected three daily points, got %+v", sim.Points)
	}
	if len(sim.RetroactiveCliffDates) != 0 || len(sim.UpcomingCliffDates) != 0 {
		t.Fatalf("no cliffs expected at the calendar start, got %+v", sim)
	}
}

func TestSimulateTenYearDailyWindowStaysWithinStepBudget(t *testing.T) {
	rp := sunsetRulepack("2026-06-30")
	sim, err := Simulate(rp, Inputs{"income": 900}, "2026-01-01", "2035-12-31", "1d")
	if err != nil {
		t.Fatalf("a ten year daily window should be accepted: %v", err)
	}
	// 2026-01-01 through 2035-12-31 inclusive, including the leap days in
	// 2028 and 2032: a dropped day must fail this, not just a short window.
	if len(sim.Points) != 3652 {
		t.Fatalf("expected 3652 daily points, got %d", len(sim.Points))
	}
	for i := 1; i < len(sim.Points); i++ {
		if sim.Points[i].AsOf <= sim.Points[i-1].AsOf {
			t.Fatalf("points must increase, %q follows %q", sim.Points[i].AsOf, sim.Points[i-1].AsOf)
		}
	}
}
