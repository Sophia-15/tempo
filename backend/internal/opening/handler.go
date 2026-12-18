package opening

import (
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	"github.com/sophia/tempo-chess/backend/internal/auth"
	"github.com/sophia/tempo-chess/backend/internal/config"
	"github.com/sophia/tempo-chess/backend/internal/platform/httpserver"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
)

// Handler serves /api/v1/openings/*, /api/v1/eco/*, and /api/v1/explorer/* endpoints.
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
	r.Route("/openings", func(or chi.Router) {
		or.Get("/", h.handleList)
		or.Get("/{repId}", h.handleGet)
		or.Post("/{repId}/arena/reply", h.handleArenaReply)

		or.Group(func(ar chi.Router) {
			ar.Use(auth.RequireAuth)
			ar.Use(auth.RequireCSRF(h.cfg, h.audit))

			ar.Post("/custom", h.handleCreateCustom)
			ar.Delete("/custom/{repId}", h.handleDeleteCustom)
			ar.Post("/lines/{lineId}/review", h.handleReviewLine)
			ar.Post("/{repId}/arena/result", h.handleArenaResult)
		})
	})

	r.Route("/eco", func(er chi.Router) {
		er.Get("/lookup", h.handleEcoLookup)
		er.Post("/identify", h.handleEcoIdentify)
	})

	r.Get("/explorer/position", h.handleExplorerPosition)
}

func (h *Handler) handleList(w http.ResponseWriter, r *http.Request) {
	var userID string
	if p := auth.PrincipalFromContext(r.Context()); p != nil {
		userID = p.User.ID
	}
	side := r.URL.Query().Get("side")
	query := r.URL.Query().Get("q")

	resp, err := h.store.ListRepertoires(r.Context(), userID, side, query)
	if err != nil {
		h.logger.ErrorContext(r.Context(), "list_repertoires_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not load openings.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, resp)
}

func (h *Handler) handleGet(w http.ResponseWriter, r *http.Request) {
	var userID string
	if p := auth.PrincipalFromContext(r.Context()); p != nil {
		userID = p.User.ID
	}
	repID := chi.URLParam(r, "repId")
	rep, err := h.store.GetRepertoire(r.Context(), repID, userID)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			httpserver.WriteProblem(w, r, http.StatusNotFound, "repertoire-not-found", "Opening repertoire not found.")
			return
		}
		h.logger.ErrorContext(r.Context(), "get_repertoire_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not load repertoire.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, rep)
}

func (h *Handler) handleArenaReply(w http.ResponseWriter, r *http.Request) {
	var userID string
	if p := auth.PrincipalFromContext(r.Context()); p != nil {
		userID = p.User.ID
	}
	repID := chi.URLParam(r, "repId")
	var req ArenaReplyRequest
	if err := httpserver.DecodeJSON(w, r, 16<<10, &req); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	if req.Tier == "" {
		req.Tier = "essentials"
	}
	san, err := h.store.PickArenaReply(r.Context(), repID, userID, req)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			httpserver.WriteProblem(w, r, http.StatusNotFound, "repertoire-not-found", "Opening repertoire not found.")
			return
		}
		h.logger.ErrorContext(r.Context(), "arena_reply_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not compute reply.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, ArenaReplyResponse{SAN: san})
}

func (h *Handler) handleEcoLookup(w http.ResponseWriter, r *http.Request) {
	fen := strings.TrimSpace(r.URL.Query().Get("fen"))
	if fen == "" || len(fen) > 128 {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-fen", "Missing or invalid fen parameter.")
		return
	}
	info, err := h.store.LookupEco(r.Context(), fen)
	if err != nil {
		h.logger.ErrorContext(r.Context(), "eco_lookup_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not lookup ECO position.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{
		"found": info != nil,
		"eco":   info,
	})
}

func (h *Handler) handleEcoIdentify(w http.ResponseWriter, r *http.Request) {
	var req struct {
		FENs []string `json:"fens"`
	}
	if err := httpserver.DecodeJSON(w, r, 128<<10, &req); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	if len(req.FENs) > 400 {
		httpserver.WriteProblem(w, r, http.StatusUnprocessableEntity, "too-many-fens", "At most 400 FENs allowed per request.")
		return
	}
	deepest, matched, err := h.store.IdentifyEco(r.Context(), req.FENs)
	if err != nil {
		h.logger.ErrorContext(r.Context(), "eco_identify_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not identify ECO positions.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{
		"opening": deepest,
		"matched": matched,
	})
}

func (h *Handler) handleExplorerPosition(w http.ResponseWriter, r *http.Request) {
	fen := strings.TrimSpace(r.URL.Query().Get("fen"))
	if fen == "" || len(fen) > 128 {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-fen", "Missing or invalid fen parameter.")
		return
	}
	pos, err := h.store.LookupExplorer(r.Context(), fen)
	if err != nil {
		h.logger.ErrorContext(r.Context(), "explorer_lookup_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not query explorer.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, pos)
}

func (h *Handler) handleCreateCustom(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	var in CustomOpeningInput
	if err := httpserver.DecodeJSON(w, r, 64<<10, &in); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	rep, err := h.store.CreateCustomOpening(r.Context(), p.User.ID, in)
	if err != nil {
		if errors.Is(err, ErrValidation) {
			httpserver.WriteProblem(w, r, http.StatusUnprocessableEntity, "validation-failed", err.Error())
			return
		}
		h.logger.ErrorContext(r.Context(), "create_custom_opening_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not create opening.")
		return
	}
	httpserver.WriteJSON(w, http.StatusCreated, rep)
}

func (h *Handler) handleDeleteCustom(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	deleted, err := h.store.DeleteCustomOpening(r.Context(), p.User.ID, chi.URLParam(r, "repId"))
	if err != nil {
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not delete opening.")
		return
	}
	if !deleted {
		httpserver.WriteProblem(w, r, http.StatusNotFound, "repertoire-not-found", "Custom opening not found.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) handleReviewLine(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	lineID := chi.URLParam(r, "lineId")
	var body struct {
		Grade int `json:"grade"`
	}
	if err := httpserver.DecodeJSON(w, r, 4<<10, &body); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	card, err := h.store.ReviewLine(r.Context(), p.User.ID, lineID, body.Grade)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			httpserver.WriteProblem(w, r, http.StatusNotFound, "line-not-found", "Opening line not found.")
			return
		}
		if errors.Is(err, ErrValidation) {
			httpserver.WriteProblem(w, r, http.StatusUnprocessableEntity, "validation-failed", err.Error())
			return
		}
		h.logger.ErrorContext(r.Context(), "review_line_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not update SRS card.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{
		"lineId": lineID,
		"card":   card,
	})
}

func (h *Handler) handleArenaResult(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	repID := chi.URLParam(r, "repId")
	var in ArenaResultInput
	if err := httpserver.DecodeJSON(w, r, 8<<10, &in); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	rating, err := h.store.RecordArenaResult(r.Context(), p.User.ID, repID, in)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			httpserver.WriteProblem(w, r, http.StatusNotFound, "not-found", "Repertoire or line not found.")
			return
		}
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not update arena rating.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{
		"repertoireId": repID,
		"rating":       rating,
	})
}
