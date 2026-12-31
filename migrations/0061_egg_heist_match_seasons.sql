-- Egg Heist matches get the season they were played in. aLogs up to 0.1.50 sent the one it last saw on the Rank Info
-- screen: none before that screen was opened, and an old one after a season change. The dates are the game's
-- (season_stage_timeline_data, the same on all four servers) and those of EGG_SEASONS in src/index.js, which does the
-- same for the ones that arrive from now on. A match without a played time goes by when it arrived, and only if it has no
-- season; one from outside both seasons stays as it is. Safe to apply again.
UPDATE leaderboard_submissions
SET cycle = CASE WHEN COALESCE(played_at, created_at) <= 1796860799 THEN 'S1' ELSE 'S2' END
WHERE kind = 'eggheist_match' AND (cycle IS NULL OR played_at IS NOT NULL)
  AND ((COALESCE(played_at, created_at) BETWEEN 1789502400 AND 1796860799 AND cycle IS NOT 'S1')     -- S1: 15 Sep 2026 20:00 - 9 Dec 23:59:59 UTC
    OR (COALESCE(played_at, created_at) BETWEEN 1796868000 AND 1804118399 AND cycle IS NOT 'S2'));   -- S2: 10 Dec 2026 02:00 - 3 Mar 2027 23:59:59 UTC
