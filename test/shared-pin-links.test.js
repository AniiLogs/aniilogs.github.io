import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const app = readFileSync(new URL("../public/explorer/app.js", import.meta.url), "utf8").replace(/\r\n/gu, "\n");
const functionSource = (name) => {
  const start = app.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} is in app.js`);
  return app.slice(start, app.indexOf("\n}\n", start) + 3);
};

// the map as it is today: the three duels carry the person's name, and "(Basic)" became "(Basic Form)"
const pin = (item_id, coordinate_key, display_name) => ({ map_id: "plains", item_id, coordinate_key, display_name });
const PINS = [pin("duel", "A", "Martha"), pin("duel", "B", "Ian"), pin("duel", "C", "Babo"), pin("aniimo:1", "A", "Emberpup (Basic Form)"), pin("chest", "A", "Chest")];

function open(groups) {
  const entries = PINS.map((spawn, index) => ({ spawn, index }));
  const page = {
    state: { activeMapId: "plains", data: {}, enabled: new Set(["chest"]), disabledSpawnIds: new Set(["old"]), pendingSharedPinSelection: {} },
    activeMapItems: () => [...new Set(PINS.map((spawn) => spawn.item_id))].map((item_id) => ({ item_id, layer_id: "items" })),
    activeMapSpawnEntries: (id) => entries.filter(({ spawn }) => spawn.item_id === id),
  };
  const names = ["normalizeSharedPinPayload", "spawnSelectionId", "spawnPlaceId", "applySharedPinSelection"];
  vm.runInNewContext(`${names.map(functionSource).join("\n")}\nthis.open = (payload) => applySharedPinSelection(normalizeSharedPinPayload(payload)); this.id = spawnSelectionId;`, page);
  assert.equal(page.open({ m: "plains", g: groups }), true);
  return PINS.filter((spawn) => page.state.enabled.has(spawn.item_id) && !page.state.disabledSpawnIds.has(page.id(spawn))).map((spawn) => spawn.display_name);
}

test("a link shared before its pins got new names still shows exactly those pins", () => {
  assert.deepEqual(open([["duel", "s", ["plains::duel::B::Pathfinder Duel"]]]), ["Ian"]);
  assert.deepEqual(open([["duel", "x", ["plains::duel::A::Pathfinder Duel", "plains::duel::C::Pathfinder Duel"]]]), ["Ian"], "all but two");
  assert.deepEqual(open([["aniimo:1", "s", ["plains::aniimo:1::A::Emberpup (Basic)"]]]), ["Emberpup (Basic Form)"]);
});

test("a link with today's names, one with a whole group, and one whose place is gone", () => {
  assert.deepEqual(open([["duel", "s", ["plains::duel::A::Martha", "plains::duel::C::Babo"]], ["chest"]]), ["Martha", "Babo", "Chest"]);
  assert.deepEqual(open([["duel", "s", ["plains::duel::Z::Martha"]]]), [], "a name alone finds nothing");
});
