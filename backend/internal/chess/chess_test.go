package chess_test

import (
	"math"
	"testing"
	"time"

	"github.com/sophia/tempo-chess/backend/internal/chess"
)

func TestGlicko2AndPuzzleRating(t *testing.T) {
	now := time.Date(2026, 12, 18, 12, 0, 0, 0, time.UTC)
	r := chess.RatingState{Value: 800, RD: 350, Vol: 0.06, Best: 800, UpdatedAt: now}

	win := chess.Glicko2(r, 900, 50, 1.0, now)
	if win.Value <= 800 || win.RD >= 350 || win.Best != win.Value {
		t.Fatalf("expected rating increase & RD drop on win, got %+v", win)
	}

	loss := chess.Glicko2(win, 600, 50, 0.0, now)
	if loss.Value >= win.Value || loss.Best != win.Value {
		t.Fatalf("expected rating drop & preserved best on loss, got %+v", loss)
	}

	// Only unassisted attempts affect the rating.
	if s := chess.PuzzleScore(1200, 4, true, 8, 2); s != 1.0 {
		t.Fatalf("fast clean puzzle score = %v, want 1.0", s)
	}
	for _, solved := range []bool{true, false} {
		if got := chess.RatePuzzle(r, 1200, 4, solved, true, 8, 2, now.Add(time.Hour)); got != r {
			t.Fatalf("hint changed rating state: %+v", got)
		}
	}
}

func TestFSRS5Scheduling(t *testing.T) {
	day1 := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
	c1 := chess.ScheduleFSRS(nil, 3, day1) // first review: Good
	if c1.Reps != 1 || c1.Lapses != 0 || c1.Last != "2026-12-01" || c1.LastResult != "pass" {
		t.Fatalf("unexpected first FSRS card: %+v", c1)
	}
	if math.Abs(c1.S-3.173) > 1e-6 {
		t.Fatalf("expected initial stability 3.173, got %v", c1.S)
	}

	// Second review 3 days later with Good -> stability must grow past 7 ("known").
	day4 := day1.AddDate(0, 0, 3)
	c2 := chess.ScheduleFSRS(&c1, 3, day4)
	if c2.S <= c1.S || c2.Reps != 2 {
		t.Fatalf("expected stability growth on good review, got %+v", c2)
	}

	// Lapse (Again = 1) increments lapses and schedules tomorrow.
	day10 := day4.AddDate(0, 0, 6)
	c3 := chess.ScheduleFSRS(&c2, 1, day10)
	if c3.Lapses != 1 || c3.LastResult != "fail" || c3.Due != "2026-12-11" {
		t.Fatalf("unexpected lapsed FSRS card: %+v", c3)
	}
}

func TestStreakFreezeAndPoints(t *testing.T) {
	d1 := time.Date(2026, 12, 14, 15, 0, 0, 0, time.UTC) // Monday
	s := chess.ExtendStreak(chess.StreakState{}, d1)
	if s.Current != 1 || s.Best != 1 {
		t.Fatalf("day 1 streak: %+v", s)
	}

	// Skip Tuesday, play Wednesday (gap=2) -> weekly freeze saves streak!
	d3 := d1.AddDate(0, 0, 2)
	s = chess.ExtendStreak(s, d3)
	if s.Current != 2 || s.FreezeWeek != "2026-12-14" {
		t.Fatalf("expected freeze to save streak, got %+v", s)
	}

	// Skip Thursday, play Friday in same week -> freeze already used, resets to 1.
	d5 := d3.AddDate(0, 0, 2)
	s = chess.ExtendStreak(s, d5)
	if s.Current != 1 || s.Best != 2 {
		t.Fatalf("expected second gap in same week to reset streak, got %+v", s)
	}

	pts, parts := chess.ComputePuzzlePoints(chess.PointsInput{
		Difficulty: "hard", Tier: 1, Solved: true, UsedHint: false,
		SolvedToday: 3, InARow: 4, NewHardest: true, TotalSolved: 100, Seconds: 6,
	})
	// base(20+2) + inARow(15) + hardest(50) + fast(5) + third(20) + total100(100) = 212
	if pts != 212 || len(parts) != 6 {
		t.Fatalf("points = %d (%+v), want 212 with 6 parts", pts, parts)
	}
}

func TestNewlyEarnedAwards(t *testing.T) {
	earned := map[string]bool{"first-win": true}
	fresh := chess.NewlyEarnedAwards(chess.AwardStats{
		TotalWins:            10,
		HasMateWin:           true,
		HasPlayerBrilliant:   true,
		PuzzleBest:           1350,
		PuzzleHistoryCount:   5,
		StreakBest:           7,
		BeatenBotsNormalGame: map[string]bool{"pip": true},
	}, earned)

	want := map[string]bool{
		"first-mate": true, "first-brilliant": true, "wins-10": true,
		"puz-1000": true, "puz-1300": true, "streak-7": true, "beat-pip": true,
	}
	if len(fresh) != len(want) {
		t.Fatalf("fresh awards = %v, want %v", fresh, want)
	}
	for _, id := range fresh {
		if !want[id] {
			t.Fatalf("unexpected award %q", id)
		}
	}
}
