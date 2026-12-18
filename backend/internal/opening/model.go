package opening

// RepLine mirrors src/lib/repertoire.ts RepLine.
type RepLine struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	Moves     string  `json:"moves"`
	Weight    float64 `json:"weight"`
	Essential bool    `json:"essential"`
}

// Repertoire is the lightweight representation served to clients (without the ~1.8 MB replies table).
type Repertoire struct {
	ID     string    `json:"id"`
	Name   string    `json:"name"`
	Side   string    `json:"side"`
	Tint   string    `json:"tint"`
	Key    string    `json:"key"`
	Custom bool      `json:"custom,omitempty"`
	Lines  []RepLine `json:"lines"`
}

// ListResponse is returned by GET /api/v1/openings.
type ListResponse struct {
	Bands       []int        `json:"bands"`
	Games       int          `json:"games"`
	Repertoires []Repertoire `json:"repertoires"`
}

// ArenaReplyRequest selects an opponent reply weighted by real games in the player's rating band.
type ArenaReplyRequest struct {
	FEN    string   `json:"fen"`
	Tier   string   `json:"tier"` // essentials | full
	Ply    int      `json:"ply"`
	Played []string `json:"played"`
	Rating int      `json:"rating"`
}

// ArenaReplyResponse returns the chosen SAN move (or null if end of line).
type ArenaReplyResponse struct {
	SAN *string `json:"san"`
}

// EcoInfo represents an ECO classification for a position.
type EcoInfo struct {
	ECO  string `json:"eco"`
	Name string `json:"name"`
}

// ExplorerMove summarizes a candidate move from the Lichess explorer database.
type ExplorerMove struct {
	SAN   string `json:"san"`
	White int    `json:"white"`
	Draws int    `json:"draws"`
	Black int    `json:"black"`
}

// ExplorerPosition is returned by GET /api/v1/explorer/position.
type ExplorerPosition struct {
	EPD   string         `json:"epd"`
	White int            `json:"white"`
	Draws int            `json:"draws"`
	Black int            `json:"black"`
	Moves []ExplorerMove `json:"moves"`
}
