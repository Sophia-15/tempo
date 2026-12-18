package httpserver_test

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/sophia/tempo-chess/backend/internal/config"
	"github.com/sophia/tempo-chess/backend/internal/platform/httpserver"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
	"github.com/sophia/tempo-chess/backend/migrations"
)

func TestHealthSecurityHeadersAndOriginGuard(t *testing.T) {
	ctx := context.Background()
	dbPath := filepath.Join(t.TempDir(), "tempo.db")
	db, err := sqlite.Open(ctx, sqlite.Options{Path: dbPath})
	if err != nil {
		t.Fatalf("sqlite.Open: %v", err)
	}
	defer db.Close()
	if _, err := db.Migrate(ctx, migrations.FS); err != nil {
		t.Fatalf("db.Migrate: %v", err)
	}

	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	cfg := &config.Config{
		Addr:           "127.0.0.1:8080",
		Env:            "development",
		PublicOrigin:   "http://localhost:5173",
		AllowedOrigins: map[string]struct{}{"http://localhost:5173": {}},
		CookieSecure:   true,
	}
	audit := security.NewAuditLogger(db.Writer, logger)
	handler := httpserver.NewRouter(httpserver.Dependencies{
		Config: cfg,
		DB:     db,
		Logger: logger,
		Audit:  audit,
	}, func(api chi.Router) {
		api.Post("/echo", func(w http.ResponseWriter, r *http.Request) {
			httpserver.WriteJSON(w, http.StatusOK, map[string]string{"ok": "true"})
		})
	})

	// 1. Readiness probe + security headers.
	req := httptest.NewRequest(http.MethodGet, "/readyz", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /readyz status = %d, want 200", rec.Code)
	}
	for hdr, want := range map[string]string{
		"X-Content-Type-Options":       "nosniff",
		"X-Frame-Options":              "DENY",
		"Cross-Origin-Opener-Policy":   "same-origin",
		"Cross-Origin-Embedder-Policy": "require-corp",
	} {
		if got := rec.Header().Get(hdr); got != want {
			t.Errorf("header %s = %q, want %q", hdr, got, want)
		}
	}
	if rec.Header().Get("Strict-Transport-Security") == "" {
		t.Error("expected HSTS header when CookieSecure=true")
	}

	// 2. Cross-site POST must be blocked by OriginGuard and audited.
	badReq := httptest.NewRequest(http.MethodPost, "/api/v1/echo", nil)
	badReq.Header.Set("Origin", "https://evil.example")
	badReq.Header.Set("Sec-Fetch-Site", "cross-site")
	badRec := httptest.NewRecorder()
	handler.ServeHTTP(badRec, badReq)
	if badRec.Code != http.StatusForbidden {
		t.Fatalf("cross-site POST status = %d, want 403", badRec.Code)
	}
	if ct := badRec.Header().Get("Content-Type"); ct != "application/problem+json; charset=utf-8" {
		t.Fatalf("expected RFC 9457 content-type, got %q", ct)
	}

	// 3. Trusted origin POST passes OriginGuard and sets Cache-Control: no-store.
	okReq := httptest.NewRequest(http.MethodPost, "/api/v1/echo", nil)
	okReq.Header.Set("Origin", "http://localhost:5173")
	okReq.Header.Set("Sec-Fetch-Site", "same-origin")
	okRec := httptest.NewRecorder()
	handler.ServeHTTP(okRec, okReq)
	if okRec.Code != http.StatusOK {
		t.Fatalf("same-origin POST status = %d, want 200", okRec.Code)
	}
	if cc := okRec.Header().Get("Cache-Control"); cc != "no-store" {
		t.Fatalf("expected Cache-Control=no-store on /api/, got %q", cc)
	}
}
