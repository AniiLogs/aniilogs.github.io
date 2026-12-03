-- Accounts whose scores from the game's menu (interlink_best) count on the boards (the owner, 3 Dec 2026). A menu
-- score has no proof behind it, so nobody else's counts; only the owner adds or removes an account here, never
-- anything automatic.
--   discord_id  the account
--   added_at    when the owner added it
CREATE TABLE IF NOT EXISTS menu_trusted (
  discord_id TEXT PRIMARY KEY,
  added_at INTEGER NOT NULL
) WITHOUT ROWID;
