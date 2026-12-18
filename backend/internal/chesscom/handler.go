package chesscom

import (
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"golang.org/x/time/rate"

	"github.com/sophia/tempo-chess/backend/internal/auth"
	"github.com/sophia/tempo-chess/backend/internal/config"
	"github.com/sophia/tempo-chess/backend/internal/platform/httpserver"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
)

type Handler struct {
	cfg     *config.Config
	service *Service
	audit   *security.AuditLogger
	logger  *slog.Logger
}

func NewHandler(cfg *config.Config, service *Service, audit *security.AuditLogger, logger *slog.Logger) *Handler {
	return &Handler{cfg: cfg, service: service, audit: audit, logger: logger}
}

func (h *Handler) Mount(r chi.Router) {
	syncLimiter := security.NewKeyedRateLimiter(rate.Every(15*time.Second), 4, 15*time.Minute, 1024)
	proxyLimiter := security.NewKeyedRateLimiter(rate.Every(time.Second), 15, 10*time.Minute, 2048)

	r.Route("/integrations/chesscom", func(cr chi.Router) {
		// Safe anti-SSRF public proxy for Guest mode (replaces legacy Vercel api/chess.js).
		cr.With(httpserver.RateLimit(proxyLimiter, "chesscom_public", h.cfg.TrustedProxies, h.audit)).
			Get("/public", h.handlePublicProxy)

		// Authenticated server-side connection & sync routes.
		cr.Group(func(ar chi.Router) {
			ar.Use(auth.RequireAuth)
			ar.Use(auth.RequireCSRF(h.cfg, h.audit))

			ar.Get("/", h.handleGet)
			ar.Put("/", h.handlePut)
			ar.Delete("/", h.handleDelete)
			ar.With(httpserver.RateLimit(syncLimiter, "chesscom_sync", h.cfg.TrustedProxies, h.audit)).
				Post("/sync", h.handleSync)
		})
	})
}

func (h *Handler) handlePublicProxy(w http.ResponseWriter, r *http.Request) {
	path := r.URL.Query().Get("path")
	body, status, err := h.service.Client().FetchPublicRaw(r.Context(), path)
	if err != nil {
		httpserver.WriteProblem(w, r, status, "chesscom-proxy-error", err.Error())
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=60")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(body)
}

func (h *Handler) handleGet(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	conn, err := h.service.GetConnection(r.Context(), p.User.ID)
	if err != nil {
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not load Chess.com connection.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{"connection": conn})
}

func (h *Handler) handlePut(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	var body struct {
		Username string `json:"username"`
	}
	if err := httpserver.DecodeJSON(w, r, 4<<10, &body); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	conn, err := h.service.SetConnection(r.Context(), p.User.ID, body.Username)
	if err != nil {
		if errors.Is(err, ErrInvalid) {
			httpserver.WriteProblem(w, r, http.StatusUnprocessableEntity, "invalid-username", "Invalid Chess.com username.")
			return
		}
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not save Chess.com username.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{"connection": conn})
}

func (h *Handler) handleDelete(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	if err := h.service.DeleteConnection(r.Context(), p.User.ID); err != nil {
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not remove Chess.com connection.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) handleSync(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	var body struct {
		Limit       int  `json:"limit"`
		Incremental bool `json:"incremental"`
	}
	if err := httpserver.DecodeJSON(w, r, 4<<10, &body); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	res, err := h.service.Sync(r.Context(), p.User.ID, body.Limit, body.Incremental)
	if err != nil {
		switch {
		case errors.Is(err, ErrNotConnected):
			httpserver.WriteProblem(w, r, http.StatusBadRequest, "not-connected", "Set a Chess.com username first.")
		case errors.Is(err, ErrSyncInFlight):
			httpserver.WriteProblem(w, r, http.StatusConflict, "sync-in-progress", "A sync is already running.")
		case errors.Is(err, ErrMissing):
			httpserver.WriteProblem(w, r, http.StatusNotFound, "missing", "Chess.com username not found.")
		case errors.Is(err, ErrLimited):
			httpserver.WriteProblem(w, r, http.StatusTooManyRequests, "limited", "Chess.com rate limit reached.")
		default:
			h.logger.WarnContext(r.Context(), "chesscom_sync_failed", slog.String("error", err.Error()))
			httpserver.WriteProblem(w, r, http.StatusBadGateway, "offline", "Could not reach Chess.com.")
		}
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, res)
}
