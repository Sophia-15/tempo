package game

import (
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"github.com/sophia/tempo-chess/backend/internal/auth"
	"github.com/sophia/tempo-chess/backend/internal/config"
	"github.com/sophia/tempo-chess/backend/internal/platform/httpserver"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
)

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
	r.Route("/games", func(gr chi.Router) {
		gr.Use(auth.RequireAuth)
		gr.Use(auth.RequireCSRF(h.cfg, h.audit))

		gr.Get("/", h.handleList)
		gr.Post("/", h.handleCreate)
		gr.Post("/import/pgn", h.handleImport)
		gr.Get("/{gameId}", h.handleGet)
		gr.Delete("/{gameId}", h.handleDelete)
		gr.Put("/{gameId}/review", h.handleSaveReview)
	})
}

func (h *Handler) handleList(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	qs := r.URL.Query()
	limit, _ := strconv.Atoi(qs.Get("limit"))
	games, nextCursor, err := h.store.List(r.Context(), p.User.ID, ListFilters{
		Source:    qs.Get("source"),
		TimeClass: qs.Get("timeClass"),
		Color:     qs.Get("color"),
		Outcome:   qs.Get("outcome"),
		Cursor:    qs.Get("cursor"),
		Limit:     limit,
	})
	if err != nil {
		h.logger.ErrorContext(r.Context(), "list_games_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not list games.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{
		"games":      games,
		"nextCursor": nextCursor,
	})
}

func (h *Handler) handleCreate(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	var g Game
	if err := httpserver.DecodeJSON(w, r, 128<<10, &g); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	res, err := h.store.Create(r.Context(), p.User.ID, g)
	if err != nil {
		if errors.Is(err, ErrValidation) {
			httpserver.WriteProblem(w, r, http.StatusUnprocessableEntity, "validation-failed", err.Error())
			return
		}
		h.logger.ErrorContext(r.Context(), "create_game_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not save game.")
		return
	}
	httpserver.WriteJSON(w, http.StatusCreated, res)
}

func (h *Handler) handleImport(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	var body struct {
		Games []Game `json:"games"`
	}
	if err := httpserver.DecodeJSON(w, r, 2<<20, &body); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	added, skipped, err := h.store.ImportBatch(r.Context(), p.User.ID, body.Games)
	if err != nil {
		if errors.Is(err, ErrValidation) {
			httpserver.WriteProblem(w, r, http.StatusUnprocessableEntity, "validation-failed", err.Error())
			return
		}
		h.logger.ErrorContext(r.Context(), "import_games_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not import games.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]int{"added": added, "skipped": skipped})
}

func (h *Handler) handleGet(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	g, err := h.store.GetByID(r.Context(), p.User.ID, chi.URLParam(r, "gameId"))
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			httpserver.WriteProblem(w, r, http.StatusNotFound, "game-not-found", "Game not found.")
			return
		}
		h.logger.ErrorContext(r.Context(), "get_game_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not load game.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, g)
}

func (h *Handler) handleSaveReview(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	var rev Review
	if err := httpserver.DecodeJSON(w, r, 1<<20, &rev); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	fresh, err := h.store.SaveReview(r.Context(), p.User.ID, chi.URLParam(r, "gameId"), rev)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			httpserver.WriteProblem(w, r, http.StatusNotFound, "game-not-found", "Game not found.")
			return
		}
		if errors.Is(err, ErrValidation) {
			httpserver.WriteProblem(w, r, http.StatusUnprocessableEntity, "validation-failed", err.Error())
			return
		}
		h.logger.ErrorContext(r.Context(), "save_review_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not save review.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{
		"saved":       true,
		"freshAwards": fresh,
	})
}

func (h *Handler) handleDelete(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	deleted, err := h.store.Delete(r.Context(), p.User.ID, chi.URLParam(r, "gameId"))
	if err != nil {
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not delete game.")
		return
	}
	if !deleted {
		httpserver.WriteProblem(w, r, http.StatusNotFound, "game-not-found", "Game not found.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
