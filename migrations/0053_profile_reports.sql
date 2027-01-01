-- Reports of a player's page (its headline, status, links and texts): one per account and page until staff deal with
-- it. Only a new table: safe on the live data. Deleting either account deletes its reports.
CREATE TABLE IF NOT EXISTS profile_reports (
  discord_id TEXT NOT NULL,                   -- whose page
  reported_by TEXT NOT NULL,
  reason TEXT CHECK (reason IS NULL OR length(reason) <= 200),
  created_at INTEGER NOT NULL,                -- seconds
  PRIMARY KEY (discord_id, reported_by),
  FOREIGN KEY (discord_id) REFERENCES users(discord_id) ON DELETE CASCADE,
  FOREIGN KEY (reported_by) REFERENCES users(discord_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS profile_reports_by_idx ON profile_reports (reported_by);
