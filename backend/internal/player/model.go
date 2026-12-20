package player

// Rating mirrors src/lib/types.ts Rating.
type Rating struct {
	Value   int            `json:"value"`
	RD      float64        `json:"rd"`
	Vol     float64        `json:"vol"`
	Best    int            `json:"best"`
	History []RatingRecord `json:"history,omitempty"`
}

type RatingRecord struct {
	Date  string `json:"date"`
	Value int    `json:"value"`
}

type Streak struct {
	Current    int      `json:"current"`
	Best       int      `json:"best"`
	LastDay    string   `json:"lastDay"`
	FreezeWeek string   `json:"freezeWeek,omitempty"`
	Days       []string `json:"days,omitempty"`
}

type Profile struct {
	ID              string         `json:"id"`
	DisplayName     string         `json:"displayName"`
	Email           string         `json:"email"`
	AvatarURL       string         `json:"avatarUrl"`
	Locale          string         `json:"locale"`
	Timezone        string         `json:"timezone"`
	LocalImportedAt *string        `json:"localImportedAt,omitempty"`
	CreatedAt       string         `json:"createdAt"`
	Rapid           Rating         `json:"rapid"`
	Puzzle          Rating         `json:"puzzle"`
	Streak          Streak         `json:"streak"`
	PuzzlePoints    int            `json:"puzzlePoints"`
	PuzzleBest      *int           `json:"puzzleBest,omitempty"`
	Season          int            `json:"season"`
	RushBest        map[string]int `json:"rushBest"`
}

type ProfilePatch struct {
	DisplayName *string `json:"displayName"`
	Locale      *string `json:"locale"`
	Timezone    *string `json:"timezone"`
}

type Preferences struct {
	Difficulty      string            `json:"difficulty"`
	Sound           bool              `json:"sound"`
	Theme           string            `json:"theme"`
	Board           string            `json:"board"`
	Faces           bool              `json:"faces"`
	Animate         bool              `json:"animate"`
	PuzzleFx        string            `json:"puzzleFx"`
	LiveReview      bool              `json:"liveReview"`
	LiveBadges      bool              `json:"liveBadges"`
	LiveTips        bool              `json:"liveTips"`
	LiveEvalBar     bool              `json:"liveEvalBar"`
	RepertoireTiers map[string]string `json:"repertoireTiers"`
}

type PreferencesPatch struct {
	Difficulty      *string           `json:"difficulty"`
	Sound           *bool             `json:"sound"`
	Theme           *string           `json:"theme"`
	Board           *string           `json:"board"`
	Faces           *bool             `json:"faces"`
	Animate         *bool             `json:"animate"`
	PuzzleFx        *string           `json:"puzzleFx"`
	LiveReview      *bool             `json:"liveReview"`
	LiveBadges      *bool             `json:"liveBadges"`
	LiveTips        *bool             `json:"liveTips"`
	LiveEvalBar     *bool             `json:"liveEvalBar"`
	RepertoireTiers map[string]string `json:"repertoireTiers"`
}

// LocalImportPayload accepts a snapshot exported from the browser's IndexedDB + localStorage.
type LocalImportPayload struct {
	Player         *LocalPlayer              `json:"player,omitempty"`
	Preferences    *PreferencesPatch         `json:"preferences,omitempty"`
	Games          []LocalGame               `json:"games,omitempty"`
	Attempts       []LocalAttempt            `json:"attempts,omitempty"`
	Activity       map[string]LocalDayCounts `json:"activity,omitempty"`
	Lessons        map[string]LocalLesson    `json:"lessons,omitempty"`
	SRS            map[string]LocalSRSCard   `json:"srs,omitempty"`
	Awards         map[string]string         `json:"awards,omitempty"`
	CustomOpenings []LocalCustomOpening      `json:"customOpenings,omitempty"`
	ChessCom       *LocalChessComConnection  `json:"chesscom,omitempty"`
	Lichess        *LocalChessComConnection  `json:"lichess,omitempty"`
}

type LocalPlayer struct {
	ID           string         `json:"id,omitempty"`
	Name         string         `json:"name"`
	CreatedAt    string         `json:"createdAt,omitempty"`
	Rapid        *Rating        `json:"rapid,omitempty"`
	Puzzle       *Rating        `json:"puzzle,omitempty"`
	Streak       *Streak        `json:"streak,omitempty"`
	PuzzlePoints int            `json:"puzzlePoints"`
	PuzzleBest   *int           `json:"puzzleBest,omitempty"`
	Season       int            `json:"season"`
	RushBest     map[string]int `json:"rushBest,omitempty"`
	Settings     *struct {
		Difficulty string `json:"difficulty"`
		Sound      bool   `json:"sound"`
	} `json:"settings,omitempty"`
}

type LocalGame struct {
	ID             string `json:"id"`
	OpponentID     string `json:"opponentId"`
	PlayerColor    string `json:"playerColor"`
	TimeControl    string `json:"timeControl"`
	PGN            string `json:"pgn"`
	Result         string `json:"result"`
	EndReason      string `json:"endReason"`
	PlayedAt       string `json:"playedAt"`
	StartFen       string `json:"startFen,omitempty"`
	RatingAfter    *int   `json:"ratingAfter,omitempty"`
	RatingDelta    *int   `json:"ratingDelta,omitempty"`
	PlayerRating   *int   `json:"playerRating,omitempty"`
	OpponentRating *int   `json:"opponentRating,omitempty"`
	Opening        *struct {
		ECO  string `json:"eco"`
		Name string `json:"name"`
	} `json:"opening,omitempty"`
	Imported *struct {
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
	} `json:"imported,omitempty"`
	Review *struct {
		Engine      string `json:"engine,omitempty"`
		TargetDepth int    `json:"targetDepth,omitempty"`
		Moves       []any  `json:"moves"`
		Accuracy    struct {
			W float64 `json:"w"`
			B float64 `json:"b"`
		} `json:"accuracy"`
	} `json:"review,omitempty"`
}

type LocalAttempt struct {
	ID          int64    `json:"id,omitempty"`
	PuzzleID    string   `json:"puzzleId"`
	Mode        string   `json:"mode"`
	Solved      bool     `json:"solved"`
	UsedHint    bool     `json:"usedHint"`
	Seconds     int      `json:"seconds"`
	RatingDelta int      `json:"ratingDelta"`
	Points      int      `json:"points"`
	At          string   `json:"at"`
	Themes      []string `json:"themes,omitempty"`
	Rating      int      `json:"rating,omitempty"`
}

type LocalDayCounts struct {
	Games   int `json:"games"`
	Puzzles int `json:"puzzles"`
	Lessons int `json:"lessons"`
}

type LocalLesson struct {
	Page   int    `json:"page"`
	Done   bool   `json:"done"`
	DoneAt string `json:"doneAt,omitempty"`
}

type LocalSRSCard struct {
	S          float64 `json:"s"`
	D          float64 `json:"d"`
	Due        string  `json:"due"`
	Last       string  `json:"last"`
	Reps       int     `json:"reps"`
	Lapses     int     `json:"lapses"`
	LastResult string  `json:"lastResult,omitempty"`
}

type LocalCustomOpening struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Side  string `json:"side"`
	Tint  string `json:"tint"`
	Key   string `json:"key"`
	Lines []struct {
		ID    string `json:"id"`
		Name  string `json:"name"`
		Moves string `json:"moves"`
	} `json:"lines"`
}

type LocalChessComConnection struct {
	Username string `json:"username"`
	SyncedAt int64  `json:"syncedAt"`
	Latest   int64  `json:"latest"`
	Floor    int64  `json:"floor"`
}

type ImportSummary struct {
	ImportedGames          int    `json:"importedGames"`
	ImportedAwards         int    `json:"importedAwards"`
	ImportedCustomOpenings int    `json:"importedCustomOpenings"`
	ImportedLessons        int    `json:"importedLessons"`
	ImportedActivityDays   int    `json:"importedActivityDays"`
	ImportedSRS            int    `json:"importedSrs"`
	ImportedAttempts       int    `json:"importedAttempts"`
	ImportedAt             string `json:"importedAt"`
}
