package puzzle

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"hash/fnv"
	"math/rand/v2"
	"strings"

	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
)

var ErrNotFound = errors.New("puzzle not found")

// Store serves puzzle catalog reads from SQLite WAL using indexed lookups.
type Store struct {
	db *sqlite.DB
}

func NewStore(db *sqlite.DB) *Store {
	return &Store{db: db}
}

// GetDaily returns the deterministic puzzle of the day, persisting it in daily_puzzles on first access.
func (s *Store) GetDaily(ctx context.Context, day, userID string) (*DailyResponse, error) {
	var p Puzzle
	var movesRaw, themesRaw string

	err := s.db.Reader.QueryRowContext(ctx,
		`SELECT p.id, p.fen, p.moves_json, p.rating, p.themes_json
		 FROM daily_puzzles dp
		 JOIN puzzles p ON p.id = dp.puzzle_id
		 WHERE dp.puzzle_date = ?`,
		day,
	).Scan(&p.ID, &p.FEN, &movesRaw, &p.Rating, &themesRaw)

	if errors.Is(err, sql.ErrNoRows) {
		picked, pickErr := s.pickAndStoreDaily(ctx, day)
		if pickErr != nil {
			return nil, pickErr
		}
		p = *picked
	} else if err != nil {
		return nil, err
	} else {
		_ = json.Unmarshal([]byte(movesRaw), &p.Moves)
		_ = json.Unmarshal([]byte(themesRaw), &p.Themes)
	}

	resp := &DailyResponse{Day: day, Puzzle: p}
	if userID != "" {
		var attempted, solved int
		_ = s.db.Reader.QueryRowContext(ctx,
			`SELECT COUNT(*), COALESCE(MAX(solved), 0)
			 FROM puzzle_attempts
			 WHERE user_id = ? AND mode = 'daily' AND puzzle_id = ?`,
			userID, p.ID,
		).Scan(&attempted, &solved)
		resp.Attempted = attempted > 0
		resp.Solved = solved == 1
	}
	return resp, nil
}

func (s *Store) pickAndStoreDaily(ctx context.Context, day string) (*Puzzle, error) {
	var count int
	if err := s.db.Reader.QueryRowContext(ctx,
		`SELECT COUNT(*) FROM puzzles WHERE is_daily_eligible = 1`,
	).Scan(&count); err != nil {
		return nil, err
	}
	if count == 0 {
		return nil, ErrNotFound
	}

	h := fnv.New32a()
	_, _ = h.Write([]byte("tempo-" + day))
	offset := int(h.Sum32()) % count

	var p Puzzle
	var movesRaw, themesRaw string
	err := s.db.Reader.QueryRowContext(ctx,
		`SELECT id, fen, moves_json, rating, themes_json
		 FROM puzzles
		 WHERE is_daily_eligible = 1
		 ORDER BY id
		 LIMIT 1 OFFSET ?`,
		offset,
	).Scan(&p.ID, &p.FEN, &movesRaw, &p.Rating, &themesRaw)
	if err != nil {
		return nil, err
	}
	_ = json.Unmarshal([]byte(movesRaw), &p.Moves)
	_ = json.Unmarshal([]byte(themesRaw), &p.Themes)

	// Persist deterministically so future catalog updates never alter past daily puzzles.
	_, _ = s.db.Writer.ExecContext(ctx,
		`INSERT OR IGNORE INTO daily_puzzles (puzzle_date, puzzle_id) VALUES (?, ?)`,
		day, p.ID,
	)
	return &p, nil
}

// PickNext chooses a puzzle near the requested rating/filters, excluding seen puzzles.
func (s *Store) PickNext(ctx context.Context, q NextQuery) (*Puzzle, error) {
	exclude := make(map[string]struct{}, len(q.Exclude))
	for id := range q.Exclude {
		exclude[id] = struct{}{}
	}
	if q.UserID != "" {
		if err := s.loadUserSeen(ctx, q.UserID, exclude, 400); err != nil {
			return nil, err
		}
	}

	target := q.Target
	if target <= 0 {
		target = 1000
		if q.UserID != "" {
			_ = s.db.Reader.QueryRowContext(ctx,
				`SELECT puzzle_rating FROM player_profiles WHERE user_id = ?`, q.UserID,
			).Scan(&target)
		}
	}
	target = applyDifficulty(target, q.Difficulty)

	windows := []int{60, 120, 250, 500, 5000}
	for _, w := range windows {
		lo := target - w
		hi := target + w
		if q.MinRating > 0 && lo < q.MinRating {
			lo = q.MinRating
		}
		if q.MaxRating > 0 && hi > q.MaxRating {
			hi = q.MaxRating
		}
		if q.MinRating > 0 && q.MaxRating > 0 && lo > hi {
			lo, hi = q.MinRating, q.MaxRating
		}
		cands, err := s.queryCandidates(ctx, q, lo, hi, 64)
		if err != nil {
			return nil, err
		}
		if p := pickRandomUnseen(cands, exclude); p != nil {
			return p, nil
		}
	}

	// If every matching puzzle was seen, relax the exclusion set once so the user never hits a dead end.
	if len(exclude) > 0 {
		lo, hi := 0, 4000
		if q.MinRating > 0 {
			lo = q.MinRating
		}
		if q.MaxRating > 0 {
			hi = q.MaxRating
		}
		cands, err := s.queryCandidates(ctx, q, lo, hi, 64)
		if err != nil {
			return nil, err
		}
		if len(cands) > 0 {
			p := cands[rand.IntN(len(cands))]
			return &p, nil
		}
	}

	return nil, ErrNotFound
}

// RushBatch returns `count` distinct puzzles scaling in difficulty: 500 + (startScore + i) * 70.
func (s *Store) RushBatch(ctx context.Context, startScore, count int, exclude map[string]struct{}) ([]Puzzle, error) {
	if count <= 0 {
		count = 10
	}
	if count > 30 {
		count = 30
	}
	if startScore < 0 {
		startScore = 0
	}

	seen := make(map[string]struct{}, len(exclude)+count)
	for id := range exclude {
		seen[id] = struct{}{}
	}

	out := make([]Puzzle, 0, count)
	for i := 0; i < count; i++ {
		target := 500 + (startScore+i)*70
		p, err := s.PickNext(ctx, NextQuery{
			Mode:    "rated",
			Target:  target,
			Exclude: seen,
		})
		if err != nil {
			if errors.Is(err, ErrNotFound) && len(out) > 0 {
				break
			}
			return nil, err
		}
		seen[p.ID] = struct{}{}
		out = append(out, *p)
	}
	return out, nil
}

// CountMatching returns how many puzzles match the custom filters (used by the Custom Puzzles builder).
func (s *Store) CountMatching(ctx context.Context, q NextQuery) (int, error) {
	lo, hi := q.MinRating, q.MaxRating
	if hi <= 0 {
		hi = 4000
	}
	if len(q.IncludeIDs) > 0 {
		cands, err := s.queryByIDs(ctx, q.IncludeIDs, q.Themes)
		if err != nil {
			return 0, err
		}
		n := 0
		for _, c := range cands {
			if _, ex := q.Exclude[c.ID]; !ex {
				n++
			}
		}
		return n, nil
	}
	var count int
	var err error
	switch {
	case len(q.Themes) == 1:
		err = s.db.Reader.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM puzzle_themes WHERE theme = ? AND rating >= ? AND rating < ?`,
			q.Themes[0], lo, hi,
		).Scan(&count)
	case len(q.Themes) > 1:
		ph := strings.Repeat("?,", len(q.Themes))
		ph = ph[:len(ph)-1]
		args := make([]any, 0, len(q.Themes)+2)
		for _, th := range q.Themes {
			args = append(args, th)
		}
		args = append(args, lo, hi)
		err = s.db.Reader.QueryRowContext(ctx,
			`SELECT COUNT(DISTINCT puzzle_id) FROM puzzle_themes WHERE theme IN (`+ph+`) AND rating >= ? AND rating < ?`,
			args...,
		).Scan(&count)
	default:
		err = s.db.Reader.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM puzzles WHERE rating >= ? AND rating < ?`,
			lo, hi,
		).Scan(&count)
	}
	if err != nil {
		return 0, err
	}
	return max(0, count-len(q.Exclude)), nil
}

func (s *Store) queryByIDs(ctx context.Context, ids, themes []string) ([]Puzzle, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	ph := strings.Repeat("?,", len(ids))
	ph = ph[:len(ph)-1]
	args := make([]any, len(ids))
	for i, id := range ids {
		args[i] = id
	}
	rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT id, fen, moves_json, rating, themes_json FROM puzzles WHERE id IN (`+ph+`)`,
		args...,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	themeSet := make(map[string]struct{}, len(themes))
	for _, th := range themes {
		themeSet[th] = struct{}{}
	}
	var out []Puzzle
	for rows.Next() {
		var p Puzzle
		var movesRaw, themesRaw string
		if err := rows.Scan(&p.ID, &p.FEN, &movesRaw, &p.Rating, &themesRaw); err != nil {
			return nil, err
		}
		_ = json.Unmarshal([]byte(movesRaw), &p.Moves)
		_ = json.Unmarshal([]byte(themesRaw), &p.Themes)
		if len(themeSet) > 0 {
			matched := false
			for _, pt := range p.Themes {
				if _, ok := themeSet[pt]; ok {
					matched = true
					break
				}
			}
			if !matched {
				continue
			}
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (s *Store) queryCandidates(ctx context.Context, q NextQuery, lo, hi, limit int) ([]Puzzle, error) {
	if len(q.IncludeIDs) > 0 {
		return s.queryByIDs(ctx, q.IncludeIDs, q.Themes)
	}
	var rows *sql.Rows
	var err error

	switch {
	case q.Mode == "opening" && q.RepID != "":
		rows, err = s.db.Reader.QueryContext(ctx,
			`SELECT p.id, p.fen, p.moves_json, p.rating, p.themes_json
			 FROM repertoire_puzzles rp
			 JOIN puzzles p ON p.id = rp.puzzle_id
			 WHERE rp.repertoire_id = ? AND rp.rating BETWEEN ? AND ?
			 ORDER BY RANDOM()
			 LIMIT ?`,
			q.RepID, lo, hi, limit,
		)
	case len(q.Themes) == 1:
		rows, err = s.db.Reader.QueryContext(ctx,
			`SELECT p.id, p.fen, p.moves_json, p.rating, p.themes_json
			 FROM puzzle_themes pt
			 JOIN puzzles p ON p.id = pt.puzzle_id
			 WHERE pt.theme = ? AND pt.rating BETWEEN ? AND ?
			 ORDER BY RANDOM()
			 LIMIT ?`,
			q.Themes[0], lo, hi, limit,
		)
	case len(q.Themes) > 1:
		placeholders := strings.Repeat("?,", len(q.Themes))
		placeholders = placeholders[:len(placeholders)-1]
		args := make([]any, 0, len(q.Themes)+3)
		for _, th := range q.Themes {
			args = append(args, th)
		}
		args = append(args, lo, hi, limit)
		query := fmt.Sprintf(
			`SELECT DISTINCT p.id, p.fen, p.moves_json, p.rating, p.themes_json
			 FROM puzzle_themes pt
			 JOIN puzzles p ON p.id = pt.puzzle_id
			 WHERE pt.theme IN (%s) AND pt.rating BETWEEN ? AND ?
			 ORDER BY RANDOM()
			 LIMIT ?`,
			placeholders,
		)
		rows, err = s.db.Reader.QueryContext(ctx, query, args...)
	default:
		rows, err = s.db.Reader.QueryContext(ctx,
			`SELECT id, fen, moves_json, rating, themes_json
			 FROM puzzles
			 WHERE rating BETWEEN ? AND ?
			 ORDER BY RANDOM()
			 LIMIT ?`,
			lo, hi, limit,
		)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]Puzzle, 0, limit)
	for rows.Next() {
		var p Puzzle
		var movesRaw, themesRaw string
		if err := rows.Scan(&p.ID, &p.FEN, &movesRaw, &p.Rating, &themesRaw); err != nil {
			return nil, err
		}
		_ = json.Unmarshal([]byte(movesRaw), &p.Moves)
		_ = json.Unmarshal([]byte(themesRaw), &p.Themes)
		out = append(out, p)
	}
	return out, rows.Err()
}

func (s *Store) loadUserSeen(ctx context.Context, userID string, dst map[string]struct{}, limit int) error {
	rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT DISTINCT puzzle_id
		 FROM puzzle_attempts
		 WHERE user_id = ?
		 ORDER BY id DESC
		 LIMIT ?`,
		userID, limit,
	)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return err
		}
		dst[id] = struct{}{}
	}
	return rows.Err()
}

func pickRandomUnseen(cands []Puzzle, exclude map[string]struct{}) *Puzzle {
	var filtered []Puzzle
	for _, c := range cands {
		if _, seen := exclude[c.ID]; !seen {
			filtered = append(filtered, c)
		}
	}
	if len(filtered) == 0 {
		return nil
	}
	p := filtered[rand.IntN(len(filtered))]
	return &p
}

func applyDifficulty(rating int, d string) int {
	switch d {
	case "hard":
		return rating + 200
	case "extra":
		return rating + 400
	case "random":
		return rating - 600 + rand.IntN(1201)
	default:
		return rating
	}
}
