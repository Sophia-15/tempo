package chesscom_test

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/sophia/tempo-chess/backend/internal/auth"
	"github.com/sophia/tempo-chess/backend/internal/chesscom"
	"github.com/sophia/tempo-chess/backend/internal/config"
	"github.com/sophia/tempo-chess/backend/internal/platform/httpserver"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
	"github.com/sophia/tempo-chess/backend/migrations"
)

func TestChessComSyncAntiSSRFAndDeduplication(t *testing.T) {
	// Mock Chess.com upstream server.
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/magnus":
			_, _ = w.Write([]byte(`{"username":"Magnus"}`))
		case "/magnus/games/archives":
			_, _ = w.Write([]byte(`{"archives":["https://api.chess.com/pub/player/magnus/games/2026/12"]}`))
		case "/magnus/games/2026/12":
			_, _ = w.Write([]byte(`{"games":[
				{
					"url":"https://www.chess.com/game/live/999001",
					"end_time":1797600000,
					"rules":"chess",
					"time_class":"rapid",
					"rated":true,
					"pgn":"[Event \"Live Chess\"]\n[Site \"Chess.com\"]\n[White \"Magnus\"]\n[Black \"Opponent\"]\n[WhiteElo \"2830\"]\n[BlackElo \"2700\"]\n[Result \"1-0\"]\n[ECO \"C65\"]\n[ECOUrl \"https://www.chess.com/openings/Ruy-Lopez-Opening-Berlin-Defense\"]\n[TimeControl \"600\"]\n[Termination \"Magnus won by checkmate\"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 Nf6 1-0"
				},
				{
					"url":"https://www.chess.com/game/live/999002",
					"end_time":1797590000,
					"rules":"chess960",
					"time_class":"blitz",
					"rated":true,
					"pgn":"[Result \"1-0\"]\n\n1. e4 e5 1-0"
				}
			]}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer upstream.Close()

	ctx := context.Background()
	db, err := sqlite.Open(ctx, sqlite.Options{Path: filepath.Join(t.TempDir(), "tempo.db")})
	if err != nil {
		t.Fatalf("sqlite.Open: %v", err)
	}
	defer db.Close()
	if _, err := db.Migrate(ctx, migrations.FS); err != nil {
		t.Fatalf("db.Migrate: %v", err)
	}

	pepper, _ := security.RandomBytes(32)
	cfg := &config.Config{
		Addr:           "127.0.0.1:8080",
		Env:            "development",
		PublicOrigin:   "http://localhost:5173",
		AllowedOrigins: map[string]struct{}{"http://localhost:5173": {}},
		SessionPepper:  pepper,
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	audit := security.NewAuditLogger(db.Writer, logger)

	authStore := auth.NewStore(db, cfg.SessionPepper)
	user, _, _ := authStore.UpsertOAuthUser(ctx, &auth.ExternalIdentity{
		Provider: "google", Subject: "sub-cc", Email: "cc@example.com", EmailVerified: true, Name: "Sophia",
	})
	rawToken, _, csrfToken, _, _ := authStore.CreateSession(ctx, user.ID, "127.0.0.1", "test")
	cookie := &http.Cookie{Name: "tempo_session", Value: rawToken}

	client := chesscom.NewClientWithBaseURL(upstream.URL, upstream.Client())
	svc := chesscom.NewService(db, client)
	h := chesscom.NewHandler(cfg, svc, audit, logger)

	router := httpserver.NewRouter(httpserver.Dependencies{
		Config: cfg, DB: db, Logger: logger, Audit: audit,
	}, func(api chi.Router) {
		api.Use(auth.Authenticate(cfg, authStore))
		h.Mount(api)
	})

	do := func(method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, bytes.NewBufferString(body))
		req.AddCookie(cookie)
		req.Header.Set("Origin", "http://localhost:5173")
		req.Header.Set("X-CSRF-Token", csrfToken)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}

	// 1. Anti-SSRF: public proxy rejects path traversal / arbitrary URLs.
	ssrfRec := httptest.NewRecorder()
	router.ServeHTTP(ssrfRec, httptest.NewRequest(http.MethodGet, "/api/v1/integrations/chesscom/public?path=../../etc/passwd", nil))
	if ssrfRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on SSRF path, got %d", ssrfRec.Code)
	}

	// 2. Save connection username.
	putRec := do(http.MethodPut, "/api/v1/integrations/chesscom", `{"username":"Magnus"}`)
	if putRec.Code != http.StatusOK {
		t.Fatalf("PUT /integrations/chesscom = %d: %s", putRec.Code, putRec.Body.String())
	}

	// 3. First sync imports 1 standard chess game and skips 1 chess960 game.
	s1 := do(http.MethodPost, "/api/v1/integrations/chesscom/sync", `{"limit":25,"incremental":false}`)
	if s1.Code != http.StatusOK {
		t.Fatalf("POST /sync #1 = %d: %s", s1.Code, s1.Body.String())
	}
	var res1 chesscom.SyncResult
	_ = json.Unmarshal(s1.Body.Bytes(), &res1)
	if res1.Added != 1 || res1.Skipped != 1 || res1.Connection.Username != "Magnus" {
		t.Fatalf("unexpected sync #1 result: %+v", res1)
	}

	// 4. Second incremental sync deduplicates and adds 0 games.
	s2 := do(http.MethodPost, "/api/v1/integrations/chesscom/sync", `{"limit":25,"incremental":true}`)
	if s2.Code != http.StatusOK {
		t.Fatalf("POST /sync #2 = %d: %s", s2.Code, s2.Body.String())
	}
	var res2 chesscom.SyncResult
	_ = json.Unmarshal(s2.Body.Bytes(), &res2)
	if res2.Added != 0 {
		t.Fatalf("expected 0 added on duplicate incremental sync, got %+v", res2)
	}
}
