import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

// localization.js remembers what each text became (a search asks for the same thousands of texts at every key):
// the answers stay the same, and are forgotten when texts are added.
const source = readFileSync(new URL("../public/explorer/localization.js", import.meta.url), "utf8");
const CATALOGUES = {
  en: { common: { "common.chest": "Basic chest", "common.runs": "{n, plural, one {# run} other {# runs}}" }, late: { "late.word": "Later word" } },
  "de-DE": { common: { "common.chest": "Einfache Truhe", "common.runs": "{n, plural, one {# Lauf} other {# Läufe}}" }, late: { "late.word": "Späteres Wort" } },
};

async function german() {
  const element = { dataset: {}, lang: "", querySelectorAll: () => [], querySelector: () => null, childNodes: [], nodeType: 0 };
  const document = { currentScript: { dataset: {}, src: "https://site.test/explorer/localization.js" }, documentElement: element, body: element,
    readyState: "complete", querySelectorAll: () => [], querySelector: () => null, addEventListener() {}, createTreeWalker: () => ({ nextNode: () => null }) };
  const window = { location: { href: "https://site.test/explorer/", search: "" }, localStorage: { getItem: () => null }, addEventListener() {}, dispatchEvent() {} };
  const context = vm.createContext({ window, document, URL, Intl, console, navigator: { language: "de" }, localStorage: window.localStorage,
    Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 }, NodeFilter: {}, Element: class {}, CustomEvent: class {}, DocumentFragment: class {}, Document: class {},
    fetch: async (url) => {
      const [, language, area] = /\/i18n\/([^/]+)\/([^/.]+)\.json/u.exec(String(url));
      return { ok: true, json: async () => CATALOGUES[language]?.[area] || {} };
    } });
  vm.runInContext(source, context);
  await window.AniipediaI18n.load("de-DE", { gameText: false });
  return window.AniipediaI18n;
}

test("a text asked for twice has the same answer, also inside another text", async () => {
  const i18n = await german();
  for (const [english, expected] of [["Basic chest", "Einfache Truhe"], ["1 run", "1 Lauf"], ["12 runs", "12 Läufe"], ["Basic chest · 3 runs", "Einfache Truhe · 3 Läufe"], ["Nobody knows this", "Nobody knows this"]]) {
    assert.equal(i18n.translate(english), expected);
    assert.equal(i18n.translate(english), expected);
  }
  assert.equal(i18n.searchAlias("Basic chest"), "Basic chest Einfache Truhe");
});

test("texts added later replace what was remembered without them", async () => {
  const i18n = await german();
  assert.equal(i18n.translate("Later word"), "Later word");
  await i18n.useAreas(["late"]);
  assert.equal(i18n.translate("Later word"), "Späteres Wort");
  assert.equal(i18n.translate("Name of the week"), "Name of the week");
  i18n.registerDisplay({ "de-DE": { "Name of the week": "Name der Woche" } });
  assert.equal(i18n.translate("Name of the week"), "Name der Woche");
});
