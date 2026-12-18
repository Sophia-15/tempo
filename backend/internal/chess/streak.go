package chess

import (
	"math"
	"time"
)

// StreakState mirrors src/lib/streak.ts.
type StreakState struct {
	Current    int
	Best       int
	LastDay    string
	FreezeWeek string
}

// LocalNow returns current time in the player's IANA timezone (falling back to UTC).
func LocalNow(tz string, now time.Time) time.Time {
	if tz == "" {
		return now.UTC()
	}
	loc, err := time.LoadLocation(tz)
	if err != nil {
		return now.UTC()
	}
	return now.In(loc)
}

// DayKey formats a local time as YYYY-MM-DD.
func DayKey(t time.Time) string {
	return t.Format("2006-01-02")
}

// WeekKey returns the Monday YYYY-MM-DD of t's ISO week.
func WeekKey(t time.Time) string {
	wd := (int(t.Weekday()) + 6) % 7 // Monday = 0
	mon := time.Date(t.Year(), t.Month(), t.Day()-wd, 0, 0, 0, 0, t.Location())
	return mon.Format("2006-01-02")
}

// DaysBetween computes calendar days between two YYYY-MM-DD keys.
func DaysBetween(a, b string) int {
	ta, err1 := time.Parse("2006-01-02", a)
	tb, err2 := time.Parse("2006-01-02", b)
	if err1 != nil || err2 != nil {
		return 9999
	}
	return int(math.Round(tb.Sub(ta).Hours() / 24.0))
}

// DayCounts reports whether a day's activity satisfies the daily streak goal.
func DayCounts(games, puzzles, lessons int) bool {
	return games >= 1 || puzzles >= 3 || lessons >= 1
}

// ExtendStreak updates streak state when today counts toward the goal.
func ExtendStreak(s StreakState, localNow time.Time) StreakState {
	today := DayKey(localNow)
	if s.LastDay == today {
		return s
	}
	wk := WeekKey(localNow)
	gap := 9999
	if s.LastDay != "" {
		gap = DaysBetween(s.LastDay, today)
	}
	current := 1
	freezeWeek := s.FreezeWeek
	if gap == 1 {
		current = s.Current + 1
	} else if gap == 2 && s.FreezeWeek != wk {
		current = s.Current + 1
		freezeWeek = wk
	}
	best := s.Best
	if current > best {
		best = current
	}
	return StreakState{
		Current:    current,
		Best:       best,
		LastDay:    today,
		FreezeWeek: freezeWeek,
	}
}

// LiveStreak returns the effective streak as of localNow (0 if already lapsed).
func LiveStreak(s StreakState, localNow time.Time) int {
	if s.LastDay == "" {
		return 0
	}
	gap := DaysBetween(s.LastDay, DayKey(localNow))
	if gap <= 1 {
		return s.Current
	}
	if gap == 2 && s.FreezeWeek != WeekKey(localNow) {
		return s.Current
	}
	return 0
}
