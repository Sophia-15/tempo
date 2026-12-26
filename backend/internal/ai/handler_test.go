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
	aiHandler := ai.NewHandler(cfg, ai.NewClient(cfg), ai.NewStore(db), audit, logger)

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

func TestAIWalkthroughVerifyAndCache(t *testing.T) {
	calls := 0
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.Header().Set("Content-Type", "application/json")
		// Intentionally include one hallucinated square (h7) in move 1 so VerifyWalkthrough swaps it.
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"{\"idea\":\"The bishop attacks the king and rook at once.\",\"moves\":[\"Your knight on h7 guards f2.\"],\"whatIfs\":[\"The knight on e4 protects f2 so the king cannot take.\"]}"}}]}`))
	}))
	defer mock.Close()

	router, cookie, csrf := setupAITest(t, "groq", "test-groq-key", mock.URL)

	reqBody := `{
		"puzzleId":"qIH4G",
		"lang":"en",
		"side":"b",
		"themes":["Forks"],
		"lineSummary":"Bxf2+ Kf1 Bxe1 Kxe1",
		"fallbackIdea":"Fallback idea.",
		"moves":[{"label":"1... Bxf2+","points":"+1","facts":"attacks king g1, rook e1; f2 guarded by knight e4","fallback":"Fallback move 1."}],
		"whatIfs":[{"question":"Can the king take the bishop?","facts":"f2 guarded by knight e4","fallback":"Fallback what-if."}]
	}`

	send := func() map[string]any {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/ai/walkthrough", bytes.NewBufferString(reqBody))
		req.Header.Set("Origin", "http://localhost:5173")
		req.Header.Set("X-CSRF-Token", csrf)
		req.AddCookie(cookie)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200: %s", rec.Code, rec.Body.String())
		}
		var out map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
			t.Fatal(err)
		}
		return out
	}

	first := send()
	if first["source"] != "ai" {
		t.Fatalf("first source = %v, want ai", first["source"])
	}
	if first["idea"] != "The bishop attacks the king and rook at once." {
		t.Fatalf("unexpected idea: %v", first["idea"])
	}
	moves := first["moves"].([]any)
	if moves[0] != "Fallback move 1." {
		t.Fatalf("hallucinated square h7 was not swapped for fallback: got %v", moves[0])
	}
	whatIfs := first["whatIfs"].([]any)
	if whatIfs[0] != "The knight on e4 protects f2 so the king cannot take." {
		t.Fatalf("valid what-if was unexpectedly replaced: got %v", whatIfs[0])
	}

	// Second call must hit SQLite cache and NOT call upstream again.
	second := send()
	if second["source"] != "cache" {
		t.Fatalf("second source = %v, want cache", second["source"])
	}
	if calls != 1 {
		t.Fatalf("upstream calls = %d, want 1 (cached)", calls)
	}
}

func TestAICustomWhatIf(t *testing.T) {
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"After Kf8, White answers with Qxf7# for checkmate."}}]}`))
	}))
	defer mock.Close()

	router, cookie, csrf := setupAITest(t, "groq", "test-groq-key", mock.URL)
	body := `{"puzzleId":"abc","lang":"en","side":"w","lineSummary":"Bxf7+ Kxf7","boardPieces":"White: Qd5, Bc4 | Black: Ke8","question":"What if Kf8?","moveFacts":"move Kf8; best reply Qxf7#","fallback":"After Kf8, Qxf7# wins."}`
	req := httptest.NewRequest(http.MethodPost, "/api/v1/ai/what-if", bytes.NewBufferString(body))
	req.Header.Set("Origin", "http://localhost:5173")
	req.Header.Set("X-CSRF-Token", csrf)
	req.AddCookie(cookie)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200: %s", rec.Code, rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), "Qxf7#") {
		t.Fatalf("unexpected body: %s", rec.Body.String())
	}
}
