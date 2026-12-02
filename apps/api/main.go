package main

import (
	"encoding/json"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/SynthReaper/Kenri/packages/engine"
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
	Rulepacks []engine.Rulepack `json:"rulepacks"`
	Inputs    engine.Inputs     `json:"inputs"`
	AsOf      string            `json:"as_of"`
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

// NewMux returns the stateless Tier 1 HTTP handler (zero request-body logging).
func NewMux(catalogRoot ...string) http.Handler {
	root := "../../rulepacks"
	if len(catalogRoot) > 0 && catalogRoot[0] != "" {
		root = catalogRoot[0]
	}
	catalog := loadCatalog(root)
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
		start := (page - 1) * perPage
		if start > total {
			start = total
		}
		end := start + perPage
		if end > total {
			end = total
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

	mux.HandleFunc("POST /v1/screen", func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
		var req screenRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "invalid_json", "malformed request body")
			return
		}
		decisions := make([]engine.Decision, 0, len(req.Rulepacks))
		for i := range req.Rulepacks {
			dec, err := engine.Evaluate(&req.Rulepacks[i], req.Inputs, req.AsOf, engine.Options{IncludeHints: true})
			if err != nil {
				writeError(w, http.StatusUnprocessableEntity, "evaluation_error", err.Error())
				return
			}
			decisions = append(decisions, dec)
		}
		writeJSON(w, http.StatusOK, map[string]any{"data": decisions})
	})

	return mux
}

func main() {
	addr := ":8080"
	if v := os.Getenv("PORT"); v != "" {
		addr = ":" + v
	}
	log.Printf("kenri-api listening on %s (stateless, zero body logging)", addr)
	if err := http.ListenAndServe(addr, NewMux()); err != nil {
		log.Fatal(err)
	}
}
