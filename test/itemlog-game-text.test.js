// The Item Log shows an item's description and use text by the game's text id where the data has one. Texts are made up.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const app = readFileSync(new URL("../public/explorer/app.js", import.meta.url), "utf8").replaceAll("\r\n", "\n");

function functionSource(name) {
  const start = app.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} is in app.js`);
  return app.slice(start, app.indexOf("\n}\n", start) + 3);
}

const texts = { 7: "<style=Hint_BgL>Verarbeitete Waren</style> vom Tisch." };
const context = { window: { AniipediaI18n: { translateUid: (uid, fallback) => texts[uid] || fallback } } };
vm.runInNewContext(readFileSync(new URL("../public/explorer/itemlog-sources.js", import.meta.url), "utf8"), context);
vm.runInNewContext(`${functionSource("itemlogGameText")}\nthis.itemlogGameText = itemlogGameText;`, context);

test("a text with an id comes from the language's texts, tags included", () => {
  const entry = { use_text: "<style=Hint_BgL>Processed goods</style> from the table.", localization_uids: { use_text: "7" } };
  assert.equal(context.itemlogGameText(entry, "use_text"), texts[7]);
});

test("without an id, or with one the language does not have, the entry's own text is shown", () => {
  assert.equal(context.itemlogGameText({ description: "A stone." }, "description"), "A stone.");
  assert.equal(context.itemlogGameText({ description: "A stone.", localization_uids: { use_text: "7" } }, "description"), "A stone.");
  assert.equal(context.itemlogGameText({ description: "A stone.", localization_uids: { description: "8" } }, "description"), "A stone.");
});

test("the item's record uses it for both texts", () => {
  const record = functionSource("renderItemLogCatalogRecord");
  assert.match(record, /appendGameRichText\(description, itemlogGameText\(entry, "description"\)\)/u);
  assert.match(record, /appendGameRichText\(useText, itemlogGameText\(entry, "use_text"\)\)/u);
});

test("a text already in the reader's language is kept out of the page's own translation", () => {
  const node = { attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } };
  vm.runInNewContext(`${functionSource("setTranslatedText")}\nthis.setTranslatedText = setTranslatedText;`, context);
  context.setTranslatedText(node, "Preço: 800 deste item");
  assert.equal(node.textContent, "Preço: 800 deste item");
  assert.deepEqual(Object.keys(node.attributes), ["data-i18n-skip"]);
  const buys = functionSource("renderItemLogBuys");
  assert.doesNotMatch(buys, /textContent = i18n\./u);
  assert.match(buys, /setTranslatedText\(cost, /u);
});
