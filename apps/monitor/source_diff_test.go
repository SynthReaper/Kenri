package monitor

import (
	"context"
	"errors"
	"testing"
)

type mockDigestFetcher struct {
	digest string
	err    error
}

func (m mockDigestFetcher) FetchDigest(
	ctx context.Context,
	rawURL string,
) (string, error) {
	return m.digest, m.err
}

func TestCheckSourceDiff(t *testing.T) {
	originalDigest := NormalizeAndHash(
		"<p>Income cap: 800000</p>",
	)

	changedDigest := NormalizeAndHash(
		"<p>Income cap: 900000</p>",
	)

	tests := []struct {
		name       string
		previous   string
		current    string
		fetchErr   error
		wantStatus SourceStatus
		wantReview bool
		wantError  bool
	}{
		{
			name:       "unchanged_source",
			previous:   originalDigest,
			current:    originalDigest,
			wantStatus: SourceUnchanged,
		},
		{
			name:       "changed_source",
			previous:   originalDigest,
			current:    changedDigest,
			wantStatus: SourceChanged,
			wantReview: true,
		},
		{
			name:       "missing_baseline",
			current:    originalDigest,
			wantStatus: SourceUntracked,
			wantReview: true,
		},
		{
			name:       "fetch_failure",
			previous:   originalDigest,
			fetchErr:   errors.New("HTTP status 503"),
			wantStatus: SourceFailed,
			wantReview: true,
			wantError:  true,
		},
		{
			name:       "invalid_previous_digest",
			previous:   "invalid",
			current:    originalDigest,
			wantStatus: SourceFailed,
			wantReview: true,
			wantError:  true,
		},
		{
			name:       "invalid_current_digest",
			previous:   originalDigest,
			current:    "invalid",
			wantStatus: SourceFailed,
			wantReview: true,
			wantError:  true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {

			fetcher := mockDigestFetcher{
				digest: tt.current,
				err:    tt.fetchErr,
			}

			got, err := CheckSourceDiff(
				context.Background(),
				fetcher,
				"https://example.gov.in/scheme",
				tt.previous,
			)

			if (err != nil) != tt.wantError {
				t.Fatalf(
					"error = %v, wantError = %v",
					err,
					tt.wantError,
				)
			}

			if got.Status != tt.wantStatus {
				t.Errorf(
					"status = %s, want %s",
					got.Status,
					tt.wantStatus,
				)
			}

			if got.NeedsReview() != tt.wantReview {
				t.Errorf(
					"NeedsReview = %v, want %v",
					got.NeedsReview(),
					tt.wantReview,
				)
			}

			if !tt.wantError &&
				got.CurrentDigest != tt.current {
				t.Errorf("current digest mismatch")
			}
		})
	}
}

func TestCheckSourceDiffEmptyURL(t *testing.T) {
	fetcher := mockDigestFetcher{}

	_, err := CheckSourceDiff(
		context.Background(),
		fetcher,
		"",
		"",
	)

	if err == nil {
		t.Fatal("expected error for empty source URL")
	}
}

func TestSourceNormalization(t *testing.T) {
	original := NormalizeAndHash(
		`<p>Income cap: 800000</p>`,
	)

	cosmeticChange := NormalizeAndHash(
		`<script>var token = 123;</script>
		 <p>Income   cap: 800000</p>`,
	)

	actualChange := NormalizeAndHash(
		`<p>Income cap: 900000</p>`,
	)

	if original != cosmeticChange {
		t.Fatal("cosmetic changes should not change digest")
	}

	if original == actualChange {
		t.Fatal("content changes should change digest")
	}
}
