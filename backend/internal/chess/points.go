package chess

import "math"

// Puzzle Points / XP tiers (mirrors src/lib/points.ts).
const (
	TiersCount     = 6 // Wood, Stone, Bronze, Silver, Gold, Legend
	LevelsPerTier  = 20
)

func LevelCost(level, tier int) int {
	return int(math.Round(100.0 * (1.0 + 0.15*float64(level-1)) * (1.0 + 0.5*float64(tier))))
}

var SeasonPoints = func() int {
	s := 0
	for t := 0; t < TiersCount; t++ {
		for n := 1; n <= LevelsPerTier; n++ {
			s += LevelCost(n, t)
		}
	}
	return s
}()

type TierPosition struct {
	Season int `json:"season"`
	Tier   int `json:"tier"`
	Level  int `json:"level"`
	Into   int `json:"into"`
	Need   int `json:"need"`
}

func ComputeTierPosition(points int) TierPosition {
	if points < 0 {
		points = 0
	}
	season := points / SeasonPoints
	left := points - season*SeasonPoints
	for t := 0; t < TiersCount; t++ {
		for n := 1; n <= LevelsPerTier; n++ {
			c := LevelCost(n, t)
			if left < c {
				return TierPosition{Season: season, Tier: t, Level: n, Into: left, Need: c}
			}
			left -= c
		}
	}
	return TierPosition{Season: season + 1, Tier: 0, Level: 1, Into: 0, Need: LevelCost(1, 0)}
}

type PointsInput struct {
	Difficulty   string
	Tier         int
	Solved       bool
	UsedHint     bool
	CorrectMoves int
	SolvedToday  int
	InARow       int
	NewHardest   bool
	TotalSolved  int
	Seconds      int
}

type PointPart struct {
	Kind  string `json:"kind"`
	Value int    `json:"value,omitempty"`
	Pts   int    `json:"pts"`
}

func ComputePuzzlePoints(in PointsInput) (int, []PointPart) {
	if !in.Solved {
		return 0, nil
	}
	var parts []PointPart
	if in.UsedHint {
		pts := in.CorrectMoves
		if pts < 1 {
			pts = 1
		}
		parts = append(parts, PointPart{Kind: "withHelp", Pts: pts})
	} else {
		base := 15
		switch in.Difficulty {
		case "hard":
			base = 20
		case "extra":
			base = 26
		}
		base += 2 * in.Tier
		parts = append(parts, PointPart{Kind: "solved", Pts: base})

		if in.InARow > 1 {
			bonus := 5 * (in.InARow - 1)
			if bonus > 25 {
				bonus = 25
			}
			parts = append(parts, PointPart{Kind: "inARow", Value: in.InARow, Pts: bonus})
		}
		if in.NewHardest {
			parts = append(parts, PointPart{Kind: "hardest", Pts: 50})
		}
		if in.Seconds < 10 {
			parts = append(parts, PointPart{Kind: "fast", Pts: 5})
		}
	}
	if in.SolvedToday == 3 {
		parts = append(parts, PointPart{Kind: "third", Pts: 20})
	}
	switch in.TotalSolved {
	case 100, 200, 500, 1000:
		parts = append(parts, PointPart{Kind: "total", Value: in.TotalSolved, Pts: 100})
	}

	total := 0
	for _, p := range parts {
		total += p.Pts
	}
	return total, parts
}
