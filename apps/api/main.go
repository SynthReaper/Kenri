package main

import (
	"encoding/json"
	"log"
	"net/http"
	"os"

	"github.com/SynthReaper/Kenri/packages/engine"
)

const maxBodyBytes = 1 << 20 // 1 MB

type evaluateRequest struct {
	Rulepack *engine.Rulepack `json:"rulepack"`
	Inputs   engine.Inputs    `json:"inputs"`
	AsOf     string           `json:"as_of"`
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

// NewMux returns the stateless Tier 1 HTTP handler (zero request-body logging).
func NewMux() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /v1/schemes", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"data": []map[string]any{
				{
					"id":           "in.example.merit-scholarship",
					"jurisdiction": "IN",
					"version":      "0.2.0",
					"status":       "draft",
				},
			},
			"meta": map[string]int{
				"total":       1,
				"page":        1,
				"per_page":    20,
				"total_pages": 1,
			},
		})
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
