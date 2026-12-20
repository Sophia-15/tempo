package game

// OpeningTag mirrors Game.opening in src/lib/types.ts.
type OpeningTag struct {
	ECO  string `json:"eco"`
	Name string `json:"name"`
}

// ImportedMeta mirrors Game.imported in src/lib/types.ts.
type ImportedMeta struct {
	White       string `json:"white"`
	Black       string `json:"black"`
	WhiteElo    *int   `json:"whiteElo,omitempty"`
	BlackElo    *int   `json:"blackElo,omitempty"`
	Site        string `json:"site,omitempty"`
	Source      string `json:"source,omitempty"`
	ExternalID  string `json:"externalId,omitempty"`
	ExternalURL string `json:"externalUrl,omitempty"`
	TimeClass   string `json:"timeClass,omitempty"`
	Rated       *bool  `json:"rated,omitempty"`
}

// ReviewMove mirrors Game.review.moves[i] and classify.ts ReviewMove.
type ReviewMove struct {
	SAN       string   `json:"san"`
	FEN       string   `json:"fen"`
	FENBefore string   `json:"fenBefore,omitempty"`
	EvalCp    int      `json:"evalCp"`
	Mate      *int     `json:"mate,omitempty"`
	Best      string   `json:"best"`
	Rating    string   `json:"rating"`
	Loss      float64  `json:"loss,omitempty"`
	UCI       string   `json:"uci,omitempty"`
	BestSAN   string   `json:"bestSan,omitempty"`
	BestUCI   string   `json:"bestUci,omitempty"`
	BestPV    []string `json:"bestPv,omitempty"`
	WinAfter  float64  `json:"winAfter,omitempty"`
	Color     string   `json:"color,omitempty"`
}

// ReviewAccuracy mirrors Game.review.accuracy.
type ReviewAccuracy struct {
	W float64 `json:"w"`
	B float64 `json:"b"`
}

// Review mirrors Game.review in src/lib/types.ts.
type Review struct {
	Engine      string         `json:"engine,omitempty"`
	TargetDepth int            `json:"targetDepth,omitempty"`
	Moves       []ReviewMove   `json:"moves"`
	Accuracy    ReviewAccuracy `json:"accuracy"`
}

// ReviewSummary is returned on list endpoints (without heavyweight moves array).
type ReviewSummary struct {
	Accuracy   ReviewAccuracy `json:"accuracy"`
	BrilliantW int            `json:"brilliantW"`
	BrilliantB int            `json:"brilliantB"`
	GreatW     int            `json:"greatW"`
	GreatB     int            `json:"greatB"`
	BlunderW   int            `json:"blunderW"`
	BlunderB   int            `json:"blunderB"`
}

// Game mirrors src/lib/types.ts Game.
type Game struct {
	ID             string         `json:"id"`
	OpponentID     string         `json:"opponentId"`
	PlayerColor    string         `json:"playerColor"`
	TimeControl    *string        `json:"timeControl"`
	PGN            string         `json:"pgn"`
	Result         string         `json:"result"`
	EndReason      string         `json:"endReason"`
	Opening        *OpeningTag    `json:"opening,omitempty"`
	PlayedAt       string         `json:"playedAt"`
	StartFen       string         `json:"startFen,omitempty"`
	RatingAfter    *int           `json:"ratingAfter,omitempty"`
	RatingDelta    *int           `json:"ratingDelta,omitempty"`
	PlayerRating   *int           `json:"playerRating,omitempty"`
	OpponentRating *int           `json:"opponentRating,omitempty"`
	Imported       *ImportedMeta  `json:"imported,omitempty"`
	Review         *Review        `json:"review,omitempty"`
	ReviewSummary  *ReviewSummary `json:"reviewSummary,omitempty"`
}

// ListFilters filters GET /api/v1/games.
type ListFilters struct {
	Source    string // tempo | chesscom | lichess | pgn
	TimeClass string
	Color     string // w | b
	Outcome   string // win | loss | draw | unfinished
	Cursor    string // playedAt|id
	Limit     int
}

// CreateResult is returned by POST /api/v1/games.
type CreateResult struct {
	Game        Game     `json:"game"`
	RapidValue  int      `json:"rapidValue"`
	RapidRD     float64  `json:"rapidRd"`
	RapidVol    float64  `json:"rapidVol"`
	RapidBest   int      `json:"rapidBest"`
	FreshAwards []string `json:"freshAwards"`
}
