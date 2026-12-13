-- Accounts whose runs are pen tests (the owner, 13 Dec 2026): someone who sends spoofed or suspicious runs on purpose
-- to help build the anti-cheat. Every run such an account sends from added_at on is hidden as it arrives
-- (moderation_json { reason: "pentest" }): off every board, ladder, points total and notice, seen by the owner alone.
-- Runs sent before added_at stay as they are. Only the owner adds or removes an account (from its profile).
--   discord_id  the account
--   added_at    when the owner added it
CREATE TABLE IF NOT EXISTS pen_testers (
  discord_id TEXT PRIMARY KEY,
  added_at INTEGER NOT NULL
) WITHOUT ROWID;

-- the profile the owner named on 13 Dec 2026 (the switch on the profile turns it off)
INSERT OR IGNORE INTO pen_testers (discord_id, added_at)
  SELECT discord_id, CAST(strftime('%s', 'now') AS INTEGER) FROM profiles WHERE public_id = 'movU2ZteD4aA';
