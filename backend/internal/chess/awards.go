package chess

// AwardStats summarizes user metrics evaluated against achievement rules (matching src/lib/awards.ts).
type AwardStats struct {
	TotalWins            int
	HasMateWin           bool
	HasPlayerBrilliant   bool
	PuzzleBest           int
	PuzzleHistoryCount   int
	StreakBest           int
	BeatenBotsNormalGame map[string]bool
}

// NewlyEarnedAwards returns achievement IDs satisfied by stats that are not yet in earned.
func NewlyEarnedAwards(stats AwardStats, earned map[string]bool) []string {
	check := func(id string, cond bool, out *[]string) {
		if cond && !earned[id] {
			*out = append(*out, id)
		}
	}

	var fresh []string
	check("first-win", stats.TotalWins >= 1, &fresh)
	check("first-mate", stats.HasMateWin, &fresh)
	check("first-brilliant", stats.HasPlayerBrilliant, &fresh)
	check("wins-10", stats.TotalWins >= 10, &fresh)
	check("wins-50", stats.TotalWins >= 50, &fresh)
	check("wins-100", stats.TotalWins >= 100, &fresh)
	check("puz-1000", stats.PuzzleBest >= 1000 && stats.PuzzleHistoryCount > 1, &fresh)
	check("puz-1300", stats.PuzzleBest >= 1300, &fresh)
	check("puz-1600", stats.PuzzleBest >= 1600, &fresh)
	check("streak-7", stats.StreakBest >= 7, &fresh)
	check("streak-17", stats.StreakBest >= 17, &fresh)
	check("streak-30", stats.StreakBest >= 30, &fresh)
	check("streak-100", stats.StreakBest >= 100, &fresh)

	for _, botID := range []string{"pip", "mo", "biscuit", "juniper", "rosa", "bruno", "sable", "sage"} {
		check("beat-"+botID, stats.BeatenBotsNormalGame[botID], &fresh)
	}
	return fresh
}
