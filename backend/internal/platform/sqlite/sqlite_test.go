package sqlite_test

import (
	"context"
	"database/sql"
	"os"
	"path/filepath"
	"testing"

	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
	"github.com/sophia/tempo-chess/backend/migrations"
)

func TestOpenMigrateBackupPermissions(t *testing.T) {
	ctx := context.Background()
	tmpDir := t.TempDir()
	dbDir := filepath.Join(tmpDir, "private-data")
	dbPath := filepath.Join(dbDir, "tempo.db")

	db, err := sqlite.Open(ctx, sqlite.Options{Path: dbPath, ReadConns: 2})
	if err != nil {
		t.Fatalf("Open failed: %v", err)
	}
	defer db.Close()

	// Verify strict permissions on directory (0700) and DB file (0600).
	dirInfo, err := os.Stat(dbDir)
	if err != nil {
		t.Fatalf("stat db dir: %v", err)
	}
	if perm := dirInfo.Mode().Perm(); perm != 0o700 {
		t.Fatalf("expected dir perm 0700, got %04o", perm)
	}
	fileInfo, err := os.Stat(dbPath)
	if err != nil {
		t.Fatalf("stat db file: %v", err)
	}
	if perm := fileInfo.Mode().Perm(); perm != 0o600 {
		t.Fatalf("expected db file perm 0600, got %04o", perm)
	}

	// Verify WAL mode and foreign_keys=ON.
	var journalMode string
	if err := db.Writer.QueryRowContext(ctx, "PRAGMA journal_mode").Scan(&journalMode); err != nil {
		t.Fatalf("pragma journal_mode: %v", err)
	}
	if journalMode != "wal" {
		t.Fatalf("expected wal mode, got %q", journalMode)
	}
	var fk int
	if err := db.Writer.QueryRowContext(ctx, "PRAGMA foreign_keys").Scan(&fk); err != nil {
		t.Fatalf("pragma foreign_keys: %v", err)
	}
	if fk != 1 {
		t.Fatalf("expected foreign_keys=1, got %d", fk)
	}

	// Apply embedded migrations and confirm idempotency.
	n1, err := db.Migrate(ctx, migrations.FS)
	if err != nil {
		t.Fatalf("first Migrate failed: %v", err)
	}
	if n1 < 1 {
		t.Fatalf("expected >=1 migration applied, got %d", n1)
	}
	n2, err := db.Migrate(ctx, migrations.FS)
	if err != nil {
		t.Fatalf("second Migrate failed: %v", err)
	}
	if n2 != 0 {
		t.Fatalf("expected 0 migrations on second run, got %d", n2)
	}

	// Verify write transaction + reader pool visibility.
	err = db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		_, err := tx.ExecContext(ctx,
			`INSERT INTO eco_positions (epd, eco_code, name) VALUES (?, ?, ?)`,
			"rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -",
			"B00",
			"King's Pawn Opening",
		)
		return err
	})
	if err != nil {
		t.Fatalf("WithWriteTx insert failed: %v", err)
	}

	var ecoName string
	if err := db.Reader.QueryRowContext(ctx,
		"SELECT name FROM eco_positions WHERE eco_code = ?", "B00",
	).Scan(&ecoName); err != nil {
		t.Fatalf("reader query failed: %v", err)
	}
	if ecoName != "King's Pawn Opening" {
		t.Fatalf("unexpected eco name: %q", ecoName)
	}

	// Verify reader pool enforces read-only mode.
	if _, err := db.Reader.ExecContext(ctx, "DELETE FROM eco_positions"); err == nil {
		t.Fatal("expected reader pool to reject write query")
	}

	// Verify hot VACUUM INTO backup creates a private 0600 copy.
	backupPath := filepath.Join(tmpDir, "backups", "tempo-backup.db")
	if err := db.Backup(ctx, backupPath); err != nil {
		t.Fatalf("Backup failed: %v", err)
	}
	bInfo, err := os.Stat(backupPath)
	if err != nil {
		t.Fatalf("stat backup: %v", err)
	}
	if perm := bInfo.Mode().Perm(); perm != 0o600 {
		t.Fatalf("expected backup perm 0600, got %04o", perm)
	}
}
