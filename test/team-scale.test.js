import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

// Where a stat stands among every Aniimo (public/explorer/team-scale.js), with made-up Aniimo and simple formulas.
const context = vm.createContext({ window: {} });
vm.runInContext(await readFile(new URL("../public/explorer/team-scale.js", import.meta.url), "utf8"), context);
const Scale = context.window.AniilogsTeamScale;

const STATS = ["HP", "ATK", "P.DEF", "REGEN", "M.DEF", "BREAK"];
const POINTS = { 1: 40, 2: 55, 3: 55, 4: 90, 5: 120 };           // what each kind has of every stat; 2 and 3 are alike
const forms = { 11: 1, 12: 1, 21: 2, 31: 3, 41: 4, 42: 4, 51: 5 };   // form: kind
const data = {
  forms: Object.fromEntries(Object.keys(forms).map((id) => [id, { form_research: [], recommended: {} }])),
  star_up: { 1: { 0: {}, 1: {} }, 2: { 0: {}, 1: {}, 2: {} } },
  held_item_catalog: { 900: { quality: 5 }, 901: { quality: 5 }, 902: { quality: 4 } },
};
const aniilog = {
  stat_growth: { level_cap: 70 },
  entries: Object.entries(forms).map(([id, kind]) => ({ form_id: Number(id), base_id: kind, role: kind % 2 ? "DPS" : "TANK" })),
};
const damage = {
  STATS,
  statTotals(_, book, id, { level, potential = 0, starUp = null, heldItems = [], personality = [], extra = [] }) {
    const kind = forms[id];
    assert.equal(String(book.entries[0].form_id), id);
    const total = Object.fromEntries(STATS.map((stat, index) => {
      const own = typeof potential === "object" ? potential[stat] ?? 0 : potential;
      const item = heldItems.some(({ itemId }) => itemId === "900" && stat === "HP") ? 200 : 0;
      return [stat, Math.floor((100 + POINTS[kind] * 10 + index) * level / 70 * (1 + own / 20) + (starUp ? starUp.stage * 10 + starUp.level : 0) + item + extra.reduce((sum, { value }) => sum + value, 0) + (personality.includes("E") && stat === "ATK" ? 30 : 0))];
    }));
    return { total };
  },
  fixedBuild: (_, rules, id) => (forms[id] === 3 ? null : { level: 60, potential: rules === "fair" ? 10 : 5 }),
};
const items = { LEGENDARY: 5, maxLevel: () => 15, normalize: (_, item) => item || null };
const scale = Scale.create({ data, aniilog, damage, items });
const plain = { level: 70, potential: 0, personality: [], heldItems: [], starUp: null };
const bar = (id, options, stat = "HP", rules = null) => scale.bars(id, { ...plain, ...options }, { rules }).find((entry) => entry.stat === stat);

test("every kind counts once, and all its forms stand at the same place", () => {
  assert.equal(scale.count, 5);
  assert.deepEqual(JSON.parse(JSON.stringify(scale.bars("11", plain))), JSON.parse(JSON.stringify(scale.bars("12", plain))));
  assert.equal(bar("41", {}).of, 5);
  assert.equal(bar("41", {}).others.length, 4);
  assert.equal(scale.bars("99", plain), null);
});

test("the scale runs from the weakest with nothing on to the most there can be", () => {
  assert.equal(bar("11", {}).start, 0);
  const best = scale.most(70).HP;
  assert.deepEqual(JSON.parse(JSON.stringify(best)), { value: damage.statTotals(data, { entries: [{ form_id: 51 }] }, "51", { level: 70, potential: 20, starUp: { stage: 2, level: 2 }, heldItems: [{ itemId: "900" }] }).total.HP, forms: ["51"], items: ["900"] });
  const full = bar("51", { potential: 20, starUp: { stage: 2, level: 2 }, heldItems: [{ itemId: "900", level: 15 }] });
  assert.equal(full.true, 1);
  assert.equal(full.end, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(scale.most(70).ATK)).items, [], "no item raises it");
});

test("more potential is always further right, and the knob goes from the stat's place at 0 to that at 20", () => {
  for (const id of ["11", "21", "41", "51"]) {
    const steps = Array.from({ length: 21 }, (_, potential) => bar(id, { potential }));
    steps.forEach((step, points) => {
      assert.equal(step.points, points);
      assert.equal(step.start, steps[0].true);
      assert.equal(step.end, steps[20].true);
      if (points) assert.ok(step.knob > steps[points - 1].knob && step.true >= steps[points - 1].true, `${id} at ${points}`);
      assert.ok(Math.abs(step.knob - step.true) < 0.06, "the knob covers the stat's true place");
    });
    assert.equal(steps[0].knob, steps[0].start);
    assert.equal(steps[20].knob, steps[20].end);
  }
});

test("the place among all: 1 is the strongest, those with the same value share a place", () => {
  assert.equal(bar("51", { potential: 20 }).rank, 1);
  assert.equal(bar("21", { potential: 20 }).rank, 3);
  assert.equal(bar("31", { potential: 20 }).rank, 3);
  assert.equal(bar("11", { potential: 20 }).rank, 5);
  assert.equal(bar("41", { potential: 0 }).rank, 4, "the others are taken at potential 20");
});

test("the others are trained the same way: an item, a level or bonuses from outside change no place among them", () => {
  const before = bar("41", { potential: 20 });
  const raised = bar("41", { potential: 20, extra: [{ key: "hp_max_v", value: 900, source: "Talent" }] });
  assert.deepEqual([raised.rank, raised.value], [before.rank, before.value + 900]);
  assert.equal(bar("41", { potential: 20, heldItems: [{ itemId: "900", level: 15 }] }).rank, before.rank);
  assert.equal(bar("41", { potential: 20, level: 30 }).rank, before.rank);
  assert.equal(bar("41", { potential: 20, personality: ["E"] }, "ATK").rank, before.rank);
});

test("a build the game fixes: one value, compared with the others' fixed builds", () => {
  const fixed = bar("41", { level: 60, potential: 10 }, "HP", "fair");
  assert.equal(fixed.from, fixed.value);
  assert.equal(fixed.to, fixed.value);
  assert.equal(fixed.of, 4, "one kind has no fixed build and isn't compared");
  assert.equal(fixed.rank, 2);
});

test("what comes from outside: the knob stays on the Aniimo's own stat, the value counts both", () => {
  const extra = [{ key: "hp_max_v", value: 60, source: "Talent" }];
  const own = { ...plain, potential: 12 };
  const find = (more = {}) => scale.bars("41", { ...own, extra }, { own, ...more }).find((entry) => entry.stat === "HP");
  const alone = bar("41", { potential: 12 });
  const raised = find();
  assert.deepEqual([raised.value, raised.own, raised.plus], [alone.value + 60, alone.value, 60]);
  assert.deepEqual([raised.start, raised.end, raised.true, raised.knob], [alone.start, alone.end, alone.true, alone.knob], "the slider is as without it");
  assert.equal(raised.sum, scale.place("HP", raised.value, 70));
  assert.ok(raised.sum > raised.true);
  assert.deepEqual([alone.plus, alone.sum], [0, alone.true]);
  // where the game fixes the builds, the others get it too
  const fixed = { ...plain, level: 60, potential: 10 };
  const inMatch = (more) => scale.bars("41", { ...fixed, ...(more && { extra }) }, { rules: "fair", own: fixed, outside: more ? extra : [] }).find((entry) => entry.stat === "HP");
  assert.deepEqual([inMatch(true).rank, inMatch(true).plus], [inMatch(false).rank, 60]);
});
