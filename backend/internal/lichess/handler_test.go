package lichess_test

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
	"github.com/sophia/tempo-chess/backend/internal/config"
	"github.com/sophia/tempo-chess/backend/internal/game"
	"github.com/sophia/tempo-chess/backend/internal/lichess"
	"github.com/sophia/tempo-chess/backend/internal/platform/httpserver"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
	"github.com/sophia/tempo-chess/backend/migrations"
)

func TestLichessSyncAntiSSRFAndDeduplication(t *testing.T) {
	// Mock Lichess upstream server.
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/user/thibault":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"id":"thibault","username":"Thibault"}`))
		case "/games/user/thibault":
			w.Header().Set("Content-Type", "application/x-ndjson")
			// 1 valid standard rapid game, 1 chess960 game (skipped), 1 aborted game (skipped).
			ndjson := "" +
				`{"id":"q7ZvsdUF","rated":true,"variant":"standard","speed":"rapid","perf":"rapid","createdAt":1797600000000,"lastMoveAt":1797600600000,"status":"mate","winner":"white","players":{"white":{"user":{"name":"Thibault","id":"thibault"},"rating":1850},"black":{"user":{"name":"Opponent","id":"opponent"},"rating":1790}},"opening":{"eco":"C50","name":"Italian Game","ply":6},"clock":{"initial":600,"increment":0},"pgn":"[Event \"Rated rapid game\"]\n[Site \"https://lichess.org/q7ZvsdUF\"]\n[White \"Thibault\"]\n[Black \"Opponent\"]\n[Result \"1-0\"]\n[TimeControl \"600+0\"]\n[ECO \"C50\"]\n[Opening \"Italian Game\"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 1-0"}` + "\n" +
				`{"id":"AbCd1234","rated":true,"variant":"chess960","speed":"blitz","perf":"chess960","createdAt":1797590000000,"lastMoveAt":1797590200000,"status":"resign","winner":"white","players":{"white":{"user":{"name":"Thibault","id":"thibault"},"rating":1800},"black":{"user":{"name":"Opponent","id":"opponent"},"rating":1750}},"pgn":"[Event \"Rated chess960 game\"]\n[Result \"1-0\"]\n\n1. e4 e5 1-0"}` + "\n" +
				`{"id":"ZyXw9876","rated":false,"variant":"standard","speed":"blitz","perf":"blitz","createdAt":1797580000000,"lastMoveAt":1797580010000,"status":"aborted","players":{"white":{"user":{"name":"Thibault","id":"thibault"}},"black":{"user":{"name":"Opponent","id":"opponent"}}},"pgn":"[Event \"Casual blitz game\"]\n[Result \"*\"]\n\n*"}` + "\n"
			_, _ = w.Write([]byte(ndjson))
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
		Provider: "google", Subject: "sub-li", Email: "li@example.com", EmailVerified: true, Name: "Sophia",
	})
	rawToken, _, csrfToken, _, _ := authStore.CreateSession(ctx, user.ID, "127.0.0.1", "test")
	cookie := &http.Cookie{Name: "tempo_session", Value: rawToken}

	client := lichess.NewClientWithBaseURL(upstream.URL, upstream.Client())
	svc := lichess.NewService(db, client)
	h := lichess.NewHandler(cfg, svc, audit, logger)
	gameStore := game.NewStore(db)
	gameHandler := game.NewHandler(cfg, gameStore, audit, logger)

	router := httpserver.NewRouter(httpserver.Dependencies{
		Config: cfg, DB: db, Logger: logger, Audit: audit,
	}, func(api chi.Router) {
		api.Use(auth.Authenticate(cfg, authStore))
		h.Mount(api)
		gameHandler.Mount(api)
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

	// 1. Anti-SSRF: public proxy rejects path traversal / invalid usernames and invalid params.
	ssrfUser := httptest.NewRecorder()
	router.ServeHTTP(ssrfUser, httptest.NewRequest(http.MethodGet, "/api/v1/integrations/lichess/public/user?username=../../etc/passwd", nil))
	if ssrfUser.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on SSRF username, got %d", ssrfUser.Code)
	}
	badMax := httptest.NewRecorder()
	router.ServeHTTP(badMax, httptest.NewRequest(http.MethodGet, "/api/v1/integrations/lichess/public/games?username=thibault&max=9999", nil))
	if badMax.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on excessive max, got %d", badMax.Code)
	}

	// Valid public proxy calls work for Guest mode.
	okUser := httptest.NewRecorder()
	router.ServeHTTP(okUser, httptest.NewRequest(http.MethodGet, "/api/v1/integrations/lichess/public/user?username=thibault", nil))
	if okUser.Code != http.StatusOK {
		t.Fatalf("expected 200 on valid public user proxy, got %d: %s", okUser.Code, okUser.Body.String())
	}

	// 2. Save connection username.
	putRec := do(http.MethodPut, "/api/v1/integrations/lichess", `{"username":"Thibault"}`)
	if putRec.Code != http.StatusOK {
		t.Fatalf("PUT /integrations/lichess = %d: %s", putRec.Code, putRec.Body.String())
	}

	// 3. First sync imports 1 standard chess game and skips 1 chess960 + 1 aborted game.
	s1 := do(http.MethodPost, "/api/v1/integrations/lichess/sync", `{"limit":25,"incremental":false}`)
	if s1.Code != http.StatusOK {
		t.Fatalf("POST /sync #1 = %d: %s", s1.Code, s1.Body.String())
	}
	var res1 lichess.SyncResult
	_ = json.Unmarshal(s1.Body.Bytes(), &res1)
	if res1.Added != 1 || res1.Skipped != 2 || res1.Connection.Username != "Thibault" {
		t.Fatalf("unexpected sync #1 result: %+v", res1)
	}

	// 4. Verify game is stored with source=lichess, opening, and external URL.
	listRec := do(http.MethodGet, "/api/v1/games?source=lichess&limit=10", "")
	if listRec.Code != http.StatusOK {
		t.Fatalf("GET /games?source=lichess = %d: %s", listRec.Code, listRec.Body.String())
	}
	var listResp struct {
		Games []game.Game `json:"games"`
	}
	_ = json.Unmarshal(listRec.Body.Bytes(), &listResp)
	if len(listResp.Games) != 1 {
		t.Fatalf("expected 1 lichess game, got %d", len(listResp.Games))
	}
	g := listResp.Games[0]
	if g.Imported == nil || g.Imported.Source != "lichess" || g.Imported.ExternalURL != "https://lichess.org/q7ZvsdUF" || g.Imported.TimeClass != "rapid" {
		t.Fatalf("unexpected imported meta: %+v", g.Imported)
	}
	if g.Opening == nil || g.Opening.ECO != "C50" || g.Opening.Name != "Italian Game" {
		t.Fatalf("unexpected opening: %+v", g.Opening)
	}

	// 5. Second incremental sync deduplicates and adds 0 games.
	s2 := do(http.MethodPost, "/api/v1/integrations/lichess/sync", `{"limit":25,"incremental":true}`)
	if s2.Code != http.StatusOK {
		t.Fatalf("POST /sync #2 = %d: %s", s2.Code, s2.Body.String())
	}
	var res2 lichess.SyncResult
	_ = json.Unmarshal(s2.Body.Bytes(), &res2)
	if res2.Added != 0 {
		t.Fatalf("expected 0 added on duplicate incremental sync, got %+v", res2)
	}

	// 6. Delete connection works.
	delRec := do(http.MethodDelete, "/api/v1/integrations/lichess", "")
	if delRec.Code != http.StatusNoContent {
		t.Fatalf("DELETE /integrations/lichess = %d", delRec.Code)
	}
	getRec := do(http.MethodGet, "/api/v1/integrations/lichess", "")
	if getRec.Code != http.StatusOK || !bytes.Contains(getRec.Body.Bytes(), []byte(`"connection":null`)) {
		t.Fatalf("expected null connection after delete, got %d: %s", getRec.Code, getRec.Body.String())
	}
}
