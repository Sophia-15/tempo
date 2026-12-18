-- Small key-value metadata table for static catalog parameters (e.g. repertoire rating bands & dataset stats).
CREATE TABLE catalog_meta (
    key        TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
) WITHOUT ROWID;
