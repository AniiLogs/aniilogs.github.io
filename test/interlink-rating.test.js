import test from "node:test";
import assert from "node:assert/strict";
import { combinedPoints, damageCaused, fightPoints, seasonPoints } from "../src/interlink-rating.js";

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

test("damage caused: the broken boss's extra damage goes to those who broke it, and the team's total stays the same", () => {
  const cards = [{ avgDps: 60000, breakValue: 0 }, { avgDps: 30000, breakValue: 750000 }, { avgDps: 10000, breakValue: 250000 }, { avgDps: 0, breakValue: 0 }];
  const caused = cards.map((card) => damageCaused(card.avgDps, card.breakValue, cards));
  assert.deepEqual(caused, [43800, 42150, 14050, 0]);
  assert.equal(caused.reduce((sum, value) => sum + value, 0), 100000);
  // nobody broke anything, or a player's numbers are missing: their own damage
  assert.equal(damageCaused(60000, 0, cards.map((card) => ({ ...card, breakValue: 0 }))), 60000);
  assert.equal(damageCaused(30000, 750000, [...cards.slice(0, 3), { avgDps: null, breakValue: null }]), 30000);
});

test("one ranking for every role: the best of a run's measures counts, and half is the team's score", () => {
  const at = (who, score, caused, support = false) => ({ who, cycle: "1", bossId: "b", slot: 0, bracket: 4, score, measures: [
    { measure: "caused", value: caused }, { measure: "teamDps", value: 200000, scored: support }] });
  const points = (runs) => Object.fromEntries(combinedPoints(runs).players.map((player) => [player.who, player.points]));
  const base = [at("damage", 36000, 100000), at("support", 36000, 1000, true), at("last", 36000, 1000)];
  assert.deepEqual(points(base), { damage: 120, support: 120, last: 85.1 });
  // half the best score: half the team's points
  assert.equal(points([...base, at("half", 18000, 100000)]).half, 90);
});
