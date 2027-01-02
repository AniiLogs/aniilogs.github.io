import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { collectionLists, collectionSummary } from "../src/index.js";

// The Checklists page's collections (public/explorer/checklist-collections.js): the lists of
// data/checklist_collections.json beside the map's finds, and the Journal pages without a place on the map.
const source = readFileSync(new URL("../public/explorer/checklist-collections.js", import.meta.url), "utf8");
const page = readFileSync(new URL("../public/explorer/checklist.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../public/explorer/index.html", import.meta.url), "utf8");
const worker = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

const DATA = {
  tiles: { image: "assets/checklist/pictures.webp", columns: 16, count: 40 },
  lists: [
    { id: "badges", label: ["Badges", "1"], parts: [{ id: "path", label: ["A path", "2"], groups: [{ id: "path-1", label: ["Plains", "3"] }] }] },
    { id: "wardrobe", label: ["Appearance", "4"], points: ["Style Points", "5"], parts: [{ id: "clothes", label: ["Clothing", "6"], groups: [{ id: "top", label: ["Top", "7"] }] }] },
  ],
  entries: [
    { id: "badge:1", group: "path-1", name: ["Skypasture", "8"], how: [["Defeat the Alpha", "9"]], title: ["Drifting", "10"] },
    { id: "wear:1", group: "top", name: ["Shirt", "11"], body: "f", points: 60 },
    { id: "wear:2", group: "top", name: ["Shirt", "12"], body: "m", points: 60 },
    { id: "wear:3", group: "top", name: ["Cap", "13"], points: 10 },
    { id: "page:1", group: "journal-writings", name: ["A letter", "14"], page: [2, 9] },
    { id: "lost:1", group: "nowhere", name: ["Nothing", "15"] },
  ],
};

function collections(texts = {}, search = []) {
  const stored = new Map();
  const context = vm.createContext({
    Object, Map, Set, Math, String,
    window: { AniipediaI18n: { translateUid: (uid, text) => texts[uid] || text } },
    localStorage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) },
    state: { checklistSearch: search }, ACTIVE_CHARACTER: "", JSON, renderChecklist: () => {},
    searchText: (parts) => parts.flat().join(" ").toLowerCase(),
    searchHits: (text, words) => words.every((word) => text.includes(word)),
    changeChecklistView: () => {},
  });
  vm.runInContext(source, context);
  context.data = structuredClone(DATA);
  vm.runInContext("readChecklistCollections(data)", context);
  return { run: (code) => vm.runInContext(code, context), stored };
}
const plain = (value) => JSON.parse(JSON.stringify(value));

test("each row goes to its list, a Journal page without a place to the Journal, a row of no group nowhere", () => {
  const { run } = collections();
  assert.deepEqual(plain(run('checklistCollectionEntries("badges").map((entry) => entry.id)')), ["badge:1"]);
  assert.deepEqual(plain(run('checklistCollectionEntries("wardrobe").map((entry) => entry.id)')), ["wear:1", "wear:2", "wear:3"]);
  const [letter] = plain(run("checklistCollections.pages"));
  assert.deepEqual([letter.category, letter.journal_part, letter.map_id, letter.source_label], ["journal", "writings", "no-place", "Page 2 / 9"]);
  assert.deepEqual(letter.completion_states, [{ id: "page:1", label: "Collected" }]);
});

test("the wardrobe shows a female or a male character's pieces, and keeps the choice", () => {
  const { run, stored } = collections();
  run('setChecklistWearer("m")');
  assert.deepEqual(plain(run('checklistCollectionEntries("wardrobe").map((entry) => entry.id)')), ["wear:2", "wear:3"]);
  assert.equal(stored.get("aniilogs.checklist.wearer"), "m");
  run('setChecklistWearer("")');
  assert.equal(run('checklistCollectionEntries("wardrobe").length'), 3);
});

test("a text the game writes twice, for a female and a male player, shows both", () => {
  const { run } = collections({ 99: "{playerGender, select, female{Eierkaiserin} other{Eierkaiser}}" });
  assert.equal(run('checklistGameText(["x", "99"])'), "Eierkaiserin / Eierkaiser");
  assert.equal(run('checklistGameText(["Titles"])'), "Titles");
});

test("a search finds a row by its name in English and in the site's language, by what it asks for, its title and its group", () => {
  for (const word of ["skypasture", "himmelsweide", "alpha", "drifting", "plains", "badges"]) {
    assert.equal(collections({ 8: "Himmelsweide" }, [word]).run('checklistCollectionMatches(checklistCollections.byList.get("badges")[0])'), true, word);
  }
  assert.equal(collections({}, ["wheat"]).run('checklistCollectionMatches(checklistCollections.byList.get("badges")[0])'), false);
});

test("the page loads the script and the server gives out its data", () => {
  assert.match(html, /<script defer src="\.\/checklist\.js\?v=[^"]+"><\/script>\s+<script defer src="\.\/checklist-collections\.js\?v=/u);
  assert.match(worker, /"checklist_collections\.json",/u);
  assert.match(source, /contentUrl\("\.\/data\/checklist_collections\.json"\)/u);
  assert.match(page, /if \(checklistCollections\.byList\.has\(category\)\) return checklistCollectionEntries\(category\);/u);
});

test("the server takes the progress of a player who ticked everything", () => {
  const limit = Number(/const MAX_PROGRESS_BYTES = (\d+) \* 1024;/u.exec(worker)[1]) * 1024;
  // some 8,700 ids today (Aniimo with their Sparkling types, finds, collections), each kept twice
  const ids = Array.from({ length: 9000 }, (_, index) => `aniimo:1001100:sparkling-type-number-${String(index).padStart(5, "0")}`.slice(0, 40));
  const progress = JSON.stringify({ completed: ids, completedChanges: Object.fromEntries(ids.map((id) => [id, [1, 1766712345678]])) });
  assert.ok(progress.length < limit, `${progress.length} of ${limit}`);
  assert.ok(limit < 2_000_000, "a D1 row holds 2 MB");
});

const LISTS = { entries: [
  { id: "badge:1" }, { id: "badge:2" }, { id: "title:1" }, { id: "egg:1" }, { id: "home:1" }, { id: "avatar:1" }, { id: "frame:1" }, { id: "card:1" }, { id: "page:1" },
  { id: "wear:both", points: 10 }, { id: "wear:f1", body: "f", points: 60 }, { id: "wear:f2", body: "f", points: 60 }, { id: "wear:m1", body: "m", points: 20 },
  { id: "unheard:1" },
] };
const JOURNAL = { entries: [
  { category: "journal", completion_states: [{ id: "pin:page-a:collected" }] },
  { category: "journal", completion_states: [{ id: "pin:page-b:collected", legacy_completion_ids: ["pin:page-b-old:collected"] }] },
] };
test("the profile counts the Journal's pages: all that a find holds, and one that lies in two places once", () => {
  const row = (id, pages) => ({ category: "journal", journal_pages: pages, completion_states: [{ id }] });
  const journal = (...ticked) => totals(ticked, { entries: [row("a", [1, 2, 3]), row("b", [7]), row("c", [7])] }).at(-1).slice(1);
  assert.deepEqual([journal(), journal("a"), journal("c", "page:1")], [[0, 5], [3, 5], [2, 5]]);
});

const totals = (ticked, checklist = JOURNAL, lists = collectionLists(LISTS)) =>
  collectionSummary(ticked, checklist, {}, lists).lists?.map(({ id, ...numbers }) => [id, ...Object.values(numbers)]);

test("the profile's totals: every list in the page's order, only ids a list has, a Journal page also under its old id", () => {
  assert.deepEqual(totals(["badge:1", "badge:999", "title:1", "frame:1", "card:1", "page:1", "pin:page-b-old:collected", "unheard:1"]), [
    ["badges", 1, 2], ["titles", 1, 1], ["egg-showcase", 0, 1], ["home-index", 0, 1], ["wardrobe", 0, 3, 0, 130], ["avatars", 2, 3], ["journal", 2, 3],
  ]);
});

test("the wardrobe's total: what both characters wear, and the side with more ticks; with none, the larger side", () => {
  const wardrobe = (...ticked) => totals(ticked).find(([id]) => id === "wardrobe").slice(1);
  assert.deepEqual(wardrobe(), [0, 3, 0, 130]);
  assert.deepEqual(wardrobe("wear:m1", "wear:both"), [2, 2, 30, 30]);
  assert.deepEqual(wardrobe("wear:f1", "wear:f2", "wear:m1"), [2, 3, 120, 130]);
});

test("without the lists' file, or the checklist's, the summary has no lists at all", () => {
  assert.equal(totals(["badge:1"], JOURNAL, null), undefined);
  assert.equal(totals(["badge:1"], null), undefined);
  assert.equal(collectionLists({}), null);
  assert.equal("lists" in collectionSummary(["badge:1"], JOURNAL), false);
});

test("a picture that isn't there leaves its place to the name", () => {
  const listeners = {};
  const made = (tag) => ({ tag, classList: { toggle() {} }, dataset: {}, children: [], append(...parts) { this.children.push(...parts); },
    addEventListener(name, run) { (listeners[tag] ||= {})[name] = run; }, remove() { this.gone = true; } });
  const { run } = collections();
  const piece = run("(stubs) => { Object.assign(globalThis, stubs); return checklistPiece; }")({
    checklistEntryDone: () => false, checklistElement: made, makeIcon: () => made("img"), updateChecklistCompletion() {}, checklistTickedByALogs: () => false, checklistGameElement: made });
  const entry = (more) => ({ id: "home:" + JSON.stringify(more), text: ["A speaker", "1"], completion_states: [{ id: "home:1" }], ...more });
  const [icon] = piece(entry({ icon: "assets/gone.png" })).children;
  assert.equal(icon.tag, "img");
  listeners.img.error();
  assert.equal(icon.gone, true);
  assert.deepEqual(piece(entry({})).children.map((child) => child.tag), ["span", "input"]);
});

test("an area's Aniimo have ticks of their own, apart from the form's, and its rewards at the counts the game asks for", () => {
  const { run } = collections();
  run('globalThis.checklistEntriesForCategory = () => [["1", "Nimbi"], ["2", "Skippy"]].map(([id, name]) => ({ id: "aniimo:" + id, form_id: id, name, form_label: "Basic Form", icon: "i", research_country: { id: "w", name: "Plains" } }))');
  run('data.areas = [{ id: "20200", world: "w", name: ["Nimbus Fields", "20"], forms: ["2", "1"], steps: [[1, [[500, ["Safaris", "21"]]]]] }, { id: "9", world: "w", name: ["Later", "22"], forms: ["1", "3"], steps: [] }]; readChecklistCollections(data)');
  const rows = plain(run("checklistCollections.areaList.entries.map((entry) => [entry.completion_states[0].id, entry.name, entry.category, entry.place.group.id])"));
  assert.deepEqual(rows, [["area-aniimo:20200:2", "Skippy", "aniimo", "area-20200"], ["area-aniimo:20200:1", "Nimbi", "aniimo", "area-20200"]]);
  // it is no list of its own: the tiles and the profile's lists stay as they are
  assert.deepEqual(plain(run("checklistCollections.lists.map((list) => list.id)")), ["badges", "wardrobe"]);
  assert.equal(run('formatNumber = String, checklistRewards([[500, ["Safaris", "21"]], [1, ["Egg", "22"]]])'), "500× Safaris, 1× Egg");
});

test("a Sanctum's chests stand where the Sanctum does, one tick for all of them", () => {
  const { run } = collections();
  run('sanctum = { id: "s", kind: "lumin_sanctum", name: "Sanctum: One", map_id: "m", x: 1, y: 2, large_area_id: "5", icon: "i" }; checklistEntriesForCategory = () => [sanctum]');
  run('data.sanctum_chests = [{ id: "sanctum-chests:1", at: "s", chests: 4, rewards: [] }, { id: "sanctum-chests:2", at: "gone", chests: 1, rewards: [] }]; readChecklistCollections(data)');
  const [row, ...more] = plain(run("checklistSanctumChests()"));
  assert.equal(more.length, 0);
  assert.deepEqual([row.category, row.source_label, row.large_area_id, row.x, row.completion_states[0].quantity], ["chests", "4 chests", "5", 1, 4]);
  assert.equal(run("checklistSanctumChests()[0] === checklistSanctumChests()[0]"), true);
});

test("a pair of two names shows the name and picture of whose wardrobe it is, both names for everyone, and is found by either", () => {
  const { run } = collections();
  const pair = '{ text: ["Hat", "20"], icon: "hat.png", looks: { f: { name: ["Tiara", "21"], icon: "tiara.png" }, m: { name: ["Hat", "20"], icon: "hat.png" } } }';
  const look = () => plain(run(`(({ names, picture }) => [names.map((name) => name[0]), picture.icon])(checklistLook(${pair}))`));
  assert.deepEqual(look(), [["Hat", "Tiara"], "hat.png"]);
  run('setChecklistWearer("f")');
  assert.deepEqual(look(), [["Tiara"], "tiara.png"]);
  run('setChecklistWearer("m")');
  assert.deepEqual(look(), [["Hat"], "hat.png"]);
  assert.deepEqual(plain(run('checklistLook({ text: ["Cap", "22"], icon: "cap.png" }).names')), [["Cap", "22"]]);
  for (const word of ["tiara", "hat"]) {
    const found = collections({}, [word]);
    assert.equal(found.run(`checklistCollectionMatches({ ...${pair}, place: { list: { label: [""] }, part: { label: [""] }, group: { label: [""] } } })`), true);
  }
});

test("a moving frame stands still, moves under the mouse or a tap on its picture, and keeps the still one without its file", () => {
  const { run } = collections();
  const target = () => { const on = {}; return { on, addEventListener: (name, act) => { on[name] = act; }, classList: { add() {} } }; };
  const files = []; const timers = [];
  const add = new Function("contentUrl", "Image", "window", "setTimeout", "clearTimeout", "CHECKLIST_MOVES_FOR",
    `${source.replaceAll("\r", "").match(/function addChecklistMotion[\s\S]*?\n\}\n/u)[0]}return addChecklistMotion;`)(
    (path) => path, function File() { const file = target(); files.push(file); return file; }, { matchMedia: () => ({ matches: false }) },
    (act) => timers.push(act), () => {}, 1);
  const piece = target(); const picture = { ...target(), src: "still.webp" };
  add(piece, picture, { moving: "moving.webp" });
  assert.equal(files.length, 0);                              // asked for only when it is wanted
  piece.on.pointerenter({ pointerType: "mouse" });
  assert.equal(picture.src, "still.webp");                    // (not there yet, or not at all)
  files[0].on.load();
  assert.equal(picture.src, "./moving.webp");
  piece.on.pointerleave({ pointerType: "mouse" });
  assert.equal(picture.src, "still.webp");
  let held = 0;
  picture.on.pointerdown({ pointerType: "mouse" });
  picture.on.click({ preventDefault: () => { held += 1; } });
  assert.equal(held, 0);                                      // a click with the mouse ticks the row
  picture.on.pointerdown({ pointerType: "touch" });
  picture.on.click({ preventDefault: () => { held += 1; } });
  files[1].on.load();
  assert.deepEqual([held, picture.src], [1, "./moving.webp"]);
  timers.at(-1)();
  assert.equal(picture.src, "still.webp");
  assert.equal(run("typeof addChecklistMotion"), "function");
});

test("clothes follow the character: its pieces and names, also with both shown; another choice is for the visit", () => {
  const { run, stored } = collections();
  const names = () => plain(run('checklistLook({ text: ["Hat", "20"], looks: { f: { name: ["Tiara", "21"] }, m: { name: ["Hat", "20"] } } }).names.map((name) => name[0])'));
  const pieces = () => plain(run('checklistCollectionEntries("wardrobe").map((entry) => entry.id)'));
  run('setChecklistWearer("m")');                                   // (chosen here before a character was known)
  assert.equal(stored.get("aniilogs.checklist.wearer"), "m");
  run('ACTIVE_CHARACTER = "11"; rememberCharacterGender("11", "female"); rememberCharacterGender("22", "male")');
  assert.deepEqual([names(), pieces()], [["Tiara"], ["wear:1", "wear:3"]]);
  run('setChecklistWearer("")');
  assert.deepEqual([names(), pieces()], [["Tiara"], ["wear:1", "wear:2", "wear:3"]]);
  run('setChecklistWearer("m")');
  assert.deepEqual([names(), pieces()], [["Hat"], ["wear:2", "wear:3"]]);
  run('ACTIVE_CHARACTER = "22"');                                   // another character: its own again
  assert.deepEqual([names(), pieces()], [["Hat"], ["wear:2", "wear:3"]]);
  run('checklistCollections.wearer = null; checklistCollections.genders = null; ACTIVE_CHARACTER = "11"');      // the next visit
  assert.deepEqual([names(), pieces()], [["Tiara"], ["wear:1", "wear:3"]]);
  run('rememberCharacterGender("11", null); localStorage.setItem("aniilogs.checklist.wearer", "")');
  assert.deepEqual([names(), pieces()], [["Hat", "Tiara"], ["wear:1", "wear:2", "wear:3"]]);
});
