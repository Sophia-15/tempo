package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/sophia/tempo-chess/backend/internal/ai"
	"github.com/sophia/tempo-chess/backend/internal/auth"
	"github.com/sophia/tempo-chess/backend/internal/chesscom"
	"github.com/sophia/tempo-chess/backend/internal/config"
	"github.com/sophia/tempo-chess/backend/internal/game"
	"github.com/sophia/tempo-chess/backend/internal/lesson"
	"github.com/sophia/tempo-chess/backend/internal/lichess"
	"github.com/sophia/tempo-chess/backend/internal/opening"
	"github.com/sophia/tempo-chess/backend/internal/ownpuzzle"
	"github.com/sophia/tempo-chess/backend/internal/platform/httpserver"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
	"github.com/sophia/tempo-chess/backend/internal/player"
	"github.com/sophia/tempo-chess/backend/internal/profile"
	"github.com/sophia/tempo-chess/backend/internal/puzzle"
	"github.com/sophia/tempo-chess/backend/migrations"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelInfo,
	}))
	slog.SetDefault(logger)

	if err := run(logger); err != nil {
		logger.Error("fatal_startup_error", slog.String("error", err.Error()))
		os.Exit(1)
	}
}

func run(logger *slog.Logger) error {
	cfg, err := config.Load(".env")
	if err != nil {
		return err
	}
	if cfg.EnvFileWarning != "" {
		logger.Warn("insecure_env_file_permissions", slog.String("warning", cfg.EnvFileWarning))
	}
	if cfg.EphemeralKeys {
		logger.Warn("using_ephemeral_dev_keys", slog.String("hint", "set TEMPO_SESSION_PEPPER and TEMPO_ENCRYPTION_KEY in .env for persistent sessions"))
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	db, err := sqlite.Open(ctx, sqlite.Options{
		Path:        cfg.DBPath,
		BusyTimeout: 5000,
	})
	if err != nil {
		return err
	}
	defer func() {
		if err := db.Close(); err != nil {
			logger.Error("sqlite_close_error", slog.String("error", err.Error()))
		}
	}()

	applied, err := db.Migrate(ctx, migrations.FS)
	if err != nil {
		return err
	}
	logger.Info("database_ready",
		slog.String("path", cfg.DBPath),
		slog.Int("migrations_applied", applied),
	)

	audit := security.NewAuditLogger(db.Writer, logger)

	authStore := auth.NewStore(db, cfg.SessionPepper)
	var googleProvider auth.IdentityProvider
	if gp := auth.NewGoogleProvider(cfg); gp != nil {
		googleProvider = gp
	}
	authHandler := auth.NewHandler(cfg, authStore, googleProvider, audit, logger)

	playerStore := player.NewStore(db)
	playerHandler := player.NewHandler(cfg, playerStore, audit, logger)

	gameStore := game.NewStore(db)
	gameHandler := game.NewHandler(cfg, gameStore, audit, logger)

	puzzleStore := puzzle.NewStore(db)
	puzzleHandler := puzzle.NewHandler(cfg, puzzleStore, audit, logger)

	ownPuzzleHandler := ownpuzzle.NewHandler(cfg, ownpuzzle.NewStore(db), audit, logger)
	profileHandler := profile.NewHandler(cfg, profile.NewStore(db), audit, logger)

	openingStore := opening.NewStore(db)
	openingHandler := opening.NewHandler(cfg, openingStore, audit, logger)

	lessonStore := lesson.NewStore(db)
	lessonHandler := lesson.NewHandler(cfg, lessonStore, audit, logger)

	chessComSvc := chesscom.NewService(db, chesscom.NewClient())
	chessComHandler := chesscom.NewHandler(cfg, chessComSvc, audit, logger)

	lichessSvc := lichess.NewService(db, lichess.NewClient())
	lichessHandler := lichess.NewHandler(cfg, lichessSvc, audit, logger)

	aiHandler := ai.NewHandler(cfg, ai.NewClient(cfg), ai.NewStore(db), audit, logger)

	router := httpserver.NewRouter(httpserver.Dependencies{
		Config: cfg,
		DB:     db,
		Logger: logger,
		Audit:  audit,
	}, func(api chi.Router) {
		api.Use(auth.Authenticate(cfg, authStore))

		api.Get("/status", func(w http.ResponseWriter, r *http.Request) {
			httpserver.WriteJSON(w, http.StatusOK, map[string]any{
				"service":        "tempo-api",
				"version":        "1.0.0",
				"google_oauth":   cfg.GoogleOAuthEnabled(),
				"ai_enabled":     cfg.AIEnabled(),
				"allowlist_only": len(cfg.AllowedEmails) > 0,
			})
		})

		authHandler.Mount(api)
		playerHandler.Mount(api)
		gameHandler.Mount(api)
		puzzleHandler.Mount(api)
		ownPuzzleHandler.Mount(api)
		profileHandler.Mount(api)
		openingHandler.Mount(api)
		lessonHandler.Mount(api)
		chessComHandler.Mount(api)
		lichessHandler.Mount(api)
		aiHandler.Mount(api)
	})

	srv := httpserver.NewHTTPServer(cfg.Addr, router)

	errCh := make(chan error, 1)
	go func() {
		logger.Info("server_listening",
			slog.String("addr", cfg.Addr),
			slog.String("env", cfg.Env),
			slog.String("public_origin", cfg.PublicOrigin),
			slog.Bool("cookie_secure", cfg.CookieSecure),
			slog.Bool("google_oauth_enabled", cfg.GoogleOAuthEnabled()),
			slog.Bool("allowlist_enabled", len(cfg.AllowedEmails) > 0),
			slog.Bool("static_spa_enabled", cfg.StaticDir != ""),
		)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
		close(errCh)
	}()

	select {
	case err := <-errCh:
		return err
	case <-ctx.Done():
		logger.Info("shutdown_signal_received")
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		return err
	}
	logger.Info("server_stopped_cleanly")
	return nil
}
