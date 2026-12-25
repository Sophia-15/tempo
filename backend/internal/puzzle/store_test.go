package puzzle_test

import (
	"context"
	"fmt"
	"path/filepath"
	"testing"
	"time"

	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
	"github.com/sophia/tempo-chess/backend/internal/puzzle"
	"github.com/sophia/tempo-chess/backend/migrations"
)

func openTestDB(t *testing.T) *sqlite.DB {
	t.Helper()
	ctx := context.Background()
	db, err := sqlite.Open(ctx, sqlite.Options{Path: filepath.Join(t.TempDir(), "test.db")})
	if err != nil {
		t.Fatalf("sqlite.Open: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if _, err := db.Migrate(ctx, migrations.FS); err != nil {
		t.Fatalf("db.Migrate: %v", err)
	}
	return db
}

func seedUser(t *testing.T, db *sqlite.DB, userID string) {
	t.Helper()
	now := time.Now().UTC().Format(time.RFC3339)
	if _, err := db.Writer.Exec(
		`INSERT INTO users (id, display_name, email, created_at, updated_at) VALUES (?, 'Test', 't@example.com', ?, ?)`,
		userID, now, now,
	); err != nil {
		t.Fatalf("insert user: %v", err)
	}
	if _, err := db.Writer.Exec(
		`INSERT INTO player_profiles (user_id, rapid_updated_at, puzzle_updated_at, updated_at) VALUES (?, ?, ?, ?)`,
		userID, now, now, now,
	); err != nil {
		t.Fatalf("insert profile: %v", err)
	}
}

func TestPickNextExcludesBeyond400Attempts(t *testing.T) {
	ctx := context.Background()
	db := openTestDB(t)
	seedUser(t, db, "u1")

	now := time.Now().UTC().Format(time.RFC3339)
	// Insert 450 puzzles in rating band 1150..1249 and mark 449 of them attempted.
	const total = 450
	unseenID := fmt.Sprintf("pz%03d", total-1)

	tx, err := db.Writer.Begin()
	if err != nil {
		t.Fatalf("begin: %v", err)
	}
	for i := 0; i < total; i++ {
		id := fmt.Sprintf("pz%03d", i)
		rating := 1150 + (i % 100)
		if _, err := tx.Exec(
			`INSERT INTO puzzles (id, fen, moves_json, rating, themes_json, is_daily_eligible) VALUES (?, ?, '["e2e4","e7e5"]', ?, '["fork"]', 1)`,
			id, "4k3/8/8/8/8/8/4Q3/4K3 b - - 0 1", rating,
		); err != nil {
			t.Fatalf("insert puzzle: %v", err)
		}
		if _, err := tx.Exec(`INSERT INTO puzzle_themes (theme, rating, puzzle_id) VALUES ('fork', ?, ?)`, rating, id); err != nil {
			t.Fatalf("insert theme: %v", err)
		}
		if id != unseenID {
			if _, err := tx.Exec(
				`INSERT INTO puzzle_attempts (user_id, puzzle_id, mode, solved, used_hint, created_at) VALUES ('u1', ?, 'rated', 1, 0, ?)`,
				id, now,
			); err != nil {
				t.Fatalf("insert attempt: %v", err)
			}
		}
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}

	store := puzzle.NewStore(db)
	// Repeatedly query rated and theme modes — must always find the single unseen puzzle.
	for i := 0; i < 10; i++ {
		got, err := store.PickNext(ctx, puzzle.NextQuery{Mode: "rated", Target: 1200, UserID: "u1"})
		if err != nil {
			t.Fatalf("PickNext rated #%d: %v", i, err)
		}
		if got.ID != unseenID {
			t.Fatalf("PickNext rated #%d returned already-attempted %q, want %q", i, got.ID, unseenID)
		}

		gotTheme, err := store.PickNext(ctx, puzzle.NextQuery{Mode: "custom", Target: 1200, Themes: []string{"fork"}, UserID: "u1"})
		if err != nil {
			t.Fatalf("PickNext theme #%d: %v", i, err)
		}
		if gotTheme.ID != unseenID {
			t.Fatalf("PickNext theme #%d returned already-attempted %q, want %q", i, gotTheme.ID, unseenID)
		}
	}

	// Mark the last puzzle attempted too: Stage 2 fallback must still return a puzzle
	// while respecting current-session Exclude.
	if _, err := db.Writer.Exec(
		`INSERT INTO puzzle_attempts (user_id, puzzle_id, mode, solved, used_hint, created_at) VALUES ('u1', ?, 'rated', 1, 0, ?)`,
		unseenID, now,
	); err != nil {
		t.Fatalf("insert last attempt: %v", err)
	}
	gotFallback, err := store.PickNext(ctx, puzzle.NextQuery{
		Mode:    "rated",
		Target:  1200,
		UserID:  "u1",
		Exclude: map[string]struct{}{unseenID: {}},
	})
	if err != nil {
		t.Fatalf("PickNext fallback: %v", err)
	}
	if gotFallback.ID == unseenID {
		t.Fatalf("fallback violated session exclude: got %q", gotFallback.ID)
	}

	// IncludeIDs ("Only puzzles I missed") must return attempted puzzles as requested.
	gotMissed, err := store.PickNext(ctx, puzzle.NextQuery{
		Mode:       "custom",
		UserID:     "u1",
		IncludeIDs: []string{unseenID},
	})
	if err != nil {
		t.Fatalf("PickNext IncludeIDs: %v", err)
	}
	if gotMissed.ID != unseenID {
		t.Fatalf("PickNext IncludeIDs = %q, want %q", gotMissed.ID, unseenID)
	}
}

func TestRushBatchExcludesAttemptedForUser(t *testing.T) {
	ctx := context.Background()
	db := openTestDB(t)
	seedUser(t, db, "u1")

	now := time.Now().UTC().Format(time.RFC3339)
	for i := 0; i < 6; i++ {
		id := fmt.Sprintf("r%d", i)
		rating := 500 + (i/2)*70
		_, _ = db.Writer.Exec(
			`INSERT INTO puzzles (id, fen, moves_json, rating, themes_json, is_daily_eligible) VALUES (?, '4k3/8/8/8/8/8/4Q3/4K3 b - - 0 1', '["e2e4","e7e5"]', ?, '["mateIn1"]', 0)`,
			id, rating,
		)
		// Mark even-numbered puzzles as already attempted by u1.
		if i%2 == 0 {
			_, _ = db.Writer.Exec(
				`INSERT INTO puzzle_attempts (user_id, puzzle_id, mode, solved, used_hint, created_at) VALUES ('u1', ?, 'rush', 1, 0, ?)`,
				id, now,
			)
		}
	}

	store := puzzle.NewStore(db)
	batch, err := store.RushBatch(ctx, "u1", 0, 3, nil)
	if err != nil {
		t.Fatalf("RushBatch: %v", err)
	}
	if len(batch) != 3 {
		t.Fatalf("expected 3 rush puzzles, got %d", len(batch))
	}
	seen := map[string]bool{}
	for _, p := range batch {
		if seen[p.ID] {
			t.Fatalf("duplicate puzzle in rush batch: %q", p.ID)
		}
		seen[p.ID] = true
		if p.ID == "r0" || p.ID == "r2" || p.ID == "r4" {
			t.Fatalf("RushBatch returned previously attempted puzzle %q", p.ID)
		}
	}
}
