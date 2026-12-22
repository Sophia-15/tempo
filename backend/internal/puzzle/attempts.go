package puzzle

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"sort"
	"time"

	"github.com/google/uuid"

	"github.com/sophia/tempo-chess/backend/internal/chess"
	"github.com/sophia/tempo-chess/backend/internal/progress"
)

var ErrValidation = errors.New("validation error")

type AttemptInput struct {
	Mode          string `json:"mode"` // rated | daily | rush | custom | opening
	Solved        bool   `json:"solved"`
	UsedHint      bool   `json:"usedHint"`
	Missed        bool   `json:"missed"`
	HintAfterMiss bool   `json:"hintAfterMiss"`
	Seconds       int    `json:"seconds"`
	CorrectMoves  int    `json:"correctMoves"`
}

type AttemptRecord struct {
	ID          int64    `json:"id"`
	PuzzleID    string   `json:"puzzleId"`
	Mode        string   `json:"mode"`
	Solved      bool     `json:"solved"`
	UsedHint    bool     `json:"usedHint"`
	Seconds     int      `json:"seconds"`
	RatingDelta int      `json:"ratingDelta"`
	Points      int      `json:"points"`
	At          string   `json:"at"`
	Themes      []string `json:"themes"`
	Rating      int      `json:"rating"`
}

type AttemptResult struct {
	Attempt      AttemptRecord     `json:"attempt"`
	RatingDelta  int               `json:"ratingDelta"`
	PuzzleValue  int               `json:"puzzleValue"`
	PuzzleRD     float64           `json:"puzzleRd"`
	PuzzleVol    float64           `json:"puzzleVol"`
	PuzzleBest   int               `json:"puzzleBest"`
	HardestBest  *int              `json:"hardestBest,omitempty"`
	PuzzlePoints int               `json:"puzzlePoints"`
	Points       int               `json:"points"`
	Parts        []chess.PointPart `json:"parts"`
	FreshAwards  []string          `json:"freshAwards"`
}

type ThemeStat struct {
	Theme  string `json:"theme"`
	Solved int    `json:"solved"`
	N      int    `json:"n"`
	Pct    int    `json:"pct"`
}

// RecordAttempt validates the puzzle against the catalog, computes Glicko-2 + XP + streak + awards atomically.
func (s *Store) RecordAttempt(ctx context.Context, userID, puzzleID string, in AttemptInput) (*AttemptResult, error) {
	switch in.Mode {
	case "rated", "daily", "rush", "custom", "opening":
	default:
		return nil, fmt.Errorf("%w: invalid puzzle mode", ErrValidation)
	}
	// A first hint taken before a mistake makes the whole attempt practice.
	ratedMiss := in.UsedHint && in.HintAfterMiss && in.Missed && !in.Solved
	if in.Mode == "rated" && in.UsedHint && !ratedMiss {
		in.Mode = "custom"
	}
	if in.Seconds < 0 {
		in.Seconds = 0
	}
	if in.Seconds > 3600 {
		in.Seconds = 3600
	}

	now := time.Now().UTC()
	nowStr := now.Format(time.RFC3339)

	var out AttemptResult
	err := s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		var movesRaw, themesRaw string
		var puzRating int
		if err := tx.QueryRowContext(ctx,
			`SELECT moves_json, rating, themes_json FROM puzzles WHERE id = ?`, puzzleID,
		).Scan(&movesRaw, &puzRating, &themesRaw); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return ErrNotFound
			}
			return err
		}
		var moves, themes []string
		_ = json.Unmarshal([]byte(movesRaw), &moves)
		_ = json.Unmarshal([]byte(themesRaw), &themes)

		var tz string
		if err := tx.QueryRowContext(ctx, `SELECT timezone FROM users WHERE id = ?`, userID).Scan(&tz); err != nil {
			tz = "UTC"
		}
		localNow := chess.LocalNow(tz, now)
		todayPrefix := chess.DayKey(localNow)

		var puz chess.RatingState
		var puzUpdatedRaw string
		var puzzlePoints int
		var hardest sql.NullInt64
		var difficulty string

		if err := tx.QueryRowContext(ctx,
			`SELECT pp.puzzle_rating, pp.puzzle_rd, pp.puzzle_vol, pp.puzzle_best, pp.puzzle_updated_at,
			        pp.puzzle_points, pp.puzzle_hardest_solved, up.difficulty
			 FROM player_profiles pp
			 JOIN user_preferences up ON up.user_id = pp.user_id
			 WHERE pp.user_id = ?`,
			userID,
		).Scan(&puz.Value, &puz.RD, &puz.Vol, &puz.Best, &puzUpdatedRaw, &puzzlePoints, &hardest, &difficulty); err != nil {
			return err
		}
		if parsed, err := time.Parse(time.RFC3339, puzUpdatedRaw); err == nil {
			puz.UpdatedAt = parsed
		}

		// Compute solvedToday, totalSolved, and consecutive clean streak (inARow).
		var solvedToday, totalSolved int
		_ = tx.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM puzzle_attempts WHERE user_id = ? AND solved = 1 AND substr(created_at, 1, 10) = ?`,
			userID, todayPrefix,
		).Scan(&solvedToday)
		_ = tx.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM puzzle_attempts WHERE user_id = ? AND solved = 1`,
			userID,
		).Scan(&totalSolved)
		if in.Solved {
			solvedToday++
			totalSolved++
		}

		inARow := 0
		if in.Solved {
			inARow = 1
			prevRows, err := tx.QueryContext(ctx,
				`SELECT solved, used_hint FROM puzzle_attempts WHERE user_id = ? ORDER BY id DESC LIMIT 10`,
				userID,
			)
			if err == nil {
				for prevRows.Next() {
					var sFlag, hFlag int
					if prevRows.Scan(&sFlag, &hFlag) == nil && sFlag == 1 && hFlag == 0 {
						inARow++
					} else {
						break
					}
				}
				prevRows.Close()
			}
		}

		newHardest := in.Solved && !in.UsedHint && hardest.Valid && puzRating > int(hardest.Int64)
		raisesBest := in.Solved && !in.UsedHint && (!hardest.Valid || puzRating > int(hardest.Int64))

		diff := "standard"
		if in.Mode == "rated" {
			diff = difficulty
		}
		tierPos := chess.ComputeTierPosition(puzzlePoints)
		pts, parts := chess.ComputePuzzlePoints(chess.PointsInput{
			Difficulty:   diff,
			Tier:         tierPos.Tier,
			Solved:       in.Solved,
			UsedHint:     in.UsedHint,
			CorrectMoves: in.CorrectMoves,
			SolvedToday:  solvedToday,
			InARow:       inARow,
			NewHardest:   newHardest,
			TotalSolved:  totalSolved,
			Seconds:      in.Seconds,
		})

		ratingDelta := 0
		if in.Mode == "rated" {
			puzUpdatedRaw = nowStr
			before := puz.Value
			if ratedMiss {
				puz = chess.Glicko2(puz, puzRating, chess.PuzzleRD, 0, now)
			} else {
				puz = chess.RatePuzzle(puz, puzRating, len(moves), in.Solved, in.UsedHint, in.Seconds, in.CorrectMoves, now)
			}
			ratingDelta = puz.Value - before
			if _, err := tx.ExecContext(ctx,
				`INSERT INTO rating_history (user_id, kind, scope_id, value, rd, recorded_at) VALUES (?, 'puzzle', '', ?, ?, ?)`,
				userID, puz.Value, puz.RD, nowStr,
			); err != nil {
				return err
			}
		}

		puzzlePoints += pts
		var newHardestVal any
		var hardestPtr *int
		if raisesBest {
			newHardestVal = puzRating
			v := puzRating
			hardestPtr = &v
		} else if hardest.Valid {
			newHardestVal = int(hardest.Int64)
			v := int(hardest.Int64)
			hardestPtr = &v
		}

		if _, err := tx.ExecContext(ctx,
			`UPDATE player_profiles
			 SET puzzle_rating = ?, puzzle_rd = ?, puzzle_vol = ?, puzzle_best = ?, puzzle_updated_at = ?,
			     puzzle_points = ?, puzzle_hardest_solved = ?, updated_at = ?
			 WHERE user_id = ?`,
			puz.Value, puz.RD, puz.Vol, puz.Best, puzUpdatedRaw, puzzlePoints, newHardestVal, nowStr, userID,
		); err != nil {
			return err
		}

		storedMode := in.Mode
		if storedMode == "opening" {
			storedMode = "custom"
		}
		res, err := tx.ExecContext(ctx,
			`INSERT INTO puzzle_attempts (
				user_id, puzzle_id, mode, solved, used_hint, missed, seconds, correct_moves,
				rating_delta, points, puzzle_rating, themes_json, created_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			userID, puzzleID, storedMode, boolInt(in.Solved), boolInt(in.UsedHint), boolInt(in.Missed),
			in.Seconds, in.CorrectMoves, ratingDelta, pts, puzRating, themesRaw, nowStr,
		)
		if err != nil {
			return err
		}
		attemptID, _ := res.LastInsertId()

		cleanSolved := boolInt(in.Solved && !in.UsedHint)
		seenTheme := map[string]struct{}{}
		for _, th := range themes {
			if _, dup := seenTheme[th]; dup {
				continue
			}
			seenTheme[th] = struct{}{}
			_, _ = tx.ExecContext(ctx,
				`INSERT OR IGNORE INTO puzzle_attempt_themes (user_id, theme, attempt_id, clean_solved) VALUES (?, ?, ?, ?)`,
				userID, th, attemptID, cleanSolved,
			)
		}

		if in.Solved {
			if _, err := progress.BumpActivityAndStreak(ctx, tx, userID, "puzzles", now); err != nil {
				return err
			}
		}
		fresh, err := progress.CheckAndGrantAwards(ctx, tx, userID, now)
		if err != nil {
			return err
		}

		out = AttemptResult{
			Attempt: AttemptRecord{
				ID:          attemptID,
				PuzzleID:    puzzleID,
				Mode:        storedMode,
				Solved:      in.Solved,
				UsedHint:    in.UsedHint,
				Seconds:     in.Seconds,
				RatingDelta: ratingDelta,
				Points:      pts,
				At:          nowStr,
				Themes:      themes,
				Rating:      puzRating,
			},
			RatingDelta:  ratingDelta,
			PuzzleValue:  puz.Value,
			PuzzleRD:     puz.RD,
			PuzzleVol:    puz.Vol,
			PuzzleBest:   puz.Best,
			HardestBest:  hardestPtr,
			PuzzlePoints: puzzlePoints,
			Points:       pts,
			Parts:        parts,
			FreshAwards:  fresh,
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &out, nil
}

// StartRushSession creates a tracked Puzzle Rush session and returns the initial batch of puzzles.
func (s *Store) StartRushSession(ctx context.Context, userID, config string) (string, []Puzzle, error) {
	if config != "3" && config != "5" && config != "survival" {
		return "", nil, fmt.Errorf("%w: rush config must be 3, 5, or survival", ErrValidation)
	}
	id, err := uuid.NewV7()
	if err != nil {
		return "", nil, err
	}
	nowStr := time.Now().UTC().Format(time.RFC3339)
	if _, err := s.db.Writer.ExecContext(ctx,
		`INSERT INTO rush_sessions (id, user_id, config, started_at) VALUES (?, ?, ?, ?)`,
		id.String(), userID, config, nowStr,
	); err != nil {
		return "", nil, err
	}
	batch, err := s.RushBatch(ctx, 0, 15, nil)
	if err != nil {
		return "", nil, err
	}
	return id.String(), batch, nil
}

// FinishRushSession closes a rush session and updates rush_best_json if score beats the record.
func (s *Store) FinishRushSession(ctx context.Context, userID, sessionID string, score, misses int) (map[string]int, error) {
	if score < 0 || score > 500 || misses < 0 || misses > 3 {
		return nil, fmt.Errorf("%w: invalid rush score or misses", ErrValidation)
	}
	nowStr := time.Now().UTC().Format(time.RFC3339)
	var rushBest map[string]int

	err := s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		var cfg string
		if err := tx.QueryRowContext(ctx,
			`SELECT config FROM rush_sessions WHERE id = ? AND user_id = ?`,
			sessionID, userID,
		).Scan(&cfg); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return ErrNotFound
			}
			return err
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE rush_sessions SET score = ?, misses = ?, finished_at = ? WHERE id = ?`,
			score, misses, nowStr, sessionID,
		); err != nil {
			return err
		}

		var rawBest string
		if err := tx.QueryRowContext(ctx, `SELECT rush_best_json FROM player_profiles WHERE user_id = ?`, userID).Scan(&rawBest); err != nil {
			return err
		}
		rushBest = map[string]int{}
		_ = json.Unmarshal([]byte(rawBest), &rushBest)
		if score > rushBest[cfg] {
			rushBest[cfg] = score
			b, _ := json.Marshal(rushBest)
			_, err := tx.ExecContext(ctx,
				`UPDATE player_profiles SET rush_best_json = ?, updated_at = ? WHERE user_id = ?`,
				string(b), nowStr, userID,
			)
			return err
		}
		return nil
	})
	return rushBest, err
}

// ThemeStats aggregates solve rates per theme in <1ms using puzzle_attempt_themes WITHOUT ROWID.
func (s *Store) ThemeStats(ctx context.Context, userID string, minAttempts int) ([]ThemeStat, error) {
	if minAttempts <= 0 {
		minAttempts = 4
	}
	rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT theme, SUM(clean_solved), COUNT(*)
		 FROM puzzle_attempt_themes
		 WHERE user_id = ?
		 GROUP BY theme
		 HAVING COUNT(*) >= ?`,
		userID, minAttempts,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]ThemeStat, 0)
	for rows.Next() {
		var st ThemeStat
		if err := rows.Scan(&st.Theme, &st.Solved, &st.N); err != nil {
			return nil, err
		}
		st.Pct = int(math.Round(float64(st.Solved) / float64(st.N) * 100.0))
		out = append(out, st)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Pct == out[j].Pct {
			return out[i].Theme < out[j].Theme
		}
		return out[i].Pct < out[j].Pct
	})
	return out, nil
}

func boolInt(b bool) int {
	if b {
		return 1
	}
	return 0
}
