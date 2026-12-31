-- Egg Heist matches sent without their season get the one they were played in: aLogs up to 0.1.50 only knew it once the
-- player had opened the Rank Info screen. The dates are the game's (season_stage_timeline_data, the same on all four
-- servers) and those of EGG_SEASONS in src/index.js, which fills in the ones that arrive from now on. Only empty seasons
-- change; a match from outside both keeps none. Safe to apply again.
UPDATE leaderboard_submissions
SET cycle = CASE WHEN COALESCE(played_at, created_at) <= 1796860799 THEN 'S1' ELSE 'S2' END
WHERE kind = 'eggheist_match' AND cycle IS NULL
  AND (COALESCE(played_at, created_at) BETWEEN 1789502400 AND 1796860799      -- S1: 15 Sep 2026 20:00 - 9 Dec 23:59:59 UTC
    OR COALESCE(played_at, created_at) BETWEEN 1796868000 AND 1804118399);    -- S2: 10 Dec 2026 02:00 - 4 Mar 2027 01:59:59 UTC
