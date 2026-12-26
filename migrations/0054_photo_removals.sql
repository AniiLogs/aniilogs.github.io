-- Photos staff took off a player's profile: aLogs sends new photos by itself, so without this the same photo would come
-- back. Only the game's id of the photo is kept, not the picture. Only a new table: safe on the live data. Deleting the
-- account deletes its rows.
CREATE TABLE IF NOT EXISTS profile_photo_removals (
  discord_id TEXT NOT NULL,                   -- whose photo
  game_photo_id TEXT NOT NULL,
  removed_by TEXT,                            -- the staff account
  removed_at INTEGER NOT NULL,                -- seconds
  PRIMARY KEY (discord_id, game_photo_id),
  FOREIGN KEY (discord_id) REFERENCES users(discord_id) ON DELETE CASCADE,
  FOREIGN KEY (removed_by) REFERENCES users(discord_id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS profile_photo_removals_by_idx ON profile_photo_removals (removed_by);
