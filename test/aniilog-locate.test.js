// The Aniilog's Locate on Map finds a species whose only pin is its Alpha or Omega, and a form with two exploration
// abilities shows both. The pins and entries here are made up.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const app = readFileSync(new URL("../public/explorer/app.js", import.meta.url), "utf8").replaceAll("\r\n", "\n");

function functionSource(name) {
  const start = app.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} is in app.js`);
  return app.slice(start, app.indexOf("\n}\n", start) + 3);
}

const names = ["aniilogFormKey", "aniilogItemMatches", "aniilogLocateItems", "afpExploreAbilities"];
const context = {};
vm.runInNewContext(`${names.map(functionSource).join("\n")}\n${names.map((name) => `this.${name} = ${name};`).join("")}`, context);

const pin = (id, form, aniimo = "1") => ({ item_id: id, is_aniimo: true, aniimo_id: aniimo, form_key: form });
const ids = (items) => Array.from(items, (item) => item.item_id);

test("Locate on Map falls back to the Alpha and Omega for the Basic Form only", () => {
  const items = [pin("omega", "omega"), pin("alpha", "alpha"), pin("wild", "basic"), pin("coast", "coastal"), pin("other", "alpha", "2")];
  assert.deepEqual(ids(context.aniilogLocateItems(items, { base_id: "1", form_key: "basic" })), ["wild", "alpha", "omega"]);
  assert.deepEqual(ids(context.aniilogLocateItems(items.slice(0, 2), { base_id: "1", form_key: "basic" })), ["alpha", "omega"]);
  assert.deepEqual(ids(context.aniilogLocateItems(items, { base_id: "1", form_key: "coastal" })), ["coast"]);
  assert.deepEqual(ids(context.aniilogLocateItems(items, { base_id: "3", form_key: "basic" })), []);
  assert.match(functionSource("applyAniilogLocate"), /aniilogLocateItems\(activeMapItems\(\), entry\)/u);
});

test("every exploration ability of a form is listed", () => {
  const shown = (entry) => Array.from(context.afpExploreAbilities(entry), (ability) => ability.name);
  assert.deepEqual(shown({ explore_ability: { name: "One" } }), ["One"]);
  assert.deepEqual(shown({ explore_ability: { name: "One" }, explore_abilities: [{ name: "One" }, { name: "Two" }] }), ["One", "Two"]);
  assert.deepEqual(shown({}), []);
});
