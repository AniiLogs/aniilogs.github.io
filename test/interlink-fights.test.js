import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { fightKey, fightMenu, fightsOf, fightSql, secondOf } from "../src/interlink-fights.js";

const blazen = { id: "80000120", name: "Alpha Blazen", second: { id: "80000119", name: "Omega Tucking" } };
const luminelle = { id: "80000103", name: "Alpha Luminelle" };
const pair = { ...luminelle, second: { id: "80000114", name: "Omega Jeburst" } };
const WEEKS = [{ id: "4003", bosses: [blazen] }, { id: "5001", bosses: [luminelle] }, { id: "5003", bosses: [pair] }];
const fights = fightsOf(WEEKS);

test("Interlink fights: week 5003's Center is a pair though the same boss was alone in 5001", () => {
  assert.equal(secondOf(WEEKS, "80000103", "5001"), null);
  assert.deepEqual(secondOf(WEEKS, "80000103", "5003"), { id: "80000114", name: "Omega Jeburst" });
  assert.equal(secondOf(WEEKS, "80000103", null), null);
  assert.equal(fightKey(fights, "80000103", "5001"), "80000103");
  assert.equal(fightKey(fights, "80000103", "5003"), "80000103-80000114");
  assert.equal(fightKey(fights, "80000120", "4003"), "80000120", "a boss that is only ever in a pair keeps its id, so old links work");
});

test("Interlink fights: each one's runs", () => {
  assert.equal(fightSql(fights, "80000103"), "(boss_id = '80000103' AND COALESCE(cycle, '') NOT IN ('5003'))");
  assert.equal(fightSql(fights, "80000103-80000114"), "(boss_id = '80000103' AND cycle IN ('5003'))");
  assert.equal(fightSql(fights, "80000120", { boss: "r.boss_id", cycle: "r.cycle" }), "(r.boss_id = '80000120')");
  // with its week, the plain id is what the boss was in that week (the profile's card and old links ask so)
  assert.equal(fightSql(fights, "80000103", undefined, "5003"), "(boss_id = '80000103')");
  assert.equal(fightSql(fights, "80000103-80000114", undefined, "5003"), "(boss_id = '80000103' AND cycle IN ('5003'))");
  assert.equal(fightSql(fights, "80000103-1"), "(boss_id = '80000103' AND cycle IN ())", "a pair no week has: no runs");
  for (const other of ["", null, "b1", "1' OR '1", "1-2-3", "1-"]) assert.equal(fightSql(fights, other), null);
});

test("Interlink fights: the boss menu has the boss alone and the pair, each with its own runs", () => {
  assert.deepEqual(fightMenu(WEEKS, [{ id: "80000103", name: "Alpha Luminelle", cycle: "5001", count: 3 },
    { id: "80000103", name: "Alpha Luminelle", cycle: "5003", count: 2 }, { id: "80000120", name: "Alpha Blazen", cycle: "4003", count: 1 }]), [
    { id: "80000120", name: "Alpha Blazen + Omega Tucking", count: 1 },
    { id: "80000103", name: "Alpha Luminelle", count: 3 },
    { id: "80000103-80000114", name: "Alpha Luminelle + Omega Jeburst", count: 2 }]);
});

test("Per Aniimo's Boss menu: a fight per entry, and no week that hasn't started", () => {
  const script = readFileSync(resolve(import.meta.dirname, "../public/leaderboard/leaderboard.js"), "utf8").replaceAll("\r\n", "\n");
  const block = script.match(/    const bosses = new Map\(\);\n    for \(const week of weeks\) \{\n[\s\S]*?\n    \}\n/u)[0];
  const menu = (weeks, week = "", slot = -1, inRange = () => true, two = undefined) => new Function("weeks", "state", "bossName", "slot", "inRange", "two", `${block}; return [...bosses];`)(weeks, { week },
    (boss) => (boss.second ? `${boss.name} + ${boss.second.name}` : boss.name), slot, inRange, two);
  const now = Date.now() / 1000;
  const list = [{ id: "5003", start: now + 86400, bosses: [{ ...pair, fight: "80000103-80000114" }] }, { id: "5001", start: now - 86400, bosses: [luminelle] }];
  assert.deepEqual(menu(list), [["80000103", "Alpha Luminelle"]]);
  list[0].start = now - 3600;
  assert.deepEqual(menu(list), [["80000103-80000114", "Alpha Luminelle + Omega Jeburst"], ["80000103", "Alpha Luminelle"]]);
  assert.deepEqual(menu(list, "5001"), [["80000103", "Alpha Luminelle"]]);
  // one side of the bosses, and a range of weeks, narrow it too
  assert.deepEqual(menu(list, "", 1), []);
  assert.deepEqual(menu(list, "", 0, (week) => week.id === "5001"), [["80000103", "Alpha Luminelle"]]);
  // a side's fights against two bosses are a side of their own ("center-2")
  assert.deepEqual(menu(list, "", 0), [["80000103", "Alpha Luminelle"]]);
  assert.deepEqual(menu(list, "", 0, () => true, "2"), [["80000103-80000114", "Alpha Luminelle + Omega Jeburst"]]);
  // in one week a side is its boss or two, whichever was picked before
  assert.deepEqual([menu(list, "5003", 0), menu(list, "5001", 0, () => true, "2")], [[["80000103-80000114", "Alpha Luminelle + Omega Jeburst"]], [["80000103", "Alpha Luminelle"]]]);
});
