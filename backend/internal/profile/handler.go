package profile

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

// Handler serves /api/v1/profiles/*. Only signed-in players can search for or open profiles.
type Handler struct {
	cfg     *config.Config
	store   *Store
	avatars *auth.AvatarProxy
	audit   *security.AuditLogger
	logger  *slog.Logger
}

func NewHandler(cfg *config.Config, store *Store, audit *security.AuditLogger, logger *slog.Logger) *Handler {
	return &Handler{cfg: cfg, store: store, avatars: auth.NewAvatarProxy(), audit: audit, logger: logger}
}

func (h *Handler) Mount(r chi.Router) {
	searchLimiter := security.NewKeyedRateLimiter(rate.Every(time.Second), 30, 15*time.Minute, 2048)

	r.Route("/profiles", func(pr chi.Router) {
		pr.Use(auth.RequireAuth)
		pr.Use(auth.RequireCSRF(h.cfg, h.audit))

		pr.Get("/me", h.handleGetSettings)
		pr.Put("/me", h.handleSaveSettings)
		pr.With(httpserver.RateLimit(searchLimiter, "profile_search", h.cfg.TrustedProxies, h.audit)).
			Get("/search", h.handleSearch)
		pr.Get("/u/{username}", h.handleGet)
		pr.Get("/u/{username}/avatar", h.handleAvatar)
	})
}

func (h *Handler) fail(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, ErrNotFound):
		httpserver.WriteProblem(w, r, http.StatusNotFound, "profile-not-found", "Profile not found.")
	case errors.Is(err, ErrTaken):
		httpserver.WriteProblem(w, r, http.StatusConflict, "username-taken", "This username is taken.")
	case errors.Is(err, ErrValidation):
		httpserver.WriteProblem(w, r, http.StatusUnprocessableEntity, "validation-failed", err.Error())
	default:
		h.logger.ErrorContext(r.Context(), "profiles_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not load profiles.")
	}
}

func (h *Handler) handleGetSettings(w http.ResponseWriter, r *http.Request) {
	st, err := h.store.GetSettings(r.Context(), auth.PrincipalFromContext(r.Context()).User.ID)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, st)
}

func (h *Handler) handleSaveSettings(w http.ResponseWriter, r *http.Request) {
	var in Settings
	if err := httpserver.DecodeJSON(w, r, 4<<10, &in); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	st, err := h.store.SaveSettings(r.Context(), auth.PrincipalFromContext(r.Context()).User.ID, in)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, st)
}

func (h *Handler) handleSearch(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.Search(r.Context(), r.URL.Query().Get("q"))
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{"profiles": list})
}

func (h *Handler) handleGet(w http.ResponseWriter, r *http.Request) {
	p, err := h.store.Get(r.Context(), auth.PrincipalFromContext(r.Context()).User.ID, chi.URLParam(r, "username"))
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, p)
}

func (h *Handler) handleAvatar(w http.ResponseWriter, r *http.Request) {
	userID, url, err := h.store.AvatarSource(r.Context(), chi.URLParam(r, "username"))
	if err != nil {
		h.fail(w, r, err)
		return
	}
	data, ct, err := h.avatars.Fetch(r.Context(), userID, url)
	if err != nil {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", ct)
	w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
	// Short, so hiding the photo takes effect soon.
	w.Header().Set("Cache-Control", "private, max-age=300")
	_, _ = w.Write(data)
}
