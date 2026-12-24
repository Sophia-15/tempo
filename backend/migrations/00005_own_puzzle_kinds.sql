-- Own puzzles can now also come from a good move the player found and from their own checkmate.
-- SQLite cannot change a CHECK in place, so the table is rebuilt with the same rows.
CREATE TABLE own_puzzles_new (
    id              TEXT PRIMARY KEY,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    game_id         TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    ply             INTEGER NOT NULL,
    fen             TEXT NOT NULL,
    moves_json      TEXT NOT NULL,
    themes_json     TEXT NOT NULL DEFAULT '[]',
    mistake         TEXT NOT NULL CHECK (mistake IN ('mistake', 'miss', 'blunder', 'found', 'checkmate')),
    played_san      TEXT NOT NULL,
    attempts        INTEGER NOT NULL DEFAULT 0,
    -- Whether the latest attempt was a clean solve: no wrong move and no hint.
    solved          INTEGER NOT NULL DEFAULT 0 CHECK (solved IN (0, 1)),
    last_attempt_at TEXT,
    created_at      TEXT NOT NULL,
    UNIQUE (user_id, game_id, ply)
);
INSERT INTO own_puzzles_new (id, user_id, game_id, ply, fen, moves_json, themes_json, mistake, played_san, attempts, solved, last_attempt_at, created_at)
SELECT id, user_id, game_id, ply, fen, moves_json, themes_json, mistake, played_san, attempts, solved, last_attempt_at, created_at FROM own_puzzles;
DROP TABLE own_puzzles;
ALTER TABLE own_puzzles_new RENAME TO own_puzzles;
CREATE INDEX idx_own_puzzles_game ON own_puzzles(game_id);
