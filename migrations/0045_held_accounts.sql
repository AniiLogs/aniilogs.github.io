-- Held accounts (the owner, 13 Dec 2026): every run a held account sends from added_at on is hidden as it arrives
-- (moderation_json { reason: "held" }): off every board, ladder, points total and notice, seen by the owner alone.
-- Runs sent before added_at stay as they are. Only the owner holds an account or lets it go (from its profile).
-- Safe to apply again: the table, the account the owner named and the reason on its stored runs only ever settle.
--   discord_id  the account
--   added_at    when the owner held it
CREATE TABLE IF NOT EXISTS held_accounts (
  discord_id TEXT PRIMARY KEY,
  added_at INTEGER NOT NULL
) WITHOUT ROWID;

-- the profile the owner named on 13 Dec 2026 (the switch on the profile lets it go)
INSERT OR IGNORE INTO held_accounts (discord_id, added_at)
  SELECT discord_id, CAST(strftime('%s', 'now') AS INTEGER) FROM profiles WHERE public_id = 'movU2ZteD4aA';

-- a held account's runs already hidden under an earlier name for the reason: "held" now (staff's own reasons stay)
UPDATE leaderboard_submissions SET moderation_json = json_set(moderation_json, '$.reason', 'held')
  WHERE discord_id IN (SELECT discord_id FROM held_accounts) AND json_valid(moderation_json)
    AND json_extract(moderation_json, '$.reason') NOT IN ('cheated', 'invalid', 'held');
