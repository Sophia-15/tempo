package profile_test

import (
	"bytes"
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"encoding/json"

	"github.com/go-chi/chi/v5"

	"github.com/sophia/tempo-chess/backend/internal/auth"
	"github.com/sophia/tempo-chess/backend/internal/config"
	"github.com/sophia/tempo-chess/backend/internal/game"
	"github.com/sophia/tempo-chess/backend/internal/ownpuzzle"
	"github.com/sophia/tempo-chess/backend/internal/platform/httpserver"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
	"github.com/sophia/tempo-chess/backend/internal/profile"
	"github.com/sophia/tempo-chess/backend/internal/puzzle"
	"github.com/sophia/tempo-chess/backend/migrations"
)

type client struct {
	t      *testing.T
	router http.Handler
	cookie *http.Cookie
	csrf   string
}

// do sends a request and checks its status.
func (c client) do(method, path, body string, want int) string {
	c.t.Helper()
	req := httptest.NewRequest(method, "/api/v1"+path, bytes.NewBufferString(body))
	req.Header.Set("Origin", "http://localhost:5173")
	if c.cookie != nil {
		req.AddCookie(c.cookie)
		req.Header.Set("X-CSRF-Token", c.csrf)
	}
	rec := httptest.NewRecorder()
	c.router.ServeHTTP(rec, req)
	if rec.Code != want {
		c.t.Fatalf("%s %s = %d, want %d: %s", method, path, rec.Code, want, rec.Body.String())
	}
	return rec.Body.String()
}

func setup(t *testing.T) (ana, bia, guest client) {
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
		AllowedOrigins: map[string]struct{}{"http://localhost:5173": {}}, SessionPepper: pepper,
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	audit := security.NewAuditLogger(db.Writer, logger)
	authStore := auth.NewStore(db, pepper)
	router := httpserver.NewRouter(httpserver.Dependencies{Config: cfg, DB: db, Logger: logger, Audit: audit}, func(api chi.Router) {
		api.Use(auth.Authenticate(cfg, authStore))
		game.NewHandler(cfg, game.NewStore(db), audit, logger).Mount(api)
		puzzle.NewHandler(cfg, puzzle.NewStore(db), audit, logger).Mount(api)
		ownpuzzle.NewHandler(cfg, ownpuzzle.NewStore(db), audit, logger).Mount(api)
		profile.NewHandler(cfg, profile.NewStore(db), audit, logger).Mount(api)
	})
	login := func(name string) client {
		u, _, err := authStore.UpsertOAuthUser(ctx, &auth.ExternalIdentity{
			Provider: "google", Subject: name, Email: name + "@secret.example", EmailVerified: true, Name: name,
			AvatarURL: "https://lh3.googleusercontent.com/" + name,
		})
		if err != nil {
			t.Fatal(err)
		}
		token, _, csrf, _, err := authStore.CreateSession(ctx, u.ID, "127.0.0.1", "test")
		if err != nil {
			t.Fatal(err)
		}
		return client{t, router, &http.Cookie{Name: "tempo_session", Value: token}, csrf}
	}
	return login("Ana"), login("Bia"), client{t: t, router: router}
}

const onePuzzle = `{"puzzles":[{"ply":5,"fen":"4k3/8/8/8/8/8/4Q3/4K3 b - - 0 1","moves":["e8d8","e2e7"],"themes":["mateIn1"],"mistake":"blunder","playedSan":"Qe3"}]}`

func newGame(t *testing.T, c client) string {
	t.Helper()
	var res game.CreateResult
	raw := c.do("POST", "/games", `{"opponentId":"pip","playerColor":"w","timeControl":"10","pgn":"1. e4 e5","result":"1-0","endReason":"resign"}`, 201)
	if err := json.Unmarshal([]byte(raw), &res); err != nil {
		t.Fatal(err)
	}
	return res.Game.ID
}

func TestOwnPuzzlesStayWithTheirOwner(t *testing.T) {
	ana, bia, guest := setup(t)
	gameID := newGame(t, ana)
	ana.do("PUT", "/games/"+gameID+"/review", `{"moves":[{"san":"e4","fen":"x","evalCp":0,"best":"e4","rating":"best"}],"accuracy":{"w":90,"b":90}}`, 200)

	if raw := ana.do("GET", "/own-puzzles", "", 200); !strings.Contains(raw, `"pendingGames":["`+gameID) {
		t.Fatalf("reviewed game should be pending: %s", raw)
	}
	ana.do("PUT", "/own-puzzles/games/"+gameID, onePuzzle, 200)
	ana.do("PUT", "/own-puzzles/games/"+gameID, onePuzzle, 200) // saving twice must not duplicate

	var list struct {
		Puzzles      []ownpuzzle.Puzzle `json:"puzzles"`
		PendingGames []string           `json:"pendingGames"`
	}
	load := func(c client) {
		list.Puzzles, list.PendingGames = nil, nil
		if err := json.Unmarshal([]byte(c.do("GET", "/own-puzzles", "", 200)), &list); err != nil {
			t.Fatal(err)
		}
	}
	load(ana)
	if len(list.Puzzles) != 1 || len(list.PendingGames) != 0 || list.Puzzles[0].OpponentID != "pip" {
		t.Fatalf("unexpected list: %+v", list)
	}
	id := list.Puzzles[0].ID

	// Nobody else can list, read, write or attempt it, and the shared catalog does not have it.
	guest.do("GET", "/own-puzzles", "", 401)
	bia.do("GET", "/own-puzzles/games/"+gameID, "", 404)
	bia.do("PUT", "/own-puzzles/games/"+gameID, onePuzzle, 404)
	bia.do("POST", "/own-puzzles/"+id+"/attempts", `{"solved":true,"usedHint":false}`, 404)
	bia.do("GET", "/puzzles/next?mode=rated", "", 404)
	bia.do("GET", "/puzzles/next?mode=custom&ids="+id, "", 404)
	load(bia)
	if len(list.Puzzles) != 0 {
		t.Fatalf("Bia sees Ana's puzzles: %+v", list)
	}

	// A hint is not a clean solve; a clean one is.
	if raw := ana.do("POST", "/own-puzzles/"+id+"/attempts", `{"solved":true,"usedHint":true}`, 201); !strings.Contains(raw, `"solved":false`) {
		t.Fatalf("hinted solve counted as clean: %s", raw)
	}
	if raw := ana.do("POST", "/own-puzzles/"+id+"/attempts", `{"solved":true,"usedHint":false}`, 201); !strings.Contains(raw, `"attempts":2,"solved":true`) {
		t.Fatalf("unexpected attempt: %s", raw)
	}

	ana.do("PUT", "/own-puzzles/games/"+gameID, strings.Replace(onePuzzle, `"e2e7"`, `"<b>"`, 1), 422)
	ana.do("PUT", "/own-puzzles/games/"+gameID, strings.Replace(onePuzzle, `"blunder"`, `"other"`, 1), 422)

	// Only the owner can remove a puzzle, and its game is not searched again.
	bia.do("DELETE", "/own-puzzles/"+id, "", 404)
	ana.do("DELETE", "/own-puzzles/"+id, "", 204)
	ana.do("DELETE", "/own-puzzles/"+id, "", 404)
	load(ana)
	if len(list.Puzzles) != 0 || len(list.PendingGames) != 0 {
		t.Fatalf("removed puzzle came back: %+v", list)
	}
	raw := ana.do("PUT", "/own-puzzles/games/"+gameID, strings.Replace(onePuzzle, `"blunder"`, `"checkmate"`, 1), 200)
	if !strings.Contains(raw, `"mistake":"checkmate"`) || !strings.Contains(raw, `"result":"1-0"`) || !strings.Contains(raw, `"source":"tempo"`) {
		t.Fatalf("unexpected puzzle: %s", raw)
	}
	ana.do("DELETE", "/games/"+gameID, "", 204)
	load(ana)
	if len(list.Puzzles) != 0 {
		t.Fatal("puzzles should go with their game")
	}
}

func TestProfilesShowOnlyWhatTheOwnerAllows(t *testing.T) {
	ana, bia, guest := setup(t)
	newGame(t, ana)

	// Not findable before picking a username.
	if raw := bia.do("GET", "/profiles/search?q=ana", "", 200); raw != "{\"profiles\":[]}\n" {
		t.Fatalf("found without a username: %s", raw)
	}
	all := `"show":{"photo":true,"ratings":true,"games":true,"puzzles":true,"streak":true,"awards":true}`
	ana.do("PUT", "/profiles/me", `{"username":"@Ana_Chess",`+all+`}`, 200)
	bia.do("PUT", "/profiles/me", `{"username":"ANA_CHESS",`+all+`}`, 409)
	bia.do("PUT", "/profiles/me", `{"username":"a b",`+all+`}`, 422)
	bia.do("PUT", "/profiles/me", `{"username":"admin",`+all+`}`, 422)

	if raw := bia.do("GET", "/profiles/search?q=@ana_", "", 200); !strings.Contains(raw, `"username":"ana_chess"`) {
		t.Fatalf("not found: %s", raw)
	}
	if raw := bia.do("GET", "/profiles/search?q=an", "", 200); raw != "{\"profiles\":[]}\n" {
		t.Fatalf("short search should be empty: %s", raw)
	}
	guest.do("GET", "/profiles/search?q=ana", "", 401)
	guest.do("GET", "/profiles/u/ana_chess", "", 401)

	raw := bia.do("GET", "/profiles/u/Ana_Chess", "", 200)
	if !strings.Contains(raw, `"games":{"wins":1,"draws":0,"losses":0}`) || !strings.Contains(raw, `"isMe":false`) {
		t.Fatalf("unexpected profile: %s", raw)
	}
	if strings.Contains(raw, "secret.example") || strings.Contains(raw, "googleusercontent") {
		t.Fatalf("profile leaks private data: %s", raw)
	}

	ana.do("PUT", "/profiles/me", `{"username":"ana_chess","show":{"photo":false,"ratings":false,"games":false,"puzzles":false,"streak":false,"awards":false}}`, 200)
	for _, viewer := range []client{bia, ana} {
		raw = viewer.do("GET", "/profiles/u/ana_chess", "", 200)
		if !strings.Contains(raw, `"displayName":"Ana"`) || !strings.Contains(raw, `"ratings":null,"games":null,"puzzles":null,"streak":null,"awards":null`) || strings.Contains(raw, "avatarUrl") {
			t.Fatalf("hidden sections leaked: %s", raw)
		}
	}
	bia.do("GET", "/profiles/u/ana_chess/avatar", "", 404)
}

// Imported games have a ":" in their id, which browsers send as "%3A".
func TestEncodedGameIDs(t *testing.T) {
	ana, _, _ := setup(t)
	var res game.CreateResult
	raw := ana.do("POST", "/games", `{"id":"chesscom-live:1","opponentId":"pip","playerColor":"w","timeControl":"10","pgn":"1. e4 e5","result":"1-0","endReason":"resign"}`, 201)
	if err := json.Unmarshal([]byte(raw), &res); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(res.Game.ID, ":") {
		t.Fatalf("the test needs an id with a colon, got %q", res.Game.ID)
	}
	id := strings.ReplaceAll(res.Game.ID, ":", "%3A")
	ana.do("GET", "/games/"+id, "", 200)
	ana.do("GET", "/own-puzzles/games/"+id, "", 200)
	ana.do("PUT", "/own-puzzles/games/"+id, onePuzzle, 200)
}
