-- Fifteen Interlink runs of October to December whose Battle Data an early reader got wrong (the owner, 1 Jan): it left out a
-- number it couldn't read, so the ones after it slipped one place; twice players had another's card, once an award's own number
-- was misread. Worked out from each run's own numbers: every award fits its card again. What isn't known is NULL, never 0.
-- Score, stars, time and names stay. The old numbers are kept in the check ($.before), with who checked the run ($.review.by
-- "claude": the orange tick) and what was wrong ($.correction, the note on its Comments tab). A run changed since is left alone.
CREATE TABLE run_fix (id TEXT NOT NULL, how TEXT NOT NULL, i INTEGER NOT NULL, was INTEGER, dps INTEGER, brk INTEGER, taken INTEGER, heal INTEGER, award INTEGER, team INTEGER, PRIMARY KEY (id, i));
INSERT INTO run_fix (id, how, i, was, dps, brk, taken, heal, award, team) VALUES
    ('4LZuqe2PiMrhUHd2', 'swapped', 0, 31019, 31019, 422053, 11922, 299, NULL, 142827),
    ('4LZuqe2PiMrhUHd2', 'swapped', 1, 23388, 60803, 337507, 20438, 339, NULL, 142827),
    ('4LZuqe2PiMrhUHd2', 'swapped', 2, 60803, 23388, 329395, 6751, 0, NULL, 142827),
    ('JFP6_vmWFvTHN252', 'slipped', 0, 5617, 5617, 1322434, 42551, 3956, NULL, 81058),
    ('JFP6_vmWFvTHN252', 'slipped', 1, 10857, 13298, 141725, 19734, 0, NULL, 81058),
    ('JFP6_vmWFvTHN252', 'slipped', 2, 13298, 51286, NULL, NULL, NULL, NULL, 81058),
    ('Pk8ICJRhBYPPcR3z', 'slipped', 0, 70659, NULL, 70659, 24786, 1130, NULL, NULL),
    ('Pk8ICJRhBYPPcR3z', 'slipped', 1, 107509, 13955, 107509, 18374, 1415, NULL, NULL),
    ('Pk8ICJRhBYPPcR3z', 'slipped', 2, 28731, 6131, 1275528, 28731, 3133, NULL, NULL),
    ('Pk8ICJRhBYPPcR3z', 'slipped', 3, NULL, NULL, 88677, 28496, NULL, NULL, NULL),
    ('m0NTEJ292nC1m9yq', 'slipped', 0, 13470, 13470, 1187754, NULL, NULL, NULL, 67450),
    ('m0NTEJ292nC1m9yq', 'slipped', 1, 665795, 30709, 665795, 12964, 0, NULL, 67450),
    ('m0NTEJ292nC1m9yq', 'slipped', 2, 65949, 15964, 65949, 18476, 5418, NULL, 67450),
    ('m0NTEJ292nC1m9yq', 'slipped', 3, NULL, 7307, NULL, NULL, 5494, NULL, 67450),
    ('tZ5t0nh0eMVpSCZL', 'slipped', 0, 11576, 11576, 1669535, 12396, 2181, NULL, 57048),
    ('tZ5t0nh0eMVpSCZL', 'slipped', 1, 21166, 21166, 198931, 21713, 7073, NULL, 57048),
    ('tZ5t0nh0eMVpSCZL', 'slipped', 2, 16578, 16578, 137685, 18945, 4715, NULL, 57048),
    ('tZ5t0nh0eMVpSCZL', 'slipped', 3, 7728, 7728, 40080, 27961, 3522, NULL, 57048),
    ('IhFZ5QbbrOjLodJJ', 'slipped', 0, 8915, 8915, 1064077, 26013, 2260, NULL, 57296),
    ('IhFZ5QbbrOjLodJJ', 'slipped', 1, 14369, 14369, 216211, 6825, 0, NULL, 57296),
    ('IhFZ5QbbrOjLodJJ', 'slipped', 2, 8461, 8461, 58773, 26538, 3522, NULL, 57296),
    ('IhFZ5QbbrOjLodJJ', 'slipped', 3, 25551, 25551, 182641, 33661, 7722, NULL, 57296),
    ('fV8oCSku6EpzpdMm', 'slipped', 0, 4534, 4534, 1124844, 15207, 15571, NULL, 52567),
    ('fV8oCSku6EpzpdMm', 'slipped', 1, 11060, 11060, 567578, 21740, 0, NULL, 52567),
    ('fV8oCSku6EpzpdMm', 'slipped', 2, 23564, 23564, 233510, 33452, 612, NULL, 52567),
    ('fV8oCSku6EpzpdMm', 'slipped', 3, 13409, 13409, 108704, 27007, 4110, NULL, 52567),
    ('OIdmPO0cIG2xOJZa', 'slipped', 0, 11950, 11950, 1087479, 14717, 0, NULL, 60547),
    ('OIdmPO0cIG2xOJZa', 'slipped', 1, 19775, 19775, 850425, 6716, 0, NULL, 60547),
    ('OIdmPO0cIG2xOJZa', 'slipped', 2, 13503, 13503, 292757, 30965, 3143, NULL, 60547),
    ('OIdmPO0cIG2xOJZa', 'slipped', 3, 15319, 15319, 116410, 21513, 4110, NULL, 60547),
    ('gNZMsIxI9iEAkWCp', 'slipped', 0, 6240, 6240, 1106504, 17289, 27576, NULL, 73791),
    ('gNZMsIxI9iEAkWCp', 'slipped', 1, 28003, 28003, 181023, 26186, 408, NULL, 73791),
    ('gNZMsIxI9iEAkWCp', 'slipped', 2, 20735, 20735, 731747, 9187, 0, NULL, 73791),
    ('gNZMsIxI9iEAkWCp', 'slipped', 3, 18813, 18813, 132814, 43347, 2348, NULL, 73791),
    ('p_jG5IxF3K5r_qrl', 'slipped', 0, 9874, 9874, 1487145, 16634, 6217, NULL, 63824),
    ('p_jG5IxF3K5r_qrl', 'slipped', 1, 11064, 11064, 134276, 4232, 3463, NULL, 63824),
    ('p_jG5IxF3K5r_qrl', 'slipped', 2, 25977, 25977, 142191, 30111, 408, NULL, 63824),
    ('p_jG5IxF3K5r_qrl', 'slipped', 3, 16909, 16909, 137018, 17998, 249, NULL, 63824),
    ('TNaBUp8SlhVTL54R', 'card', 0, 41664, 41664, 847797, 23776, 26385, NULL, 120254),
    ('TNaBUp8SlhVTL54R', 'card', 1, 50825, 50825, 331080, 22515, 857, NULL, 120254),
    ('TNaBUp8SlhVTL54R', 'card', 2, 14958, 12807, 1074547, NULL, NULL, NULL, 120254),
    ('tN0G2VZ6-T2NJ8hq', 'award', 0, 77374, 77374, 586862, 8316, 153, 586862, 384134),
    ('tN0G2VZ6-T2NJ8hq', 'award', 1, 112476, 112476, 414130, 0, 0, NULL, 384134),
    ('tN0G2VZ6-T2NJ8hq', 'award', 2, 30021, 30021, 26180, 12828, 1832, NULL, 384134),
    ('tN0G2VZ6-T2NJ8hq', 'award', 3, 164263, 164263, 451909, 5577, 0, NULL, 384134),
    ('RKokRGZPsZ3kGav4', 'slipped', 0, 127826, 127826, 1751306, 13333, 590, NULL, 279895),
    ('RKokRGZPsZ3kGav4', 'slipped', 1, 25752, 25752, 199926, 35750, 4075, NULL, 279895),
    ('RKokRGZPsZ3kGav4', 'slipped', 2, 147356, 30030, 147356, 9494, 242, NULL, 279895),
    ('RKokRGZPsZ3kGav4', 'slipped', 3, 96237, 96287, 1108030, 23402, 898, NULL, 279895),
    ('omSe1yZyhg_McnE0', 'slipped', 0, 19901, 19901, 577441, 11397, 0, NULL, 70268),
    ('omSe1yZyhg_McnE0', 'slipped', 1, 406864, 17090, 406864, 19193, 5308, NULL, 70268),
    ('omSe1yZyhg_McnE0', 'slipped', 2, 405041, 17851, 405041, 22077, 4247, NULL, 70268),
    ('2Uu19HopGKdUmKV8', 'slipped', 0, 6324, 6324, 1108157, 20477, NULL, NULL, NULL),
    ('2Uu19HopGKdUmKV8', 'slipped', 1, 65918, 3280, 65918, 11603, 5641, NULL, NULL),
    ('2Uu19HopGKdUmKV8', 'slipped', 2, 622107, 4511, 622107, 15323, 421, NULL, NULL);

DELETE FROM run_fix WHERE id IN (SELECT f.id FROM run_fix f LEFT JOIN leaderboard_submissions s ON s.submission_id = f.id
  WHERE s.submission_id IS NULL OR json_extract(s.players_json, '$[' || f.i || '].avgDps') IS NOT f.was
    OR json_array_length(s.players_json) <> (SELECT COUNT(*) FROM run_fix n WHERE n.id = f.id));

UPDATE leaderboard_submissions AS s SET
  verify_json = json_set(COALESCE(CASE WHEN json_valid(s.verify_json) THEN s.verify_json END, '{}'),
    '$.before', json_object('state', s.verify_state, 'teamDps', s.team_dps, 'players', json((SELECT json_group_array(json_array(json_extract(p.value, '$.avgDps'),
      json_extract(p.value, '$.breakValue'), json_extract(p.value, '$.damageTaken'), json_extract(p.value, '$.heal'), json_extract(p.value, '$.value'))) FROM json_each(s.players_json) p))),
    '$.correction', (SELECT how FROM run_fix f WHERE f.id = s.submission_id LIMIT 1),
    '$.review', json_object('by', 'claude', 'decision', 'confirmed', 'at', CAST(strftime('%s', 'now') AS INTEGER))),
  -- a score only the picture check had read stays (RUN_SCORE takes it from a "match" alone)
  score = COALESCE(s.score, CASE WHEN s.verify_state = 'match' AND json_valid(s.verify_json) AND json_extract(s.verify_json, '$.reading.result.stars') = s.stars
    AND typeof(json_extract(s.verify_json, '$.reading.result.score')) = 'integer' AND json_extract(s.verify_json, '$.reading.result.score') > 0
    THEN json_extract(s.verify_json, '$.reading.result.score') END),
  verify_state = 'confirmed',
  team_dps = (SELECT team FROM run_fix f WHERE f.id = s.submission_id LIMIT 1),
  players_json = (SELECT json_group_array(json(q.slot)) FROM (SELECT json_set(p.value, '$.avgDps', f.dps, '$.breakValue', f.brk, '$.damageTaken', f.taken, '$.heal', f.heal,
      '$.value', COALESCE(f.award, json_extract(p.value, '$.value'))) AS slot
    FROM json_each(s.players_json) p JOIN run_fix f ON f.id = s.submission_id AND f.i = p.key ORDER BY p.key) q)
WHERE s.submission_id IN (SELECT id FROM run_fix);
DROP TABLE run_fix;

-- Who confirmed a run, by their character's name in the game: the blue tick says it
UPDATE leaderboard_submissions AS s SET verify_json = json_set(s.verify_json, '$.review.name',
  (SELECT gc.character_name FROM game_characters gc WHERE gc.discord_id = json_extract(s.verify_json, '$.review.by') AND gc.character_name IS NOT NULL
   ORDER BY gc.verified_at IS NOT NULL DESC, gc.last_seen_at DESC LIMIT 1))
WHERE s.verify_state = 'confirmed' AND json_valid(s.verify_json) AND json_extract(s.verify_json, '$.review.name') IS NULL
  AND EXISTS (SELECT 1 FROM game_characters gc WHERE gc.discord_id = json_extract(s.verify_json, '$.review.by') AND gc.character_name IS NOT NULL);
