package game

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/sophia/tempo-chess/backend/internal/chess"
	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
	"github.com/sophia/tempo-chess/backend/internal/progress"
)

var (
	ErrNotFound   = errors.New("game not found")
	ErrValidation = errors.New("validation error")
)

type Store struct {
	db *sqlite.DB
}

func NewStore(db *sqlite.DB) *Store {
	return &Store{db: db}
}

// Create records a Tempo game, updates Glicko-2 (when normal start), activity, streak, and awards atomically.
func (s *Store) Create(ctx context.Context, userID string, g Game) (*CreateResult, error) {
	if err := validateGame(&g); err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	nowStr := now.Format(time.RFC3339)

	if g.ID == "" {
		uid, err := uuid.NewV7()
		if err != nil {
			return nil, err
		}
		g.ID = uid.String()
	}
	if g.PlayedAt == "" {
		g.PlayedAt = nowStr
	}

	var res CreateResult

	err := s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		var rapid chess.RatingState
		var rapidUpdatedRaw string
		if err := tx.QueryRowContext(ctx,
			`SELECT rapid_rating, rapid_rd, rapid_vol, rapid_best, rapid_updated_at
			 FROM player_profiles WHERE user_id = ?`,
			userID,
		).Scan(&rapid.Value, &rapid.RD, &rapid.Vol, &rapid.Best, &rapidUpdatedRaw); err != nil {
			return err
		}
		if parsed, err := time.Parse(time.RFC3339, rapidUpdatedRaw); err == nil {
			rapid.UpdatedAt = parsed
		}

		// Rated: games against a character from the normal starting position.
		if g.StartFen == "" && g.Imported == nil {
			oppRating := chess.CharacterRatings[g.OpponentID]
			if oppRating == 0 {
				oppRating = 800
			}
			score := 0.0
			if g.Result == "1/2-1/2" {
				score = 0.5
			} else if (g.Result == "1-0") == (g.PlayerColor == "w") {
				score = 1.0
			}
			before := rapid.Value
			next := chess.Glicko2(rapid, oppRating, chess.BotRD, score, now)
			delta := next.Value - before
			g.RatingAfter = &next.Value
			g.RatingDelta = &delta
			if g.PlayerRating == nil {
				g.PlayerRating = &before
			}
			if g.OpponentRating == nil {
				g.OpponentRating = &oppRating
			}
			rapid = next

			if _, err := tx.ExecContext(ctx,
				`UPDATE player_profiles
				 SET rapid_rating = ?, rapid_rd = ?, rapid_vol = ?, rapid_best = ?, rapid_updated_at = ?, updated_at = ?
				 WHERE user_id = ?`,
				rapid.Value, rapid.RD, rapid.Vol, rapid.Best, nowStr, nowStr, userID,
			); err != nil {
				return err
			}
			if _, err := tx.ExecContext(ctx,
				`INSERT INTO rating_history (user_id, kind, scope_id, value, rd, recorded_at)
				 VALUES (?, 'rapid', '', ?, ?, ?)`,
				userID, rapid.Value, rapid.RD, nowStr,
			); err != nil {
				return err
			}
		}

		var ecoCode, openingName any
		if g.Opening != nil {
			ecoCode = nullStr(g.Opening.ECO)
			openingName = nullStr(g.Opening.Name)
		}
		var tc any
		if g.TimeControl != nil && *g.TimeControl != "" {
			tc = *g.TimeControl
		}

		if _, err := tx.ExecContext(ctx,
			`INSERT INTO games (
				id, user_id, source, opponent_id, player_color, time_control, rated,
				pgn, start_fen, result, end_reason, eco_code, opening_name,
				player_rating, opponent_rating, rating_after, rating_delta, played_at, created_at
			) VALUES (?, ?, 'tempo', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			g.ID, userID, g.OpponentID, g.PlayerColor, tc, boolInt(g.StartFen == ""),
			g.PGN, nullStr(g.StartFen), g.Result, g.EndReason, ecoCode, openingName,
			g.PlayerRating, g.OpponentRating, g.RatingAfter, g.RatingDelta, g.PlayedAt, nowStr,
		); err != nil {
			return err
		}

		if _, err := progress.BumpActivityAndStreak(ctx, tx, userID, "games", now); err != nil {
			return err
		}
		fresh, err := progress.CheckAndGrantAwards(ctx, tx, userID, now)
		if err != nil {
			return err
		}

		res = CreateResult{
			Game:        g,
			RapidValue:  rapid.Value,
			RapidRD:     rapid.RD,
			RapidVol:    rapid.Vol,
			RapidBest:   rapid.Best,
			FreshAwards: fresh,
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &res, nil
}

// ImportBatch inserts external PGN/Chess.com games idempotently without changing ratings/streaks.
func (s *Store) ImportBatch(ctx context.Context, userID string, games []Game) (added int, skipped int, err error) {
	if len(games) > 500 {
		return 0, 0, fmt.Errorf("%w: at most 500 games per batch", ErrValidation)
	}
	nowStr := time.Now().UTC().Format(time.RFC3339)

	err = s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		for _, g := range games {
			if err := validateGame(&g); err != nil {
				skipped++
				continue
			}
			if g.ID == "" {
				uid, _ := uuid.NewV7()
				g.ID = uid.String()
			}
			if g.PlayedAt == "" {
				g.PlayedAt = nowStr
			}
			source := "pgn"
			rated := 0
			var whiteName, blackName, site, extID, extURL, timeClass any
			var whiteElo, blackElo any
			if g.Imported != nil {
				if g.Imported.Source == "chesscom" {
					source = "chesscom"
				} else if g.Imported.Source == "lichess" {
					source = "lichess"
				}
				if g.Imported.Rated != nil && *g.Imported.Rated {
					rated = 1
				}
				whiteName = nullStr(g.Imported.White)
				blackName = nullStr(g.Imported.Black)
				whiteElo = g.Imported.WhiteElo
				blackElo = g.Imported.BlackElo
				site = nullStr(g.Imported.Site)
				extID = nullStr(g.Imported.ExternalID)
				extURL = nullStr(g.Imported.ExternalURL)
				timeClass = nullStr(g.Imported.TimeClass)
			}
			var ecoCode, openingName any
			if g.Opening != nil {
				ecoCode = nullStr(g.Opening.ECO)
				openingName = nullStr(g.Opening.Name)
			}
			var tc any
			if g.TimeControl != nil && *g.TimeControl != "" {
				tc = *g.TimeControl
			}

			r, err := tx.ExecContext(ctx,
				`INSERT OR IGNORE INTO games (
					id, user_id, source, opponent_id, player_color, time_control, time_class, rated,
					pgn, start_fen, result, end_reason, eco_code, opening_name,
					white_name, black_name, white_elo, black_elo, site, external_id, external_url,
					played_at, created_at
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				g.ID, userID, source, g.OpponentID, g.PlayerColor, tc, timeClass, rated,
				g.PGN, nullStr(g.StartFen), g.Result, g.EndReason, ecoCode, openingName,
				whiteName, blackName, whiteElo, blackElo, site, extID, extURL,
				g.PlayedAt, nowStr,
			)
			if err != nil {
				return err
			}
			if n, _ := r.RowsAffected(); n > 0 {
				added++
			} else {
				skipped++
			}
		}
		return nil
	})
	return added, skipped, err
}

// List returns cursor-paginated games with review summaries (omitting heavy moves_json).
func (s *Store) List(ctx context.Context, userID string, f ListFilters) ([]Game, string, error) {
	limit := f.Limit
	if limit <= 0 || limit > 100 {
		limit = 50
	}

	var where []string
	var args []any
	where = append(where, "g.user_id = ?")
	args = append(args, userID)

	if f.Source == "tempo" || f.Source == "chesscom" || f.Source == "pgn" || f.Source == "lichess" {
		where = append(where, "g.source = ?")
		args = append(args, f.Source)
	}
	if f.TimeClass != "" {
		where = append(where, "(g.time_class = ? OR g.time_control = ?)")
		args = append(args, f.TimeClass, f.TimeClass)
	}
	if f.Color == "w" || f.Color == "b" {
		where = append(where, "g.player_color = ?")
		args = append(args, f.Color)
	}
	switch f.Outcome {
	case "win":
		where = append(where, "((g.result = '1-0' AND g.player_color = 'w') OR (g.result = '0-1' AND g.player_color = 'b'))")
	case "loss":
		where = append(where, "((g.result = '0-1' AND g.player_color = 'w') OR (g.result = '1-0' AND g.player_color = 'b'))")
	case "draw":
		where = append(where, "g.result = '1/2-1/2'")
	case "unfinished":
		where = append(where, "g.result = '*'")
	}
	if f.Cursor != "" {
		if cPlayed, cID, ok := strings.Cut(f.Cursor, "|"); ok {
			where = append(where, "(g.played_at < ? OR (g.played_at = ? AND g.id < ?))")
			args = append(args, cPlayed, cPlayed, cID)
		}
	}

	args = append(args, limit+1)
	query := `SELECT g.id, g.source, g.opponent_id, g.player_color, g.time_control, g.time_class, g.rated,
		g.pgn, g.start_fen, g.result, g.end_reason, g.eco_code, g.opening_name,
		g.player_rating, g.opponent_rating, g.rating_after, g.rating_delta,
		g.white_name, g.black_name, g.white_elo, g.black_elo, g.site, g.external_id, g.external_url, g.played_at,
		gr.accuracy_white, gr.accuracy_black, gr.brilliant_w, gr.brilliant_b, gr.great_w, gr.great_b, gr.blunder_w, gr.blunder_b
	FROM games g
	LEFT JOIN game_reviews gr ON gr.game_id = g.id
	WHERE ` + strings.Join(where, " AND ") + `
	ORDER BY g.played_at DESC, g.id DESC
	LIMIT ?`

	rows, err := s.db.Reader.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, "", err
	}
	defer rows.Close()

	out := make([]Game, 0, limit)
	for rows.Next() {
		g, err := scanGameRow(rows, false)
		if err != nil {
			return nil, "", err
		}
		out = append(out, g)
	}
	if err := rows.Err(); err != nil {
		return nil, "", err
	}

	var nextCursor string
	if len(out) > limit {
		out = out[:limit]
		last := out[len(out)-1]
		nextCursor = last.PlayedAt + "|" + last.ID
	}
	return out, nextCursor, nil
}

// GetByID returns a single game owned by userID including full review moves if present.
func (s *Store) GetByID(ctx context.Context, userID, gameID string) (*Game, error) {
	rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT g.id, g.source, g.opponent_id, g.player_color, g.time_control, g.time_class, g.rated,
			g.pgn, g.start_fen, g.result, g.end_reason, g.eco_code, g.opening_name,
			g.player_rating, g.opponent_rating, g.rating_after, g.rating_delta,
			g.white_name, g.black_name, g.white_elo, g.black_elo, g.site, g.external_id, g.external_url, g.played_at,
			gr.accuracy_white, gr.accuracy_black, gr.brilliant_w, gr.brilliant_b, gr.great_w, gr.great_b, gr.blunder_w, gr.blunder_b,
			gr.engine, gr.target_depth, gr.moves_json
		 FROM games g
		 LEFT JOIN game_reviews gr ON gr.game_id = g.id
		 WHERE g.user_id = ? AND g.id = ?`,
		userID, gameID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	if !rows.Next() {
		return nil, ErrNotFound
	}
	g, err := scanGameRow(rows, true)
	if err != nil {
		return nil, err
	}
	return &g, nil
}

// SaveReview persists a completed game review, precomputes brilliant/great/blunder counts, and checks awards.
func (s *Store) SaveReview(ctx context.Context, userID, gameID string, rev Review) ([]string, error) {
	if len(rev.Moves) == 0 || len(rev.Moves) > 1000 {
		return nil, fmt.Errorf("%w: review must contain between 1 and 1000 moves", ErrValidation)
	}
	movesJSON, err := json.Marshal(rev.Moves)
	if err != nil {
		return nil, err
	}

	now := time.Now().UTC()
	nowStr := now.Format(time.RFC3339)
	var fresh []string

	err = s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		var startFen sql.NullString
		if err := tx.QueryRowContext(ctx,
			`SELECT start_fen FROM games WHERE id = ? AND user_id = ?`,
			gameID, userID,
		).Scan(&startFen); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return ErrNotFound
			}
			return err
		}

		startsBlack := false
		if startFen.Valid {
			parts := strings.Fields(startFen.String)
			startsBlack = len(parts) >= 2 && parts[1] == "b"
		}

		var brW, brB, grW, grB, blW, blB int
		for i, m := range rev.Moves {
			isWhite := (i%2 == 0) != startsBlack
			switch m.Rating {
			case "brilliant":
				if isWhite {
					brW++
				} else {
					brB++
				}
			case "great":
				if isWhite {
					grW++
				} else {
					grB++
				}
			case "blunder":
				if isWhite {
					blW++
				} else {
					blB++
				}
			}
		}

		if _, err := tx.ExecContext(ctx,
			`INSERT INTO game_reviews (
				game_id, engine, target_depth, accuracy_white, accuracy_black,
				brilliant_w, brilliant_b, great_w, great_b, blunder_w, blunder_b, moves_json, created_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(game_id) DO UPDATE SET
				engine=excluded.engine, target_depth=excluded.target_depth,
				accuracy_white=excluded.accuracy_white, accuracy_black=excluded.accuracy_black,
				brilliant_w=excluded.brilliant_w, brilliant_b=excluded.brilliant_b,
				great_w=excluded.great_w, great_b=excluded.great_b,
				blunder_w=excluded.blunder_w, blunder_b=excluded.blunder_b,
				moves_json=excluded.moves_json`,
			gameID, rev.Engine, rev.TargetDepth, rev.Accuracy.W, rev.Accuracy.B,
			brW, brB, grW, grB, blW, blB, string(movesJSON), nowStr,
		); err != nil {
			return err
		}

		fresh, err = progress.CheckAndGrantAwards(ctx, tx, userID, now)
		return err
	})
	return fresh, err
}

func (s *Store) Delete(ctx context.Context, userID, gameID string) (bool, error) {
	res, err := s.db.Writer.ExecContext(ctx, `DELETE FROM games WHERE id = ? AND user_id = ?`, gameID, userID)
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

func scanGameRow(rows *sql.Rows, withFullReview bool) (Game, error) {
	var g Game
	var source string
	var tc, timeClass, startFen, ecoCode, openingName sql.NullString
	var whiteName, blackName, site, extID, extURL sql.NullString
	var playerRating, oppRating, ratingAfter, ratingDelta, whiteElo, blackElo sql.NullInt64
	var rated int
	var accW, accB sql.NullFloat64
	var brW, brB, grW, grB, blW, blB sql.NullInt64
	var engine, movesRaw sql.NullString
	var targetDepth sql.NullInt64

	dest := []any{
		&g.ID, &source, &g.OpponentID, &g.PlayerColor, &tc, &timeClass, &rated,
		&g.PGN, &startFen, &g.Result, &g.EndReason, &ecoCode, &openingName,
		&playerRating, &oppRating, &ratingAfter, &ratingDelta,
		&whiteName, &blackName, &whiteElo, &blackElo, &site, &extID, &extURL, &g.PlayedAt,
		&accW, &accB, &brW, &brB, &grW, &grB, &blW, &blB,
	}
	if withFullReview {
		dest = append(dest, &engine, &targetDepth, &movesRaw)
	}
	if err := rows.Scan(dest...); err != nil {
		return g, err
	}
	if tc.Valid {
		v := tc.String
		g.TimeControl = &v
	}
	if startFen.Valid {
		g.StartFen = startFen.String
	}
	if ecoCode.Valid || openingName.Valid {
		g.Opening = &OpeningTag{ECO: ecoCode.String, Name: openingName.String}
	}
	g.PlayerRating = nullIntPtr(playerRating)
	g.OpponentRating = nullIntPtr(oppRating)
	g.RatingAfter = nullIntPtr(ratingAfter)
	g.RatingDelta = nullIntPtr(ratingDelta)

	if source != "tempo" {
		rBool := rated == 1
		g.Imported = &ImportedMeta{
			White:       whiteName.String,
			Black:       blackName.String,
			WhiteElo:    nullIntPtr(whiteElo),
			BlackElo:    nullIntPtr(blackElo),
			Site:        site.String,
			Source:      source,
			ExternalID:  extID.String,
			ExternalURL: extURL.String,
			TimeClass:   timeClass.String,
			Rated:       &rBool,
		}
	}
	if accW.Valid && accB.Valid {
		g.ReviewSummary = &ReviewSummary{
			Accuracy:   ReviewAccuracy{W: accW.Float64, B: accB.Float64},
			BrilliantW: int(brW.Int64),
			BrilliantB: int(brB.Int64),
			GreatW:     int(grW.Int64),
			GreatB:     int(grB.Int64),
			BlunderW:   int(blW.Int64),
			BlunderB:   int(blB.Int64),
		}
		if withFullReview && movesRaw.Valid {
			var moves []ReviewMove
			_ = json.Unmarshal([]byte(movesRaw.String), &moves)
			g.Review = &Review{
				Engine:      engine.String,
				TargetDepth: int(targetDepth.Int64),
				Accuracy:    ReviewAccuracy{W: accW.Float64, B: accB.Float64},
				Moves:       moves,
			}
		}
	}
	return g, nil
}

func validateGame(g *Game) error {
	if g.PlayerColor != "w" && g.PlayerColor != "b" {
		return fmt.Errorf("%w: playerColor must be 'w' or 'b'", ErrValidation)
	}
	if g.PGN == "" || len(g.PGN) > 65536 {
		return fmt.Errorf("%w: pgn is required and must be <= 64KB", ErrValidation)
	}
	switch g.Result {
	case "1-0", "0-1", "1/2-1/2", "*":
	default:
		return fmt.Errorf("%w: invalid result", ErrValidation)
	}
	switch g.EndReason {
	case "mate", "resign", "time", "stalemate", "draw", "unfinished":
	default:
		return fmt.Errorf("%w: invalid endReason", ErrValidation)
	}
	return nil
}

func boolInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

func nullStr(s string) any {
	if strings.TrimSpace(s) == "" {
		return nil
	}
	return s
}

func nullIntPtr(v sql.NullInt64) *int {
	if !v.Valid {
		return nil
	}
	n := int(v.Int64)
	return &n
}
