// Developer Mode on the AniiLogs: released forms get their unverified details, extra forms come after them, and
// nobody else is given either. Made-up data only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const app = readFileSync(new URL("../public/explorer/app.js", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const cut = (from, to) => { const start = app.indexOf(from); assert.ok(start >= 0, from); return app.slice(start, app.indexOf(to, start)); };

function page({ allowed, added = [], patches = [] }) {
  const entries = [{ id: "aniimo:1", detail_rows: [{ label: "One" }] }, { id: "aniimo:2" }];
  const context = {
    state: { sidebarView: "aniilog", aniilogData: { entries } },
    developerEntries: { aniilog: added, aniilogPatches: patches, checklist: [] },
    developerContentAllowed: () => allowed,
    visibleItemlogEntries: () => [], itemlogEntriesWithDeveloperOverlay: (list) => list,
  };
  vm.runInNewContext(`${cut("function applyDeveloperOverlay(", "\nfunction developerAvailabilityBadge")}
    ${cut("let aniilogOverlayMerge", "\n// Beta items:")}
    this.all = () => allCatalogEntriesForView("aniilog");`, context);
  return { entries, all: context.all, context };
}
const added = [{ id: "aniimo:test", availability: "unreleased" }];
const patches = [{ op: "patch", match: { id: "aniimo:1" }, append: { detail_rows: [{ label: "Two" }] }, availability: "unverified" }];

test("with the access: the details on the released form, the extra form at the end", () => {
  const { entries, all } = page({ allowed: true, added, patches });
  const list = all();
  assert.deepEqual(Array.from(list, (entry) => entry.id), ["aniimo:1", "aniimo:2", "aniimo:test"]);
  assert.deepEqual(Array.from(list[0].detail_rows, (row) => [row.label, row.availability]), [["One", undefined], ["Two", "unverified"]]);
  assert.equal(entries[0].detail_rows.length, 1, "the public data itself stays as it was");
  assert.equal(all(), list, "one list as long as nothing changes");
});

test("without the access: the public entries and nothing else", () => {
  const { entries, all } = page({ allowed: false, added, patches });
  assert.equal(all(), entries);
});

test("losing the access drops them again", () => {
  const { entries, all, context } = page({ allowed: true, added, patches });
  assert.equal(all().length, 3);
  context.developerEntries.aniilog = [];
  context.developerEntries.aniilogPatches = [];
  assert.equal(all(), entries);
});
