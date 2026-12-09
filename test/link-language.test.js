// Link cards in the reader's language (src/link-language.js): ?lang=, the cards' own words, the game's text index.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { CARD_TEXTS, createLinkTexts, gameTextIndex, gameTextKey, LINK_LANGUAGES, linkLanguage, renderCardText } from "../src/link-language.js";

const catalogue = (language, area) => JSON.parse(readFileSync(new URL(`../public/i18n/${language}/${area}.json`, import.meta.url), "utf8"));

test("?lang=: the site's 13 codes in any letter case, a bare language finds its code, anything else is English", () => {
  assert.deepEqual(Object.keys(LINK_LANGUAGES).sort(), ["de-DE", "en", "es-ES", "fr-FR", "id-ID", "ja", "ko", "pt-PT", "ru-RU", "th-TH", "vi-VN", "zh-CN", "zh-TW"]);
  assert.equal(linkLanguage("de-DE"), "de-DE");
  assert.equal(linkLanguage("DE-de"), "de-DE");
  assert.equal(linkLanguage("de"), "de-DE");
  assert.equal(linkLanguage("pt-BR"), "pt-PT");
  assert.equal(linkLanguage("zh"), "zh-CN");
  assert.equal(linkLanguage("zh-HK"), "zh-TW");
  assert.equal(linkLanguage("ja-JP"), "ja");
  for (const value of [null, "", "xx", "en-GB", "<script>", "de-DE".repeat(5)]) assert.equal(linkLanguage(value), "en");
});

test("the cards' English is the same in src/link-language.js and public/i18n/en/cards.json", () => {
  assert.deepEqual(catalogue("en", "cards"), Object.fromEntries(Object.entries(CARD_TEXTS).map(([id, text]) => [`cards.${id}`, text])));
});

test("words with values and plurals, by the language's own rules", () => {
  const en = { number: (n) => n.toLocaleString("en-US") };
  assert.equal(renderCardText(CARD_TEXTS.pins_on, { n: 1, map: "Test #1" }, en), "1 pin on Test #1");
  assert.equal(renderCardText(CARD_TEXTS.pins_on, { n: 1200, map: "X" }, en), "1,200 pins on X");
  const ru = catalogue("ru-RU", "cards")["cards.pins_on"];
  const rules = { plural: new Intl.PluralRules("ru"), number: (n) => n.toLocaleString("ru") };
  assert.equal(renderCardText(ru, { n: 1, map: "Карта" }, rules), "1 метка на карте «Карта»");
  assert.equal(renderCardText(ru, { n: 3, map: "Карта" }, rules), "3 метки на карте «Карта»");
  assert.equal(renderCardText(ru, { n: 5, map: "Карта" }, rules), "5 меток на карте «Карта»");
  assert.equal(renderCardText("{a} and {b}", { a: "x" }), "x and ");
});

test("texts(env, lang): English exactly as before; another language reads the catalogues and the game's text, else English", async () => {
  const asked = [];
  const texts = createLinkTexts({
    loadCatalogue: async (env, language, area) => { asked.push(`${language}/${area}`); return catalogue(language, area); },
    loadGameText: async () => ({ [gameTextKey("A  made-up\nline.")]: "Ein ausgedachter Satz." }),
  });
  const en = await texts({}, null);
  assert.equal(en.english, true);
  assert.equal(en.t("place_on", { place: 2, ladder: "Score" }), "#2 on Score");
  assert.equal(en.list(["A", "B", "C"]), "A, B and C");
  assert.equal(en.day(1792700000), "Oct 22");
  assert.deepEqual(asked, []);                                   // English reads nothing
  const de = await texts({}, "de");
  assert.equal(de.lang, "de-DE");
  assert.equal(de.htmlLang, "de");
  assert.equal(de.query, "lang=de-DE");
  assert.equal(de.t("place_on", { place: 2, ladder: de.t("ladder_score") }), "#2 in Punktzahl");
  assert.equal(de.number(25000), "25.000");
  assert.equal(de.list(["A", "B", "C"]), "A, B und C");
  assert.equal(de.name("Omega Tucking"), catalogue("de-DE", "names")["names.omega_tucking"]);
  assert.equal(de.name("Holo-Battle Interlink"), catalogue("de-DE", "common")["common.holo_battle_interlink"]);
  assert.equal(de.name("A made-up line."), "Ein ausgedachter Satz.");
  assert.equal(de.name("Not a game name"), "Not a game name");
  assert.equal(de.upper("Zu zweit"), "ZU ZWEIT");
});

test("the game's text index: only the display table is read, keyed by its English with spaces made one", () => {
  const file = (value) => new TextEncoder().encode(JSON.stringify(value));
  const release = { schema_version: 1, locale: "ja", texts: { 1: "\"display\":{\"x\":\"no\"}" }, display: { Emberpup: "ほのこ", "Two\n lines": "二行", Unused: "使わない" },
    templates: { "{value} x": "y" } };
  assert.deepEqual(gameTextIndex(file(release), ["Emberpup", "Two lines", "Missing"]), { Emberpup: "ほのこ", "Two lines": "二行" });
  // a file laid out otherwise is read whole
  const pretty = new TextEncoder().encode(JSON.stringify(release, null, 2));
  assert.deepEqual(gameTextIndex(pretty, ["Emberpup"]), { Emberpup: "ほのこ" });
});
