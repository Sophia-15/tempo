package auth

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/sophia/tempo-chess/backend/internal/platform/security"
	"github.com/sophia/tempo-chess/backend/internal/platform/sqlite"
)

const (
	sessionMaxLifetime  = 30 * 24 * time.Hour
	sessionIdleTimeout  = 7 * 24 * time.Hour
	oauthStateLifetime  = 5 * time.Minute
	maxDisplayNameRunes = 24
)

var (
	ErrStateInvalid   = errors.New("oauth state invalid or expired")
	ErrSessionInvalid = errors.New("session invalid or expired")
)

// User represents an authenticated Tempo user.
type User struct {
	ID              string  `json:"id"`
	DisplayName     string  `json:"displayName"`
	Email           string  `json:"email"`
	AvatarURL       string  `json:"avatarUrl"`
	Locale          string  `json:"locale"`
	Timezone        string  `json:"timezone"`
	LocalImportedAt *string `json:"localImportedAt,omitempty"`
	CreatedAt       string  `json:"createdAt"`
}

// SessionInfo describes an active session for the Settings > Security view (never exposes secrets).
type SessionInfo struct {
	ID         string `json:"id"`
	UserAgent  string `json:"userAgent"`
	IPAddress  string `json:"ipAddress"`
	LastSeenAt string `json:"lastSeenAt"`
	ExpiresAt  string `json:"expiresAt"`
	CreatedAt  string `json:"createdAt"`
	Current    bool   `json:"current"`
}

// SecurityEventInfo describes an audit log entry visible to the account owner.
type SecurityEventInfo struct {
	ID        int64  `json:"id"`
	EventType string `json:"eventType"`
	IPAddress string `json:"ipAddress"`
	UserAgent string `json:"userAgent"`
	CreatedAt string `json:"createdAt"`
}

type oauthStateRecord struct {
	Provider     string
	PKCEVerifier string
	Nonce        string
	RedirectTo   string
	ExpiresAt    time.Time
}

// Principal is attached to the request context for authenticated requests.
type Principal struct {
	SessionID  string
	CSRFSecret []byte
	CSRFToken  string
	User       User
}

// Store handles SQLite persistence for OAuth states, users, sessions, and audit reads.
type Store struct {
	db     *sqlite.DB
	pepper []byte
}

func NewStore(db *sqlite.DB, pepper []byte) *Store {
	return &Store{db: db, pepper: pepper}
}

func (s *Store) SaveOAuthState(ctx context.Context, state, provider, pkceVerifier, nonce, redirectTo string) error {
	now := time.Now().UTC()
	hash := security.HashToken(state, s.pepper)
	return s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		// Opportunistically clean expired states.
		_, _ = tx.ExecContext(ctx, "DELETE FROM oauth_states WHERE expires_at < ?", now.Format(time.RFC3339))
		_, err := tx.ExecContext(ctx,
			`INSERT INTO oauth_states (state_hash, provider, pkce_verifier, nonce, redirect_to, expires_at)
			 VALUES (?, ?, ?, ?, ?, ?)`,
			hash,
			provider,
			pkceVerifier,
			nonce,
			redirectTo,
			now.Add(oauthStateLifetime).Format(time.RFC3339),
		)
		return err
	})
}

// ConsumeOAuthState atomically retrieves and deletes a single-use OAuth state record.
func (s *Store) ConsumeOAuthState(ctx context.Context, state, provider string) (*oauthStateRecord, error) {
	hash := security.HashToken(state, s.pepper)
	var rec oauthStateRecord
	var expiresRaw string

	err := s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		row := tx.QueryRowContext(ctx,
			`SELECT provider, pkce_verifier, nonce, redirect_to, expires_at
			 FROM oauth_states
			 WHERE state_hash = ?`,
			hash,
		)
		if err := row.Scan(&rec.Provider, &rec.PKCEVerifier, &rec.Nonce, &rec.RedirectTo, &expiresRaw); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return ErrStateInvalid
			}
			return err
		}
		if _, err := tx.ExecContext(ctx, "DELETE FROM oauth_states WHERE state_hash = ?", hash); err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	exp, err := time.Parse(time.RFC3339, expiresRaw)
	if err != nil || time.Now().UTC().After(exp) || rec.Provider != provider {
		return nil, ErrStateInvalid
	}
	rec.ExpiresAt = exp
	return &rec, nil
}

// UpsertOAuthUser finds or creates a user + profile + preferences for a verified OAuth identity.
func (s *Store) UpsertOAuthUser(ctx context.Context, id *ExternalIdentity) (*User, bool, error) {
	now := time.Now().UTC().Format(time.RFC3339)
	var user User
	var created bool

	err := s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		var userID string
		err := tx.QueryRowContext(ctx,
			`SELECT user_id FROM oauth_accounts WHERE provider = ? AND provider_user_id = ?`,
			id.Provider, id.Subject,
		).Scan(&userID)

		if errors.Is(err, sql.ErrNoRows) {
			created = true
			uid, err := uuid.NewV7()
			if err != nil {
				return fmt.Errorf("generate user uuid: %w", err)
			}
			userID = uid.String()
			displayName := clampDisplayName(id.Name)

			if _, err := tx.ExecContext(ctx,
				`INSERT INTO users (id, display_name, email, avatar_url, locale, timezone, created_at, updated_at)
				 VALUES (?, ?, ?, ?, 'pt', 'UTC', ?, ?)`,
				userID, displayName, id.Email, id.AvatarURL, now, now,
			); err != nil {
				return fmt.Errorf("insert user: %w", err)
			}

			acctID, err := uuid.NewV7()
			if err != nil {
				return fmt.Errorf("generate oauth account uuid: %w", err)
			}
			if _, err := tx.ExecContext(ctx,
				`INSERT INTO oauth_accounts (id, user_id, provider, provider_user_id, provider_email, created_at)
				 VALUES (?, ?, ?, ?, ?, ?)`,
				acctID.String(), userID, id.Provider, id.Subject, id.Email, now,
			); err != nil {
				return fmt.Errorf("insert oauth_account: %w", err)
			}

			if _, err := tx.ExecContext(ctx,
				`INSERT INTO user_preferences (user_id, updated_at) VALUES (?, ?)`,
				userID, now,
			); err != nil {
				return fmt.Errorf("insert user_preferences: %w", err)
			}

			if _, err := tx.ExecContext(ctx,
				`INSERT INTO player_profiles (user_id, rapid_updated_at, puzzle_updated_at, updated_at)
				 VALUES (?, ?, ?, ?)`,
				userID, now, now, now,
			); err != nil {
				return fmt.Errorf("insert player_profiles: %w", err)
			}

			// Initial rating history points matching frontend newRating(800) and newRating(1000).
			if _, err := tx.ExecContext(ctx,
				`INSERT INTO rating_history (user_id, kind, scope_id, value, rd, recorded_at)
				 VALUES (?, 'rapid', '', 800, 350.0, ?), (?, 'puzzle', '', 1000, 350.0, ?)`,
				userID, now, userID, now,
			); err != nil {
				return fmt.Errorf("insert initial rating_history: %w", err)
			}
		} else if err != nil {
			return err
		} else {
			// Refresh provider email and avatar on subsequent logins without overwriting custom display name.
			_, _ = tx.ExecContext(ctx,
				`UPDATE oauth_accounts SET provider_email = ? WHERE provider = ? AND provider_user_id = ?`,
				id.Email, id.Provider, id.Subject,
			)
			_, _ = tx.ExecContext(ctx,
				`UPDATE users SET email = ?, avatar_url = ?, updated_at = ? WHERE id = ?`,
				id.Email, id.AvatarURL, now, userID,
			)
		}

		var importedAt sql.NullString
		err = tx.QueryRowContext(ctx,
			`SELECT id, display_name, email, avatar_url, locale, timezone, local_imported_at, created_at
			 FROM users WHERE id = ?`,
			userID,
		).Scan(
			&user.ID, &user.DisplayName, &user.Email, &user.AvatarURL,
			&user.Locale, &user.Timezone, &importedAt, &user.CreatedAt,
		)
		if err != nil {
			return err
		}
		if importedAt.Valid {
			v := importedAt.String
			user.LocalImportedAt = &v
		}
		return nil
	})
	if err != nil {
		return nil, false, err
	}
	return &user, created, nil
}

// CreateSession generates a fresh 256-bit opaque session token + per-session CSRF secret.
// Only HMAC-SHA256(token, pepper) is persisted to SQLite.
func (s *Store) CreateSession(ctx context.Context, userID, ipAddress, userAgent string) (rawToken string, sessionID string, csrfToken string, expiresAt time.Time, err error) {
	rawToken, err = security.RandomToken(32)
	if err != nil {
		return "", "", "", time.Time{}, err
	}
	csrfSecret, err := security.RandomBytes(32)
	if err != nil {
		return "", "", "", time.Time{}, err
	}
	sid, err := uuid.NewV7()
	if err != nil {
		return "", "", "", time.Time{}, err
	}

	now := time.Now().UTC()
	expiresAt = now.Add(sessionMaxLifetime)
	sessionID = sid.String()
	tokenHash := security.HashToken(rawToken, s.pepper)

	err = s.db.WithWriteTx(ctx, func(tx *sql.Tx) error {
		_, _ = tx.ExecContext(ctx, "DELETE FROM sessions WHERE expires_at < ?", now.Format(time.RFC3339))
		_, err := tx.ExecContext(ctx,
			`INSERT INTO sessions (id, user_id, token_hash, csrf_secret, user_agent, ip_address, expires_at, last_seen_at, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			sessionID,
			userID,
			tokenHash,
			csrfSecret,
			truncateStr(userAgent, 256),
			truncateStr(ipAddress, 64),
			expiresAt.Format(time.RFC3339),
			now.Format(time.RFC3339),
			now.Format(time.RFC3339),
		)
		return err
	})
	if err != nil {
		return "", "", "", time.Time{}, err
	}

	csrfToken = security.ComputeCSRFToken(sessionID, csrfSecret)
	return rawToken, sessionID, csrfToken, expiresAt, nil
}

// LookupSession validates an opaque cookie token against SQLite, checking both absolute and idle expiration.
func (s *Store) LookupSession(ctx context.Context, rawToken string) (*Principal, error) {
	if rawToken == "" {
		return nil, ErrSessionInvalid
	}
	tokenHash := security.HashToken(rawToken, s.pepper)

	var p Principal
	var expiresRaw, lastSeenRaw string
	var importedAt sql.NullString

	err := s.db.Reader.QueryRowContext(ctx,
		`SELECT s.id, s.csrf_secret, s.expires_at, s.last_seen_at,
		        u.id, u.display_name, u.email, u.avatar_url, u.locale, u.timezone, u.local_imported_at, u.created_at
		 FROM sessions s
		 JOIN users u ON u.id = s.user_id
		 WHERE s.token_hash = ?`,
		tokenHash,
	).Scan(
		&p.SessionID, &p.CSRFSecret, &expiresRaw, &lastSeenRaw,
		&p.User.ID, &p.User.DisplayName, &p.User.Email, &p.User.AvatarURL,
		&p.User.Locale, &p.User.Timezone, &importedAt, &p.User.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrSessionInvalid
		}
		return nil, err
	}

	now := time.Now().UTC()
	exp, err1 := time.Parse(time.RFC3339, expiresRaw)
	lastSeen, err2 := time.Parse(time.RFC3339, lastSeenRaw)
	if err1 != nil || err2 != nil || now.After(exp) || now.Sub(lastSeen) > sessionIdleTimeout {
		_ = s.DeleteSession(ctx, p.SessionID)
		return nil, ErrSessionInvalid
	}

	if importedAt.Valid {
		v := importedAt.String
		p.User.LocalImportedAt = &v
	}
	p.CSRFToken = security.ComputeCSRFToken(p.SessionID, p.CSRFSecret)

	// Touch last_seen_at at most once every 5 minutes to avoid unnecessary SQLite writes on every GET.
	if now.Sub(lastSeen) > 5*time.Minute {
		_, _ = s.db.Writer.ExecContext(ctx,
			"UPDATE sessions SET last_seen_at = ? WHERE id = ?",
			now.Format(time.RFC3339), p.SessionID,
		)
	}

	return &p, nil
}

func (s *Store) DeleteSession(ctx context.Context, sessionID string) error {
	_, err := s.db.Writer.ExecContext(ctx, "DELETE FROM sessions WHERE id = ?", sessionID)
	return err
}

func (s *Store) DeleteUserSession(ctx context.Context, userID, sessionID string) (bool, error) {
	res, err := s.db.Writer.ExecContext(ctx, "DELETE FROM sessions WHERE id = ? AND user_id = ?", sessionID, userID)
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

func (s *Store) DeleteAllUserSessions(ctx context.Context, userID string) error {
	_, err := s.db.Writer.ExecContext(ctx, "DELETE FROM sessions WHERE user_id = ?", userID)
	return err
}

func (s *Store) ListUserSessions(ctx context.Context, userID, currentSessionID string) ([]SessionInfo, error) {
	now := time.Now().UTC().Format(time.RFC3339)
	rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT id, user_agent, ip_address, last_seen_at, expires_at, created_at
		 FROM sessions
		 WHERE user_id = ? AND expires_at > ?
		 ORDER BY last_seen_at DESC`,
		userID, now,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]SessionInfo, 0)
	for rows.Next() {
		var si SessionInfo
		if err := rows.Scan(&si.ID, &si.UserAgent, &si.IPAddress, &si.LastSeenAt, &si.ExpiresAt, &si.CreatedAt); err != nil {
			return nil, err
		}
		si.Current = si.ID == currentSessionID
		out = append(out, si)
	}
	return out, rows.Err()
}

func (s *Store) ListUserSecurityEvents(ctx context.Context, userID string, limit int) ([]SecurityEventInfo, error) {
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	rows, err := s.db.Reader.QueryContext(ctx,
		`SELECT id, event_type, ip_address, user_agent, created_at
		 FROM security_events
		 WHERE user_id = ?
		 ORDER BY id DESC
		 LIMIT ?`,
		userID, limit,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]SecurityEventInfo, 0)
	for rows.Next() {
		var ev SecurityEventInfo
		if err := rows.Scan(&ev.ID, &ev.EventType, &ev.IPAddress, &ev.UserAgent, &ev.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, ev)
	}
	return out, rows.Err()
}

func clampDisplayName(name string) string {
	s := strings.TrimSpace(name)
	if utf8.RuneCountInString(s) <= maxDisplayNameRunes {
		return s
	}
	runes := []rune(s)
	return string(runes[:maxDisplayNameRunes])
}

func truncateStr(s string, maxLen int) string {
	if len(s) <= maxLen {
		return s
	}
	return s[:maxLen]
}
