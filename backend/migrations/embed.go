package migrations

import "embed"

// FS embeds all SQL migration files into the compiled Go binary,
// making single-binary deployment on Termux self-contained.
//
//go:embed *.sql
var FS embed.FS
