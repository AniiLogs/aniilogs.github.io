-- A player's own Holo-Battle Sim teams, as species (aLogs issue 427): the desktop app learns which species each of the
-- player's own Aniimo is from the Sim's Training Details screen and sends each level's team as species in slot order
-- (POST /api/leaderboard/characters/sim-teams, desktop token, own characters only). The game's Aniimo ids are never
-- sent. Read back only by the same signed-in account, for the Team Builder's "Import from game". Safe to apply again.
--   discord_id  the account that sent it (its rows go when the account is deleted)
--   game_uid    the account's own character the teams belong to
--   level_id    the game's Sim level id (the client cache's pet_team key)
--   trial       the trial's name, when the app knows the level ("Training of Water")
--   level       the level's recommended level
--   team_json   [species | null] in slot order, at most 5
--   updated_at  when the app last sent this level
CREATE TABLE IF NOT EXISTS sim_teams (
  discord_id TEXT NOT NULL,
  game_uid TEXT NOT NULL CHECK (length(game_uid) BETWEEN 6 AND 20),
  level_id INTEGER NOT NULL,
  trial TEXT CHECK (trial IS NULL OR length(trial) <= 60),
  level INTEGER,
  team_json TEXT NOT NULL CHECK (length(team_json) <= 400),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (discord_id, game_uid, level_id),
  FOREIGN KEY (discord_id) REFERENCES users(discord_id) ON DELETE CASCADE
) WITHOUT ROWID;
