package player

import (
	"context"
	"database/sql"
	"math"
	"sort"
	"time"

	"github.com/sophia/tempo-chess/backend/internal/chess"
)

type BootstrapSRS struct {
	S          float64 `json:"s"`
	D          float64 `json:"d"`
	Due        string  `json:"due"`
	Last       string  `json:"last"`
	Reps       int     `json:"reps"`
	Lapses     int     `json:"lapses"`
	LastResult string  `json:"lastResult"`
}

type BootstrapLesson struct {
	Page   int     `json:"page"`
	Done   bool    `json:"done"`
	DoneAt *string `json:"doneAt,omitempty"`
}

type BootstrapCustomLine struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Moves string `json:"moves"`
}

type BootstrapCustomOpening struct {
	ID    string                `json:"id"`
	Name  string                `json:"name"`
	Side  string                `json:"side"`
	Tint  string                `json:"tint"`
	Key   string                `json:"key"`
	Lines []BootstrapCustomLine `json:"lines"`
}

type BootstrapThemeStat struct {
	Theme  string `json:"theme"`
	Solved int    `json:"solved"`
	N      int    `json:"n"`
	Pct    int    `json:"pct"`
}

type BootstrapData struct {
	Profile        *Profile                    `json:"profile"`
	Preferences    *Preferences                `json:"preferences"`
	Activity       map[string]LocalDayCounts   `json:"activity"`
	Lessons        map[string]BootstrapLesson  `json:"lessons"`
	SRS            map[string]BootstrapSRS     `json:"srs"`
	Arena          map[string]Rating           `json:"arena"`
	Awards         map[string]string           `json:"awards"`
	CustomOpenings []BootstrapCustomOpening    `json:"customOpenings"`
	ThemeStats     []BootstrapThemeStat        `json:"themeStats"`
	DailyPuzzleIDs []string                    `json:"dailyPuzzleIds"`
}

// GetBootstrap loads the authenticated user's full lightweight state in one SQLite read pass
// (omitting heavyweight review.moves and raw puzzle_attempts).
func (s *Store) GetBootstrap(ctx context.Context, userID string) (*BootstrapData, error) {
	prof, err := s.GetProfile(ctx, userID)
	if err != nil {
		return nil, err
	}
	prefs, err := s.GetPreferences(ctx, userID)
	if err != nil {
		return nil, err
	}

	// Load rapid & puzzle rating histories (last 2000 points, chronological).
	prof.Rapid.History, _ = s.loadRatingHistory(ctx, userID, "rapid", "", 2000)
	prof.Puzzle.History, _ = s.loadRatingHistory(ctx, userID, "puzzle", "", 2000)

	// Load daily_activity across all years for the activity heatmap.
	activity := map[string]LocalDayCounts{}
	if rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT activity_date, games_count, puzzles_count, lessons_count
		 FROM daily_activity
		 WHERE user_id = ?
		 ORDER BY activity_date DESC`, userID,
	); err == nil {
		for rows.Next() {
			var d string
			var c LocalDayCounts
			if rows.Scan(&d, &c.Games, &c.Puzzles, &c.Lessons) == nil {
				activity[d] = c
			}
		}
		rows.Close()
	}

	// Lessons.
	lessons := map[string]BootstrapLesson{}
	if rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT course_id, current_page, done, done_at FROM lesson_progress WHERE user_id = ?`, userID,
	); err == nil {
		for rows.Next() {
			var id string
			var l BootstrapLesson
			var done int
			var doneAt sql.NullString
			if rows.Scan(&id, &l.Page, &done, &doneAt) == nil {
				l.Done = done == 1
				if doneAt.Valid {
					v := doneAt.String
					l.DoneAt = &v
				}
				lessons[id] = l
			}
		}
		rows.Close()
	}

	// SRS cards.
	srs := map[string]BootstrapSRS{}
	if rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT line_id, stability, difficulty, due_date, last_review_date, reps, lapses, last_result
		 FROM srs_cards WHERE user_id = ?`, userID,
	); err == nil {
		for rows.Next() {
			var id string
			var c BootstrapSRS
			if rows.Scan(&id, &c.S, &c.D, &c.Due, &c.Last, &c.Reps, &c.Lapses, &c.LastResult) == nil {
				srs[id] = c
			}
		}
		rows.Close()
	}

	// Arena ratings.
	arena := map[string]Rating{}
	if rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT repertoire_id, value, rd, vol, best FROM arena_ratings WHERE user_id = ?`, userID,
	); err == nil {
		for rows.Next() {
			var id string
			var r Rating
			if rows.Scan(&id, &r.Value, &r.RD, &r.Vol, &r.Best) == nil {
				r.History = []RatingRecord{{Date: prof.CreatedAt, Value: r.Value}}
				arena[id] = r
			}
		}
		rows.Close()
	}

	// Awards.
	awards := map[string]string{}
	if rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT award_id, earned_at FROM user_awards WHERE user_id = ?`, userID,
	); err == nil {
		for rows.Next() {
			var id, at string
			if rows.Scan(&id, &at) == nil {
				awards[id] = at
			}
		}
		rows.Close()
	}

	// Custom openings.
	customOpenings := make([]BootstrapCustomOpening, 0)
	byIdx := map[string]int{}
	if rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT id, name, side, tint, key_moves FROM repertoires WHERE owner_user_id = ? AND is_custom = 1 ORDER BY created_at ASC`,
		userID,
	); err == nil {
		for rows.Next() {
			var op BootstrapCustomOpening
			if rows.Scan(&op.ID, &op.Name, &op.Side, &op.Tint, &op.Key) == nil {
				op.Lines = []BootstrapCustomLine{}
				byIdx[op.ID] = len(customOpenings)
				customOpenings = append(customOpenings, op)
			}
		}
		rows.Close()
	}
	if len(customOpenings) > 0 {
		if rows, err := s.db.Reader.QueryContext(ctx,
			`SELECT rl.id, rl.repertoire_id, rl.name, rl.moves
			 FROM repertoire_lines rl
			 JOIN repertoires r ON r.id = rl.repertoire_id
			 WHERE r.owner_user_id = ? AND r.is_custom = 1
			 ORDER BY rl.repertoire_id, rl.sort_order ASC`,
			userID,
		); err == nil {
			for rows.Next() {
				var repID string
				var l BootstrapCustomLine
				if rows.Scan(&l.ID, &repID, &l.Name, &l.Moves) == nil {
					if idx, ok := byIdx[repID]; ok {
						customOpenings[idx].Lines = append(customOpenings[idx].Lines, l)
					}
				}
			}
			rows.Close()
		}
	}

	// Pre-aggregated puzzle theme stats.
	themeStats := make([]BootstrapThemeStat, 0)
	if rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT theme, SUM(clean_solved), COUNT(*)
		 FROM puzzle_attempt_themes
		 WHERE user_id = ?
		 GROUP BY theme`, userID,
	); err == nil {
		for rows.Next() {
			var st BootstrapThemeStat
			if rows.Scan(&st.Theme, &st.Solved, &st.N) == nil && st.N > 0 {
				st.Pct = int(math.Round(float64(st.Solved) / float64(st.N) * 100.0))
				themeStats = append(themeStats, st)
			}
		}
		rows.Close()
	}
	sort.Slice(themeStats, func(i, j int) bool { return themeStats[i].Pct < themeStats[j].Pct })

	// Solved daily puzzle IDs (last 14 days).
	dailyIDs := make([]string, 0)
	if rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT DISTINCT puzzle_id FROM puzzle_attempts WHERE user_id = ? AND mode = 'daily' AND solved = 1 ORDER BY id DESC LIMIT 14`,
		userID,
	); err == nil {
		for rows.Next() {
			var id string
			if rows.Scan(&id) == nil {
				dailyIDs = append(dailyIDs, id)
			}
		}
		rows.Close()
	}

	// Compute live streak value so client sees accurate state right away.
	localNow := chess.LocalNow(prof.Timezone, time.Now().UTC())
	prof.Streak.Current = chess.LiveStreak(chess.StreakState{
		Current:    prof.Streak.Current,
		Best:       prof.Streak.Best,
		LastDay:    prof.Streak.LastDay,
		FreezeWeek: prof.Streak.FreezeWeek,
	}, localNow)

	return &BootstrapData{
		Profile:        prof,
		Preferences:    prefs,
		Activity:       activity,
		Lessons:        lessons,
		SRS:            srs,
		Arena:          arena,
		Awards:         awards,
		CustomOpenings: customOpenings,
		ThemeStats:     themeStats,
		DailyPuzzleIDs: dailyIDs,
	}, nil
}

func (s *Store) loadRatingHistory(ctx context.Context, userID, kind, scopeID string, limit int) ([]RatingRecord, error) {
	rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT recorded_at, value
		 FROM (
			SELECT id, recorded_at, value
			FROM rating_history
			WHERE user_id = ? AND kind = ? AND scope_id = ?
			ORDER BY id DESC
			LIMIT ?
		 )
		 ORDER BY id ASC`,
		userID, kind, scopeID, limit,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]RatingRecord, 0)
	for rows.Next() {
		var r RatingRecord
		if err := rows.Scan(&r.Date, &r.Value); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}
