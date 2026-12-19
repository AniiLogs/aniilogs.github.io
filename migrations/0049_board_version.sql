-- A number that goes up with every change the boards and profiles can show (src/read-cache.js keeps their heavy searches'
-- rows under it, so nothing is ever answered from before a change, whoever made it). Not for what changes all the time
-- and no kept search reads: a character's presence and stats, the times a row was last touched.
CREATE TABLE board_version (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL);
INSERT INTO board_version (id, version) VALUES (1, 1);

CREATE TRIGGER board_version_run_added AFTER INSERT ON leaderboard_submissions
BEGIN UPDATE board_version SET version = version + 1 WHERE id = 1; END;
CREATE TRIGGER board_version_run_changed AFTER UPDATE ON leaderboard_submissions
BEGIN UPDATE board_version SET version = version + 1 WHERE id = 1; END;
CREATE TRIGGER board_version_run_removed AFTER DELETE ON leaderboard_submissions
BEGIN UPDATE board_version SET version = version + 1 WHERE id = 1; END;

CREATE TRIGGER board_version_character_added AFTER INSERT ON game_characters
BEGIN UPDATE board_version SET version = version + 1 WHERE id = 1; END;
CREATE TRIGGER board_version_character_removed AFTER DELETE ON game_characters
BEGIN UPDATE board_version SET version = version + 1 WHERE id = 1; END;
CREATE TRIGGER board_version_character_changed AFTER UPDATE ON game_characters
WHEN OLD.game_uid IS NOT NEW.game_uid OR OLD.discord_id IS NOT NEW.discord_id OR OLD.character_name IS NOT NEW.character_name
  OR OLD.source IS NOT NEW.source OR OLD.linked_at IS NOT NEW.linked_at OR OLD.verified_at IS NOT NEW.verified_at
  OR (OLD.last_seen_at IS NOT NEW.last_seen_at AND EXISTS (SELECT 1 FROM game_characters other WHERE other.discord_id = NEW.discord_id AND other.game_uid <> NEW.game_uid))
BEGIN UPDATE board_version SET version = version + 1 WHERE id = 1; END;

CREATE TRIGGER board_version_user_added AFTER INSERT ON users
BEGIN UPDATE board_version SET version = version + 1 WHERE id = 1; END;
CREATE TRIGGER board_version_user_removed AFTER DELETE ON users
BEGIN UPDATE board_version SET version = version + 1 WHERE id = 1; END;
CREATE TRIGGER board_version_user_changed AFTER UPDATE ON users
WHEN OLD.discord_id IS NOT NEW.discord_id OR OLD.discord_username IS NOT NEW.discord_username OR OLD.discord_global_name IS NOT NEW.discord_global_name
BEGIN UPDATE board_version SET version = version + 1 WHERE id = 1; END;

CREATE TRIGGER board_version_profile_added AFTER INSERT ON profiles
BEGIN UPDATE board_version SET version = version + 1 WHERE id = 1; END;
CREATE TRIGGER board_version_profile_removed AFTER DELETE ON profiles
BEGIN UPDATE board_version SET version = version + 1 WHERE id = 1; END;
CREATE TRIGGER board_version_profile_changed AFTER UPDATE ON profiles
BEGIN UPDATE board_version SET version = version + 1 WHERE id = 1; END;

CREATE TRIGGER board_version_trusted_added AFTER INSERT ON menu_trusted
BEGIN UPDATE board_version SET version = version + 1 WHERE id = 1; END;
CREATE TRIGGER board_version_trusted_removed AFTER DELETE ON menu_trusted
BEGIN UPDATE board_version SET version = version + 1 WHERE id = 1; END;
