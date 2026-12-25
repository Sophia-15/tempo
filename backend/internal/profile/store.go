// Package profile lets players find each other by username. The owner chooses which parts others can see,
// and hidden parts are left out of the response here, not in the client.
package profile

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/sophia/tempo-chess/backend/internal/chess"
	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
)

const searchLimit = 10

var (
	ErrNotFound   = errors.New("profile not found")
	ErrValidation = errors.New("validation error")
	ErrTaken      = errors.New("username taken")

	usernameRe = regexp.MustCompile(`^[a-z0-9_]{3,20}$`)
	reserved   = []string{"admin", "administrator", "moderator", "official", "root", "suporte", "support", "tempo"}
)

// Visibility holds the parts of a profile that other players can see.
type Visibility struct {
	Photo   bool `json:"photo"`
	Ratings bool `json:"ratings"`
	Games   bool `json:"games"`
	Puzzles bool `json:"puzzles"`
	Streak  bool `json:"streak"`
	Awards  bool `json:"awards"`
}

// Settings is what the owner edits. Username is empty until they pick one.
type Settings struct {
	Username string     `json:"username"`
	Show     Visibility `json:"show"`
}

// Summary is one search result.
type Summary struct {
	Username    string `json:"username"`
	DisplayName string `json:"displayName"`
	AvatarURL   string `json:"avatarUrl,omitempty"`
}

type Rating struct {
	Value int     `json:"value"`
	RD    float64 `json:"rd"`
	Best  int     `json:"best"`
}

type Ratings struct {
	Rapid  Rating `json:"rapid"`
	Puzzle Rating `json:"puzzle"`
}

type Games struct {
	Wins   int `json:"wins"`
	Draws  int `json:"draws"`
	Losses int `json:"losses"`
}

type Puzzles struct {
	Solved int            `json:"solved"`
	Daily  map[string]int `json:"daily,omitempty"`
}

type Streak struct {
	Current int `json:"current"`
	Best    int `json:"best"`
}

// Public is a profile as other players see it. A nil section is one the owner hides.
type Public struct {
	Summary
	MemberSince string            `json:"memberSince"`
	IsMe        bool              `json:"isMe"`
	Ratings     *Ratings          `json:"ratings"`
	Games       *Games            `json:"games"`
	Puzzles     *Puzzles          `json:"puzzles"`
	Streak      *Streak           `json:"streak"`
	Awards      map[string]string `json:"awards"`
}

type Store struct {
	db *sqlite.DB
}

func NewStore(db *sqlite.DB) *Store {
	return &Store{db: db}
}

// Normalize turns what someone types ("@Sophia") into a stored username ("sophia").
func Normalize(raw string) string {
	return strings.ToLower(strings.TrimPrefix(strings.TrimSpace(raw), "@"))
}

func (s *Store) GetSettings(ctx context.Context, userID string) (*Settings, error) {
	st := Settings{Show: Visibility{Photo: true, Ratings: true, Games: true, Puzzles: true, Streak: true, Awards: true}}
	err := s.db.Reader.QueryRowContext(ctx,
		`SELECT username, show_photo, show_ratings, show_games, show_puzzles, show_streak, show_awards
		 FROM public_profiles WHERE user_id = ?`, userID,
	).Scan(&st.Username, &st.Show.Photo, &st.Show.Ratings, &st.Show.Games, &st.Show.Puzzles, &st.Show.Streak, &st.Show.Awards)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	return &st, nil
}

func (s *Store) SaveSettings(ctx context.Context, userID string, st Settings) (*Settings, error) {
	st.Username = Normalize(st.Username)
	if !usernameRe.MatchString(st.Username) || slices.Contains(reserved, st.Username) {
		return nil, fmt.Errorf("%w: username must have 3 to 20 letters, digits or underscores", ErrValidation)
	}
	now := time.Now().UTC().Format(time.RFC3339)
	err := s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		var owner string
		err := tx.QueryRowContext(ctx, `SELECT user_id FROM public_profiles WHERE username = ?`, st.Username).Scan(&owner)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		if err == nil && owner != userID {
			return ErrTaken
		}
		_, err = tx.ExecContext(ctx,
			`INSERT INTO public_profiles (user_id, username, show_photo, show_ratings, show_games, show_puzzles,
			                              show_streak, show_awards, created_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT (user_id) DO UPDATE SET
			   username = excluded.username, show_photo = excluded.show_photo, show_ratings = excluded.show_ratings,
			   show_games = excluded.show_games, show_puzzles = excluded.show_puzzles, show_streak = excluded.show_streak,
			   show_awards = excluded.show_awards, updated_at = excluded.updated_at`,
			userID, st.Username, st.Show.Photo, st.Show.Ratings, st.Show.Games, st.Show.Puzzles,
			st.Show.Streak, st.Show.Awards, now, now,
		)
		return err
	})
	if err != nil {
		return nil, err
	}
	return &st, nil
}

func summary(username, displayName, avatarURL string, showPhoto bool) Summary {
	out := Summary{Username: username, DisplayName: displayName}
	if out.DisplayName == "" {
		out.DisplayName = username
	}
	if showPhoto && avatarURL != "" {
		out.AvatarURL = "/api/v1/profiles/u/" + username + "/avatar"
	}
	return out
}

// Search finds usernames starting with q.
func (s *Store) Search(ctx context.Context, q string) ([]Summary, error) {
	out := make([]Summary, 0)
	q = Normalize(q)
	if len(q) < 3 {
		return out, nil
	}
	// A range instead of LIKE: "_" is allowed in usernames and LIKE treats it as a wildcard.
	rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT pp.username, u.display_name, u.avatar_url, pp.show_photo
		 FROM public_profiles pp JOIN users u ON u.id = pp.user_id
		 WHERE pp.username >= ? AND pp.username < ?
		 ORDER BY pp.username LIMIT ?`,
		q, q+"\x7f", searchLimit,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var username, name, avatar string
		var showPhoto bool
		if err := rows.Scan(&username, &name, &avatar, &showPhoto); err != nil {
			return nil, err
		}
		out = append(out, summary(username, name, avatar, showPhoto))
	}
	return out, rows.Err()
}

// AvatarSource returns the photo's owner and address, unless the owner hides it.
func (s *Store) AvatarSource(ctx context.Context, username string) (userID, url string, err error) {
	err = s.db.Reader.QueryRowContext(ctx,
		`SELECT u.id, u.avatar_url FROM public_profiles pp JOIN users u ON u.id = pp.user_id
		 WHERE pp.username = ? AND pp.show_photo = 1 AND u.avatar_url <> ''`, Normalize(username),
	).Scan(&userID, &url)
	if errors.Is(err, sql.ErrNoRows) {
		err = ErrNotFound
	}
	return userID, url, err
}

// Get loads a profile with only the sections its owner shows. The owner gets the same view as everyone else.
func (s *Store) Get(ctx context.Context, viewerID, username string) (*Public, error) {
	var userID, name, avatar, tz, stored string
	var show Visibility
	var ratings Ratings
	var st chess.StreakState
	out := &Public{}

	err := s.db.Reader.QueryRowContext(ctx,
		`SELECT u.id, u.display_name, u.avatar_url, u.timezone, u.created_at, pub.username,
		        pub.show_photo, pub.show_ratings, pub.show_games, pub.show_puzzles, pub.show_streak, pub.show_awards,
		        pp.rapid_rating, pp.rapid_rd, pp.rapid_best, pp.puzzle_rating, pp.puzzle_rd, pp.puzzle_best,
		        pp.streak_current, pp.streak_best, pp.streak_last_day, pp.streak_freeze_week
		 FROM public_profiles pub
		 JOIN users u ON u.id = pub.user_id
		 JOIN player_profiles pp ON pp.user_id = pub.user_id
		 WHERE pub.username = ?`, Normalize(username),
	).Scan(&userID, &name, &avatar, &tz, &out.MemberSince, &stored,
		&show.Photo, &show.Ratings, &show.Games, &show.Puzzles, &show.Streak, &show.Awards,
		&ratings.Rapid.Value, &ratings.Rapid.RD, &ratings.Rapid.Best,
		&ratings.Puzzle.Value, &ratings.Puzzle.RD, &ratings.Puzzle.Best,
		&st.Current, &st.Best, &st.LastDay, &st.FreezeWeek)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	out.Summary = summary(stored, name, avatar, show.Photo)
	out.IsMe = userID == viewerID
	if show.Ratings {
		out.Ratings = &ratings
	}
	if show.Streak {
		out.Streak = &Streak{Current: chess.LiveStreak(st, chess.LocalNow(tz, time.Now().UTC())), Best: st.Best}
	}
	if show.Games {
		// Same rule as the Progress page: Tempo games from the normal start position.
		g := &Games{}
		if err := s.db.Reader.QueryRowContext(ctx,
			`SELECT COUNT(CASE WHEN (result = '1-0' AND player_color = 'w') OR (result = '0-1' AND player_color = 'b') THEN 1 END),
			        COUNT(CASE WHEN result = '1/2-1/2' THEN 1 END),
			        COUNT(CASE WHEN (result = '0-1' AND player_color = 'w') OR (result = '1-0' AND player_color = 'b') THEN 1 END)
			 FROM games WHERE user_id = ? AND source = 'tempo' AND start_fen IS NULL`, userID,
		).Scan(&g.Wins, &g.Draws, &g.Losses); err != nil {
			return nil, err
		}
		out.Games = g
	}
	if show.Puzzles {
		p := &Puzzles{Daily: map[string]int{}}
		if err := s.db.Reader.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM puzzle_attempts WHERE user_id = ? AND solved = 1`, userID,
		).Scan(&p.Solved); err != nil {
			return nil, err
		}
		rows, err := s.db.Reader.QueryContext(ctx,
			`SELECT activity_date, puzzles_count
			 FROM daily_activity
			 WHERE user_id = ? AND puzzles_count > 0
			 ORDER BY activity_date DESC`, userID,
		)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var d string
			var n int
			if err := rows.Scan(&d, &n); err != nil {
				rows.Close()
				return nil, err
			}
			p.Daily[d] = n
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, err
		}
		out.Puzzles = p
	}
	if show.Awards {
		out.Awards = map[string]string{}
		rows, err := s.db.Reader.QueryContext(ctx, `SELECT award_id, earned_at FROM user_awards WHERE user_id = ?`, userID)
		if err != nil {
			return nil, err
		}
		defer rows.Close()
		for rows.Next() {
			var id, at string
			if err := rows.Scan(&id, &at); err != nil {
				return nil, err
			}
			out.Awards[id] = at
		}
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}
	return out, nil
}
