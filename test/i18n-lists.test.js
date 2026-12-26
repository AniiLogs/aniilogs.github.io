// The page's own translator on lists of names: what a chest holds, the forms of a family, the Aniimo at a place.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../public/explorer/localization.js", import.meta.url), "utf8");
const catalogue = (locale) => JSON.parse(readFileSync(new URL(`../public/i18n/${locale}/explorer.json`, import.meta.url), "utf8"));

// localization.js as a page loads it, with the site's own explorer texts and a few made-up names in place of the game's
async function translator(locale, display, sameInBoth = [], beforeGameText = null) {
  const window = {
    location: { href: "https://site.test/explorer/", search: "" }, localStorage: { getItem: () => null }, addEventListener() {}, dispatchEvent() {},
    ANIILOGS_CONFIG: { contentBaseUrl: "https://content.test" },
  };
  const document = {
    currentScript: { dataset: { i18nAreas: "explorer", gameText: "true" }, src: "https://site.test/explorer/localization.js" },
    documentElement: {}, readyState: "complete", querySelectorAll: () => [],
  };
  const texts = Object.fromEntries([...Object.values(display), ...sameInBoth].map((name, index) => [String(index + 1), name]));
  const fetch = async (url) => {
    const [, language, area] = new URL(url).pathname.match(/^\/i18n\/([\w-]+)\/([\w-]+)\.json$/u) || [];
    if (language && area !== "explorer") return { ok: false, status: 404 };
    if (!language && beforeGameText) await beforeGameText(window.AniipediaI18n.translate);
    return { ok: true, status: 200, json: async () => (language ? catalogue(language) : { locale, texts, display, templates: {} }) };
  };
  vm.runInNewContext(source, { window, document, fetch, URL, Intl, console, localStorage: window.localStorage, navigator: { language: "en" }, CustomEvent: class {} });
  await window.AniipediaI18n.load(locale);
  return window.AniipediaI18n.translate;
}

const german = {
  Glow: "Glanz", "Plank": "Brett", "Sharp Tooth": "Scharfer Zahn", "Soft Wool": "Weiche Wolle", "Basic Form": "Standardform", "Rain Form": "Regenform",
  Humbee: "Summel", Wind: "Wind",
};

test("contents: every item by itself, also beside a name that is the same in the language or not known", async () => {
  const translate = await translator("de-DE", german, ["Pod"]);
  assert.equal(translate("9× Plank, 1× Pod"), "9× Brett, 1× Pod");
  assert.equal(translate("1× Pod, 10,000× Glow, 2× Never Seen"), "1× Pod, 10.000× Glanz, 2× Never Seen");
  assert.equal(translate("1× Pod, 2× Never Seen"), "1× Pod, 2× Never Seen");
  assert.equal(translate("3× Plank"), "3× Brett");
  // a pick out of several, after the certain items
  assert.equal(translate("10× Glow, 2× Pod, 1× random of 2: Sharp Tooth, Soft Wool"), "10× Glanz, 2× Pod, 1× zufällig aus 2: Scharfer Zahn, Weiche Wolle");
  assert.equal(translate("Box: 3× Plank, 1× Pod; Crate: 2× Glow"), "Box: 3× Brett, 1× Pod; Crate: 2× Glanz");
});

test("a count is written as the language writes numbers", async () => {
  const german = await translator("de-DE", { Glow: "Glanz" }, ["Credits"]);
  assert.equal(german("15,000× Credits, 1,000× Glow, 999× Glow"), "15.000× Credits, 1.000× Glanz, 999× Glanz");
  assert.equal(german("Glow ×1,234,567"), "Glanz ×1.234.567");
  // all the numbers of a list, or none
  assert.equal(german("Unknown Ore ×5,000, Unknown Gem ×1,000"), "Unknown Ore ×5.000, Unknown Gem ×1.000");
  const english = await translator("en", {});
  assert.equal(english("15,000× Credits, 1,000× Glow"), "15,000× Credits, 1,000× Glow");
});

test("a list asked for before the game's names are here is whole once they are", async () => {
  let early;
  const translate = await translator("de-DE", german, ["Nimb"], async (now) => {
    for (let wait = 0; wait < 50 && now("Weather") === "Weather"; wait += 1) await new Promise((done) => setTimeout(done, 1));
    early = now("Nimb, Weather");
  });
  assert.equal(early, "Nimb, Weather");
  assert.equal(translate("Nimb, Weather"), "Nimb, Wetter");
});

test("contents in Chinese and Japanese: their own comma", async () => {
  const translate = await translator("ja", { Glow: "光", Plank: "木材", "Sharp Tooth": "牙", "Soft Wool": "羊毛" });
  assert.equal(translate("10,000× Glow, 5× Plank, 1× random of 2: Sharp Tooth, Soft Wool"), "10,000× 光、5× 木材、1× 2種類からランダム: 牙、羊毛");
  assert.equal(translate("1× Never Seen, 2× Nor This"), "1× Never Seen, 2× Nor This");
});

test("names with their forms: every name and every form", async () => {
  const translate = await translator("de-DE", german, ["Nimb"]);
  assert.equal(translate("Nimb (Basic Form), Humbee (Basic Form), Humbee (Rain Form)"), "Nimb (Standardform), Summel (Standardform), Summel (Regenform)");
  assert.equal(translate("Humbee (Rain Form)"), "Summel (Regenform)");
});

test("plain names: only when each is known, by its translation or as the same name in both languages", async () => {
  const translate = await translator("de-DE", german, ["Nimb"]);
  assert.equal(translate("Nimb, Humbee"), "Nimb, Summel");
  assert.equal(translate("Humbee, Glow"), "Summel, Glanz");
  // words that are no list of the game's names stay whole, never half translated
  assert.equal(translate("Humbee, come here"), "Humbee, come here");
  assert.equal(translate(", Glow"), ", Glow");
});
