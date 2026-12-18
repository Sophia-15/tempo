package puzzle

// Puzzle mirrors src/lib/types.ts Puzzle.
type Puzzle struct {
	ID     string   `json:"id"`
	FEN    string   `json:"fen"`
	Moves  []string `json:"moves"`
	Rating int      `json:"rating"`
	Themes []string `json:"themes"`
}

// DailyResponse is returned by GET /api/v1/puzzles/daily.
type DailyResponse struct {
	Day       string `json:"day"`
	Puzzle    Puzzle `json:"puzzle"`
	Solved    bool   `json:"solved"`
	Attempted bool   `json:"attempted"`
}

// NextQuery defines filters for GET /api/v1/puzzles/next and GET /api/v1/puzzles/count.
type NextQuery struct {
	Mode       string // rated | custom | opening
	Target     int
	Difficulty string // standard | hard | extra | random
	MinRating  int
	MaxRating  int
	Themes     []string
	RepID      string
	IncludeIDs []string
	Exclude    map[string]struct{}
	UserID     string
}
