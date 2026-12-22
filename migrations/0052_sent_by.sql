-- Who really sent a record whose game account (UID) another AniiLogs account holds: it goes to the UID's holder
-- (discord_id), and this says whose sign-in it came with. Empty when the holder sent it. Never shown: for staff, the
-- daily limit, held accounts, and so a sender can add a clip to what they sent. Cleared when that account is deleted.
ALTER TABLE leaderboard_submissions ADD COLUMN sent_by TEXT;
CREATE INDEX leaderboard_submissions_sent_by_idx ON leaderboard_submissions(sent_by, kind, client_run_id) WHERE sent_by IS NOT NULL;
