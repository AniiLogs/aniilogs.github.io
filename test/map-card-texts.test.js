// What a map pin's card says, in the visitor's language: dates of events, choices, and the site's sentences around
// the game's names (made-up names here); and the card's use of the game's text ids.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\r\n/gu, "\n");
const source = read("../public/explorer/localization.js");
const app = read("../public/explorer/app.js");
const catalogue = (locale) => JSON.parse(read(`../public/i18n/${locale}/explorer.json`));
const LOCALES = ["de-DE", "es-ES", "fr-FR", "id-ID", "ja", "ko", "pt-PT", "ru-RU", "th-TH", "vi-VN", "zh-CN", "zh-TW"];

async function translator(locale, display = {}) {
  const window = {
    location: { href: "https://site.test/explorer/", search: "" }, localStorage: { getItem: () => null }, addEventListener() {}, dispatchEvent() {},
    ANIILOGS_CONFIG: { contentBaseUrl: "https://content.test" },
  };
  const document = {
    currentScript: { dataset: { i18nAreas: "explorer", gameText: "true" }, src: "https://site.test/explorer/localization.js" },
    documentElement: {}, readyState: "complete", querySelectorAll: () => [],
  };
  const fetch = async (url) => {
    const [, language, area] = new URL(url).pathname.match(/^\/i18n\/([\w-]+)\/([\w-]+)\.json$/u) || [];
    if (language && area !== "explorer") return { ok: false, status: 404 };
    return { ok: true, status: 200, json: async () => (language ? catalogue(language) : { locale, texts: {}, display, templates: {} }) };
  };
  vm.runInNewContext(source, { window, document, fetch, URL, Intl, console, localStorage: window.localStorage, navigator: { language: "en" }, CustomEvent: class {} });
  await window.AniipediaI18n.load(locale);
  return window.AniipediaI18n.translate;
}

const plain = (text) => text.replace(/[\u00a0\u2009\u202f]/gu, " ");

test("a date by itself is written as the language writes it, with the server's time or UTC named", async () => {
  const german = await translator("de-DE");
  assert.equal(plain(german("10 Dec 2026")), "10. Dez. 2026");
  assert.equal(plain(german("18 Dec 2026 10:00 server time")), "18. Dez. 2026, 10:00 Serverzeit");
  assert.equal(plain(german("20 Jan 2027 23:59 UTC")), "20. Jan. 2027, 23:59 UTC");
  assert.match(plain(german("21–28 Dec 2026")), /^21\.\s?–\s?28\. Dez\. 2026$/u);
  assert.match(plain(german("28 Dec 2026 – 4 Jan 2027")), /^28\. Dez\. 2026\s?–\s?4\. Jan\. 2027$/u);
  // the last day differs by server
  assert.match(plain(german("22 to 29/30 Nov 2026")), /^22\.\s?–\s?29\/30\. Nov\. 2026$/u);
  const chinese = await translator("zh-CN");
  assert.equal(chinese("27 Sep to 4/5 Oct 2026"), "2026年9月27日–2026年10月4/5日");
  // no date, or more than one: left alone
  for (const text of ["10 Dec", "Dec 2026", "10 Days 2026", "10 Dec 2026 and later"]) assert.equal(german(text), text);
  const english = await translator("en");
  assert.equal(english("21–28 Dec 2026"), "21–28 Dec 2026");
});

test("an event's time on a card has no English left in any language", async () => {
  const names = { "Glow Fair": "ÄÄÄ", "Glow Fair: Night Market": "ÖÖÖ" };
  const sentences = [
    "Limited time: Glow Fair, from 18 Dec 2026 10:00 server time to 20 Jan 2027 23:59 UTC",
    "Limited time: from 25 Dec 2026 04:00 server time to 1 Jan 2027 03:59 server time",
    "Limited time: Glow Fair, from 25 Sep 2026 04:00 server time to 9 Oct 2026 03:59 server time; then Glow Fair, from 6 Nov 2026 04:00 server time to 20 Nov 2026 03:59 server time",
    "Limited time: Glow Fair, 28 Dec 2026 – 4 Jan 2027; then Glow Fair: Night Market, 11–18 Jan 2027 (each from 04:00 server time)",
    "Limited time: Glow Fair, 11–14 Dec 2026 (from 04:00 server time)",
    "Limited time: Glow Fair, 22 to 29/30 Nov 2026; Glow Fair: Night Market, 29 Nov to 6/7 Dec 2026 (end depends on server)",
    "Glow Fair, limited time: 29 Oct to 1/2 Nov 2026 (end depends on server)",
    "Limited time: Glow Fair week 14–21 Dec 2026; then Glow Fair week 11–18 Jan 2027 (each from 04:00 server time)",
    "Limited time: Glow Fair. This one opens 3 Jan 2027 04:00 server time; the event ends 20 Jan 2027 23:59 UTC",
    "Glow Fair: Night Market, since 10 Dec 2026 (weekly commissions)",
    "Each day from 24 Dec 2026 to 2 Jan 2027, starting 18:00 server time",
  ];
  for (const locale of LOCALES) {
    const translate = await translator(locale, names);
    for (const sentence of sentences) {
      const said = translate(sentence);
      assert.doesNotMatch(said, /Limited|time|server time|\bfrom\b|\bthen\b|\beach\b|since|opens|Glow|Market|\{/u, `${locale}: ${said}`);
      if (sentence.includes("Glow Fair")) assert.match(said, /ÄÄÄ|ÖÖÖ/u, `${locale}: ${said}`);
    }
  }
});

test("a choice or a row of names is translated when every name is known, and joined as the language does", async () => {
  const translate = await translator("de-DE", { Sun: "Sonne", Storm: "Sturm", Snowfall: "Schneefall" });
  assert.equal(translate("Sun or Storm"), "Sonne oder Sturm");
  assert.equal(translate("Sun or Storm or Snowfall"), "Sonne, Sturm oder Schneefall");
  assert.equal(translate("Sun, Storm, Snowfall"), "Sonne, Sturm, Schneefall");
  assert.equal(translate("Sun / Storm"), "Sonne / Sturm");
  assert.equal(translate("Sun or never seen before"), "Sun or never seen before");
});

test("the card's sentences keep the game's name inside them whole", async () => {
  const translate = await translator("de-DE", { "Go to the Hall.": "Geh zur Halle.", "Way to the Tower": "Weg zum Turm", "Lamp Path": "Lampenpfad", Shield: "Schild" });
  assert.equal(translate("Quest step: Go to the Hall."), "Missionsschritt: Geh zur Halle.");
  assert.equal(translate("Reward Amber: Way to the Tower"), "Belohnungsbernstein: Weg zum Turm");
  assert.equal(translate("Lamp Path (60 m away)"), "Lampenpfad (60 m entfernt)");
  assert.equal(translate("Lv 65 · unlocks after finishing quest \"Lamp Path\""), "Lv 65 · nach Abschluss der Mission „Lampenpfad“");
  assert.equal(translate("1× Shield (80%)"), "1× Schild (80%)");
  assert.equal(translate("Rewards at star title 10"), "Belohnungen bei Titel-Level 10");
});

test("a stage's place in its row is translated, a name with \"of\" in it is left alone", async () => {
  const translate = await translator("de-DE");
  assert.equal(translate("3 of 5"), "3 von 5");
  assert.equal(translate("Book of Light"), "Book of Light");
  assert.equal(translate("Sea of Flowers (169 metres on)"), "Sea of Flowers (169 metres on)");
});

function appFunction(name) {
  const found = new RegExp(`\\nfunction ${name}\\([^\\n]*\\) \\{\\n[\\s\\S]*?\\n\\}`, "u").exec(app);
  assert.ok(found, `app.js has ${name}`);
  return found[0];
}

test("a pin has its own name's text id, or its list entry's when both are named alike", () => {
  const context = vm.createContext({ state: { data: { itemsById: new Map([["egg", { display_name: "Big Egg", display_name_uid: "7" }]]) } } });
  vm.runInContext(`${appFunction("spawnNameUid")}; globalThis.uid = spawnNameUid;`, context);
  assert.equal(context.uid({ item_id: "egg", display_name: "Big Egg" }), "7");
  assert.equal(context.uid({ item_id: "egg", display_name: "Big Egg", display_name_uid: 9 }), "9");
  assert.equal(context.uid({ item_id: "egg", display_name: "Another" }), "");
  assert.equal(context.uid({ item_id: "none", display_name: "Big Egg" }), "");
});

test("the card shows the game's own words by their id, and a Lumin find's guide under them", () => {
  const card = appFunction("renderSelectionDetail");
  assert.match(card, /description\.dataset\.textId = described\.description_uid/u);
  assert.match(card, /strong\.dataset\.textId = nameUid/u);
  assert.match(card, /detail\.append\(title, description, \.\.\.\(guide\.textContent \? \[guide\] : \[\]\), grid\)/u);
});

test("place names without an outline are on the map also when the area borders are off", () => {
  const draw = appFunction("renderAreaBorders");
  assert.match(draw, /filter\(\(area\) => outlined \|\| !area\.points\?\.length\)/u);
});
