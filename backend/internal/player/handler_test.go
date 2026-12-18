package player_test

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
	"github.com/sophia/tempo-chess/backend/internal/platform/httpserver"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
	"github.com/sophia/tempo-chess/backend/internal/player"
	"github.com/sophia/tempo-chess/backend/migrations"
)

func TestProfilePreferencesAndIdempotentLocalImport(t *testing.T) {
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
	user, _, err := authStore.UpsertOAuthUser(ctx, &auth.ExternalIdentity{
		Provider: "google", Subject: "sub-1", Email: "player@example.com", EmailVerified: true, Name: "Sophia",
	})
	if err != nil {
		t.Fatalf("UpsertOAuthUser: %v", err)
	}
	rawToken, _, csrfToken, _, err := authStore.CreateSession(ctx, user.ID, "127.0.0.1", "test-agent")
	if err != nil {
		t.Fatalf("CreateSession: %v", err)
	}
	sessCookie := &http.Cookie{Name: "tempo_session", Value: rawToken}

	playerStore := player.NewStore(db)
	playerHandler := player.NewHandler(cfg, playerStore, audit, logger)

	router := httpserver.NewRouter(httpserver.Dependencies{
		Config: cfg, DB: db, Logger: logger, Audit: audit,
	}, func(api chi.Router) {
		api.Use(auth.Authenticate(cfg, authStore))
		playerHandler.Mount(api)
	})

	// 1. Patch profile (timezone + displayName).
	patchBody := `{"displayName":"Grandmaster","locale":"en","timezone":"America/Sao_Paulo"}`
	req := httptest.NewRequest(http.MethodPatch, "/api/v1/me/profile", bytes.NewBufferString(patchBody))
	req.AddCookie(sessCookie)
	req.Header.Set("Origin", "http://localhost:5173")
	req.Header.Set("X-CSRF-Token", csrfToken)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("PATCH /me/profile = %d: %s", rec.Code, rec.Body.String())
	}
	var prof player.Profile
	_ = json.Unmarshal(rec.Body.Bytes(), &prof)
	if prof.DisplayName != "Grandmaster" || prof.Locale != "en" || prof.Timezone != "America/Sao_Paulo" {
		t.Fatalf("unexpected profile: %+v", prof)
	}

	// 2. Patch preferences (reject invalid board theme, accept valid).
	badPrefReq := httptest.NewRequest(http.MethodPatch, "/api/v1/me/preferences", bytes.NewBufferString(`{"board":"neon"}`))
	badPrefReq.AddCookie(sessCookie)
	badPrefReq.Header.Set("Origin", "http://localhost:5173")
	badPrefReq.Header.Set("X-CSRF-Token", csrfToken)
	badPrefRec := httptest.NewRecorder()
	router.ServeHTTP(badPrefRec, badPrefReq)
	if badPrefRec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("expected 422 on invalid board theme, got %d", badPrefRec.Code)
	}

	okPrefReq := httptest.NewRequest(http.MethodPatch, "/api/v1/me/preferences", bytes.NewBufferString(`{"theme":"midnight","board":"ocean","repertoireTiers":{"najdorf":"full"}}`))
	okPrefReq.AddCookie(sessCookie)
	okPrefReq.Header.Set("Origin", "http://localhost:5173")
	okPrefReq.Header.Set("X-CSRF-Token", csrfToken)
	okPrefRec := httptest.NewRecorder()
	router.ServeHTTP(okPrefRec, okPrefReq)
	if okPrefRec.Code != http.StatusOK {
		t.Fatalf("PATCH /me/preferences = %d: %s", okPrefRec.Code, okPrefRec.Body.String())
	}

	// 3. Idempotent local IndexedDB import (run twice, second run must not duplicate rows).
	importPayload := `{
		"player": {
			"id": "local-uuid-123",
			"name": "LocalName",
			"createdAt": "2026-12-01T10:00:00Z",
			"rapid": {"value": 1150, "rd": 90, "vol": 0.06, "best": 1200, "history": [{"date":"2026-12-01T10:00:00Z","value":1150}]},
			"puzzlePoints": 420,
			"streak": {"current": 4, "best": 9, "lastDay": "2026-12-18", "days": ["2026-12-18"]},
			"rushBest": {"3": 14}
		},
		"games": [{
			"id": "game-local-1",
			"opponentId": "pip",
			"playerColor": "w",
			"timeControl": "10",
			"pgn": "1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#",
			"result": "1-0",
			"endReason": "mate",
			"playedAt": "2026-12-18T10:00:00Z"
		}],
		"awards": {"first-win": "2026-12-18T10:00:00Z"},
		"activity": {"2026-12-18": {"games": 1, "puzzles": 3, "lessons": 0}},
		"customOpenings": [{
			"id": "custom-1",
			"name": "My Vienna",
			"side": "w",
			"tint": "var(--card)",
			"key": "e4 e5 Nc3",
			"lines": [{"id": "custom-1-0", "name": "Main", "moves": "e4 e5 Nc3 Nf6 f4"}]
		}],
		"srs": {
			"custom-1-0": {"s": 7.5, "d": 4.2, "due": "2026-12-25", "last": "2026-12-18", "reps": 3, "lapses": 0, "lastResult": "pass"}
		}
	}`

	runImport := func() player.ImportSummary {
		r := httptest.NewRequest(http.MethodPost, "/api/v1/me/import-local", bytes.NewBufferString(importPayload))
		r.AddCookie(sessCookie)
		r.Header.Set("Origin", "http://localhost:5173")
		r.Header.Set("X-CSRF-Token", csrfToken)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		if w.Code != http.StatusOK {
			t.Fatalf("POST /me/import-local = %d: %s", w.Code, w.Body.String())
		}
		var sum player.ImportSummary
		_ = json.Unmarshal(w.Body.Bytes(), &sum)
		return sum
	}

	first := runImport()
	if first.ImportedGames != 1 || first.ImportedAwards != 1 || first.ImportedCustomOpenings != 1 || first.ImportedSRS != 1 || first.ImportedActivityDays != 1 {
		t.Fatalf("unexpected first import summary: %+v", first)
	}
	second := runImport()
	if second.ImportedGames != 0 || second.ImportedAwards != 0 || second.ImportedCustomOpenings != 0 || second.ImportedSRS != 0 {
		t.Fatalf("expected second import to be idempotent (0 new rows), got %+v", second)
	}
}
