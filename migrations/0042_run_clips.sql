-- The short clips of a run's fight aLogs sends after the run, for staff only; kept 7 days.
--   submission_id, n  the run and the clip's number in it
--   evidence_key      the MP4 in the evidence store
--   at, t             when it was recorded (unix seconds), and how far into the fight or match
CREATE TABLE IF NOT EXISTS run_clips (
  submission_id TEXT NOT NULL,
  n INTEGER NOT NULL,
  evidence_key TEXT NOT NULL,
  at INTEGER,
  t INTEGER,
  bytes INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (submission_id, n)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS run_clips_age ON run_clips (created_at);
