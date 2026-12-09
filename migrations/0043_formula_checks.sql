-- The aLogs Beta Menu's Formulas tab: the formula guide's "Needs verification" cards, tested in the game. The list
-- itself is the guide's public guides/verification.json (written by the guide's own tools with every rebuild); these
-- tables hold what testers found. formula_check_answers is each tester's latest answer and comment per check;
-- formula_check_status is the owner's word that a check is settled (or open again), so everyone sees what's left.
CREATE TABLE formula_check_answers (
  check_id TEXT NOT NULL,
  discord_id TEXT NOT NULL,
  answer TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  build TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (check_id, discord_id)
);

CREATE INDEX formula_check_answers_updated ON formula_check_answers (updated_at);

CREATE TABLE formula_check_status (
  check_id TEXT PRIMARY KEY,
  settled INTEGER NOT NULL CHECK (settled IN (0, 1)),
  note TEXT NOT NULL DEFAULT '',
  by_discord_id TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX formula_check_status_updated ON formula_check_status (updated_at);

-- A cleared answer (no answer, no comment) is kept as a row with both empty, so a tester's window that asks for what
-- changed since it last looked hears that it was cleared.
