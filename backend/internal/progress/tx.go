package progress

import (
	"context"
	"database/sql"
	"time"

	"github.com/sophia/tempo-chess/backend/internal/chess"
)

// BumpActivityAndStreak increments today's activity counter (in the user's timezone)
// and extends the player's daily streak if today's goal is reached.
func BumpActivityAndStreak(ctx context.Context, tx *sql.Tx, userID, kind string, now time.Time) (chess.StreakState, error) {
	var tz string
	if err := tx.QueryRowContext(ctx, `SELECT timezone FROM users WHERE id = ?`, userID).Scan(&tz); err != nil {
		tz = "UTC"
	}
	localNow := chess.LocalNow(tz, now)
	today := chess.DayKey(localNow)

	var games, puzzles, lessons int
	err := tx.QueryRowContext(ctx,
		`SELECT games_count, puzzles_count, lessons_count FROM daily_activity WHERE user_id = ? AND activity_date = ?`,
		userID, today,
	).Scan(&games, &puzzles, &lessons)
	if err != nil && err != sql.ErrNoRows {
		return chess.StreakState{}, err
	}

	switch kind {
	case "games":
		games++
	case "puzzles":
		puzzles++
	case "lessons":
		lessons++
	}

	counted := 0
	if chess.DayCounts(games, puzzles, lessons) {
		counted = 1
	}

	if _, err := tx.ExecContext(ctx,
		`INSERT INTO daily_activity (user_id, activity_date, games_count, puzzles_count, lessons_count, counted_for_streak)
		 VALUES (?, ?, ?, ?, ?, ?)
		 ON CONFLICT(user_id, activity_date) DO UPDATE SET
		   games_count = excluded.games_count,
		   puzzles_count = excluded.puzzles_count,
		   lessons_count = excluded.lessons_count,
		   counted_for_streak = excluded.counted_for_streak`,
		userID, today, games, puzzles, lessons, counted,
	); err != nil {
		return chess.StreakState{}, err
	}

	var st chess.StreakState
	if err := tx.QueryRowContext(ctx,
		`SELECT streak_current, streak_best, streak_last_day, streak_freeze_week
		 FROM player_profiles WHERE user_id = ?`,
		userID,
	).Scan(&st.Current, &st.Best, &st.LastDay, &st.FreezeWeek); err != nil {
		return chess.StreakState{}, err
	}

	if counted == 1 {
		next := chess.ExtendStreak(st, localNow)
		if next != st {
			st = next
			if _, err := tx.ExecContext(ctx,
				`UPDATE player_profiles
				 SET streak_current = ?, streak_best = ?, streak_last_day = ?, streak_freeze_week = ?, updated_at = ?
				 WHERE user_id = ?`,
				st.Current, st.Best, st.LastDay, st.FreezeWeek, now.UTC().Format(time.RFC3339), userID,
			); err != nil {
				return chess.StreakState{}, err
			}
		}
	}
	return st, nil
}

// CheckAndGrantAwards evaluates all Tempo achievement rules against current DB state
// inside tx, inserts any newly earned awards, and returns their IDs.
func CheckAndGrantAwards(ctx context.Context, tx *sql.Tx, userID string, now time.Time) ([]string, error) {
	earned := map[string]bool{}
	rows, err := tx.QueryContext(ctx, `SELECT award_id FROM user_awards WHERE user_id = ?`, userID)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return nil, err
		}
		earned[id] = true
	}
	rows.Close()

	var stats chess.AwardStats
	stats.BeatenBotsNormalGame = map[string]bool{}

	if err := tx.QueryRowContext(ctx,
		`SELECT puzzle_best, streak_best FROM player_profiles WHERE user_id = ?`,
		userID,
	).Scan(&stats.PuzzleBest, &stats.StreakBest); err != nil {
		return nil, err
	}

	_ = tx.QueryRowContext(ctx,
		`SELECT COUNT(*) FROM rating_history WHERE user_id = ? AND kind = 'puzzle'`,
		userID,
	).Scan(&stats.PuzzleHistoryCount)

	// Non-imported wins + mate wins + beaten bots from normal start position.
	winRows, err := tx.QueryContext(ctx,
		`SELECT opponent_id, end_reason, COALESCE(start_fen, '')
		 FROM games
		 WHERE user_id = ? AND source = 'tempo'
		   AND ((result = '1-0' AND player_color = 'w') OR (result = '0-1' AND player_color = 'b'))`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	for winRows.Next() {
		var oppID, endReason, startFen string
		if err := winRows.Scan(&oppID, &endReason, &startFen); err != nil {
			winRows.Close()
			return nil, err
		}
		stats.TotalWins++
		if endReason == "mate" {
			stats.HasMateWin = true
		}
		if startFen == "" && oppID != "" {
			stats.BeatenBotsNormalGame[oppID] = true
		}
	}
	winRows.Close()

	var brilliantGames int
	_ = tx.QueryRowContext(ctx,
		`SELECT COUNT(*)
		 FROM games g
		 JOIN game_reviews gr ON gr.game_id = g.id
		 WHERE g.user_id = ? AND g.source = 'tempo'
		   AND ((g.player_color = 'w' AND gr.brilliant_w > 0) OR (g.player_color = 'b' AND gr.brilliant_b > 0))`,
		userID,
	).Scan(&brilliantGames)
	stats.HasPlayerBrilliant = brilliantGames > 0

	fresh := chess.NewlyEarnedAwards(stats, earned)
	if len(fresh) == 0 {
		return nil, nil
	}

	nowStr := now.UTC().Format(time.RFC3339)
	for _, id := range fresh {
		if _, err := tx.ExecContext(ctx,
			`INSERT OR IGNORE INTO user_awards (user_id, award_id, earned_at) VALUES (?, ?, ?)`,
			userID, id, nowStr,
		); err != nil {
			return nil, err
		}
	}
	return fresh, nil
}
