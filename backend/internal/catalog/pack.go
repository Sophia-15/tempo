package catalog

import (
	"bufio"
	"compress/gzip"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strconv"
	"strings"

	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
)

// PackReport summarizes rows imported from a streaming puzzle pack (.tsv or .tsv.gz).
type PackReport struct {
	Puzzles        int `json:"puzzles"`
	PuzzleThemes   int `json:"puzzleThemes"`
	OpeningLinks   int `json:"openingLinks"`
	SkippedInvalid int `json:"skippedInvalid,omitempty"`
}

type packRow struct {
	id            string
	fen           string
	movesJSON     string
	rating        int
	themes        []string
	themesJSON    string
	dailyEligible int
	repIDs        []string
}

// SeedPuzzlePack additively imports puzzles from a tab-separated file (.tsv or .tsv.gz)
// into SQLite in batched transactions. Existing puzzles and all user tables are preserved.
//
// Format per line (UTF-8, tab-separated):
//
//	id\tfen\tmoves\trating\tthemes[\trep_ids]
//
// Blank lines and lines starting with '#' are skipped.
func SeedPuzzlePack(ctx context.Context, db *sqlite.DB, path string, onProgress func(imported int)) (*PackReport, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()

	br := bufio.NewReaderSize(f, 256*1024)
	var r io.Reader = br
	// Auto-detect gzip by magic bytes (0x1f, 0x8b).
	if hdr, err := br.Peek(2); err == nil && len(hdr) == 2 && hdr[0] == 0x1f && hdr[1] == 0x8b {
		gz, err := gzip.NewReader(br)
		if err != nil {
			return nil, fmt.Errorf("open gzip reader: %w", err)
		}
		defer gz.Close()
		r = gz
	}

	knownReps, err := loadOfficialRepertoireIDs(ctx, db)
	if err != nil {
		return nil, fmt.Errorf("load repertoire ids: %w", err)
	}

	const batchSize = 10000
	batch := make([]packRow, 0, batchSize)
	rep := &PackReport{}

	scanner := bufio.NewScanner(r)
	scanner.Buffer(make([]byte, 64*1024), 1024*1024)

	flush := func() error {
		if len(batch) == 0 {
			return nil
		}
		if err := insertPackBatch(ctx, db, batch, rep); err != nil {
			return err
		}
		batch = batch[:0]
		if onProgress != nil {
			onProgress(rep.Puzzles)
		}
		return nil
	}

	for scanner.Scan() {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		row, ok := parsePackLine(line, knownReps)
		if !ok {
			rep.SkippedInvalid++
			continue
		}
		batch = append(batch, row)
		if len(batch) >= batchSize {
			if err := flush(); err != nil {
				return nil, err
			}
		}
	}
	if err := scanner.Err(); err != nil {
		return nil, fmt.Errorf("read puzzle pack: %w", err)
	}
	if err := flush(); err != nil {
		return nil, err
	}

	_, _ = db.Writer.ExecContext(ctx, `PRAGMA optimize`)
	return rep, nil
}

func loadOfficialRepertoireIDs(ctx context.Context, db *sqlite.DB) (map[string]struct{}, error) {
	rows, err := db.Reader.QueryContext(ctx, `SELECT id FROM repertoires WHERE owner_user_id IS NULL`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make(map[string]struct{}, 256)
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out[id] = struct{}{}
	}
	return out, rows.Err()
}

func parsePackLine(line string, knownReps map[string]struct{}) (packRow, bool) {
	parts := strings.Split(line, "\t")
	if len(parts) < 5 {
		return packRow{}, false
	}
	id := strings.TrimSpace(parts[0])
	fen := strings.TrimSpace(parts[1])
	moves := strings.Fields(parts[2])
	rating, err := strconv.Atoi(strings.TrimSpace(parts[3]))
	if id == "" || fen == "" || len(moves) < 2 || err != nil || rating <= 0 {
		return packRow{}, false
	}
	themes := strings.Fields(parts[4])

	movesJSON, _ := json.Marshal(moves)
	themesJSON, _ := json.Marshal(themes)
	dailyEligible := 0
	if rating >= 900 && rating <= 1700 && len(moves) <= 4 {
		dailyEligible = 1
	}

	var repIDs []string
	if len(parts) >= 6 && strings.TrimSpace(parts[5]) != "" {
		for _, rid := range strings.Fields(parts[5]) {
			if _, ok := knownReps[rid]; ok {
				repIDs = append(repIDs, rid)
			}
		}
	}

	return packRow{
		id:            id,
		fen:           fen,
		movesJSON:     string(movesJSON),
		rating:        rating,
		themes:        themes,
		themesJSON:    string(themesJSON),
		dailyEligible: dailyEligible,
		repIDs:        repIDs,
	}, true
}

func insertPackBatch(ctx context.Context, db *sqlite.DB, batch []packRow, rep *PackReport) error {
	return db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		puzStmt, err := tx.PrepareContext(ctx,
			`INSERT INTO puzzles (id, fen, moves_json, rating, themes_json, is_daily_eligible)
			 VALUES (?, ?, ?, ?, ?, ?)
			 ON CONFLICT(id) DO UPDATE SET
			   fen=excluded.fen,
			   moves_json=excluded.moves_json,
			   rating=excluded.rating,
			   themes_json=excluded.themes_json,
			   is_daily_eligible=excluded.is_daily_eligible`,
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

		for _, row := range batch {
			if _, err := puzStmt.ExecContext(ctx, row.id, row.fen, row.movesJSON, row.rating, row.themesJSON, row.dailyEligible); err != nil {
				return err
			}
			rep.Puzzles++
			for _, th := range row.themes {
				if _, err := themeStmt.ExecContext(ctx, th, row.rating, row.id); err != nil {
					return err
				}
				rep.PuzzleThemes++
			}
			for _, rid := range row.repIDs {
				if _, err := linkStmt.ExecContext(ctx, rid, row.rating, row.id); err != nil {
					return err
				}
				rep.OpeningLinks++
			}
		}
		return nil
	})
}
