-- Community votes on the Holo-Battle Sim runs the checks hold (the owner, 18 Dec 2026; src/review-post.js): each held run
-- gets a thread in the Discord server's review forum, with Approve and Reject buttons. Safe to apply again.
-- review_threads: one row while a run's thread is up (the row goes when the thread is deleted).
--   submission_id  the run (no foreign key: a deleted run's thread still has to be deleted)
--   thread_id      the Discord thread; NULL while it is being made
--   at             when it was made
CREATE TABLE IF NOT EXISTS review_threads (
  submission_id TEXT PRIMARY KEY,
  thread_id TEXT UNIQUE,
  at INTEGER NOT NULL
) WITHOUT ROWID;
-- review_votes: one vote a person a run; deleted with the thread (the count stays in the run's verify_json).
--   voter_id  the Discord account that clicked
--   vote      1 approve, -1 reject
CREATE TABLE IF NOT EXISTS review_votes (
  submission_id TEXT NOT NULL,
  voter_id TEXT NOT NULL,
  vote INTEGER NOT NULL CHECK (vote IN (1, -1)),
  at INTEGER NOT NULL,
  PRIMARY KEY (submission_id, voter_id)
) WITHOUT ROWID;
