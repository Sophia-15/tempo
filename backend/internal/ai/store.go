package ai

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
)

type Store struct {
	db *sqlite.DB
}

func NewStore(db *sqlite.DB) *Store {
	return &Store{db: db}
}

func (s *Store) GetCached(ctx context.Context, puzzleID, lang string) (*WalkthroughCopy, error) {
	if s == nil || s.db == nil || puzzleID == "" {
		return nil, nil
	}
	var raw string
	err := s.db.Reader.QueryRowContext(ctx,
		`SELECT data_json FROM puzzle_explanations WHERE puzzle_id = ? AND lang = ?`,
		puzzleID, lang,
	).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var out WalkthroughCopy
	if err := json.Unmarshal([]byte(raw), &out); err != nil {
		return nil, nil
	}
	return &out, nil
}

func (s *Store) SaveCached(ctx context.Context, puzzleID, lang string, data WalkthroughCopy) error {
	if s == nil || s.db == nil || puzzleID == "" {
		return nil
	}
	b, err := json.Marshal(data)
	if err != nil {
		return err
	}
	now := time.Now().UTC().Format(time.RFC3339)
	_, err = s.db.Writer.ExecContext(ctx,
		`INSERT INTO puzzle_explanations (puzzle_id, lang, data_json, created_at)
		 VALUES (?, ?, ?, ?)
		 ON CONFLICT(puzzle_id, lang) DO UPDATE SET
		   data_json = excluded.data_json,
		   created_at = excluded.created_at`,
		puzzleID, lang, string(b), now,
	)
	return err
}
