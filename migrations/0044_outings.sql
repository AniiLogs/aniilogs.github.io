-- Aniimo Outings (src/outings.js): what Aniimo bring back from Outings, read from the game's Trip Rewards screen by the
-- aLogs plug-in github.com/AniiLogs/AniimoOutings. No player name, UID or account: the sender's network only as a
-- salted hash (ip_hash), for the rate limit and to keep a screen sent twice once.
CREATE TABLE IF NOT EXISTS outing_records (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  ip_hash TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  plugin_version TEXT,
  place_id INTEGER,
  trip_id INTEGER,
  reference_build TEXT,
  record_json TEXT NOT NULL,
  named_json TEXT NOT NULL,
  picture_key TEXT
);
CREATE INDEX IF NOT EXISTS outing_records_created ON outing_records (created_at);
CREATE INDEX IF NOT EXISTS outing_records_sender ON outing_records (ip_hash, created_at);
CREATE INDEX IF NOT EXISTS outing_records_same ON outing_records (ip_hash, content_hash);

-- One row per reward card, named as well as the reference allows (made again by POST /api/admin/outings/identify).
CREATE TABLE IF NOT EXISTS outing_drops (
  record_id TEXT NOT NULL,
  row_index INTEGER NOT NULL,
  card_index INTEGER NOT NULL,
  place_id INTEGER,
  trip_id INTEGER,
  aniimo_key TEXT,
  item_id INTEGER,
  item_name TEXT,
  quality INTEGER,
  colour TEXT,
  count INTEGER,
  score REAL,
  PRIMARY KEY (record_id, row_index, card_index)
);
CREATE INDEX IF NOT EXISTS outing_drops_item ON outing_drops (place_id, trip_id, item_id);
