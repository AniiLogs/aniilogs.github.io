import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../public/explorer/holo-sim.js", import.meta.url), "utf8");
const context = { window: {} };
vm.createContext(context);
vm.runInContext(source, context);
const H = context.window.AniilogsHoloSim;
const plain = (value) => JSON.parse(JSON.stringify(value));

const name = (text) => ({ uid: "1", text });
const level = (text, effects) => ({ name: name(text), text: name(text), effects });
const holo = {
  text_values: { "calcData,buff,1,param0,1,%d": "30" },
  styles: [{ id: 0 }, { id: 1 }],
  gizmos: [
    { id: 10, style: 0, rarity: 0, levels: [level("Each", [{ key: "taken_skill_dmg_inc_rate_v", value: 0.02, per_style: true }])] },
    { id: 11, style: 0, rarity: 2, levels: [1, 2, 3].map((n) => level(`Core ${n}`, [{ key: "taken_skill_dmg_inc_rate_v", value: n / 10 }])) },
    { id: 12, style: 1, rarity: 0, levels: [level("Flat", [{ key: "hp_max_fix", value: 900 }])] },
    { id: 13, style: 1, rarity: 1, levels: [level("Timed", [{ key: "crit_rate_v", value: 0.035, timed: true, stacks: 5 }])] },
  ],
  talents: [{ id: 2, levels: [level("One", [{ key: "atk_fix", value: 20 }]), level("Two", [{ key: "atk_fix", value: 40 }])] }],
};

test("a saved run keeps whole levels only, and nothing switched on is null", () => {
  assert.equal(H.normalize(undefined), null);
  assert.equal(H.normalize({ gizmos: { 10: 0, x: 1 }, talents: [] }), null);
  assert.deepEqual(plain(H.normalize({ gizmos: { 10: 1, 11: "3", 12: -1 }, talents: { 2: 2 } })),
    { gizmos: { 10: 1, 11: 3 }, talents: { 2: 2 }, timed: false });
});

test("a Gizmo that counts its style counts itself and a Core Gizmo's level", () => {
  const { modifiers, held } = H.totals(holo, { gizmos: { 10: 1, 11: 3, 12: 1 } });
  assert.equal(held[0], 4);
  assert.ok(Math.abs(modifiers.taken_skill_dmg_inc_rate_v - (0.3 + 4 * 0.02)) < 1e-9);
});

test("stats go to the build's totals, timed effects count only when asked, at full stacks", () => {
  const picks = { gizmos: { 12: 1, 13: 1 }, talents: { 2: 2 } };
  const plainRun = H.totals(holo, picks);
  assert.deepEqual(plain(plainRun.extra.map(({ key, value }) => [key, value])), [["hp_max_fix", 900], ["atk_fix", 40]]);
  assert.equal(plainRun.modifiers.crit_rate_v, undefined);
  assert.ok(Math.abs(H.totals(holo, { ...picks, timed: true }).modifiers.crit_rate_v - 0.175) < 1e-9);
});

test("a text shows its numbers and loses the game's tags", () => {
  assert.equal(H.gameText(holo, { uid: "1", text: "Up by <style=Hint_BgL><customRichText(calcData,buff, 1,param0,1,%d)>%</style>." }), "Up by 30%.");
});
