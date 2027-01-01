-- A boss that fell in the clock's last two seconds (src/index.js killedAtTheEnd): at the left and right bosses a run with a
-- kill's score is a kill, also when its time is the clock's. The runs stored as timed out with such a score (12 on 1 Jan
-- 2027, each checked) get the ending the site gives a new one; score, stars, time and pictures stay. The middle stays as it
-- is: with two bosses the score doesn't tell. Each week's bosses stand in interlink_cycles in the order left, middle, right.
UPDATE leaderboard_submissions SET outcome = 'cleared', cleared = 1
WHERE kind = 'interlink_run' AND outcome = 'time-up' AND CAST(cycle AS INTEGER) >= 4000 AND score >= 25000
  AND EXISTS (SELECT 1 FROM interlink_cycles week WHERE week.id = leaderboard_submissions.cycle
    AND leaderboard_submissions.boss_id IN (json_extract(week.bosses_json, '$[0].id'), json_extract(week.bosses_json, '$[2].id')));
