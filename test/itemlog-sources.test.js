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
  Meadow: "Wiese", "Frost, Dew": "Reif und Tau", "56 forms researched": "56 Formen erforscht",
};
const english = JSON.parse(read("i18n/en/explorer.json"));
const german = JSON.parse(read("i18n/de-DE/explorer.json"));
const i18n = {
  locale: "de-DE",
  intlLocale: "de",
  translate: (value) => known[value] || value,
  translateUid: (uid, fallback) => ({ 1532944981: "Holo-Laden" })[uid] || fallback,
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
