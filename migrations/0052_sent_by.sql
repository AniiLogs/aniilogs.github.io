-- Who really sent a run whose game account (UID) another AniiLogs account holds: it goes to the UID's holder
-- (discord_id), and this says whose sign-in it came with. Empty when the holder sent it. Never shown: for staff, the
-- daily limit, held accounts, and so a sender can add a clip to what they sent. Cleared when that account is deleted.
ALTER TABLE leaderboard_submissions ADD COLUMN sent_by TEXT;
CREATE INDEX leaderboard_submissions_sent_by_idx ON leaderboard_submissions(sent_by, kind, client_run_id) WHERE sent_by IS NOT NULL;

-- What the UID on the run's fight pictures said (docs/picture-reader.md). A run sent by the holder: empty, or 'differs'
-- (listed for staff). One sent with another sign-in counts only once its pictures show the UID: 'waiting' for them, 'seen',
-- 'other' (they show another UID), 'unread' (none could be read), or 'accepted' by staff.
ALTER TABLE leaderboard_submissions ADD COLUMN uid_check TEXT;
CREATE INDEX leaderboard_submissions_uid_check_idx ON leaderboard_submissions(uid_check) WHERE uid_check IS NOT NULL;

-- Until then it is hidden, whatever else (a check that lets it go, its clip) would show it.
CREATE TRIGGER runs_uid_unseen_sent AFTER INSERT ON leaderboard_submissions
WHEN NEW.status = 'visible' AND NEW.uid_check IN ('waiting', 'other', 'unread')
BEGIN
  UPDATE leaderboard_submissions SET status = 'hidden' WHERE submission_id = NEW.submission_id;
END;
CREATE TRIGGER runs_uid_unseen AFTER UPDATE OF status, uid_check ON leaderboard_submissions
WHEN NEW.status = 'visible' AND NEW.uid_check IN ('waiting', 'other', 'unread')
BEGIN
  UPDATE leaderboard_submissions SET status = 'hidden' WHERE submission_id = NEW.submission_id;
END;
