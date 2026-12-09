package monitor

import (
	"testing"
	"time"
)

func TestCheckReviewDeadline(t *testing.T) {
	now := time.Date(
		2026, time.December, 8,
		15, 30, 0, 0,
		time.UTC,
	)

	tests := []struct {
		name       string
		reviewBy   string
		wantDays   int
		wantStatus ReviewStatus
		wantAlert  bool
	}{
		{
			name:       "fresh_31_days",
			reviewBy:   "2027-01-08",
			wantDays:   31,
			wantStatus: ReviewFresh,
			wantAlert:  false,
		},
		{
			name:       "exactly_30_days",
			reviewBy:   "2027-01-07",
			wantDays:   30,
			wantStatus: ReviewDueSoon,
			wantAlert:  true,
		},
		{
			name:       "within_30_days",
			reviewBy:   "2026-12-23",
			wantDays:   15,
			wantStatus: ReviewDueSoon,
			wantAlert:  true,
		},
		{
			name:       "due_tomorrow",
			reviewBy:   "2026-12-09",
			wantDays:   1,
			wantStatus: ReviewDueSoon,
			wantAlert:  true,
		},
		{
			name:       "due_today",
			reviewBy:   "2026-12-08",
			wantDays:   0,
			wantStatus: ReviewDueToday,
			wantAlert:  true,
		},
		{
			name:       "overdue",
			reviewBy:   "2026-12-07",
			wantDays:   -1,
			wantStatus: ReviewOverdue,
			wantAlert:  true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {

			got, err := CheckReviewDeadline(
				tt.reviewBy,
				now,
			)

			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}

			if got.ReviewBy != tt.reviewBy {
				t.Errorf(
					"review_by: got %q, want %q",
					got.ReviewBy,
					tt.reviewBy,
				)
			}

			if got.DaysRemaining != tt.wantDays {
				t.Errorf(
					"days: got %d, want %d",
					got.DaysRemaining,
					tt.wantDays,
				)
			}

			if got.Status != tt.wantStatus {
				t.Errorf(
					"status: got %s, want %s",
					got.Status,
					tt.wantStatus,
				)
			}

			if got.NeedsReview() != tt.wantAlert {
				t.Errorf(
					"alert: got %v, want %v",
					got.NeedsReview(),
					tt.wantAlert,
				)
			}
		})
	}
}

func TestCheckReviewDeadlineInvalidDate(t *testing.T) {
	tests := []string{
		"",
		"invalid-date",
		"2026-02-30",
		"08-12-2026",
	}

	for _, date := range tests {
		t.Run(date, func(t *testing.T) {
			_, err := CheckReviewDeadline(
				date,
				time.Now(),
			)

			if err == nil {
				t.Fatalf(
					"expected error for date %q",
					date,
				)
			}
		})
	}
}
