package auth_test

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/sophia/tempo-chess/backend/internal/auth"
	"github.com/sophia/tempo-chess/backend/internal/config"
	"github.com/sophia/tempo-chess/backend/internal/platform/httpserver"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
	"github.com/sophia/tempo-chess/backend/migrations"
)

type fakeGoogleProvider struct {
	lastChallenge string
	lastNonce     string
	identity      *auth.ExternalIdentity
}

func (f *fakeGoogleProvider) Name() string { return "google" }

func (f *fakeGoogleProvider) AuthCodeURL(state, nonce, codeChallenge string) string {
	f.lastChallenge = codeChallenge
	f.lastNonce = nonce
	return "https://accounts.google.test/auth?state=" + url.QueryEscape(state)
}

func (f *fakeGoogleProvider) ExchangeAndVerify(_ context.Context, code, codeVerifier, expectedNonce string) (*auth.ExternalIdentity, error) {
	if code != "valid-code" {
		return nil, auth.ErrStateInvalid
	}
	if security.PKCEChallenge(codeVerifier) != f.lastChallenge {
		return nil, auth.ErrStateInvalid
	}
	if expectedNonce != f.lastNonce {
		return nil, auth.ErrStateInvalid
	}
	return f.identity, nil
}

func setupAuthTest(t *testing.T, allowedEmails []string, id *auth.ExternalIdentity) (http.Handler, *sqlite.DB) {
	t.Helper()
	ctx := context.Background()
	db, err := sqlite.Open(ctx, sqlite.Options{Path: filepath.Join(t.TempDir(), "tempo.db")})
	if err != nil {
		t.Fatalf("sqlite.Open: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if _, err := db.Migrate(ctx, migrations.FS); err != nil {
		t.Fatalf("db.Migrate: %v", err)
	}

	pepper, _ := security.RandomBytes(32)
	allowed := map[string]struct{}{}
	for _, e := range allowedEmails {
		allowed[strings.ToLower(e)] = struct{}{}
	}
	cfg := &config.Config{
		Addr:           "127.0.0.1:8080",
		Env:            "development",
		PublicOrigin:   "http://localhost:5173",
		AllowedOrigins: map[string]struct{}{"http://localhost:5173": {}},
		CookieSecure:   false,
		SessionPepper:  pepper,
		AllowedEmails:  allowed,
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	audit := security.NewAuditLogger(db.Writer, logger)
	store := auth.NewStore(db, cfg.SessionPepper)
	provider := &fakeGoogleProvider{identity: id}
	h := auth.NewHandler(cfg, store, provider, audit, logger)

	router := httpserver.NewRouter(httpserver.Dependencies{
		Config: cfg,
		DB:     db,
		Logger: logger,
		Audit:  audit,
	}, func(api chi.Router) {
		api.Use(auth.Authenticate(cfg, store))
		h.Mount(api)
	})
	return router, db
}

func TestGoogleOAuthFullFlowCSRFAndLogout(t *testing.T) {
	router, _ := setupAuthTest(t, []string{"owner@example.com"}, &auth.ExternalIdentity{
		Provider:      "google",
		Subject:       "sub-123",
		Email:         "owner@example.com",
		EmailVerified: true,
		Name:          "Sophia",
		AvatarURL:     "https://lh3.googleusercontent.com/avatar.png",
	})

	// 1. Guest /auth/me returns authenticated: false.
	meRec := httptest.NewRecorder()
	router.ServeHTTP(meRec, httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil))
	if meRec.Code != http.StatusOK || !strings.Contains(meRec.Body.String(), `"authenticated":false`) {
		t.Fatalf("expected guest /me, got %d %s", meRec.Code, meRec.Body.String())
	}

	// 2. Start OAuth flow (with open-redirect attempt that must be sanitized to "/").
	startRec := httptest.NewRecorder()
	router.ServeHTTP(startRec, httptest.NewRequest(http.MethodGet, "/api/v1/auth/oauth/google/start?redirect=//evil.com", nil))
	if startRec.Code != http.StatusFound {
		t.Fatalf("start status = %d, want 302", startRec.Code)
	}
	loc, err := url.Parse(startRec.Header().Get("Location"))
	if err != nil {
		t.Fatalf("parse redirect: %v", err)
	}
	state := loc.Query().Get("state")
	if state == "" {
		t.Fatal("missing state in redirect")
	}
	var stateCookie *http.Cookie
	for _, c := range startRec.Result().Cookies() {
		if c.Name == "tempo_oauth_state" {
			stateCookie = c
		}
	}
	if stateCookie == nil || !stateCookie.HttpOnly {
		t.Fatal("expected HttpOnly tempo_oauth_state cookie")
	}

	// 3. Complete callback with valid state + PKCE + nonce.
	cbReq := httptest.NewRequest(http.MethodGet, "/api/v1/auth/oauth/google/callback?code=valid-code&state="+url.QueryEscape(state), nil)
	cbReq.AddCookie(stateCookie)
	cbRec := httptest.NewRecorder()
	router.ServeHTTP(cbRec, cbReq)
	if cbRec.Code != http.StatusFound {
		t.Fatalf("callback status = %d, want 302", cbRec.Code)
	}
	if gotLoc := cbRec.Header().Get("Location"); gotLoc != "http://localhost:5173/" {
		t.Fatalf("expected sanitized redirect to /, got %q", gotLoc)
	}

	var sessCookie *http.Cookie
	for _, c := range cbRec.Result().Cookies() {
		if c.Name == "tempo_session" {
			sessCookie = c
		}
	}
	if sessCookie == nil || !sessCookie.HttpOnly {
		t.Fatal("expected HttpOnly tempo_session cookie")
	}

	// 4. Replaying the same OAuth state must fail (single-use).
	replayReq := httptest.NewRequest(http.MethodGet, "/api/v1/auth/oauth/google/callback?code=valid-code&state="+url.QueryEscape(state), nil)
	replayReq.AddCookie(stateCookie)
	replayRec := httptest.NewRecorder()
	router.ServeHTTP(replayRec, replayReq)
	if !strings.Contains(replayRec.Header().Get("Location"), "auth_error=expired_state") {
		t.Fatalf("expected replay rejection, got location %q", replayRec.Header().Get("Location"))
	}

	// 5. Authenticated /auth/me returns user + csrfToken.
	authMeReq := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	authMeReq.AddCookie(sessCookie)
	authMeRec := httptest.NewRecorder()
	router.ServeHTTP(authMeRec, authMeReq)
	var meResp struct {
		Authenticated bool      `json:"authenticated"`
		CSRFToken     string    `json:"csrfToken"`
		User          auth.User `json:"user"`
	}
	if err := json.Unmarshal(authMeRec.Body.Bytes(), &meResp); err != nil {
		t.Fatalf("decode /me: %v", err)
	}
	if !meResp.Authenticated || meResp.CSRFToken == "" || meResp.User.Email != "owner@example.com" || meResp.User.AvatarURL != "/api/v1/auth/avatar" {
		t.Fatalf("unexpected /me response: %+v", meResp)
	}

	// 6. Logout without X-CSRF-Token must be rejected (403).
	badLogoutReq := httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil)
	badLogoutReq.AddCookie(sessCookie)
	badLogoutReq.Header.Set("Origin", "http://localhost:5173")
	badLogoutRec := httptest.NewRecorder()
	router.ServeHTTP(badLogoutRec, badLogoutReq)
	if badLogoutRec.Code != http.StatusForbidden {
		t.Fatalf("logout without CSRF status = %d, want 403", badLogoutRec.Code)
	}

	// 7. Logout with valid X-CSRF-Token succeeds and invalidates session immediately.
	okLogoutReq := httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil)
	okLogoutReq.AddCookie(sessCookie)
	okLogoutReq.Header.Set("Origin", "http://localhost:5173")
	okLogoutReq.Header.Set("X-CSRF-Token", meResp.CSRFToken)
	okLogoutRec := httptest.NewRecorder()
	router.ServeHTTP(okLogoutRec, okLogoutReq)
	if okLogoutRec.Code != http.StatusNoContent {
		t.Fatalf("logout with CSRF status = %d, want 204", okLogoutRec.Code)
	}

	afterReq := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	afterReq.AddCookie(sessCookie)
	afterRec := httptest.NewRecorder()
	router.ServeHTTP(afterRec, afterReq)
	if !strings.Contains(afterRec.Body.String(), `"authenticated":false`) {
		t.Fatalf("expected revoked session to be unauthenticated, got %s", afterRec.Body.String())
	}
}

func TestGoogleOAuthAllowlistBlocksUnauthorizedEmail(t *testing.T) {
	router, db := setupAuthTest(t, []string{"owner@example.com"}, &auth.ExternalIdentity{
		Provider:      "google",
		Subject:       "sub-intruder",
		Email:         "intruder@example.com",
		EmailVerified: true,
		Name:          "Intruder",
	})

	startRec := httptest.NewRecorder()
	router.ServeHTTP(startRec, httptest.NewRequest(http.MethodGet, "/api/v1/auth/oauth/google/start", nil))
	loc, _ := url.Parse(startRec.Header().Get("Location"))
	state := loc.Query().Get("state")
	stateCookie := startRec.Result().Cookies()[0]

	cbReq := httptest.NewRequest(http.MethodGet, "/api/v1/auth/oauth/google/callback?code=valid-code&state="+url.QueryEscape(state), nil)
	cbReq.AddCookie(stateCookie)
	cbRec := httptest.NewRecorder()
	router.ServeHTTP(cbRec, cbReq)

	if !strings.Contains(cbRec.Header().Get("Location"), "auth_error=not_allowed") {
		t.Fatalf("expected allowlist rejection redirect, got %q", cbRec.Header().Get("Location"))
	}
	for _, c := range cbRec.Result().Cookies() {
		if c.Name == "tempo_session" && c.Value != "" {
			t.Fatal("blocked user must never receive a session cookie")
		}
	}

	// Verify audit event was persisted.
	var count int
	if err := db.Reader.QueryRow("SELECT COUNT(*) FROM security_events WHERE event_type = 'oauth_allowlist_blocked'").Scan(&count); err != nil {
		t.Fatalf("query audit: %v", err)
	}
	if count != 1 {
		t.Fatalf("expected 1 oauth_allowlist_blocked event, got %d", count)
	}
}
