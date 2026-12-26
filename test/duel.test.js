import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../public/explorer/duel.js", import.meta.url), "utf8");
const teamBuilder = await readFile(new URL("../public/explorer/team-builder.js", import.meta.url), "utf8");
const explorerHtml = await readFile(new URL("../public/explorer/index.html", import.meta.url), "utf8");

const damageModel = await readFile(new URL("../public/explorer/damage-model.js", import.meta.url), "utf8");

// Loaded the way the page loads them: damage-model.js first (the role ATK lives there), then duel.js.
function loadDuel({ withModel = true } = {}) {
  const window = { localStorage: { getItem: () => null, setItem: () => {} } };
  const context = { window, document: {} };
  if (withModel) vm.runInNewContext(damageModel, context);
  vm.runInNewContext(source, context);
  return window.AniilogsDuel;
}

const duel = loadDuel();
const data = { elements: { 5: { name: "Fire", against: { 2: 1.6, 3: 1.6, 5: 0.625 } }, 2: { name: "Ice", against: {} }, 3: { name: "Grass", against: {} } } };
const attacker = { stats: { Attack: 354, Defense: 177, Break: 182 }, elements: ["5"] };
const scenario = { data, startHp: 100, broken: false, brokenBonus: 0, pvp: false, actionSeconds: 1 };
const fireKick = { id: "1", category: "Physical", element: "5", might: 72, breakPower: 24, breakRate: 1, cooldown: 15, epCost: 0, rates: [1, 1.2] };

test("HP damage follows formula 3001: max(ATK - DEF, 10% ATK) x Might / 10, elements, same element and crits", () => {
  const defender = { stats: { Defense: 171 }, elements: ["9"] };
  const plain = duel.hpDamage(attacker, defender, fireKick, scenario, false);
  assert.ok(Math.abs(plain - (354 - 171) * 7.2 * 1.1) < 1e-9);
  assert.ok(Math.abs(duel.hpDamage(attacker, defender, fireKick, scenario, true) - plain * 1.5) < 1e-9);
  // DEF above ATK still leaves 10% of ATK.
  const wall = { stats: { Defense: 900 }, elements: [] };
  assert.ok(Math.abs(duel.hpDamage(attacker, wall, fireKick, scenario, false) - 35.4 * 7.2 * 1.1) < 1e-9);
  // Two weak elements multiply (1.6 x 1.6), PvP scales to 15%, and a broken bonus adds on.
  const double = { stats: { Defense: 171 }, elements: ["2", "3"] };
  assert.ok(Math.abs(duel.hpDamage(attacker, double, fireKick, scenario, false) - plain * 2.56) < 1e-9);
  assert.ok(Math.abs(duel.hpDamage(attacker, defender, fireKick, { ...scenario, pvp: true }, false) - plain * 0.15) < 1e-9);
  assert.ok(Math.abs(duel.hpDamage(attacker, defender, fireKick, { ...scenario, broken: true, brokenBonus: 0.5 }, false) - plain * 1.5) < 1e-9);
  // PvP matchup values (duel buff, expected): an advantage x0.9 once, a disadvantage / 0.9.
  assert.ok(Math.abs(duel.hpDamage(attacker, double, fireKick, { ...scenario, pvp: true }, false) - plain * 2.56 * 0.9 * 0.15) < 1e-9);
  const same = { stats: { Defense: 171 }, elements: ["5"] };
  assert.ok(Math.abs(duel.hpDamage(attacker, same, fireKick, { ...scenario, pvp: true }, false) - plain * 0.625 / 0.9 * 0.15) < 1e-9);
});

test("the attacker's role sets the ATK that goes into formula 3001 (formula_data 3512 and 3513)", () => {
  const side = (role, level, atk, breakValue) => ({ entry: { role }, side: { level }, stats: { Attack: atk, Break: breakValue } });
  // DPS (and no role) use ATK as is.
  assert.equal(duel.roleAttack(side("DPS", 70, 500, 900)).atk, 500);
  assert.equal(duel.roleAttack({ stats: { Attack: 354 } }).atk, 354);
  // BREAK: ATK + 0.42 x (min(BREAK, 2.2 x ATK) - 0.5 x ATK), never below ATK.
  assert.ok(Math.abs(duel.roleAttack(side("BREAK", 70, 300, 600)).atk - (300 + 0.42 * (600 - 150))) < 1e-9);
  assert.ok(Math.abs(duel.roleAttack(side("BREAK", 70, 300, 2000)).atk - (300 + 0.42 * (660 - 150))) < 1e-9);
  assert.equal(duel.roleAttack(side("BREAK", 70, 300, 100)).atk, 300);
  // Support / REGEN / Heal: the higher of ATK and 7 x min(60, Lv) + 0.3 x ATK.
  assert.ok(Math.abs(duel.roleAttack(side("HEALER", 70, 300, 0)).atk - (420 + 90)) < 1e-9);
  assert.ok(Math.abs(duel.roleAttack(side("SUPPORT", 30, 100, 0)).atk - (210 + 30)) < 1e-9);
  assert.equal(duel.roleAttack(side("REGEN", 70, 800, 0)).atk, 800);
  // Game role keys work too (pet_data.functionId).
  assert.ok(Math.abs(duel.roleAttack(side("HEAL", 70, 300, 0)).atk - 510) < 1e-9);
  // duel.js uses the damage model's helper; without the model loaded it falls back to ATK.
  assert.match(source, /model\.roleAttack\(attacker\.entry\?\.role, stats\.Attack, stats\.Break, attacker\.side\?\.level\)/u);
  assert.equal(loadDuel({ withModel: false }).roleAttack(side("HEALER", 70, 300, 0)).atk, 300);
  // hpDamage uses it.
  const healer = { ...side("HEALER", 70, 300, 0), elements: [] };
  const target = { stats: { Defense: 110 }, elements: [] };
  assert.ok(Math.abs(duel.hpDamage(healer, target, fireKick, scenario, false) - (510 - 110) * 7.2) < 1e-9);
});

test("BREAK damage follows formula 3023 (Might x BREAK rate) and never drops below 1x for elements", () => {
  const resist = { stats: {}, elements: ["5"] };
  assert.ok(Math.abs(duel.breakDamage(attacker, resist, fireKick, scenario, false) - 182 * 7.2) < 1e-9);
});

test("the KO plan uses the strongest attack off cooldown and stops at the KO", () => {
  const rows = [
    { attack: { id: "a", name: "Big", cooldown: 15, epCost: 0 }, average: 40 },
    { attack: { id: "b", name: "Small", cooldown: 0.3, epCost: 10 }, average: 10 },
  ];
  const plan = duel.rotation(rows, 100, 1, "average");
  assert.equal(plan.ko, true);
  assert.equal(plan.hits, 7);
  assert.equal(plan.time, 6);
  assert.equal(plan.used.get("Big"), 1);
  assert.equal(plan.ep, 60);
});

test("stats use the same growth as the Aniimo page", () => {
  const growth = {
    level_value: { per_level: 6, base: 35, extra_from_level: 60, extra_levels: 10, extra_weight: 1.8 },
    attribute_point_bonus: 0.008,
    stats: { HP: { offset: 20, divisor: 120, scale: 20, extra: true } },
    potentials: { percent_steps: { HP: { every: 4, percent: 0.04 } } },
  };
  assert.equal(duel.grownStat(growth, "HP", 67, 70, 0), 6858);
});

test("the page says every number assumes the attacks land, covers crits, and marks Hits to BREAK as not verified", () => {
  assert.match(source, /"Assumes every attack lands\."/u);
  assert.match(source, /Crits use the game's base/u);
  assert.match(source, /No crits: .*Every hit crits:/u);
  assert.match(source, /window\.AniilogsDamage\?\.breakBar\?\.\(options\.data, result\.defender\.side\.level\)/u);
  assert.match(source, /"Not verified"/u);
});

test("Team Builder has a 1v1 tab that hands off to duel.js", () => {
  assert.match(teamBuilder, /\["duel", "1v1"\]/u);
  assert.match(teamBuilder, /window\.AniilogsDuel\.render\(\{/u);
  assert.match(explorerHtml, /<script defer src="\.\/duel\.js\?v=[^"]+"><\/script>/u);
});

const guidePage = await readFile(new URL("../public/explorer/guide-page.js", import.meta.url), "utf8");
const guidesHtml = await readFile(new URL("../public/guides/index.html", import.meta.url), "utf8");
const guidesJs = await readFile(new URL("../public/guides/guides.js", import.meta.url), "utf8");

test("the 1v1 uses the damage model, the team's buffs and debuffs, and shows how a hit was worked out", () => {
  assert.match(source, /model\.hit\(side\(attacker, attackerMods\), side\(defender, addModifiers\(attacker\.onTarget, scenario\.defenderMods\)\)/u);
  assert.match(source, /model\.options\(options\.data, formIds\)/u);
  // A teammate's own self buffs don't reach the Aniimo you attack with.
  assert.match(source, /if \(String\(raw\.form_id\) !== you && !TEAM_WIDE\.has\(raw\.who\)\) continue;/u);
  // Stat-scaled effects get their amount from the caster's card stats.
  assert.match(source, /model\.scaledValue\(raw\.scaling, statsFor\(raw\.form_id\)/u);
  assert.match(source, /attackerMods: mods\.you, defenderMods: mods\.foe/u);
  assert.match(source, /attackerMods: mods\.foe, defenderMods: mods\.you/u);
  assert.match(source, /function renderSteps\(row, result\)/u);
});

test("the guides have their own page, with contents, a link per section and Back to contents", () => {
  assert.match(guidePage, /link\.href = `#\$\{SECTION_PREFIX\}\$\{section\.id\}`/u);
  assert.match(guidePage, /"Back to contents"/u);
  assert.match(guidePage, /const SECTION_PREFIX = "guide-";/u);
  // /guides/ lists the guides and shows one; Team Builder's old guide links (?tab=guide, #guide-…) go there.
  assert.match(guidesHtml, /<script src="\/explorer\/guide-page\.js\?v=[^"]+" defer><\/script>/u);
  assert.match(guidesHtml, /<a href="\/guides\/" data-chrome-link="guides" aria-current="page">Guides<\/a>/u);
  assert.match(guidesJs, /window\.AniilogsGuidePage\.render\(\{ guide, aniilog \}\)/u);
  assert.match(teamBuilder, /return `\/guides\/\?guide=damage\$\{window\.location\.hash \|\| ""\}`;/u);
  assert.match(teamBuilder, /if \(guideAddress\(\)\) window\.location\.replace\(guideAddress\(\)\);/u);
  assert.match(explorerHtml, /<a id="topNavGuides" href="\/guides\/">Guides<\/a>/u);
});

// A made-up pair: 100 in every species stat, one Fire Ultimate and one Fire skill.
function heldItemPair() {
  const labels = ["HP", "ATK", "P.DEF", "M.DEF", "REGEN", "BREAK"];
  const growth = {
    level_cap: 70, attribute_points_max: 20, attribute_point_bonus: 0.008,
    level_value: { per_level: 6, base: 35, extra_from_level: 60, extra_levels: 10, extra_weight: 1.8 },
    stats: Object.fromEntries(labels.map((label) => [label, { offset: 0, divisor: label === "ATK" ? 60 : 120, scale: 1, extra: true }])),
    potentials: { percent_steps: {} },
  };
  const combat = { might: 50, category: "Physical", element: "Fire", cooldown: 5 };
  const entry = { form_id: "1", role: "DPS", stats: labels.map((label) => ({ label, value: 100 })), elements: [],
    skills: [{ skill_id: 11, name: "Skill", group: "Skill", combat }], ultimates: [{ ultimate_id: 12, name: "Ultimate", combat }] };
  const item = (stats, core) => ({ name: "Item", stats, conversions: [], tiers: [], core_buffs: core, cp: 0, cp_per_level: 0 });
  return {
    aniilog: { stat_growth: growth, entries: [entry] },
    data: {
      ...data, forms: { 1: { elements: [], stat_template: {}, skills: [] } }, potential_cp: Array.from({ length: 21 }, () => ({ cp: 0, recommended_rate: 1 })),
      held_item_levels: { 0: { enhance_ratio: 0 } },
      held_item_catalog: {
        1: item([{ keys: ["taken_dmg_inc_rate_v"], value: 0.2 }], []),
        2: item([], [{ id: 5000100, attributes: [{ key: "taken_ultimate_dmg_inc_rate_v", value: 0.3 }] }]),
        3: item([{ keys: ["taken_dmg_dec_rate_v"], value: 0.1 }], []),
      },
    },
  };
}

test("the held item picked on each side counts in the 1v1, beside the picked buffs", () => {
  const { aniilog, data: teamData } = heldItemPair();
  const side = (itemId) => ({ formId: "1", level: 70, potential: 0, heldItem: null, heldItems: itemId ? [{ itemId, level: 0 }] : [] });
  // (potential-editor.js, which turns a side into statTotals options, stands in as itself)
  const window = { localStorage: { getItem: () => null, setItem: () => {} }, AniilogsPotentialEditor: { totalsOptions: (build) => build } };
  const context = { window, document: {} };
  vm.runInNewContext(damageModel, context);
  vm.runInNewContext(source, context);
  const hits = (yours, theirs, mods = {}) => Object.fromEntries(window.AniilogsDuel.matchup(aniilog, teamData, side(yours), side(theirs),
    { ...scenario, data: teamData, attackerMods: mods }).rows.map((row) => [row.attack.group, row.normal]));
  const near = (left, right) => assert.ok(Math.abs(left - right) < 1e-6 * right, `${left} is not ${right}`);
  const plain = hits();
  assert.ok(plain.Skill > 0);
  near(hits(1).Skill, plain.Skill * 1.2);
  // Damage bonuses add up with a picked buff of the same kind.
  near(hits(1, null, { taken_dmg_inc_rate_v: 0.1 }).Skill, plain.Skill * 1.3);
  // Capacitous Battery's core effect: Ultimates only.
  near(hits(2).Ultimate, plain.Ultimate * 1.3);
  near(hits(2).Skill, plain.Skill);
  // The opponent's item protects it.
  near(hits(null, 3).Skill, plain.Skill * 0.9);
});

test("a ticked buff counts once however many skills give it, with its strongest amount", () => {
  const row = (id, who, value, source, extra = {}) => ({ id, buff_id: 9161303, key: "bp_add_ratio", who, values: [value], stacks: 1, form_id: 1, source: { name: source }, ...extra });
  const rows = duel.mergedEffects([row("a:self", "self", 0.7, "One"), row("a:self", "self", 0.7, "Two"), row("a:ally", "ally", 0.8, "Three")]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].from.length, 3);
  // a tick saved under any of its old ids still counts, once
  assert.deepEqual({ ...duel.pickedModifiers(rows, { "a:self": 1, "a:ally": 1 }).you }, { bp_add_ratio: 0.8 });
  // the same buff on the opponent is a row of its own
  assert.equal(duel.mergedEffects([row("a:self", "self", 0.7, "One"), row("a:enemy", "enemy", 0.7, "One")]).length, 2);
});

test("two amounts that replace each other can't both be ticked; one that comes on top can", () => {
  const row = (id, nth, value, instead) => ({ id, nth, instead, buff_id: 9136101, key: "final_taken_dmg_inc_rate_v", who: "self", values: [value], stacks: 1, form_id: 1, source: { name: "Solar Grace" } });
  const either = duel.mergedEffects([row("s", 1, 0.3, false), row("s:2", 2, 0.15, true)]);
  const picks = { s: 1 };
  duel.unpick(either[1], either, picks);
  picks[either[1].id] = 1;
  assert.deepEqual({ ...duel.pickedModifiers(either, picks).you }, { final_taken_dmg_inc_rate_v: 0.15 });
  const both = duel.mergedEffects([row("w", 1, 0.2, false), row("w:2", 2, 0.1, false)]);
  const kept = { w: 1 };
  duel.unpick(both[1], both, kept);
  kept[both[1].id] = 1;
  assert.ok(Math.abs(duel.pickedModifiers(both, kept).you.final_taken_dmg_inc_rate_v - 0.3) < 1e-9);
});

test("an old tick of the 1v1 moves with its buff once, and doesn't come back when taken out", () => {
  const window = { localStorage: { getItem: () => null, setItem: () => {} } };
  const context = { window, document: {} };
  vm.runInNewContext(damageModel, context);
  vm.runInNewContext(source, context);
  const options = { data: { buffs: { 9168302: { name: "Gold Rush", attributes: [{ key: "bp_add_ratio", label: "B", values: [0.08] }] } },
    forms: { 1068300: { skills: [], traits: [{ id: 168301, name: "Gold Rush", buffs: [9168302], buff_on: { 9168302: "ally" } }] } } } };
  const effects = window.AniilogsDuel.mergedEffects(window.AniilogsDamage.options(options.data, ["1068300"]));
  const picks = { "9168302:bp_add_ratio:self": 1 };
  assert.equal(window.AniilogsDuel.carryPicks(options, effects, picks), true);
  assert.deepEqual(picks, { "9168302:bp_add_ratio:ally": 1 });
  window.AniilogsDuel.unpick(effects[0], effects, picks);
  assert.equal(window.AniilogsDuel.carryPicks(options, effects, picks), false);
  assert.deepEqual(picks, {});
});
