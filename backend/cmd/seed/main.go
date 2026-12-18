package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"time"

	"github.com/sophia/tempo-chess/backend/internal/catalog"
	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
	"github.com/sophia/tempo-chess/backend/migrations"
)

func main() {
	dbPath := flag.String("db", "./data/tempo.db", "path to SQLite database")
	publicDir := flag.String("public", "./seeddata", "path to seeddata directory containing puzzles/, openings/, and explorer/")
	flag.Parse()

	start := time.Now()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()

	db, err := sqlite.Open(ctx, sqlite.Options{Path: *dbPath, ReadConns: 1})
	if err != nil {
		fmt.Fprintf(os.Stderr, "open db: %v\n", err)
		os.Exit(1)
	}
	defer db.Close()

	if _, err := db.Migrate(ctx, migrations.FS); err != nil {
		fmt.Fprintf(os.Stderr, "migrate: %v\n", err)
		os.Exit(1)
	}

	report, err := catalog.SeedFromPublic(ctx, db, *publicDir)
	if err != nil {
		fmt.Fprintf(os.Stderr, "seed failed: %v\n", err)
		os.Exit(1)
	}

	out, _ := json.MarshalIndent(report, "", "  ")
	fmt.Printf("Seed complete in %s:\n%s\n", time.Since(start).Round(time.Millisecond), string(out))
}
