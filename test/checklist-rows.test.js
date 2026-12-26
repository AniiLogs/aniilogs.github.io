import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

// The Checklists page's rows: where a pin is in words (never its raw coordinate key), the count in the settings, and ticks
// carried over from a row's old id.
const code = readFileSync(new URL("../public/explorer/checklist.js", import.meta.url), "utf8").replaceAll("\r\n", "\n");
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

test("a tick under a row's old id moves to the new one, and an untick since then stays", () => {
  const app = readFileSync(new URL("../public/explorer/app.js", import.meta.url), "utf8").replaceAll("\r\n", "\n");
  const run = (completed, completedChanges) => {
    const state = { completed: new Set(completed), completedChanges };
    new Function("state", "window", "persistLocalTracking", `${part("function migrateChecklistCompletionIds", app)}; return migrateChecklistCompletionIds;`)(
      state, {}, () => {})({ entries: [{ completion_states: [{ id: "new", legacy_completion_ids: ["old"] }] }] });
    return [state.completed.has("new"), state.completedChanges.new];
  };
  assert.deepEqual(run(["old"], {}), [true, undefined]);
  assert.deepEqual(run(["old"], { old: [1, 5] }), [true, [1, 5]]);
  assert.deepEqual(run(["old"], { old: [1, 5], new: [0, 9] }), [false, [0, 9]]);
  assert.deepEqual(run(["old"], { old: [1, 9], new: [0, 5] }), [true, [1, 9]]);
  assert.deepEqual(run([], { old: [0, 9] }), [false, undefined]);
});
