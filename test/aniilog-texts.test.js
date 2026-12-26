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
  assert.match(app, /if \(drop\.icon\) icon\.alt = /u);
});

test("every language has the texts", () => {
  const ids = ["research_points_per_level", "focuses_on_quickly_reducing_the_target", "provides_allies_with_various_damage_buffs", "increases_the_team_s_regen_rate",
    "excels_at_restoring_hp_for_the", "legendary_starter", "enters_hustle_state_increasing_movement_speed"];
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
