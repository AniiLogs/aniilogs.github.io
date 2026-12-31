-- The game's Profile screen numbers (Collection Progress) day by day, so a profile can say how much they grew: one row a
-- character and day, written when aLogs sends numbers that changed (src/profile-history.js). Until now only the latest
-- were kept (game_characters.stats_json). Only a new table: safe on the live data. The rows belong to the character:
-- they stay with it when it moves to another account, and go when it is unlinked or the account is deleted.
CREATE TABLE IF NOT EXISTS character_numbers (
  game_uid TEXT NOT NULL REFERENCES game_characters(game_uid) ON DELETE CASCADE,
  day INTEGER NOT NULL,                       -- days since 1970-01-01, UTC
  numbers_json TEXT NOT NULL CHECK (json_valid(numbers_json) AND length(numbers_json) <= 500),      -- {"aniimoPoint":206,...}
  PRIMARY KEY (game_uid, day)
) WITHOUT ROWID;
