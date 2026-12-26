import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

// The Checklists page's Journey Journal: its rows are the map's Journal pins (checklist_data.json, category "journal"),
// so a tick here is the pin's tick; one tab per part, named as the game names them.
const app = readFileSync(new URL("../public/explorer/checklist.js", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const words = (language) => JSON.parse(readFileSync(new URL(`../public/i18n/${language}/explorer.json`, import.meta.url), "utf8"));

function journalTabs(entries) {
  const from = app.indexOf("const JOURNAL_CHECKLIST_TABS");
  const code = app.slice(from, app.indexOf("\n}\n", from) + 3);
  return new Function("checklistEntriesForCategory", "state", `${code}; return { tabs: JOURNAL_CHECKLIST_TABS, list: journalChecklistEntries };`)(
    (category) => entries.filter((entry) => entry.category === category), { journalChecklistTab: "writings" });
}

test("each part's tab lists that part's pages only", () => {
  const { tabs, list } = journalTabs([
    { id: 1, category: "journal", journal_part: "writings" }, { id: 2, category: "journal", journal_part: "curio" },
    { id: 3, category: "journal", journal_part: "landscapes" }, { id: 4, category: "chests", journal_part: "curio" },
  ]);
  assert.deepEqual(tabs.map((tab) => [tab.label, list(tab.id).map((entry) => entry.id)]), [["Writings", [1]], ["Landscapes", [3]], ["Curio", [2]]]);
  assert.deepEqual(list().map((entry) => entry.id), [1]);
  assert.match(app, /journal: \{ tabs: JOURNAL_CHECKLIST_TABS, stateKey: "journalChecklistTab"/u);
});

test("the journal's words are the game's own in the site's languages", () => {
  const named = (language) => ["journey_journal", "writings", "landscapes", "curio"].map((id) => words(language)[`explorer.${id}`]);
  assert.deepEqual(named("en"), ["Journey Journal", "Writings", "Landscapes", "Curio"]);
  assert.deepEqual(named("de-DE"), ["Reisetagebuch", "Schriften", "Landschaften", "Kuriosität"]);
  assert.deepEqual(named("ja"), ["旅路メモ", "書物", "絵画", "珍品"]);
});
