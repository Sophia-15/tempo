package chesscom

import (
	"context"
	"database/sql"
	"errors"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
)

var (
	ErrNotConnected = errors.New("no chess.com username configured")
	ErrSyncInFlight = errors.New("sync already in progress")

	gameLinkRe  = regexp.MustCompile(`(?i)^https://(?:www\.)?chess\.com/game/(live|daily)/(\d+)(?:[/?#]|$)`)
	pgnHeaderRe = regexp.MustCompile(`(?m)^\[([A-Za-z0-9_]+)\s+"([^"]*)"\]`)
)

// Connection mirrors src/lib/chesscom.ts Connection.
type Connection struct {
	Username string `json:"username"`
	SyncedAt int64  `json:"syncedAt"` // epoch ms for frontend parity
	Latest   int64  `json:"latest"`
	Floor    int64  `json:"floor"`
	Status   string `json:"status,omitempty"`
}

// SyncResult is returned by POST /api/v1/integrations/chesscom/sync.
type SyncResult struct {
	Connection Connection `json:"connection"`
	Added      int        `json:"added"`
	Skipped    int        `json:"skipped"`
	Empty      bool       `json:"empty"`
}

// Service manages Chess.com connections and server-side incremental syncing.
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
		 WHERE user_id = ? AND platform = 'chesscom'`,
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

// SetConnection validates the Chess.com username format (and resets cursors when changing accounts).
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
			 VALUES (?, ?, 'chesscom', ?, NULL, 0, 0, 'idle', '', ?)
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
		`DELETE FROM external_connections WHERE user_id = ? AND platform = 'chesscom'`,
		userID,
	)
	return err
}

// Sync runs an incremental or bounded Chess.com archive sync on the server, deduplicating natively in SQLite.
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

	if limit <= 0 || limit > 500 {
		limit = 100
	}

	profile, err := s.client.FetchProfile(ctx, conn.Username)
	if err != nil {
		return nil, err
	}
	archives, err := s.client.FetchArchives(ctx, conn.Username)
	if err != nil {
		return nil, err
	}

	userLower := strings.ToLower(conn.Username)
	profileLower := strings.ToLower(profile.Username)

	now := time.Now().UTC()
	nowStr := now.Format(time.RFC3339)

	if len(archives) == 0 {
		updated := Connection{Username: profile.Username, SyncedAt: now.UnixMilli(), Latest: conn.Latest, Floor: conn.Floor, Status: "idle"}
		_ = s.saveSyncCursor(ctx, userID, updated, nowStr)
		return &SyncResult{Connection: updated, Empty: true}, nil
	}

	// Sort archive URLs newest-first.
	sortedArchives := append([]string(nil), archives...)
	sort.Slice(sortedArchives, func(i, j int) bool { return sortedArchives[i] > sortedArchives[j] })

	var since int64
	if incremental && conn.Latest > 0 {
		since = conn.Latest - 86400
		if conn.Floor > since {
			since = conn.Floor
		}
	}
	oldestMonth := ""
	if since > 0 {
		oldestMonth = time.Unix(since, 0).UTC().Format("2006/01")
	}

	latest := conn.Latest
	floor := conn.Floor
	hasFloor := floor > 0
	added, skipped, selected := 0, 0, 0

	for _, arcURL := range sortedArchives {
		m := archiveEndRe.FindStringSubmatch(arcURL)
		if len(m) < 2 {
			continue
		}
		month := m[1]
		if oldestMonth != "" && month < oldestMonth {
			break
		}
		if !incremental && selected >= limit {
			break
		}

		entries, err := s.client.FetchMonth(ctx, conn.Username, month)
		if err != nil {
			return nil, err
		}
		sort.Slice(entries, func(i, j int) bool { return entries[i].EndTime > entries[j].EndTime })

		var batch []parsedChessComGame
		for _, entry := range entries {
			if (!incremental && selected >= limit) || (since > 0 && entry.EndTime < since) {
				break
			}
			extID, extURL, ok := parseGameLink(entry.URL)
			if !ok || entry.Rules != "chess" || strings.TrimSpace(entry.PGN) == "" || entry.EndTime <= 0 {
				skipped++
				continue
			}

			parsed, ok := parseEntryPGN(entry, extID, extURL, userLower, profileLower)
			if !ok {
				skipped++
				continue
			}
			batch = append(batch, parsed)

			if entry.EndTime > latest {
				latest = entry.EndTime
			}
			if !hasFloor || entry.EndTime < floor {
				floor = entry.EndTime
				hasFloor = true
			}
			selected++
		}

		if len(batch) > 0 {
			ins, err := s.insertBatch(ctx, userID, batch, nowStr)
			if err != nil {
				return nil, err
			}
			added += ins
		}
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

type parsedChessComGame struct {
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

func parseEntryPGN(e GameEntry, extID, extURL, userLower, profileLower string) (parsedChessComGame, bool) {
	headers := map[string]string{}
	for _, m := range pgnHeaderRe.FindAllStringSubmatch(e.PGN, -1) {
		headers[m[1]] = m[2]
	}

	white := strings.TrimSpace(headers["White"])
	black := strings.TrimSpace(headers["Black"])
	wLow, bLow := strings.ToLower(white), strings.ToLower(black)

	var side string
	if wLow == userLower || wLow == profileLower {
		side = "w"
	} else if bLow == userLower || bLow == profileLower {
		side = "b"
	} else {
		return parsedChessComGame{}, false
	}

	result := headers["Result"]
	if result != "1-0" && result != "0-1" && result != "1/2-1/2" {
		return parsedChessComGame{}, false
	}

	term := strings.ToLower(headers["Termination"])
	endReason := "resign"
	switch {
	case strings.Contains(term, "checkmate"):
		endReason = "mate"
	case strings.Contains(term, "stalemate"):
		endReason = "stalemate"
	case strings.Contains(term, "time") || strings.Contains(term, "flag"):
		endReason = "time"
	case result == "1/2-1/2":
		endReason = "draw"
	}

	tc := headers["TimeControl"]
	if tc == "-" {
		tc = ""
	}
	var startFen string
	if headers["SetUp"] != "0" && headers["FEN"] != "" {
		startFen = headers["FEN"]
	}
	eco := headers["ECO"]
	openingName := extractOpeningFromECOUrl(headers["ECOUrl"])

	rated := 0
	if e.Rated {
		rated = 1
	}

	return parsedChessComGame{
		ID:          "chesscom-" + extID,
		ExternalID:  extID,
		ExternalURL: extURL,
		PlayerColor: side,
		TimeControl: tc,
		TimeClass:   e.TimeClass,
		Rated:       rated,
		PGN:         e.PGN,
		StartFen:    startFen,
		Result:      result,
		EndReason:   endReason,
		ECO:         eco,
		OpeningName: openingName,
		White:       white,
		Black:       black,
		WhiteElo:    parseOptInt(headers["WhiteElo"]),
		BlackElo:    parseOptInt(headers["BlackElo"]),
		Site:        headers["Site"],
		PlayedAt:    time.Unix(e.EndTime, 0).UTC().Format(time.RFC3339),
	}, true
}

func (s *Service) insertBatch(ctx context.Context, userID string, batch []parsedChessComGame, nowStr string) (int, error) {
	added := 0
	err := s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		stmt, err := tx.PrepareContext(ctx,
			`INSERT OR IGNORE INTO games (
				id, user_id, source, opponent_id, player_color, time_control, time_class, rated,
				pgn, start_fen, result, end_reason, eco_code, opening_name,
				white_name, black_name, white_elo, black_elo, site, external_id, external_url,
				played_at, created_at
			) VALUES (?, ?, 'chesscom', 'imported', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
		 WHERE user_id = ? AND platform = 'chesscom'`,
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

func parseGameLink(raw string) (extID, canonicalURL string, ok bool) {
	m := gameLinkRe.FindStringSubmatch(strings.TrimSpace(raw))
	if len(m) < 3 {
		return "", "", false
	}
	kind := strings.ToLower(m[1])
	num := m[2]
	return kind + "-" + num, "https://www.chess.com/game/" + kind + "/" + num, true
}

func extractOpeningFromECOUrl(raw string) string {
	if raw == "" {
		return ""
	}
	idx := strings.LastIndex(raw, "/openings/")
	if idx < 0 {
		return ""
	}
	slug := raw[idx+len("/openings/"):]
	// Trim move suffix like -2...Nc6-3.Bb5
	if i := strings.IndexAny(slug, "0123456789"); i > 2 {
		slug = strings.TrimRight(slug[:i], "-")
	}
	return strings.TrimSpace(strings.ReplaceAll(slug, "-", " "))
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
