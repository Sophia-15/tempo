package ownpuzzle

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/sophia/tempo-chess/backend/internal/auth"
	"github.com/sophia/tempo-chess/backend/internal/config"
	"github.com/sophia/tempo-chess/backend/internal/platform/httpserver"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
)

// Handler serves /api/v1/own-puzzles/*. Every route needs a session and only sees its owner's puzzles.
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
	r.Route("/own-puzzles", func(or chi.Router) {
		or.Use(auth.RequireAuth)
		or.Use(auth.RequireCSRF(h.cfg, h.audit))

		or.Get("/", h.handleList)
		or.Get("/games/{gameId}", h.handleForGame)
		or.Put("/games/{gameId}", h.handleSaveForGame)
		or.Post("/{puzzleId}/attempts", h.handleAttempt)
		or.Delete("/{puzzleId}", h.handleDelete)
	})
}

func (h *Handler) fail(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, ErrNotFound):
		httpserver.WriteProblem(w, r, http.StatusNotFound, "not-found", "Not found.")
	case errors.Is(err, ErrValidation):
		httpserver.WriteProblem(w, r, http.StatusUnprocessableEntity, "validation-failed", err.Error())
	default:
		h.logger.ErrorContext(r.Context(), "own_puzzles_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not load your puzzles.")
	}
}

func (h *Handler) handleList(w http.ResponseWriter, r *http.Request) {
	userID := auth.PrincipalFromContext(r.Context()).User.ID
	list, err := h.store.List(r.Context(), userID)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	pending, err := h.store.PendingGames(r.Context(), userID)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{"puzzles": list, "pendingGames": pending})
}

func (h *Handler) writeGame(w http.ResponseWriter, r *http.Request, userID, gameID string) {
	list, extracted, err := h.store.ForGame(r.Context(), userID, gameID)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{"puzzles": list, "extracted": extracted})
}

func (h *Handler) handleForGame(w http.ResponseWriter, r *http.Request) {
	h.writeGame(w, r, auth.PrincipalFromContext(r.Context()).User.ID, chi.URLParam(r, "gameId"))
}

func (h *Handler) handleSaveForGame(w http.ResponseWriter, r *http.Request) {
	userID := auth.PrincipalFromContext(r.Context()).User.ID
	gameID := chi.URLParam(r, "gameId")
	var body struct {
		Puzzles []NewPuzzle `json:"puzzles"`
	}
	if err := httpserver.DecodeJSON(w, r, 32<<10, &body); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	if err := h.store.SaveForGame(r.Context(), userID, gameID, body.Puzzles); err != nil {
		h.fail(w, r, err)
		return
	}
	h.writeGame(w, r, userID, gameID)
}

func (h *Handler) handleDelete(w http.ResponseWriter, r *http.Request) {
	userID := auth.PrincipalFromContext(r.Context()).User.ID
	if err := h.store.Delete(r.Context(), userID, chi.URLParam(r, "puzzleId")); err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) handleAttempt(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Solved   bool `json:"solved"`
		UsedHint bool `json:"usedHint"`
	}
	if err := httpserver.DecodeJSON(w, r, 4<<10, &body); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	res, err := h.store.RecordAttempt(r.Context(), auth.PrincipalFromContext(r.Context()).User.ID,
		chi.URLParam(r, "puzzleId"), body.Solved, body.UsedHint)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpserver.WriteJSON(w, http.StatusCreated, res)
}
