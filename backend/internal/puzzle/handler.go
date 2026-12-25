package puzzle

import (
	"errors"
	"log/slog"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/sophia/tempo-chess/backend/internal/auth"
	"github.com/sophia/tempo-chess/backend/internal/config"
	"github.com/sophia/tempo-chess/backend/internal/platform/httpserver"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
)

var dayKeyRe = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)

// Handler serves /api/v1/puzzles/* catalog and attempt endpoints.
type Handler struct {
	cfg    *config.Config
	store  *Store
	audit  *security.AuditLogger
	logger *slog.Logger
}

func NewHandler(cfg *config.Config, store *Store, audit *security.AuditLogger, logger *slog.Logger) *Handler {
	return &Handler{cfg: cfg, store: store, audit: audit, logger: logger}
}

func (h *Handler) Mount(r chi.Router) {
	r.Route("/puzzles", func(pr chi.Router) {
		// Public catalog routes (guests + authenticated)
		pr.Get("/daily", h.handleDaily)
		pr.Get("/next", h.handleNext)
		pr.Get("/count", h.handleCount)
		pr.Get("/rush/batch", h.handleRushBatch)

		// Authenticated gameplay & stats routes
		pr.Group(func(ar chi.Router) {
			ar.Use(auth.RequireAuth)
			ar.Use(auth.RequireCSRF(h.cfg, h.audit))

			ar.Post("/{puzzleId}/attempts", h.handleRecordAttempt)
			ar.Post("/rush/sessions", h.handleStartRush)
			ar.Post("/rush/sessions/{sessionId}/finish", h.handleFinishRush)
			ar.Get("/stats/themes", h.handleThemeStats)
		})
	})
}

func (h *Handler) handleDaily(w http.ResponseWriter, r *http.Request) {
	day := strings.TrimSpace(r.URL.Query().Get("day"))
	if day == "" {
		day = time.Now().UTC().Format("2006-01-02")
	} else if !dayKeyRe.MatchString(day) {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-day", "day must be YYYY-MM-DD.")
		return
	}

	var userID string
	if p := auth.PrincipalFromContext(r.Context()); p != nil {
		userID = p.User.ID
	}

	resp, err := h.store.GetDaily(r.Context(), day, userID)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			httpserver.WriteProblem(w, r, http.StatusNotFound, "daily-not-found", "Puzzle catalog is empty. Run cmd/seed first.")
			return
		}
		h.logger.ErrorContext(r.Context(), "get_daily_puzzle_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not load daily puzzle.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, resp)
}

func (h *Handler) handleNext(w http.ResponseWriter, r *http.Request) {
	qs := r.URL.Query()
	mode := qs.Get("mode")
	if mode == "" {
		mode = "rated"
	}
	if mode != "rated" && mode != "custom" && mode != "opening" {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-mode", "mode must be rated, custom, or opening.")
		return
	}

	q := NextQuery{
		Mode:       mode,
		Target:     parseIntDefault(qs.Get("target"), 0),
		Difficulty: qs.Get("difficulty"),
		MinRating:  parseIntDefault(qs.Get("minRating"), 0),
		MaxRating:  parseIntDefault(qs.Get("maxRating"), 0),
		Themes:     parseCSV(qs.Get("themes"), 16),
		RepID:      strings.TrimSpace(qs.Get("repId")),
		IncludeIDs: parseCSV(qs.Get("ids"), 200),
		Exclude:    parseCSVSet(qs.Get("exclude"), 200),
	}
	if p := auth.PrincipalFromContext(r.Context()); p != nil {
		q.UserID = p.User.ID
	}

	puz, err := h.store.PickNext(r.Context(), q)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			httpserver.WriteProblem(w, r, http.StatusNotFound, "puzzle-not-found", "No puzzle matches the requested filters.")
			return
		}
		h.logger.ErrorContext(r.Context(), "pick_next_puzzle_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not select puzzle.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, puz)
}

func (h *Handler) handleCount(w http.ResponseWriter, r *http.Request) {
	qs := r.URL.Query()
	q := NextQuery{
		MinRating:  parseIntDefault(qs.Get("minRating"), 0),
		MaxRating:  parseIntDefault(qs.Get("maxRating"), 4000),
		Themes:     parseCSV(qs.Get("themes"), 16),
		IncludeIDs: parseCSV(qs.Get("ids"), 200),
		Exclude:    parseCSVSet(qs.Get("exclude"), 200),
	}
	n, err := h.store.CountMatching(r.Context(), q)
	if err != nil {
		h.logger.ErrorContext(r.Context(), "count_puzzles_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not count puzzles.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]int{"count": n})
}

func (h *Handler) handleRushBatch(w http.ResponseWriter, r *http.Request) {
	qs := r.URL.Query()
	startScore := parseIntDefault(qs.Get("startScore"), 0)
	count := parseIntDefault(qs.Get("count"), 15)
	exclude := parseCSVSet(qs.Get("exclude"), 200)

	var userID string
	if p := auth.PrincipalFromContext(r.Context()); p != nil {
		userID = p.User.ID
	}

	puzzles, err := h.store.RushBatch(r.Context(), userID, startScore, count, exclude)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			httpserver.WriteProblem(w, r, http.StatusNotFound, "puzzles-not-found", "No puzzles available for rush.")
			return
		}
		h.logger.ErrorContext(r.Context(), "rush_batch_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not load rush puzzles.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{"puzzles": puzzles})
}

func (h *Handler) handleRecordAttempt(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	puzzleID := chi.URLParam(r, "puzzleId")
	var in AttemptInput
	if err := httpserver.DecodeJSON(w, r, 16<<10, &in); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	res, err := h.store.RecordAttempt(r.Context(), p.User.ID, puzzleID, in)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			httpserver.WriteProblem(w, r, http.StatusNotFound, "puzzle-not-found", "Puzzle not found.")
			return
		}
		if errors.Is(err, ErrValidation) {
			httpserver.WriteProblem(w, r, http.StatusUnprocessableEntity, "validation-failed", err.Error())
			return
		}
		h.logger.ErrorContext(r.Context(), "record_attempt_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not record attempt.")
		return
	}
	httpserver.WriteJSON(w, http.StatusCreated, res)
}

func (h *Handler) handleStartRush(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	var body struct {
		Config string `json:"config"`
	}
	if err := httpserver.DecodeJSON(w, r, 4<<10, &body); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	sessionID, puzzles, err := h.store.StartRushSession(r.Context(), p.User.ID, body.Config)
	if err != nil {
		if errors.Is(err, ErrValidation) {
			httpserver.WriteProblem(w, r, http.StatusUnprocessableEntity, "validation-failed", err.Error())
			return
		}
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not start rush session.")
		return
	}
	httpserver.WriteJSON(w, http.StatusCreated, map[string]any{
		"sessionId": sessionID,
		"puzzles":   puzzles,
	})
}

func (h *Handler) handleFinishRush(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	var body struct {
		Score  int `json:"score"`
		Misses int `json:"misses"`
	}
	if err := httpserver.DecodeJSON(w, r, 4<<10, &body); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	best, err := h.store.FinishRushSession(r.Context(), p.User.ID, chi.URLParam(r, "sessionId"), body.Score, body.Misses)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			httpserver.WriteProblem(w, r, http.StatusNotFound, "session-not-found", "Rush session not found.")
			return
		}
		if errors.Is(err, ErrValidation) {
			httpserver.WriteProblem(w, r, http.StatusUnprocessableEntity, "validation-failed", err.Error())
			return
		}
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not finish rush session.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{"rushBest": best})
}

func (h *Handler) handleThemeStats(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	minN := parseIntDefault(r.URL.Query().Get("min"), 4)
	stats, err := h.store.ThemeStats(r.Context(), p.User.ID, minN)
	if err != nil {
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not load theme stats.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{"themes": stats})
}

func parseIntDefault(raw string, fallback int) int {
	if raw == "" {
		return fallback
	}
	v, err := strconv.Atoi(raw)
	if err != nil {
		return fallback
	}
	return v
}

func parseCSV(raw string, maxItems int) []string {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	parts := strings.Split(raw, ",")
	out := make([]string, 0, min(len(parts), maxItems))
	for _, p := range parts {
		s := strings.TrimSpace(p)
		if s == "" || len(s) > 48 {
			continue
		}
		out = append(out, s)
		if len(out) >= maxItems {
			break
		}
	}
	return out
}

func parseCSVSet(raw string, maxItems int) map[string]struct{} {
	list := parseCSV(raw, maxItems)
	if len(list) == 0 {
		return nil
	}
	set := make(map[string]struct{}, len(list))
	for _, s := range list {
		set[s] = struct{}{}
	}
	return set
}
