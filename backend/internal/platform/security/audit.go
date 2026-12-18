package security

import (
	"context"
	"database/sql"
	"encoding/json"
	"log/slog"
	"time"
)

// AuditEvent captures a security-relevant action without ever storing secrets or tokens.
type AuditEvent struct {
	UserID    string
	EventType string
	IPAddress string
	UserAgent string
	Details   map[string]any
}

// AuditLogger persists security events to SQLite and emits structured slog entries.
type AuditLogger struct {
	writer *sql.DB
	logger *slog.Logger
}

// NewAuditLogger creates a new security audit logger.
func NewAuditLogger(writer *sql.DB, logger *slog.Logger) *AuditLogger {
	return &AuditLogger{writer: writer, logger: logger}
}

// Record stores an audit event in security_events and logs it structurally.
func (a *AuditLogger) Record(ctx context.Context, ev AuditEvent) {
	detailsJSON := "{}"
	if len(ev.Details) > 0 {
		if raw, err := json.Marshal(ev.Details); err == nil {
			detailsJSON = string(raw)
		}
	}

	a.logger.InfoContext(ctx, "security_event",
		slog.String("event_type", ev.EventType),
		slog.String("user_id", ev.UserID),
		slog.String("ip", ev.IPAddress),
	)

	if a.writer == nil {
		return
	}
	var userID any
	if ev.UserID != "" {
		userID = ev.UserID
	}
	_, err := a.writer.ExecContext(ctx,
		`INSERT INTO security_events (user_id, event_type, ip_address, user_agent, details_json, created_at)
		 VALUES (?, ?, ?, ?, ?, ?)`,
		userID,
		ev.EventType,
		truncate(ev.IPAddress, 64),
		truncate(ev.UserAgent, 256),
		detailsJSON,
		time.Now().UTC().Format(time.RFC3339),
	)
	if err != nil {
		a.logger.WarnContext(ctx, "failed to persist security_event", slog.String("error", err.Error()))
	}
}

func truncate(s string, maxLen int) string {
	if len(s) <= maxLen {
		return s
	}
	return s[:maxLen]
}
