-- A run staff hid as cheated or invalid (the owner, 3 Dec 2026: staff hide and invalidate, only the owner deletes).
--   moderation_json  { reason: "cheated" | "invalid", at, by }: set on every copy of the run when staff hide it, cleared
--                    when they show it again. Its own column, so a re-send of the run (which replaces extra_json) never
--                    undoes it; a copy that arrives later takes it from the copies already hidden.
ALTER TABLE leaderboard_submissions ADD COLUMN moderation_json TEXT;
