// Texts of the Aniilog page that stayed English in every other language: several names in one piece of text, which the
// translator can't take apart, and sentences without a translation. And no broken-picture sign for an item without a picture.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFileSync(new URL(`../public/${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const app = read("explorer/app.js");

function functionSource(name) {
  const start = app.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} is in app.js`);
  return app.slice(start, app.indexOf("\n}\n", start) + 3);
}

test("stat gains, held item stats, research points and presets are written piece by piece", () => {
  assert.match(app, /afpPieces\(statGains\.map\(\(gain\) => \[aniilogStatLabel\(gain\.label\), /u);
  assert.match(functionSource("renderAfpHeldItems"), /afpPieces\(stats\)/u);
  assert.match(functionSource("renderAfpResearchTab"), /row\.append\("Research points per level", ": ", afpPieces\(/u);
  assert.doesNotMatch(functionSource("renderAfpBuildTab"), /preset\.allocation\]\.filter\(Boolean\)\.join/u);
});

test("where to find it, what unlocks a skill and the tooltips are translated text by text", () => {
  assert.match(functionSource("renderResearchGuide"), /row\.append\(afpPieces\(\[/u);
  assert.match(app, /requirementText\.append\(displayed\.unlock_forms\.length > 1 \? "Catch any one of these to unlock" : "Unlock by obtaining", ": "\);/u);
  assert.match(app, /index \? \[" ", "or", " "\] : \[\]/u);
  assert.match(app, /curveCell\.title = afpTranslated\(/u);
  assert.match(app, /badge\.title = afpTranslated\(/u);
  const context = { window: { AniipediaI18n: { translate: (text) => ({ Yes: "Ja", No: "Nein" })[text] || text } } };
  vm.runInNewContext(`${functionSource("afpTranslated")}\nthis.join = afpTranslated;`, context);
  assert.equal(context.join(["Yes", "", "No", "7"], " · "), "Ja · Nein · 7");
});

test("a role has the game's own name in the site's language", () => {
  const context = { window: { AniipediaI18n: { locale: "ko" } }, state: { aniilogData: { role_explanations: { HEAL: { label: "Heal", labels: { ko: "힐러" } } } } }, AFP_ROLE_KEYS: { HEALER: "HEAL" } };
  vm.runInNewContext(`${functionSource("afpRoleExplanation")}\n${functionSource("afpRoleName")}\nthis.name = afpRoleName;`, context);
  assert.equal(context.name({ role: "HEALER" }), "힐러");
  context.window.AniipediaI18n.locale = "en";
  assert.equal(context.name({ role: "HEALER" }), "Heal");
  assert.equal(context.name({ role: "SOMETHING" }), "SOMETHING");
});

test("every warning about a support skill's description is a text of the site", () => {
  const texts = new Set(Object.values(JSON.parse(read("i18n/en/explorer.json"))));
  for (const skill of JSON.parse(read("explorer/support-skills.json")).skills) if (skill.misleading) assert.ok(texts.has(skill.misleading), skill.misleading);
});

test("a stat gain has the name of the Stats panel", () => {
  const context = {};
  vm.runInNewContext(`const ANIILOG_STAT_CONFIG = [{ sourceLabel: "Attack", label: "ATK" }];\n${functionSource("aniilogStatLabel")}\nthis.label = aniilogStatLabel;`, context);
  assert.equal(context.label("Attack"), "ATK");
  assert.equal(context.label("Something new"), "Something new");
});

test("an item without a picture gets no text to draw a broken picture for", () => {
  const icon = {};
  const context = { document: { createElement: () => ({ append() {} }) }, makeIcon: () => icon };
  vm.runInNewContext(`${functionSource("createProgressionMaterialChip")}\nthis.chip = createProgressionMaterialChip;`, context);
  context.chip({ name: "Stone" }, 1);
  assert.equal(icon.alt, undefined);
  context.chip({ name: "Stone", icon: "stone.png" }, 1);
  assert.equal(icon.alt, "Stone icon");
  assert.match(app, /if \(milestone\.bonus\.item\.icon\) bonusIcon\.alt/u);
  assert.match(app, /if \(material\.icon\) icon\.alt = /u);
  assert.match(functionSource("renderBossRewardTier"), /icon\.alt = "";/u); // the name stands beside it
});

test("an evolution stone names what can stand in for it, and other items stay one line", () => {
  const context = {};
  vm.runInNewContext(`${functionSource("afpRequirementLines")}\nthis.lines = afpRequirementLines;`, context);
  const lines = context.lines({ level: 29, items: [{ name: "Night Stone", amount: 1, alternative: { name: "Flux Crystal", amount: 1 } }, { name: "Light Stone" }] });
  assert.equal(JSON.stringify(lines), JSON.stringify(["Level 29", { text: "Night Stone ×1", alternative: "Flux Crystal ×1" }, "Light Stone ×1"]));
});

test("a boss is found on the map by its own pin, and its species' forms all show it", () => {
  assert.match(functionSource("applyBossLocate"), /candidate\.item_id === boss\?\.item_id\)/u);
  assert.match(app, /state\.aniilogData\?\.boss_variants\?\.\[entry\.base_id\]/u);
});

test("the search and the Mobility skill filter know every form's field abilities", () => {
  const context = {};
  vm.runInNewContext(`${functionSource("afpExploreAbilities")}\nthis.all = afpExploreAbilities;`, context);
  assert.equal(context.all({ explore_abilities: [{ name: "Waterfall Climb" }, { name: "Take Off" }] }).length, 2);
  assert.equal(context.all({}).length, 0);
  assert.match(app, /catalogAbilitySearchTerms\(afpExploreAbilities\(entry \|\| \{\}\)\)/u);
});

test("every language has the texts", () => {
  const ids = ["research_points_per_level", "only_helps_your_own_whatever", "for_each_count_stat_grants",
    "legendary_starter", "enters_hustle_state_increasing_movement_speed", "rare_trait", "unlock_with_the_quest",
    "also_lives_here_without_a_pin", "what_you_can_claim_after_a_win", "your_title", "research_points_for_the_first_catch", "all_forms_together"];
  const english = JSON.parse(read("i18n/en/explorer.json"));
  for (const language of readdirSync(new URL("../public/i18n/", import.meta.url))) {
    const texts = JSON.parse(read(`i18n/${language}/explorer.json`));
    for (const id of ids) {
      assert.ok(texts[`explorer.${id}`], `${language}: ${id}`);
      if (language !== "en") assert.notEqual(texts[`explorer.${id}`], english[`explorer.${id}`], `${language}: ${id}`);
    }
    assert.ok(JSON.parse(read(`i18n/${language}/team.json`))["team.takes_normal"], language);
  }
});

test("a skill's Might and EP are written as on the game's skill card", () => {
  const units = app.slice(app.indexOf("const ABILITY_NUMBER_UNITS"), app.indexOf("function abilityNumberText("));
  const context = { window: { AniipediaI18n: { locale: "en", t: (id) => ({ "team.unit_segment": "Abschnitt", "team.unit_second": "s" })[id] || id } } };
  vm.runInNewContext(`${units}\n${functionSource("abilityNumberText")}\nthis.text = abilityNumberText;`, context);
  assert.equal(context.text("40/{SECOND}"), "40/s");
  assert.equal(context.text("10+10/{PETSKILL_POWER_UNIT}"), "10+10/Segment");
  assert.equal(context.text("84/105/126"), "84/105/126");
  context.window.AniipediaI18n.locale = "de-DE";
  assert.equal(context.text("12/{PETSKILL_POWER_UNIT}"), "12/Abschnitt");
});

test("the evolution stage filter has the game's four stages, and an entry goes by its own", () => {
  const stages = app.slice(app.indexOf("const ANIILOG_EVOLUTION_STAGES"), app.indexOf("]);", app.indexOf("const ANIILOG_EVOLUTION_STAGES")) + 3);
  const context = { normalizeFilterKey: (text) => String(text).toLowerCase() };
  vm.runInNewContext(`${stages}\n${functionSource("aniilogEvolutionStage")}\nthis.stages = ANIILOG_EVOLUTION_STAGES; this.stage = aniilogEvolutionStage;`, context);
  assert.deepEqual([...context.stages].map((stage) => stage.label), ["Lumin Stage", "Gamma Stage", "Nova Stage", "Legendary"]);
  assert.equal(context.stage({ evolution_stage: { id: "legendary", label: "Legendary" }, evolution: { from: [], to: [] } }).id, "legendary");
});

function translator(texts, display = {}, locale = "de-DE") {
  const code = read("explorer/localization.js");
  const from = (start, end) => code.slice(code.indexOf(start), code.indexOf(end));
  const context = {};
  vm.runInNewContext(`let activeLocale = ${JSON.stringify(locale)}; const payload = ${JSON.stringify({ texts })}; const display = ${JSON.stringify(display)};
    const translate = (text) => display[text] || text;
    ${from("  function bothForms(", "  // ------------------------------------------------------------------ the page")}
    this.byId = gameTextById; this.uid = translateUid;`, context);
  return context;
}

test("two texts with the same English are told apart by the game's text id", () => {
  const { byId, uid } = translator({ 1: "Meteoritenhagel", 2: "<style=Hint>Meteor</style> <Titel>\\nzwei", 3: "Zieht {0} ab", 4: "{playerGender, select, female{Maestra} other{Maestro}}" }, { "Meteor Shower": "Sternschnuppen" });
  assert.equal(byId("1"), "Meteoritenhagel");
  assert.equal(byId("2"), "Meteor <Titel> zwei", "tags go, a title in angle brackets stays");
  assert.equal(byId("3"), "", "a text the game fills in goes by its English");
  assert.equal(byId("4"), "Maestro / Maestra");
  assert.equal(byId(undefined), "");
  assert.equal(uid("4", "Maestro"), "Maestro / Maestra");
  assert.equal(uid("9", "Meteor Shower"), "Sternschnuppen");
});
