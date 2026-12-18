package opening

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/sophia/tempo-chess/backend/internal/chess"
)

var ErrValidation = errors.New("validation error")

type CustomOpeningInput struct {
	ID    string `json:"id,omitempty"`
	Name  string `json:"name"`
	Side  string `json:"side"` // w | b
	Tint  string `json:"tint"`
	Key   string `json:"key"`
	Lines []struct {
		ID    string `json:"id,omitempty"`
		Name  string `json:"name"`
		Moves string `json:"moves"`
	} `json:"lines"`
}

type ArenaResultInput struct {
	LineID string `json:"lineId"`
	Found  int    `json:"found"`
	Total  int    `json:"total"`
	Clean  bool   `json:"clean"`
}

type ArenaRating struct {
	Value int     `json:"value"`
	RD    float64 `json:"rd"`
	Vol   float64 `json:"vol"`
	Best  int     `json:"best"`
}

// CreateCustomOpening saves a user-created opening repertoire and its lines.
func (s *Store) CreateCustomOpening(ctx context.Context, userID string, in CustomOpeningInput) (*Repertoire, error) {
	name := strings.TrimSpace(in.Name)
	if name == "" || utf8.RuneCountInString(name) > 80 {
		return nil, fmt.Errorf("%w: opening name must be 1..80 characters", ErrValidation)
	}
	if in.Side != "w" && in.Side != "b" {
		return nil, fmt.Errorf("%w: side must be 'w' or 'b'", ErrValidation)
	}
	if len(in.Lines) == 0 || len(in.Lines) > 50 {
		return nil, fmt.Errorf("%w: opening must contain 1..50 lines", ErrValidation)
	}

	repID := strings.TrimSpace(in.ID)
	if repID == "" {
		uid, err := uuid.NewV7()
		if err != nil {
			return nil, err
		}
		repID = "custom-" + uid.String()
	}
	if !strings.HasPrefix(repID, userID+":") {
		repID = userID + ":" + repID
	}

	tint := strings.TrimSpace(in.Tint)
	if tint == "" {
		if in.Side == "w" {
			tint = "var(--card)"
		} else {
			tint = "var(--card-soft)"
		}
	}
	nowStr := time.Now().UTC().Format(time.RFC3339)

	rep := &Repertoire{
		ID:     repID,
		Name:   name,
		Side:   in.Side,
		Tint:   tint,
		Key:    strings.TrimSpace(in.Key),
		Custom: true,
		Lines:  make([]RepLine, 0, len(in.Lines)),
	}

	err := s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO repertoires (id, owner_user_id, name, side, tint, key_moves, is_custom, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
			rep.ID, userID, rep.Name, rep.Side, rep.Tint, rep.Key, nowStr,
		); err != nil {
			return err
		}
		weight := 1.0 / float64(len(in.Lines))
		for i, l := range in.Lines {
			moves := strings.TrimSpace(l.Moves)
			if moves == "" {
				return fmt.Errorf("%w: line %d has empty moves", ErrValidation, i+1)
			}
			lineID := strings.TrimSpace(l.ID)
			if lineID == "" {
				lineID = fmt.Sprintf("%s-%d", rep.ID, i)
			} else if !strings.HasPrefix(lineID, userID+":") {
				lineID = userID + ":" + lineID
			}
			lineName := strings.TrimSpace(l.Name)
			if lineName == "" {
				lineName = fmt.Sprintf("Line %d", i+1)
			}
			if _, err := tx.ExecContext(ctx,
				`INSERT INTO repertoire_lines (id, repertoire_id, name, moves, weight, essential, sort_order)
				 VALUES (?, ?, ?, ?, ?, 1, ?)`,
				lineID, rep.ID, lineName, moves, weight, i,
			); err != nil {
				return err
			}
			rep.Lines = append(rep.Lines, RepLine{
				ID:        lineID,
				Name:      lineName,
				Moves:     moves,
				Weight:    weight,
				Essential: true,
			})
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return rep, nil
}

func (s *Store) DeleteCustomOpening(ctx context.Context, userID, repID string) (bool, error) {
	res, err := s.db.Writer.ExecContext(ctx,
		`DELETE FROM repertoires WHERE id = ? AND owner_user_id = ? AND is_custom = 1`,
		repID, userID,
	)
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// ReviewLine runs FSRS-5 server-side for a repertoire line and persists the updated card.
func (s *Store) ReviewLine(ctx context.Context, userID, lineID string, grade int) (*chess.SRSCard, error) {
	if grade < 1 || grade > 4 {
		return nil, fmt.Errorf("%w: grade must be between 1 and 4", ErrValidation)
	}
	now := time.Now().UTC()
	nowStr := now.Format(time.RFC3339)

	var nextCard chess.SRSCard
	err := s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		// Ensure line exists and is accessible (official or owned by user).
		var exists int
		if err := tx.QueryRowContext(ctx,
			`SELECT 1
			 FROM repertoire_lines rl
			 JOIN repertoires r ON r.id = rl.repertoire_id
			 WHERE rl.id = ? AND (r.owner_user_id IS NULL OR r.owner_user_id = ?)`,
			lineID, userID,
		).Scan(&exists); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return ErrNotFound
			}
			return err
		}

		var tz string
		if err := tx.QueryRowContext(ctx, `SELECT timezone FROM users WHERE id = ?`, userID).Scan(&tz); err != nil {
			tz = "UTC"
		}
		localNow := chess.LocalNow(tz, now)

		var existing *chess.SRSCard
		var c chess.SRSCard
		err := tx.QueryRowContext(ctx,
			`SELECT stability, difficulty, due_date, last_review_date, reps, lapses, last_result
			 FROM srs_cards WHERE user_id = ? AND line_id = ?`,
			userID, lineID,
		).Scan(&c.S, &c.D, &c.Due, &c.Last, &c.Reps, &c.Lapses, &c.LastResult)
		if err == nil {
			existing = &c
		} else if !errors.Is(err, sql.ErrNoRows) {
			return err
		}

		nextCard = chess.ScheduleFSRS(existing, grade, localNow)

		_, err = tx.ExecContext(ctx,
			`INSERT INTO srs_cards (user_id, line_id, stability, difficulty, due_date, last_review_date, reps, lapses, last_result, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT(user_id, line_id) DO UPDATE SET
			   stability=excluded.stability, difficulty=excluded.difficulty, due_date=excluded.due_date,
			   last_review_date=excluded.last_review_date, reps=excluded.reps, lapses=excluded.lapses,
			   last_result=excluded.last_result, updated_at=excluded.updated_at`,
			userID, lineID, nextCard.S, nextCard.D, nextCard.Due, nextCard.Last,
			nextCard.Reps, nextCard.Lapses, nextCard.LastResult, nowStr,
		)
		return err
	})
	if err != nil {
		return nil, err
	}
	return &nextCard, nil
}

// RecordArenaResult updates the user's Glicko-2 Arena rating for a repertoire.
func (s *Store) RecordArenaResult(ctx context.Context, userID, repID string, in ArenaResultInput) (*ArenaRating, error) {
	rep, err := s.GetRepertoire(ctx, repID, userID)
	if err != nil {
		return nil, err
	}

	var targetLine *RepLine
	maxWeight := 0.0
	for i := range rep.Lines {
		if rep.Lines[i].Weight > maxWeight {
			maxWeight = rep.Lines[i].Weight
		}
		if rep.Lines[i].ID == in.LineID {
			targetLine = &rep.Lines[i]
		}
	}
	if targetLine == nil {
		return nil, ErrNotFound
	}
	if maxWeight <= 0 {
		maxWeight = 1.0
	}

	// Compute lineRating matching src/lib/repertoire.ts lineRating().
	moves := strings.Fields(targetLine.Moves)
	myMoves := 0
	for i := range moves {
		if (i%2 == 0) == (rep.Side == "w") {
			myMoves++
		}
	}
	rarity := 1.0 - math.Sqrt(targetLine.Weight/maxWeight)
	lineRating := int(math.Round(700.0 + 30.0*float64(myMoves) + 300.0*rarity))

	score := 1.0
	if !in.Clean {
		denom := in.Total
		if denom < 1 {
			denom = 1
		}
		score = 0.4 * (float64(max(0, in.Found)) / float64(denom))
	}

	now := time.Now().UTC()
	nowStr := now.Format(time.RFC3339)
	var out ArenaRating

	err = s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		cur := chess.RatingState{Value: 950, RD: 350, Vol: 0.06, Best: 950, UpdatedAt: now}
		var updatedRaw string
		err := tx.QueryRowContext(ctx,
			`SELECT value, rd, vol, best, updated_at FROM arena_ratings WHERE user_id = ? AND repertoire_id = ?`,
			userID, repID,
		).Scan(&cur.Value, &cur.RD, &cur.Vol, &cur.Best, &updatedRaw)
		if err == nil {
			if t, err := time.Parse(time.RFC3339, updatedRaw); err == nil {
				cur.UpdatedAt = t
			}
		} else if !errors.Is(err, sql.ErrNoRows) {
			return err
		}

		next := chess.Glicko2(cur, lineRating, chess.ArenaRD, score, now)
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO arena_ratings (user_id, repertoire_id, value, rd, vol, best, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT(user_id, repertoire_id) DO UPDATE SET
			   value=excluded.value, rd=excluded.rd, vol=excluded.vol, best=excluded.best, updated_at=excluded.updated_at`,
			userID, repID, next.Value, next.RD, next.Vol, next.Best, nowStr,
		); err != nil {
			return err
		}
		_, _ = tx.ExecContext(ctx,
			`INSERT INTO rating_history (user_id, kind, scope_id, value, rd, recorded_at) VALUES (?, 'arena', ?, ?, ?, ?)`,
			userID, repID, next.Value, next.RD, nowStr,
		)
		out = ArenaRating{Value: next.Value, RD: next.RD, Vol: next.Vol, Best: next.Best}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &out, nil
}
