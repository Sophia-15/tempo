package ai

import (
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"golang.org/x/time/rate"

	"github.com/sophia/tempo-chess/backend/internal/auth"
	"github.com/sophia/tempo-chess/backend/internal/config"
	"github.com/sophia/tempo-chess/backend/internal/platform/httpserver"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
)

type Handler struct {
	cfg     *config.Config
	client  *Client
	limiter *security.KeyedRateLimiter
	audit   *security.AuditLogger
	logger  *slog.Logger
}

func NewHandler(cfg *config.Config, client *Client, audit *security.AuditLogger, logger *slog.Logger) *Handler {
	return &Handler{
		cfg:    cfg,
		client: client,
		// 12 requests/minute per user with burst of 5 to protect personal free-tier quota.
		limiter: security.NewKeyedRateLimiter(rate.Every(5*time.Second), 5, 15*time.Minute, 1024),
		audit:   audit,
		logger:  logger,
	}
}

func (h *Handler) Mount(r chi.Router) {
	r.Route("/ai", func(ar chi.Router) {
		ar.Group(func(pr chi.Router) {
			pr.Use(auth.RequireAuth)
			pr.Use(auth.RequireCSRF(h.cfg, h.audit))

			pr.Post("/explain", h.handleExplain)
		})
	})
}

func (h *Handler) handleExplain(w http.ResponseWriter, r *http.Request) {
	if !h.client.Enabled() {
		httpserver.WriteProblem(w, r, http.StatusServiceUnavailable, "ai-disabled", "AI puzzle coach is not configured on the server.")
		return
	}

	principal := auth.PrincipalFromContext(r.Context())
	if !h.limiter.Allow(principal.User.ID) {
		httpserver.WriteProblem(w, r, http.StatusTooManyRequests, "rate-limited", "Too many AI requests. Please wait a few seconds.")
		return
	}

	var req ExplainRequest
	if err := httpserver.DecodeJSON(w, r, 32<<10, &req); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}

	if err := validateRequest(&req); err != nil {
		httpserver.WriteProblem(w, r, http.StatusUnprocessableEntity, "validation-failed", err.Error())
		return
	}

	reply, err := h.client.Explain(r.Context(), req)
	if err != nil {
		if errors.Is(err, ErrDisabled) {
			httpserver.WriteProblem(w, r, http.StatusServiceUnavailable, "ai-disabled", "AI puzzle coach is not configured.")
			return
		}
		h.logger.WarnContext(r.Context(), "ai_explain_failed",
			slog.String("provider", h.client.provider),
			slog.String("error", err.Error()),
		)
		httpserver.WriteProblem(w, r, http.StatusBadGateway, "ai-upstream-failed", "Could not get an explanation from the AI provider right now.")
		return
	}

	httpserver.WriteJSON(w, http.StatusOK, map[string]string{"reply": reply})
}

func validateRequest(req *ExplainRequest) error {
	req.FEN = strings.TrimSpace(req.FEN)
	if req.FEN == "" || len(req.FEN) > 120 {
		return errors.New("valid fen is required")
	}
	if req.Side != "w" && req.Side != "b" {
		return errors.New("side must be 'w' or 'b'")
	}
	if req.Lang != "pt" && req.Lang != "en" {
		req.Lang = "en"
	}
	if len(req.PuzzleID) > 64 {
		req.PuzzleID = req.PuzzleID[:64]
	}
	if len(req.SetupMove) > 16 {
		req.SetupMove = req.SetupMove[:16]
	}
	if len(req.Solution) > 24 {
		req.Solution = req.Solution[:24]
	}
	if len(req.Themes) > 12 {
		req.Themes = req.Themes[:12]
	}
	if len(req.WrongMoves) > 6 {
		req.WrongMoves = req.WrongMoves[:6]
	}
	if len(req.BoardPieces) > 400 {
		req.BoardPieces = req.BoardPieces[:400]
	}
	if len(req.SolutionSteps) > 16 {
		req.SolutionSteps = req.SolutionSteps[:16]
	}
	for i := range req.SolutionSteps {
		if len(req.SolutionSteps[i]) > 240 {
			req.SolutionSteps[i] = req.SolutionSteps[i][:240]
		}
	}
	if len(req.EngineLines) > 6 {
		req.EngineLines = req.EngineLines[:6]
	}
	if len(req.History) > 8 {
		req.History = req.History[len(req.History)-8:]
	}
	for i := range req.History {
		if len(req.History[i].Text) > 2000 {
			req.History[i].Text = req.History[i].Text[:2000]
		}
	}
	req.Question = strings.TrimSpace(req.Question)
	if len(req.Question) > 600 {
		return errors.New("question is too long (max 600 chars)")
	}
	return nil
}
