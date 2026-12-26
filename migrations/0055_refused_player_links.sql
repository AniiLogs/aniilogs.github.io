-- Wrong links between a player's name and a UID, taken off by staff or by the player whose UID it is (player-links.js).
-- aLogs sends what it sees on a player card again each time, so the pair is kept here and passed over instead of its
-- player_sightings rows being deleted; staff can put it back, which removes the row. Only a new table: safe on the live data.
CREATE TABLE IF NOT EXISTS refused_player_links (
  game_uid TEXT NOT NULL,
  skeleton TEXT NOT NULL,                     -- the name with look-alike letters folded together, as in player_sightings
  refused_by TEXT,                            -- the account that took it off
  refused_at INTEGER NOT NULL,                -- seconds
  refused INTEGER NOT NULL DEFAULT 1,         -- 0: being put back (the row goes once its runs are settled)
  settled INTEGER NOT NULL DEFAULT 0,         -- 1: every run is settled again; 0: stopped halfway, to be finished
  PRIMARY KEY (game_uid, skeleton),
  FOREIGN KEY (refused_by) REFERENCES users(discord_id) ON DELETE SET NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS refused_player_links_by_idx ON refused_player_links (refused_by);
