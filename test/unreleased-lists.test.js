// Developer Mode's unreleased Aniimo: two without a name are two cards of the list, and their Form menus list them.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const read = async (name) => (await readFile(new URL(`../public/explorer/${name}`, import.meta.url), "utf8")).replaceAll("\r\n", "\n");
const app = await read("app.js");
const context = vm.createContext({ window: { matchMedia: () => ({ matches: false, addEventListener() {} }) }, document: { addEventListener() {} } });
vm.runInContext(await read("aniilog-parts.js"), context);
const cards = (entries) => Array.from(context.window.AniilogsParts.cardsOf(entries), (card) => Array.from(card.own, (entry) => entry.name).join("+"));

test("unnamed Aniimo keep the brackets that tell them apart", () => {
  assert.deepEqual(cards([{ name: "Unnamed (Sample one)", availability: "unverified" }, { name: "Unnamed (Sample two)", availability: "unverified" }]), ["Unnamed (Sample one)", "Unnamed (Sample two)"]);
});

test("a named Aniimo's forms share one card; its season's form has one of its own, with every form on both", () => {
  const forms = [
    { name: "Sample", base_id: "7", aniilog_number: "#007", form_label: "Snowfield Form" },
    { name: "Sample", base_id: "7", aniilog_number: "#007", form_label: "Basic Form" },
    { name: "Sample", base_id: "7", aniilog_number: "S1", form_label: "Prismana Form" },
  ];
  assert.deepEqual(cards(forms), ["Sample+Sample", "Sample"]);
  const [first, season] = context.window.AniilogsParts.cardsOf(forms);
  assert.equal(first.face.form_label, "Basic Form");                    // the basic form is its face
  assert.equal(season.face.form_label, "Prismana Form");
  assert.deepEqual([first.forms.length, season.forms.length], [3, 3]);
});

test("the Form menus list the forms the open list shows, Developer Mode's included", () => {
  assert.match(app, /const variants = aniilogFormsOf\(selected\)\n/u);
  assert.match(app, /return allCatalogEntriesForView\("aniilog"\)\.filter\(\(candidate\) => aniilogFamily\(candidate\) === family\);/u);
});
