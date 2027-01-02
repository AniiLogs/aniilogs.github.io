import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

// The Checklists page's finds by area: an area is its number, not its name; every find has one place in one group and one
// number, the same whatever is ticked; and the page works without the maps' file.
const code = readFileSync(new URL("../public/explorer/checklist.js", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const block = (start) => {
  const from = code.indexOf(start);
  assert.ok(from >= 0, start);
  // (a one-line arrow function ends with its line)
  return start.startsWith("const ") ? code.slice(from, code.indexOf("\n", from) + 1) : code.slice(from, code.indexOf("\n}\n", from) + 3);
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
  const names = ["function checklistCompletionStateQuantity", "const checklistPages", "let checklistSamePages", "function checklistEntryDone", "function checklistFindProgress", "function checklistFinds", "function checklistFindGroups",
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

test("Sparkling comes with the first of its types and goes with the last; by itself it opens them", () => {
  const completed = new Set();
  const view = { kept: new Set(), openTypes: new Set(), asksType: "" };
  const set = (id, on) => (on ? completed.add(id) : completed.delete(id));
  const form = (id, kinds) => ({ id, completion_states: kinds.map((kind) => ({ id: `aniimo:${id}:${kind}` })) });
  let drawn = 0;
  const update = new Function("state", "checklistView", "setCompletion", "setLinkedCompletion", "persistLocalTracking", "isMapPinChecklistEntry",
    "refreshLuminCompletionViews", "renderChecklist", "renderSettings",
    `const checklistSamePageIds = () => [], checklistTickedByALogs = () => false;\n${block("function checklistSparklingTypes")}${block("function checklistSparklingStateId")}${block("function updateChecklistCompletion")}return updateChecklistCompletion;`)(
    { completed }, view, set, set, () => {}, () => false, () => {}, () => { drawn += 1; }, () => {});
  const entry = form("7", ["standard", "sparkling", "type1", "type10", "dazzling", "shadow"]);
  const tick = (kind, on, one = entry) => {
    update(one, one.completion_states.find(({ id }) => id.endsWith(`:${kind}`)), on);
    return [...completed].map((id) => id.split(":").pop()).sort();
  };
  // not without a type: a tap opens them, and says so
  assert.deepEqual(tick("sparkling", true), []);
  assert.deepEqual([view.openTypes.has("7"), view.asksType, drawn], [true, "7", 1]);
  assert.deepEqual(tick("type10", true), ["sparkling", "type10"]);
  assert.ok(view.kept.has("aniimo:7:sparkling"), "the card stays under \"Only what is missing\"");
  assert.equal(view.asksType, "", "answered");
  assert.deepEqual(tick("shadow", true), ["shadow", "sparkling", "type10"]);
  // with a type it stays
  assert.deepEqual(tick("sparkling", false), ["shadow", "sparkling", "type10"]);
  assert.equal(view.asksType, "7");
  assert.deepEqual(tick("type10", false), ["shadow", "sparkling"]);
  assert.deepEqual(tick("shadow", false), []);
  assert.deepEqual(tick("standard", true), ["standard"]);
  tick("standard", false);
  // one that was ticked without a type before can be taken away
  completed.add("aniimo:7:sparkling");
  assert.deepEqual(tick("sparkling", false), []);
  // Irisalis and Tempestra have no types
  const transmog = form("1021300", ["standard", "sparkling"]);
  assert.deepEqual(tick("sparkling", true, transmog), ["sparkling"]);
  assert.deepEqual(tick("sparkling", false, transmog), []);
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
  let saves = 0;
  const follow = new Function("window", "PROGRESS_STORAGE_KEYS", "state", "refreshLuminCompletionViews", "refreshVisibility", "forgetChecklistTicks",
    "carryOldCompletionTicks", "persistLocalTracking", `${source}return followOtherTabs;`)(
    window, keys, state, () => {}, () => {}, () => {}, () => state.completed.has("theirs") && Boolean(state.completed.add("theirs-now")), () => { saves += 1; });
  follow({ key: "p", newValue: null });
  assert.equal(state.completed.size, 3);
  follow({ key: "d", newValue: stored.d });
  // (and a tick it saved under an old id is carried over and kept)
  assert.deepEqual([[...state.completed].sort(), saves], [["mine", "mine-old", "theirs", "theirs-now"], 1]);
  // a reset in the other tab empties this one too
  follow({ key: "c", newValue: null });
  assert.deepEqual([state.completed.size, state.completedChanges], [0, {}]);
});

test("an area counts Lumin, not finds: an Omega's first clear is 2, as in the tile's number", () => {
  const progress = new Function("isDeveloperOverlayEntry", "checklistEntryDone", "checklistCompletionStateQuantity",
    `${block("const checklistPages")}${block("function checklistFindProgress")}return checklistFindProgress;`)(() => false, (entry) => entry.done, (one) => one.quantity ?? 1);
  const find = (category, quantity, done) => ({ category, done, completion_states: [{ quantity }] });
  assert.deepEqual(progress([find("ambers", 2, true), find("ambers", undefined, false), find("chests", 5, true)]), { completed: 3, total: 4 });
  // a Sanctum's row stands for all its chests
  assert.deepEqual(progress([{ ...find("chests", 4, true), kind: "sanctum_chests" }, find("chests", undefined, false)]), { completed: 4, total: 5 });
  // the Journal counts pages: a find with three is 3, and a page that lies in two places is one
  const page = (pages, done) => ({ ...find("journal", undefined, done), journal_pages: pages });
  assert.deepEqual(progress([page([1, 2, 3], true), page([7], false), page([7], true), { ...find("journal", undefined, true), id: "page:9" }]), { completed: 5, total: 5 });
});

test("a Journal page that lies in several places is done with one tick, and open again with one untick", () => {
  const row = (id, pages) => ({ category: "journal", journal_pages: pages, completion_states: [{ id }] });
  const [here, there, other] = [row("a", [7]), row("b", [7]), row("c", [7, 8])];
  const completed = new Set();
  const set = (id, on) => (on ? completed.add(id) : completed.delete(id));
  const { done, update } = new Function("state", "checklistView", "setLinkedCompletion", "checklistSparklingStateId", "checklistStateCounts",
    "persistLocalTracking", "isMapPinChecklistEntry", "refreshLuminCompletionViews",
    `const checklistTickedByALogs = () => false;\n${block("const checklistPages")}${block("let checklistSamePages")}${block("function checklistEntryDone")}${block("function checklistSparklingTypes")}${block("function updateChecklistCompletion")}
    return { done: checklistEntryDone, update: updateChecklistCompletion };`)(
    { completed, checklistData: { entries: [here, there, other] } }, { kept: new Set(), openTypes: new Set(), asksType: "" }, set, () => "", () => true, () => {}, () => true, () => {});
  update(here, here.completion_states[0], true);
  assert.deepEqual([here, there, other].map(done), [true, true, false]);
  assert.deepEqual([...completed], ["a"]);
  update(there, there.completion_states[0], false);
  assert.deepEqual([[here, there, other].map(done), completed.size], [[false, false, false], 0]);
});

test("a chest's contents write their numbers the language's way", () => {
  const contents = new Function("window", "formatNumber", `${block("function checklistContents")}return checklistContents;`)(
    { AniipediaI18n: { translate: (text) => text } }, (value) => Number(value).toLocaleString("de-DE"));
  assert.equal(contents("15,000\u00d7 Credits, 4\u00d7 Growth Bud"), "15.000\u00d7 Credits, 4\u00d7 Growth Bud");
});

test("a save the account refuses for its size is said where the page says where progress is kept, until a save fits again", () => {
  const app = readFileSync(new URL("../public/explorer/app.js", import.meta.url), "utf8").replaceAll("\r\n", "\n");
  const part = (start) => app.slice(app.indexOf(start), app.indexOf("\n}\n", app.indexOf(start)) + 3);
  const state = { cloudSyncTooBig: false };
  let drawn = 0;
  const { status, note } = new Function("state", "renderSettings", "renderChecklistHubStatus",
    `${part("function cloudSyncStatus")}${part("function noteCloudSyncTooBig")}return { status: cloudSyncStatus, note: noteCloudSyncTooBig };`)(state, () => { drawn += 1; }, () => {});
  assert.equal(status(), "Synced with your account");
  note(true); note(true);
  assert.match(status(), /^Too much progress/u);
  note(false);
  assert.deepEqual([status(), drawn], ["Synced with your account", 2]);
  assert.match(app, /else noteCloudSyncTooBig\(response\.status === 413\);/u);
  // both the server's own limits answer 413
  const server = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(server, /413/u);
});

test("under a world's Lumin stands what they are for; more than a goal asks for still reads as the goal", () => {
  const element = (tag, className, text) => ({ text, className, children: [], append(...more) { this.children.push(...more); } });
  const at = code.indexOf("const LUMIN_GOALS");
  const { goals, draw } = new Function("checklistElement", "checklistGameElement", "checklistFact", "formatNumber",
    `${code.slice(at, code.indexOf("\n});\n", at) + 5)}${block("function renderChecklistLuminGoals")}return { goals: LUMIN_GOALS, draw: renderChecklistLuminGoals };`)(
    element, (tag, className, [text]) => element(tag, className, text),
    (label, completed, total) => ({ parts: [], firstChild: { replaceWith(...parts) { this.parts = parts; } }, count: `${completed} / ${total}` }), String);
  const line = draw(goals["country-of-time"], 170, 202).children;
  assert.deepEqual([line[0].count, line[1].count, line[2].text], ["150 / 150", "170 / 200", "202 can be found."]);
  assert.deepEqual(Object.values(goals).map((pair) => pair.map(([, amount]) => amount)), [[150, 200], [100, 100]]);
});
