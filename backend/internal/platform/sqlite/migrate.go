package sqlite

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"fmt"
	"io/fs"
	"sort"
	"strings"
	"time"
)

// Migrate applies all pending *.sql migrations from fsys in lexicographical order.
// Previously applied migrations have their SHA-256 checksums verified to prevent drift.
func (d *DB) Migrate(ctx context.Context, fsys fs.FS) (int, error) {
	const createTable = `
		CREATE TABLE IF NOT EXISTS schema_migrations (
			version    TEXT PRIMARY KEY,
			checksum   TEXT NOT NULL,
			applied_at TEXT NOT NULL
		) WITHOUT ROWID;
	`
	if _, err := d.Writer.ExecContext(ctx, createTable); err != nil {
		return 0, fmt.Errorf("migrate: ensure schema_migrations: %w", err)
	}

	entries, err := fs.ReadDir(fsys, ".")
	if err != nil {
		return 0, fmt.Errorf("migrate: read dir: %w", err)
	}
	var files []string
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".sql") {
			files = append(files, e.Name())
		}
	}
	sort.Strings(files)

	applied := 0
	for _, name := range files {
		raw, err := fs.ReadFile(fsys, name)
		if err != nil {
			return applied, fmt.Errorf("migrate: read %s: %w", name, err)
		}
		sum := sha256.Sum256(raw)
		checksum := hex.EncodeToString(sum[:])

		var existingChecksum string
		err = d.Writer.QueryRowContext(ctx, "SELECT checksum FROM schema_migrations WHERE version = ?", name).Scan(&existingChecksum)
		if err == nil {
			if existingChecksum != checksum {
				return applied, fmt.Errorf("migrate: checksum mismatch for %s (already applied migration was modified)", name)
			}
			continue
		}
		if err != sql.ErrNoRows {
			return applied, fmt.Errorf("migrate: check %s: %w", name, err)
		}

		err = d.WithWriteTx(ctx, func(tx *sql.Tx) error {
			if _, err := tx.ExecContext(ctx, string(raw)); err != nil {
				return fmt.Errorf("exec %s: %w", name, err)
			}
			_, err := tx.ExecContext(
				ctx,
				"INSERT INTO schema_migrations (version, checksum, applied_at) VALUES (?, ?, ?)",
				name,
				checksum,
				time.Now().UTC().Format(time.RFC3339),
			)
			return err
		})
		if err != nil {
			return applied, fmt.Errorf("migrate: apply %s: %w", name, err)
		}
		applied++
	}

	return applied, nil
}
