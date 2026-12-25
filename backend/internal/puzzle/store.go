package puzzle

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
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
// Exclusions are applied directly in SQL via indexed B-tree seeks (no full-range ORDER BY RANDOM()).
func (s *Store) PickNext(ctx context.Context, q NextQuery) (*Puzzle, error) {
	// "Only puzzles I missed" mode explicitly requests specific previously-attempted IDs,
	// so we must not exclude historical puzzle_attempts—only current-session q.Exclude.
	if len(q.IncludeIDs) > 0 {
		cands, err := s.queryByIDs(ctx, q.IncludeIDs, q.Themes)
		if err != nil {
			return nil, err
		}
		if len(cands) == 0 {
			return nil, ErrNotFound
		}
		if p := pickRandomUnseen(cands, q.Exclude); p != nil {
			return p, nil
		}
		p := cands[rand.IntN(len(cands))]
		return &p, nil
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

	// Stage 1: exclude both historical user attempts (in SQL) and session exclude IDs.
	windows := []int{60, 120, 250, 500, 5000}
	if p, err := s.pickAcrossWindows(ctx, q, target, windows, q.UserID, q.Exclude); err != nil {
		return nil, err
	} else if p != nil {
		return p, nil
	}

	// Stage 2: user has seen every matching puzzle historically; relax UserID history
	// while still honoring current-session/rush Exclude so puzzles never repeat back-to-back.
	if q.UserID != "" {
		if p, err := s.pickAcrossWindows(ctx, q, target, []int{120, 500, 5000}, "", q.Exclude); err != nil {
			return nil, err
		} else if p != nil {
			return p, nil
		}
	}

	// Stage 3: ultimate fallback if even session Exclude covered the entire matching pool.
	if len(q.Exclude) > 0 {
		if p, err := s.pickAcrossWindows(ctx, q, target, []int{5000}, "", nil); err != nil {
			return nil, err
		} else if p != nil {
			return p, nil
		}
	}

	return nil, ErrNotFound
}

func (s *Store) pickAcrossWindows(
	ctx context.Context,
	q NextQuery,
	target int,
	windows []int,
	userID string,
	exclude map[string]struct{},
) (*Puzzle, error) {
	excludeList := sortedKeys(exclude, 500)
	for _, w := range windows {
		lo, hi := clampWindow(target-w, target+w, q.MinRating, q.MaxRating)
		p, err := s.sampleInRange(ctx, q, lo, hi, userID, excludeList)
		if err != nil {
			return nil, err
		}
		if p != nil {
			return p, nil
		}
	}
	return nil, nil
}

func clampWindow(lo, hi, minR, maxR int) (int, int) {
	if lo < 0 {
		lo = 0
	}
	if minR > 0 && lo < minR {
		lo = minR
	}
	if maxR > 0 && hi > maxR {
		hi = maxR
	}
	if minR > 0 && maxR > 0 && lo > hi {
		return minR, maxR
	}
	return lo, hi
}

// RushBatch returns `count` distinct puzzles scaling in difficulty: 500 + (startScore + i) * 70.
func (s *Store) RushBatch(ctx context.Context, userID string, startScore, count int, exclude map[string]struct{}) ([]Puzzle, error) {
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
			UserID:  userID,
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

type sliceSpec struct {
	fromClause  string
	prefixWhere string
	prefixArg   string
	ratingCol   string
	idCol       string
	boundsTable string
	boundsWhere string
}

func (s *Store) sampleInRange(ctx context.Context, q NextQuery, lo, hi int, userID string, excludeList []string) (*Puzzle, error) {
	if hi < lo {
		return nil, nil
	}

	switch {
	case q.Mode == "opening" && q.RepID != "":
		return s.sampleSlice(ctx, sliceSpec{
			fromClause:  "FROM repertoire_puzzles rp JOIN puzzles p ON p.id = rp.puzzle_id",
			prefixWhere: "rp.repertoire_id = ? AND ",
			prefixArg:   q.RepID,
			ratingCol:   "rp.rating",
			idCol:       "rp.puzzle_id",
			boundsTable: "repertoire_puzzles",
			boundsWhere: "repertoire_id = ? AND ",
		}, lo, hi, userID, excludeList)

	case len(q.Themes) == 1:
		return s.sampleSlice(ctx, sliceSpec{
			fromClause:  "FROM puzzle_themes pt JOIN puzzles p ON p.id = pt.puzzle_id",
			prefixWhere: "pt.theme = ? AND ",
			prefixArg:   q.Themes[0],
			ratingCol:   "pt.rating",
			idCol:       "pt.puzzle_id",
			boundsTable: "puzzle_themes",
			boundsWhere: "theme = ? AND ",
		}, lo, hi, userID, excludeList)

	case len(q.Themes) > 1:
		// Try themes in random order using O(log N) PK seeks instead of a multi-theme scan.
		order := rand.Perm(len(q.Themes))
		for _, idx := range order {
			p, err := s.sampleSlice(ctx, sliceSpec{
				fromClause:  "FROM puzzle_themes pt JOIN puzzles p ON p.id = pt.puzzle_id",
				prefixWhere: "pt.theme = ? AND ",
				prefixArg:   q.Themes[idx],
				ratingCol:   "pt.rating",
				idCol:       "pt.puzzle_id",
				boundsTable: "puzzle_themes",
				boundsWhere: "theme = ? AND ",
			}, lo, hi, userID, excludeList)
			if err != nil {
				return nil, err
			}
			if p != nil {
				return p, nil
			}
		}
		return nil, nil

	default:
		return s.sampleSlice(ctx, sliceSpec{
			fromClause:  "FROM puzzles p",
			ratingCol:   "p.rating",
			idCol:       "p.id",
			boundsTable: "puzzles",
		}, lo, hi, userID, excludeList)
	}
}

func (s *Store) sampleSlice(ctx context.Context, sp sliceSpec, lo, hi int, userID string, excludeList []string) (*Puzzle, error) {
	actualMin, actualMax, ok, err := s.ratingBounds(ctx, sp, lo, hi)
	if err != nil || !ok {
		return nil, err
	}

	pivotRating := actualMin
	if actualMax > actualMin {
		pivotRating += rand.IntN(actualMax - actualMin + 1)
	}
	pivotID := randomPivotID()

	// Forward B-tree seek from (pivotRating, pivotID) up to actualMax.
	p, err := s.seekOne(ctx, sp, true, actualMin, actualMax, pivotRating, pivotID, userID, excludeList)
	if err != nil || p != nil {
		return p, err
	}
	// Wrap backwards from (pivotRating, pivotID) down to actualMin.
	return s.seekOne(ctx, sp, false, actualMin, actualMax, pivotRating, pivotID, userID, excludeList)
}

func (s *Store) ratingBounds(ctx context.Context, sp sliceSpec, lo, hi int) (int, int, bool, error) {
	var minR, maxR sql.NullInt64
	var q string
	var args []any
	if sp.boundsWhere != "" {
		q = `SELECT
			(SELECT rating FROM ` + sp.boundsTable + ` WHERE ` + sp.boundsWhere + `rating >= ? AND rating <= ? ORDER BY rating ASC LIMIT 1),
			(SELECT rating FROM ` + sp.boundsTable + ` WHERE ` + sp.boundsWhere + `rating >= ? AND rating <= ? ORDER BY rating DESC LIMIT 1)`
		args = []any{sp.prefixArg, lo, hi, sp.prefixArg, lo, hi}
	} else {
		q = `SELECT
			(SELECT rating FROM ` + sp.boundsTable + ` WHERE rating >= ? AND rating <= ? ORDER BY rating ASC LIMIT 1),
			(SELECT rating FROM ` + sp.boundsTable + ` WHERE rating >= ? AND rating <= ? ORDER BY rating DESC LIMIT 1)`
		args = []any{lo, hi, lo, hi}
	}
	if err := s.db.Reader.QueryRowContext(ctx, q, args...).Scan(&minR, &maxR); err != nil {
		return 0, 0, false, err
	}
	if !minR.Valid || !maxR.Valid {
		return 0, 0, false, nil
	}
	return int(minR.Int64), int(maxR.Int64), true, nil
}

func (s *Store) seekOne(
	ctx context.Context,
	sp sliceSpec,
	forward bool,
	lo, hi, pivotRating int,
	pivotID, userID string,
	excludeList []string,
) (*Puzzle, error) {
	var b strings.Builder
	args := make([]any, 0, 6+len(excludeList))

	b.WriteString("SELECT p.id, p.fen, p.moves_json, p.rating, p.themes_json ")
	b.WriteString(sp.fromClause)
	b.WriteString(" WHERE ")
	if sp.prefixWhere != "" {
		b.WriteString(sp.prefixWhere)
		args = append(args, sp.prefixArg)
	}

	if forward {
		b.WriteString("(" + sp.ratingCol + ", " + sp.idCol + ") >= (?, ?) AND " + sp.ratingCol + " <= ?")
		args = append(args, pivotRating, pivotID, hi)
	} else {
		b.WriteString(sp.ratingCol + " >= ? AND (" + sp.ratingCol + ", " + sp.idCol + ") < (?, ?)")
		args = append(args, lo, pivotRating, pivotID)
	}

	if userID != "" {
		b.WriteString(" AND NOT EXISTS (SELECT 1 FROM puzzle_attempts pa WHERE pa.user_id = ? AND pa.puzzle_id = " + sp.idCol + ")")
		args = append(args, userID)
	}
	if len(excludeList) > 0 {
		ph := strings.Repeat("?,", len(excludeList))
		b.WriteString(" AND " + sp.idCol + " NOT IN (" + ph[:len(ph)-1] + ")")
		for _, id := range excludeList {
			args = append(args, id)
		}
	}

	if forward {
		b.WriteString(" ORDER BY " + sp.ratingCol + " ASC, " + sp.idCol + " ASC LIMIT 1")
	} else {
		b.WriteString(" ORDER BY " + sp.ratingCol + " DESC, " + sp.idCol + " DESC LIMIT 1")
	}

	var p Puzzle
	var movesRaw, themesRaw string
	err := s.db.Reader.QueryRowContext(ctx, b.String(), args...).Scan(&p.ID, &p.FEN, &movesRaw, &p.Rating, &themesRaw)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	_ = json.Unmarshal([]byte(movesRaw), &p.Moves)
	_ = json.Unmarshal([]byte(themesRaw), &p.Themes)
	return &p, nil
}

const base62Chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"

func randomPivotID() string {
	var buf [5]byte
	for i := range buf {
		buf[i] = base62Chars[rand.IntN(len(base62Chars))]
	}
	return string(buf[:])
}

func sortedKeys(set map[string]struct{}, maxItems int) []string {
	if len(set) == 0 {
		return nil
	}
	out := make([]string, 0, min(len(set), maxItems))
	for k := range set {
		out = append(out, k)
		if len(out) >= maxItems {
			break
		}
	}
	return out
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
