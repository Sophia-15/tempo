package main

import (
	"context"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
)

func main() {
	src := flag.String("db", "./data/tempo.db", "path to source SQLite database")
	out := flag.String("out", "", "path to destination backup file (defaults to ./data/backups/tempo-YYYYMMDD-HHMMSS.db)")
	flag.Parse()

	dest := *out
	if dest == "" {
		stamp := time.Now().UTC().Format("20060102-150405")
		dest = filepath.Join(filepath.Dir(*src), "backups", fmt.Sprintf("tempo-%s.db", stamp))
	}

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()

	db, err := sqlite.Open(ctx, sqlite.Options{Path: *src, ReadConns: 1})
	if err != nil {
		fmt.Fprintf(os.Stderr, "open db: %v\n", err)
		os.Exit(1)
	}
	defer db.Close()

	if err := db.Backup(ctx, dest); err != nil {
		fmt.Fprintf(os.Stderr, "backup failed: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("backup created securely (0600): %s\n", dest)
}
