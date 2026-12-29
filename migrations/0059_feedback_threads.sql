-- The Discord threads our bot opened for what people think of a planned feature's mock-up (src/feedback-threads.js): one
-- per feature, in the forum that also has the runs' votes (review_threads, 0048; neither knows the other's threads).
-- Nothing people write there is stored. Safe to apply again.
--   feature    the mock-up's name (aniilogs.app/preview/<feature>/)
--   thread_id  the Discord thread; NULL while it is being made
--   at         when it was made, in milliseconds
CREATE TABLE IF NOT EXISTS feedback_threads (
  feature TEXT PRIMARY KEY,
  thread_id TEXT UNIQUE,
  at INTEGER NOT NULL
) WITHOUT ROWID;
