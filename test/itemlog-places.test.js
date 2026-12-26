// "Where to find it" (public/explorer/itemlog-places.js) and its way onto the map. Items, pins and amounts are made up.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

import worker from "../src/index.js";

const read = (path) => readFileSync(new URL(`../public/explorer/${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const app = read("app.js");
const context = { window: {}, Intl, console };
vm.runInNewContext(read("itemlog-places.js"), context);
const places = context.window.AniilogsItemPlaces;
const plain = (value) => JSON.parse(JSON.stringify(value));

const data = {
  schema: "item-places-v1",
  maps: { meadow: "Made-up Meadow", isle: "Made-up Isle" },
  areas: { 1: "North", 2: "South" },
  kinds: { stump: { label: "Stump", layer: "items", icon: "" }, daisy: { label: "Daisy", layer: "items", icon: "" }, alpha: { label: "Alpha", layer: "aniimo", icon: "" } },
  pins: { meadow: ["stump@A", "stump@B", "amber@C", "daisy@D"], isle: ["boss:special:alpha@E"] },
  ticks: { meadow: { 2: "amber:overworld:meadow:1:C:collected", 3: "" } },
  items: {
    7: [
      { map: "meadow", kind: "stump", pins: 3, min: 1, max: 3, again: "once", sure: { certain: 2, likely: 1 }, areas: [["1", [0, 2]], ["2", [1]]] },
      { map: "isle", kind: "alpha", pins: 1, areas: [["", [0]]] },
    ],
    8: [{ map: "meadow", kind: "daisy", pins: 1, min: 1, max: 1, again: { 60: 5, 900: 2, unknown: 1 }, sure: "certain", areas: [["1", [3]]] }],
  },
};
const i18n = {
  intlLocale: "en",
  translate: (text) => text,
  translateUid: (uid, text) => ({ 12: "Am Stand kaufen" })[uid] || text,
  format: (text, values) => text.replace(/\{(\w+)\}/gu, (whole, name) => values[name] ?? whole),
};

test("only a file of the known form is used", () => {
  assert.equal(places.valid(data), true);
  assert.equal(places.valid({ ...data, schema: "item-places-v2" }), false);
  assert.equal(places.valid(null), false);
  assert.equal(places.rowsFor(data, "9"), null);
  assert.equal(places.rowsFor(data, 7).length, 2);
});

test("a pin is marked under the map's own id, and some can't be marked", () => {
  assert.equal(places.tickId(data, "meadow", 0), "pin:meadow:stump:A:collected");
  assert.equal(places.tickId(data, "meadow", 2), "amber:overworld:meadow:1:C:collected");
  assert.equal(places.tickId(data, "meadow", 3), "");
  assert.equal(places.tickId(data, "isle", 0), "pin:isle:boss:special:alpha:E:collected");
});

test("collected pins drop out, empty areas and rows with them", () => {
  const done = new Set(["pin:meadow:stump:B:collected", "pin:isle:boss:special:alpha:E:collected"]);
  const left = plain(places.withLeftOnly(data, data.items[7], (id) => done.has(id)));
  assert.equal(left.length, 1);
  assert.deepEqual(left[0].areas, [["1", [0, 2]]]);
  assert.equal(left[0].pins, 2);
  assert.equal(data.items[7][0].pins, 3, "the file's own rows stay as they are");
  assert.equal(places.withLeftOnly(data, data.items[8], () => true).length, 1, "a plant that comes back is never collected");
});

test("the facts say how many, how often and how sure", () => {
  assert.deepEqual(plain(places.facts(data.items[7][0], i18n)), ["1–3x each", "can be collected once", "not fully confirmed for 1"]);
  assert.deepEqual(plain(places.facts(data.items[7][1], i18n)), ["Reward for the fight"]);
  assert.deepEqual(plain(places.facts(data.items[8][0], i18n)), ["1x each", "back after 1 min to 15 min", "time not known for 1"]);
  assert.deepEqual(plain(places.facts({ min: 30, max: 50, again: 86400, sure: "likely", one_of: 6 }, i18n)),
    ["30–50x each", "one of 6 possible rewards", "back after 24 hr", "not fully confirmed"]);
});

test("the game's own hint is shown in the language, by its text id", () => {
  assert.deepEqual(plain(places.facts({ hint: [{ text: "Buy it at the stand", uid: "12" }, { text: "Or win it", uid: "13" }] }, i18n)), ["Am Stand kaufen", "Or win it"]);
  const stand = { ...data.items[7][0], hint: [{ text: "Buy it at the stand", uid: "12" }] };
  assert.equal(places.withLeftOnly(data, [stand], () => true)[0], stand, "a stand is never collected");
});

test("a shop: what is sold there, never ticked off, and a spot of its own where the map has no pin", () => {
  assert.deepEqual(plain(places.facts({ sold: 1 }, i18n)), ["Sold here"]);
  const stand = { ...data.items[7][0], sold: 1 };
  const spot = { map: "m1", label: "Vendor", uid: "12", sold: 1, location_count: 1, spots: [["a1", [[1, 2]]]] };
  assert.deepEqual(places.withLeftOnly(data, [stand, spot], () => true), [stand, spot], "both stay when all is collected");
  assert.equal(places.distinctPins(data, [spot]), 1);
});

test("spots without a pin: where they are on the map's picture, all or one area's", () => {
  const file = { grid: { m1: [0.01, 0.5, -0.01, 0.25] } };
  const row = { map: "m1", label: "Aniipod", spots: [["a1", [[10, 5], [20, 5]]], ["", [[0, 0]]]] };
  assert.deepEqual(plain(places.spotsOf(file, row, "")), [{ x: 0, y: 0, normalized: { x: 0.5, y: 0.25 }, label: "Aniipod" }]);
  assert.deepEqual(plain(places.spotsOf(file, row).map(({ normalized }) => normalized.x)), [0.6, 0.7, 0.5]);
  assert.equal(places.spotsOf(file, row, "a1").length, 2);
  const [spot] = places.spotsOf({ ...file, areas: { a1: "Crescent Bay" }, kinds: { loose: { icon: "a.png" } } }, { ...row, kind: "loose" }, "a1");
  assert.deepEqual([spot.label, spot.place, spot.icon], ["Aniipod", "Crescent Bay", "a.png"], "what its card on the map says");
  assert.deepEqual(plain(places.spotsOf({}, row)), [], "a file that says nothing about the map shows nothing");
});

test("a count is written the language's way", () => {
  const plural = (text, { count }) => `${count} ${count === 1 ? "place" : "places"}`;
  const known = { "1966 places": "1966 Fundorte" };
  const language = (intlLocale) => ({ intlLocale, format: plural, translate: (text) => (intlLocale === "en" ? text : known[text] || text) });
  assert.equal(places.placesText(1966, language("en")), "1,966 places");
  assert.equal(places.placesText(1966, language("de-DE")), "1.966 Fundorte", "translated before the number is written out");
  assert.equal(places.placesText(1, language("en")), "1 place");
});

test("the pins of a row, of one area, and each counted once", () => {
  assert.deepEqual(plain(places.pinKeys(data, data.items[7][0])), ["stump@A", "amber@C", "stump@B"]);
  assert.deepEqual(plain(places.pinKeys(data, data.items[7][0], "2")), ["stump@B"]);
  assert.equal(places.distinctPins(data, [data.items[7][0], data.items[7][0]]), 3);
  assert.equal(places.distinctPins(data, [{ map_id: "x", location_count: 11 }]), 11);
});

function functionSource(name) {
  const start = app.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} is in app.js`);
  return app.slice(start, app.indexOf("\n}\n", start) + 3);
}

function mapContext(spawns) {
  const calls = [];
  const spy = (name) => (...args) => { calls.push([name, ...args]); };
  const state = { activeMapId: "meadow", enabled: new Set(["other"]), disabledSpawnIds: new Set(), pendingItemlogLocate: {}, search: ["x"] };
  const entries = spawns.map((spawn, index) => ({ spawn, index }));
  const page = {
    state, els: { searchInput: { value: "x" } }, calls,
    activeMapItems: () => [...new Set(spawns.map((spawn) => spawn.item_id))].map((id) => ({ item_id: id, layer_id: id === "amber" ? "ambers" : "items" })),
    activeMapSpawnEntries: (id) => entries.filter(({ spawn }) => spawn.item_id === id),
    spawnSelectionId: (spawn) => `${spawn.item_id}::${spawn.coordinate_key}`,
    ...Object.fromEntries(["renderItems", "refreshVisibility", "selectSpawn", "focusSpawn", "dismissSelection", "fitMapToSpawns", "clearSelectionDetails", "showLocatedPoints"].map((name) => [name, spy(name)])),
  };
  const names = ["itemSelectionState", "setItemSelection", "selectedSpawnCount", "setSpawnEntriesSelection", "applyItemPlacesLocate"];
  vm.runInNewContext(`${names.map(functionSource).join("\n")}\nthis.locate = applyItemPlacesLocate;`, page);
  page.shown = () => entries.filter(({ spawn }) => state.enabled.has(spawn.item_id) && !state.disabledSpawnIds.has(page.spawnSelectionId(spawn)))
    .map(({ spawn }) => `${spawn.item_id}@${spawn.coordinate_key}`);
  return page;
}
const spawns = [["stump", "A"], ["stump", "B"], ["amber", "A"], ["other", "A"]].map(([item_id, coordinate_key]) => ({ item_id, coordinate_key }));

test("the map shows exactly the chosen pins, of several kinds", () => {
  const page = mapContext(spawns);
  assert.equal(page.locate({ mapId: "meadow", pins: new Set(["stump@B", "amber@A"]) }), true);
  assert.deepEqual(page.shown(), ["stump@B", "amber@A"]);
  assert.equal(page.state.pendingItemlogLocate, null);
  const fit = page.calls.find(([name]) => name === "fitMapToSpawns");
  assert.equal(fit[1].length, 2);
});

test("one pin is opened; a wrong map waits; pins that are gone say so", () => {
  const one = mapContext(spawns);
  one.locate({ mapId: "meadow", pins: new Set(["stump@A"]) });
  assert.deepEqual(one.shown(), ["stump@A"]);
  assert.ok(one.calls.some(([name, index]) => name === "selectSpawn" && index === 0));
  const other = mapContext(spawns);
  assert.equal(other.locate({ mapId: "isle", pins: new Set(["stump@A"]) }), false);
  assert.notEqual(other.state.pendingItemlogLocate, null);
  const gone = mapContext(spawns);
  assert.equal(gone.locate({ mapId: "meadow", pins: new Set(["stump@Z"]) }), false);
  assert.ok(gone.calls.some(([name]) => name === "clearSelectionDetails"));
  assert.deepEqual(gone.shown(), ["other@A"], "nothing on the map changes");
});

test("places without a pin are dots, alone or beside pins, and go again", () => {
  const spots = [{ x: 1, y: 1, normalized: { x: 0.1, y: 0.1 } }, { x: 2, y: 2, normalized: { x: 0.2, y: 0.2 } }];
  const dots = (page) => page.calls.find(([name]) => name === "showLocatedPoints")[1].length;
  const framed = (page) => page.calls.find(([name]) => name === "fitMapToSpawns")[1].length;
  const alone = mapContext(spawns);
  assert.equal(alone.locate({ mapId: "meadow", pins: new Set(), spots }), true);
  assert.deepEqual([alone.shown(), dots(alone), framed(alone)], [[], 2, 2]);
  const both = mapContext(spawns);
  both.locate({ mapId: "meadow", pins: new Set(["stump@A"]), spots });
  assert.deepEqual([plain(both.shown()), dots(both), framed(both)], [["stump@A"], 2, 3]);
  const later = mapContext(spawns);
  later.locate({ mapId: "meadow", pins: new Set(["stump@A"]) });
  assert.equal(dots(later), 0, "dots of an earlier choice are removed");
  assert.match(app, /selectNoneButton\.addEventListener\("click", \(\) => \{\n\s*showLocatedPoints\(\[\]\);/u);
});

test("dots go when an Aniimo, an item or a boss is located on the same map", () => {
  for (const name of ["applyAniilogLocate", "applyItemlogLocate", "applyBossLocate"]) {
    assert.match(functionSource(name), /return false;\n  \}\n\n  showLocatedPoints\(\[\]\);/u, name);
  }
});

test("without the file, or for an item it lacks, the entry's own map targets are shown", () => {
  assert.match(functionSource("renderItemLogPlaces"), /return section \|\| renderItemLogMapTargets\(entry\);/u);
  assert.match(functionSource("renderItemLogCatalogRecord"), /renderItemLogPlaces\(entry\)/u);
  assert.match(functionSource("refitMapView"), /if \(focus\.spawns\) fitMapToSpawns\(focus\.spawns\);/u);
});

test("the API serves every data file the page asks for", async () => {
  const names = [...new Set([...app.matchAll(/"\.\/data\/([\w.-]+\.json)"/gu)].map(([, name]) => name))];
  assert.ok(names.includes("item_places.json"));
  const env = { CONTENT_RELEASE_ENABLED: "true", PUBLIC_SITE_ORIGIN: "https://aniilogs.app",
    CONTENT: { get: async () => ({ body: "{}", size: 2 }), head: async () => null } };
  for (const name of names) {
    const response = await worker.fetch(new Request(`https://api.aniilogs.example/api/content/releases/3535596/data/${name}`), env);
    assert.equal(response.status, 200, `${name} is on the list in src/index.js`);
  }
});

test("a map the site keeps back gets no button", () => {
  const context = { state: { data: { mapsById: new Map([["meadow", {}]]) } } };
  vm.runInNewContext(`${functionSource("mapCanBeOpened")}\nthis.can = mapCanBeOpened;`, context);
  assert.equal(context.can("meadow"), true);
  assert.equal(context.can("egg-heist"), false);
  context.state.data = null;
  assert.equal(context.can("egg-heist"), true, "before the maps are loaded nothing is held back");
  assert.match(functionSource("renderItemLogMapTargets"), /if \(mapCanBeOpened\(target\.map_id\)\) row\.append\(locate\);/u);
  assert.match(functionSource("renderItemLogPlaces"), /canLocate: mapCanBeOpened,/u);
});

test("a dot opens a card with its name and coordinates, on a phone too", () => {
  assert.match(functionSource("finishPointerInteraction"), /< 8\) tapLocatedPoint\(event\.clientX, event\.clientY\);/u, "the map takes every touch, so it hands a tap on");
  assert.match(functionSource("showPointCard"), /dismissSelection\(\);\s*state\.locatedPoint = point;[^]*updateMobileSelectionPanel\(\);/u);
  assert.match(functionSource("applyPendingPointLocate"), /showPointCard\(point\);/u);
  assert.match(functionSource("updateMobileSelectionPanel"), /state\.selectedSpawnIndex !== null \|\| state\.locatedPoint !== null/u);
  for (const name of ["dismissSelection", "selectSpawn"]) assert.match(functionSource(name), /state\.locatedPoint = null;/u, name);
});
