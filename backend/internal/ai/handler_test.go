package ai_test

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/sophia/tempo-chess/backend/internal/ai"
	"github.com/sophia/tempo-chess/backend/internal/auth"
	"github.com/sophia/tempo-chess/backend/internal/config"
	"github.com/sophia/tempo-chess/backend/internal/platform/httpserver"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
	"github.com/sophia/tempo-chess/backend/migrations"
)

func setupAITest(t *testing.T, provider, apiKey, baseURL string) (http.Handler, *http.Cookie, string) {
	t.Helper()
	ctx := context.Background()
	db, err := sqlite.Open(ctx, sqlite.Options{Path: filepath.Join(t.TempDir(), "tempo.db")})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if _, err := db.Migrate(ctx, migrations.FS); err != nil {
		t.Fatal(err)
	}
	pepper, _ := security.RandomBytes(32)
	cfg := &config.Config{
		Addr: "127.0.0.1:8080", Env: "development", PublicOrigin: "http://localhost:5173",
		AllowedOrigins: map[string]struct{}{"http://localhost:5173": {}},
		SessionPepper:  pepper,
		AIProvider:     provider,
		AIAPIKey:       apiKey,
		AIBaseURL:      baseURL,
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	audit := security.NewAuditLogger(db.Writer, logger)
	authStore := auth.NewStore(db, pepper)
	aiHandler := ai.NewHandler(cfg, ai.NewClient(cfg), audit, logger)

	router := httpserver.NewRouter(httpserver.Dependencies{Config: cfg, DB: db, Logger: logger, Audit: audit}, func(api chi.Router) {
		api.Use(auth.Authenticate(cfg, authStore))
		aiHandler.Mount(api)
	})

	u, _, err := authStore.UpsertOAuthUser(ctx, &auth.ExternalIdentity{
		Provider: "google", Subject: "sub1", Email: "u@example.com", EmailVerified: true, Name: "Sophia",
	})
	if err != nil {
		t.Fatal(err)
	}
	token, _, csrf, _, err := authStore.CreateSession(ctx, u.ID, "127.0.0.1", "test")
	if err != nil {
		t.Fatal(err)
	}
	return router, &http.Cookie{Name: "tempo_session", Value: token}, csrf
}

func TestAIExplainGemini(t *testing.T) {
	var gotKey string
	var gotBody string
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotKey = r.Header.Get("x-goog-api-key")
		b, _ := io.ReadAll(r.Body)
		gotBody = string(b)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"candidates":[{"content":{"parts":[{"text":"Bxf7+ atrai o rei para f7 e abre caminho para Qd5+."}]}}]}`))
	}))
	defer mock.Close()

	router, cookie, csrf := setupAITest(t, "gemini", "test-secret-key", mock.URL)

	reqBody := `{"puzzleId":"00sHx","fen":"r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4","side":"w","rating":1750,"themes":["attraction"],"solution":["Bxf7+","Kxf7","Qd5+"],"lang":"pt"}`
	req := httptest.NewRequest(http.MethodPost, "/api/v1/ai/explain", bytes.NewBufferString(reqBody))
	req.Header.Set("Origin", "http://localhost:5173")
	req.Header.Set("X-CSRF-Token", csrf)
	req.AddCookie(cookie)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200: %s", rec.Code, rec.Body.String())
	}
	if gotKey != "test-secret-key" {
		t.Fatalf("x-goog-api-key = %q, want test-secret-key", gotKey)
	}
	if !strings.Contains(gotBody, "Bxf7+ Kxf7 Qd5+") {
		t.Fatalf("expected solution in Gemini prompt, got: %s", gotBody)
	}
	var out struct {
		Reply string `json:"reply"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(out.Reply, "Bxf7+") {
		t.Fatalf("unexpected reply: %q", out.Reply)
	}
}

func TestAIExplainDisabledAndGuestRejected(t *testing.T) {
	router, cookie, csrf := setupAITest(t, "gemini", "", "")

	// Guest gets 401
	req := httptest.NewRequest(http.MethodPost, "/api/v1/ai/explain", bytes.NewBufferString(`{"fen":"x","side":"w"}`))
	req.Header.Set("Origin", "http://localhost:5173")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("guest status = %d, want 401", rec.Code)
	}

	// Authenticated user gets 503 when key is not configured
	req2 := httptest.NewRequest(http.MethodPost, "/api/v1/ai/explain", bytes.NewBufferString(`{"fen":"x","side":"w"}`))
	req2.Header.Set("Origin", "http://localhost:5173")
	req2.Header.Set("X-CSRF-Token", csrf)
	req2.AddCookie(cookie)
	rec2 := httptest.NewRecorder()
	router.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusServiceUnavailable {
		t.Fatalf("disabled status = %d, want 503", rec2.Code)
	}
}
