-- Puzzles taken from a player's own games. They live apart from the shared `puzzles` catalog, so no
-- catalog query (rated, daily, rush, custom, openings) can ever serve them to someone else.
CREATE TABLE own_puzzles (
    id              TEXT PRIMARY KEY,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    game_id         TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    ply             INTEGER NOT NULL,
    fen             TEXT NOT NULL,
    moves_json      TEXT NOT NULL,
    themes_json     TEXT NOT NULL DEFAULT '[]',
    mistake         TEXT NOT NULL CHECK (mistake IN ('mistake', 'miss', 'blunder')),
    played_san      TEXT NOT NULL,
    attempts        INTEGER NOT NULL DEFAULT 0,
    -- Whether the latest attempt was a clean solve: no wrong move and no hint.
    solved          INTEGER NOT NULL DEFAULT 0 CHECK (solved IN (0, 1)),
    last_attempt_at TEXT,
    created_at      TEXT NOT NULL,
    UNIQUE (user_id, game_id, ply)
);
CREATE INDEX idx_own_puzzles_game ON own_puzzles(game_id);

-- Set once a game has been searched for puzzles, even if it had none.
ALTER TABLE games ADD COLUMN puzzles_extracted_at TEXT;

-- A row exists only after the player picks a username: until then nobody can find them.
CREATE TABLE public_profiles (
    user_id      TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    username     TEXT NOT NULL UNIQUE,
    show_photo   INTEGER NOT NULL DEFAULT 1 CHECK (show_photo IN (0, 1)),
    show_ratings INTEGER NOT NULL DEFAULT 1 CHECK (show_ratings IN (0, 1)),
    show_games   INTEGER NOT NULL DEFAULT 1 CHECK (show_games IN (0, 1)),
    show_puzzles INTEGER NOT NULL DEFAULT 1 CHECK (show_puzzles IN (0, 1)),
    show_streak  INTEGER NOT NULL DEFAULT 1 CHECK (show_streak IN (0, 1)),
    show_awards  INTEGER NOT NULL DEFAULT 1 CHECK (show_awards IN (0, 1)),
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL
);
