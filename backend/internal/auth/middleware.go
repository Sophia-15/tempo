package auth

import (
	"context"
	"net/http"
	"time"

	"github.com/sophia/tempo-chess/backend/internal/config"
	"github.com/sophia/tempo-chess/backend/internal/platform/httpserver"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
)

type principalCtxKey struct{}

// PrincipalFromContext retrieves the authenticated Principal, or nil for guests.
func PrincipalFromContext(ctx context.Context) *Principal {
	p, _ := ctx.Value(principalCtxKey{}).(*Principal)
	return p
}

// SessionCookieName uses the __Host- prefix when Secure cookies are enabled (HTTPS)
// to prevent subdomain cookie-tossing attacks.
func SessionCookieName(cfg *config.Config) string {
	if cfg.CookieSecure {
		return "__Host-tempo_session"
	}
	return "tempo_session"
}

func OAuthStateCookieName(cfg *config.Config) string {
	if cfg.CookieSecure {
		return "__Host-tempo_oauth_state"
	}
	return "tempo_oauth_state"
}

// Authenticate resolves the session cookie if present and attaches Principal to ctx.
// Guest requests pass through untouched.
func Authenticate(cfg *config.Config, store *Store) func(http.Handler) http.Handler {
	cookieName := SessionCookieName(cfg)
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			c, err := r.Cookie(cookieName)
			if err == nil && c.Value != "" {
				if p, err := store.LookupSession(r.Context(), c.Value); err == nil {
					ctx := context.WithValue(r.Context(), principalCtxKey{}, p)
					next.ServeHTTP(w, r.WithContext(ctx))
					return
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

// RequireAuth blocks unauthenticated requests with RFC 9457 401.
func RequireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if PrincipalFromContext(r.Context()) == nil {
			httpserver.WriteProblem(w, r, http.StatusUnauthorized, "unauthorized", "Authentication required.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// RequireCSRF enforces layer 2 of CSRF defense on unsafe HTTP methods for authenticated sessions.
func RequireCSRF(cfg *config.Config, audit *security.AuditLogger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch r.Method {
			case http.MethodGet, http.MethodHead, http.MethodOptions, http.MethodTrace:
				next.ServeHTTP(w, r)
				return
			}

			p := PrincipalFromContext(r.Context())
			if p == nil {
				httpserver.WriteProblem(w, r, http.StatusUnauthorized, "unauthorized", "Authentication required.")
				return
			}

			presented := r.Header.Get("X-CSRF-Token")
			if !security.VerifyCSRFToken(presented, p.SessionID, p.CSRFSecret) {
				if audit != nil {
					audit.Record(r.Context(), security.AuditEvent{
						UserID:    p.User.ID,
						EventType: "csrf_token_invalid",
						IPAddress: httpserver.ClientIP(r, cfg.TrustedProxies),
						UserAgent: r.UserAgent(),
						Details:   map[string]any{"path": r.URL.Path, "method": r.Method},
					})
				}
				httpserver.WriteProblem(w, r, http.StatusForbidden, "csrf-invalid", "Missing or invalid CSRF token.")
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

func setSessionCookie(w http.ResponseWriter, cfg *config.Config, token string, expiresAt time.Time) {
	http.SetCookie(w, &http.Cookie{
		Name:     SessionCookieName(cfg),
		Value:    token,
		Path:     "/",
		Expires:  expiresAt,
		MaxAge:   int(time.Until(expiresAt).Seconds()),
		HttpOnly: true,
		Secure:   cfg.CookieSecure,
		SameSite: http.SameSiteLaxMode,
	})
}

func clearCookie(w http.ResponseWriter, name string, secure bool) {
	http.SetCookie(w, &http.Cookie{
		Name:     name,
		Value:    "",
		Path:     "/",
		Expires:  time.Unix(0, 0),
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   secure,
		SameSite: http.SameSiteLaxMode,
	})
}
