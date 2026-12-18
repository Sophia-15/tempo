package sqlite

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"

	_ "modernc.org/sqlite"
)

// DB wraps dual SQLite connection pools optimized for WAL mode:
//   - Writer: single connection serializing all writes (prevents SQLITE_BUSY).
//   - Reader: concurrent read-only connections taking advantage of WAL snapshots.
type DB struct {
	Writer *sql.DB
	Reader *sql.DB
	path   string
}

// Options configures how the SQLite database is opened and tuned.
type Options struct {
	Path        string
	ReadConns   int
	BusyTimeout int // milliseconds
}

// Open initializes the SQLite database directory (0700), enforces file permissions (0600),
// enables WAL mode with FULL synchronous durability, and opens separate read/write pools.
func Open(ctx context.Context, opts Options) (*DB, error) {
	if opts.Path == "" {
		return nil, errors.New("sqlite: empty database path")
	}
	if opts.BusyTimeout <= 0 {
		opts.BusyTimeout = 5000
	}
	if opts.ReadConns <= 0 {
		opts.ReadConns = max(2, min(runtime.NumCPU(), 4))
	}

	isMemory := opts.Path == ":memory:" || strings.HasPrefix(opts.Path, "file::memory:")
	if !isMemory {
		dir := filepath.Dir(opts.Path)
		if err := os.MkdirAll(dir, 0o700); err != nil {
			return nil, fmt.Errorf("sqlite: create data dir: %w", err)
		}
		if err := enforcePermissions(dir, 0o700); err != nil {
			return nil, err
		}
		// Pre-create file with 0600 so it is never briefly world-readable.
		f, err := os.OpenFile(opts.Path, os.O_RDWR|os.O_CREATE, 0o600)
		if err != nil {
			return nil, fmt.Errorf("sqlite: create db file: %w", err)
		}
		_ = f.Close()
		if err := enforcePermissions(opts.Path, 0o600); err != nil {
			return nil, err
		}
	}

	writerDSN := buildDSN(opts.Path, opts.BusyTimeout, false)
	writer, err := sql.Open("sqlite", writerDSN)
	if err != nil {
		return nil, fmt.Errorf("sqlite: open writer: %w", err)
	}
	// Crucial for SQLite WAL: serialize all writes through a single Go connection.
	writer.SetMaxOpenConns(1)
	writer.SetMaxIdleConns(1)

	if err := initWriterPragmas(ctx, writer, isMemory); err != nil {
		_ = writer.Close()
		return nil, err
	}

	var reader *sql.DB
	if isMemory {
		// In-memory databases are per-connection unless shared cache is used; reuse writer in tests.
		reader = writer
	} else {
		readerDSN := buildDSN(opts.Path, opts.BusyTimeout, true)
		reader, err = sql.Open("sqlite", readerDSN)
		if err != nil {
			_ = writer.Close()
			return nil, fmt.Errorf("sqlite: open reader: %w", err)
		}
		reader.SetMaxOpenConns(opts.ReadConns)
		reader.SetMaxIdleConns(opts.ReadConns)
		if err := reader.PingContext(ctx); err != nil {
			_ = reader.Close()
			_ = writer.Close()
			return nil, fmt.Errorf("sqlite: ping reader: %w", err)
		}
		// Ensure WAL/SHM sidecar files also stay private if created during init.
		for _, suffix := range []string{"-wal", "-shm"} {
			_ = os.Chmod(opts.Path+suffix, 0o600)
		}
	}

	return &DB{Writer: writer, Reader: reader, path: opts.Path}, nil
}

func buildDSN(path string, busyTimeoutMs int, readOnly bool) string {
	if path == ":memory:" {
		return ":memory:?_pragma=foreign_keys(ON)&_pragma=busy_timeout(5000)"
	}
	q := url.Values{}
	q.Add("_pragma", "foreign_keys(ON)")
	q.Add("_pragma", fmt.Sprintf("busy_timeout(%d)", busyTimeoutMs))
	q.Add("_pragma", "temp_store(MEMORY)")
	q.Add("_pragma", "cache_size(-16000)")
	q.Add("_pragma", "mmap_size(67108864)")
	if readOnly {
		q.Set("mode", "ro")
		q.Add("_pragma", "query_only(ON)")
	} else {
		q.Set("mode", "rwc")
		q.Add("_pragma", "journal_mode(WAL)")
		q.Add("_pragma", "synchronous(FULL)")
		q.Set("_txlock", "immediate")
	}
	return "file:" + path + "?" + q.Encode()
}

func initWriterPragmas(ctx context.Context, db *sql.DB, isMemory bool) error {
	if err := db.PingContext(ctx); err != nil {
		return fmt.Errorf("sqlite: ping writer: %w", err)
	}
	if !isMemory {
		var mode string
		if err := db.QueryRowContext(ctx, "PRAGMA journal_mode = WAL").Scan(&mode); err != nil {
			return fmt.Errorf("sqlite: enable WAL: %w", err)
		}
		if !strings.EqualFold(mode, "wal") {
			return fmt.Errorf("sqlite: expected WAL journal_mode, got %q", mode)
		}
		if _, err := db.ExecContext(ctx, "PRAGMA synchronous = FULL"); err != nil {
			return fmt.Errorf("sqlite: set synchronous=FULL: %w", err)
		}
	}
	if _, err := db.ExecContext(ctx, "PRAGMA foreign_keys = ON"); err != nil {
		return fmt.Errorf("sqlite: enable foreign_keys: %w", err)
	}
	return nil
}

func enforcePermissions(path string, want fs.FileMode) error {
	info, err := os.Stat(path)
	if err != nil {
		return fmt.Errorf("sqlite: stat %s: %w", path, err)
	}
	if info.Mode().Perm() != want {
		if err := os.Chmod(path, want); err != nil {
			return fmt.Errorf("sqlite: chmod %s to %o: %w", path, want, err)
		}
	}
	return nil
}

// Ping verifies both reader and writer pools can execute a trivial query.
func (d *DB) Ping(ctx context.Context) error {
	var ok int
	if err := d.Reader.QueryRowContext(ctx, "SELECT 1").Scan(&ok); err != nil {
		return fmt.Errorf("sqlite: reader healthcheck: %w", err)
	}
	if err := d.Writer.QueryRowContext(ctx, "SELECT 1").Scan(&ok); err != nil {
		return fmt.Errorf("sqlite: writer healthcheck: %w", err)
	}
	return nil
}

// WithWriteTx runs fn inside an immediate write transaction, rolling back on error or panic.
func (d *DB) WithWriteTx(ctx context.Context, fn func(tx *sql.Tx) error) error {
	tx, err := d.Writer.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("sqlite: begin write tx: %w", err)
	}
	defer func() {
		if p := recover(); p != nil {
			_ = tx.Rollback()
			panic(p)
		}
	}()
	if err := fn(tx); err != nil {
		_ = tx.Rollback()
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("sqlite: commit write tx: %w", err)
	}
	return nil
}

// Backup creates a consistent hot snapshot of the database using SQLite's VACUUM INTO.
// The destination file must not already exist and is locked down to 0600 permissions.
func (d *DB) Backup(ctx context.Context, destPath string) error {
	if destPath == "" {
		return errors.New("sqlite: empty backup path")
	}
	absDest, err := filepath.Abs(destPath)
	if err != nil {
		return fmt.Errorf("sqlite: resolve backup path: %w", err)
	}
	if err := os.MkdirAll(filepath.Dir(absDest), 0o700); err != nil {
		return fmt.Errorf("sqlite: create backup dir: %w", err)
	}
	if _, err := os.Stat(absDest); err == nil {
		return fmt.Errorf("sqlite: backup destination already exists: %s", absDest)
	}
	if _, err := d.Writer.ExecContext(ctx, "VACUUM INTO ?", absDest); err != nil {
		return fmt.Errorf("sqlite: vacuum into backup: %w", err)
	}
	if err := os.Chmod(absDest, 0o600); err != nil {
		return fmt.Errorf("sqlite: chmod backup: %w", err)
	}
	return nil
}

// Close runs a PASSIVE WAL checkpoint and closes both pools cleanly.
func (d *DB) Close() error {
	var errs []error
	if d.Reader != nil && d.Reader != d.Writer {
		if err := d.Reader.Close(); err != nil {
			errs = append(errs, err)
		}
	}
	if d.Writer != nil {
		_, _ = d.Writer.Exec("PRAGMA wal_checkpoint(TRUNCATE)")
		if err := d.Writer.Close(); err != nil {
			errs = append(errs, err)
		}
	}
	return errors.Join(errs...)
}
