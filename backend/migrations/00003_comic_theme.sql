-- SQLite requires rebuilding the table to extend both theme CHECK constraints.
CREATE TABLE user_preferences_new (
    user_id               TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    difficulty            TEXT NOT NULL DEFAULT 'standard' CHECK (difficulty IN ('standard', 'hard', 'extra', 'random')),
    sound                 INTEGER NOT NULL DEFAULT 1 CHECK (sound IN (0, 1)),
    theme                 TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('system', 'light', 'dark', 'midnight', 'comic')),
    board_theme           TEXT NOT NULL DEFAULT 'wood' CHECK (board_theme IN ('wood', 'green', 'ocean', 'slate', 'lilac', 'coral', 'comic')),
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

INSERT INTO user_preferences_new SELECT * FROM user_preferences;
DROP TABLE user_preferences;
ALTER TABLE user_preferences_new RENAME TO user_preferences;
