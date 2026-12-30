import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

// The Checklists page's rows: where a pin is in words (never its raw coordinate key), the count in the settings, and ticks
// carried over from a row's old id.
const code = readFileSync(new URL("../public/explorer/checklist.js", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const app = readFileSync(new URL("../public/explorer/app.js", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const part = (start, text = code) => {
  const from = text.indexOf(start);
  assert.ok(from >= 0, start);
  return text.slice(from, text.indexOf("\n}\n", from) + 3);
};

const LUMIN = { category: "ambers", kind: "lumin_amber", source_type: "overworld", name: "Lumin Amber", source_label: "Lumin Amber",
  map_id: "country-of-time", map_label: "Breezy Plains", large_area_id: "21100", coordinate_key: "CURRENT_N1026_96_1145_44",
  completion_states: [{ id: "lumin" }] };
const CHEST = { category: "chests", kind: "treasure_chest", source_type: "chest", name: "Basic chest", source_label: "Basic chest",
  map_id: "country-of-time", map_label: "Breezy Plains", large_area_id: "21100", area_name: "Beast Fang Ridge",
  coordinate_key: "CURRENT_N1056_14_1382_88", completion_states: [{ id: "chest" }] };
const PAGE = { category: "journal", kind: "journal_page", source_type: "journal", name: "Aimo Core", source_label: "From a quest",
  map_id: "astra", map_label: "Astra", coordinate_key: "CURRENT_1_2", completion_states: [{ id: "page" }] };

test("a pin's row says its map and area, not its coordinate key; a Lumin's area comes from its area number", () => {
  const state = { checklistData: { entries: [LUMIN, CHEST, PAGE] } };
  const meta = new Function("state", "CHECKLIST_FIRST_REGION_ID", `${part("let checklistAreaNames")}${part("function checklistMetaText")}; return checklistMetaText;`)(state, "300001");
  assert.equal(meta(LUMIN), "Breezy Plains · Beast Fang Ridge");
  assert.equal(meta(CHEST), "Breezy Plains · Beast Fang Ridge");
  assert.equal(meta({ ...CHEST, kind: "lumin_amber", source_type: "quest", name: "Alpha Aniimo: Blazen", source_label: "Alpha first clear" }),
    "Alpha first clear · Breezy Plains · Beast Fang Ridge");
  assert.equal(meta(PAGE), "From a quest · Astra");                    // no area known: left out
});

test("the settings' count of checklist entries has every category", () => {
  const entries = [LUMIN, CHEST, PAGE, { category: "aniimo", completion_states: [{ id: "form" }, { id: "rare", counts_toward_total: false }] },
    { category: "badges", completion_states: [{ id: "badge" }] }];
  const state = { completed: new Set(["lumin", "chest", "page", "form", "rare", "badge", "elsewhere"]),
    checklistData: { entries, categories: ["aniimo", "ambers", "chests", "journal"].map((id) => ({ id })) } };
  const count = new Function("state", "checklistCollections", "checklistEntriesForCategory", "checklistSpecialEntries",
    `${part("function checklistCategories")}${part("function checklistStateCounts")}${part("function checklistCompletionStateIds")}${part("function completedChecklistCount")}; return completedChecklistCount;`)(
    state, { lists: [{ id: "badges" }] }, (category) => entries.filter((entry) => entry.category === category), () => []);
  assert.equal(count(), 5);
  assert.equal(count([CHEST]), 1);
});

const OLD_IDS = `${app.match(/^const OLD_COMPLETION_IDS = .*$/mu)[0]}
${["rememberOldCompletionIds", "carryOldCompletionTicks", "migrateChecklistCompletionIds", "migratePinCompletionIds", "setCompletion"]
    .map((name) => part(`function ${name}`, app)).join("")}`;

test("a tick under a row's old id moves to the new one, and an untick since then stays and clears the old id", () => {
  const run = (completed, completedChanges, then = () => {}) => {
    const state = { completed: new Set(completed), completedChanges };
    let saves = 0;
    const { load, set } = new Function("state", "window", "persistLocalTracking", `${OLD_IDS}; return { load: migrateChecklistCompletionIds, set: setCompletion };`)(
      state, {}, () => { saves += 1; });
    load({ entries: [{ completion_states: [{ id: "new", legacy_completion_ids: ["old", " "] }] }, { completion_states: [{ id: "plain" }] }] });
    then(set);
    return [[...state.completed].sort(), state.completedChanges, saves];
  };
  assert.deepEqual(run(["old"], {}), [["new", "old"], {}, 1]);
  assert.deepEqual(run(["old"], { old: [1, 5] }), [["new", "old"], { old: [1, 5], new: [1, 5] }, 1]);
  assert.deepEqual(run(["old"], { old: [1, 9], new: [0, 5] }), [["new", "old"], { old: [1, 9], new: [1, 9] }, 1]);
  assert.deepEqual(run([], { old: [0, 9] }), [[], { old: [0, 9] }, 0]);
  // an untick from before old ids were cleared with it: the old one goes now, at that untick's time
  assert.deepEqual(run(["old"], { old: [1, 5], new: [0, 9] }), [[], { old: [0, 9], new: [0, 9] }, 1]);
  // an untick now clears both, each with its time, and a tick sets the current id alone
  const [left, changes] = run(["old", "plain"], { old: [1, 5] }, (set) => set("new", false));
  assert.deepEqual(left, ["plain"]);
  assert.ok(changes.old[0] === 0 && changes.old[1] > 5 && changes.new[1] === changes.old[1]);
  assert.deepEqual(run([], {}, (set) => set("new", true))[0], ["new"]);
  assert.deepEqual(run(["old", "plain"], {}, (set) => set("plain", false))[0], ["new", "old"]);
});

test("a map pin's old id is read too, from its floor and from the map above, and after a sync", async () => {
  const state = { completed: new Set(["pin-old", "row-old"]), completedChanges: { "pin-old": [1, 5] }, tracking: new Map(), cloudSyncAuthenticated: true, cloudSession: "", cloudRefreshedAt: 0 };
  const saves = [];
  let account = {};
  const redraws = [];
  const page = new Function("state", "window", "persistLocalTracking", "spawnCompletionId", "CLOUD_SYNC_ENABLED", "readCloudProgress",
    "applyCloudProgress", "refreshLuminCompletionViews", "refreshVisibility", "showMainCharacter", "renderTracking", "authSessionToken", "ACTIVE_CHARACTER",
    `${OLD_IDS}${part("async function refreshCloudProgress", app)}; return { pins: migratePinCompletionIds, set: setCompletion, refresh: refreshCloudProgress };`)(
    state, {}, ({ sync = true } = {}) => saves.push(sync), (spawn) => spawn.id, true,
    async () => ({ progress: account }),
    (progress) => { state.completed = new Set([...state.completed, ...Object.keys(progress)]); Object.assign(state.completedChanges, progress); },
    () => redraws.push(1), () => {}, () => false, () => {}, () => "", "");
  page.pins(undefined);
  page.pins([{ id: "plain" }, { id: "", legacy_completion_ids: ["row-old"] }]);        // a pin that can't be marked
  assert.deepEqual([[...state.completed], saves], [["pin-old", "row-old"], []]);
  const pin = { id: "pin", legacy_completion_ids: ["pin-old"] };
  page.pins([pin]);
  page.pins([{ ...pin }]);
  assert.deepEqual([state.completed.has("pin"), state.completedChanges.pin, saves], [true, [1, 5], [true]]);
  page.set("pin", false);
  assert.deepEqual([...state.completed], ["row-old"]);
  // an older app ticks the old id again while the page is open: shown at once, and the account gets the current id
  account = { "pin-old": [1, Date.now() + 1000] };
  await page.refresh();
  assert.ok(state.completed.has("pin"));
  assert.deepEqual([saves, redraws.length], [[true, true], 1]);
  // nothing new: saved here only
  state.cloudRefreshedAt = 0;
  await page.refresh();
  assert.deepEqual([saves, redraws.length], [[true, true, false], 1]);
  // read as a map file arrives, before anything of it is drawn
  assert.match(app, /state\.mapDataCache\.set\(mapId, dataset\);\s*migratePinCompletionIds\(dataset\.spawns\);\s*if \(token !== state\.mapLoadToken/u);
});

test("no row's old id is another row's current one: clearing it would take that row's tick", () => {
  const window = {};
  new Function("window", readFileSync(new URL("../public/explorer/lumin-routes.js", import.meta.url), "utf8"))(window);
  const states = [...window.ANIILOGS_SANCTUM_LUMIN, ...window.ANIILOGS_MORPHLING_LUMIN].flatMap((entry) => entry.completion_states);
  const current = new Set(states.map((completionState) => completionState.id));
  const old = states.flatMap((completionState) => completionState.legacy_completion_ids || []);
  assert.ok(old.length > 0);
  assert.equal(new Set(old).size, old.length);
  assert.deepEqual(old.filter((id) => current.has(id)), []);
});

test("Sparkling through Transmog can be ticked, says so on its card, and is in no total", () => {
  const form = (id, extra) => ({ id: `aniimo:${id}`, category: "aniimo", kind: "aniimo_form", name: id, research_country: { id: "1000" },
    completion_states: [{ id: `aniimo:${id}:standard`, label: "Standard" }, { id: `aniimo:${id}:sparkling`, label: "Sparkling", ...extra }] });
  const irisalis = form("1021300", { counts_toward_total: false });
  const other = form("1", {});
  other.completion_states.push({ id: "aniimo:1:sparkling-1", label: "Type I", counts_toward_total: false });
  const state = { completed: new Set(["aniimo:1021300:sparkling", "aniimo:1:standard"]), checklistData: {} };
  const element = (tag, className, text = "") => ({ tag, className, text, children: [], dataset: {}, style: {}, attributes: {},
    classList: { add() {}, toggle() {} }, setAttribute() {}, append(...parts) { this.children.push(...parts); } });
  const names = ["checklistStateCounts", "checklistCompletionStateIds", "checklistCompletionStateQuantity", "checklistProgress", "renderChecklistCard",
    "checklistSparklingStateId", "renderChecklistSparklingSummary"];
  const page = new Function("state", "checklistElement", "checklistButton", "renderChecklistTick", "checklistView", "checklistCollections", "LUMIN_REGION_CAPS",
    "isDeveloperOverlayEntry", "makeIcon", "developerAvailabilityBadge", "appendChecklistAniimoLink", "checklistStateColumn", "formatNumber",
    `${names.map((name) => part(`function ${name}`)).join("")}; return { ${names.join(", ")} };`)(
    state, element, (className, text) => element("button", className, text), (entry, one, className) => element("tick", className, one.id),
    { openTypes: new Set() }, { worlds: [] }, {}, () => false, () => element("img", ""), () => null, () => {}, (entry, one) => one.id.split(":").pop(), String);
  assert.deepEqual(page.checklistProgress([irisalis]), { completed: 0, total: 1 });
  assert.deepEqual(page.checklistProgress([irisalis, other]), { completed: 1, total: 3 });
  assert.equal(page.renderChecklistSparklingSummary([irisalis, other], "1000").children[0].children[1].text, "0 / 1");
  assert.equal(page.renderChecklistSparklingSummary([irisalis], "1000"), null);

  const flat = (node) => [node, ...(node.children || []).flatMap(flat)];
  const card = flat(page.renderChecklistCard(irisalis));
  assert.deepEqual(card.filter(({ tag }) => tag === "tick").map(({ text }) => text), irisalis.completion_states.map(({ id }) => id));
  assert.deepEqual(card.find(({ className }) => className === "checklist-card-note").children.map(({ text }) => text), ["Only through Aniimo Transmog", "Not in the total"]);
  assert.ok(!card.some(({ className }) => className === "checklist-types-toggle"));           // no "Types 0 / 0"
  const plain = flat(page.renderChecklistCard(other));
  assert.ok(plain.some(({ className }) => className === "checklist-types-toggle"));
  assert.ok(!plain.some(({ className }) => className === "checklist-card-note"));
});
