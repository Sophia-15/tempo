package httpserver

import (
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"golang.org/x/time/rate"

	"github.com/sophia/tempo-chess/backend/internal/config"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
)

// Dependencies groups shared infrastructure injected into the HTTP router.
type Dependencies struct {
	Config *config.Config
	DB     *sqlite.DB
	Logger *slog.Logger
	Audit  *security.AuditLogger
}

// NewRouter constructs the hardened chi router with healthchecks, API namespace, and optional SPA static serving.
func NewRouter(deps Dependencies, mountAPI func(r chi.Router)) http.Handler {
	r := chi.NewRouter()

	generalLimiter := security.NewKeyedRateLimiter(rate.Every(500*time.Millisecond), 60, 10*time.Minute, 4096)

	r.Use(DecodedPath)
	r.Use(RequestID)
	r.Use(Recover(deps.Logger))
	r.Use(AccessLog(deps.Logger, deps.Config.TrustedProxies))
	r.Use(SecurityHeaders(deps.Config))
	r.Use(CORS(deps.Config))
	r.Use(OriginGuard(deps.Config, deps.Audit))

	// Liveness probe: process is up.
	r.Get("/healthz", func(w http.ResponseWriter, r *http.Request) {
		WriteJSON(w, http.StatusOK, map[string]any{
			"status": "ok",
		})
	})

	// Readiness probe: SQLite WAL reader & writer pools are responsive.
	r.Get("/readyz", func(w http.ResponseWriter, r *http.Request) {
		if err := deps.DB.Ping(r.Context()); err != nil {
			deps.Logger.ErrorContext(r.Context(), "readiness_check_failed", slog.String("error", err.Error()))
			WriteProblem(w, r, http.StatusServiceUnavailable, "database-unavailable", "Database is not ready.")
			return
		}
		WriteJSON(w, http.StatusOK, map[string]any{
			"status":   "ready",
			"database": "sqlite-wal",
		})
	})

	r.Route("/api/v1", func(api chi.Router) {
		api.Use(RateLimit(generalLimiter, "api_general", deps.Config.TrustedProxies, deps.Audit))
		if mountAPI != nil {
			mountAPI(api)
		}
		api.NotFound(func(w http.ResponseWriter, r *http.Request) {
			WriteProblem(w, r, http.StatusNotFound, "not-found", "The requested API endpoint does not exist.")
		})
		api.MethodNotAllowed(func(w http.ResponseWriter, r *http.Request) {
			WriteProblem(w, r, http.StatusMethodNotAllowed, "method-not-allowed", "HTTP method not allowed for this endpoint.")
		})
	})

	// Optional single-binary SPA serving for Termux (same-origin API + frontend).
	if deps.Config.StaticDir != "" {
		r.NotFound(spaHandler(deps.Config.StaticDir))
	}

	return r
}

// DecodedPath makes chi match on the decoded path. Browsers send the ":" of imported game ids as "%3A",
// and chi would hand that raw text to the handlers, which then find no such game.
func DecodedPath(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.RawPath != "" {
			u := *r.URL
			u.RawPath = ""
			r2 := *r
			r2.URL = &u
			r = &r2
		}
		next.ServeHTTP(w, r)
	})
}

// NewHTTPServer builds an http.Server with defensive timeouts against slowloris and resource exhaustion.
func NewHTTPServer(addr string, handler http.Handler) *http.Server {
	return &http.Server{
		Addr:              addr,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    64 << 10, // 64 KiB
	}
}

func spaHandler(staticDir string) http.HandlerFunc {
	absRoot, _ := filepath.Abs(staticDir)
	fsServer := http.FileServer(http.Dir(absRoot))
	return func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			WriteProblem(w, r, http.StatusNotFound, "not-found", "The requested API endpoint does not exist.")
			return
		}
		cleaned := filepath.Clean(strings.TrimPrefix(r.URL.Path, "/"))
		candidate := filepath.Join(absRoot, cleaned)
		// Prevent path traversal outside staticDir.
		if !strings.HasPrefix(candidate, absRoot+string(os.PathSeparator)) && candidate != absRoot {
			WriteProblem(w, r, http.StatusBadRequest, "invalid-path", "Invalid path.")
			return
		}
		if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
			if strings.HasPrefix(r.URL.Path, "/assets/") {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			}
			fsServer.ServeHTTP(w, r)
			return
		}
		http.ServeFile(w, r, filepath.Join(absRoot, "index.html"))
	}
}
