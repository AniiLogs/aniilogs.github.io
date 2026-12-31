import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

// localization.js remembers what each text became (a search asks for the same thousands of texts at every key):
// the answers stay the same, and are forgotten when texts are added.
const source = readFileSync(new URL("../public/explorer/localization.js", import.meta.url), "utf8");
const CATALOGUES = {
  en: { common: { "common.chest": "Basic chest", "common.runs": "{n, plural, one {# run} other {# runs}}" }, late: { "late.word": "Later word" } },
  "de-DE": { common: { "common.chest": "Einfache Truhe", "common.runs": "{n, plural, one {# Lauf} other {# Läufe}}" }, late: { "late.word": "Späteres Wort" } },
};

async function translator(locale, catalogue) {
  const element = { dataset: {}, lang: "", querySelectorAll: () => [], querySelector: () => null, childNodes: [], nodeType: 0 };
  const document = { currentScript: { dataset: {}, src: "https://site.test/explorer/localization.js" }, documentElement: element, body: element,
    readyState: "complete", querySelectorAll: () => [], querySelector: () => null, addEventListener() {}, createTreeWalker: () => ({ nextNode: () => null }) };
  const window = { location: { href: "https://site.test/explorer/", search: "" }, localStorage: { getItem: () => null }, addEventListener() {}, dispatchEvent() {} };
  const context = vm.createContext({ window, document, URL, Intl, console, navigator: { language: "de" }, localStorage: window.localStorage,
    Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 }, NodeFilter: {}, Element: class {}, CustomEvent: class {}, DocumentFragment: class {}, Document: class {},
    fetch: async (url) => {
      const [, language, area] = /\/i18n\/([^/]+)\/([^/.]+)\.json/u.exec(String(url));
      return { ok: true, json: async () => catalogue(language, area) };
    } });
  vm.runInContext(source, context);
  await window.AniipediaI18n.load(locale, { gameText: false });
  return window.AniipediaI18n;
}

const german = () => translator("de-DE", (language, area) => CATALOGUES[language]?.[area] || {});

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

test("the run viewer's words, and whose number a trophy is, come out whole in every language", async () => {
  const lists = new URL("../public/i18n/", import.meta.url);
  const list = (language, area) => JSON.parse(readFileSync(new URL(`${language}/${area}.json`, lists), "utf8"));
  const note = "Battle Data shows the whole party: this trophy is ";
  for (const language of readdirSync(lists).filter((name) => /^[a-z]{2}(-[A-Z]{2})?$/u.test(name) && name !== "en")) {
    const i18n = await translator(language, list);
    await i18n.useAreas(["home", "runs", "names"]);                            // the lists the home page loads
    const named = i18n.translate(`${note}Two Words's Avg DPS, 9,032.`);
    assert.ok(named.includes("Two Words") && named.includes(i18n.translate("Avg DPS")) && named.includes("9,032"), `${language}: ${named}`);
    for (const text of [named, i18n.translate(`${note}this player's Avg DPS, 9,032.`)]) assert.doesNotMatch(text, /'s |this|player|party/u, `${language}: ${text}`);
    assert.doesNotMatch(i18n.translate("1 star"), /star/u, language);
    // one second in one window: a fight's time and a boss's
    assert.equal(`≈ ${i18n.translate("141 s")}`, i18n.translate("≈ 141 s"), language);
    assert.equal(list(language, "runs")["runs.damage_taken"], list(language, "home")["home.damage_taken"], language);
  }
});

test("rows of the map's data that look like a pattern (\"{label} map\", \"On {source}\") come out whole in every language", async () => {
  const lists = new URL("../public/i18n/", import.meta.url);
  const list = (language, area) => JSON.parse(readFileSync(new URL(`${language}/${area}.json`, lists), "utf8"));
  const rows = ["On the game's map", "In-game map", "Not shown: dig spots have no map mark, so mark them here.",
    "Not shown: the game marks these places but keeps them off its map, so mark them here.", "Not shown: the Journal's pages have no map mark, so mark them here.",
    "Not shown; find it at this spot", "Mounds of earth with a reward chest buried inside. The game's map doesn't show them.",
    "From a quest: this is where it begins or is done", "A Tide Pearl: the tide recedes sooner", "2 (first fight + re-challenge)", "Stage 3 cleared"];
  const languages = readdirSync(lists).filter((name) => /^[a-z]{2}(-[A-Z]{2})?$/u.test(name) && name !== "en");
  assert.equal(languages.length, 12);
  for (const language of languages) {
    const i18n = await translator(language, list);
    await i18n.useAreas(["explorer", "team", "lumin", "guides", "runs"]);       // the lists the map's page loads
    for (const row of rows) {
      const shown = i18n.translate(row);
      assert.notEqual(shown, row, `${language}: ${row}`);
      assert.doesNotMatch(shown, /\b(?:the|game's|first|fight|cleared|this|where|sooner|In-game)\b/u, `${language}: ${row}`);
    }
  }
});
