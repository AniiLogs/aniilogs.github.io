import test from "node:test";
import assert from "node:assert/strict";
import { combinedPoints, fightPoints, seasonPoints } from "../src/interlink-rating.js";

const run = (who, value, { cycle = "1", bossId = "b", slot = 0, bracket = 4, main = "Emberpup" } = {}) => ({ who, cycle, bossId, slot, bracket, value, main });

test("the points formula: the best run gets 120; the Parse keeps a close run from falling far", () => {
  assert.equal(fightPoints(1, 100), 120);
  assert.equal(fightPoints(0.5, 0), 60);
  // half the best's damage but a Parse of 80: max(50, 80) + 10
  assert.equal(fightPoints(0.5, 80), 90);
});

test("Each player counts once on a fight, with their best run, however many they send", () => {
  const one = seasonPoints([run("a", 50000), run("b", 40000)]);
  const many = seasonPoints([...Array.from({ length: 50 }, (_, i) => run("a", 10000 + i)), run("a", 50000), run("b", 40000)]);
  assert.deepEqual(many.players.map((p) => [p.who, p.points, p.avgParse]), one.players.map((p) => [p.who, p.points, p.avgParse]));
  // a: the best (120, Parse 100); b: 80% of it, beat nobody: max(80, 0) + 16 = 96
  assert.deepEqual(one.players.map((p) => [p.who, p.points, p.avgParse]), [["a", 120, 100], ["b", 96, 0]]);
});

test("Parse: the share of the others' bests you beat or tie", () => {
  const { players } = seasonPoints(Array.from({ length: 11 }, (_, i) => run(`p${i}`, (i + 1) * 1000)));
  const parse = (who) => players.find((p) => p.who === who).avgParse;
  assert.deepEqual([parse("p10"), parse("p5"), parse("p0")], [100, 50, 0]);
  // alone on a fight: 100
  assert.equal(seasonPoints([run("solo", 1234)]).players[0].avgParse, 100);
});

test("Points add up over the season (the middle fight double); the Parse is averaged over the fights played", () => {
  const runs = [
    run("a", 100, { bossId: "left", slot: 0 }), run("b", 50, { bossId: "left", slot: 0 }),
    run("a", 100, { bossId: "mid", slot: 1 }), run("b", 100, { bossId: "mid", slot: 1 }),
    run("b", 100, { bossId: "right", slot: 2 }),
  ];
  const { players, fights, maxPoints } = seasonPoints(runs);
  assert.equal(fights.length, 3);
  assert.equal(maxPoints, 120 * 4);
  const of = (who) => players.find((p) => p.who === who);
  // a: 120 (left) + 2 x 120 (middle, tied best) = 360, skipped right: no points, Parse not pulled down
  assert.deepEqual([of("a").points, of("a").avgParse, of("a").played], [360, 100, 2]);
  // b: left half the best, Parse 0 (60) + middle 2 x 120 + right 120 = 420
  assert.deepEqual([of("b").points, of("b").played], [420, 3]);
  // one great fight doesn't top the ladder: b played everything
  assert.equal(players[0].who, "b");
});

test("Team sizes are brackets: compared apart, a player's best bracket counts on each fight", () => {
  const runs = [run("a", 1000, { bracket: 4 }), run("b", 2000, { bracket: 4 }), run("a", 3000, { bracket: 1 })];
  const { players, fights } = seasonPoints(runs);
  assert.equal(fights.length, 1);
  const a = players.find((p) => p.who === "a");
  // alone in Solo: 120, better than their 4-player run (behind b)
  assert.deepEqual([a.points, a.fights[0].bracket], [120, 1]);
});

test("Per Aniimo: each Aniimo is its own field", () => {
  const runs = [run("a", 100, { main: "Strong" }), run("b", 180, { main: "Strong" }), run("c", 90, { main: "Weak" })];
  const per = seasonPoints(runs, { key: (r) => r.main });
  const of = (who) => per.players.find((p) => p.who === who);
  // c beat everyone with Weak (alone): 120, though their run did the least damage
  assert.equal(of("c").points, 120);
  assert.equal(of("c").key, "Weak");
  assert.ok(of("a").points < 120);
});

test("Lower wins for team Speed and Execution: the fastest kill gets 120", () => {
  const { players } = seasonPoints([run("t1", 60), run("t2", 120), run("t3", 90)], { higherWins: false });
  assert.deepEqual(players.map((p) => [p.who, p.points, p.avgParse]), [["t1", 120, 100], ["t3", 80, 50], ["t2", 60, 0]]);
});

test("one ranking for every role: damage and work both count, a support's damage is the team's, and a kill counts", () => {
  const at = (who, killTimeS, dps, brk, support = false) => ({ who, cycle: "1", bossId: "b", slot: 0, bracket: 4, killTimeS, measures: [
    { part: "damage", measure: "avgDps", value: dps },
    { part: "damage", measure: "teamDps", value: 200000, scored: support },
    { part: "work", measure: "breakPerS", value: brk }] });
  const points = (runs) => Object.fromEntries(combinedPoints(runs).players.map((player) => [player.who, player.points]));
  const base = [at("damage", 100, 100000, 0), at("breaker", 100, 0, 9000), at("support", 100, 1000, 0, true)];
  // the best at one thing and none of the other: 45 of 60, and 60 for the fastest kill, whichever role
  assert.deepEqual(points(base), { damage: 105, breaker: 105, support: 105 });
  // a breaker who also does damage scores higher than one who doesn't
  const both = points([...base, at("both", 100, 100000, 9000)]);
  assert.equal(both.both, 120);
  assert.ok(both.both > both.breaker);
  // twice as long: half the speed points; no kill: none of the kill's 60
  assert.deepEqual(points([...base, at("slow", 200, 100000, 9000), at("none", null, 100000, 9000)]), { ...points(base), slow: 105, none: 60 });
});
