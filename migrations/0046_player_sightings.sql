-- Players seen on the game's Profile screen (aLogs issue 407): when an aLogs user opens another player's Profile
-- (player card > Profile), the app reads the name and UID the game shows there and sends them. A seat of a run that
-- no copy and no note links gets that UID only when one of the run's own senders saw that name with it within
-- COMPANION_WINDOW_S of the run (sightingNotes in index.js). Internal only: never listed or sent to anyone.
-- Safe to apply again.
--   game_uid        the UID the Profile showed
--   character_name  the name the Profile showed
--   skeleton        the name with look-alike letters folded together (nameSkeleton), what seats are matched by
--   seen_by         the account whose app saw it (its rows go when that account is deleted)
--   source          where it was read: 'profile'
--   first_seen_at / last_seen_at
CREATE TABLE IF NOT EXISTS player_sightings (
  game_uid TEXT NOT NULL CHECK (length(game_uid) BETWEEN 6 AND 20),
  character_name TEXT NOT NULL CHECK (length(character_name) BETWEEN 1 AND 40),
  skeleton TEXT NOT NULL,
  seen_by TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'profile',
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  PRIMARY KEY (game_uid, character_name, seen_by),
  FOREIGN KEY (seen_by) REFERENCES users(discord_id) ON DELETE CASCADE
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS player_sightings_seen_idx ON player_sightings(seen_by, skeleton, last_seen_at);
