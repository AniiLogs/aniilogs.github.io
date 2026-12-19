// Kept searches (src/read-cache.js, migrations/0049_board_version.sql). Every account, name and run here is made up.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../src/index.js";
import { KEPT, VERSIONED, withReadCache } from "../src/read-cache.js";

function database() {
  const sqlite = new DatabaseSync(":memory:");
  const dir = resolve(import.meta.dirname, "..", "migrations");
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) sqlite.exec(readFileSync(resolve(dir, file), "utf8"));
  const ran = [];
  const statement = (sql, values = []) => ({
    async first() { ran.push(sql); return sqlite.prepare(sql).get(...values) ?? null; },
    async all() { ran.push(sql); return { results: sqlite.prepare(sql).all(...values) }; },
    async run() { ran.push(sql); return { meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }; },
  });
  const DB = { prepare: (sql) => ({ ...statement(sql), bind: (...values) => statement(sql, values) }), batch: (list) => Promise.all(list.map((item) => item.run())) };
  return { DB, sqlite, ran };
}
const NAMES = `SELECT ${KEPT} character_name AS name FROM game_characters ORDER BY character_name`;
const addUser = (sqlite, id) => {
  sqlite.prepare("INSERT INTO users VALUES (?, ?, ?, NULL, 1, 1)").run(id, `user${id}`, `User ${id}`);
  sqlite.prepare("INSERT INTO profiles (discord_id, display_name, bio, is_public, public_id, created_at, updated_at) VALUES (?, ?, NULL, 1, ?, 1, 1)").run(id, `User ${id}`, `public-${id}-aa`);
};
const addCharacter = (sqlite, uid, id, name) => sqlite.prepare(
  "INSERT INTO game_characters (game_uid, discord_id, character_name, source, linked_at, last_seen_at, verified_at) VALUES (?, ?, ?, 'meter', 1, 1, 1)").run(uid, id, name);

test("a kept search runs once until something it can see changes, whoever changes it", async () => {
  const { DB, sqlite, ran } = database();
  addUser(sqlite, "1");
  addCharacter(sqlite, "100001", "1", "Madeup");
  const look = async () => (await withReadCache({ DB }, { keep: true }).DB.prepare(NAMES).all()).results.map((row) => row.name);
  const times = () => ran.filter((sql) => sql === NAMES).length;
  assert.deepEqual(await look(), ["Madeup"]);
  assert.deepEqual(await look(), ["Madeup"]);
  assert.equal(times(), 1);
  sqlite.prepare("UPDATE game_characters SET presence_at = 5, stats_json = '{}', last_seen_at = 9").run();
  await look();
  assert.equal(times(), 1, "presence and stats aren't in kept searches");
  sqlite.prepare("UPDATE game_characters SET character_name = 'Renamed'").run();
  assert.deepEqual(await look(), ["Renamed"], "changed by hand, shown at once");
  assert.equal(times(), 2);
  // rows handed out are each page's own
  const env = withReadCache({ DB }, { keep: true });
  (await env.DB.prepare(NAMES).all()).results[0].name = "spoiled";
  assert.deepEqual(await look(), ["Renamed"]);
  // a request that changes something always asks
  await withReadCache({ DB }, { keep: false }).DB.prepare(NAMES).all();
  assert.equal(times(), 3);
});

test("every table a kept search may read moves the version on adding, changing and removing a row", () => {
  const { sqlite } = database();
  const version = () => sqlite.prepare("SELECT version FROM board_version").get().version;
  const moves = (what, sql) => { const before = version(); sqlite.exec(sql); assert.ok(version() > before, what); };
  sqlite.exec("PRAGMA foreign_keys = OFF");
  moves("user added", "INSERT INTO users VALUES ('1', 'a', 'A', NULL, 1, 1)");
  moves("user renamed", "UPDATE users SET discord_global_name = 'B'");
  moves("profile added", "INSERT INTO profiles (discord_id, display_name, is_public, created_at, updated_at) VALUES ('1', 'A', 0, 1, 1)");
  moves("profile public", "UPDATE profiles SET is_public = 1");
  moves("character added", "INSERT INTO game_characters (game_uid, discord_id, character_name, source, linked_at, last_seen_at) VALUES ('100001', '1', 'M', 'meter', 1, 1)");
  moves("character proven", "UPDATE game_characters SET verified_at = 2");
  moves("second character", "INSERT INTO game_characters (game_uid, discord_id, character_name, source, linked_at, last_seen_at) VALUES ('100002', '1', 'N', 'meter', 1, 1)");
  moves("the newest of two characters", "UPDATE game_characters SET last_seen_at = 7 WHERE game_uid = '100002'");
  moves("character removed", "DELETE FROM game_characters WHERE game_uid = '100002'");
  moves("trusted", "INSERT INTO menu_trusted VALUES ('1', 1)");
  moves("not trusted", "DELETE FROM menu_trusted");
  moves("run added", "INSERT INTO leaderboard_submissions (submission_id, discord_id, mode, kind, client_run_id, client_version, status, created_at, updated_at) VALUES ('madeup01', '1', 'interlink', 'interlink_run', 'r1', 'v', 'visible', 1, 1)");
  moves("run changed", "UPDATE leaderboard_submissions SET score = 5");
  moves("run removed", "DELETE FROM leaderboard_submissions");
  moves("profile removed", "DELETE FROM profiles");
  moves("user removed", "DELETE FROM users");
  const tables = new Set(sqlite.prepare("SELECT DISTINCT tbl_name AS name FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'board_version_%'").all().map((row) => row.name));
  assert.deepEqual([...tables].sort(), [...VERSIONED].sort());
});

test("the pages' kept searches read only versioned tables, no clock and nothing left out of the version", async () => {
  const { DB, sqlite, ran } = database();
  addUser(sqlite, "1");
  addCharacter(sqlite, "100001", "1", "Madeup");
  for (const path of ["profiles/public-1-aa", "profiles/public-1-aa/history", "profiles/public-1-aa/history?page=1&limit=20&q=mad", "leaderboard/interlink?cycle=5001&ladder=dps",
    "leaderboard/interlink?season=2", "leaderboard/interlink/points?season=2", "leaderboard/entries?kind=sim_run", "leaderboard/entries?kind=interlink_run&best=0", "leaderboard/entries?kind=eggheist_season"]) {
    await worker.fetch(new Request(`https://aniilogs.example/api/${path}`), { DB, LEADERBOARD_PUBLIC: "true" });
  }
  const kept = ran.filter((sql) => sql.includes(KEPT));
  assert.ok(kept.length >= 5, `${kept.length} kept searches`);
  for (const sql of kept.map((text) => text.replace(/--[^\n]*/gu, ""))) {
    const own = new Set([...sql.matchAll(/([a-z_]+)\s+AS\s*\(/giu)].map((match) => match[1]));
    const read = [...sql.matchAll(/\b(?:FROM|JOIN)\s+([a-z_]+)\b(?!\s*\()/giu)].map((match) => match[1]).filter((name) => !own.has(name) && !["pl", "me", "party"].includes(name));
    assert.deepEqual(read.filter((name) => !VERSIONED.includes(name)), [], sql.slice(0, 200));
    assert.doesNotMatch(sql, /strftime|unixepoch|CURRENT_TIME|datetime\(|RANDOM\(|presence_|stats_json|stats_at/iu);
  }
});

test("a search the busy database turns away is asked again; another failure isn't, and a write never is", async () => {
  let left = 2;
  let asked = 0;
  const DB = { prepare: () => {
    const one = { bind: () => one, all: async () => { asked += 1; if (left-- > 0) throw new Error("D1_ERROR: D1 DB is overloaded. Too many requests queued."); return { results: [{ n: 1 }] }; },
      first: async () => null, run: async () => { asked += 1; throw new Error("D1 DB is overloaded"); } };
    return one;
  } };
  const env = withReadCache({ DB }, { keep: true });
  assert.deepEqual((await env.DB.prepare("SELECT 1 AS n").all()).results, [{ n: 1 }]);
  assert.equal(asked, 3);
  asked = 0;
  await assert.rejects(env.DB.prepare("UPDATE users SET updated_at = 1").run());
  assert.equal(asked, 1);
});

test("pages opened together ask a kept search once", async () => {
  const { DB, sqlite, ran } = database();
  addUser(sqlite, "1");
  addCharacter(sqlite, "100001", "1", "Madeup");
  await Promise.all(Array.from({ length: 12 }, () => withReadCache({ DB }, { keep: true }).DB.prepare(NAMES).all()));
  assert.equal(ran.filter((sql) => sql === NAMES).length, 1);
});
