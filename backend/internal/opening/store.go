package opening

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"math/rand/v2"
	"strings"

	"github.com/sophia/tempo-chess/backend/internal/catalog"
	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
)

var ErrNotFound = errors.New("not found")

// Store reads openings, repertoires, replies, ECO, and explorer data from SQLite WAL.
type Store struct {
	db *sqlite.DB
}

func NewStore(db *sqlite.DB) *Store {
	return &Store{db: db}
}

// ListRepertoires returns official repertoires plus any custom openings owned by userID.
// The heavyweight opponent replies table stays strictly on the server.
func (s *Store) ListRepertoires(ctx context.Context, userID, side, query string) (*ListResponse, error) {
	bands := []int{0, 1200, 1600, 2000}
	totalGames := 0
	var metaRaw string
	if err := s.db.Reader.QueryRowContext(ctx,
		`SELECT value_json FROM catalog_meta WHERE key = 'repertoires'`,
	).Scan(&metaRaw); err == nil {
		var meta struct {
			Bands []int `json:"bands"`
			Games int   `json:"games"`
		}
		if json.Unmarshal([]byte(metaRaw), &meta) == nil {
			if len(meta.Bands) > 0 {
				bands = meta.Bands
			}
			totalGames = meta.Games
		}
	}

	sqlQuery := `SELECT id, name, side, tint, key_moves, is_custom
		FROM repertoires
		WHERE (owner_user_id IS NULL OR owner_user_id = ?)`
	args := []any{userID}
	if side == "w" || side == "b" {
		sqlQuery += ` AND side = ?`
		args = append(args, side)
	}
	if q := strings.TrimSpace(query); q != "" {
		sqlQuery += ` AND name LIKE ? COLLATE NOCASE`
		args = append(args, "%"+q+"%")
	}
	sqlQuery += ` ORDER BY is_custom ASC, rowid ASC`

	rows, err := s.db.Reader.QueryContext(ctx, sqlQuery, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	reps := make([]Repertoire, 0, 80)
	byID := make(map[string]int, 80)
	for rows.Next() {
		var r Repertoire
		var custom int
		if err := rows.Scan(&r.ID, &r.Name, &r.Side, &r.Tint, &r.Key, &custom); err != nil {
			return nil, err
		}
		r.Custom = custom == 1
		r.Lines = []RepLine{}
		byID[r.ID] = len(reps)
		reps = append(reps, r)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	if len(reps) > 0 {
		lineRows, err := s.db.Reader.QueryContext(ctx,
			`SELECT id, repertoire_id, name, moves, weight, essential
			 FROM repertoire_lines
			 WHERE repertoire_id IN (
				SELECT id FROM repertoires WHERE owner_user_id IS NULL OR owner_user_id = ?
			 )
			 ORDER BY repertoire_id, sort_order ASC`,
			userID,
		)
		if err != nil {
			return nil, err
		}
		defer lineRows.Close()

		for lineRows.Next() {
			var l RepLine
			var repID string
			var ess int
			if err := lineRows.Scan(&l.ID, &repID, &l.Name, &l.Moves, &l.Weight, &ess); err != nil {
				return nil, err
			}
			l.Essential = ess == 1
			if idx, ok := byID[repID]; ok {
				reps[idx].Lines = append(reps[idx].Lines, l)
			}
		}
		if err := lineRows.Err(); err != nil {
			return nil, err
		}
	}

	return &ListResponse{
		Bands:       bands,
		Games:       totalGames,
		Repertoires: reps,
	}, nil
}

// GetRepertoire loads a single repertoire (official or owned by userID) with its lines.
func (s *Store) GetRepertoire(ctx context.Context, repID, userID string) (*Repertoire, error) {
	var r Repertoire
	var custom int
	err := s.db.Reader.QueryRowContext(ctx,
		`SELECT id, name, side, tint, key_moves, is_custom
		 FROM repertoires
		 WHERE id = ? AND (owner_user_id IS NULL OR owner_user_id = ?)`,
		repID, userID,
	).Scan(&r.ID, &r.Name, &r.Side, &r.Tint, &r.Key, &custom)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	r.Custom = custom == 1
	r.Lines = []RepLine{}

	rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT id, name, moves, weight, essential
		 FROM repertoire_lines
		 WHERE repertoire_id = ?
		 ORDER BY sort_order ASC`,
		repID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var l RepLine
		var ess int
		if err := rows.Scan(&l.ID, &l.Name, &l.Moves, &l.Weight, &ess); err != nil {
			return nil, err
		}
		l.Essential = ess == 1
		r.Lines = append(r.Lines, l)
	}
	return &r, rows.Err()
}

// PickArenaReply picks the opponent reply matching src/lib/repertoire.ts pickReply(),
// reading repertoire_replies directly in SQLite so the 1.8 MB reply table stays on the server.
func (s *Store) PickArenaReply(ctx context.Context, repID, userID string, req ArenaReplyRequest) (*string, error) {
	rep, err := s.GetRepertoire(ctx, repID, userID)
	if err != nil {
		return nil, err
	}

	// Filter lines in the requested tier that match the played prefix and have a move at req.Ply.
	seenSAN := map[string]struct{}{}
	sans := make([]string, 0)
	for _, l := range rep.Lines {
		if req.Tier == "essentials" && !l.Essential {
			continue
		}
		moves := strings.Fields(l.Moves)
		if len(moves) <= req.Ply || len(req.Played) > len(moves) {
			continue
		}
		match := true
		for i, p := range req.Played {
			if moves[i] != p {
				match = false
				break
			}
		}
		if !match {
			continue
		}
		nextSAN := moves[req.Ply]
		if _, dup := seenSAN[nextSAN]; !dup {
			seenSAN[nextSAN] = struct{}{}
			sans = append(sans, nextSAN)
		}
	}
	if len(sans) == 0 {
		return nil, nil
	}

	// Determine band index from catalog_meta bands (default [0, 1200, 1600, 2000]).
	bands := []int{0, 1200, 1600, 2000}
	var metaRaw string
	if err := s.db.Reader.QueryRowContext(ctx, `SELECT value_json FROM catalog_meta WHERE key = 'repertoires'`).Scan(&metaRaw); err == nil {
		var meta struct {
			Bands []int `json:"bands"`
		}
		if json.Unmarshal([]byte(metaRaw), &meta) == nil && len(meta.Bands) > 0 {
			bands = meta.Bands
		}
	}
	band := 0
	for i, lo := range bands {
		if req.Rating >= lo {
			band = i
		}
	}

	// Load reply frequencies for posKey (first 4 fields of FEN).
	posKey := posKeyOf(req.FEN)
	replyCounts := map[string][]int{}
	rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT san, band_counts_json FROM repertoire_replies WHERE repertoire_id = ? AND pos_key = ?`,
		repID, posKey,
	)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var san, countsRaw string
			if err := rows.Scan(&san, &countsRaw); err == nil {
				var counts []int
				if json.Unmarshal([]byte(countsRaw), &counts) == nil {
					replyCounts[san] = counts
				}
			}
		}
	}

	// Weighted random selection matching src/lib/repertoire.ts: n + 0.1*all + 0.5.
	weights := make([]float64, len(sans))
	total := 0.0
	for i, san := range sans {
		counts := replyCounts[san]
		n := 0.0
		all := 0.0
		if band < len(counts) {
			n = float64(counts[band])
		}
		for _, c := range counts {
			all += float64(c)
		}
		w := n + 0.1*all + 0.5
		weights[i] = w
		total += w
	}

	x := rand.Float64() * total
	for i, w := range weights {
		x -= w
		if x <= 0 {
			chosen := sans[i]
			return &chosen, nil
		}
	}
	chosen := sans[len(sans)-1]
	return &chosen, nil
}

// LookupEco finds an ECO opening entry for a single FEN.
func (s *Store) LookupEco(ctx context.Context, fen string) (*EcoInfo, error) {
	epd := catalog.NormalizeEPD(fen)
	var info EcoInfo
	err := s.db.Reader.QueryRowContext(ctx,
		`SELECT eco_code, name FROM eco_positions WHERE epd = ?`,
		epd,
	).Scan(&info.ECO, &info.Name)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	return &info, nil
}

// IdentifyEco looks up a batch of FENs in order and returns the deepest named opening + all matched EPDs.
func (s *Store) IdentifyEco(ctx context.Context, fens []string) (*EcoInfo, map[string]EcoInfo, error) {
	matched := map[string]EcoInfo{}
	if len(fens) == 0 {
		return nil, matched, nil
	}

	epds := make([]string, len(fens))
	unique := make([]string, 0, len(fens))
	seen := make(map[string]struct{}, len(fens))
	for i, f := range fens {
		e := catalog.NormalizeEPD(f)
		epds[i] = e
		if _, ok := seen[e]; !ok {
			seen[e] = struct{}{}
			unique = append(unique, e)
		}
	}

	placeholders := strings.Repeat("?,", len(unique))
	placeholders = placeholders[:len(placeholders)-1]
	args := make([]any, len(unique))
	for i, e := range unique {
		args[i] = e
	}

	rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT epd, eco_code, name FROM eco_positions WHERE epd IN (`+placeholders+`)`,
		args...,
	)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()

	for rows.Next() {
		var epd string
		var info EcoInfo
		if err := rows.Scan(&epd, &info.ECO, &info.Name); err != nil {
			return nil, nil, err
		}
		matched[epd] = info
	}
	if err := rows.Err(); err != nil {
		return nil, nil, err
	}

	var deepest *EcoInfo
	for _, e := range epds {
		if info, ok := matched[e]; ok {
			copyInfo := info
			deepest = &copyInfo
		}
	}
	return deepest, matched, nil
}

// LookupExplorer returns Lichess explorer move statistics for a position FEN.
func (s *Store) LookupExplorer(ctx context.Context, fen string) (*ExplorerPosition, error) {
	key := posKeyOf(fen)
	norm := catalog.NormalizeEPD(fen)

	var pos ExplorerPosition
	var movesRaw string
	err := s.db.Reader.QueryRowContext(ctx,
		`SELECT epd, white_wins, draws, black_wins, moves_json
		 FROM explorer_positions
		 WHERE epd = ? OR epd = ?
		 LIMIT 1`,
		key, norm,
	).Scan(&pos.EPD, &pos.White, &pos.Draws, &pos.Black, &movesRaw)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return &ExplorerPosition{EPD: norm, Moves: []ExplorerMove{}}, nil
		}
		return nil, err
	}

	var rawMoves [][]any
	_ = json.Unmarshal([]byte(movesRaw), &rawMoves)
	pos.Moves = make([]ExplorerMove, 0, len(rawMoves))
	for _, row := range rawMoves {
		if len(row) < 4 {
			continue
		}
		san, ok := row[0].(string)
		if !ok {
			continue
		}
		pos.Moves = append(pos.Moves, ExplorerMove{
			SAN:   san,
			White: asInt(row[1]),
			Draws: asInt(row[2]),
			Black: asInt(row[3]),
		})
	}
	return &pos, nil
}

func posKeyOf(fen string) string {
	parts := strings.Fields(fen)
	if len(parts) < 4 {
		return strings.TrimSpace(fen)
	}
	return strings.Join(parts[:4], " ")
}

func asInt(v any) int {
	if f, ok := v.(float64); ok {
		return int(f)
	}
	return 0
}
