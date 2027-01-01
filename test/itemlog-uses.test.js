// "What it is used for" on an item's page: its rows and words. Names and numbers are made up.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFileSync(new URL(`../public/${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const context = { window: {} };
vm.runInNewContext(read("explorer/itemlog-uses.js"), context);
const { current, grouped, heading, rowText, limitText } = context.window.AniilogsItemUses;
const i18n = {
  intlLocale: "de-DE",
  translate: (text) => ({ "Home plots": "Parzellen" })[text] || text,
  translateUid: (uid, text) => ({ 9: "Kieselplatz" })[uid] || text,
  format: (text, values) => text.replace(/\{(\w+)\}/gu, (_, key) => values[key]),
};

test("a row says its level or stage and the amount in the reader's numbers", () => {
  assert.equal(rowText({ level: 3, amount: 2900 }, i18n), "Level 3 · 2.900x");
  assert.equal(rowText({ stage: 2, amount: 65 }, i18n), "Stage 2 · 65x");
  assert.equal(rowText({ text: "Pebble Yard", uid: "9", amount: 5 }, i18n), "Kieselplatz · 5x");
  assert.equal(rowText({ amounts: [4, 9] }, i18n), "4–9x");
  assert.equal(rowText({ amounts: [4, 4] }, i18n), "4x");
  assert.equal(rowText({ levels: [1, 4], amount: 10 }, i18n), "Levels 1–4 · 10x");
  assert.equal(rowText({ amounts: [4, 9], per: "order" }, i18n), "4–9x per order");
  assert.match(rowText({ text: "Pebble Yard", uid: "9", amount: 3, votes: 12 }, i18n), /^Kieselplatz · 3x · .*vote/u);
});

test("the levels of one item stand together", () => {
  const rows = [{ item_id: "1", level: 1 }, { item_id: "1", level: 2 }, { item_id: "2", level: 1 }, { item_id: "3" }, { item_id: "3" }, { level: 1 }, { level: 2 }];
  assert.equal(grouped(rows).map((group) => group.length).join(), "2,1,1,1,1,1");
});

test("a use goes with its season; one the page has no word for is left out", () => {
  const uses = [{ use: "home_plot", rows: [] }, { use: "season_vote", until: 100, rows: [] }, { use: "pebbles", rows: [] }];
  assert.equal(current(uses, 99_000).map((use) => use.use).join(), "home_plot,season_vote");
  assert.equal(current(uses, 101_000).map((use) => use.use).join(), "home_plot");
  assert.equal(current(undefined).length, 0);
  assert.equal(heading("home_plot", i18n), "Parzellen");
});

test("a shop's limit says its period; without one the page keeps its own line", () => {
  assert.equal(limitText(1200, "day", i18n), "Limit: 1.200 a day");
  assert.equal(limitText(3, undefined, i18n), "");
});

test("every word of the file that isn't the game's is in the site's English catalogue", () => {
  const known = new Set(Object.values(JSON.parse(read("i18n/en/explorer.json"))));
  const source = read("explorer/itemlog-uses.js");
  const own = [/^ {4}\w+: \["([^"]+)"\],/gmu, /^ {4}(?:needs_blueprint|outfit_parts|part_of_outfit): "([^"]+)"/gmu, /"(Limit: [^"]+)"/gu, /i18n\.format\("([^"]+)"/gu, /section\("([^"]+)"/gu]
    .flatMap((pattern) => [...source.matchAll(pattern)].map((match) => match[1]));
  assert.ok(own.length > 25);
  assert.deepEqual(own.filter((text) => !known.has(text)), []);
});

test("a special crop's chance at each level of the module, in the reader's numbers", () => {
  const { chanceTexts, filled } = context.window.AniilogsItemUses;
  const crop = { chances: [{ level: 0, percent: "0.05%" }, { level: 3, percent: "0.00375%" }] };
  assert.equal(chanceTexts(crop, i18n).join(" | "), "Without the module · 0,05% | Level 3 · 0,00375%");
  assert.equal(chanceTexts(undefined, i18n).length, 0);
  assert.equal(filled("+<customRichText(a, 1,x,%d)>% speed, <customRichText(b)>", { "a,1,x,%d": "35" }), "+35% speed, ?");
});
