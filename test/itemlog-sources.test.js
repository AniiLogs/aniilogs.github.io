// The lines under "How to obtain" in another language (public/explorer/itemlog-sources.js). Names and texts are made up.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFileSync(new URL(`../public/${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const context = { window: {}, Intl };
vm.runInNewContext(read("explorer/itemlog-sources.js"), context);
const { text, shopName } = context.window.AniilogsItemSources;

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
  t: (id, values = {}) => (german[id] ?? id).replace(/\{(\w+)\}/gu, (whole, name) => values[name] ?? whole),
};

test("a line is put together again from its translated pieces", () => {
  const lines = [
    ["Alpha Challenge", "Alpha Pebble (Held Item) levels 4–6 · 1x, 75% chance", "Alpha-Kiesel (Getragen) · Level 4–6 · 1x, 75 % Chance"],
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
