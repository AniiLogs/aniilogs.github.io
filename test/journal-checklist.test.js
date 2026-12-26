import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

// The Checklists page's Journey Journal: its rows are the map's Journal pins (checklist_data.json, category "journal"),
// so a tick here is the pin's tick; one group per part, named as the game names them.
const app = readFileSync(new URL("../public/explorer/checklist.js", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const words = (language) => JSON.parse(readFileSync(new URL(`../public/i18n/${language}/explorer.json`, import.meta.url), "utf8"));

test("each part's group holds that part's pages only", () => {
  const from = app.indexOf("const LUMIN_CHECKLIST_TABS");
  const code = app.slice(from, app.indexOf("\n});\n", app.indexOf("const CHECKLIST_SUB_TABS")) + 5);
  const { tabs, has } = new Function("isAncientChest", `${code}; return CHECKLIST_SUB_TABS;`)(() => false).journal;
  const pages = [{ id: 1, journal_part: "writings" }, { id: 2, journal_part: "curio" }, { id: 3, journal_part: "landscapes" }];
  assert.deepEqual(tabs.map((tab) => [tab.label, pages.filter((entry) => has(tab, entry)).map((entry) => entry.id)]),
    [["Writings", [1]], ["Landscapes", [3]], ["Curio", [2]]]);
});

test("the journal's words are the game's own in the site's languages", () => {
  const named = (language) => ["journey_journal", "writings", "landscapes", "curio"].map((id) => words(language)[`explorer.${id}`]);
  assert.deepEqual(named("en"), ["Journey Journal", "Writings", "Landscapes", "Curio"]);
  assert.deepEqual(named("de-DE"), ["Reisetagebuch", "Schriften", "Landschaften", "Kuriosität"]);
  assert.deepEqual(named("ja"), ["旅路メモ", "書物", "絵画", "珍品"]);
});
