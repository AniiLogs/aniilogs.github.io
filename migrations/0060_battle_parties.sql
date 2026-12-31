-- A player's own Battle Parties, as the forms in them (aLogs issue 546): the desktop app reads them while the player has
-- the game's list of them open and sends each one's name and its four Aniimo (POST
-- /api/leaderboard/characters/battle-parties, desktop token, own characters only). Read back only by the same signed-in
-- account, for the Team Builder's import. One list for each character. Safe to apply again.
--   game_uid    the account's own character the parties belong to
--   place       its place in the game's list, from 0
--   discord_id  the account that sent it (its rows go when the account is deleted or the character is unlinked)
--   name        what the player calls it, cleaned
--   team_json   [form id | "" for an empty place | null for one that isn't known] in slot order, at most 4
--   updated_at  when the app last sent the list
CREATE TABLE IF NOT EXISTS battle_parties (
  game_uid TEXT NOT NULL CHECK (length(game_uid) BETWEEN 6 AND 20),
  place INTEGER NOT NULL CHECK (place BETWEEN 0 AND 15),
  discord_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(name) <= 40),
  team_json TEXT NOT NULL CHECK (length(team_json) <= 100),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (game_uid, place),
  FOREIGN KEY (discord_id) REFERENCES users(discord_id) ON DELETE CASCADE
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS battle_parties_by_account ON battle_parties (discord_id);
