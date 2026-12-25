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
	publicDir := flag.String("public", "./seeddata", "path to seeddata directory containing puzzles/, openings/, and explorer/ (pass \"\" to skip)")
	packPath := flag.String("pack", "", "optional path to an additive puzzle pack (.tsv or .tsv.gz)")
	vacuum := flag.Bool("vacuum", false, "run VACUUM after seeding to compact the SQLite file")
	flag.Parse()

	start := time.Now()
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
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

	result := map[string]any{}

	if *publicDir != "" {
		report, err := catalog.SeedFromPublic(ctx, db, *publicDir)
		if err != nil {
			fmt.Fprintf(os.Stderr, "seed failed: %v\n", err)
			os.Exit(1)
		}
		result["catalog"] = report
	}

	if *packPath != "" {
		fmt.Fprintf(os.Stderr, "Importing puzzle pack %s...\n", *packPath)
		packReport, err := catalog.SeedPuzzlePack(ctx, db, *packPath, func(n int) {
			fmt.Fprintf(os.Stderr, "  imported %d puzzles...\n", n)
		})
		if err != nil {
			fmt.Fprintf(os.Stderr, "puzzle pack import failed: %v\n", err)
			os.Exit(1)
		}
		result["puzzlePack"] = packReport
	}

	if *vacuum {
		fmt.Fprintf(os.Stderr, "Running VACUUM to compact %s...\n", *dbPath)
		if _, err := db.Writer.ExecContext(ctx, `VACUUM`); err != nil {
			fmt.Fprintf(os.Stderr, "vacuum failed: %v\n", err)
			os.Exit(1)
		}
	}

	out, _ := json.MarshalIndent(result, "", "  ")
	fmt.Printf("Seed complete in %s:\n%s\n", time.Since(start).Round(time.Millisecond), string(out))
}
