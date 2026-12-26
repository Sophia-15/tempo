-- Cached AI-written puzzle explanations (one per puzzle + language).
-- Arrows, points, and board states are always computed deterministically;
-- this table caches the verified plain-text sentences so each puzzle is written once.

CREATE TABLE puzzle_explanations (
    puzzle_id  TEXT NOT NULL,
    lang       TEXT NOT NULL CHECK (lang IN ('en', 'pt')),
    data_json  TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (puzzle_id, lang)
) WITHOUT ROWID;
