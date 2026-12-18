package auth

import (
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"golang.org/x/time/rate"

	"github.com/sophia/tempo-chess/backend/internal/config"
	"github.com/sophia/tempo-chess/backend/internal/platform/httpserver"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
)

// Handler serves /api/v1/auth/* endpoints.
type Handler struct {
	cfg      *config.Config
	store    *Store
	provider IdentityProvider
	avatars  *AvatarProxy
	audit    *security.AuditLogger
	logger   *slog.Logger
}

func NewHandler(cfg *config.Config, store *Store, provider IdentityProvider, audit *security.AuditLogger, logger *slog.Logger) *Handler {
	return &Handler{
		cfg:      cfg,
		store:    store,
		provider: provider,
		avatars:  NewAvatarProxy(),
		audit:    audit,
		logger:   logger,
	}
}

// Mount attaches all /auth routes onto an API subrouter that already runs Authenticate.
func (h *Handler) Mount(r chi.Router) {
	oauthLimiter := security.NewKeyedRateLimiter(rate.Every(6*time.Second), 10, 15*time.Minute, 2048)

	r.Route("/auth", func(ar chi.Router) {
		ar.Get("/providers", h.handleProviders)
		ar.Get("/me", h.handleMe)

		ar.Group(func(ogr chi.Router) {
			ogr.Use(httpserver.RateLimit(oauthLimiter, "auth_oauth", h.cfg.TrustedProxies, h.audit))
			ogr.Get("/oauth/google/start", h.handleGoogleStart)
			ogr.Get("/oauth/google/callback", h.handleGoogleCallback)
		})

		ar.Group(func(pr chi.Router) {
			pr.Use(RequireAuth)
			pr.Use(RequireCSRF(h.cfg, h.audit))
			pr.Get("/avatar", h.handleAvatar)
			pr.Post("/logout", h.handleLogout)
			pr.Post("/logout-all", h.handleLogoutAll)
			pr.Get("/sessions", h.handleListSessions)
			pr.Delete("/sessions/{sessionId}", h.handleRevokeSession)
			pr.Get("/security-events", h.handleSecurityEvents)
		})
	})
}

func (h *Handler) handleProviders(w http.ResponseWriter, r *http.Request) {
	providers := []string{}
	if h.provider != nil {
		providers = append(providers, h.provider.Name())
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{
		"providers":     providers,
		"allowlistOnly": len(h.cfg.AllowedEmails) > 0,
	})
}

func (h *Handler) handleMe(w http.ResponseWriter, r *http.Request) {
	p := PrincipalFromContext(r.Context())
	if p == nil {
		httpserver.WriteJSON(w, http.StatusOK, map[string]any{
			"authenticated": false,
		})
		return
	}
	userOut := p.User
	if userOut.AvatarURL != "" {
		// Serve via same-origin proxy so COEP: require-corp allows rendering the avatar.
		userOut.AvatarURL = "/api/v1/auth/avatar"
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{
		"authenticated": true,
		"csrfToken":     p.CSRFToken,
		"user":          userOut,
	})
}

func (h *Handler) handleAvatar(w http.ResponseWriter, r *http.Request) {
	p := PrincipalFromContext(r.Context())
	if p == nil || p.User.AvatarURL == "" {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	data, ct, err := h.avatars.Fetch(r.Context(), p.User.ID, p.User.AvatarURL)
	if err != nil {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", ct)
	w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
	w.Header().Set("Cache-Control", "private, max-age=3600")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func (h *Handler) handleGoogleStart(w http.ResponseWriter, r *http.Request) {
	if h.provider == nil {
		httpserver.WriteProblem(w, r, http.StatusServiceUnavailable, "oauth-not-configured", "Google OAuth is not configured on this server.")
		return
	}

	state, err := security.RandomToken(32)
	if err != nil {
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not initialize login.")
		return
	}
	verifier, err := security.RandomToken(32)
	if err != nil {
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not initialize login.")
		return
	}
	nonce, err := security.RandomToken(24)
	if err != nil {
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not initialize login.")
		return
	}

	redirectTo := sanitizeRelativeRedirect(r.URL.Query().Get("redirect"))
	if err := h.store.SaveOAuthState(r.Context(), state, h.provider.Name(), verifier, nonce, redirectTo); err != nil {
		h.logger.ErrorContext(r.Context(), "save_oauth_state_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not initialize login.")
		return
	}

	http.SetCookie(w, &http.Cookie{
		Name:     OAuthStateCookieName(h.cfg),
		Value:    state,
		Path:     "/",
		Expires:  time.Now().UTC().Add(oauthStateLifetime),
		MaxAge:   int(oauthStateLifetime.Seconds()),
		HttpOnly: true,
		Secure:   h.cfg.CookieSecure,
		SameSite: http.SameSiteLaxMode,
	})

	challenge := security.PKCEChallenge(verifier)
	authURL := h.provider.AuthCodeURL(state, nonce, challenge)
	http.Redirect(w, r, authURL, http.StatusFound)
}

func (h *Handler) handleGoogleCallback(w http.ResponseWriter, r *http.Request) {
	if h.provider == nil {
		h.redirectWithError(w, r, "oauth_unavailable")
		return
	}

	ip := httpserver.ClientIP(r, h.cfg.TrustedProxies)
	ua := r.UserAgent()
	stateCookieName := OAuthStateCookieName(h.cfg)
	// Always clear the single-use OAuth state cookie.
	defer clearCookie(w, stateCookieName, h.cfg.CookieSecure)

	if errParam := r.URL.Query().Get("error"); errParam != "" {
		h.audit.Record(r.Context(), security.AuditEvent{
			EventType: "oauth_provider_error",
			IPAddress: ip,
			UserAgent: ua,
			Details:   map[string]any{"error": errParam},
		})
		h.redirectWithError(w, r, "cancelled")
		return
	}

	queryState := r.URL.Query().Get("state")
	code := r.URL.Query().Get("code")
	cookie, err := r.Cookie(stateCookieName)
	if err != nil || queryState == "" || code == "" || !security.EqualString(cookie.Value, queryState) {
		h.audit.Record(r.Context(), security.AuditEvent{
			EventType: "oauth_state_mismatch",
			IPAddress: ip,
			UserAgent: ua,
		})
		h.redirectWithError(w, r, "invalid_state")
		return
	}

	stateRec, err := h.store.ConsumeOAuthState(r.Context(), queryState, h.provider.Name())
	if err != nil {
		h.audit.Record(r.Context(), security.AuditEvent{
			EventType: "oauth_state_expired",
			IPAddress: ip,
			UserAgent: ua,
		})
		h.redirectWithError(w, r, "expired_state")
		return
	}

	identity, err := h.provider.ExchangeAndVerify(r.Context(), code, stateRec.PKCEVerifier, stateRec.Nonce)
	if err != nil {
		h.logger.WarnContext(r.Context(), "oauth_exchange_failed", slog.String("error", err.Error()))
		h.audit.Record(r.Context(), security.AuditEvent{
			EventType: "oauth_exchange_failed",
			IPAddress: ip,
			UserAgent: ua,
		})
		h.redirectWithError(w, r, "exchange_failed")
		return
	}

	if !identity.EmailVerified {
		h.audit.Record(r.Context(), security.AuditEvent{
			EventType: "oauth_unverified_email",
			IPAddress: ip,
			UserAgent: ua,
			Details:   map[string]any{"email": identity.Email},
		})
		h.redirectWithError(w, r, "unverified_email")
		return
	}

	if !h.cfg.EmailAllowed(identity.Email) {
		h.audit.Record(r.Context(), security.AuditEvent{
			EventType: "oauth_allowlist_blocked",
			IPAddress: ip,
			UserAgent: ua,
			Details:   map[string]any{"email": identity.Email},
		})
		h.redirectWithError(w, r, "not_allowed")
		return
	}

	user, created, err := h.store.UpsertOAuthUser(r.Context(), identity)
	if err != nil {
		h.logger.ErrorContext(r.Context(), "upsert_oauth_user_failed", slog.String("error", err.Error()))
		h.redirectWithError(w, r, "server_error")
		return
	}

	// Session rotation: if caller already held an older session, revoke it before issuing a new one.
	if old := PrincipalFromContext(r.Context()); old != nil {
		_ = h.store.DeleteSession(r.Context(), old.SessionID)
	}

	rawToken, _, _, expiresAt, err := h.store.CreateSession(r.Context(), user.ID, ip, ua)
	if err != nil {
		h.logger.ErrorContext(r.Context(), "create_session_failed", slog.String("error", err.Error()))
		h.redirectWithError(w, r, "server_error")
		return
	}

	setSessionCookie(w, h.cfg, rawToken, expiresAt)
	h.audit.Record(r.Context(), security.AuditEvent{
		UserID:    user.ID,
		EventType: "login_success",
		IPAddress: ip,
		UserAgent: ua,
		Details:   map[string]any{"provider": identity.Provider, "new_account": created},
	})

	dest := h.cfg.PublicOrigin + sanitizeRelativeRedirect(stateRec.RedirectTo)
	http.Redirect(w, r, dest, http.StatusFound)
}

func (h *Handler) handleLogout(w http.ResponseWriter, r *http.Request) {
	p := PrincipalFromContext(r.Context())
	if err := h.store.DeleteSession(r.Context(), p.SessionID); err != nil {
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "logout-failed", "Could not end session.")
		return
	}
	clearCookie(w, SessionCookieName(h.cfg), h.cfg.CookieSecure)
	h.audit.Record(r.Context(), security.AuditEvent{
		UserID:    p.User.ID,
		EventType: "logout",
		IPAddress: httpserver.ClientIP(r, h.cfg.TrustedProxies),
		UserAgent: r.UserAgent(),
	})
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) handleLogoutAll(w http.ResponseWriter, r *http.Request) {
	p := PrincipalFromContext(r.Context())
	if err := h.store.DeleteAllUserSessions(r.Context(), p.User.ID); err != nil {
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "logout-all-failed", "Could not revoke sessions.")
		return
	}
	clearCookie(w, SessionCookieName(h.cfg), h.cfg.CookieSecure)
	h.audit.Record(r.Context(), security.AuditEvent{
		UserID:    p.User.ID,
		EventType: "logout_all",
		IPAddress: httpserver.ClientIP(r, h.cfg.TrustedProxies),
		UserAgent: r.UserAgent(),
	})
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) handleListSessions(w http.ResponseWriter, r *http.Request) {
	p := PrincipalFromContext(r.Context())
	sessions, err := h.store.ListUserSessions(r.Context(), p.User.ID, p.SessionID)
	if err != nil {
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not load sessions.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{"sessions": sessions})
}

func (h *Handler) handleRevokeSession(w http.ResponseWriter, r *http.Request) {
	p := PrincipalFromContext(r.Context())
	targetID := chi.URLParam(r, "sessionId")
	deleted, err := h.store.DeleteUserSession(r.Context(), p.User.ID, targetID)
	if err != nil {
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not revoke session.")
		return
	}
	if !deleted {
		httpserver.WriteProblem(w, r, http.StatusNotFound, "session-not-found", "Session not found.")
		return
	}
	if targetID == p.SessionID {
		clearCookie(w, SessionCookieName(h.cfg), h.cfg.CookieSecure)
	}
	h.audit.Record(r.Context(), security.AuditEvent{
		UserID:    p.User.ID,
		EventType: "session_revoked",
		IPAddress: httpserver.ClientIP(r, h.cfg.TrustedProxies),
		UserAgent: r.UserAgent(),
		Details:   map[string]any{"revoked_session_id": targetID},
	})
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) handleSecurityEvents(w http.ResponseWriter, r *http.Request) {
	p := PrincipalFromContext(r.Context())
	events, err := h.store.ListUserSecurityEvents(r.Context(), p.User.ID, 50)
	if err != nil {
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not load security events.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{"events": events})
}

func (h *Handler) redirectWithError(w http.ResponseWriter, r *http.Request, code string) {
	dest := h.cfg.PublicOrigin + "/?auth_error=" + url.QueryEscape(code)
	http.Redirect(w, r, dest, http.StatusFound)
}

// sanitizeRelativeRedirect prevents open redirects: only local paths starting with "/" (and not "//") are allowed.
func sanitizeRelativeRedirect(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" || !strings.HasPrefix(s, "/") || strings.HasPrefix(s, "//") || strings.ContainsAny(s, "\r\n\\") {
		return "/"
	}
	return s
}
