package main

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/SynthReaper/Kenri/packages/engine"
	"github.com/SynthReaper/Kenri/packages/engine/rpfile"
)

const maxBodyBytes = 1 << 20 // 1 MB

type SchemeEntry struct {
	ID           string   `json:"id"`
	Jurisdiction string   `json:"jurisdiction"`
	Authority    string   `json:"authority"`
	Categories   []string `json:"categories"`
	Versions     []string `json:"versions"`
}

type evaluateRequest struct {
	Rulepack *engine.Rulepack `json:"rulepack"`
	Inputs   engine.Inputs    `json:"inputs"`
	AsOf     string           `json:"as_of"`
}

type screenRequest struct {
	Jurisdiction string            `json:"jurisdiction,omitempty"`
	Rulepacks    []engine.Rulepack `json:"rulepacks,omitempty"`
	Inputs       engine.Inputs     `json:"inputs"`
	AsOf         string            `json:"as_of"`
}
type packetRequest struct {
	SchemeID string        `json:"scheme_id"`
	Version  string        `json:"version"`
	Inputs   engine.Inputs `json:"inputs"`
	AsOf     string        `json:"as_of"`
	Consent  bool          `json:"consent"`
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]any{
		"error": map[string]string{
			"code":    code,
			"message": message,
		},
	})
}

func defaultCatalog() []SchemeEntry {
	return []SchemeEntry{
		{
			ID:           "in.example.merit-scholarship",
			Jurisdiction: "IN",
			Authority:    "Example Education Board (synthetic)",
			Categories:   []string{"scholarship", "education"},
			Versions:     []string{"0.2.0"},
		},
	}
}

func loadCatalog(root string) []SchemeEntry {
	var out []SchemeEntry
	_ = filepath.WalkDir(root, func(p string, d os.DirEntry, err error) error {
		if err != nil || d.IsDir() || d.Name() != "scheme.yaml" {
			return nil
		}
		raw, err := os.ReadFile(p)
		if err != nil {
			return nil
		}
		var entry SchemeEntry
		inCats := false
		for _, line := range strings.Split(strings.ReplaceAll(string(raw), "\r\n", "\n"), "\n") {
			tr := strings.TrimSpace(line)
			if tr == "" || strings.HasPrefix(tr, "#") {
				continue
			}
			if !strings.HasPrefix(line, " ") && !strings.HasPrefix(line, "\t") {
				inCats = false
				k, v, _ := strings.Cut(tr, ":")
				v = strings.TrimSpace(v)
				switch strings.TrimSpace(k) {
				case "id":
					entry.ID = v
				case "jurisdiction":
					entry.Jurisdiction = v
				case "authority":
					entry.Authority = v
				case "categories":
					inCats = true
				}
			} else if inCats && strings.HasPrefix(tr, "- ") {
				entry.Categories = append(entry.Categories, strings.TrimSpace(strings.TrimPrefix(tr, "- ")))
			}
		}
		if entry.ID != "" {
			dirEntries, _ := os.ReadDir(filepath.Dir(p))
			for _, de := range dirEntries {
				if !de.IsDir() && strings.HasSuffix(de.Name(), ".yaml") && de.Name() != "scheme.yaml" {
					entry.Versions = append(entry.Versions, strings.TrimSuffix(de.Name(), ".yaml"))
				}
			}
			out = append(out, entry)
		}
		return nil
	})
	if len(out) == 0 {
		return defaultCatalog()
	}
	return out
}

// loadSchemeIndex loads the repository rulepacks
// once and builds a read-only screening index.
func loadSchemeIndex(root string) (*engine.SchemeIndex, error) {
	files, err := rpfile.FindRulepacks(root)

	if err != nil {
		return nil, fmt.Errorf(
			"find catalog rulepacks: %w", err,
		)
	}

	if len(files) == 0 {
		return nil, fmt.Errorf(
			"no rulepacks found in catalog",
		)
	}

	sort.Strings(files)

	rulepacks := make(
		[]*engine.Rulepack,
		0,
		len(files),
	)

	for _, path := range files {
		doc, err := rpfile.Load(path)

		if err != nil {
			return nil, fmt.Errorf(
				"load catalog rulepack: %w", err,
			)
		}

		rulepacks = append(
			rulepacks,
			&doc.Rulepack,
		)
	}

	return engine.BuildSchemeIndex(rulepacks), nil
}

// NewMux returns the stateless Tier 1 HTTP handler (zero request-body logging).
func NewMux(catalogRoot ...string) http.Handler {
	root := "../../rulepacks"
	if len(catalogRoot) > 0 && catalogRoot[0] != "" {
		root = catalogRoot[0]
	}
	catalog := loadCatalog(root)

	schemeIndex, indexErr := loadSchemeIndex(root)

	mux := http.NewServeMux()

	mux.HandleFunc("GET /v1/schemes", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		jur := strings.TrimSpace(q.Get("jurisdiction"))
		cat := strings.TrimSpace(q.Get("category"))
		search := strings.ToLower(strings.TrimSpace(q.Get("q")))

		page, _ := strconv.Atoi(q.Get("page"))
		if page < 1 {
			page = 1
		}
		perPage, _ := strconv.Atoi(q.Get("per_page"))
		if perPage < 1 || perPage > 100 {
			perPage = 20
		}

		var filtered []SchemeEntry
		for _, s := range catalog {
			if jur != "" && !strings.EqualFold(s.Jurisdiction, jur) {
				continue
			}
			if cat != "" {
				foundCat := false
				for _, c := range s.Categories {
					if strings.EqualFold(c, cat) {
						foundCat = true
						break
					}
				}
				if !foundCat {
					continue
				}
			}
			if search != "" && !strings.Contains(strings.ToLower(s.ID+" "+s.Authority), search) {
				continue
			}
			filtered = append(filtered, s)
		}

		total := len(filtered)

		// Clamp the page offset before multiplication
		// to prevent integer overflow.
		start := total

		if page-1 <= total/perPage {
			start = (page - 1) * perPage
		}

		// Calculate the end without overflowing.
		end := total

		if perPage <= total-start {
			end = start + perPage
		}
		totalPages := (total + perPage - 1) / perPage
		if totalPages == 0 {
			totalPages = 1
		}
		pageItems := filtered[start:end]
		if pageItems == nil {
			pageItems = []SchemeEntry{}
		}

		writeJSON(w, http.StatusOK, map[string]any{
			"data": pageItems,
			"meta": map[string]int{
				"total":       total,
				"page":        page,
				"per_page":    perPage,
				"total_pages": totalPages,
			},
		})
	})

	mux.HandleFunc("GET /v1/schemes/{id}/versions", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		for _, s := range catalog {
			if s.ID == id {
				writeJSON(w, http.StatusOK, map[string]any{
					"data": map[string]any{
						"scheme_id": s.ID,
						"versions":  s.Versions,
					},
				})
				return
			}
		}
		writeError(w, http.StatusNotFound, "scheme_not_found", "scheme not found")
	})

	mux.HandleFunc("POST /v1/evaluate", func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
		var req evaluateRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "invalid_json", "malformed request body")
			return
		}
		if req.Rulepack == nil {
			writeError(w, http.StatusUnprocessableEntity, "missing_rulepack", "rulepack is required")
			return
		}
		dec, err := engine.Evaluate(req.Rulepack, req.Inputs, req.AsOf, engine.Options{IncludeHints: true})
		if err != nil {
			writeError(w, http.StatusUnprocessableEntity, "evaluation_error", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"data": dec})
	})

	mux.HandleFunc(
		"POST /v1/screen",
		func(w http.ResponseWriter, r *http.Request) {
			r.Body = http.MaxBytesReader(
				w,
				r.Body,
				maxBodyBytes,
			)

			var req screenRequest

			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				writeError(
					w,
					http.StatusBadRequest,
					"invalid_json",
					"malformed request body",
				)
				return
			}

			if _, err := time.Parse(
				"2006-01-02",
				req.AsOf,
			); err != nil {
				writeError(
					w,
					http.StatusUnprocessableEntity,
					"invalid_as_of",
					"as_of must be a valid YYYY-MM-DD date",
				)
				return
			}

			jurisdiction := strings.ToUpper(
				strings.TrimSpace(req.Jurisdiction),
			)

			options := engine.Options{
				IncludeHints: true,
			}

			var decisions []engine.Decision
			var err error

			if len(req.Rulepacks) > 0 {
				// Preserve existing explicit-rulepack screening.
				rulepacks := make(
					[]*engine.Rulepack,
					0,
					len(req.Rulepacks),
				)

				for i := range req.Rulepacks {
					rulepacks = append(
						rulepacks,
						&req.Rulepacks[i],
					)
				}

				index := engine.BuildSchemeIndex(rulepacks)

				decisions, err = index.ScreenExplicit(
					jurisdiction,
					req.Inputs,
					req.AsOf,
					options,
				)
			} else {
				// Use the server-side catalog.
				if indexErr != nil {
					writeError(
						w,
						http.StatusServiceUnavailable,
						"catalog_unavailable",
						"screening catalog is unavailable",
					)
					return
				}

				decisions, err = schemeIndex.Screen(
					jurisdiction,
					req.Inputs,
					req.AsOf,
					options,
				)
			}

			if err != nil {
				writeError(
					w,
					http.StatusUnprocessableEntity,
					"evaluation_error",
					"unable to evaluate screening request",
				)
				return
			}

			// Map iteration order is not deterministic.
			// Sort decisions for a stable API response.
			sort.SliceStable(
				decisions,
				func(i, j int) bool {
					if decisions[i].SchemeID == decisions[j].SchemeID {
						return decisions[i].Version <
							decisions[j].Version
					}

					return decisions[i].SchemeID <
						decisions[j].SchemeID
				},
			)

			if decisions == nil {
				decisions = []engine.Decision{}
			}

			writeJSON(
				w,
				http.StatusOK,
				map[string]any{
					"data": decisions,
				},
			)
		},
	)
	mux.HandleFunc("POST /v1/packets", func(
		w http.ResponseWriter,
		r *http.Request,
	) {
		r.Body = http.MaxBytesReader(
			w,
			r.Body,
			maxBodyBytes,
		)

		var req packetRequest

		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(
				w,
				http.StatusBadRequest,
				"invalid_json",
				"malformed request body",
			)
			return
		}

		if strings.TrimSpace(req.SchemeID) == "" ||
			strings.TrimSpace(req.Version) == "" {
			writeError(
				w,
				http.StatusUnprocessableEntity,
				"invalid_packet_request",
				"scheme_id and version are required",
			)
			return
		}

		if !req.Consent {
			writeError(
				w,
				http.StatusUnprocessableEntity,
				"consent_required",
				"explicit consent is required",
			)
			return
		}

		if _, err := time.Parse("2006-01-02", req.AsOf); err != nil {
			writeError(
				w,
				http.StatusUnprocessableEntity,
				"invalid_as_of",
				"as_of must be a valid YYYY-MM-DD date",
			)
			return
		}

		writeError(
			w,
			http.StatusNotImplemented,
			"packet_generation_unavailable",
			"application packet generation is not yet available",
		)
	})
	return mux
}

func main() {
	addr := ":8080"

	if v := os.Getenv("PORT"); v != "" {
		addr = ":" + v
	}

	metrics := &Metrics{}

	limiter := NewRateLimiter(60)

	handler := WrapWithMiddleware(
		NewMux(),
		limiter,
		metrics,
		os.Stdout,
	)

	log.Printf(
		"kenri-api listening on %s (stateless, zero body logging)",
		addr,
	)

	if err := http.ListenAndServe(addr, handler); err != nil {
		log.Fatal(err)
	}
}
