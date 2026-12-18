-- Tempo Chess initial schema (SQLite 3, WAL mode, foreign_keys=ON)
-- All timestamps are stored as RFC3339 UTC strings (YYYY-MM-DDTHH:MM:SSZ).
-- Dates are stored as ISO-8601 strings (YYYY-MM-DD).

-- =============================================================================
-- 1. Identity, OAuth, Sessions, Security Audit & Preferences
-- =============================================================================

CREATE TABLE users (
    id                TEXT PRIMARY KEY,
    display_name      TEXT NOT NULL DEFAULT '' CHECK (length(display_name) <= 24),
    email             TEXT NOT NULL DEFAULT '',
    avatar_url        TEXT NOT NULL DEFAULT '',
    locale            TEXT NOT NULL DEFAULT 'pt' CHECK (locale IN ('en', 'pt')),
    timezone          TEXT NOT NULL DEFAULT 'UTC',
    local_imported_at TEXT,
    created_at        TEXT NOT NULL,
    updated_at        TEXT NOT NULL
);

CREATE TABLE oauth_accounts (
    id                TEXT PRIMARY KEY,
    user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider          TEXT NOT NULL,
    provider_user_id  TEXT NOT NULL,
    provider_email    TEXT NOT NULL DEFAULT '',
    access_token_enc  BLOB,
    refresh_token_enc BLOB,
    token_expires_at  TEXT,
    created_at        TEXT NOT NULL,
    UNIQUE (provider, provider_user_id)
);
CREATE INDEX idx_oauth_accounts_user_id ON oauth_accounts(user_id);

CREATE TABLE oauth_states (
    state_hash    BLOB PRIMARY KEY,
    provider      TEXT NOT NULL,
    pkce_verifier TEXT NOT NULL,
    nonce         TEXT NOT NULL,
    redirect_to   TEXT NOT NULL DEFAULT '/',
    expires_at    TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX idx_oauth_states_expires_at ON oauth_states(expires_at);

CREATE TABLE sessions (
    id           TEXT PRIMARY KEY,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash   BLOB NOT NULL UNIQUE,
    csrf_secret  BLOB NOT NULL,
    user_agent   TEXT NOT NULL DEFAULT '',
    ip_address   TEXT NOT NULL DEFAULT '',
    expires_at   TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    created_at   TEXT NOT NULL
);
CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE security_events (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
    event_type   TEXT NOT NULL,
    ip_address   TEXT NOT NULL DEFAULT '',
    user_agent   TEXT NOT NULL DEFAULT '',
    details_json TEXT NOT NULL DEFAULT '{}',
    created_at   TEXT NOT NULL
);
CREATE INDEX idx_security_events_created_at ON security_events(created_at DESC);
CREATE INDEX idx_security_events_user_id ON security_events(user_id, created_at DESC);

CREATE TABLE user_preferences (
    user_id               TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    difficulty            TEXT NOT NULL DEFAULT 'standard' CHECK (difficulty IN ('standard', 'hard', 'extra', 'random')),
    sound                 INTEGER NOT NULL DEFAULT 1 CHECK (sound IN (0, 1)),
    theme                 TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('system', 'light', 'dark', 'midnight')),
    board_theme           TEXT NOT NULL DEFAULT 'wood' CHECK (board_theme IN ('wood', 'green', 'ocean', 'slate', 'lilac', 'coral')),
    faces                 INTEGER NOT NULL DEFAULT 1 CHECK (faces IN (0, 1)),
    animate               INTEGER NOT NULL DEFAULT 1 CHECK (animate IN (0, 1)),
    puzzle_fx             TEXT NOT NULL DEFAULT 'every' CHECK (puzzle_fx IN ('every', 'last', 'off')),
    live_review           INTEGER NOT NULL DEFAULT 1 CHECK (live_review IN (0, 1)),
    live_badges           INTEGER NOT NULL DEFAULT 1 CHECK (live_badges IN (0, 1)),
    live_tips             INTEGER NOT NULL DEFAULT 1 CHECK (live_tips IN (0, 1)),
    live_eval_bar         INTEGER NOT NULL DEFAULT 1 CHECK (live_eval_bar IN (0, 1)),
    repertoire_tiers_json TEXT NOT NULL DEFAULT '{}',
    updated_at            TEXT NOT NULL
);

-- =============================================================================
-- 2. Player Profile, Ratings, Daily Activity & Awards
-- =============================================================================

CREATE TABLE player_profiles (
    user_id               TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    rapid_rating          INTEGER NOT NULL DEFAULT 800,
    rapid_rd              REAL NOT NULL DEFAULT 350.0,
    rapid_vol             REAL NOT NULL DEFAULT 0.06,
    rapid_best            INTEGER NOT NULL DEFAULT 800,
    rapid_updated_at      TEXT NOT NULL,
    puzzle_rating         INTEGER NOT NULL DEFAULT 1000,
    puzzle_rd             REAL NOT NULL DEFAULT 350.0,
    puzzle_vol            REAL NOT NULL DEFAULT 0.06,
    puzzle_best           INTEGER NOT NULL DEFAULT 1000,
    puzzle_updated_at     TEXT NOT NULL,
    puzzle_points         INTEGER NOT NULL DEFAULT 0,
    puzzle_hardest_solved INTEGER,
    season                INTEGER NOT NULL DEFAULT 0,
    streak_current        INTEGER NOT NULL DEFAULT 0,
    streak_best           INTEGER NOT NULL DEFAULT 0,
    streak_last_day       TEXT NOT NULL DEFAULT '',
    streak_freeze_week    TEXT NOT NULL DEFAULT '',
    rush_best_json        TEXT NOT NULL DEFAULT '{}',
    updated_at            TEXT NOT NULL
);

CREATE TABLE rating_history (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind        TEXT NOT NULL CHECK (kind IN ('rapid', 'puzzle', 'arena')),
    scope_id    TEXT NOT NULL DEFAULT '',
    value       INTEGER NOT NULL,
    rd          REAL NOT NULL,
    recorded_at TEXT NOT NULL
);
CREATE INDEX idx_rating_history_lookup ON rating_history(user_id, kind, scope_id, recorded_at DESC);

CREATE TABLE daily_activity (
    user_id            TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    activity_date      TEXT NOT NULL,
    games_count        INTEGER NOT NULL DEFAULT 0,
    puzzles_count      INTEGER NOT NULL DEFAULT 0,
    lessons_count      INTEGER NOT NULL DEFAULT 0,
    counted_for_streak INTEGER NOT NULL DEFAULT 0 CHECK (counted_for_streak IN (0, 1)),
    PRIMARY KEY (user_id, activity_date)
) WITHOUT ROWID;

CREATE TABLE user_awards (
    user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    award_id  TEXT NOT NULL,
    earned_at TEXT NOT NULL,
    PRIMARY KEY (user_id, award_id)
) WITHOUT ROWID;

-- =============================================================================
-- 3. Games, Game Reviews & External Connections (Chess.com)
-- =============================================================================

CREATE TABLE games (
    id              TEXT PRIMARY KEY,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source          TEXT NOT NULL DEFAULT 'tempo' CHECK (source IN ('tempo', 'chesscom', 'pgn', 'lichess')),
    opponent_id     TEXT NOT NULL DEFAULT '',
    player_color    TEXT NOT NULL CHECK (player_color IN ('w', 'b')),
    time_control    TEXT,
    time_class      TEXT,
    rated           INTEGER NOT NULL DEFAULT 1 CHECK (rated IN (0, 1)),
    pgn             TEXT NOT NULL,
    start_fen       TEXT,
    result          TEXT NOT NULL CHECK (result IN ('1-0', '0-1', '1/2-1/2', '*')),
    end_reason      TEXT NOT NULL CHECK (end_reason IN ('mate', 'resign', 'time', 'stalemate', 'draw', 'unfinished')),
    eco_code        TEXT,
    opening_name    TEXT,
    player_rating   INTEGER,
    opponent_rating INTEGER,
    rating_after    INTEGER,
    rating_delta    INTEGER,
    white_name      TEXT,
    black_name      TEXT,
    white_elo       INTEGER,
    black_elo       INTEGER,
    site            TEXT,
    external_id     TEXT,
    external_url    TEXT,
    played_at       TEXT NOT NULL,
    created_at      TEXT NOT NULL
);
CREATE INDEX idx_games_user_played ON games(user_id, played_at DESC, id DESC);
CREATE UNIQUE INDEX idx_games_external_dedup ON games(user_id, source, external_id) WHERE external_id IS NOT NULL;
CREATE INDEX idx_games_filters ON games(user_id, source, time_class, player_color, played_at DESC);

CREATE TABLE game_reviews (
    game_id        TEXT PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
    engine         TEXT NOT NULL DEFAULT '',
    target_depth   INTEGER NOT NULL DEFAULT 16,
    accuracy_white REAL NOT NULL,
    accuracy_black REAL NOT NULL,
    brilliant_w    INTEGER NOT NULL DEFAULT 0,
    brilliant_b    INTEGER NOT NULL DEFAULT 0,
    great_w        INTEGER NOT NULL DEFAULT 0,
    great_b        INTEGER NOT NULL DEFAULT 0,
    blunder_w      INTEGER NOT NULL DEFAULT 0,
    blunder_b      INTEGER NOT NULL DEFAULT 0,
    moves_json     TEXT NOT NULL,
    created_at     TEXT NOT NULL
);

CREATE TABLE external_connections (
    id             TEXT PRIMARY KEY,
    user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    platform       TEXT NOT NULL CHECK (platform IN ('chesscom', 'lichess')),
    username       TEXT NOT NULL,
    synced_at      TEXT,
    latest_game_ts INTEGER NOT NULL DEFAULT 0,
    floor_game_ts  INTEGER NOT NULL DEFAULT 0,
    status         TEXT NOT NULL DEFAULT 'idle',
    last_error     TEXT NOT NULL DEFAULT '',
    updated_at     TEXT NOT NULL,
    UNIQUE (user_id, platform)
);

-- =============================================================================
-- 4. Puzzle Catalog, Daily, Rush & User Attempts
-- =============================================================================

CREATE TABLE puzzles (
    id                TEXT PRIMARY KEY,
    fen               TEXT NOT NULL,
    moves_json        TEXT NOT NULL,
    rating            INTEGER NOT NULL,
    themes_json       TEXT NOT NULL,
    is_daily_eligible INTEGER NOT NULL DEFAULT 0 CHECK (is_daily_eligible IN (0, 1))
) WITHOUT ROWID;
CREATE INDEX idx_puzzles_rating ON puzzles(rating);
CREATE INDEX idx_puzzles_daily_eligible ON puzzles(rating) WHERE is_daily_eligible = 1;

CREATE TABLE puzzle_themes (
    theme     TEXT NOT NULL,
    rating    INTEGER NOT NULL,
    puzzle_id TEXT NOT NULL REFERENCES puzzles(id) ON DELETE CASCADE,
    PRIMARY KEY (theme, rating, puzzle_id)
) WITHOUT ROWID;

CREATE TABLE daily_puzzles (
    puzzle_date TEXT PRIMARY KEY,
    puzzle_id   TEXT NOT NULL REFERENCES puzzles(id) ON DELETE RESTRICT
) WITHOUT ROWID;

CREATE TABLE puzzle_attempts (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    puzzle_id     TEXT NOT NULL REFERENCES puzzles(id) ON DELETE RESTRICT,
    mode          TEXT NOT NULL CHECK (mode IN ('rated', 'daily', 'rush', 'custom', 'opening')),
    solved        INTEGER NOT NULL CHECK (solved IN (0, 1)),
    used_hint     INTEGER NOT NULL CHECK (used_hint IN (0, 1)),
    missed        INTEGER NOT NULL DEFAULT 0 CHECK (missed IN (0, 1)),
    seconds       INTEGER NOT NULL DEFAULT 0,
    correct_moves INTEGER NOT NULL DEFAULT 0,
    rating_delta  INTEGER NOT NULL DEFAULT 0,
    points        INTEGER NOT NULL DEFAULT 0,
    puzzle_rating INTEGER NOT NULL DEFAULT 0,
    themes_json   TEXT NOT NULL DEFAULT '[]',
    created_at    TEXT NOT NULL
);
CREATE INDEX idx_puzzle_attempts_user_created ON puzzle_attempts(user_id, created_at DESC);
CREATE INDEX idx_puzzle_attempts_user_puzzle ON puzzle_attempts(user_id, puzzle_id);
CREATE INDEX idx_puzzle_attempts_user_mode ON puzzle_attempts(user_id, mode, created_at DESC);

CREATE TABLE puzzle_attempt_themes (
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    theme        TEXT NOT NULL,
    attempt_id   INTEGER NOT NULL REFERENCES puzzle_attempts(id) ON DELETE CASCADE,
    clean_solved INTEGER NOT NULL CHECK (clean_solved IN (0, 1)),
    PRIMARY KEY (user_id, theme, attempt_id)
) WITHOUT ROWID;

CREATE TABLE rush_sessions (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    config      TEXT NOT NULL CHECK (config IN ('3', '5', 'survival')),
    score       INTEGER NOT NULL DEFAULT 0,
    misses      INTEGER NOT NULL DEFAULT 0,
    started_at  TEXT NOT NULL,
    finished_at TEXT
);
CREATE INDEX idx_rush_sessions_user ON rush_sessions(user_id, started_at DESC);

-- =============================================================================
-- 5. Openings, Repertoires, SRS (FSRS-5), Arena, ECO, Explorer & Lessons
-- =============================================================================

CREATE TABLE eco_positions (
    epd      TEXT PRIMARY KEY,
    eco_code TEXT NOT NULL,
    name     TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE repertoires (
    id            TEXT PRIMARY KEY,
    owner_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    name          TEXT NOT NULL,
    side          TEXT NOT NULL CHECK (side IN ('w', 'b')),
    tint          TEXT NOT NULL DEFAULT '',
    key_moves     TEXT NOT NULL DEFAULT '',
    is_custom     INTEGER NOT NULL DEFAULT 0 CHECK (is_custom IN (0, 1)),
    created_at    TEXT NOT NULL
);
CREATE INDEX idx_repertoires_owner ON repertoires(owner_user_id);
CREATE INDEX idx_repertoires_official_side ON repertoires(side) WHERE owner_user_id IS NULL;

CREATE TABLE repertoire_lines (
    id            TEXT PRIMARY KEY,
    repertoire_id TEXT NOT NULL REFERENCES repertoires(id) ON DELETE CASCADE,
    name          TEXT NOT NULL,
    moves         TEXT NOT NULL,
    weight        REAL NOT NULL DEFAULT 0,
    essential     INTEGER NOT NULL DEFAULT 1 CHECK (essential IN (0, 1)),
    sort_order    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_repertoire_lines_rep ON repertoire_lines(repertoire_id, essential, sort_order);

CREATE TABLE repertoire_replies (
    repertoire_id    TEXT NOT NULL REFERENCES repertoires(id) ON DELETE CASCADE,
    pos_key          TEXT NOT NULL,
    san              TEXT NOT NULL,
    band_counts_json TEXT NOT NULL,
    PRIMARY KEY (repertoire_id, pos_key, san)
) WITHOUT ROWID;

CREATE TABLE repertoire_puzzles (
    repertoire_id TEXT NOT NULL REFERENCES repertoires(id) ON DELETE CASCADE,
    rating        INTEGER NOT NULL,
    puzzle_id     TEXT NOT NULL REFERENCES puzzles(id) ON DELETE CASCADE,
    PRIMARY KEY (repertoire_id, rating, puzzle_id)
) WITHOUT ROWID;

CREATE TABLE srs_cards (
    user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    line_id          TEXT NOT NULL REFERENCES repertoire_lines(id) ON DELETE CASCADE,
    stability        REAL NOT NULL,
    difficulty       REAL NOT NULL,
    due_date         TEXT NOT NULL,
    last_review_date TEXT NOT NULL,
    reps             INTEGER NOT NULL DEFAULT 0,
    lapses           INTEGER NOT NULL DEFAULT 0,
    last_result      TEXT NOT NULL DEFAULT 'pass' CHECK (last_result IN ('pass', 'fail')),
    updated_at       TEXT NOT NULL,
    PRIMARY KEY (user_id, line_id)
) WITHOUT ROWID;
CREATE INDEX idx_srs_cards_due ON srs_cards(user_id, due_date);

CREATE TABLE arena_ratings (
    user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    repertoire_id TEXT NOT NULL REFERENCES repertoires(id) ON DELETE CASCADE,
    value         INTEGER NOT NULL,
    rd            REAL NOT NULL,
    vol           REAL NOT NULL,
    best          INTEGER NOT NULL,
    updated_at    TEXT NOT NULL,
    PRIMARY KEY (user_id, repertoire_id)
) WITHOUT ROWID;

CREATE TABLE explorer_positions (
    epd        TEXT PRIMARY KEY,
    white_wins INTEGER NOT NULL DEFAULT 0,
    draws      INTEGER NOT NULL DEFAULT 0,
    black_wins INTEGER NOT NULL DEFAULT 0,
    moves_json TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE lesson_progress (
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_id    TEXT NOT NULL,
    current_page INTEGER NOT NULL DEFAULT 0,
    done         INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
    done_at      TEXT,
    updated_at   TEXT NOT NULL,
    PRIMARY KEY (user_id, course_id)
) WITHOUT ROWID;
