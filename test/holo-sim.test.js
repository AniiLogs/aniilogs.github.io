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

const damageSource = await readFile(new URL("../public/explorer/damage-model.js", import.meta.url), "utf8");
vm.runInContext(damageSource, context);
const D = context.window.AniilogsDamage;

test("a held item's effects on trigger count only when asked, from the item level that unlocks them", () => {
  const heldItem = {
    name: "Test", quality: 5, stats: [], conversions: [],
    core_buffs: [{ id: 1, attributes: [], triggered: [{ key: "final_taken_dmg_inc_rate_v", value: 0.5 }, { key: "hp_force_set", value: 1 }] }],
    tiers: [
      { level: 10, need_energy: 0, buffs: [{ id: 2, attributes: [], triggered: [{ key: "final_taken_dmg_inc_rate_v", value: 0.01, from: ["HP"], every: 500, max: 0.15 }] }] },
      { level: 15, need_energy: 0, buffs: [{ id: 3, attributes: [], triggered: [{ key: "dmg_water_dec_ratio", value: -0.2, on: "target" }] }] },
    ],
  };
  const formula = { offset: 0, divisor: 100, scale: 1 };
  const data = { forms: { 7: { name: "A" } }, held_item_catalog: { 9: heldItem }, held_item_levels: {} };
  const aniilog = {
    entries: [{ form_id: 7, role: "DPS", stats: D.STATS.map((label) => ({ label, value: 100 })) }],
    stat_growth: {
      level_cap: 70, attribute_points_max: 20, attribute_point_bonus: 0,
      level_value: { extra_from_level: 60, extra_levels: 10, extra_weight: 0, per_level: 6, base: 35 },
      stats: Object.fromEntries(D.STATS.map((label) => [label, label === "HP" ? { ...formula, scale: 10 } : formula])),
    },
  };
  const build = (level, timed) => D.statTotals(data, aniilog, "7", { level: 60, potential: 0, heldItems: [{ itemId: "9", level, timed }] });
  const off = build(15, false);
  assert.equal(off.total.HP, 3950);
  assert.deepEqual(plain(off.modifiers), {});
  const core = build(0, true);
  assert.equal(core.total.HP, 1);
  assert.equal(core.modifiers.final_taken_dmg_inc_rate_v, 0.5);
  const full = build(15, true);
  assert.ok(Math.abs(full.modifiers.final_taken_dmg_inc_rate_v - (0.5 + 3950 / 500 * 0.01)) < 1e-9, "by max HP before the item sets it to 1");
  assert.deepEqual(plain(full.target), { dmg_water_dec_ratio: -0.2 });
});

test("crit rate past 100% becomes crit damage only with the item that says so", () => {
  const foe = { pdef: 0, mdef: 0, elements: [], modifiers: {} };
  const crit = (modifiers) => D.hit({ atk: 100, critRate: 0.1, elements: [], modifiers: { crit_rate_v: 1.2, ...modifiers } }, foe, { might: 10, type: "skill" }).critMultiplier;
  assert.ok(Math.abs(crit({}) - 1.5) < 1e-9);
  assert.ok(Math.abs(crit({ instant_over_crit_rate_to_crit_dmg: 1 }) - 1.8) < 1e-9);
});

test("Supreme Elixir's Support Aniimo is a support slot: the page says so once, and the Support role counts", () => {
  const plainElement = (tag) => ({ tag, className: "", textContent: "", children: [], setAttribute() {}, addEventListener() {}, append(...nodes) { this.children.push(...nodes); } });
  const before = context.document;
  context.document = { createElement: plainElement };
  try {
    const row = { id: 1, text: "x", triggered: [{ key: "final_taken_dmg_inc_rate_v", value: 0.5 }] };
    const notes = (rows) => H.heldTriggerField({ held_item_catalog: { 9: { core_buffs: rows, tiers: [] } } }, { itemId: "9", level: 0, timed: true }, () => {})
      .children.filter((node) => node.tag === "small").length;
    assert.equal(notes([{ ...row, support_slot: true }, { ...row, support_slot: true }]), 1);
    assert.equal(notes([row]), 0);
  } finally { context.document = before; }
});
