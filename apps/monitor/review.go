package monitor

import (
	"fmt"
	"time"
)

const ReviewWarningDays = 30

type ReviewStatus string

const (
	ReviewFresh    ReviewStatus = "fresh"
	ReviewDueSoon  ReviewStatus = "due_soon"
	ReviewDueToday ReviewStatus = "due_today"
	ReviewOverdue  ReviewStatus = "overdue"
)

type ReviewAlert struct {
	ReviewBy      string       `json:"review_by"`
	DaysRemaining int          `json:"days_remaining"`
	Status        ReviewStatus `json:"status"`
}

// CheckReviewDeadline classifies a rulepack's review deadline
// relative to the supplied evaluation date.
func CheckReviewDeadline(
	reviewBy string,
	now time.Time,
) (ReviewAlert, error) {

	deadline, err := time.Parse(time.DateOnly, reviewBy)

	if err != nil {
		return ReviewAlert{}, fmt.Errorf(
			"invalid review_by date %q: %w",
			reviewBy,
			err,
		)
	}

	// Compare calendar dates in UTC to avoid time-of-day
	// and daylight-saving differences.
	now = now.UTC()

	today := time.Date(
		now.Year(),
		now.Month(),
		now.Day(),
		0, 0, 0, 0,
		time.UTC,
	)

	days := int(deadline.Sub(today).Hours() / 24)

	status := ReviewFresh

	switch {
	case days < 0:
		status = ReviewOverdue

	case days == 0:
		status = ReviewDueToday

	case days <= ReviewWarningDays:
		status = ReviewDueSoon
	}

	return ReviewAlert{
		ReviewBy:      reviewBy,
		DaysRemaining: days,
		Status:        status,
	}, nil
}

// NeedsReview reports whether the review deadline
// requires maintainer attention.
func (a ReviewAlert) NeedsReview() bool {
	return a.Status == ReviewDueSoon ||
		a.Status == ReviewDueToday ||
		a.Status == ReviewOverdue
}
