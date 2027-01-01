import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

// The Team Builder as columns (public/explorer/team-columns.js and the files beside it): its rules and its texts.
const folder = new URL("../public/explorer/", import.meta.url);
const FILES = ["team-columns", "team-picker", "team-kit", "team-teams", "team-tabs", "team-phone", "team-talents", "team-gear", "team-duel", "team-card"];
const read = (name) => readFile(new URL(name, folder), "utf8");
const code = Object.fromEntries(await Promise.all(FILES.map(async (name) => [name, await read(`${name}.js`)])));
const page = await read("index.html");

test("the files load with the layout, in the order they need each other, and not with the page", () => {
  const [, files] = page.match(/<link rel="stylesheet" href="\.\/styles\.css\?v=[^"]+">\s*<!--[^>]*-->\s*<template id="teamColumnsFiles">([\s\S]*?)<\/template>/u);
  assert.deepEqual([...files.matchAll(/<script src="\.\/([\w-]+)\.js\?v=[^"]+"><\/script>/gu)].map((match) => match[1]), ["html", "dom-morph", "team-scale", ...FILES.flatMap((name) => ({ "team-teams": ["party-picture", name], "team-card": ["card-themes", "card-draw", name] }[name] || [name]))]);
  assert.deepEqual([...files.matchAll(/<link rel="stylesheet" href="\.\/([\w-]+)\.css\?v=[^"]+">/gu)].map((match) => match[1]), FILES);
  const rest = page.replace(files, "");
  for (const name of ["html", "dom-morph", "team-scale", "party-picture", "card-themes", "card-draw", ...FILES]) assert.equal(rest.includes(`./${name}.`), false, name);
});

test("values never become markup, and nothing is fetched or run from a text", () => {
  for (const [name, text] of Object.entries(code)) {
    for (const word of ["innerHTML", "outerHTML", "insertAdjacentHTML", "document.write", "createContextualFragment", "DOMParser", "eval(", "new Function", "XMLHttpRequest", "fetch(", "cookie"]) {
      assert.equal(text.includes(word), false, `${name}.js: ${word}`);
    }
    assert.doesNotMatch(text, /<[a-z][^>]*\son[a-z]+=/u, `${name}.js: an event in an attribute`);
  }
});

test("the parts only ask for the page's code when something is drawn", () => {
  for (const [name, text] of Object.entries(code)) {
    assert.doesNotMatch(text, /^ {2}(?:const|let) [^=\n]+ = (?:window\.AniilogsTeamParts|window\.AniilogsParts|T\(\)|Site\(\))/mu, name);
  }
});

test("the styles stay with the page: every rule is about .tc or the page's own switch", async () => {
  const names = (await readdir(folder)).filter((name) => /^team-(?:columns|picker|kit|teams|tabs|phone|talents|gear|duel|card)\.css$/u.test(name));
  assert.ok(names.length);
  for (const name of names) {
    const css = (await read(name)).replace(/\/\*[\s\S]*?\*\//gu, "");
    assert.doesNotMatch(css, /var\(--(?:accent-2|gold)\b/u, `${name}: those two are pink in some themes`);
    for (const [, selector] of css.matchAll(/(?:^|[{}])\s*([^{}@]+)\{/gu)) {
      const plain = selector.trim();
      if (/^(?:from|to|\d+%)/u.test(plain)) continue;
      assert.match(plain, /\.tc[a-z]?(?:-|\b)|\.is-(?:phone|table|columns|low|held|fixed)|\.aa-|team-columns-open/u, `${name}: ${plain}`);
    }
  }
});

// Every text of ours is written beside its id, so that the page is readable and English needs no catalogue.
const catalogues = Object.assign({}, ...await Promise.all(["common", "api", "explorer", "team", "lumin", "guides", "runs", "columns"]
  .map(async (area) => JSON.parse(await readFile(new URL(`../public/i18n/en/${area}.json`, import.meta.url), "utf8")))));

test("the English beside an id is the English of the catalogue, and none is left over", () => {
  const used = new Set();
  for (const [name, text] of Object.entries(code)) {
    const calls = [...text.matchAll(/\btx\(\s*"([^"]+)"\s*,\s*("(?:[^"\\]|\\.)*")/gu)];
    assert.equal(calls.length, [...text.matchAll(/(?<!function )\btx\(/gu)].length, `${name}.js: a tx( without a plain id and text`);
    for (const [, id, english] of calls) {
      assert.equal(catalogues[id], JSON.parse(english), `${name}.js: ${id}`);
      used.add(id);
    }
  }
  assert.deepEqual(Object.keys(catalogues).filter((id) => id.startsWith("columns.") && !used.has(id)), []);
});

test("the two traits that look for the other gender: whom they find, and what a genderless one is", () => {
  const [body] = code["team-columns"].match(/ {2}function genderOf\([\s\S]+?\n {2}function opposites\([\s\S]+?\n {2}\}\n/u);
  const genders = { none: [40], female: [30], mostly_female: [20], traits: { 7: { family: [10, 11] }, 8: {} } };
  const rules = (members, reserve = -1) => new Function("T", "member", "isReserve", `${body}; return { genderOf, canBeBoth, opposites };`)(
    () => ({ data: { genders }, slotIndexes: () => members.map((_, slot) => slot), formFor: (build) => build.formId || null }), (slot) => members[slot], (slot) => slot === reserve);
  const { genderOf, canBeBoth } = rules([]);
  assert.deepEqual([{ formId: "10" }, { formId: "10", gender: "f" }, { formId: "20" }, { formId: "20", gender: "m" }, { formId: "30", gender: "m" }, { formId: "40", gender: "m" }, { formId: "" }].map(genderOf), ["m", "f", "f", "m", "f", "", ""]);
  assert.deepEqual(["10", "20", "30", "40"].map((formId) => canBeBoth({ formId })), [true, true, false, false]);
  const team = [{ formId: "10" }, { formId: "11", gender: "f" }, { formId: "12", gender: "f" }, { formId: "40" }, { formId: "" }];
  assert.deepEqual(rules(team).opposites(0, { id: 7 }), [1], "its own family only");
  assert.deepEqual(rules(team).opposites(0, { id: 8 }), [1, 2, 3], "the game asks whether they differ: one without a gender does");
  assert.deepEqual(rules(team, 1).opposites(0, { id: 8 }), [2, 3], "not the reserve");
  assert.deepEqual(rules([{ formId: "10" }, { formId: "11" }]).opposites(0, { id: 8 }), []);
  assert.equal(rules(team).opposites(0, { id: 9 }), null, "any other trait");
});

test("Egg Heist: a skill's final Might, each part of the damage formula a sum of its own", async () => {
  const [body] = code["team-columns"].match(/ {2}const PLACES = \[[\s\S]+?\n {2}function raised\([\s\S]+?\n {2}\}\n/u);
  const window = {};
  new Function("window", await read("damage-model.js"))(window);
  const model = { mode: "eggheist" };
  const data = { elements: { 2: { name: "Fire" }, 3: { name: "Water" } }, combat: { element_damage_keys: { 2: { add: "dmg_fire_add_ratio" }, 3: { add: "dmg_water_add_ratio" } } } };
  const { boosts, raised } = new Function("T", "Site", "window", `${body}; return { boosts, raised };`)(() => ({ model, data }), () => ({ iconKey: (name) => String(name).toLowerCase() }), window);
  const fire = { category: "Physical", element: "Fire" };
  const a = {
    entry: { skills: [{ skill_id: "1", combat: fire }, { skill_id: "2", combat: { category: "Magic", element: "Water" } }], ultimates: [{ ultimate_id: "9", combat: fire }] }, core: { id: "1" },
    modifiers: { pvp_taken_dmg_inc_rate_v: 0.95, taken_dmg_inc_rate_v: 0.24, taken_phy_dmg_inc_rate_v: 0.1, taken_ultimate_dmg_inc_rate_v: 0.15, dmg_fire_add_ratio: 0.1,
      pvp_taken_dmg_dec_rate_v: 0.9, crit_rate_v: 0.3, dmg_break_add_ratio: 0.1, bp_add_ratio: 0.1, "bp_add_ratio@3": 0.5, unknown: 4 },
  };
  assert.equal(raised(a, { id: "1", type: "skill", attack_type: 1, might: 30 }).might, 88);                 // 1.95 × 1.24 × 1.1 × 1.1
  assert.equal(raised(a, { id: "9", type: "ultimate", attack_type: 1, might: 170 }).might, 565);            // physical and Ultimate: one sum, 1.25
  assert.equal(raised(a, { id: "2", type: "skill", attack_type: 2, might: 100 }).might, 242);               // magical Water: only what counts for all
  assert.equal(raised(a, { id: "77", core: true, type: "skill", attack_type: 1, might: 30 }).might, 88, "the enhanced Core skill goes by the Core skill");
  assert.deepEqual([raised(a, { id: "1", type: "skill", attack_type: 1, might: 84, might_text: "84/105/126", break_percent: 20 })].map(({ might_text, break_percent }) => [might_text, break_percent])[0], ["246/307/369", 22]);
  const other = { id: "1", type: "skill", attack_type: 1, might: 30 };
  model.mode = "standard";
  assert.equal(raised(a, other), other, "only in Egg Heist");
  model.mode = "eggheist";
  assert.deepEqual(boosts({ ...a, isFixed: true }, other), []);
  assert.equal(raised({ ...a, modifiers: {} }, other), other);
});

test("two skill places: what is put at one, and what happens to the other", () => {
  const body = code["team-columns"].match(/ {2}function placeSkill\([\s\S]+?\n {2}\}\n/u)[0];
  const placeSkill = new Function(`${body}; return placeSkill;`)();
  const A = "1", B = "2", D = "4", CORE = "9";
  const check = (member, place, id, core, shown, saved, corePlace) => {
    const next = placeSkill(member, place, id, core);
    assert.deepEqual([0, 1].map((index) => (core && next.corePlace === index ? core : next.activeSkills[index])), shown);
    assert.deepEqual(next.activeSkills, saved, "both picks stay for views without places");
    assert.equal(next.corePlace, corePlace);
  };
  const equipped = { activeSkills: [A, B], corePlace: 1 };
  check(equipped, 0, B, CORE, [B, CORE], [B, A], 1);
  check(equipped, 0, CORE, CORE, [CORE, A], [B, A], 0);
  check(equipped, 1, A, CORE, [CORE, A], [B, A], 0);
  check(equipped, 1, D, CORE, [A, D], [A, D], -1);
  check({ activeSkills: [A, B], corePlace: -1 }, 1, CORE, CORE, [A, CORE], [A, B], 1);
  check({ activeSkills: [A, B], corePlace: -1 }, 0, B, CORE, [B, A], [B, A], -1);
  check({ activeSkills: ["", ""], corePlace: 1 }, 0, A, CORE, [A, CORE], [A, ""], 1);
  check({ activeSkills: [A, B], corePlace: 0 }, 1, "", CORE, [CORE, ""], [A, ""], 0);
  check({ activeSkills: [A, B] }, 0, B, "", [B, A], [B, A], undefined);
});

test("a teammate's item: once, not from the reserve, and only where all of them fight", () => {
  const [body] = code["team-columns"].match(/ {2}function fromTeammates\([\s\S]+?\n {2}\}\n/u);
  const gives = (items, { slot = 0, reserve = -1, main = false, duel = false } = {}) => {
    const window = { AniilogsDamage: { givenToActive: (_, item) => (item.ring ? [{ once: "70:atk", key: "atk", value: 2 }] : []) } };
    return new Function("T", "window", "member", "filled", "isReserve", "oneMain", "isDuel", `${body}; return fromTeammates;`)(
      () => ({ data: {}, heldItemOf: (own) => own.item }), window, (index) => ({ item: items[index] }), () => items.map((_, index) => index), (index) => index === reserve, () => main, () => duel)(slot).map(({ giver }) => giver);
  };
  const ring = { ring: true };
  assert.deepEqual(gives([null, ring, ring, null]), [1], "two of them count once");
  assert.deepEqual(gives([ring, ring]), [], "its own counts in its own build");
  assert.deepEqual([gives([null, ring], { reserve: 1 }), gives([ring, null], { slot: 1, reserve: 1 })], [[], [0]]);
  assert.deepEqual([gives([null, ring], { main: true }), gives([null, ring], { duel: true })], [[], []]);
});

test("the player's own Aniimo: each line has its Core skill, enhanced or not, and nothing where nobody has read it", () => {
  const [line] = code["team-picker"].match(/const core = fact\.core && build\.core_up[^\n]+/u);
  const of = (build, core = { name: "Core" }) => new Function("build", "fact", "C", "T", `${line} return core;`)(build, { core },
    { coreNow: (a) => ({ skill: a.core, enhanced: a.member.coreUpgraded }) }, () => ({ data: { forms: {} } }));
  assert.deepEqual([of({ core_up: true }).enhanced, of({ core_up: false }).enhanced], [true, false]);
  assert.deepEqual([of({}), of({ core_up: true }, null)], [false, null]);
});
