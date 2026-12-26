// The lines under "How to obtain" in another language (public/explorer/itemlog-sources.js). Names and texts are made up.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFileSync(new URL(`../public/${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const context = { window: {}, Intl };
vm.runInNewContext(read("explorer/itemlog-sources.js"), context);
const { text, possible, sentence, shopName, body, factText, variantLabel, path, dates } = context.window.AniilogsItemSources;

const known = {
  "Alpha Pebble (Held Item)": "Alpha-Kiesel (Getragen)", "First Clear": "Erstabschluss", "Pebble Queen": "Kieselkönigin", Agave: "Agavenblatt",
  Pebble: "Kiesel", "Home Production": "Heimatproduktion", "Item synthesis": "Synthese", "Corner Shop": "Eckladen", "Frost · Giftbox": "Frost-Geschenk",
  "Season 1": "Saison 1", "Rank Rewards": "Rangbelohnungen", "Rookie II": "Neuling II", Meadow: "Wiese", "Frost, Dew": "Reif und Tau", "56 forms researched": "56 Formen erforscht",
};
const english = JSON.parse(read("i18n/en/explorer.json"));
const german = JSON.parse(read("i18n/de-DE/explorer.json"));
const i18n = {
  locale: "de-DE",
  intlLocale: "de",
  translate: (value) => known[value] || value,
  translateUid: (uid, fallback) => ({ 1532944981: "Holo-Laden", 1131197568: "Baupunkte", 77: "Kiesel sammeln" })[uid] || fallback,
  format: (sentence, values) => german[Object.keys(english).find((id) => english[id] === sentence)].replace(/\{(\w+)\}/gu, (_, name) => values[name]),
  t: (id, values = {}) => (german[id] ?? id).replace(/\{(\w+)\}/gu, (whole, name) => values[name] ?? whole),
};

test("a line is put together again from its translated pieces", () => {
  const lines = [
    ["Alpha Challenge", "Alpha Pebble (Held Item) levels 4–6 · 1x, 75% chance", "Alpha-Kiesel (Getragen) · Level 4–6 · 1x, 75 % Chance"],
    ["Interlink", "4, 8 stars · 20x", "Sterne: 4, 8 · 20x"],
    ["Sim", "1, 5 weekly bosses defeated · 200x", "Besiegte Wochenbosse: 1, 5 · 200x"],
    ["Sim", "Pebble, Agave: Meadow, Season 1 (first clear) · 50x", "Kiesel, Agavenblatt: Wiese, Saison 1 · Erstabschluss · 50x"],
    ["Area", "Meadow, Pebble: 40%, 70% of the Aniimo collected · 5x", "Wiese, Kiesel: 40%, 70% der Aniimo gesammelt · 5x"],
    ["Full Set Rewards", "Pebble, Agave · 20x", "Kiesel, Agavenblatt · 20x"],
    ["Alpha Challenge", "Alpha Pebble (Held Item) (first clear) · 1,500x", "Alpha-Kiesel (Getragen) · Erstabschluss · 1.500x"],
    ["Pathfinder duel", "First win vs Pebble Queen · 2–5x", "Erster Sieg gegen Kieselkönigin · 2–5x"],
    ["Quest reward", "…and 116 more quest reward sources", "… und 116 weitere"],
    ["RV upgrade", "RV levels 8, 11, 15 · 1x", "Level 8, 11, 15 · 1x"],
    ["Home harvest", "Harvest Agave · 1x", "Agavenblatt · 1x"],
    ["Home order", "Pebble's Wish order · 300x", "Kiesel · 300x"],
    ["Aniilog research", "Meadow: 56 forms researched · 1x", "Wiese: 56 Formen erforscht · 1x"],
    ["Item pack", "Frost · Giftbox · 1x · male version of Pebble", "Frost-Geschenk · 1x · männliche Version von Kiesel"],
    ["Crafting", "Home production, Item synthesis", "Heimatproduktion, Synthese"],
    ["Shop", "Corner Shop · male version of Frost, Dew", "Eckladen · männliche Version von Reif und Tau"],
    ["Shop", "Holo-gizmo Shop, Corner Shop", "Holo-Laden, Eckladen"],
    ["Operation: Egg Heist", "Season 1 · Rank reward: Rookie II · 1x", "Saison 1 · Rangbelohnungen: Neuling II · 1x"],
    ["Home season", "Meadow: for each Agave left over at the end · 1x", "Wiese: für jedes am Ende übrige Stück: Agavenblatt · 1x"],
    ["Home season", "Meadow: 60,000 Personal Co-building Points · 1x", "Wiese: 60,000 Baupunkte · 1x"],
    ["Unlock Requirements", "Own every part of the outfit", "Alle Teile des Outfits besitzen"],
  ];
  for (const [label, line, wanted] of lines) assert.equal(text(label, line, i18n), wanted);
});

test("English, and a name nobody knows, stay as they are", () => {
  const line = "Alpha Pebble (Held Item) levels 4–6 · 1x, 75% chance";
  assert.equal(text("Alpha Challenge", line, { ...i18n, locale: "en" }), line);
  assert.equal(shopName("Holo-gizmo Shop", { ...i18n, locale: "en" }), "Holo-gizmo Shop");
  assert.equal(text("Event", "Unknown Thing · 1x", i18n), "Unknown Thing · 1x");
  assert.equal(text("Event", undefined, i18n), "");
});

test("a sentence of the game's own is found by its text id", () => {
  assert.equal(text("Unlock Requirements", "Collect pebbles", i18n, "77"), "Kiesel sammeln");
  assert.equal(text("Unlock Requirements", "Collect pebbles", i18n, "78"), "Collect pebbles");
  assert.equal(text("Unlock Requirements", "Collect pebbles", { ...i18n, locale: "en" }, "77"), "Collect pebbles");
});

test("counts, chances and handbook lines", () => {
  const lines = [
    ["Home Handbook", "Meadow: 18 collected · 200x", "Wiese: 18 gesammelt · 200x"],
    ["Home Handbook", "Collection grade 7,500 (Pebble Queen) · 1x", "Kieselkönigin · Sammlungswert 7.500 · 1x"],
    ["Home Handbook", "Plant Book: 24 entries · 1x", "Pflanzenbuch: 24 Einträge · 1x"],
    ["Home Handbook", "Plant Book: Agave · 1x", "Pflanzenbuch: Agavenblatt · 1x"],
    ["Home order", "Meadow order · 40–600x", "Wiese · 40–600x"],
    ["Exchange", "Pebble (2% roll) · 2x", "Kiesel · 2 % Chance · 2x"],
    ["Item pack", "Pebble · 1x, 12.5% chance", "Kiesel · 1x, 12,5 % Chance"],
    ["Event", "Meadow: loop reward (free) · 20x", "Wiese: Wiederholungsbelohnung (kostenlos) · 20x"],
    ["Silken Splendor", "Meadow: every 5th draw · 1x, 79% chance", "Wiese: alle 5 Ziehungen · 1x, 79 % Chance"],
  ];
  for (const [label, line, wanted] of lines) assert.equal(text(label, line, i18n), wanted);
});

test("a name with two meanings gets the text the file names, only where it stands alone", () => {
  const uids = { Meadow: "78", "Meadow: Night": "77" };
  assert.equal(text("Item pack", "Meadow · 1x", i18n, undefined, { Meadow: "77" }), "Kiesel sammeln · 1x");
  assert.equal(text("Quest reward", "Meadow: Night (100%) · 1x", i18n, undefined, uids), "Kiesel sammeln (100%) · 1x");
  assert.equal(text("Item pack", "Meadow Hat · 1x", i18n, undefined, { Meadow: "77" }), "Meadow Hat · 1x");
  assert.equal(shopName("Meadow (1/2, 3/4)", i18n, { Meadow: "77" }), "Kiesel sammeln (1/2, 3/4)");
});

test("a shop's dates stay in one piece", () => {
  assert.equal(text("Shop", "Sale (Here 1/2, There 3/4), Corner Shop", i18n), "Sale (Here 1/2, There 3/4), Eckladen");
});

const servers = (from, to, end) => ["Europe", "Americas", "Apac"].map((name, index) => `Aniimo-${name} ${from}-${to[index] ?? to[0]} UTC${["+0", "-4", "+8"][index]}`).join(", ") + (end || "");
const at = (text) => Date.parse(text);
const plain = (value) => value.replace(/[\u00a0\u202f\u2009]/gu, " ");

test("dates: one for all servers, and whether it is over goes by today", () => {
  const same = servers("12/17/2026 10:00", ["01/08/2027 09:59:59"]);
  assert.equal(plain(dates(same, i18n, at("2026-12-01T00:00Z"))), "17. Dez. 2026, 10:00 Serverzeit – 8. Jan. 2027, 9:59 Serverzeit");
  assert.equal(plain(dates(same, i18n, at("2026-12-26T00:00Z"))), "bis 8. Jan. 2027, 9:59 Serverzeit");
  assert.match(plain(dates(same, i18n, at("2027-01-08T13:00Z"))), /^bis /u); // the last server is still open
  assert.equal(plain(dates(same, i18n, at("2027-01-08T14:00Z"))), "beendet, 17. Dez. 2026 – 8. Jan. 2027");
  assert.equal(plain(dates(servers("11/13/2026 10:00", [""]), i18n, at("2026-12-26T00:00Z"))), "seit 13. Nov. 2026");
  assert.equal(plain(dates(servers("11/13/2026 10:00", [""]), i18n, at("2026-11-01T00:00Z"))), "ab 13. Nov. 2026, 10:00 Serverzeit");
});

test("dates: one moment for everybody is written in the reader's own time zone", () => {
  const moment = dates(servers("12/18/2026 10:00", ["01/20/2027 23:59:59", "01/20/2027 19:59:59", "01/21/2027 07:59:59"]), i18n, at("2026-12-26T00:00Z"));
  const own = new Intl.DateTimeFormat("de", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(at("2027-01-20T23:59:59Z"));
  assert.equal(moment, `bis ${own}`);
  assert.equal(dates("12/18/2026 10:00-01/20/2027 23:59:59 UTC+0", i18n, at("2026-12-26T00:00Z")), `bis ${own}`);
});

test("dates that fit neither stay as the file has them", () => {
  const odd = servers("12/18/2026 10:00", ["01/20/2027 23:59", "01/20/2027 22:00", "01/21/2027 07:59"]);
  assert.equal(dates(odd, i18n, at("2026-12-26T00:00Z")), odd);
});

test("a name is looked up without its dates", () => {
  const over = `(Ended, ${servers("09/30/2020 10:00", ["10/29/2020 09:59:59"])})`;
  const written = "beendet, 30. Sept. – 29. Okt. 2020";
  assert.equal(plain(text("Lightweave", `Pebble ${over}: every 5th draw · 100x`, i18n)), `Kiesel (${written}): alle 5 Ziehungen · 100x`);
  assert.equal(plain(text("Shop", `Pebble ${over}, Corner Shop`, i18n)), `Kiesel (${written}), Eckladen`);
  assert.equal(plain(text("Season", "Pebble (Ended, 09/15/2020 20:00-10/28/2020 23:59:59 UTC+0) · 3x", i18n)), "Kiesel (beendet, 15. Sept. – 28. Okt. 2020) · 3x");
  assert.equal(plain(shopName(`Corner Shop ${over}`, i18n)), `Eckladen (${written})`);
  assert.match(text("Shop", `Pebble ${over}`, { ...i18n, locale: "en", intlLocale: "en", format: (sentence, values) => sentence.replace(/\{(\w+)\}/gu, (_, name) => values[name]) }), /^Pebble \(ended, Sep 30\s–\sOct 29, 2020\)$/u);
});

test("a label that only says its own kind twice is left out", () => {
  const entry = { variant_label: "Pebble: Pebble", variant_facts: [{ label: "Source", value: "Pebble: Pebble" }] };
  assert.equal(variantLabel(entry, i18n), "");
  assert.equal(variantLabel(entry, { ...i18n, locale: "en" }), "");
  assert.equal(factText(entry.variant_facts[0], { ...i18n, locale: "en" }, entry), "Source: Pebble");
});

test("every text the file asks for by its id is there in all languages", () => {
  const ids = [...read("explorer/itemlog-sources.js").matchAll(/i18n\.t\("([^"]+)"/gu)].map((match) => match[1]);
  assert.ok(ids.length > 5);
  for (const folder of readdirSync(new URL("../public/i18n/", import.meta.url))) {
    if (!existsSync(new URL(`../public/i18n/${folder}/explorer.json`, import.meta.url))) continue;
    const texts = JSON.parse(read(`i18n/${folder}/explorer.json`));
    for (const id of ids) {
      const values = (value) => (value.match(/\{\w+\}/gu) || []).join();
      assert.equal(values(texts[id] || ""), values(english[id]), `${folder} ${id}`);
    }
  }
});

test("what tells items of the same name apart is translated piece by piece", () => {
  const words = { ...i18n, translate: (value) => ({ Appearance: "Aussehen", Source: "Quelle", "Item pack": "Paket", "Outfit (Top, Shoes)": "Outfit (Oberteil, Schuhe)", "Common Items": "Gewöhnlich", "Operation: Egg Heist Shop": "Eierladen" })[value] || i18n.translate(value) };
  const facts = [{ label: "Appearance", value: "Male Outfit (Top, Shoes)" }, { label: "Source", value: "Item pack: Pebble Dream" }];
  const entry = { variant_label: "Male Outfit (Top, Shoes) · Item pack: Pebble Dream · Common Items · #12", variant_facts: facts, obtain_methods: [{ label: "Item pack", name_uids: { "Pebble Dream": "77" } }] };
  assert.equal(factText(facts[0], words), "Aussehen: Männlich · Outfit (Oberteil, Schuhe)");
  assert.equal(factText(facts[1], words, entry), "Quelle: Paket: Kiesel sammeln");
  assert.equal(factText({ label: "Source", value: "Operation: Egg Heist Shop" }, words), "Quelle: Eierladen");
  assert.equal(variantLabel(entry, words), "Männlich · Outfit (Oberteil, Schuhe) · Paket: Kiesel sammeln · Gewöhnlich · #12");
  assert.equal(variantLabel(entry, { ...words, locale: "en" }), entry.variant_label);
  assert.equal(body("Female", words), "Weiblich");
});

test("the way to a place in the game is translated step by step", () => {
  const words = { ...i18n, translate: (value) => ({ Guide: "Leitfaden", "Alpha Pebble": "Alpha-Kiesel", Shop: "Laden", Glimmer: "Schimmer" })[value] || i18n.translate(value) };
  assert.equal(path("Guide › Rewarded by Alpha Pebble, Pebble Queen", words), "Leitfaden › Belohnung von Alpha-Kiesel, Kieselkönigin");
  assert.equal(path("Shop › Agave for 1,200x Glimmer", words), "Laden › Agavenblatt · 1.200x Schimmer");
  assert.equal(path("Shop › Agave", { ...words, locale: "en" }), "Shop › Agave");
});

test("a drawn reward says how many results there are, never how likely one is", () => {
  const words = { ...i18n, format: (english, values) => `${english.replace("{count}", values.count)}` };
  assert.equal(possible([66], words), " · one of 66 possible results");
  assert.equal(possible([9, 1200], words), " · one of 9–1.200 possible results");
  assert.equal(possible(undefined, words), "");
  assert.equal(possible([], words), "");
});

test("a Pathfinder level needs no name: the heading says whose level it is", () => {
  assert.equal(text("Level-up reward", "Pathfinder levels 2–19 · 3x", { ...i18n, t: (id, values) => (id === "explorer.source_levels" ? `Level ${values.range}` : id) }), "Level 2–19 · 3x");
});

test("what the game fills in for each player is not shown as code", () => {
  const gender = (female, other) => `{playerGender, select, female{${female}} other{${other}}}`;
  assert.equal(sentence(`Adieu, ${gender("mon amie", "mon ami")}.`, "Farewell, my friend."), "Adieu, mon ami / mon amie.");
  assert.equal(sentence(`Enveloppé${gender("e", "")} de chaleur`, "Wrapped"), "Enveloppé(e) de chaleur");
  assert.equal(sentence("reunite with {2} from {0} {1}.", "reunite with {2} from {0} {1}."), "reunite with … from ….");
  assert.equal(sentence("{1}Культуры{2} растут", "<style=Hint_BgL>Crops</style> grow"), "Культуры растут");
  assert.equal(sentence(undefined, undefined), "");
});

test("an outfit's Male and Female are people, not the words for an Aniimo", () => {
  for (const [locale, female, male] of [["ja", "女性", "男性"], ["ko", "여성", "남성"], ["zh-CN", "女性", "男性"], ["fr-FR", "Féminin", "Masculin"]]) {
    const words = JSON.parse(read(`i18n/${locale}/explorer.json`));
    assert.deepEqual([words["explorer.outfit_female"], words["explorer.outfit_male"]], [female, male]);
  }
});
