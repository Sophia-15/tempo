package lichess

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
)

var (
	ErrNotConnected = errors.New("no lichess username configured")
	ErrSyncInFlight = errors.New("sync already in progress")

	gameIDRe    = regexp.MustCompile(`^[A-Za-z0-9]{8,12}$`)
	pgnHeaderRe = regexp.MustCompile(`(?m)^\[([A-Za-z0-9_]+)\s+"([^"]*)"\]`)
	moveNumRe   = regexp.MustCompile(`\b1\.`)
)

// Connection mirrors src/lib/lichess.ts Connection.
type Connection struct {
	Username string `json:"username"`
	SyncedAt int64  `json:"syncedAt"` // epoch ms for frontend parity
	Latest   int64  `json:"latest"`   // epoch seconds
	Floor    int64  `json:"floor"`    // epoch seconds
	Status   string `json:"status,omitempty"`
}

// SyncResult is returned by POST /api/v1/integrations/lichess/sync.
type SyncResult struct {
	Connection Connection `json:"connection"`
	Added      int        `json:"added"`
	Skipped    int        `json:"skipped"`
	Empty      bool       `json:"empty"`
}

// Service manages Lichess connections and server-side incremental syncing.
type Service struct {
	db     *sqlite.DB
	client *Client

	mu       sync.Mutex
	inFlight map[string]bool
}

func NewService(db *sqlite.DB, client *Client) *Service {
	if client == nil {
		client = NewClient()
	}
	return &Service{
		db:       db,
		client:   client,
		inFlight: map[string]bool{},
	}
}

func (s *Service) Client() *Client { return s.client }

func (s *Service) GetConnection(ctx context.Context, userID string) (*Connection, error) {
	var c Connection
	var syncedAt sql.NullString
	err := s.db.Reader.QueryRowContext(ctx,
		`SELECT username, synced_at, latest_game_ts, floor_game_ts, status
		 FROM external_connections
		 WHERE user_id = ? AND platform = 'lichess'`,
		userID,
	).Scan(&c.Username, &syncedAt, &c.Latest, &c.Floor, &c.Status)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	if syncedAt.Valid {
		if t, err := time.Parse(time.RFC3339, syncedAt.String); err == nil {
			c.SyncedAt = t.UnixMilli()
		}
	}
	return &c, nil
}

// SetConnection validates the Lichess username format (and resets cursors when changing accounts).
func (s *Service) SetConnection(ctx context.Context, userID, rawUsername string) (*Connection, error) {
	u, err := NormalizeUsername(rawUsername)
	if err != nil {
		return nil, err
	}

	nowStr := time.Now().UTC().Format(time.RFC3339)
	id, err := uuid.NewV7()
	if err != nil {
		return nil, err
	}

	err = s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		_, err := tx.ExecContext(ctx,
			`INSERT INTO external_connections (id, user_id, platform, username, synced_at, latest_game_ts, floor_game_ts, status, last_error, updated_at)
			 VALUES (?, ?, 'lichess', ?, NULL, 0, 0, 'idle', '', ?)
			 ON CONFLICT(user_id, platform) DO UPDATE SET
			   username = excluded.username,
			   synced_at = CASE WHEN lower(external_connections.username) = lower(excluded.username) THEN external_connections.synced_at ELSE NULL END,
			   latest_game_ts = CASE WHEN lower(external_connections.username) = lower(excluded.username) THEN external_connections.latest_game_ts ELSE 0 END,
			   floor_game_ts = CASE WHEN lower(external_connections.username) = lower(excluded.username) THEN external_connections.floor_game_ts ELSE 0 END,
			   status = 'idle',
			   last_error = '',
			   updated_at = excluded.updated_at`,
			id.String(), userID, u, nowStr,
		)
		return err
	})
	if err != nil {
		return nil, err
	}
	return s.GetConnection(ctx, userID)
}

func (s *Service) DeleteConnection(ctx context.Context, userID string) error {
	_, err := s.db.Writer.ExecContext(ctx,
		`DELETE FROM external_connections WHERE user_id = ? AND platform = 'lichess'`,
		userID,
	)
	return err
}

// Sync runs an incremental or bounded Lichess game export on the server, deduplicating natively in SQLite.
func (s *Service) Sync(ctx context.Context, userID string, limit int, incremental bool) (*SyncResult, error) {
	if !s.tryLockUser(userID) {
		return nil, ErrSyncInFlight
	}
	defer s.unlockUser(userID)

	conn, err := s.GetConnection(ctx, userID)
	if err != nil {
		return nil, err
	}
	if conn == nil || conn.Username == "" {
		return nil, ErrNotConnected
	}

	if limit <= 0 || limit > maxGamesPerReq {
		limit = 100
	}

	profile, err := s.client.FetchProfile(ctx, conn.Username)
	if err != nil {
		return nil, err
	}

	var sinceMs int64
	if incremental && conn.Latest > 0 {
		sinceSec := conn.Latest - 86400
		if conn.Floor > sinceSec {
			sinceSec = conn.Floor
		}
		if sinceSec*1000 >= minLichessSinceMs {
			sinceMs = sinceSec * 1000
		}
	}

	fetchMax := limit
	if incremental {
		fetchMax = maxGamesPerReq
	}

	entries, err := s.client.FetchGames(ctx, conn.Username, fetchMax, sinceMs, 0)
	if err != nil {
		return nil, err
	}

	now := time.Now().UTC()
	nowStr := now.Format(time.RFC3339)

	if len(entries) == 0 {
		updated := Connection{
			Username: profile.Username,
			SyncedAt: now.UnixMilli(),
			Latest:   conn.Latest,
			Floor:    conn.Floor,
			Status:   "idle",
		}
		_ = s.saveSyncCursor(ctx, userID, updated, nowStr)
		return &SyncResult{Connection: updated, Empty: conn.SyncedAt == 0 && conn.Latest == 0}, nil
	}

	userLower := strings.ToLower(conn.Username)
	profileLower := strings.ToLower(profile.Username)

	latest := conn.Latest
	floor := conn.Floor
	hasFloor := floor > 0
	skipped := 0
	selected := 0

	var batch []parsedLichessGame
	for _, entry := range entries {
		if !incremental && selected >= limit {
			break
		}
		parsed, ok := parseEntry(entry, userLower, profileLower)
		if !ok {
			skipped++
			continue
		}
		batch = append(batch, parsed)

		cursorSec := entry.CreatedAt / 1000
		if cursorSec <= 0 {
			cursorSec = entry.LastMoveAt / 1000
		}
		if cursorSec > latest {
			latest = cursorSec
		}
		if cursorSec > 0 && (!hasFloor || cursorSec < floor) {
			floor = cursorSec
			hasFloor = true
		}
		selected++
	}

	added := 0
	if len(batch) > 0 {
		ins, err := s.insertBatch(ctx, userID, batch, nowStr)
		if err != nil {
			return nil, err
		}
		added = ins
	}

	finalFloor := floor
	if !incremental && selected < limit && conn.SyncedAt == 0 {
		finalFloor = 0
	}
	updated := Connection{
		Username: profile.Username,
		SyncedAt: now.UnixMilli(),
		Latest:   latest,
		Floor:    finalFloor,
		Status:   "idle",
	}
	if err := s.saveSyncCursor(ctx, userID, updated, nowStr); err != nil {
		return nil, err
	}

	return &SyncResult{
		Connection: updated,
		Added:      added,
		Skipped:    skipped,
		Empty:      false,
	}, nil
}

type parsedLichessGame struct {
	ID          string
	ExternalID  string
	ExternalURL string
	PlayerColor string
	TimeControl string
	TimeClass   string
	Rated       int
	PGN         string
	StartFen    string
	Result      string
	EndReason   string
	ECO         string
	OpeningName string
	White       string
	Black       string
	WhiteElo    *int
	BlackElo    *int
	Site        string
	PlayedAt    string
}

func parseEntry(e GameEntry, userLower, profileLower string) (parsedLichessGame, bool) {
	extID := strings.TrimSpace(e.ID)
	if !gameIDRe.MatchString(extID) {
		return parsedLichessGame{}, false
	}
	if e.Variant != "" && !strings.EqualFold(e.Variant, "standard") {
		return parsedLichessGame{}, false
	}
	pgn := strings.TrimSpace(e.PGN)
	if pgn == "" || !hasMoves(pgn) {
		return parsedLichessGame{}, false
	}

	switch strings.ToLower(e.Status) {
	case "aborted", "nostart", "started", "created":
		return parsedLichessGame{}, false
	}

	tsMs := e.LastMoveAt
	if tsMs <= 0 {
		tsMs = e.CreatedAt
	}
	if tsMs <= 0 {
		return parsedLichessGame{}, false
	}

	headers := map[string]string{}
	for _, m := range pgnHeaderRe.FindAllStringSubmatch(pgn, -1) {
		headers[m[1]] = m[2]
	}

	whiteName, whiteID := playerNameAndID(e.Players.White, headers["White"], "White")
	blackName, blackID := playerNameAndID(e.Players.Black, headers["Black"], "Black")

	var side string
	if matchesUser(whiteID, whiteName, userLower, profileLower) {
		side = "w"
	} else if matchesUser(blackID, blackName, userLower, profileLower) {
		side = "b"
	} else {
		return parsedLichessGame{}, false
	}

	result := resolveResult(e.Winner, e.Status, headers["Result"])
	if result != "1-0" && result != "0-1" && result != "1/2-1/2" {
		return parsedLichessGame{}, false
	}

	endReason := resolveEndReason(e.Status, headers["Termination"], result)

	tc := headers["TimeControl"]
	if tc == "-" || tc == "" {
		if e.Clock != nil {
			tc = fmt.Sprintf("%d+%d", e.Clock.Initial, e.Clock.Increment)
		} else {
			tc = ""
		}
	}

	var startFen string
	if e.InitialFen != "" && !strings.EqualFold(e.InitialFen, "startpos") {
		startFen = e.InitialFen
	} else if headers["SetUp"] != "0" && headers["FEN"] != "" {
		startFen = headers["FEN"]
	}

	eco := headers["ECO"]
	openingName := headers["Opening"]
	if e.Opening != nil {
		if e.Opening.ECO != "" {
			eco = e.Opening.ECO
		}
		if e.Opening.Name != "" {
			openingName = e.Opening.Name
		}
	}

	whiteElo := e.Players.White.Rating
	if whiteElo == nil {
		whiteElo = parseOptInt(headers["WhiteElo"])
	}
	blackElo := e.Players.Black.Rating
	if blackElo == nil {
		blackElo = parseOptInt(headers["BlackElo"])
	}

	timeClass := strings.ToLower(strings.TrimSpace(e.Speed))
	if timeClass == "" {
		timeClass = strings.ToLower(strings.TrimSpace(e.Perf))
	}

	rated := 0
	if e.Rated {
		rated = 1
	}

	return parsedLichessGame{
		ID:          "lichess-" + extID,
		ExternalID:  extID,
		ExternalURL: "https://lichess.org/" + extID,
		PlayerColor: side,
		TimeControl: tc,
		TimeClass:   timeClass,
		Rated:       rated,
		PGN:         pgn,
		StartFen:    startFen,
		Result:      result,
		EndReason:   endReason,
		ECO:         eco,
		OpeningName: openingName,
		White:       whiteName,
		Black:       blackName,
		WhiteElo:    whiteElo,
		BlackElo:    blackElo,
		Site:        "Lichess",
		PlayedAt:    time.UnixMilli(tsMs).UTC().Format(time.RFC3339),
	}, true
}

func playerNameAndID(p GamePlayer, headerName, fallback string) (string, string) {
	if p.User != nil {
		name := strings.TrimSpace(p.User.Name)
		id := strings.ToLower(strings.TrimSpace(p.User.ID))
		if name == "" {
			name = id
		}
		if id == "" {
			id = strings.ToLower(name)
		}
		if name != "" {
			return name, id
		}
	}
	if p.AILevel != nil && *p.AILevel > 0 {
		return fmt.Sprintf("Stockfish level %d", *p.AILevel), ""
	}
	h := strings.TrimSpace(headerName)
	if h != "" && h != "?" {
		return h, strings.ToLower(h)
	}
	return fallback, ""
}

func matchesUser(id, name, userLower, profileLower string) bool {
	if id != "" && (id == userLower || id == profileLower) {
		return true
	}
	nLow := strings.ToLower(name)
	return nLow != "" && (nLow == userLower || nLow == profileLower)
}

func resolveResult(winner, status, headerResult string) string {
	switch strings.ToLower(winner) {
	case "white":
		return "1-0"
	case "black":
		return "0-1"
	}
	switch strings.ToLower(status) {
	case "draw", "stalemate":
		return "1/2-1/2"
	}
	if headerResult == "1-0" || headerResult == "0-1" || headerResult == "1/2-1/2" {
		return headerResult
	}
	return ""
}

func resolveEndReason(status, termination, result string) string {
	switch strings.ToLower(status) {
	case "mate":
		return "mate"
	case "stalemate":
		return "stalemate"
	case "outoftime", "timeout":
		return "time"
	case "draw":
		return "draw"
	case "resign", "cheat", "unknownfinish":
		return "resign"
	}
	term := strings.ToLower(termination)
	switch {
	case strings.Contains(term, "checkmate"):
		return "mate"
	case strings.Contains(term, "stalemate"):
		return "stalemate"
	case strings.Contains(term, "time") || strings.Contains(term, "flag"):
		return "time"
	case result == "1/2-1/2":
		return "draw"
	default:
		return "resign"
	}
}

func hasMoves(pgn string) bool {
	stripped := pgnHeaderRe.ReplaceAllString(pgn, "")
	return moveNumRe.MatchString(stripped)
}

func (s *Service) insertBatch(ctx context.Context, userID string, batch []parsedLichessGame, nowStr string) (int, error) {
	added := 0
	err := s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		stmt, err := tx.PrepareContext(ctx,
			`INSERT OR IGNORE INTO games (
				id, user_id, source, opponent_id, player_color, time_control, time_class, rated,
				pgn, start_fen, result, end_reason, eco_code, opening_name,
				white_name, black_name, white_elo, black_elo, site, external_id, external_url,
				played_at, created_at
			) VALUES (?, ?, 'lichess', 'imported', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		if err != nil {
			return err
		}
		defer stmt.Close()

		for _, g := range batch {
			scopedID := userID + ":" + g.ID
			res, err := stmt.ExecContext(ctx,
				scopedID, userID, g.PlayerColor, nullStr(g.TimeControl), nullStr(g.TimeClass), g.Rated,
				g.PGN, nullStr(g.StartFen), g.Result, g.EndReason, nullStr(g.ECO), nullStr(g.OpeningName),
				nullStr(g.White), nullStr(g.Black), g.WhiteElo, g.BlackElo, nullStr(g.Site),
				g.ExternalID, g.ExternalURL, g.PlayedAt, nowStr,
			)
			if err != nil {
				return err
			}
			if n, _ := res.RowsAffected(); n > 0 {
				added++
			}
		}
		return nil
	})
	return added, err
}

func (s *Service) saveSyncCursor(ctx context.Context, userID string, c Connection, nowStr string) error {
	_, err := s.db.Writer.ExecContext(ctx,
		`UPDATE external_connections
		 SET username = ?, synced_at = ?, latest_game_ts = ?, floor_game_ts = ?, status = ?, last_error = '', updated_at = ?
		 WHERE user_id = ? AND platform = 'lichess'`,
		c.Username, nowStr, c.Latest, c.Floor, c.Status, nowStr, userID,
	)
	return err
}

func (s *Service) tryLockUser(userID string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.inFlight[userID] {
		return false
	}
	s.inFlight[userID] = true
	return true
}

func (s *Service) unlockUser(userID string) {
	s.mu.Lock()
	delete(s.inFlight, userID)
	s.mu.Unlock()
}

func parseOptInt(raw string) *int {
	v, err := strconv.Atoi(strings.TrimSpace(raw))
	if err != nil || v <= 0 {
		return nil
	}
	return &v
}

func nullStr(s string) any {
	if strings.TrimSpace(s) == "" {
		return nil
	}
	return s
}
