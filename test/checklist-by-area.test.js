import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

// The Checklists page's finds by area: an area is its number, not its name; every find has one place in one group and one
// number, the same whatever is ticked; and the page works without the maps' file.
const code = readFileSync(new URL("../public/explorer/checklist.js", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const block = (start) => {
  const from = code.indexOf(start);
  assert.ok(from >= 0, start);
  return code.slice(from, code.indexOf("\n}\n", from) + 3);
};
const tables = code.slice(code.indexOf("const LUMIN_CHECKLIST_TABS"), code.indexOf("\n});\n", code.indexOf("const CHECKLIST_SUB_TABS")) + 5);

const find = (id, category, area, more = {}) => ({ id, category, map_id: "country-of-time", map_label: "Breezy Plains", large_area_id: area?.[0],
  area_name: area?.[1], x: 0, y: 0, completion_states: [{ id: `tick:${id}` }], ...more });
const MISTWOODS = ["20300", "The Mistwoods"], NIMBUS = ["20200", "Nimbus Fields"];
const FINDS = [
  find("south", "chests", MISTWOODS, { chest_tier: "blue", y: -10 }), find("north", "chests", MISTWOODS, { chest_tier: "blue", y: 10 }),
  find("gold", "chests", MISTWOODS, { chest_tier: "gold", y: 99 }), find("old", "chests", MISTWOODS, { chest_tier: "gold", chest_style: "ancient" }),
  find("sanctum", "ambers", ["20300", "Mistwoods"], { kind: "lumin_sanctum", source_type: "sanctum" }),
  find("page", "journal", NIMBUS, { journal_part: "curio" }), find("lost", "chests", null, { chest_tier: "purple" }),
];

function page({ areas = null, completed = [] } = {}) {
  const state = { completed: new Set(completed), checklistCategory: "finds" };
  const names = ["function checklistCompletionStateQuantity", "function checklistEntryDone", "function checklistFindProgress", "function checklistFinds", "function checklistFindGroups",
    "function checklistAreaKey", "function checklistAreas", "function checklistMapLabel", "function checklistNumberedFinds"];
  return new Function("state", "checklistView", "checklistEntriesForCategory", "checklistAreaName", "isAncientChest", "isDeveloperOverlayEntry",
    `${tables}const CHECKLIST_OTHER_AREA = "other"; const CHECKLIST_NO_PLACE = "no-place"; const CHECKLIST_FIND_KINDS = ["chests", "ambers", "journal"];\n${names.map(block).join("")}
    return { areas: () => checklistAreas("country-of-time", checklistFinds()), numbers: (area) => checklistNumberedFinds("country-of-time", area), groups: checklistFindGroups };`)(
    state, { areas }, (category) => FINDS.filter((entry) => entry.category === category), (entry) => entry.area_name || "",
    (entry) => entry.chest_style === "ancient", () => false);
}

test("finds are grouped by the area's number, in the order the areas are reached; those in no area come last", () => {
  const borders = { "country-of-time": { areas: [{ id: "20300", level: 36 }, { id: "20200", level: 6 }] } };
  const list = page({ areas: borders, completed: ["tick:gold"] }).areas();
  assert.deepEqual(list.map((area) => [area.id, area.name, area.completed, area.total]),
    [["20200", "Nimbus Fields", 0, 1], ["20300", "The Mistwoods", 1, 5], ["other", "Other places", 0, 1]]);
  // without the maps' file: the same areas, by name
  assert.deepEqual(page().areas().map((area) => area.id), ["20200", "20300", "other"]);
});

test("every find is in one group and has one number, by group and from north to south, whatever is ticked", () => {
  const { groups, numbers } = page();
  for (const category of ["finds", "chests", "ambers", "journal"]) {
    for (const entry of FINDS.filter((candidate) => category === "finds" || candidate.category === category)) {
      assert.equal(groups(category).filter((group) => group.has(entry)).length, 1, `${category} ${entry.id}`);
    }
  }
  const expected = [["north", 1], ["south", 2], ["gold", 3], ["old", 4], ["sanctum", 5]];
  assert.deepEqual([...numbers("20300")], expected);
  assert.deepEqual([...page({ completed: ["tick:north", "tick:old"] }).numbers("20300")], expected);
});

test("the server hands out every data file the Checklists page asks for", () => {
  const server = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  const from = server.indexOf("const PUBLIC_RELEASE_DATA");
  const allowed = server.slice(from, server.indexOf("]);", from));
  const asked = [...code.matchAll(/contentUrl\("\.\/data\/([\w-]+\.json)"\)/gu)].map((match) => match[1]);
  assert.ok(asked.includes("checklist_areas.json"));
  asked.forEach((name) => assert.ok(allowed.includes(`"${name}"`), name));
});

test("a redraw leaves the cards that stay where they are, and what was clicked at its place on the screen", () => {
  const moved = [];
  const parent = { childNodes: [], insertBefore(child, before) {
    moved.push(child.name);
    const old = this.childNodes.indexOf(child);
    if (old >= 0) this.childNodes.splice(old, 1);
    this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, child);
  } };
  const node = (name) => ({ name, remove() { parent.childNodes.splice(parent.childNodes.indexOf(this), 1); } });
  const set = new Function(`${block("function setChecklistChildren")}return setChecklistChildren;`)();
  const [a, b, c, d, newC] = ["a", "b", "c", "d", "new c"].map(node);
  set(parent, [a, b, c, d]);
  moved.length = 0;
  set(parent, [a, b, newC, d]);
  assert.deepEqual([parent.childNodes.map(({ name }) => name), moved], [["a", "b", "new c", "d"], ["new c"]]);
  moved.length = 0;
  set(parent, [b, d]);
  assert.deepEqual([parent.childNodes.map(({ name }) => name), moved], [["b", "d"], []]);

  const panel = { scrollTop: 900 };
  let top = 400;
  const hold = new Function("els", "checklistKeyed", "getComputedStyle", "document", `${block("function holdChecklistPlace")}return holdChecklistPlace;`)(
    { checklistPanel: panel }, () => ({ getBoundingClientRect: () => ({ top }) }), () => ({ overflowY: "auto" }), {});
  const back = hold("state:x");
  panel.scrollTop = 0;
  top = 430;
  back();
  assert.equal(panel.scrollTop, 930);
  // on a large screen the panel is zoomed: 39 on the screen are 30 in it
  Object.assign(panel, { scrollTop: 900, currentCSSZoom: 1.3 });
  top = 400;
  const backZoomed = hold("state:x");
  top = 439;
  backZoomed();
  assert.equal(Math.round(panel.scrollTop), 930);
});

test("a type ticked by mistake takes the Sparkling it brought with it again; one ticked for itself stays", () => {
  const completed = new Set();
  const view = { kept: new Set(), sparklingByType: new Set() };
  const set = (id, on) => (on ? completed.add(id) : completed.delete(id));
  const entry = { completion_states: [{ id: "standard" }, { id: "sparkling" }, { id: "type-1", counts_toward_total: false }, { id: "type-2", counts_toward_total: false }] };
  const update = new Function("state", "checklistView", "setCompletion", "setLinkedCompletion", "checklistSparklingStateId", "checklistStateCounts",
    "persistLocalTracking", "isMapPinChecklistEntry", "refreshLuminCompletionViews", "renderChecklist", "renderSettings",
    `${block("function updateChecklistCompletion")}return updateChecklistCompletion;`)(
    { completed }, view, set, set, () => "sparkling", (one) => one.counts_toward_total !== false, () => {}, () => false, () => {}, () => {}, () => {});
  const tick = (index, on) => { update(entry, entry.completion_states[index], on); return [...completed].sort(); };
  assert.deepEqual(tick(2, true), ["sparkling", "type-1"]);
  assert.ok(view.kept.has("sparkling"), "the card stays under \"Only what is missing\"");
  assert.deepEqual(tick(3, true), ["sparkling", "type-1", "type-2"]);
  assert.deepEqual(tick(2, false), ["sparkling", "type-2"]);
  assert.deepEqual(tick(3, false), []);
  tick(1, true);
  tick(2, true);
  assert.deepEqual(tick(2, false), ["sparkling"]);
});

test("the search reads what a find holds and its quest, not the site's own ids", () => {
  const matches = (entry, word) => new Function("state", "searchHits", "searchText", "checklistAreaName", "checklistContents", "checklistStateCounts",
    `${block("function checklistEntryMatches")}return checklistEntryMatches;`)(
    { checklistSearch: [word] }, (text, words) => words.some((one) => text.includes(one)), (parts) => parts.flat().filter(Boolean).join(" ").toLowerCase(),
    () => "Nimbus Fields", (line) => line, () => true)(entry);
  const chest = { id: "chest:country-of-time:1", name: "Precious Chest", coordinate_key: "country-of-time:1", rewards: "4\u00d7 Growth Bud", quest_name: "Chat with Johnny." };
  assert.deepEqual(["growth bud", "johnny", "nimbus", "time"].map((word) => matches(chest, word)), [true, true, true, false]);
});

test("a tab takes over what another tab saved, so its next save doesn't undo it", () => {
  const app = readFileSync(new URL("../public/explorer/app.js", import.meta.url), "utf8").replaceAll("\r\n", "\n");
  const from = app.indexOf("function followOtherTabs");
  const source = app.slice(from, app.indexOf("\n}\n", from) + 3);
  const window = globalThis;
  new Function("window", readFileSync(new URL("../public/explorer/progress-storage.js", import.meta.url), "utf8"))(window);
  const stored = { c: JSON.stringify(["mine-old", "theirs"]), d: JSON.stringify({ theirs: [1, 20], gone: [0, 30] }), t: "[]" };
  window.localStorage = { getItem: (key) => stored[key] ?? null, setItem() {} };
  const keys = { current: { tracking: "t", completed: "c", preferences: "p", completedChanges: "d" }, legacy: { tracking: "lt", completed: "lc", preferences: "lp" } };
  const state = { completed: new Set(["mine-old", "mine", "gone"]), completedChanges: { mine: [1, 25], gone: [1, 10] } };
  const follow = new Function("window", "PROGRESS_STORAGE_KEYS", "state", "refreshLuminCompletionViews", "refreshVisibility", "forgetChecklistTicks", `${source}return followOtherTabs;`)(
    window, keys, state, () => {}, () => {}, () => {});
  follow({ key: "p", newValue: null });
  assert.equal(state.completed.size, 3);
  follow({ key: "d", newValue: stored.d });
  assert.deepEqual([...state.completed].sort(), ["mine", "mine-old", "theirs"]);
  // a reset in the other tab empties this one too
  follow({ key: "c", newValue: null });
  assert.deepEqual([state.completed.size, state.completedChanges], [0, {}]);
});

test("an area counts Lumin, not finds: an Omega's first clear is 2, as in the tile's number", () => {
  const progress = new Function("isDeveloperOverlayEntry", "checklistEntryDone", "checklistCompletionStateQuantity",
    `${block("function checklistFindProgress")}return checklistFindProgress;`)(() => false, (entry) => entry.done, (one) => one.quantity ?? 1);
  const find = (category, quantity, done) => ({ category, done, completion_states: [{ quantity }] });
  assert.deepEqual(progress([find("ambers", 2, true), find("ambers", undefined, false), find("chests", 5, true)]), { completed: 3, total: 4 });
});

test("a chest's contents write their numbers the language's way", () => {
  const contents = new Function("window", "formatNumber", `${block("function checklistContents")}return checklistContents;`)(
    { AniipediaI18n: { translate: (text) => text } }, (value) => Number(value).toLocaleString("de-DE"));
  assert.equal(contents("15,000\u00d7 Credits, 4\u00d7 Growth Bud"), "15.000\u00d7 Credits, 4\u00d7 Growth Bud");
});
