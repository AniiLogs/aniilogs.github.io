import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ALOGS_TICKS } from "../src/alogs-ticks.js";

await import("../public/explorer/alogs-ticks.js");

// The ticks only aLogs makes (public/explorer/alogs-ticks.js): one rule for the Checklists page and, in src/alogs-ticks.js, for the API. What the API does
// with it: progress-character.test.js.
const LOCK = globalThis.AniiLogsTicks;
const page = readFileSync(new URL("../public/explorer/checklist.js", import.meta.url), "utf8").replaceAll("\r", "");
const part = (name) => page.slice(page.indexOf(`\nfunction ${name}(`), page.indexOf("\n}\n", page.indexOf(`\nfunction ${name}(`)) + 3);
const line = (start) => page.split("\n").find((one) => one.startsWith(start));

const BY_ALOGS = ["badge:101003", "title:2001", "avatar:2", "frame:18", "card:8", "home:40000006", "egg:5900510", "wear:811134", "wear:851002", "page:112101",
  "aniimo:1005100:standard", "aniimo:1005100:sparkling", "aniimo:1005100:type10", "aniimo:1005100:shadow", "aniimo:1021300:standard"];
const BY_HAND = ["pin:country-of-time:chest:treasure:X:collected", "amber:sanctum:country-of-time:3000:X:collected", "sanctum-chests:300001", "area-aniimo:1:1005100",
  "aniimo-special:1037100:seen", "aniimo:1021300:sparkling", "aniimo:1064400:sparkling", "wear:831006", "wear:843026", "wear:711056", "wear:816026", "wear:813007", "wear:813018", "wear:813020", "wear:816122", ""];

test("switched off, every tick is made by hand as before", () => {
  assert.equal(LOCK.on, false);
  for (const id of [...BY_ALOGS, ...BY_HAND]) assert.equal(LOCK.only(id), false, id);
});

test("switched on: what aLogs reads is its own, the map and what it can't see stay with the player", (t) => {
  LOCK.on = true;
  t.after(() => { LOCK.on = false; });
  for (const id of BY_ALOGS) assert.equal(LOCK.only(id), true, id);
  for (const id of BY_HAND) assert.equal(LOCK.only(id), false, id);
});

test("the API's copy is the same rule, with the same switch", async () => {
  const rule = async (file) => (await readFileSync(new URL(file, import.meta.url), "utf8")).replaceAll("\r", "").split("\n").map((text) => text.trim())
    .filter((text) => text && !text.startsWith("//") && !["(() => {", "})();"].includes(text)).join("\n")
    .replace("globalThis.AniiLogsTicks =", "export const ALOGS_TICKS =");
  assert.equal(await rule("../public/explorer/alogs-ticks.js"), await rule("../src/alogs-ticks.js"));
  assert.equal(ALOGS_TICKS.on, LOCK.on);
});

test("the page makes and takes away only the ticks that are the player's, also with Tick all", (t) => {
  const set = [];
  const { update, all } = new Function("state", "checklistView", "setLinkedCompletion", "setCompletion", "persistLocalTracking", "renderChecklist", "renderSettings",
    "refreshLuminCompletionViews", "isMapPinChecklistEntry", "checklistSamePageIds", "checklistEntryDone", "checklistSparklingStateId", "checklistSparklingTypes",
    "checklistSpecialEntries", `${line("const checklistTickedByALogs")}${part("updateChecklistCompletion")}${part("tickChecklistGroup")}
    return { update: updateChecklistCompletion, all: tickChecklistGroup };`)(
    { completed: new Set() }, { kept: new Set(), openTypes: new Set() }, (id, done) => set.push([id, done]), () => {}, () => {}, () => {}, () => {}, () => {}, () => false,
    (entry) => [entry.id], () => false, () => "", () => [], () => []);
  const entry = (id) => ({ id, completion_states: [{ id }] });
  const tick = (id, done = true) => update(entry(id), { id }, done);
  LOCK.on = true;
  t.after(() => { LOCK.on = false; });
  tick("badge:1"); tick("badge:1", false); tick("wear:831006"); tick("pin:a");
  assert.deepEqual(set.splice(0), [["wear:831006", true], ["pin:a", true]]);
  all("group", ["wear:711067", "wear:711056"].map(entry));
  assert.deepEqual(set.splice(0), [["wear:711056", true]]);
  LOCK.on = false;
  tick("badge:1");
  assert.deepEqual(set, [["badge:1", true]]);
});
