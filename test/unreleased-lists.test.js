// Developer Mode's unreleased Aniimo: two without a name are two rows of the list, and their Form menus list them.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const app = (await readFile(new URL("../public/explorer/app.js", import.meta.url), "utf8")).replaceAll("\r\n", "\n");
const start = app.indexOf("function getAniilogGroupKey(entry) {");
const source = app.slice(start, app.indexOf("\n}\n", start) + 2);
const context = vm.createContext({ getAniilogEntryNumber: (e) => String(e.number || ""), getAniilogEntryName: (e) => e.name });
vm.runInContext(source, context);
const key = (entry) => context.getAniilogGroupKey(entry);

test("unnamed Aniimo keep the brackets that tell them apart", () => {
  assert.notEqual(key({ name: "Unnamed (Jellyfish)" }), key({ name: "Unnamed (Jeorpedo)" }));
});

test("a named Aniimo's forms still share one row", () => {
  assert.equal(key({ name: "Emberpup (Snowfield Form)", number: 7 }), key({ name: "Emberpup", number: 7 }));
});

test("the Form menus list the forms the open list shows, Developer Mode's included", () => {
  assert.match(app, /const variants = allCatalogEntriesForView\("aniilog"\)\n/u);
});
