import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const context = { module: { exports: {} } };
vm.runInNewContext(read("public/profile-collection.js"), context);
const { COLLECTION_LIST_NAMES, collectionListsShown, collectionPercent } = context.module.exports;
const ids = (lists, publicView) => [...collectionListsShown(lists, publicView)].map((list) => list.id);
const list = (id, done, total = 10) => ({ id, done, total });

test("a visitor gets the lists with a tick, the owner all of them once one has a tick", () => {
  const lists = [list("badges", 3), list("titles", 0), list("journal", 10)];
  assert.deepEqual(ids(lists, true), ["badges", "journal"]);
  assert.deepEqual(ids(lists, false), ["badges", "titles", "journal"]);
  assert.deepEqual(ids([list("badges", 0), list("titles", 0)], false), []);
});

test("without lists, or with one this page doesn't know, nothing breaks", () => {
  for (const none of [undefined, null, []]) for (const view of [true, false]) assert.deepEqual(ids(none, view), []);
  assert.deepEqual(ids([list("badges", 1), list("something-new", 5), list("titles", 0, 0)], false), ["badges"]);
});

test("0 % is nothing and 100 % is everything", () => {
  assert.equal(collectionPercent(0, 1699), 0);
  assert.equal(collectionPercent(1, 1699), 1);
  assert.equal(collectionPercent(1698, 1699), 99);
  assert.equal(collectionPercent(1699, 1699), 100);
});

test("every list's name is in the site's catalogue", () => {
  const texts = new Set(["home", "common", "names"].flatMap((area) => Object.values(JSON.parse(read(`public/i18n/en/${area}.json`)))));
  for (const name of [...Object.values(COLLECTION_LIST_NAMES), "Ticked on the checklists"]) assert.ok(texts.has(name), name);
});
