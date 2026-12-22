-- A record belongs to the game account (UID) it was played on: leaderboard_submissions.discord_id is the AniiLogs account
-- that holds that UID. When the UID goes to another account (proven there, a dispute granted, set by staff), all of its
-- records go with it, whatever code moved it: runs, ranks and week bests, with their pictures (named in the row).
--
-- A link nobody proved takes nothing along: anyone can send any UID.
-- "One of each" records are named by season or week only, so the account may have one of the same name from another of
-- its UIDs: the moved one is then stored under its own (characterRunId in src/index.js names them the same way).
-- Any other record it already has is the same run sent by both: the old copy stays behind, so no run counts twice.

CREATE TRIGGER runs_follow_uid_moved AFTER UPDATE OF discord_id ON game_characters
WHEN NEW.discord_id <> OLD.discord_id
BEGIN
  UPDATE leaderboard_submissions SET
    client_run_id = CASE WHEN EXISTS (SELECT 1 FROM leaderboard_submissions held WHERE held.discord_id = NEW.discord_id
        AND held.kind = leaderboard_submissions.kind AND held.client_run_id = leaderboard_submissions.client_run_id)
      THEN substr(client_run_id, 1, 95) || ':' || NEW.game_uid ELSE client_run_id END,
    discord_id = NEW.discord_id
  WHERE game_uid = NEW.game_uid AND discord_id <> NEW.discord_id
    AND (kind IN ('eggheist_season', 'interlink_week', 'interlink_best')
      OR NOT EXISTS (SELECT 1 FROM leaderboard_submissions held WHERE held.discord_id = NEW.discord_id
        AND held.kind = leaderboard_submissions.kind AND held.client_run_id = leaderboard_submissions.client_run_id));
END;

CREATE TRIGGER runs_follow_uid_proven AFTER UPDATE OF verified_at ON game_characters
WHEN NEW.verified_at IS NOT NULL AND OLD.verified_at IS NULL
BEGIN
  UPDATE leaderboard_submissions SET
    client_run_id = CASE WHEN EXISTS (SELECT 1 FROM leaderboard_submissions held WHERE held.discord_id = NEW.discord_id
        AND held.kind = leaderboard_submissions.kind AND held.client_run_id = leaderboard_submissions.client_run_id)
      THEN substr(client_run_id, 1, 95) || ':' || NEW.game_uid ELSE client_run_id END,
    discord_id = NEW.discord_id
  WHERE game_uid = NEW.game_uid AND discord_id <> NEW.discord_id
    AND (kind IN ('eggheist_season', 'interlink_week', 'interlink_best')
      OR NOT EXISTS (SELECT 1 FROM leaderboard_submissions held WHERE held.discord_id = NEW.discord_id
        AND held.kind = leaderboard_submissions.kind AND held.client_run_id = leaderboard_submissions.client_run_id));
END;

CREATE TRIGGER runs_follow_uid_linked AFTER INSERT ON game_characters
WHEN NEW.verified_at IS NOT NULL
BEGIN
  UPDATE leaderboard_submissions SET
    client_run_id = CASE WHEN EXISTS (SELECT 1 FROM leaderboard_submissions held WHERE held.discord_id = NEW.discord_id
        AND held.kind = leaderboard_submissions.kind AND held.client_run_id = leaderboard_submissions.client_run_id)
      THEN substr(client_run_id, 1, 95) || ':' || NEW.game_uid ELSE client_run_id END,
    discord_id = NEW.discord_id
  WHERE game_uid = NEW.game_uid AND discord_id <> NEW.discord_id
    AND (kind IN ('eggheist_season', 'interlink_week', 'interlink_best')
      OR NOT EXISTS (SELECT 1 FROM leaderboard_submissions held WHERE held.discord_id = NEW.discord_id
        AND held.kind = leaderboard_submissions.kind AND held.client_run_id = leaderboard_submissions.client_run_id));
END;
