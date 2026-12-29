// The Run History page's numbers over a whole filtered list, not only the page of it that is shown (battleHistory in
// index.js): how many runs, how many cleared, the best runs, the best team DPS, and the same per day. Pure functions.

// The few columns these need of a run, from the list's own query. extra_json is cut to what decides how a run ended.
export const RUN_FACTS = `submission_id, kind, cycle, boss_id, score, stars, clear_time_s, cleared, team_dps, at,
  json_object('starCap', json_extract(extra_json, '$.starCap'), 'timeLimitS', json_extract(extra_json, '$.timeLimitS'),
    'endedByLeader', json(CASE WHEN json_extract(extra_json, '$.endedByLeader') = 1 THEN 'true' ELSE 'false' END)) AS extra_json`;

const DAY_S = 24 * 60 * 60;

// Whether a run was won. outcome: how an Interlink run ended (interlinkOutcome); a team that had every star when its
// leader ended the run won it too. A Sim run is only sent when it's cleared; an Egg Heist match says so itself. A best
// from the game's menu and a season rank are no runs: null.
export function runWon(row, outcome) {
  if (row.kind === "interlink_run") return outcome === "cleared" || outcome === "ended-early";
  if (row.kind === "sim_run") return row.cleared !== 0;
  if (row.kind === "eggheist_match") return row.cleared === 1;
  return null;
}

// rows: the filtered list in the page's order (RUN_FACTS). outcomeOf(row): how it ended. best: the ids of the best
// runs. shift: the viewer's time zone in seconds east of UTC. Days: { "2026-12-29": { runs, cleared } }.
export function runTotals(rows, { outcomeOf, best = new Set(), shift = 0 }) {
  const totals = { runs: rows.length, cleared: 0, best: 0, teamDps: null };
  const days = {};
  for (const row of rows) {
    const day = runDay(row.at, shift);
    days[day] ||= { runs: 0, cleared: 0 };
    days[day].runs += 1;
    if (runWon(row, outcomeOf(row))) { totals.cleared += 1; days[day].cleared += 1; }
    if (best.has(row.submission_id)) totals.best += 1;
    if (row.team_dps > (totals.teamDps ?? 0)) totals.teamDps = row.team_dps;
  }
  return { totals, days };
}
export const runDay = (at, shift = 0) => new Date(Math.floor(((Number(at) || 0) + shift) / DAY_S) * DAY_S * 1000).toISOString().slice(0, 10);

// The page a run is on (1 when the list doesn't have it).
export function pageOfRun(rows, id, size) {
  const at = rows.findIndex((row) => row.submission_id === id);
  return at < 0 ? 1 : Math.floor(at / size) + 1;
}
