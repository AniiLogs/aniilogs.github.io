-- Interlink runs whose awards (the title under each player in the run viewer) were missing though their result screen shows
-- them: aLogs up to 0.1.49 sent "Most Hits Taken" for its opposite too, so the site left it out, and a few were not read.
-- These 22 were read by eye off the runs' own result screen pictures on 1 Jan 2027. Each goes to the card with that
-- run's Average DPS; statChecked tells the API that it is sure. Nothing else of a card changes; safe to apply again.
WITH seen(run, dps, stat, value) AS (
  VALUES
    ('hOiHqC4LQ2duYnap', 78448, 'Most Damage Taken', 14047),
    ('hOiHqC4LQ2duYnap', 36237, 'Most Damage Taken', 10564),
    ('hOiHqC4LQ2duYnap', 151235, 'Total Damage Dealt', 21310400),
    ('ZhcQGYtClbRuWnsR', 160182, 'Dealt the Last Strike', NULL),
    ('1xEnOL6X4bUMdE5g', 9262, 'Most Damage Taken', 3987),
    ('lFaly0Iz-R4WPDpV', 52977, 'Most Hits Taken', 31),
    ('f4oG56_aEUHyiBEp', 14640, 'Most Hits Taken', 94),
    ('B7KTZyjk3Bk_kHlK', 78727, 'Most Hits Taken', 60),
    ('5q_PbrBIEszg2qah', 37412, 'Most Hits Taken', 11),
    ('3g8tjQrob-jbreSt', 43797, 'Most Hits Taken', 7),
    ('igAEIlAaRAb9fvAl', 45529, 'Dealt the Last Strike', NULL),
    ('igAEIlAaRAb9fvAl', 46352, 'Most Hits Taken', 4),
    ('JSkwr3sJohMblERv', 41862, 'Total BREAK Damage', 1290363),
    ('XgNykQoxnzZz07rP', 14260, 'Most Hits Taken', 20),
    ('IUj86O9gNx9S8qye', 28881, 'Most Hits Taken', 26),
    ('7pIEv7Qs8_Y16YKZ', 18419, 'Total BREAK Damage', 373504),
    ('Nuf5IfLXY9-clAqv', 4039, 'Most Hits Taken', 12),
    ('Yceyu_xvgUuqyx5J', 151053, 'Total BREAK Damage', 289174),
    ('YHVK6zwX1XK94lje', 2703, 'Most Hits Taken', 53),
    ('INqh1Jfox8IcxJ21', 2703, 'Most Hits Taken', 53),
    ('aQGpxBO_ORVew1AM', 22933, 'Most Hits Taken', 40),
    ('I-WnSk-PMXRcEBgQ', 22933, 'Most Hits Taken', 40)
)
UPDATE leaderboard_submissions
SET players_json = (
  SELECT json_group_array(json(CASE WHEN seen.stat IS NULL THEN card.value
    ELSE json_set(card.value, '$.stat', seen.stat, '$.value', seen.value, '$.statChecked', json('true')) END))
  FROM (SELECT key, value FROM json_each(leaderboard_submissions.players_json) ORDER BY key) AS card
  LEFT JOIN seen ON seen.run = leaderboard_submissions.submission_id AND seen.dps = json_extract(card.value, '$.avgDps'))
WHERE kind = 'interlink_run' AND submission_id IN (SELECT run FROM seen) AND json_valid(players_json);
