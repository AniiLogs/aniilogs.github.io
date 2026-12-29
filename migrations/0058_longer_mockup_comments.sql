-- Comments on the mock-ups of planned features (/preview/) may have up to 1000 characters. run_comments.body holds at most
-- 500 (0036), so the rest of a longer one stands here; empty for every comment on a run. Nothing stored changes.
ALTER TABLE run_comments ADD COLUMN body_more TEXT CHECK (body_more IS NULL OR length(body_more) <= 500);
