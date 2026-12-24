// Package ownpuzzle stores puzzles taken from a player's own games.
// Every query is scoped to the owner: these puzzles never join the shared catalog.
package ownpuzzle

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
	"github.com/sophia/tempo-chess/backend/internal/progress"
)

const (
	maxPerGame = 12
	maxMoves   = 16
	maxListed  = 1000
)

var (
	ErrNotFound   = errors.New("not found")
	ErrValidation = errors.New("validation error")

	uciRe = regexp.MustCompile(`^[a-h][1-8][a-h][1-8][qrbn]?$`)
	fenRe = regexp.MustCompile(`^[pnbrqkPNBRQK1-8/]{15,80} [wb] (-|[KQkq]{1,4}) (-|[a-h][36]) \d{1,3} \d{1,4}$`)
	sanRe = regexp.MustCompile(`^[a-hKQRBNOx1-8=+#-]{2,10}$`)
	// kinds: a chance the player missed, a good move they found, or the checkmate that ended the game.
	kinds = []string{"mistake", "miss", "blunder", "found", "checkmate"}

	themeRe = regexp.MustCompile(`^[a-zA-Z0-9]{1,32}$`)
)

// NewPuzzle is one puzzle found by the client while reviewing a game. Mistake holds its kind (see kinds).
type NewPuzzle struct {
	Ply       int      `json:"ply"`
	FEN       string   `json:"fen"`
	Moves     []string `json:"moves"`
	Themes    []string `json:"themes"`
	Mistake   string   `json:"mistake"`
	PlayedSAN string   `json:"playedSan"`
}

// Puzzle is a stored puzzle plus the owner's progress and the game it came from.
type Puzzle struct {
	NewPuzzle
	ID            string  `json:"id"`
	GameID        string  `json:"gameId"`
	OpponentID    string  `json:"opponentId"`
	OpponentName  string  `json:"opponentName,omitempty"`
	PlayedAt      string  `json:"playedAt"`
	Result        string  `json:"result"`
	EndReason     string  `json:"endReason"`
	Source        string  `json:"source"`
	TimeClass     string  `json:"timeClass,omitempty"`
	Attempts      int     `json:"attempts"`
	Solved        bool    `json:"solved"`
	LastAttemptAt *string `json:"lastAttemptAt,omitempty"`
}

type AttemptResult struct {
	Attempts      int      `json:"attempts"`
	Solved        bool     `json:"solved"`
	LastAttemptAt string   `json:"lastAttemptAt"`
	FreshAwards   []string `json:"freshAwards"`
}

type Store struct {
	db *sqlite.DB
}

func NewStore(db *sqlite.DB) *Store {
	return &Store{db: db}
}

const selectPuzzles = `
	SELECT op.id, op.game_id, op.ply, op.fen, op.moves_json, op.themes_json, op.mistake, op.played_san,
	       op.attempts, op.solved, op.last_attempt_at, g.opponent_id,
	       COALESCE(CASE g.player_color WHEN 'w' THEN g.black_name ELSE g.white_name END, ''), g.played_at,
	       g.result, g.end_reason, g.source, COALESCE(g.time_class, '')
	FROM own_puzzles op
	JOIN games g ON g.id = op.game_id
	WHERE op.user_id = ?`

func (s *Store) query(ctx context.Context, q string, args ...any) ([]Puzzle, error) {
	rows, err := s.db.Reader.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]Puzzle, 0)
	for rows.Next() {
		var p Puzzle
		var movesRaw, themesRaw string
		var last sql.NullString
		if err := rows.Scan(
			&p.ID, &p.GameID, &p.Ply, &p.FEN, &movesRaw, &themesRaw, &p.Mistake, &p.PlayedSAN,
			&p.Attempts, &p.Solved, &last, &p.OpponentID, &p.OpponentName, &p.PlayedAt,
			&p.Result, &p.EndReason, &p.Source, &p.TimeClass,
		); err != nil {
			return nil, err
		}
		if err := json.Unmarshal([]byte(movesRaw), &p.Moves); err != nil {
			return nil, err
		}
		if err := json.Unmarshal([]byte(themesRaw), &p.Themes); err != nil {
			return nil, err
		}
		if last.Valid {
			p.LastAttemptAt = &last.String
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// List returns the owner's puzzles, newest games first.
func (s *Store) List(ctx context.Context, userID string) ([]Puzzle, error) {
	return s.query(ctx, selectPuzzles+` ORDER BY g.played_at DESC, op.game_id, op.ply LIMIT ?`, userID, maxListed)
}

// PendingGames lists reviewed games that have not been searched for puzzles yet.
func (s *Store) PendingGames(ctx context.Context, userID string) ([]string, error) {
	rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT g.id FROM games g
		 JOIN game_reviews gr ON gr.game_id = g.id
		 WHERE g.user_id = ? AND g.puzzles_extracted_at IS NULL
		 ORDER BY g.played_at DESC`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]string, 0)
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	return out, rows.Err()
}

// ForGame returns a game's puzzles and whether the game has been searched already.
func (s *Store) ForGame(ctx context.Context, userID, gameID string) ([]Puzzle, bool, error) {
	var extracted bool
	err := s.db.Reader.QueryRowContext(ctx,
		`SELECT puzzles_extracted_at IS NOT NULL FROM games WHERE id = ? AND user_id = ?`, gameID, userID,
	).Scan(&extracted)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, false, ErrNotFound
	}
	if err != nil {
		return nil, false, err
	}
	list, err := s.query(ctx, selectPuzzles+` AND op.game_id = ? ORDER BY op.ply`, userID, gameID)
	return list, extracted, err
}

// SaveForGame stores the puzzles found in a game and marks it as searched.
// Saving again keeps existing puzzles and the progress made on them.
func (s *Store) SaveForGame(ctx context.Context, userID, gameID string, list []NewPuzzle) error {
	if len(list) > maxPerGame {
		return fmt.Errorf("%w: at most %d puzzles per game", ErrValidation, maxPerGame)
	}
	for _, p := range list {
		if err := validate(p); err != nil {
			return err
		}
	}
	now := time.Now().UTC().Format(time.RFC3339)

	return s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		res, err := tx.ExecContext(ctx,
			`UPDATE games SET puzzles_extracted_at = ? WHERE id = ? AND user_id = ?`, now, gameID, userID)
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			return ErrNotFound
		}
		for _, p := range list {
			id, err := uuid.NewV7()
			if err != nil {
				return err
			}
			moves, err := json.Marshal(p.Moves)
			if err != nil {
				return err
			}
			if p.Themes == nil {
				p.Themes = []string{}
			}
			themes, err := json.Marshal(p.Themes)
			if err != nil {
				return err
			}
			if _, err := tx.ExecContext(ctx,
				`INSERT INTO own_puzzles (id, user_id, game_id, ply, fen, moves_json, themes_json, mistake, played_san, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
				 ON CONFLICT (user_id, game_id, ply) DO NOTHING`,
				id.String(), userID, gameID, p.Ply, p.FEN, string(moves), string(themes), p.Mistake, p.PlayedSAN, now,
			); err != nil {
				return err
			}
		}
		return nil
	})
}

// Delete removes one puzzle. Its game stays marked as searched, so the puzzle does not come back.
func (s *Store) Delete(ctx context.Context, userID, id string) error {
	return s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		res, err := tx.ExecContext(ctx, `DELETE FROM own_puzzles WHERE id = ? AND user_id = ?`, id, userID)
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			return ErrNotFound
		}
		return nil
	})
}

// RecordAttempt saves the result. It is practice: no rating and no points, but a solve counts for the streak.
func (s *Store) RecordAttempt(ctx context.Context, userID, id string, solved, usedHint bool) (*AttemptResult, error) {
	now := time.Now().UTC()
	out := AttemptResult{Solved: solved && !usedHint, LastAttemptAt: now.Format(time.RFC3339), FreshAwards: []string{}}

	err := s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		err := tx.QueryRowContext(ctx,
			`UPDATE own_puzzles SET attempts = attempts + 1, solved = ?, last_attempt_at = ?
			 WHERE id = ? AND user_id = ? RETURNING attempts`,
			out.Solved, out.LastAttemptAt, id, userID,
		).Scan(&out.Attempts)
		if errors.Is(err, sql.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil || !solved {
			return err
		}
		if _, err := progress.BumpActivityAndStreak(ctx, tx, userID, "puzzles", now); err != nil {
			return err
		}
		fresh, err := progress.CheckAndGrantAwards(ctx, tx, userID, now)
		if len(fresh) > 0 {
			out.FreshAwards = fresh
		}
		return err
	})
	if err != nil {
		return nil, err
	}
	return &out, nil
}

func validate(p NewPuzzle) error {
	switch {
	case p.Ply < 1 || p.Ply > 1000:
		return fmt.Errorf("%w: invalid ply", ErrValidation)
	case !fenRe.MatchString(p.FEN):
		return fmt.Errorf("%w: invalid fen", ErrValidation)
	// The opponent's move, then the solution: it always ends on the player's move.
	case len(p.Moves) < 2 || len(p.Moves) > maxMoves || len(p.Moves)%2 != 0:
		return fmt.Errorf("%w: invalid number of moves", ErrValidation)
	case slices.ContainsFunc(p.Moves, func(m string) bool { return !uciRe.MatchString(m) }):
		return fmt.Errorf("%w: invalid move", ErrValidation)
	case len(p.Themes) > 8 || slices.ContainsFunc(p.Themes, func(t string) bool { return !themeRe.MatchString(t) }):
		return fmt.Errorf("%w: invalid themes", ErrValidation)
	case !slices.Contains(kinds, p.Mistake):
		return fmt.Errorf("%w: invalid puzzle kind", ErrValidation)
	case !sanRe.MatchString(p.PlayedSAN):
		return fmt.Errorf("%w: invalid playedSan", ErrValidation)
	}
	return nil
}
