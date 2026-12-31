import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../public/profile-faces.js", import.meta.url), "utf8");
const module = { exports: {} };
vm.runInNewContext(source, { module });
const { BOSS_FORMS, BOSS_POSTERS, trialPoster, trialOf, betterPlace, pickBest } = module.exports;
const plain = (value) => JSON.parse(JSON.stringify(value));
const trophy = (id, mode, position, players) => ({ id, mode, placement: position ? { position, players } : null });

test("the best trophies: one of each mode first, then the next best, in the order of their places", () => {
  const list = [trophy("a", "interlink", 1, 4), trophy("b", "interlink", 1, 9), trophy("c", "interlink", 1, 7),
    trophy("d", "sim", 3, 5), trophy("e", "eggheist", 2, 9)];
  assert.deepEqual(plain(pickBest(list).map((item) => item.id)), ["b", "e", "d"]);
  assert.deepEqual(plain(pickBest(list.slice(0, 3)).map((item) => item.id)), ["b", "c", "a"]);
  assert.deepEqual(plain(pickBest([trophy("x", "sim", 0, 0)])), []);
});

test("a place nobody else is on doesn't count as the best", () => {
  const places = [{ position: 1, players: 1 }, { position: 4, players: 6 }, { position: 1, players: 3 }, { position: 1, players: 8 }];
  assert.deepEqual(plain([...places].sort(betterPlace).map(({ position, players }) => `${position}/${players}`)), ["1/8", "1/3", "4/6", "1/1"]);
});

test("a boss's picture is the form the game gives it, and a training's the one of its difficulty", () => {
  assert.equal(BOSS_FORMS["80000111"], "1028301");        // Alpha Magmarex is the Prismana form
  assert.notEqual(BOSS_FORMS["80000116"], BOSS_FORMS["80000117"]);
  // the Omegas: Jeburst by its own model, the two nobody can catch by the Sim's picture of the same creature
  assert.deepEqual([BOSS_FORMS["80000114"], BOSS_FORMS["80000123"]], ["1069300", "1069301"]);
  assert.deepEqual(plain(BOSS_POSTERS), { 80000100: "boss-5", 80000107: "boss-2", 80000110: "boss-2", 80000119: "boss-5" });
  for (const boss of Object.keys(BOSS_POSTERS)) assert.equal(BOSS_FORMS[boss], undefined);
  for (const [boss, form] of Object.entries(BOSS_FORMS)) { assert.match(boss, /^800001?0?\d{2,3}$/u); assert.match(form, /^10\d{5}$/u); }
  const table = { 3: { Fire: [{ difficulty: "Easy", poster: "boss-1" }, { difficulty: "Trial", poster: "boss-2" }] } };
  assert.equal(trialPoster(table, { cycle: "3", trial: "Fire", difficulty: "Trial" }), "boss-2");
  assert.equal(trialPoster(table, { cycle: "4", trial: "Fire", difficulty: "Trial" }), "");
  assert.equal(trialPoster(null), "");
  assert.equal(trialOf(table, { cycle: "3", trialName: "Fire Training" }), "Fire");
  assert.equal(trialOf(table, { cycle: "3", trialName: "Training of Fire" }), "Fire");
  assert.equal(trialOf(table, { cycle: "3", trialName: "Rock-Breaking Training" }), "");
  assert.equal(trialOf(null, {}), "");
});
