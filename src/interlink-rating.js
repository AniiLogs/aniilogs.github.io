// game-audit: n/a the AniiLogs Interlink points, worked out from runs players send; no game rules of its own
// Interlink Parses and points (WIP; the owner, 2 Dec: "show the average, rank by points"), modelled on FF Logs' rankings
// (articles.fflogs.com/help/rankings-and-parses, read 2 Dec):
//   - a fight is one boss (or pair) in one week; its bracket is the team size (Solo/Duo/Trio had bots, like FF Logs'
//     non-standard comps). Runs are only ever compared within one fight and bracket.
//   - each player counts once there, with their best run (FF Logs: "you rank against each player's best parse").
//   - Parse: the share of the others' bests you beat or tie, 0-100 (alone on a fight: 100).
//   - points on a fight, FF Logs' Character All Stars: max(100 x yours / the best, your Parse) + 20 x yours / the best,
//     so the best run there gets 120. The middle fight counts double, as its stars do (MIDDLE_WEIGHT).
//   - a player's season: their best entry on each fight (any bracket, unless one is asked), points added up (the
//     ranking), Parses averaged over the fights they played (shown, never ranked by).
//   - Per Aniimo: the same, but each Aniimo is its own field (FF Logs ranks within a job): a player's points with an
//     Aniimo come from comparing their runs with that Aniimo against everyone else's with it.
//   - teams (developer only until Aniimo has guilds): FF Logs' Speed and Execution All Stars for the same players
//     together; Speed from the kill time, Execution from the whole team's damage taken (Aniimo shows no deaths).
// Pure: no database. src/index.js gathers the runs and leaves out flagged runs and left-out fights.
export const MIDDLE_WEIGHT = 2;
export const BEST_POINTS = 120;

const round1 = (value) => Math.round(value * 10) / 10;
const weightOf = (slot) => (slot === 1 ? MIDDLE_WEIGHT : 1);

// FF Logs' All Stars on one fight: ratio 0-1 (yours against the best), percentile 0-100
export function allStarPoints(ratio, percentile) {
  return Math.max(100 * ratio, percentile) + 20 * ratio;
}

// The share of the others a value beats or ties, 0-100 (a tie shares the higher place, as tied ranks do); better(a, b)
// > 0 when a beats b
function percentileOf(value, values, better) {
  if (values.length <= 1) return 100;
  return Math.floor((100 * (values.filter((other) => better(value, other) >= 0).length - 1)) / (values.length - 1));
}

// Every entry of one field (fight + bracket [+ Aniimo]) scored: entries { value }, higherWins; adds parse and points.
function scoreField(entries, higherWins) {
  const values = entries.map((entry) => entry.value);
  const best = higherWins ? Math.max(...values) : Math.min(...values);
  const better = higherWins ? (a, b) => a - b : (a, b) => b - a;
  for (const entry of entries) {
    const ratio = higherWins ? entry.value / best : best / entry.value;
    entry.parse = percentileOf(entry.value, values, better);
    entry.points = allStarPoints(ratio, entry.parse);
    entry.players = entries.length;
  }
}

// runs: { who, cycle, bossId, slot (0 left, 1 middle, 2 right), bracket, value, ...anything }; key(run) adds a field
// split (the Aniimo for Per Aniimo). Each who's best per field is scored; then per who (and key), their best entry per
// fight. Gives { fights: [{ fight, slot, weight }], maxPoints, players: [{ who, key, points, avgParse, played, fights }] }.
export function seasonPoints(runs, { higherWins = true, key = () => "" } = {}) {
  const best = new Map();
  for (const run of runs) {
    const value = Number(run.value);
    if (!run.who || !(value > 0)) continue;
    const fight = `${run.cycle}|${run.bossId}`;
    const field = `${fight}|${run.bracket ?? 0}|${key(run)}`;
    const id = `${run.who}\u0000${field}`;
    const held = best.get(id);
    if (!held || (higherWins ? value > held.value : value < held.value)) {
      best.set(id, { who: run.who, key: key(run), fight, field, slot: run.slot, bracket: run.bracket ?? null, value, run });
    }
  }
  const fields = new Map();
  for (const entry of best.values()) {
    if (!fields.has(entry.field)) fields.set(entry.field, []);
    fields.get(entry.field).push(entry);
  }
  for (const entries of fields.values()) scoreField(entries, higherWins);
  const fights = new Map();
  const byPlayer = new Map();
  for (const entry of best.values()) {
    fights.set(entry.fight, entry.slot);
    const id = `${entry.who}\u0000${entry.key}`;
    if (!byPlayer.has(id)) byPlayer.set(id, new Map());
    const perFight = byPlayer.get(id);
    const held = perFight.get(entry.fight);
    if (!held || entry.points > held.points) perFight.set(entry.fight, entry);
  }
  const players = [...byPlayer.values()].map((perFight) => {
    const entries = [...perFight.values()];
    const weights = entries.map((entry) => weightOf(entry.slot));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    return {
      who: entries[0].who, key: entries[0].key,
      points: round1(entries.reduce((sum, entry, index) => sum + weights[index] * entry.points, 0)),
      avgParse: Math.floor(entries.reduce((sum, entry, index) => sum + weights[index] * entry.parse, 0) / total),
      played: entries.length,
      fights: entries.map((entry) => ({ fight: entry.fight, slot: entry.slot, bracket: entry.bracket, value: entry.value,
        parse: entry.parse, points: round1(entry.points), players: entry.players, run: entry.run })),
    };
  }).sort((a, b) => b.points - a.points || b.avgParse - a.avgParse);
  const fightList = [...fights].map(([fight, slot]) => ({ fight, slot, weight: weightOf(slot) }));
  return { fights: fightList, maxPoints: fightList.reduce((sum, fight) => sum + fight.weight * BEST_POINTS, 0), players };
}
