// A build aLogs read in the game becomes a member of a Team Builder team (public/explorer/own-aniimo.js): from pictures to
// skills and items, what wasn't read, and whether the numbers add up. All data here is made up.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import vm from "node:vm";

const page = {};
page.window = page;
vm.createContext(page);
for (const file of ["damage-model.js", "own-aniimo.js"]) vm.runInContext(readFileSync(resolve(import.meta.dirname, "..", "public", "explorer", file), "utf8"), page);
const Own = page.AniilogsOwnAniimo;
const plain = (value) => JSON.parse(JSON.stringify(value));

const icon = (name) => `assets/icons/UI_Skillicon_${name}__Sprite_-12345.png`;
const skill = (id, name, more = {}) => ({ id, type: "skill", core: false, name: `Skill ${id}`, icon: icon(name), ...more });
const growth = { level_cap: 70, attribute_points_max: 20 };
const data = {
  forms: {
    100: { name: "Samplepup", skills: [skill(1, "Made_A"), skill(2, "Made_B"), skill(3, "Made_C", { core: true, upgrade: { icon: icon("Made_C_Up") } }), skill(4, "Made_A", { unlock_forms: [101] }),
      skill(5, "Twin"), skill(6, "Twin"), { ...skill(7, "Made_B"), type: "ultimate" }], traits: [], stat_template: {},
    form_research: [{ form_id: 101, key: "hp_max_p", value: 0.5 }, { form_id: 102, key: "atk_p", value: 0.5 }] },
  },
  star_up: { 1: { 0: { stats: [], cp: 0 } } }, personality: { traits: [] }, potential_cp: [], held_item_levels: { 0: {}, 5: {} },
  held_item_catalog: { 551: { name: "Bell", quality: 3, icon: "assets/item-icons-1/ui_item_900.png", stats: [], conversions: [], tiers: [], cp: 50, cp_per_level: 5 },
    553: { name: "Bell", quality: 5, icon: "assets/item-icons-1/ui_item_900.png", stats: [], conversions: [], tiers: [], cp: 150, cp_per_level: 5 },
    563: { name: "Ring", quality: 5, icon: "assets/item-icons-1/ui_item_903.png", stats: [], conversions: [], cp: 150, cp_per_level: 5, core_buffs: [{ id: 1, conditional_attributes: [{ key: "atk_p", value: 1, on: "self" }] }],
      tiers: [{ level: 15, buffs: [{ id: 2, conditional_attributes: [{ key: "pet_individual_point_atk", value: 2, on: "active Aniimo" }, { key: "pet_individual_point_bp_atk", value: 2, on: "active Aniimo" }] }] }] } },
};
const entry = (id, key) => ({ form_id: String(id), base_id: "1", name: "Samplepup", form_key: key, role: "DPS", stats: [] });
const aniilog = { stat_growth: growth, entries: [entry(100, "basic"), entry(101, "highland"), entry(102, "rainbow")] };
// the stats of a made-up game: HP 100 and ATK 40, each with its bonuses; the CP 200 and what the core skill, item and forms add
// (and 9 ATK for the Aniimo in the field, which the game's page leaves out)
const points = (extra, key) => extra.filter((one) => one.key === `pet_individual_point_${key}`).reduce((sum, one) => sum + one.value, 0);
const damage = { statTotals: (_data, _aniilog, _id, { formResearch = [], coreUpgraded = false, heldItems = [], isOut = true, extra = [] }) => ({
  total: { HP: formResearch.includes("101") ? 150 : 100, ATK: (formResearch.includes("102") ? 60 : 40) + (isOut ? 9 : 0) + 7 * points(extra, "atk"), "P.DEF": 1, REGEN: 2, "M.DEF": 3, BREAK: 4 + 3 * points(extra, "bp_atk") },
  cp: 200 + (coreUpgraded ? 21 : 0) + heldItems.reduce((sum, { itemId, level }) => sum + data.held_item_catalog[itemId].cp + 5 * level, 0),
}) };
const START = { formId: "100", activeSkills: ["2", ""], corePlace: 1 };
const BUILD = { form: "100", at: 5, level: 30, cp: 200, gender: "f", star: [1, 0], perfect: true, personality: "INTJ", potential: [1, 2, 3, 4, 5, 6], stats: [100, 40, 1, 2, 3, 4],
  skills: ["ui_skillicon_made_c", "ui_skillicon_made_a"], core_up: false, item: null };
const member = (more = {}) => plain(Own.memberOf({ ...BUILD, ...more }, START, { data, aniilog, damage }));

test("everything that was read is filled in, and there is nothing to say about it", () => {
  const made = member();
  assert.deepEqual(made, { formId: "100", activeSkills: ["", "1"], corePlace: 0, level: 30, potential: { HP: 1, ATK: 2, "P.DEF": 3, REGEN: 4, "M.DEF": 5, BREAK: 6 }, starUp: { stage: 1, level: 0 },
    personality: ["I", "N", "T", "J"], perfect: true, heldItem: null, gender: "f", game: { cp: 200 } });
  assert.deepEqual([plain(Own.leftOf(made)), Own.differs(made)], [[], false]);
  assert.deepEqual(member({ item: { icon: "ui_item_900", quality: 5, level: 5 }, cp: 375 }).heldItem, { itemId: "553", level: 5 });
  // the Core skill enhanced: by its own picture too
  assert.equal(member({ skills: ["ui_skillicon_made_b", "ui_skillicon_made_c_up"], core_up: true, cp: 221 }).coreUpgraded, true);
});

test("a teammate's item that shows in the stats is no reason to doubt them, and the Form Research is found all the same", () => {
  const stats = (ATK, BREAK, HP = 100) => [HP, ATK, 1, 2, 3, BREAK];
  // (2 points each of ATK and BREAK potential from a teammate's Ring: 14 and 6 in this made-up game)
  const beside = member({ stats: stats(54, 10) }), researched = member({ stats: stats(74, 10) });
  assert.deepEqual([Own.differs(beside), beside.formResearch, beside.potential.ATK], [false, undefined, 2]);
  assert.deepEqual([Own.differs(researched), plain(researched.formResearch)], [false, ["102"]]);
  // without it the numbers add up already: it isn't looked for
  assert.deepEqual(plain(member({ stats: stats(60, 4) }).formResearch), ["102"]);
  // the game rounds a stat up now and then: 1 off is no reason either, 2 are
  assert.deepEqual([61, 62, 75].map((atk) => { const made = member({ stats: stats(atk, atk === 75 ? 10 : 4) }); return [Own.differs(made), plain(made.formResearch || [])]; }), [[false, ["102"]], [true, []], [false, ["102"]]]);
  // half of what the item gives is something else
  assert.equal(Own.differs(member({ stats: stats(54, 4) })), true);
});

test("what wasn't read keeps the Team Builder's start and is named until the player sets it", () => {
  const made = member({ skills: undefined, item: undefined, personality: undefined });
  assert.deepEqual([made.activeSkills, made.corePlace, "heldItem" in made, "personality" in made], [["2", ""], 1, false, false]);
  assert.deepEqual(plain(Own.leftOf(made)), ["personality", "skills", "item"]);
  assert.equal(Own.differs(made), false);   // too little to tell
  assert.deepEqual(plain(Own.leftOf({ ...made, heldItem: null, personality: ["E"] })), ["skills"]);
  assert.deepEqual(plain(Own.normalize(made.game)), made.game);
  assert.deepEqual(plain(Own.normalize({ cp: "x", left: { skills: "<b>", nonsense: "a" }, differs: 3 })), {});
  // two skills with one picture, a picture and an item nobody knows: blank, never a guess
  assert.deepEqual([member({ skills: ["ui_skillicon_twin", "ui_skillicon_made_c"] }).activeSkills, member({ skills: ["ui_skillicon_new", "ui_skillicon_made_b"] }).activeSkills], [["", ""], ["", "2"]]);
  assert.deepEqual(plain(Own.leftOf(member({ skills: ["ui_skillicon_twin", "ui_skillicon_made_c"], item: { icon: "ui_item_901", quality: 5, level: 1 } }))), ["skills", "item"]);
  // ...unless aLogs read the name under it: then its number tells which (the number of none of them changes nothing)
  assert.deepEqual([["6", null], ["9", null]].map((skill_ids) => plain(member({ skills: ["ui_skillicon_twin", "ui_skillicon_made_c"], skill_ids }).activeSkills)), [["6", ""], ["", ""]]);
  const bare = Own.onlyWho(START, { level: 12, cp: 77 });
  assert.deepEqual([bare.level, plain(Own.leftOf(bare)), plain(Own.leftOf({ ...bare, level: 13 }))], [12, ["build"], []]);
});

test("the numbers: bonuses the game doesn't show are found when one mix alone fits, else the Aniimo is marked", () => {
  assert.deepEqual(member({ stats: [150, 60, 1, 2, 3, 4] }).formResearch, ["101", "102"]);
  assert.deepEqual([member({ cp: 215 }).formsCaught, member({ cp: 215 }).prismanaCaught], [3, 1]);
  for (const wrong of [{ stats: [102, 40, 1, 2, 3, 4] }, { cp: 203 }, { cp: 220 }, { cp: 195 }]) {
    const made = member(wrong);
    assert.equal(Own.differs(made), true, JSON.stringify(wrong));
    assert.equal(Own.differs({ ...made, level: 31 }), false);   // the player has changed it since
    assert.equal("formResearch" in made, false);
  }
});

test("which build stands at a place: the same form with the same CP, the newest", () => {
  const list = [{ form: "100", cp: 5, at: 1 }, { form: "100", cp: 5, at: 3 }, { form: "101", cp: 5, at: 9 }, { form: "101", cp: 6, at: 2 }];
  assert.equal(Own.buildAt(list, "100", 5), list[1]);
  assert.equal(Own.buildAt(list, "100", null), null);
  assert.equal(Own.buildAt(list, "100", 7), null);
  assert.equal(Own.buildOfSpecies(list, ["100", "101"], 6), list[3]);
  assert.equal(Own.buildOfSpecies(list, ["100", "101"], 5), null);   // two forms fit
});

test("built up: more CP than the strongest Aniimo has at level 60 with nothing put into it (1,693)", () => {
  assert.deepEqual([188, 1693, 1700, 1701, 2563].map((cp) => Own.isBuilt({ cp })), [false, false, false, true, true]);
});
