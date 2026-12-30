// The AniiLogs list's filters (public/explorer/aniilog-filters.js): what each pick leaves. The forms here are made up.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../public/explorer/aniilog-filters.js", import.meta.url), "utf8");
const window = { AniilogsParts: {} };
vm.runInNewContext(source, { window });
const { model } = window.AniilogsFilters;

const some = (...pairs) => pairs.map(([key, level]) => ({ key, name: key, level }));
const form = (id, facts) => ({
  id, counted: true, species: id, element: [], home: [], role: null, stage: "", form: "", mobility: [], exploration: [], core: false, tagged: [], stats: {}, ...facts,
});
const FORMS = [
  form("a", { element: some(["fire", 1]), home: some(["carry", 1]), role: { key: "dps", name: "DPS" }, tagged: [["buff", "shield"], ["dash"]], stats: { hp: 80 } }),
  form("b", { element: some(["fire", 3], ["dark", 2]), home: some(["carry", 3]), role: { key: "break", name: "BREAK" }, tagged: [["buff"], ["shield"]], stats: { hp: 100 }, core: true }),
  form("c", { element: some(["dark", 3]), home: some(["craft", 2]), role: { key: "dps", name: "DPS" }, stats: { hp: 120 }, mobility: [{ key: "glide", name: "Glide" }] }),
  form("d", { element: some(["water", 2]), role: { key: "heal", name: "Heal" }, counted: false }),
];
const fresh = () => {
  const filters = model(FORMS);
  const left = () => { filters.changed(); return FORMS.filter((_, i) => filters.fits(i)).map((one) => one.id).join(""); };
  filters.changed();
  return { filters, left };
};
const levels = (...list) => new Set(list);

test("nothing picked leaves every form, and only released ones are counted", () => {
  const { filters, left } = fresh();
  assert.equal(left(), "abcd");
  assert.equal(filters.count(), 3);
  assert.equal(filters.total, 3);
  assert.equal(filters.active(), 0);
});

test("species are counted once, whatever number of their forms is left, and only released ones", () => {
  const filters = model([
    form("fire", { species: "1", element: some(["fire", 1]) }), form("prismana", { species: "1", element: some(["fire", 3]) }),
    form("water", { species: "2", element: some(["water", 1]) }), form("later", { species: "3", element: some(["fire", 2]), counted: false }),
  ]);
  filters.changed();
  assert.deepEqual([filters.species(), filters.allSpecies, filters.count(), filters.total], [2, 2, 3, 3]);
  filters.put("element", "fire", levels());
  filters.changed();
  assert.deepEqual([filters.species(), filters.count()], [1, 2]);
  filters.setSearch(new Uint32Array(1));
  assert.deepEqual([filters.species(), filters.count()], [0, 0]);
});

test("an element goes with any level, or with one of the picked ones", () => {
  const { filters, left } = fresh();
  filters.put("element", "fire", levels());
  assert.equal(left(), "ab");
  filters.put("element", "fire", levels(3, 4));
  assert.equal(left(), "b");
});

test("two elements: one Aniimo has both, or with Any one of them", () => {
  const { filters, left } = fresh();
  filters.put("element", "fire", levels());
  filters.put("element", "dark", levels());
  assert.equal(left(), "b");
  filters.picked.any = true;
  assert.equal(left(), "abc");
  filters.picked.element.delete("dark");
  assert.equal(left(), "ab");
  assert.equal(filters.picked.any, false, "a switch that is out of sight works on nothing");
});

test("no more elements than an Aniimo can have: the oldest pick makes room, and is named", () => {
  const { filters } = fresh();
  assert.equal(filters.most.element, 2);
  filters.put("element", "fire", levels());
  filters.put("element", "dark", levels());
  assert.deepEqual(Array.from(filters.put("element", "water", levels())), ["fire"]);
  assert.deepEqual([...filters.picked.element.keys()], ["dark", "water"]);
});

test("one of several roles is enough, and different groups all have to fit", () => {
  const { filters, left } = fresh();
  filters.picked.role.add("dps").add("break");
  assert.equal(left(), "abc");
  filters.put("home", "carry", levels());
  assert.equal(left(), "ab");
});

test("two tags sit on one and the same skill, unless asked across its skills", () => {
  const { filters, left } = fresh();
  filters.picked.tag.add("buff").add("shield");
  assert.equal(left(), "a");
  filters.picked.across = true;
  assert.equal(left(), "ab");
});

test("stat rules, skills it has or has not, and the core ability", () => {
  const { filters, left } = fresh();
  filters.picked.stats.push({ stat: "hp", op: ">", value: 80 });
  assert.equal(left(), "bc");
  filters.picked.stats.push({ stat: "hp", op: "<", value: 120 });
  assert.equal(left(), "b");
  filters.clear();
  filters.picked.mobility = "none";
  assert.equal(left(), "abd");
  filters.picked.mobility = "glide";
  assert.equal(left(), "c");
  filters.clear();
  filters.picked.core = "has";
  assert.equal(left(), "b");
});

test("a pick that would leave nobody is known beforehand, and Clear takes everything back", () => {
  const { filters, left } = fresh();
  filters.picked.role.add("heal");
  filters.changed();
  const nobody = filters.nobody("element");
  assert.equal(nobody("fire", levels()), true);
  assert.equal(nobody("water", levels()), false);
  filters.clear();
  assert.equal(left(), "abcd");
});

test("what was picked comes back from its saved text", () => {
  const { filters, left } = fresh();
  filters.put("element", "fire", levels(3));
  filters.picked.role.add("break");
  const kept = filters.state();
  const again = fresh();
  again.filters.load(kept);
  assert.equal(again.left(), "b");
  assert.equal(left(), "b");
});
