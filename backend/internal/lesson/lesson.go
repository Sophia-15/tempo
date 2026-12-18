package lesson

import (
	"context"
	"database/sql"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/sophia/tempo-chess/backend/internal/auth"
	"github.com/sophia/tempo-chess/backend/internal/config"
	"github.com/sophia/tempo-chess/backend/internal/platform/httpserver"
	"github.com/sophia/tempo-chess/backend/internal/platform/security"
	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
	"github.com/sophia/tempo-chess/backend/internal/progress"
)

type State struct {
	Page   int     `json:"page"`
	Done   bool    `json:"done"`
	DoneAt *string `json:"doneAt,omitempty"`
}

type Store struct {
	db *sqlite.DB
}

func NewStore(db *sqlite.DB) *Store {
	return &Store{db: db}
}

func (s *Store) List(ctx context.Context, userID string) (map[string]State, error) {
	rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT course_id, current_page, done, done_at FROM lesson_progress WHERE user_id = ?`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := map[string]State{}
	for rows.Next() {
		var id string
		var st State
		var done int
		var doneAt sql.NullString
		if err := rows.Scan(&id, &st.Page, &done, &doneAt); err != nil {
			return nil, err
		}
		st.Done = done == 1
		if doneAt.Valid {
			v := doneAt.String
			st.DoneAt = &v
		}
		out[id] = st
	}
	return out, rows.Err()
}

func (s *Store) Upsert(ctx context.Context, userID, courseID string, page int, done bool) (State, []string, error) {
	if page < 0 {
		page = 0
	}
	now := time.Now().UTC()
	nowStr := now.Format(time.RFC3339)
	var out State
	var fresh []string

	err := s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		var wasDone int
		var prevDoneAt sql.NullString
		err := tx.QueryRowContext(ctx,
			`SELECT done, done_at FROM lesson_progress WHERE user_id = ? AND course_id = ?`,
			userID, courseID,
		).Scan(&wasDone, &prevDoneAt)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return err
		}

		finalDone := done || wasDone == 1
		var doneAt any
		if finalDone {
			if wasDone == 1 && prevDoneAt.Valid {
				doneAt = prevDoneAt.String
				v := prevDoneAt.String
				out.DoneAt = &v
			} else {
				doneAt = nowStr
				v := nowStr
				out.DoneAt = &v
			}
		}

		doneInt := 0
		if finalDone {
			doneInt = 1
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO lesson_progress (user_id, course_id, current_page, done, done_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?)
			 ON CONFLICT(user_id, course_id) DO UPDATE SET
			   current_page=excluded.current_page, done=excluded.done, done_at=excluded.done_at, updated_at=excluded.updated_at`,
			userID, courseID, page, doneInt, doneAt, nowStr,
		); err != nil {
			return err
		}

		if done && wasDone == 0 {
			if _, err := progress.BumpActivityAndStreak(ctx, tx, userID, "lessons", now); err != nil {
				return err
			}
			fresh, err = progress.CheckAndGrantAwards(ctx, tx, userID, now)
			if err != nil {
				return err
			}
		}

		out.Page = page
		out.Done = finalDone
		return nil
	})
	return out, fresh, err
}

type Handler struct {
	cfg    *config.Config
	store  *Store
	audit  *security.AuditLogger
	logger *slog.Logger
}

func NewHandler(cfg *config.Config, store *Store, audit *security.AuditLogger, logger *slog.Logger) *Handler {
	return &Handler{cfg: cfg, store: store, audit: audit, logger: logger}
}

func (h *Handler) Mount(r chi.Router) {
	r.Route("/lessons", func(lr chi.Router) {
		lr.Use(auth.RequireAuth)
		lr.Use(auth.RequireCSRF(h.cfg, h.audit))

		lr.Get("/progress", h.handleList)
		lr.Put("/{courseId}/progress", h.handleUpsert)
	})
}

func (h *Handler) handleList(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	res, err := h.store.List(r.Context(), p.User.ID)
	if err != nil {
		h.logger.ErrorContext(r.Context(), "list_lessons_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not load lesson progress.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{"lessons": res})
}

func (h *Handler) handleUpsert(w http.ResponseWriter, r *http.Request) {
	p := auth.PrincipalFromContext(r.Context())
	courseID := chi.URLParam(r, "courseId")
	if courseID == "" || len(courseID) > 64 {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-course", "Invalid courseId.")
		return
	}
	var body struct {
		Page int  `json:"page"`
		Done bool `json:"done"`
	}
	if err := httpserver.DecodeJSON(w, r, 4<<10, &body); err != nil {
		httpserver.WriteProblem(w, r, http.StatusBadRequest, "invalid-body", err.Error())
		return
	}
	st, fresh, err := h.store.Upsert(r.Context(), p.User.ID, courseID, body.Page, body.Done)
	if err != nil {
		h.logger.ErrorContext(r.Context(), "upsert_lesson_failed", slog.String("error", err.Error()))
		httpserver.WriteProblem(w, r, http.StatusInternalServerError, "internal-error", "Could not save lesson progress.")
		return
	}
	httpserver.WriteJSON(w, http.StatusOK, map[string]any{
		"courseId":    courseID,
		"lesson":      st,
		"freshAwards": fresh,
	})
}
