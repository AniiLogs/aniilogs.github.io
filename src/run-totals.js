// The Run History page's numbers over a whole filtered list, not only the page of it that is shown (battleHistory in
// index.js): how many runs, how many cleared, the best runs, the best team DPS, and the same per day. Pure functions.

// The few columns these need of a run, from the list's own query. extra_json is cut to what decides how a run ended.
export const RUN_FACTS = `submission_id, kind, cycle, boss_id, score, stars, clear_time_s, cleared, team_dps, at,
  json_object('starCap', json_extract(extra_json, '$.starCap'), 'timeLimitS', json_extract(extra_json, '$.timeLimitS'),
    'endedByLeader', json(CASE WHEN json_extract(extra_json, '$.endedByLeader') = 1 THEN 'true' ELSE 'false' END)) AS extra_json`;

const DAY_S = 24 * 60 * 60;

// Whether a run was won. outcome: how an Interlink run ended (interlinkOutcome); a team that had every star when its
// leader ended the run won it too. A lost Sim run is stored as not cleared (simEnding in index.js); an Egg Heist match says so itself. A best
// from the game's menu and a season rank are no runs: null.
export function runWon(row, outcome) {
  if (row.kind === "interlink_run") return outcome === "cleared" || outcome === "ended-early";
  if (row.kind === "sim_run") return row.cleared !== 0;
  if (row.kind === "eggheist_match") return row.cleared === 1;
  return null;
}

// rows: the filtered list in the page's order (RUN_FACTS). outcomeOf(row): how it ended. best: the ids of the best
// runs. clock: the viewer's (viewerClock). Days: { "2026-12-29": { runs, cleared } }.
export function runTotals(rows, { outcomeOf, best = new Set(), clock = viewerClock() }) {
  const totals = { runs: rows.length, cleared: 0, best: 0, teamDps: null };
  const days = {};
  for (const row of rows) {
    const day = clock.day(row.at);
    days[day] ||= { runs: 0, cleared: 0 };
    days[day].runs += 1;
    if (runWon(row, outcomeOf(row))) { totals.cleared += 1; days[day].cleared += 1; }
    if (best.has(row.submission_id)) totals.best += 1;
    if (row.team_dps > (totals.teamDps ?? 0)) totals.teamDps = row.team_dps;
  }
  return { totals, days };
}

// The viewer's days: which one a run was played on, by the clock that stood in their time zone then, so a run in summer
// time keeps its day when they look in winter. zone: its name ("America/New_York"); a missing or unknown one leaves
// minutes, today's offset east of UTC, for every run. day(at): "2026-12-29"; sql(column): the same shift for a search.
export function viewerClock({ zone = "", minutes = 0 } = {}, now = Date.now() / 1000) {
  const fixed = Number.isInteger(minutes) && Math.abs(minutes) <= 14 * 60 ? minutes * 60 : 0;
  const shifts = zoneShifts(zone, now) || [{ from: 0, shift: fixed }];
  const shiftAt = (at) => (shifts.findLast(({ from }) => from <= at) || shifts[0]).shift;
  return {
    day: (at) => { const time = Number(at) || 0; return new Date((time + shiftAt(time)) * 1000).toISOString().slice(0, 10); },
    sql: (column) => (shifts.length === 1 ? String(shifts[0].shift)
      : `CASE ${shifts.slice(1).reverse().map(({ from, shift }) => `WHEN ${column} >= ${from} THEN ${shift}`).join(" ")} ELSE ${shifts[0].shift} END`),
  };
}
// A zone's offsets from before the first run aLogs could send until a while from now: [{ from, shift }], in seconds
const FIRST_RUN = Date.UTC(2026, 0, 1) / 1000;
const AHEAD_S = 60 * DAY_S;
const zones = new Map();
function zoneShifts(zone, now) {
  if (typeof zone !== "string" || !/^[A-Za-z][\w+/-]{0,63}$/u.test(zone)) return null;
  const held = zones.get(zone);
  if (held && held.until > now) return held.shifts;
  let format;
  try {
    format = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
  } catch { return null; }
  const shiftOf = (at) => {
    const part = Object.fromEntries(format.formatToParts(new Date(at * 1000)).map(({ type, value }) => [type, Number(value)]));
    return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second) / 1000 - at;
  };
  const until = now + AHEAD_S;
  const shifts = [{ from: 0, shift: shiftOf(FIRST_RUN) }];
  for (let at = FIRST_RUN; at < until; at += 7 * DAY_S) {
    const shift = shiftOf(at + 7 * DAY_S);
    if (shift === shifts.at(-1).shift) continue;
    let [low, high] = [at, at + 7 * DAY_S];                          // the clocks change between these two
    while (high - low > 1) { const middle = Math.floor((low + high) / 2); if (shiftOf(middle) === shift) high = middle; else low = middle; }
    shifts.push({ from: high, shift });
  }
  if (zones.size >= 200) zones.clear();
  zones.set(zone, { until, shifts });
  return shifts;
}

// The page a run is on (1 when the list doesn't have it).
export function pageOfRun(rows, id, size) {
  const at = rows.findIndex((row) => row.submission_id === id);
  return at < 0 ? 1 : Math.floor(at / size) + 1;
}
