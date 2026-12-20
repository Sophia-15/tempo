package lichess

import (
	"errors"
	"log/slog"
	"net/http"
	"strconv"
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
	proxyLimiter := security.NewKeyedRateLimiter(rate.Every(time.Second), 10, 10*time.Minute, 2048)

	r.Route("/integrations/lichess", func(lr chi.Router) {
		// Safe anti-SSRF public proxy routes for Guest mode.
		lr.With(httpserver.RateLimit(proxyLimiter, "lichess_public", h.cfg.TrustedProxies, h.audit)).
			Get("/public/user", h.handlePublicUser)
		lr.With(httpserver.RateLimit(proxyLimiter, "lichess_public", h.cfg.TrustedProxies, h.audit)).
			Get("/public/games", h.handlePublicGames)

		// Authenticated server-side connection & sync routes.
		lr.Group(func(ar chi.Router) {
			ar.Use(auth.RequireAuth)
			ar.Use(auth.RequireCSRF(h.cfg, h.audit))

			ar.Get("/", h.handleGet)
			ar.Put("/", h.handlePut)
			ar.Delete("/", h.handleDelete)
			ar.With(httpserver.RateLimit(syncLimiter, "lichess_sync", h.cfg.TrustedProxies, h.audit)).
				Post("/sync", h.handleSync)
		})
	})
}

func (h *Handler) handlePublicUser(w http.ResponseWriter, r *http.Request) {
	username := r.URL.Query().Get("username")
	body, status, err := h.service.Client().FetchPublicUserRaw(r.Context(), username)
	if err != nil {
		httpserver.WriteProblem(w, r, status, "lichess-proxy-error", err.Error())
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=60")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(body)
}

func (h *Handler) handlePublicGames(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	username := q.Get("username")

	var maxGames int
	if raw := q.Get("max"); raw != "" {
		v, err := strconv.Atoi(raw)
		if err != nil || v < 1 || v > maxGamesPerReq {
			httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-max", "Invalid max parameter.")
			return
		}
		maxGames = v
	}

	var sinceMs int64
	if raw := q.Get("since"); raw != "" {
		v, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || v < 0 {
			httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-since", "Invalid since parameter.")
			return
		}
		sinceMs = v
	}

	var untilMs int64
	if raw := q.Get("until"); raw != "" {
		v, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || v < 0 {
			httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-until", "Invalid until parameter.")
			return
		}
		untilMs = v
	}

	body, status, err := h.service.Client().FetchPublicGamesRaw(r.Context(), username, maxGames, sinceMs, untilMs)
	if err != nil {
		httpserver.WriteProblem(w, r, status, "lichess-proxy-error", err.Error())
		return
	}
	w.Header().Set("Content-Type", "application/x-ndjson; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(body)
}

func (h *Handler) handleGet(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	conn, err := h.service.GetConnection(r.Context(), p.User.ID)
	if err != nil {
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not load Lichess connection.")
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
			httpserver.WriteProblem(w, r, http.StatusUnprocessableEntity, "invalid-username", "Invalid Lichess username.")
			return
		}
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not save Lichess username.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{"connection": conn})
}

func (h *Handler) handleDelete(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	if err := h.service.DeleteConnection(r.Context(), p.User.ID); err != nil {
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not remove Lichess connection.")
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
			httpserver.WriteProblem(w, r, http.StatusBadRequest, "not-connected", "Set a Lichess username first.")
		case errors.Is(err, ErrSyncInFlight):
			httpserver.WriteProblem(w, r, http.StatusConflict, "sync-in-progress", "A sync is already running.")
		case errors.Is(err, ErrMissing):
			httpserver.WriteProblem(w, r, http.StatusNotFound, "missing", "Lichess username not found.")
		case errors.Is(err, ErrLimited):
			httpserver.WriteProblem(w, r, http.StatusTooManyRequests, "limited", "Lichess rate limit reached.")
		default:
			h.logger.WarnContext(r.Context(), "lichess_sync_failed", slog.String("error", err.Error()))
			httpserver.WriteProblem(w, r, http.StatusBadGateway, "offline", "Could not reach Lichess.")
		}
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, res)
}
