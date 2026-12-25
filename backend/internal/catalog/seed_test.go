package catalog_test

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/sophia/tempo-chess/backend/internal/catalog"
	"github.com/sophia/tempo-chess/backend/internal/config"
	"github.com/sophia/tempo-chess/backend/internal/opening"
	"github.com/sophia/tempo-chess/backend/internal/platform/httpserver"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
	"github.com/sophia/tempo-chess/backend/internal/puzzle"
	"github.com/sophia/tempo-chess/backend/migrations"
)

func TestSeedAndCatalogEndpoints(t *testing.T) {
	ctx := context.Background()
	tmp := t.TempDir()
	pubDir := filepath.Join(tmp, "public")
	_ = os.MkdirAll(filepath.Join(pubDir, "openings"), 0o755)
	_ = os.MkdirAll(filepath.Join(pubDir, "puzzles"), 0o755)
	_ = os.MkdirAll(filepath.Join(pubDir, "explorer", "lichess"), 0o755)

	// Fixture datasets matching exact public/ schemas.
	_ = os.WriteFile(filepath.Join(pubDir, "openings", "eco.json"), []byte(`{
		"rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -": ["B00", "King's Pawn Opening"],
		"rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": ["B20", "Sicilian Defense"]
	}`), 0o644)

	_ = os.WriteFile(filepath.Join(pubDir, "openings", "repertoires.json"), []byte(`{
		"bands": [0, 1200, 1600, 2000],
		"stats": {"games": 1000, "month": "2026-11"},
		"repertoires": [{
			"id": "sicilian",
			"name": "Sicilian Defense",
			"side": "b",
			"tint": "var(--violet-tint)",
			"key": "e4 c5",
			"lines": [
				{"id": "sic-1", "name": "Open Sicilian", "moves": "e4 c5 Nf3 d6", "weight": 0.6, "essential": true},
				{"id": "sic-2", "name": "Alapin", "moves": "e4 c5 c3 Nf6", "weight": 0.4, "essential": false}
			],
			"replies": {
				"rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": [
					["Nf3", 100, 200, 300, 400],
					["c3", 50, 40, 20, 10]
				]
			}
		}]
	}`), 0o644)

	_ = os.WriteFile(filepath.Join(pubDir, "puzzles", "puzzles.json"), []byte(`[
		["p1", "4k3/8/8/8/8/8/4Q3/4K3 b - - 0 1", "e8d8 e2e7", 1100, "fork middlegame short"],
		["p2", "4k3/8/8/8/8/8/4R3/4K3 b - - 0 1", "e8f8 e2e8", 1500, "mateIn1 backRankMate oneMove"],
		["p3", "4k3/8/8/8/8/8/4B3/4K3 b - - 0 1", "e8d7 e2a6", 650, "pin endgame short"]
	]`), 0o644)

	_ = os.WriteFile(filepath.Join(pubDir, "openings", "puzzles.json"), []byte(`{
		"sicilian": [
			["op1", "4k3/8/8/8/8/8/4N3/4K3 b - - 0 1", "e8d8 e2c3", 1300, "fork opening"]
		]
	}`), 0o644)

	_ = os.WriteFile(filepath.Join(pubDir, "explorer", "lichess", "1.json"), []byte(`{
		"rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -": [["c5", 40, 25, 35], ["e5", 30, 20, 25]]
	}`), 0o644)

	db, err := sqlite.Open(ctx, sqlite.Options{Path: filepath.Join(tmp, "tempo.db")})
	if err != nil {
		t.Fatalf("sqlite.Open: %v", err)
	}
	defer db.Close()
	if _, err := db.Migrate(ctx, migrations.FS); err != nil {
		t.Fatalf("db.Migrate: %v", err)
	}

	// Run SeedFromPublic twice to verify idempotency.
	rep1, err := catalog.SeedFromPublic(ctx, db, pubDir)
	if err != nil {
		t.Fatalf("SeedFromPublic #1: %v", err)
	}
	if rep1.Puzzles != 3 || rep1.OpeningPuzzles != 1 || rep1.Repertoires != 1 || rep1.EcoPositions != 2 || rep1.ExplorerPositions != 1 {
		t.Fatalf("unexpected seed report: %+v", rep1)
	}
	if _, err := catalog.SeedFromPublic(ctx, db, pubDir); err != nil {
		t.Fatalf("SeedFromPublic #2 (idempotency): %v", err)
	}

	// Mount puzzle + opening handlers.
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	cfg := &config.Config{
		Addr:           "127.0.0.1:8080",
		Env:            "development",
		PublicOrigin:   "http://localhost:5173",
		AllowedOrigins: map[string]struct{}{"http://localhost:5173": {}},
	}
	audit := security.NewAuditLogger(db.Writer, logger)
	puzHandler := puzzle.NewHandler(cfg, puzzle.NewStore(db), audit, logger)
	opHandler := opening.NewHandler(cfg, opening.NewStore(db), audit, logger)

	router := httpserver.NewRouter(httpserver.Dependencies{
		Config: cfg, DB: db, Logger: logger, Audit: audit,
	}, func(api chi.Router) {
		puzHandler.Mount(api)
		opHandler.Mount(api)
	})

	// 1. Daily puzzle is deterministic for the same day.
	d1 := httptest.NewRecorder()
	router.ServeHTTP(d1, httptest.NewRequest(http.MethodGet, "/api/v1/puzzles/daily?day=2026-12-18", nil))
	if d1.Code != http.StatusOK {
		t.Fatalf("GET /puzzles/daily = %d: %s", d1.Code, d1.Body.String())
	}
	d2 := httptest.NewRecorder()
	router.ServeHTTP(d2, httptest.NewRequest(http.MethodGet, "/api/v1/puzzles/daily?day=2026-12-18", nil))
	if d1.Body.String() != d2.Body.String() {
		t.Fatalf("daily puzzle not deterministic: %s vs %s", d1.Body.String(), d2.Body.String())
	}

	// 2. Custom puzzle filtered by theme + rating range via WITHOUT ROWID puzzle_themes.
	nRec := httptest.NewRecorder()
	router.ServeHTTP(nRec, httptest.NewRequest(http.MethodGet, "/api/v1/puzzles/next?mode=custom&themes=mateIn1&minRating=1400&maxRating=1800", nil))
	if nRec.Code != http.StatusOK {
		t.Fatalf("GET /puzzles/next custom = %d: %s", nRec.Code, nRec.Body.String())
	}
	var gotPuz puzzle.Puzzle
	_ = json.Unmarshal(nRec.Body.Bytes(), &gotPuz)
	if gotPuz.ID != "p2" {
		t.Fatalf("expected p2 for mateIn1, got %q", gotPuz.ID)
	}

	// 3. Opening puzzle selection.
	opPuzRec := httptest.NewRecorder()
	router.ServeHTTP(opPuzRec, httptest.NewRequest(http.MethodGet, "/api/v1/puzzles/next?mode=opening&repId=sicilian", nil))
	if opPuzRec.Code != http.StatusOK {
		t.Fatalf("GET /puzzles/next opening = %d: %s", opPuzRec.Code, opPuzRec.Body.String())
	}
	_ = json.Unmarshal(opPuzRec.Body.Bytes(), &gotPuz)
	if gotPuz.ID != "op1" {
		t.Fatalf("expected op1 for sicilian opening puzzle, got %q", gotPuz.ID)
	}

	// 4. Rush batch.
	rushRec := httptest.NewRecorder()
	router.ServeHTTP(rushRec, httptest.NewRequest(http.MethodGet, "/api/v1/puzzles/rush/batch?startScore=0&count=3", nil))
	if rushRec.Code != http.StatusOK {
		t.Fatalf("GET /puzzles/rush/batch = %d: %s", rushRec.Code, rushRec.Body.String())
	}

	// 5. Openings list & Arena reply.
	listRec := httptest.NewRecorder()
	router.ServeHTTP(listRec, httptest.NewRequest(http.MethodGet, "/api/v1/openings", nil))
	if listRec.Code != http.StatusOK {
		t.Fatalf("GET /openings = %d: %s", listRec.Code, listRec.Body.String())
	}
	var listResp opening.ListResponse
	_ = json.Unmarshal(listRec.Body.Bytes(), &listResp)
	if len(listResp.Repertoires) != 1 || len(listResp.Repertoires[0].Lines) != 2 {
		t.Fatalf("unexpected openings list: %+v", listResp)
	}

	arenaReq := httptest.NewRequest(http.MethodPost, "/api/v1/openings/sicilian/arena/reply",
		bytes.NewBufferString(`{"fen":"rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2","tier":"essentials","ply":2,"played":["e4","c5"],"rating":1600}`))
	arenaReq.Header.Set("Origin", "http://localhost:5173")
	arenaRec := httptest.NewRecorder()
	router.ServeHTTP(arenaRec, arenaReq)
	if arenaRec.Code != http.StatusOK {
		t.Fatalf("POST /arena/reply = %d: %s", arenaRec.Code, arenaRec.Body.String())
	}
	var arenaResp opening.ArenaReplyResponse
	_ = json.Unmarshal(arenaRec.Body.Bytes(), &arenaResp)
	if arenaResp.SAN == nil || *arenaResp.SAN != "Nf3" {
		t.Fatalf("expected essentials reply Nf3, got %v", arenaResp.SAN)
	}

	// 6. ECO batch identify returns deepest opening (Sicilian Defense).
	ecoReq := httptest.NewRequest(http.MethodPost, "/api/v1/eco/identify", bytes.NewBufferString(`{
		"fens": [
			"rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1",
			"rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq c6 0 2"
		]
	}`))
	ecoReq.Header.Set("Origin", "http://localhost:5173")
	ecoRec := httptest.NewRecorder()
	router.ServeHTTP(ecoRec, ecoReq)
	if ecoRec.Code != http.StatusOK {
		t.Fatalf("POST /eco/identify = %d: %s", ecoRec.Code, ecoRec.Body.String())
	}
	var ecoResp struct {
		Opening *opening.EcoInfo           `json:"opening"`
		Matched map[string]opening.EcoInfo `json:"matched"`
	}
	_ = json.Unmarshal(ecoRec.Body.Bytes(), &ecoResp)
	if ecoResp.Opening == nil || ecoResp.Opening.ECO != "B20" || len(ecoResp.Matched) != 2 {
		t.Fatalf("unexpected eco identify response: %+v", ecoResp)
	}

	// 7. Explorer position lookup.
	expRec := httptest.NewRecorder()
	router.ServeHTTP(expRec, httptest.NewRequest(http.MethodGet, "/api/v1/explorer/position?fen=rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR+b+KQkq+-+0+1", nil))
	if expRec.Code != http.StatusOK {
		t.Fatalf("GET /explorer/position = %d: %s", expRec.Code, expRec.Body.String())
	}
	var expResp opening.ExplorerPosition
	_ = json.Unmarshal(expRec.Body.Bytes(), &expResp)
	if expResp.White != 70 || len(expResp.Moves) != 2 {
		t.Fatalf("unexpected explorer response: %+v", expResp)
	}

	// 8. Re-seeding with updated lines prunes stale official lines and replies cleanly.
	_ = os.WriteFile(filepath.Join(pubDir, "openings", "repertoires.json"), []byte(`{
		"bands": [0, 1200, 1600, 2000],
		"stats": {"games": 2000, "month": "2026-11"},
		"repertoires": [{
			"id": "sicilian",
			"name": "Sicilian Defense",
			"side": "b",
			"tint": "var(--violet-tint)",
			"key": "e4 c5",
			"lines": [
				{"id": "sic-1", "name": "Open Sicilian", "moves": "e4 c5 Nf3 d6", "weight": 0.5, "essential": true},
				{"id": "sic-3", "name": "Closed Sicilian", "moves": "e4 c5 Nc3 Nc6", "weight": 0.5, "essential": true}
			],
			"replies": {
				"rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": [
					["Nc3", 10, 20, 30, 40]
				]
			}
		}]
	}`), 0o644)

	if _, err := catalog.SeedFromPublic(ctx, db, pubDir); err != nil {
		t.Fatalf("SeedFromPublic #3 (prune): %v", err)
	}
	listRec2 := httptest.NewRecorder()
	router.ServeHTTP(listRec2, httptest.NewRequest(http.MethodGet, "/api/v1/openings", nil))
	var listResp2 opening.ListResponse
	_ = json.Unmarshal(listRec2.Body.Bytes(), &listResp2)
	if len(listResp2.Repertoires) != 1 || len(listResp2.Repertoires[0].Lines) != 2 {
		t.Fatalf("expected 2 lines after prune, got %+v", listResp2)
	}
	gotIDs := map[string]bool{}
	for _, l := range listResp2.Repertoires[0].Lines {
		gotIDs[l.ID] = true
	}
	if !gotIDs["sic-1"] || !gotIDs["sic-3"] || gotIDs["sic-2"] {
		t.Fatalf("expected sic-1 and sic-3 only (sic-2 pruned), got %+v", gotIDs)
	}
}

func TestSeedPuzzlePackIsAdditiveAndPreservesUserData(t *testing.T) {
	ctx := context.Background()
	tmp := t.TempDir()
	db, err := sqlite.Open(ctx, sqlite.Options{Path: filepath.Join(tmp, "tempo.db")})
	if err != nil {
		t.Fatalf("sqlite.Open: %v", err)
	}
	defer db.Close()
	if _, err := db.Migrate(ctx, migrations.FS); err != nil {
		t.Fatalf("db.Migrate: %v", err)
	}

	now := time.Now().UTC().Format(time.RFC3339)
	// Seed an existing repertoire, puzzle, user, and attempt.
	_, _ = db.Writer.Exec(`INSERT INTO repertoires (id, owner_user_id, name, side, is_custom, created_at) VALUES ('sicilian', NULL, 'Sicilian', 'b', 0, ?)`, now)
	_, _ = db.Writer.Exec(`INSERT INTO puzzles (id, fen, moves_json, rating, themes_json, is_daily_eligible) VALUES ('existing1', '4k3/8/8/8/8/8/4Q3/4K3 b - - 0 1', '["e8d8","e2e7"]', 1200, '["fork"]', 1)`)
	_, _ = db.Writer.Exec(`INSERT INTO users (id, display_name, email, created_at, updated_at) VALUES ('u1', 'Sophia', 's@example.com', ?, ?)`, now, now)
	_, _ = db.Writer.Exec(`INSERT INTO puzzle_attempts (user_id, puzzle_id, mode, solved, used_hint, created_at) VALUES ('u1', 'existing1', 'rated', 1, 0, ?)`, now)

	// Write a gzipped puzzle pack with 2 new puzzles (1 linked to sicilian, 1 with unknown rep ignored).
	packPath := filepath.Join(tmp, "pack.tsv.gz")
	var buf bytes.Buffer
	gz := gzip.NewWriter(&buf)
	_, _ = gz.Write([]byte(
		"# id\tfen\tmoves\trating\tthemes\trep_ids\n" +
			"newA1\t4k3/8/8/8/8/8/4R3/4K3 b - - 0 1\te8f8 e2e8\t1400\tmateIn1 backRankMate\tsicilian unknown-rep\n" +
			"newB2\t4k3/8/8/8/8/8/4B3/4K3 b - - 0 1\te8d7 e2a6\t950\tpin endgame\n",
	))
	_ = gz.Close()
	if err := os.WriteFile(packPath, buf.Bytes(), 0o644); err != nil {
		t.Fatalf("write pack: %v", err)
	}

	rep, err := catalog.SeedPuzzlePack(ctx, db, packPath, nil)
	if err != nil {
		t.Fatalf("SeedPuzzlePack: %v", err)
	}
	if rep.Puzzles != 2 || rep.PuzzleThemes != 4 || rep.OpeningLinks != 1 {
		t.Fatalf("unexpected pack report: %+v", rep)
	}

	// Verify existing puzzle + user attempt are completely preserved alongside new puzzles.
	var puzCount, attCount, repLinkCount int
	_ = db.Reader.QueryRow(`SELECT COUNT(*) FROM puzzles`).Scan(&puzCount)
	_ = db.Reader.QueryRow(`SELECT COUNT(*) FROM puzzle_attempts WHERE user_id = 'u1' AND puzzle_id = 'existing1'`).Scan(&attCount)
	_ = db.Reader.QueryRow(`SELECT COUNT(*) FROM repertoire_puzzles WHERE repertoire_id = 'sicilian' AND puzzle_id = 'newA1'`).Scan(&repLinkCount)
	if puzCount != 3 || attCount != 1 || repLinkCount != 1 {
		t.Fatalf("post-pack counts mismatch: puzzles=%d attempts=%d repLinks=%d", puzCount, attCount, repLinkCount)
	}

	// Idempotent second run.
	if _, err := catalog.SeedPuzzlePack(ctx, db, packPath, nil); err != nil {
		t.Fatalf("SeedPuzzlePack #2: %v", err)
	}
	_ = db.Reader.QueryRow(`SELECT COUNT(*) FROM puzzles`).Scan(&puzCount)
	if puzCount != 3 {
		t.Fatalf("expected 3 puzzles after idempotent re-import, got %d", puzCount)
	}
}
