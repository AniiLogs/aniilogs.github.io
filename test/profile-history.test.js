import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import vm from "node:vm";

import { keepNumbers, numbersGrowth } from "../src/profile-history.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const context = { module: { exports: {} } };
vm.runInNewContext(read("public/profile-progress.js"), context);
const { LEVEL_EXP, TOP_LEVEL, toTop } = context.module.exports;

const UID = "300000000042";
const OWNER = "111111111111111111";
const DAY = 86400;
const START = 20_800 * DAY + 3600;
const NUMBERS = { aniimoPoint: 100, sparklingAniimo: 10, stylePoints: 5000, prismanaAniimo: 2 };

function setup() {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of readdirSync(new URL("../migrations/", import.meta.url)).filter((name) => name.endsWith(".sql")).sort()) sqlite.exec(read(`migrations/${file}`));
  const DB = { prepare: (sql) => ({ bind: (...values) => ({
    async first() { return sqlite.prepare(sql).get(...values) ?? null; },
    async run() { return sqlite.prepare(sql).run(...values); },
  }) }) };
  sqlite.prepare("INSERT INTO users VALUES (?, 'owner', 'Owner', NULL, 1, 1)").run(OWNER);
  sqlite.prepare("INSERT INTO game_characters (game_uid, discord_id, character_name, source, linked_at, last_seen_at) VALUES (?, ?, 'MinMax', 'meter', 1, 1)").run(UID, OWNER);
  const env = { DB };
  let saved = null;
  const send = async (sent, now) => {
    const after = { ...saved, ...sent };
    await keepNumbers(env, UID, { sent, before: saved, after, now });
    saved = after;
  };
  const rows = () => sqlite.prepare("SELECT day FROM character_numbers ORDER BY day").all().map((row) => row.day);
  return { sqlite, env, send, rows, growth: (now) => numbersGrowth(env, UID, saved, now), already: (stats) => { saved = stats; } };
}

test("a day has one row, and only when a number changed", async () => {
  const { send, rows, growth } = setup();
  await send({ level: 5, exp: 1, expNeeded: 300 }, START);            // the EXP card: none of the numbers
  assert.deepEqual(rows(), []);
  assert.equal(await growth(START), null);
  await send(NUMBERS, START);
  await send(NUMBERS, START + DAY);                                   // looked at the Profile again: the same numbers
  assert.deepEqual(rows(), [20_800]);
  await send({ ...NUMBERS, aniimoPoint: 101 }, START + 2 * DAY);
  await send({ ...NUMBERS, aniimoPoint: 104 }, START + 2 * DAY + 60);
  assert.deepEqual(rows(), [20_800, 20_802]);
  assert.deepEqual(await growth(START + 2 * DAY + 60), { since: 20_800 * DAY, aniimoPoint: 4 });
});

test("numbers saved before this began: counted from the first ones sent after it", async () => {
  const { send, rows, already } = setup();
  already(NUMBERS);
  await send(NUMBERS, START);
  assert.deepEqual(rows(), [20_800]);
});

test("growth is counted from the numbers known 30 days ago, or the first ones, and says which day those are from", async () => {
  const { send, growth } = setup();
  await send(NUMBERS, START);
  assert.equal(await growth(START), null);
  await send({ ...NUMBERS, sparklingAniimo: 12, stylePoints: 5600 }, START + 10 * DAY);
  assert.deepEqual(await growth(START + 12 * DAY), { since: 20_800 * DAY, sparklingAniimo: 2, stylePoints: 600 });
  // 35 days on, the first numbers are still the ones known 30 days ago: since their day, not "30 days ago"
  assert.deepEqual(await growth(START + 35 * DAY), { since: 20_800 * DAY, sparklingAniimo: 2, stylePoints: 600 });
  // 45 days on, the second ones are
  assert.equal(await growth(START + 45 * DAY), null);
  await send({ prismanaAniimo: 3 }, START + 45 * DAY);                // one number alone: the others stay what they were
  assert.deepEqual(await growth(START + 45 * DAY), { since: 20_810 * DAY, prismanaAniimo: 1 });
  await send({ stylePoints: 10 }, START + 46 * DAY);                  // a number that fell didn't grow
  assert.deepEqual(await growth(START + 46 * DAY), { since: 20_810 * DAY, prismanaAniimo: 1 });
});

test("the rows go with the character", async () => {
  const { sqlite, send, rows } = setup();
  await send(NUMBERS, START);
  sqlite.prepare("UPDATE game_characters SET last_seen_at = 5 WHERE game_uid = ?").run(UID);
  assert.deepEqual(rows(), [20_800]);
  sqlite.prepare("DELETE FROM game_characters WHERE game_uid = ?").run(UID);
  assert.deepEqual(rows(), []);
});

test("the way to the highest level, by the game's EXP table", () => {
  assert.equal(TOP_LEVEL, 70);
  assert.equal(LEVEL_EXP.length, 69);
  const total = LEVEL_EXP.reduce((all, one) => all + one, 0);
  assert.equal(total, 1_290_475);
  assert.deepEqual({ ...toTop({ level: 50, exp: 7, expNeeded: 7200 }) }, { level: 70, done: LEVEL_EXP.slice(0, 49).reduce((all, one) => all + one, 0) + 7, total });
  assert.deepEqual({ ...toTop({ level: 69, exp: 205_000, expNeeded: 205_000 }) }, { level: 70, done: total, total });
  // another EXP than the table's (the game was updated), none at all, or already there: nothing is said
  for (const none of [{ level: 49, exp: 5, expNeeded: 5700 }, { level: 64, exp: 5, expNeeded: 82_000 }, { level: 64 }, { level: 70, exp: 5, expNeeded: 250_000 }, {}, undefined]) assert.equal(toTop(none), null);
});
