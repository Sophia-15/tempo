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
	store   *Store
	limiter *security.KeyedRateLimiter
	audit   *security.AuditLogger
	logger  *slog.Logger
}

func NewHandler(cfg *config.Config, client *Client, store *Store, audit *security.AuditLogger, logger *slog.Logger) *Handler {
	return &Handler{
		cfg:    cfg,
		client: client,
		store:  store,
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
			pr.Post("/walkthrough", h.handleWalkthrough)
			pr.Post("/what-if", h.handleWhatIf)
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

func (h *Handler) handleWalkthrough(w http.ResponseWriter, r *http.Request) {
	var req WalkthroughRequest
	if err := httpserver.DecodeJSON(w, r, 32<<10, &req); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	if err := validateWalkthroughRequest(&req); err != nil {
		httpserver.WriteProblem(w, r, http.StatusUnprocessableEntity, "validation-failed", err.Error())
		return
	}

	// 1. Return cached explanation immediately (0ms, 0 API tokens) when shape matches.
	if cached, err := h.store.GetCached(r.Context(), req.PuzzleID, req.Lang); err == nil && cached != nil {
		if len(cached.Moves) == len(req.Moves) && len(cached.WhatIfs) == len(req.WhatIfs) && cached.Idea != "" {
			httpserver.WriteJSON(w, http.StatusOK, map[string]any{
				"idea":    cached.Idea,
				"moves":   cached.Moves,
				"whatIfs": cached.WhatIfs,
				"source":  "cache",
			})
			return
		}
	}

	fallbackResp := func(source string) {
		moves := make([]string, len(req.Moves))
		for i, m := range req.Moves {
			moves[i] = m.Fallback
		}
		whatIfs := make([]string, len(req.WhatIfs))
		for i, wi := range req.WhatIfs {
			whatIfs[i] = wi.Fallback
		}
		httpserver.WriteJSON(w, http.StatusOK, map[string]any{
			"idea":    req.FallbackIdea,
			"moves":   moves,
			"whatIfs": whatIfs,
			"source":  source,
		})
	}

	if !h.client.Enabled() {
		fallbackResp("fallback")
		return
	}

	principal := auth.PrincipalFromContext(r.Context())
	if !h.limiter.Allow(principal.User.ID) {
		fallbackResp("rate-limited")
		return
	}

	raw, err := h.client.WriteWalkthrough(r.Context(), req)
	if err != nil {
		h.logger.WarnContext(r.Context(), "ai_walkthrough_failed",
			slog.String("provider", h.client.provider),
			slog.String("error", err.Error()),
		)
		fallbackResp("fallback")
		return
	}

	verified := VerifyWalkthrough(req, *raw)
	if err := h.store.SaveCached(r.Context(), req.PuzzleID, req.Lang, verified); err != nil {
		h.logger.WarnContext(r.Context(), "ai_walkthrough_cache_save_failed", slog.String("error", err.Error()))
	}

	httpserver.WriteJSON(w, http.StatusOK, map[string]any{
		"idea":    verified.Idea,
		"moves":   verified.Moves,
		"whatIfs": verified.WhatIfs,
		"source":  "ai",
	})
}

func validateWalkthroughRequest(req *WalkthroughRequest) error {
	req.PuzzleID = strings.TrimSpace(req.PuzzleID)
	if len(req.PuzzleID) > 64 {
		req.PuzzleID = req.PuzzleID[:64]
	}
	if req.Lang != "pt" && req.Lang != "en" {
		req.Lang = "en"
	}
	if req.Side != "w" && req.Side != "b" {
		return errors.New("side must be 'w' or 'b'")
	}
	if len(req.Moves) == 0 || len(req.Moves) > 16 {
		return errors.New("moves must contain 1 to 16 entries")
	}
	if len(req.WhatIfs) > 4 {
		req.WhatIfs = req.WhatIfs[:4]
	}
	if len(req.Themes) > 8 {
		req.Themes = req.Themes[:8]
	}
	return nil
}

func (h *Handler) handleWhatIf(w http.ResponseWriter, r *http.Request) {
	var req CustomWhatIfRequest
	if err := httpserver.DecodeJSON(w, r, 16<<10, &req); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	req.Question = strings.TrimSpace(req.Question)
	if req.Question == "" || len(req.Question) > 160 {
		httpserver.WriteProblem(w, r, http.StatusUnprocessableEntity, "validation-failed", "question must be 1 to 160 characters")
		return
	}
	if req.Lang != "pt" && req.Lang != "en" {
		req.Lang = "en"
	}
	if req.Side != "w" && req.Side != "b" {
		req.Side = "w"
	}
	if len(req.BoardPieces) > 400 {
		req.BoardPieces = req.BoardPieces[:400]
	}
	if len(req.MoveFacts) > 500 {
		req.MoveFacts = req.MoveFacts[:500]
	}

	replyFallback := func(source string) {
		msg := strings.TrimSpace(req.Fallback)
		if msg == "" {
			if req.Lang == "pt" {
				msg = "Não consegui verificar essa linha agora. Tente abrir na Análise para explorar no tabuleiro."
			} else {
				msg = "Couldn’t check that line right now. Try Open in Analysis to explore it on the board."
			}
		}
		httpserver.WriteJSON(w, http.StatusOK, map[string]string{"answer": msg, "source": source})
	}

	if !h.client.Enabled() {
		replyFallback("fallback")
		return
	}

	principal := auth.PrincipalFromContext(r.Context())
	if !h.limiter.Allow(principal.User.ID) {
		replyFallback("rate-limited")
		return
	}

	ans, err := h.client.AnswerWhatIf(r.Context(), req)
	if err != nil {
		h.logger.WarnContext(r.Context(), "ai_what_if_failed",
			slog.String("provider", h.client.provider),
			slog.String("error", err.Error()),
		)
		replyFallback("fallback")
		return
	}

	// Verify squares/moves if we have deterministic engine facts for a concrete move.
	if req.MoveFacts != "" && req.Fallback != "" {
		allowed := req.LineSummary + " " + req.BoardPieces + " " + req.MoveFacts + " " + req.Question
		ans = VerifySentence(ans, allowed, req.Fallback)
	}

	httpserver.WriteJSON(w, http.StatusOK, map[string]string{"answer": ans, "source": "ai"})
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
