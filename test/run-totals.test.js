import assert from "node:assert/strict";
import test from "node:test";
import { pageOfRun, runDay, runTotals, runWon } from "../src/run-totals.js";

const at = Date.UTC(2026, 11, 29, 23, 30) / 1000;
const rows = [
  { submission_id: "a", kind: "interlink_run", outcome: "cleared", team_dps: 900, at },
  { submission_id: "b", kind: "interlink_run", outcome: "ended-early", team_dps: 1200, at: at - 60 },
  { submission_id: "c", kind: "interlink_run", outcome: "time-up", team_dps: null, at: at - 86400 },
  { submission_id: "d", kind: "sim_run", cleared: null, at: at - 86400 },
  { submission_id: "e", kind: "eggheist_match", cleared: 0, at: at - 86400 },
  { submission_id: "f", kind: "interlink_best", cleared: 1, at: at - 86400 },
];
const outcomeOf = (row) => row.outcome;

test("run totals: over the whole list, with the days in the viewer's time zone", () => {
  assert.deepEqual(runTotals(rows, { outcomeOf, best: new Set(["b", "x"]) }), {
    totals: { runs: 6, cleared: 3, best: 1, teamDps: 1200 },
    days: { "2026-12-29": { runs: 2, cleared: 2 }, "2026-12-28": { runs: 4, cleared: 1 } },
  });
  // an hour further east it is the next day already
  assert.deepEqual(Object.keys(runTotals(rows, { outcomeOf, shift: 3600 }).days), ["2026-12-30", "2026-12-29"]);
  assert.equal(runDay(at, 3600), "2026-12-30");
  // no run: no made-up numbers
  assert.deepEqual(runTotals([], { outcomeOf }).totals, { runs: 0, cleared: 0, best: 0, teamDps: null });
});

test("run totals: what counts as won; a menu best and a season rank are no runs", () => {
  assert.equal(runWon({ kind: "interlink_run" }, "invalid"), false);
  assert.equal(runWon({ kind: "interlink_run" }, "unconfirmed"), false);
  assert.equal(runWon({ kind: "eggheist_match", cleared: 1 }), true);
  assert.equal(runWon({ kind: "eggheist_match", cleared: null }), false);
  assert.equal(runWon({ kind: "interlink_best", cleared: 1 }), null);
  assert.equal(runWon({ kind: "eggheist_season" }), null);
});

test("run totals: the page a run is on", () => {
  const list = Array.from({ length: 45 }, (_, i) => ({ submission_id: `r${i}` }));
  assert.equal(pageOfRun(list, "r0", 20), 1);
  assert.equal(pageOfRun(list, "r20", 20), 2);
  assert.equal(pageOfRun(list, "r44", 20), 3);
  assert.equal(pageOfRun(list, "gone", 20), 1);
});
