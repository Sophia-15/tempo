package player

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

const maxLocalImportBytes = 4 << 20 // 4 MiB

// Handler serves /api/v1/me/* endpoints.
type Handler struct {
	cfg    *config.Config
	store  *Store
	audit  *security.AuditLogger
	logger *slog.Logger
}

func NewHandler(cfg *config.Config, store *Store, audit *security.AuditLogger, logger *slog.Logger) *Handler {
	return &Handler{
		cfg:    cfg,
		store:  store,
		audit:  audit,
		logger: logger,
	}
}

// Mount attaches /me routes onto an API subrouter that already runs auth.Authenticate.
func (h *Handler) Mount(r chi.Router) {
	importLimiter := security.NewKeyedRateLimiter(rate.Every(10*time.Second), 10, 15*time.Minute, 1024)

	r.Route("/me", func(mr chi.Router) {
		mr.Use(auth.RequireAuth)
		mr.Use(auth.RequireCSRF(h.cfg, h.audit))

		mr.Get("/profile", h.handleGetProfile)
		mr.Patch("/profile", h.handlePatchProfile)
		mr.Get("/preferences", h.handleGetPreferences)
		mr.Patch("/preferences", h.handlePatchPreferences)
		mr.Get("/bootstrap", h.handleGetBootstrap)

		mr.With(httpserver.RateLimit(importLimiter, "local_import", h.cfg.TrustedProxies, h.audit)).
			Post("/import-local", h.handleImportLocal)
	})
}

func (h *Handler) handleGetProfile(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	profile, err := h.store.GetProfile(r.Context(), p.User.ID)
	if err != nil {
		h.logger.ErrorContext(r.Context(), "get_profile_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not load profile.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, profile)
}

func (h *Handler) handlePatchProfile(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	var patch ProfilePatch
	if err := httpserver.DecodeJSON(w, r, 16<<10, &patch); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	profile, err := h.store.PatchProfile(r.Context(), p.User.ID, patch)
	if err != nil {
		if errors.Is(err, ErrValidation) {
			httpserver.WriteProblem(w, r, http.StatusUnprocessableEntity, "validation-failed", err.Error())
			return
		}
		h.logger.ErrorContext(r.Context(), "patch_profile_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not update profile.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, profile)
}

func (h *Handler) handleGetPreferences(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	prefs, err := h.store.GetPreferences(r.Context(), p.User.ID)
	if err != nil {
		h.logger.ErrorContext(r.Context(), "get_preferences_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not load preferences.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, prefs)
}

func (h *Handler) handlePatchPreferences(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	var patch PreferencesPatch
	if err := httpserver.DecodeJSON(w, r, 32<<10, &patch); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	prefs, err := h.store.PatchPreferences(r.Context(), p.User.ID, patch)
	if err != nil {
		if errors.Is(err, ErrValidation) {
			httpserver.WriteProblem(w, r, http.StatusUnprocessableEntity, "validation-failed", err.Error())
			return
		}
		h.logger.ErrorContext(r.Context(), "patch_preferences_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not update preferences.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, prefs)
}

func (h *Handler) handleGetBootstrap(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	data, err := h.store.GetBootstrap(r.Context(), p.User.ID)
	if err != nil {
		h.logger.ErrorContext(r.Context(), "get_bootstrap_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not load account state.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, data)
}

func (h *Handler) handleImportLocal(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	var payload LocalImportPayload
	if err := httpserver.DecodeJSONLenient(w, r, maxLocalImportBytes, &payload); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	summary, err := h.store.ImportLocal(r.Context(), p.User.ID, payload)
	if err != nil {
		if errors.Is(err, ErrValidation) {
			httpserver.WriteProblem(w, r, http.StatusUnprocessableEntity, "validation-failed", err.Error())
			return
		}
		h.logger.ErrorContext(r.Context(), "import_local_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not import local data.")
		return
	}

	h.audit.Record(r.Context(), security.AuditEvent{
		UserID:    p.User.ID,
		EventType: "local_data_imported",
		IPAddress: httpserver.ClientIP(r, h.cfg.TrustedProxies),
		UserAgent: r.UserAgent(),
		Details: map[string]any{
			"games":           summary.ImportedGames,
			"awards":          summary.ImportedAwards,
			"custom_openings": summary.ImportedCustomOpenings,
			"srs":             summary.ImportedSRS,
			"attempts":        summary.ImportedAttempts,
		},
	})
	httpserver.WriteJSON(w, http.StatusOK, summary)
}
