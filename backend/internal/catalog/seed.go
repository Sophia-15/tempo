package catalog

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
)

// SeedReport summarizes counts imported into SQLite.
type SeedReport struct {
	Puzzles           int `json:"puzzles"`
	PuzzleThemes      int `json:"puzzleThemes"`
	OpeningPuzzles    int `json:"openingPuzzles"`
	Repertoires       int `json:"repertoires"`
	RepertoireLines   int `json:"repertoireLines"`
	RepertoireReplies int `json:"repertoireReplies"`
	EcoPositions      int `json:"ecoPositions"`
	ExplorerPositions int `json:"explorerPositions"`
}

// SeedFromPublic ingests all static chess datasets from a frontend public/ directory
// into SQLite idempotently. Safe to run repeatedly.
func SeedFromPublic(ctx context.Context, db *sqlite.DB, publicDir string) (*SeedReport, error) {
	rep := &SeedReport{}
	now := time.Now().UTC().Format(time.RFC3339)

	// 1. ECO positions (public/openings/eco.json)
	if err := seedEco(ctx, db, filepath.Join(publicDir, "openings", "eco.json"), rep); err != nil {
		return nil, fmt.Errorf("seed eco: %w", err)
	}

	// 2. Official repertoires + lines + replies (public/openings/repertoires.json)
	if err := seedRepertoires(ctx, db, filepath.Join(publicDir, "openings", "repertoires.json"), now, rep); err != nil {
		return nil, fmt.Errorf("seed repertoires: %w", err)
	}

	// 3. General puzzles (public/puzzles/puzzles.json)
	if err := seedPuzzles(ctx, db, filepath.Join(publicDir, "puzzles", "puzzles.json"), rep); err != nil {
		return nil, fmt.Errorf("seed puzzles: %w", err)
	}

	// 4. Opening-specific puzzles (public/openings/puzzles.json)
	if err := seedOpeningPuzzles(ctx, db, filepath.Join(publicDir, "openings", "puzzles.json"), rep); err != nil {
		return nil, fmt.Errorf("seed opening puzzles: %w", err)
	}

	// 5. Lichess explorer shards (public/explorer/lichess/*.json)
	if err := seedExplorer(ctx, db, filepath.Join(publicDir, "explorer", "lichess"), rep); err != nil {
		return nil, fmt.Errorf("seed explorer: %w", err)
	}

	return rep, nil
}

// NormalizeEPD matches src/lib/eco.ts: first three FEN fields + " -".
func NormalizeEPD(fen string) string {
	parts := strings.Fields(fen)
	if len(parts) < 3 {
		return strings.TrimSpace(fen)
	}
	return parts[0] + " " + parts[1] + " " + parts[2] + " -"
}

func seedEco(ctx context.Context, db *sqlite.DB, path string, rep *SeedReport) error {
	raw, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	var entries map[string][2]string
	if err := json.Unmarshal(raw, &entries); err != nil {
		return err
	}

	return db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		stmt, err := tx.PrepareContext(ctx,
			`INSERT OR REPLACE INTO eco_positions (epd, eco_code, name) VALUES (?, ?, ?)`,
		)
		if err != nil {
			return err
		}
		defer stmt.Close()

		for k, v := range entries {
			epd := NormalizeEPD(k)
			if _, err := stmt.ExecContext(ctx, epd, v[0], v[1]); err != nil {
				return err
			}
			rep.EcoPositions++
		}
		return nil
	})
}

type rawRepertoiresFile struct {
	Bands []int `json:"bands"`
	Stats struct {
		Games int    `json:"games"`
		Month string `json:"month"`
	} `json:"stats"`
	Repertoires []struct {
		ID    string `json:"id"`
		Name  string `json:"name"`
		Side  string `json:"side"`
		Tint  string `json:"tint"`
		Key   string `json:"key"`
		Lines []struct {
			ID        string  `json:"id"`
			Name      string  `json:"name"`
			Moves     string  `json:"moves"`
			Weight    float64 `json:"weight"`
			Essential bool    `json:"essential"`
		} `json:"lines"`
		Replies map[string][][]any `json:"replies"`
	} `json:"repertoires"`
}

func seedRepertoires(ctx context.Context, db *sqlite.DB, path, now string, rep *SeedReport) error {
	raw, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	var file rawRepertoiresFile
	if err := json.Unmarshal(raw, &file); err != nil {
		return err
	}

	metaBytes, _ := json.Marshal(map[string]any{
		"bands": file.Bands,
		"games": file.Stats.Games,
		"month": file.Stats.Month,
	})

	return db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx,
			`INSERT OR REPLACE INTO catalog_meta (key, value_json, updated_at) VALUES ('repertoires', ?, ?)`,
			string(metaBytes), now,
		); err != nil {
			return err
		}

		repStmt, err := tx.PrepareContext(ctx,
			`INSERT INTO repertoires (id, owner_user_id, name, side, tint, key_moves, is_custom, created_at)
			 VALUES (?, NULL, ?, ?, ?, ?, 0, ?)
			 ON CONFLICT(id) DO UPDATE SET name=excluded.name, side=excluded.side, tint=excluded.tint, key_moves=excluded.key_moves`,
		)
		if err != nil {
			return err
		}
		defer repStmt.Close()

		lineStmt, err := tx.PrepareContext(ctx,
			`INSERT INTO repertoire_lines (id, repertoire_id, name, moves, weight, essential, sort_order)
			 VALUES (?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT(id) DO UPDATE SET name=excluded.name, moves=excluded.moves, weight=excluded.weight, essential=excluded.essential, sort_order=excluded.sort_order`,
		)
		if err != nil {
			return err
		}
		defer lineStmt.Close()

		replyStmt, err := tx.PrepareContext(ctx,
			`INSERT OR REPLACE INTO repertoire_replies (repertoire_id, pos_key, san, band_counts_json)
			 VALUES (?, ?, ?, ?)`,
		)
		if err != nil {
			return err
		}
		defer replyStmt.Close()

		for _, r := range file.Repertoires {
			if _, err := repStmt.ExecContext(ctx, r.ID, r.Name, r.Side, r.Tint, r.Key, now); err != nil {
				return err
			}
			rep.Repertoires++

			keepIDs := make([]any, 0, len(r.Lines)+1)
			keepIDs = append(keepIDs, r.ID)
			placeholders := make([]string, 0, len(r.Lines))

			for idx, l := range r.Lines {
				ess := 0
				if l.Essential {
					ess = 1
				}
				if _, err := lineStmt.ExecContext(ctx, l.ID, r.ID, l.Name, l.Moves, l.Weight, ess, idx); err != nil {
					return err
				}
				keepIDs = append(keepIDs, l.ID)
				placeholders = append(placeholders, "?")
				rep.RepertoireLines++
			}

			// Prune stale official lines that are no longer in repertoires.json.
			if len(placeholders) > 0 {
				delQuery := `DELETE FROM repertoire_lines WHERE repertoire_id = ? AND id NOT IN (` + strings.Join(placeholders, ",") + `)`
				if _, err := tx.ExecContext(ctx, delQuery, keepIDs...); err != nil {
					return err
				}
			} else {
				if _, err := tx.ExecContext(ctx, `DELETE FROM repertoire_lines WHERE repertoire_id = ?`, r.ID); err != nil {
					return err
				}
			}

			// Replace opponent reply frequency rows cleanly for this repertoire.
			if _, err := tx.ExecContext(ctx, `DELETE FROM repertoire_replies WHERE repertoire_id = ?`, r.ID); err != nil {
				return err
			}

			for posKey, rows := range r.Replies {
				for _, row := range rows {
					if len(row) < 2 {
						continue
					}
					san, ok := row[0].(string)
					if !ok || san == "" {
						continue
					}
					counts := make([]int, 0, len(row)-1)
					for _, cell := range row[1:] {
						if f, ok := cell.(float64); ok {
							counts = append(counts, int(f))
						} else {
							counts = append(counts, 0)
						}
					}
					countsJSON, _ := json.Marshal(counts)
					if _, err := replyStmt.ExecContext(ctx, r.ID, posKey, san, string(countsJSON)); err != nil {
						return err
					}
					rep.RepertoireReplies++
				}
			}
		}
		return nil
	})
}

func parsePuzzleRow(row []any) (id, fen string, moves []string, rating int, themes []string, ok bool) {
	if len(row) < 5 {
		return "", "", nil, 0, nil, false
	}
	id, ok1 := row[0].(string)
	fen, ok2 := row[1].(string)
	movesStr, ok3 := row[2].(string)
	ratingF, ok4 := row[3].(float64)
	themesStr, ok5 := row[4].(string)
	if !ok1 || !ok2 || !ok3 || !ok4 || !ok5 || id == "" {
		return "", "", nil, 0, nil, false
	}
	return id, fen, strings.Fields(movesStr), int(ratingF), strings.Fields(themesStr), true
}

func seedPuzzles(ctx context.Context, db *sqlite.DB, path string, rep *SeedReport) error {
	raw, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	var rows [][]any
	if err := json.Unmarshal(raw, &rows); err != nil {
		return err
	}

	return db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		puzStmt, err := tx.PrepareContext(ctx,
			`INSERT INTO puzzles (id, fen, moves_json, rating, themes_json, is_daily_eligible)
			 VALUES (?, ?, ?, ?, ?, ?)
			 ON CONFLICT(id) DO UPDATE SET fen=excluded.fen, moves_json=excluded.moves_json, rating=excluded.rating, themes_json=excluded.themes_json, is_daily_eligible=excluded.is_daily_eligible`,
		)
		if err != nil {
			return err
		}
		defer puzStmt.Close()

		themeStmt, err := tx.PrepareContext(ctx,
			`INSERT OR IGNORE INTO puzzle_themes (theme, rating, puzzle_id) VALUES (?, ?, ?)`,
		)
		if err != nil {
			return err
		}
		defer themeStmt.Close()

		for _, row := range rows {
			id, fen, moves, rating, themes, ok := parsePuzzleRow(row)
			if !ok {
				continue
			}
			movesJSON, _ := json.Marshal(moves)
			themesJSON, _ := json.Marshal(themes)
			dailyEligible := 0
			// Matches src/lib/puzzles.ts dailyPuzzle filter: rating 900..1700 && moves.length <= 4.
			if rating >= 900 && rating <= 1700 && len(moves) <= 4 {
				dailyEligible = 1
			}
			if _, err := puzStmt.ExecContext(ctx, id, fen, string(movesJSON), rating, string(themesJSON), dailyEligible); err != nil {
				return err
			}
			rep.Puzzles++
			for _, th := range themes {
				if _, err := themeStmt.ExecContext(ctx, th, rating, id); err != nil {
					return err
				}
				rep.PuzzleThemes++
			}
		}
		return nil
	})
}

func seedOpeningPuzzles(ctx context.Context, db *sqlite.DB, path string, rep *SeedReport) error {
	raw, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	var byRep map[string][][]any
	if err := json.Unmarshal(raw, &byRep); err != nil {
		return err
	}

	return db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		puzStmt, err := tx.PrepareContext(ctx,
			`INSERT OR IGNORE INTO puzzles (id, fen, moves_json, rating, themes_json, is_daily_eligible)
			 VALUES (?, ?, ?, ?, ?, 0)`,
		)
		if err != nil {
			return err
		}
		defer puzStmt.Close()

		themeStmt, err := tx.PrepareContext(ctx,
			`INSERT OR IGNORE INTO puzzle_themes (theme, rating, puzzle_id) VALUES (?, ?, ?)`,
		)
		if err != nil {
			return err
		}
		defer themeStmt.Close()

		linkStmt, err := tx.PrepareContext(ctx,
			`INSERT OR IGNORE INTO repertoire_puzzles (repertoire_id, rating, puzzle_id) VALUES (?, ?, ?)`,
		)
		if err != nil {
			return err
		}
		defer linkStmt.Close()

		repExistsStmt, err := tx.PrepareContext(ctx, `SELECT 1 FROM repertoires WHERE id = ?`)
		if err != nil {
			return err
		}
		defer repExistsStmt.Close()

		for repID, rows := range byRep {
			var exists int
			if err := repExistsStmt.QueryRowContext(ctx, repID).Scan(&exists); err != nil {
				continue
			}
			for _, row := range rows {
				id, fen, moves, rating, themes, ok := parsePuzzleRow(row)
				if !ok {
					continue
				}
				movesJSON, _ := json.Marshal(moves)
				themesJSON, _ := json.Marshal(themes)
				if _, err := puzStmt.ExecContext(ctx, id, fen, string(movesJSON), rating, string(themesJSON)); err != nil {
					return err
				}
				for _, th := range themes {
					_, _ = themeStmt.ExecContext(ctx, th, rating, id)
				}
				if _, err := linkStmt.ExecContext(ctx, repID, rating, id); err != nil {
					return err
				}
				rep.OpeningPuzzles++
			}
		}
		return nil
	})
}

func seedExplorer(ctx context.Context, db *sqlite.DB, dir string, rep *SeedReport) error {
	entries, err := os.ReadDir(dir)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	var files []string
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".json") {
			continue
		}
		if e.Name() == "manifest.json" || e.Name() == "meta.json" {
			continue
		}
		files = append(files, e.Name())
	}
	sort.Strings(files)
	if len(files) == 0 {
		return nil
	}

	return db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		stmt, err := tx.PrepareContext(ctx,
			`INSERT OR REPLACE INTO explorer_positions (epd, white_wins, draws, black_wins, moves_json)
			 VALUES (?, ?, ?, ?, ?)`,
		)
		if err != nil {
			return err
		}
		defer stmt.Close()

		for _, name := range files {
			raw, err := os.ReadFile(filepath.Join(dir, name))
			if err != nil {
				return err
			}
			var shard map[string][][]any
			if err := json.Unmarshal(raw, &shard); err != nil {
				return fmt.Errorf("parse shard %s: %w", name, err)
			}
			for epd, moves := range shard {
				wTotal, dTotal, bTotal := 0, 0, 0
				for _, m := range moves {
					if len(m) >= 4 {
						if v, ok := m[1].(float64); ok {
							wTotal += int(v)
						}
						if v, ok := m[2].(float64); ok {
							dTotal += int(v)
						}
						if v, ok := m[3].(float64); ok {
							bTotal += int(v)
						}
					}
				}
				movesJSON, _ := json.Marshal(moves)
				if _, err := stmt.ExecContext(ctx, epd, wTotal, dTotal, bTotal, string(movesJSON)); err != nil {
					return err
				}
				rep.ExplorerPositions++
			}
		}
		return nil
	})
}
