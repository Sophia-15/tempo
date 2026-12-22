package game_test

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
	"github.com/sophia/tempo-chess/backend/internal/lesson"
	"github.com/sophia/tempo-chess/backend/internal/opening"
	"github.com/sophia/tempo-chess/backend/internal/platform/httpserver"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
	"github.com/sophia/tempo-chess/backend/internal/player"
	"github.com/sophia/tempo-chess/backend/internal/puzzle"
	"github.com/sophia/tempo-chess/backend/migrations"
)

func TestPhase3EndToEndGameplayPuzzlesSRSAndBootstrap(t *testing.T) {
	ctx := context.Background()
	db, err := sqlite.Open(ctx, sqlite.Options{Path: filepath.Join(t.TempDir(), "tempo.db")})
	if err != nil {
		t.Fatalf("sqlite.Open: %v", err)
	}
	defer db.Close()
	if _, err := db.Migrate(ctx, migrations.FS); err != nil {
		t.Fatalf("db.Migrate: %v", err)
	}

	// Seed 1 puzzle for attempt test.
	_, err = db.Writer.ExecContext(ctx,
		`INSERT INTO puzzles (id, fen, moves_json, rating, themes_json, is_daily_eligible)
		 VALUES ('puz1', '4k3/8/8/8/8/8/4Q3/4K3 b - - 0 1', '["e8d8","e2e7"]', 1200, '["fork","mateIn1"]', 1)`,
	)
	if err != nil {
		t.Fatalf("seed puzzle: %v", err)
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
		Provider: "google", Subject: "sub-p3", Email: "p3@example.com", EmailVerified: true, Name: "Sophia",
	})
	if err != nil {
		t.Fatalf("UpsertOAuthUser: %v", err)
	}
	rawToken, _, csrfToken, _, err := authStore.CreateSession(ctx, user.ID, "127.0.0.1", "test")
	if err != nil {
		t.Fatalf("CreateSession: %v", err)
	}
	cookie := &http.Cookie{Name: "tempo_session", Value: rawToken}

	router := httpserver.NewRouter(httpserver.Dependencies{
		Config: cfg, DB: db, Logger: logger, Audit: audit,
	}, func(api chi.Router) {
		api.Use(auth.Authenticate(cfg, authStore))
		player.NewHandler(cfg, player.NewStore(db), audit, logger).Mount(api)
		game.NewHandler(cfg, game.NewStore(db), audit, logger).Mount(api)
		puzzle.NewHandler(cfg, puzzle.NewStore(db), audit, logger).Mount(api)
		opening.NewHandler(cfg, opening.NewStore(db), audit, logger).Mount(api)
		lesson.NewHandler(cfg, lesson.NewStore(db), audit, logger).Mount(api)
	})

	do := func(method, path, body string) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, path, bytes.NewBufferString(body))
		req.AddCookie(cookie)
		req.Header.Set("Origin", "http://localhost:5173")
		req.Header.Set("X-CSRF-Token", csrfToken)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}

	// 1. Record Tempo win by checkmate vs Pip -> awards first-win, first-mate, beat-pip.
	gRec := do(http.MethodPost, "/api/v1/games", `{
		"opponentId":"pip","playerColor":"w","timeControl":"10",
		"pgn":"1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#","result":"1-0","endReason":"mate"
	}`)
	if gRec.Code != http.StatusCreated {
		t.Fatalf("POST /games = %d: %s", gRec.Code, gRec.Body.String())
	}
	var createRes game.CreateResult
	_ = json.Unmarshal(gRec.Body.Bytes(), &createRes)
	if createRes.Game.ID == "" || createRes.RapidValue <= 800 || len(createRes.FreshAwards) < 3 {
		t.Fatalf("unexpected create game result: %+v", createRes)
	}

	// 2. Save review with a brilliant move -> triggers first-brilliant award.
	revRec := do(http.MethodPut, "/api/v1/games/"+createRes.Game.ID+"/review", `{
		"engine":"Stockfish 19 Lite","targetDepth":16,
		"accuracy":{"w":95.2,"b":61.0},
		"moves":[{"san":"Qxf7#","fen":"4k3/5Q2/8/8/8/8/8/4K3 b - - 0 1","evalCp":1000,"best":"Qxf7#","rating":"brilliant"}]
	}`)
	if revRec.Code != http.StatusOK {
		t.Fatalf("PUT /review = %d: %s", revRec.Code, revRec.Body.String())
	}
	var revResp struct {
		FreshAwards []string `json:"freshAwards"`
	}
	_ = json.Unmarshal(revRec.Body.Bytes(), &revResp)
	if len(revResp.FreshAwards) != 1 || revResp.FreshAwards[0] != "first-brilliant" {
		t.Fatalf("expected first-brilliant award, got %+v", revResp.FreshAwards)
	}

	// 3. List games omits review.moves, GetByID includes review.moves.
	listRec := do(http.MethodGet, "/api/v1/games?limit=10", "")
	var listResp struct {
		Games []game.Game `json:"games"`
	}
	_ = json.Unmarshal(listRec.Body.Bytes(), &listResp)
	if len(listResp.Games) != 1 || listResp.Games[0].Review != nil || listResp.Games[0].ReviewSummary == nil {
		t.Fatalf("expected lightweight reviewSummary only on list, got %+v", listResp.Games)
	}
	detailRec := do(http.MethodGet, "/api/v1/games/"+createRes.Game.ID, "")
	var detail game.Game
	_ = json.Unmarshal(detailRec.Body.Bytes(), &detail)
	if detail.Review == nil || len(detail.Review.Moves) != 1 {
		t.Fatalf("expected full review on detail, got %+v", detail.Review)
	}

	// 4. Record rated puzzle attempt -> updates Glicko-2 + points + theme stats.
	attRec := do(http.MethodPost, "/api/v1/puzzles/puz1/attempts", `{"mode":"rated","solved":true,"usedHint":false,"seconds":7,"correctMoves":1}`)
	if attRec.Code != http.StatusCreated {
		t.Fatalf("POST /puzzles/puz1/attempts = %d: %s", attRec.Code, attRec.Body.String())
	}
	var attRes puzzle.AttemptResult
	_ = json.Unmarshal(attRec.Body.Bytes(), &attRes)
	if attRes.RatingDelta <= 0 || attRes.Points <= 0 {
		t.Fatalf("expected positive puzzle delta & points, got %+v", attRes)
	}

	var historyBefore, historyAfter int
	const historyQuery = "SELECT COUNT(*) FROM rating_history WHERE kind = 'puzzle'"
	if err := db.Writer.QueryRowContext(ctx, historyQuery).Scan(&historyBefore); err != nil {
		t.Fatal(err)
	}
	for _, body := range []string{
		`{"mode":"rated","solved":true,"usedHint":true,"correctMoves":1}`,
		`{"mode":"rated","solved":false,"usedHint":true,"missed":true}`,
		`{"mode":"custom","solved":false,"usedHint":true,"missed":true,"hintAfterMiss":true}`,
		`{"mode":"custom","solved":true,"usedHint":false,"correctMoves":1}`,
	} {
		rec := do(http.MethodPost, "/api/v1/puzzles/puz1/attempts", body)
		var practice puzzle.AttemptResult
		if rec.Code != http.StatusCreated || json.Unmarshal(rec.Body.Bytes(), &practice) != nil {
			t.Fatalf("record practice: %s", rec.Body.String())
		}
		if practice.Attempt.Mode != "custom" || practice.RatingDelta != 0 || practice.PuzzleValue != attRes.PuzzleValue || practice.PuzzleRD != attRes.PuzzleRD {
			t.Fatalf("unexpected practice result: %+v", practice)
		}
	}
	if err := db.Writer.QueryRowContext(ctx, historyQuery).Scan(&historyAfter); err != nil {
		t.Fatal(err)
	}
	if historyAfter != historyBefore {
		t.Fatal("practice changed puzzle rating history")
	}

	lateHint := do(http.MethodPost, "/api/v1/puzzles/puz1/attempts",
		`{"mode":"rated","solved":false,"missed":true,"usedHint":true,"hintAfterMiss":true,"correctMoves":1}`)
	var loss puzzle.AttemptResult
	if lateHint.Code != http.StatusCreated || json.Unmarshal(lateHint.Body.Bytes(), &loss) != nil {
		t.Fatalf("record hint after mistake: %s", lateHint.Body.String())
	}
	if loss.Attempt.Mode != "rated" || !loss.Attempt.UsedHint || loss.RatingDelta >= 0 || loss.PuzzleValue >= attRes.PuzzleValue {
		t.Fatalf("expected a rated loss after a late hint: %+v", loss)
	}

	// 5. Create custom opening -> review line with FSRS-5 -> record Arena result.
	opRec := do(http.MethodPost, "/api/v1/openings/custom", `{
		"name":"Vienna Gambit","side":"w","key":"e4 e5 Nc3",
		"lines":[{"name":"Main","moves":"e4 e5 Nc3 Nf6 f4"}]
	}`)
	if opRec.Code != http.StatusCreated {
		t.Fatalf("POST /openings/custom = %d: %s", opRec.Code, opRec.Body.String())
	}
	var customRep opening.Repertoire
	_ = json.Unmarshal(opRec.Body.Bytes(), &customRep)

	srsRec := do(http.MethodPost, "/api/v1/openings/lines/"+customRep.Lines[0].ID+"/review", `{"grade":3}`)
	if srsRec.Code != http.StatusOK {
		t.Fatalf("POST /review line = %d: %s", srsRec.Code, srsRec.Body.String())
	}

	arenaRec := do(http.MethodPost, "/api/v1/openings/"+customRep.ID+"/arena/result",
		`{"lineId":"`+customRep.Lines[0].ID+`","found":3,"total":3,"clean":true}`)
	if arenaRec.Code != http.StatusOK {
		t.Fatalf("POST /arena/result = %d: %s", arenaRec.Code, arenaRec.Body.String())
	}

	// 6. Complete a lesson.
	lesRec := do(http.MethodPut, "/api/v1/lessons/pieces/progress", `{"page":4,"done":true}`)
	if lesRec.Code != http.StatusOK {
		t.Fatalf("PUT /lessons/pieces/progress = %d: %s", lesRec.Code, lesRec.Body.String())
	}

	// 7. Bootstrap returns unified state cleanly.
	bootRec := do(http.MethodGet, "/api/v1/me/bootstrap", "")
	if bootRec.Code != http.StatusOK {
		t.Fatalf("GET /me/bootstrap = %d: %s", bootRec.Code, bootRec.Body.String())
	}
	var boot player.BootstrapData
	_ = json.Unmarshal(bootRec.Body.Bytes(), &boot)
	if len(boot.Awards) < 4 || len(boot.SRS) != 1 || len(boot.Arena) != 1 || len(boot.CustomOpenings) != 1 || !boot.Lessons["pieces"].Done {
		t.Fatalf("unexpected bootstrap payload: awards=%d srs=%d arena=%d custom=%d lessons=%+v",
			len(boot.Awards), len(boot.SRS), len(boot.Arena), len(boot.CustomOpenings), boot.Lessons)
	}
}
