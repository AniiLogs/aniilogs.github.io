import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const read = (file) => readFile(new URL(`../public/explorer/${file}`, import.meta.url), "utf8");
const window = { localStorage: { getItem: () => null, setItem: () => {} } };
const context = { window, document: {} };
for (const file of ["damage-model.js", "bonuses.js"]) vm.runInNewContext(await read(file), context);
const { AniilogsDamage: D, AniilogsBonuses: B } = window;
const plain = (value) => JSON.parse(JSON.stringify(value));

const data = {
  pvp: {
    level: 60,
    species: { HP: 15, "P.DEF": 15, "M.DEF": 15 },
    rules: { fair: { break_bar: 73501, roles: { DPS: { atk_v: 50, crit_rate_v: 0.1 } } }, eggheist: { break_bar: 84001, roles: { DPS: { hp_max_v: 1200 } } } },
    builds: { 1: [5, 2, [8, 16, 8, 16, 8, 8], 1, { atk_p: 0.1 }], 2: [0, 0, [0, 0, 0, 0, 0, 0], 0, {}] },
  },
  bonuses: { groups: [
    { id: "food", kind: "food", name: { text: "Food" }, choices: [{ id: "a", effects: [{ key: "hp_max_p", value: 0.05 }] }] },
    { id: "gear", kind: "eggheist", name: { text: "Gear" }, choices: [{ id: "b", effects: [{ key: "pvp_taken_dmg_inc_rate_v", value: 0.2 }] }] },
  ] },
};

test("a fixed build brings its own level, potential, Star-Up and role bonuses, and keeps only what stays yours", () => {
  const own = { level: 20, personality: ["E"], heldItems: [{ itemId: "9", level: 15 }], formResearch: ["1"], coreUpgraded: true };
  const fixed = plain(D.fixedBuild(data, "fair", "1", "DPS", own));
  assert.equal(fixed.level, 60);
  assert.deepEqual(fixed.potential, { HP: 8, ATK: 16, "P.DEF": 8, REGEN: 16, "M.DEF": 8, BREAK: 8 });
  assert.deepEqual(fixed.starUp, { stage: 5, level: 2 });
  assert.deepEqual([fixed.personality, fixed.heldItems, fixed.heldStats], [["E"], own.heldItems, false]);
  assert.deepEqual(fixed.extra.map(({ key, value }) => [key, value]), [["atk_v", 50], ["crit_rate_v", 0.1], ["atk_p", 0.1]]);
  assert.equal(fixed.speciesExtra.HP, 15);
  assert.equal(fixed.breakBar, 73501);
  assert.ok(!("formResearch" in fixed) && !("coreUpgraded" in fixed));
  assert.equal(D.fixedBuild(data, "eggheist", "1", "DPS").breakBar, 84001);
});

test("no fixed build: a form the game has none for, other rules, or data from before they were added", () => {
  assert.equal(plain(D.fixedBuild(data, "fair", "2", "DPS")).starUp, null);
  assert.equal(D.fixedBuild(data, "fair", "3", "DPS"), null);
  assert.equal(D.fixedBuild(data, "", "1", "DPS"), null);
  assert.equal(D.fixedBuild({}, "fair", "1", "DPS"), null);
});

test("bonuses from outside the build count only where they do in the game, and nothing without their data", () => {
  const picks = { food: "a", gear: "b", old: "gone" };
  const keys = (mode) => plain(B.extra(data, mode, picks)).map((row) => row.key);
  assert.deepEqual(keys("standard"), ["hp_max_p"]);
  assert.deepEqual(keys("eggheistpvp"), ["hp_max_p", "pvp_taken_dmg_inc_rate_v"]);
  assert.deepEqual(keys("pvpfair"), []);
  assert.deepEqual(plain(B.extra({}, "standard", picks)), []);
});

test("Team Builder's names go by the game's text id, and the notes on hover are translated sentence by sentence", async () => {
  const team = await read("team-builder.js");
  assert.match(team, /function nameById\(/u);
  assert.match(team, /translateUid/u);
  assert.match(team, /count_note\)\.split\(/u);
  assert.doesNotMatch(team, /unnamed buff \{ids\}|\(WIP\)/u);
});

test("1v1 Builds: every choice has a value the picker can show, and own builds stay saved as empty", async () => {
  vm.runInNewContext(await read("duel.js"), context);
  const { rulePicks, rulesPick, rulesOf } = window.AniilogsDuel;
  const picks = plain(rulePicks());
  assert.deepEqual(picks.map(([, name]) => name), ["Your own builds", "Fair Match", "Egg Heist PvP"]);
  assert.ok(picks.every(([id]) => id));
  // Saved before this, never saved, or unknown: your own builds are shown as chosen.
  for (const saved of ["", undefined, "gone"]) assert.equal(rulesPick(saved), picks[0][0]);
  assert.equal(rulesOf(picks[0][0]), "");
  for (const [id] of picks.slice(1)) assert.deepEqual([rulesPick(id), rulesOf(id)], [id, id]);
  // The field takes a row of its own instead of the 92 px of the number fields.
  const css = await read("styles.css");
  assert.match(css, /\.duel-rules \{\s+flex: 1 0 100%;/u);
  assert.match(css, /\.duel-rules input,\s+\.duel-rules select \{\s+width: 100%;/u);
});

test("Build tab: a wide stats table scrolls in its box and can't widen the panel; personality letters aren't translated", async () => {
  const css = await read("styles.css");
  assert.match(css, /\.team-build,\s+\.team-stats \{\s+display: grid;\s+grid-template-columns: minmax\(0, 1fr\);/u);
  assert.match(css, /\.team-holo-scroll \{\s+overflow-x: auto;/u);
  assert.match(await read("bonuses.js"), /el\("div", "team-holo-scroll"\)/u);
  const page = await read("team-builder.js");
  assert.match(page, /const letterText = [^;]+;\s+node\.setAttribute\("data-i18n-skip", ""\);/u);
  assert.match(page, /control\.append\(letterText\(letter\)\)/u);
  assert.match(page, /badge\.append\(letterText\(trait\.letter\)\)/u);
});
