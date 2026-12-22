package player

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
)

var (
	ErrValidation = errors.New("validation error")
	dateKeyRe     = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
	chessComRe    = regexp.MustCompile(`^[a-zA-Z0-9_-]{2,50}$`)
)

// Store manages SQLite reads/writes for player profiles, preferences, and local imports.
type Store struct {
	db *sqlite.DB
}

func NewStore(db *sqlite.DB) *Store {
	return &Store{db: db}
}

func (s *Store) GetProfile(ctx context.Context, userID string) (*Profile, error) {
	var p Profile
	var importedAt sql.NullString
	var hardest sql.NullInt64
	var rushBestRaw string

	err := s.db.Reader.QueryRowContext(ctx,
		`SELECT u.id, u.display_name, u.email, u.avatar_url, u.locale, u.timezone, u.local_imported_at, u.created_at,
		        pp.rapid_rating, pp.rapid_rd, pp.rapid_vol, pp.rapid_best,
		        pp.puzzle_rating, pp.puzzle_rd, pp.puzzle_vol, pp.puzzle_best,
		        pp.puzzle_points, pp.puzzle_hardest_solved, pp.season,
		        pp.streak_current, pp.streak_best, pp.streak_last_day, pp.streak_freeze_week, pp.rush_best_json
		 FROM users u
		 JOIN player_profiles pp ON pp.user_id = u.id
		 WHERE u.id = ?`,
		userID,
	).Scan(
		&p.ID, &p.DisplayName, &p.Email, &p.AvatarURL, &p.Locale, &p.Timezone, &importedAt, &p.CreatedAt,
		&p.Rapid.Value, &p.Rapid.RD, &p.Rapid.Vol, &p.Rapid.Best,
		&p.Puzzle.Value, &p.Puzzle.RD, &p.Puzzle.Vol, &p.Puzzle.Best,
		&p.PuzzlePoints, &hardest, &p.Season,
		&p.Streak.Current, &p.Streak.Best, &p.Streak.LastDay, &p.Streak.FreezeWeek, &rushBestRaw,
	)
	if err != nil {
		return nil, err
	}
	if importedAt.Valid {
		v := importedAt.String
		p.LocalImportedAt = &v
	}
	if p.AvatarURL != "" {
		p.AvatarURL = "/api/v1/auth/avatar"
	}
	if hardest.Valid {
		v := int(hardest.Int64)
		p.PuzzleBest = &v
	}
	p.RushBest = map[string]int{}
	_ = json.Unmarshal([]byte(rushBestRaw), &p.RushBest)
	return &p, nil
}

func (s *Store) PatchProfile(ctx context.Context, userID string, patch ProfilePatch) (*Profile, error) {
	now := time.Now().UTC().Format(time.RFC3339)

	err := s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		if patch.DisplayName != nil {
			name := strings.TrimSpace(*patch.DisplayName)
			if name == "" || utf8.RuneCountInString(name) > 24 {
				return fmt.Errorf("%w: displayName must be between 1 and 24 characters", ErrValidation)
			}
			if _, err := tx.ExecContext(ctx, "UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?", name, now, userID); err != nil {
				return err
			}
		}
		if patch.Locale != nil {
			loc := strings.TrimSpace(*patch.Locale)
			if loc != "en" && loc != "pt" {
				return fmt.Errorf("%w: locale must be 'en' or 'pt'", ErrValidation)
			}
			if _, err := tx.ExecContext(ctx, "UPDATE users SET locale = ?, updated_at = ? WHERE id = ?", loc, now, userID); err != nil {
				return err
			}
		}
		if patch.Timezone != nil {
			tz := strings.TrimSpace(*patch.Timezone)
			if tz == "" || len(tz) > 64 {
				return fmt.Errorf("%w: invalid timezone", ErrValidation)
			}
			if _, err := time.LoadLocation(tz); err != nil {
				return fmt.Errorf("%w: unknown IANA timezone %q", ErrValidation, tz)
			}
			if _, err := tx.ExecContext(ctx, "UPDATE users SET timezone = ?, updated_at = ? WHERE id = ?", tz, now, userID); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return s.GetProfile(ctx, userID)
}

func (s *Store) GetPreferences(ctx context.Context, userID string) (*Preferences, error) {
	var p Preferences
	var sound, faces, animate, liveReview, liveBadges, liveTips, liveEvalBar int
	var tiersRaw string

	err := s.db.Reader.QueryRowContext(ctx,
		`SELECT difficulty, sound, theme, board_theme, faces, animate, puzzle_fx,
		        live_review, live_badges, live_tips, live_eval_bar, repertoire_tiers_json
		 FROM user_preferences
		 WHERE user_id = ?`,
		userID,
	).Scan(
		&p.Difficulty, &sound, &p.Theme, &p.Board, &faces, &animate, &p.PuzzleFx,
		&liveReview, &liveBadges, &liveTips, &liveEvalBar, &tiersRaw,
	)
	if err != nil {
		return nil, err
	}
	p.Sound = sound == 1
	p.Faces = faces == 1
	p.Animate = animate == 1
	p.LiveReview = liveReview == 1
	p.LiveBadges = liveBadges == 1
	p.LiveTips = liveTips == 1
	p.LiveEvalBar = liveEvalBar == 1
	p.RepertoireTiers = map[string]string{}
	_ = json.Unmarshal([]byte(tiersRaw), &p.RepertoireTiers)
	return &p, nil
}

func (s *Store) PatchPreferences(ctx context.Context, userID string, patch PreferencesPatch) (*Preferences, error) {
	cur, err := s.GetPreferences(ctx, userID)
	if err != nil {
		return nil, err
	}

	if err := applyPrefsPatch(cur, patch); err != nil {
		return nil, err
	}

	tiersJSON, err := json.Marshal(cur.RepertoireTiers)
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC().Format(time.RFC3339)

	err = s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		_, err := tx.ExecContext(ctx,
			`UPDATE user_preferences
			 SET difficulty = ?, sound = ?, theme = ?, board_theme = ?, faces = ?, animate = ?,
			     puzzle_fx = ?, live_review = ?, live_badges = ?, live_tips = ?, live_eval_bar = ?,
			     repertoire_tiers_json = ?, updated_at = ?
			 WHERE user_id = ?`,
			cur.Difficulty, boolInt(cur.Sound), cur.Theme, cur.Board, boolInt(cur.Faces), boolInt(cur.Animate),
			cur.PuzzleFx, boolInt(cur.LiveReview), boolInt(cur.LiveBadges), boolInt(cur.LiveTips), boolInt(cur.LiveEvalBar),
			string(tiersJSON), now, userID,
		)
		return err
	})
	if err != nil {
		return nil, err
	}
	return cur, nil
}

// ImportLocal merges a browser IndexedDB snapshot into SQLite idempotently.
func (s *Store) ImportLocal(ctx context.Context, userID string, payload LocalImportPayload) (*ImportSummary, error) {
	if len(payload.Games) > 2000 {
		return nil, fmt.Errorf("%w: at most 2000 games per local import", ErrValidation)
	}
	if len(payload.Attempts) > 10000 {
		return nil, fmt.Errorf("%w: at most 10000 attempts per local import", ErrValidation)
	}
	if len(payload.CustomOpenings) > 200 {
		return nil, fmt.Errorf("%w: at most 200 custom openings per local import", ErrValidation)
	}

	now := time.Now().UTC().Format(time.RFC3339)
	summary := &ImportSummary{ImportedAt: now}

	err := s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		// 1. Merge profile & preferences if account has no games yet.
		var existingGames int
		if err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM games WHERE user_id = ?", userID).Scan(&existingGames); err != nil {
			return err
		}

		if payload.Player != nil {
			lp := payload.Player
			if name := strings.TrimSpace(lp.Name); name != "" && utf8.RuneCountInString(name) <= 24 {
				// Only fill display_name if empty, keeping user's chosen cloud name otherwise.
				_, _ = tx.ExecContext(ctx,
					"UPDATE users SET display_name = ?, updated_at = ? WHERE id = ? AND display_name = ''",
					name, now, userID,
				)
			}

			if existingGames == 0 {
				if lp.Rapid != nil && lp.Rapid.Value >= 100 && lp.Rapid.Value <= 3500 {
					best := lp.Rapid.Best
					if best < lp.Rapid.Value {
						best = lp.Rapid.Value
					}
					_, err := tx.ExecContext(ctx,
						`UPDATE player_profiles
						 SET rapid_rating = ?, rapid_rd = ?, rapid_vol = ?, rapid_best = ?, rapid_updated_at = ?, updated_at = ?
						 WHERE user_id = ?`,
						lp.Rapid.Value, clampFloat(lp.Rapid.RD, 30, 350, 350), clampFloat(lp.Rapid.Vol, 0.01, 0.5, 0.06), best, now, now, userID,
					)
					if err != nil {
						return err
					}
					for _, h := range lp.Rapid.History {
						if h.Value >= 100 && h.Value <= 3500 && h.Date != "" {
							_, _ = tx.ExecContext(ctx,
								`INSERT INTO rating_history (user_id, kind, scope_id, value, rd, recorded_at) VALUES (?, 'rapid', '', ?, 75, ?)`,
								userID, h.Value, h.Date,
							)
						}
					}
				}
				if lp.Puzzle != nil && lp.Puzzle.Value >= 100 && lp.Puzzle.Value <= 3500 {
					best := lp.Puzzle.Best
					if best < lp.Puzzle.Value {
						best = lp.Puzzle.Value
					}
					_, err := tx.ExecContext(ctx,
						`UPDATE player_profiles
						 SET puzzle_rating = ?, puzzle_rd = ?, puzzle_vol = ?, puzzle_best = ?, puzzle_updated_at = ?, updated_at = ?
						 WHERE user_id = ?`,
						lp.Puzzle.Value, clampFloat(lp.Puzzle.RD, 30, 350, 350), clampFloat(lp.Puzzle.Vol, 0.01, 0.5, 0.06), best, now, now, userID,
					)
					if err != nil {
						return err
					}
				}
				if lp.PuzzlePoints > 0 {
					_, _ = tx.ExecContext(ctx,
						"UPDATE player_profiles SET puzzle_points = MAX(puzzle_points, ?), season = MAX(season, ?), updated_at = ? WHERE user_id = ?",
						lp.PuzzlePoints, max(0, lp.Season), now, userID,
					)
				}
				if lp.PuzzleBest != nil && *lp.PuzzleBest > 0 {
					_, _ = tx.ExecContext(ctx,
						"UPDATE player_profiles SET puzzle_hardest_solved = MAX(COALESCE(puzzle_hardest_solved, 0), ?), updated_at = ? WHERE user_id = ?",
						*lp.PuzzleBest, now, userID,
					)
				}
				if lp.Streak != nil {
					_, _ = tx.ExecContext(ctx,
						`UPDATE player_profiles
						 SET streak_current = MAX(streak_current, ?), streak_best = MAX(streak_best, ?),
						     streak_last_day = CASE WHEN streak_last_day = '' THEN ? ELSE streak_last_day END,
						     streak_freeze_week = CASE WHEN streak_freeze_week = '' THEN ? ELSE streak_freeze_week END,
						     updated_at = ?
						 WHERE user_id = ?`,
						max(0, lp.Streak.Current), max(0, lp.Streak.Best),
						safeDateKey(lp.Streak.LastDay), safeDateKey(lp.Streak.FreezeWeek), now, userID,
					)
				}
				if len(lp.RushBest) > 0 {
					clean := map[string]int{}
					for k, v := range lp.RushBest {
						if (k == "3" || k == "5" || k == "survival") && v >= 0 && v <= 500 {
							clean[k] = v
						}
					}
					if b, err := json.Marshal(clean); err == nil {
						_, _ = tx.ExecContext(ctx, "UPDATE player_profiles SET rush_best_json = ?, updated_at = ? WHERE user_id = ?", string(b), now, userID)
					}
				}
			}
		}

		// 2. Preferences merge (optional).
		if payload.Preferences != nil {
			prefs := &Preferences{
				Difficulty: "standard", Sound: true, Theme: "light", Board: "wood",
				Faces: true, Animate: true, PuzzleFx: "every",
				LiveReview: true, LiveBadges: true, LiveTips: true, LiveEvalBar: true,
				RepertoireTiers: map[string]string{},
			}
			if err := applyPrefsPatch(prefs, *payload.Preferences); err == nil {
				tiersJSON, _ := json.Marshal(prefs.RepertoireTiers)
				_, _ = tx.ExecContext(ctx,
					`UPDATE user_preferences
					 SET difficulty = ?, sound = ?, theme = ?, board_theme = ?, faces = ?, animate = ?,
					     puzzle_fx = ?, live_review = ?, live_badges = ?, live_tips = ?, live_eval_bar = ?,
					     repertoire_tiers_json = ?, updated_at = ?
					 WHERE user_id = ?`,
					prefs.Difficulty, boolInt(prefs.Sound), prefs.Theme, prefs.Board, boolInt(prefs.Faces), boolInt(prefs.Animate),
					prefs.PuzzleFx, boolInt(prefs.LiveReview), boolInt(prefs.LiveBadges), boolInt(prefs.LiveTips), boolInt(prefs.LiveEvalBar),
					string(tiersJSON), now, userID,
				)
			}
		}

		// 3. Games + Reviews (idempotent via INSERT OR IGNORE).
		for _, g := range payload.Games {
			if g.ID == "" || len(g.ID) > 128 || g.PGN == "" || len(g.PGN) > 65536 {
				continue
			}
			if g.PlayerColor != "w" && g.PlayerColor != "b" {
				continue
			}
			if !validResult(g.Result) || !validEndReason(g.EndReason) {
				continue
			}
			source := "tempo"
			rated := 1
			var whiteName, blackName, site, extID, extURL, timeClass any
			var whiteElo, blackElo any
			if g.Imported != nil {
				rated = 0
				if g.Imported.Source == "chesscom" {
					source = "chesscom"
				} else if g.Imported.Source == "lichess" {
					source = "lichess"
				} else {
					source = "pgn"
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
			playedAt := g.PlayedAt
			if playedAt == "" {
				playedAt = now
			}
			// Scope game ID per user to avoid collisions across accounts while keeping determinism for retries.
			scopedID := userID + ":" + g.ID

			res, err := tx.ExecContext(ctx,
				`INSERT OR IGNORE INTO games (
					id, user_id, source, opponent_id, player_color, time_control, time_class, rated,
					pgn, start_fen, result, end_reason, eco_code, opening_name,
					player_rating, opponent_rating, rating_after, rating_delta,
					white_name, black_name, white_elo, black_elo, site, external_id, external_url,
					played_at, created_at
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				scopedID, userID, source, g.OpponentID, g.PlayerColor, nullStr(g.TimeControl), timeClass, rated,
				g.PGN, nullStr(g.StartFen), g.Result, g.EndReason, ecoCode, openingName,
				g.PlayerRating, g.OpponentRating, g.RatingAfter, g.RatingDelta,
				whiteName, blackName, whiteElo, blackElo, site, extID, extURL,
				playedAt, now,
			)
			if err != nil {
				return fmt.Errorf("import game %s: %w", g.ID, err)
			}
			if n, _ := res.RowsAffected(); n > 0 {
				summary.ImportedGames++
			}
			if g.Review != nil && len(g.Review.Moves) > 0 {
				movesJSON, err := json.Marshal(g.Review.Moves)
				if err == nil {
					_, _ = tx.ExecContext(ctx,
						`INSERT OR IGNORE INTO game_reviews (
							game_id, engine, target_depth, accuracy_white, accuracy_black, moves_json, created_at
						) VALUES (?, ?, ?, ?, ?, ?, ?)`,
						scopedID, g.Review.Engine, g.Review.TargetDepth,
						g.Review.Accuracy.W, g.Review.Accuracy.B, string(movesJSON), now,
					)
				}
			}
		}

		// 4. Daily activity.
		for day, counts := range payload.Activity {
			if !dateKeyRe.MatchString(day) {
				continue
			}
			counted := 0
			if counts.Games >= 1 || counts.Puzzles >= 3 || counts.Lessons >= 1 {
				counted = 1
			}
			res, err := tx.ExecContext(ctx,
				`INSERT OR IGNORE INTO daily_activity (user_id, activity_date, games_count, puzzles_count, lessons_count, counted_for_streak)
				 VALUES (?, ?, ?, ?, ?, ?)`,
				userID, day, max(0, counts.Games), max(0, counts.Puzzles), max(0, counts.Lessons), counted,
			)
			if err != nil {
				return err
			}
			if n, _ := res.RowsAffected(); n > 0 {
				summary.ImportedActivityDays++
			}
		}

		// 5. Awards.
		for awardID, earnedAt := range payload.Awards {
			if awardID == "" || len(awardID) > 64 {
				continue
			}
			if earnedAt == "" {
				earnedAt = now
			}
			res, err := tx.ExecContext(ctx,
				`INSERT OR IGNORE INTO user_awards (user_id, award_id, earned_at) VALUES (?, ?, ?)`,
				userID, awardID, earnedAt,
			)
			if err != nil {
				return err
			}
			if n, _ := res.RowsAffected(); n > 0 {
				summary.ImportedAwards++
			}
		}

		// 6. Lessons.
		for courseID, l := range payload.Lessons {
			if courseID == "" || len(courseID) > 64 {
				continue
			}
			res, err := tx.ExecContext(ctx,
				`INSERT OR IGNORE INTO lesson_progress (user_id, course_id, current_page, done, done_at, updated_at)
				 VALUES (?, ?, ?, ?, ?, ?)`,
				userID, courseID, max(0, l.Page), boolInt(l.Done), nullStr(l.DoneAt), now,
			)
			if err != nil {
				return err
			}
			if n, _ := res.RowsAffected(); n > 0 {
				summary.ImportedLessons++
			}
		}

		// 7. Custom Openings + Lines (scoped per user).
		for _, op := range payload.CustomOpenings {
			if op.ID == "" || op.Name == "" || (op.Side != "w" && op.Side != "b") || len(op.Lines) == 0 {
				continue
			}
			repID := userID + ":" + op.ID
			res, err := tx.ExecContext(ctx,
				`INSERT OR IGNORE INTO repertoires (id, owner_user_id, name, side, tint, key_moves, is_custom, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
				repID, userID, op.Name, op.Side, op.Tint, op.Key, now,
			)
			if err != nil {
				return err
			}
			if n, _ := res.RowsAffected(); n > 0 {
				summary.ImportedCustomOpenings++
			}
			for i, line := range op.Lines {
				if line.ID == "" || line.Moves == "" {
					continue
				}
				lineID := userID + ":" + line.ID
				_, _ = tx.ExecContext(ctx,
					`INSERT OR IGNORE INTO repertoire_lines (id, repertoire_id, name, moves, weight, essential, sort_order)
					 VALUES (?, ?, ?, ?, ?, 1, ?)`,
					lineID, repID, line.Name, line.Moves, 1.0/float64(len(op.Lines)), i,
				)
			}
		}

		// 8. SRS Cards (imported whenever the referenced line exists in repertoire_lines).
		for lineID, card := range payload.SRS {
			if !dateKeyRe.MatchString(card.Due) || !dateKeyRe.MatchString(card.Last) {
				continue
			}
			targetLineID := lineID
			var exists int
			if err := tx.QueryRowContext(ctx, "SELECT 1 FROM repertoire_lines WHERE id = ?", targetLineID).Scan(&exists); err != nil {
				// Also check user-scoped custom line ID.
				scopedLineID := userID + ":" + lineID
				if err2 := tx.QueryRowContext(ctx, "SELECT 1 FROM repertoire_lines WHERE id = ?", scopedLineID).Scan(&exists); err2 != nil {
					continue
				}
				targetLineID = scopedLineID
			}
			lastRes := card.LastResult
			if lastRes != "pass" && lastRes != "fail" {
				lastRes = "pass"
			}
			res, err := tx.ExecContext(ctx,
				`INSERT OR IGNORE INTO srs_cards (user_id, line_id, stability, difficulty, due_date, last_review_date, reps, lapses, last_result, updated_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				userID, targetLineID, max(0.1, card.S), clampFloat(card.D, 1, 10, 5),
				card.Due, card.Last, max(0, card.Reps), max(0, card.Lapses), lastRes, now,
			)
			if err == nil {
				if n, _ := res.RowsAffected(); n > 0 {
					summary.ImportedSRS++
				}
			}
		}

		// 9. Puzzle attempts (imported whenever referenced puzzle exists in catalog).
		for _, a := range payload.Attempts {
			if a.PuzzleID == "" || !validPuzzleMode(a.Mode) {
				continue
			}
			var exists int
			if err := tx.QueryRowContext(ctx, "SELECT 1 FROM puzzles WHERE id = ?", a.PuzzleID).Scan(&exists); err != nil {
				continue
			}
			themesJSON, _ := json.Marshal(a.Themes)
			at := a.At
			if at == "" {
				at = now
			}
			res, err := tx.ExecContext(ctx,
				`INSERT INTO puzzle_attempts (user_id, puzzle_id, mode, solved, used_hint, seconds, rating_delta, points, puzzle_rating, themes_json, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				userID, a.PuzzleID, a.Mode, boolInt(a.Solved), boolInt(a.UsedHint),
				max(0, a.Seconds), a.RatingDelta, max(0, a.Points), max(0, a.Rating), string(themesJSON), at,
			)
			if err == nil {
				if attemptID, err := res.LastInsertId(); err == nil {
					summary.ImportedAttempts++
					cleanSolved := boolInt(a.Solved && !a.UsedHint)
					for _, th := range a.Themes {
						if th != "" && len(th) <= 48 {
							_, _ = tx.ExecContext(ctx,
								`INSERT OR IGNORE INTO puzzle_attempt_themes (user_id, theme, attempt_id, clean_solved) VALUES (?, ?, ?, ?)`,
								userID, th, attemptID, cleanSolved,
							)
						}
					}
				}
			}
		}

		// 10. Chess.com & Lichess connections (optional).
		for _, item := range []struct {
			platform string
			conn     *LocalChessComConnection
		}{
			{"chesscom", payload.ChessCom},
			{"lichess", payload.Lichess},
		} {
			if item.conn == nil || !chessComRe.MatchString(item.conn.Username) {
				continue
			}
			cid, err := uuid.NewV7()
			if err == nil {
				var syncedAt any
				if item.conn.SyncedAt > 0 {
					syncedAt = time.UnixMilli(item.conn.SyncedAt).UTC().Format(time.RFC3339)
				}
				_, _ = tx.ExecContext(ctx,
					`INSERT OR IGNORE INTO external_connections (id, user_id, platform, username, synced_at, latest_game_ts, floor_game_ts, updated_at)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
					cid.String(), userID, item.platform, item.conn.Username, syncedAt,
					max(int64(0), item.conn.Latest), max(int64(0), item.conn.Floor), now,
				)
			}
		}

		// Mark local_imported_at on user record.
		if _, err := tx.ExecContext(ctx,
			"UPDATE users SET local_imported_at = ?, updated_at = ? WHERE id = ?",
			now, now, userID,
		); err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return summary, nil
}

func applyPrefsPatch(cur *Preferences, patch PreferencesPatch) error {
	if patch.Difficulty != nil {
		switch *patch.Difficulty {
		case "standard", "hard", "extra", "random":
			cur.Difficulty = *patch.Difficulty
		default:
			return fmt.Errorf("%w: invalid difficulty", ErrValidation)
		}
	}
	if patch.Sound != nil {
		cur.Sound = *patch.Sound
	}
	if patch.Theme != nil {
		switch *patch.Theme {
		case "system", "light", "dark", "midnight", "comic":
			cur.Theme = *patch.Theme
		default:
			return fmt.Errorf("%w: invalid theme", ErrValidation)
		}
	}
	if patch.Board != nil {
		switch *patch.Board {
		case "wood", "green", "ocean", "slate", "lilac", "coral", "comic":
			cur.Board = *patch.Board
		default:
			return fmt.Errorf("%w: invalid board theme", ErrValidation)
		}
	}
	if patch.Faces != nil {
		cur.Faces = *patch.Faces
	}
	if patch.Animate != nil {
		cur.Animate = *patch.Animate
	}
	if patch.PuzzleFx != nil {
		switch *patch.PuzzleFx {
		case "every", "last", "off":
			cur.PuzzleFx = *patch.PuzzleFx
		default:
			return fmt.Errorf("%w: invalid puzzleFx", ErrValidation)
		}
	}
	if patch.LiveReview != nil {
		cur.LiveReview = *patch.LiveReview
	}
	if patch.LiveBadges != nil {
		cur.LiveBadges = *patch.LiveBadges
	}
	if patch.LiveTips != nil {
		cur.LiveTips = *patch.LiveTips
	}
	if patch.LiveEvalBar != nil {
		cur.LiveEvalBar = *patch.LiveEvalBar
	}
	if patch.RepertoireTiers != nil {
		if len(patch.RepertoireTiers) > 200 {
			return fmt.Errorf("%w: too many repertoireTiers entries", ErrValidation)
		}
		if cur.RepertoireTiers == nil {
			cur.RepertoireTiers = map[string]string{}
		}
		for k, v := range patch.RepertoireTiers {
			if len(k) == 0 || len(k) > 96 {
				return fmt.Errorf("%w: invalid repertoire tier key", ErrValidation)
			}
			if v != "essentials" && v != "full" {
				return fmt.Errorf("%w: repertoire tier must be 'essentials' or 'full'", ErrValidation)
			}
			cur.RepertoireTiers[k] = v
		}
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

func safeDateKey(s string) string {
	if dateKeyRe.MatchString(s) {
		return s
	}
	return ""
}

func clampFloat(v, lo, hi, fallback float64) float64 {
	if v == 0 {
		return fallback
	}
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

func validResult(r string) bool {
	return r == "1-0" || r == "0-1" || r == "1/2-1/2" || r == "*"
}

func validEndReason(r string) bool {
	switch r {
	case "mate", "resign", "time", "stalemate", "draw", "unfinished":
		return true
	default:
		return false
	}
}

func validPuzzleMode(m string) bool {
	switch m {
	case "rated", "daily", "rush", "custom", "opening":
		return true
	default:
		return false
	}
}
