-- How far the stored Interlink runs have been settled again with the newest naming rules (RUN_RULES_VERSION in src/index.js):
-- the rules' version, and the last submission done. Kept here, not on the runs: marking a run would count as a change of it.
CREATE TABLE run_rules (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL, after_id TEXT NOT NULL);
INSERT INTO run_rules (id, version, after_id) VALUES (1, 0, '');
