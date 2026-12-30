import assert from "node:assert/strict";
import test from "node:test";
import { pageOfRun, runTotals, runWon, viewerClock } from "../src/run-totals.js";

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
  assert.deepEqual(Object.keys(runTotals(rows, { outcomeOf, clock: viewerClock({ minutes: 60 }) }).days), ["2026-12-30", "2026-12-29"]);
  assert.equal(viewerClock({ minutes: 60 }).day(at), "2026-12-30");
  // no run: no made-up numbers
  assert.deepEqual(runTotals([], { outcomeOf }).totals, { runs: 0, cleared: 0, best: 0, teamDps: null });
});

test("run totals: a run keeps its day when the viewer looks in the other half of the summer-time year", () => {
  const now = Date.UTC(2026, 11, 29) / 1000;
  const newYork = viewerClock({ zone: "America/New_York", minutes: -300 }, now);
  const summer = Date.UTC(2026, 9, 20, 4, 30) / 1000;                 // 20 Oct, 12:30 AM there (UTC-4)
  const winter = Date.UTC(2026, 11, 20, 4, 30) / 1000;                // 19 Dec, 11:30 PM there (UTC-5)
  assert.deepEqual([newYork.day(summer), newYork.day(winter)], ["2026-10-20", "2026-12-19"]);
  assert.deepEqual(runTotals([{ kind: "sim_run", at: summer }, { kind: "sim_run", at: winter }], { outcomeOf, clock: newYork }).days,
    { "2026-10-20": { runs: 1, cleared: 1 }, "2026-12-19": { runs: 1, cleared: 1 } });
  // the days are the browser's own, over the year and to the second the clocks change
  for (const zone of ["America/New_York", "Europe/Amsterdam", "Asia/Kolkata", "Australia/Lord_Howe", "Africa/Casablanca", "UTC"]) {
    const clock = viewerClock({ zone }, now);
    const own = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
    for (let time = Date.UTC(2026, 0, 2) / 1000; time < now; time += 5 * 3600 + 1787) assert.equal(clock.day(time), own.format(new Date(time * 1000)), `${zone} ${time}`);
  }
  assert.equal(newYork.sql("at"), "CASE WHEN at >= 1793512800 THEN -18000 WHEN at >= 1772953200 THEN -14400 ELSE -18000 END");
});

test("run totals: a time zone the server doesn't know leaves today's offset, and never reaches the search as text", () => {
  for (const zone of ["", "Nowhere/Land", "UTC') OR 1=1 --", null, "x".repeat(200)]) assert.equal(viewerClock({ zone, minutes: 60 }).sql("at"), "3600", String(zone));
  for (const minutes of [NaN, 15 * 60, 1.5, undefined]) assert.equal(viewerClock({ minutes }).sql("at"), "0");
});

test("run totals: what counts as won; a menu best and a season rank are no runs", () => {
  assert.equal(runWon({ kind: "interlink_run" }, "invalid"), false);
  assert.equal(runWon({ kind: "interlink_run" }, "unconfirmed"), false);
  assert.equal(runWon({ kind: "sim_run", cleared: 1 }), true);
  assert.equal(runWon({ kind: "sim_run", cleared: 0 }), false);             // lost: simEnding in src/index.js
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
