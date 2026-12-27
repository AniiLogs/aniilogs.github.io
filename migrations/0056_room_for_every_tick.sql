-- A tick takes about 165 characters (its id in the list and again in the change log), so a list was full at some 3,100 of
-- the 7,000 there are to make, and nothing after that was kept. SQLite can't widen a CHECK in place, so both tables are
-- rebuilt with room for all of them: same columns, rows, keys and index. (src/index.js: MAX_PROGRESS_BYTES; a D1 row
-- takes two million bytes at most.)
PRAGMA defer_foreign_keys = true;

CREATE TABLE character_progress_new (
  game_uid TEXT PRIMARY KEY CHECK (length(game_uid) BETWEEN 1 AND 24),
  discord_id TEXT NOT NULL REFERENCES users(discord_id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  data_json TEXT NOT NULL CHECK (length(data_json) <= 1900000),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) WITHOUT ROWID;
INSERT INTO character_progress_new (game_uid, discord_id, revision, data_json, created_at, updated_at)
SELECT game_uid, discord_id, revision, data_json, created_at, updated_at FROM character_progress;
DROP TABLE character_progress;
ALTER TABLE character_progress_new RENAME TO character_progress;
CREATE INDEX IF NOT EXISTS character_progress_owner_idx ON character_progress(discord_id);

CREATE TABLE progress_snapshots_new (
  discord_id TEXT PRIMARY KEY REFERENCES users(discord_id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  data_json TEXT NOT NULL CHECK (length(data_json) <= 1900000),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) WITHOUT ROWID;
INSERT INTO progress_snapshots_new (discord_id, revision, data_json, created_at, updated_at)
SELECT discord_id, revision, data_json, created_at, updated_at FROM progress_snapshots;
DROP TABLE progress_snapshots;
ALTER TABLE progress_snapshots_new RENAME TO progress_snapshots;
