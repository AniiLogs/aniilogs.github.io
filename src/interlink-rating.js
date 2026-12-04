// game-audit: n/a the AniiLogs Interlink points, worked out from runs players send; no game rules of its own
// Interlink Parses and points (WIP; the owner, 2 Dec: "show the average, rank by points"):
//   - a fight is one boss (or pair) in one week; its bracket is the team size (Solo/Duo/Trio had bots).
//     Runs are only ever compared within one fight and bracket.
//   - each player counts once there, with their best run.
//   - Parse: the share of the others' bests you beat or tie, 0-100 (alone on a fight: 100).
//   - points on a fight (combinedPoints; the owner, 4 Dec: one ranking for every role, where good team play is a kill, the
//     faster the better): half for the player's part, half for the team's result, 120 at most.
//       part: damage caused (damageCaused) scores max(100 x yours / the best, your Parse) + 20 x yours / the best,
//         halved (60). A support may score on the team's damage or their healing instead (src/index.js, roleMeasures).
//       team: 60 x the run's Challenge Score / the best there. The game's score is the HP taken off, the kill and its speed,
//         and nothing else (measured on 366 runs, 4 Dec).
//     The middle fight counts double, as its stars do (MIDDLE_WEIGHT).
//   - a player's season: their best entry on each fight (any bracket, unless one is asked), points added up (the
//     ranking), Parses averaged over the fights they played (shown, never ranked by).
//   - Per Aniimo: the same, but each Aniimo is its own field: a player's points with an
//     Aniimo come from comparing their runs with that Aniimo against everyone else's with it.
//   - teams (developer only until Aniimo has guilds): Speed and Execution points for the same players
//     together; Speed from the kill time, Execution from the whole team's damage taken (Aniimo shows no deaths).
// Pure: no database. src/index.js gathers the runs and leaves out flagged runs and left-out fights.
export const MIDDLE_WEIGHT = 2;
export const BEST_POINTS = 120;

const round1 = (value) => Math.round(value * 10) / 10;
const weightOf = (slot) => (slot === 1 ? MIDDLE_WEIGHT : 1);

// Points on one fight: ratio 0-1 (yours against the best), percentile 0-100
export function fightPoints(ratio, percentile) {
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
    entry.points = fightPoints(ratio, entry.parse);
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
  return standings(byPlayer, fights);
}

// Each player's entries, one a fight, added up and ranked
function standings(byPlayer, fights) {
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

export const TEAM_POINTS = 60;

// Damage caused, per second (the owner, 4 Dec: one number for every role). A broken boss takes 250% damage, and that came to
// 27% of the team's damage on 78 measured runs, nearly the same on every boss (25-30% for half of them). So that 27% of the
// team's damage goes to those who broke the boss, by their BREAK, and everyone keeps the rest of their own. The team's total
// stays the same. Without every player's numbers: their own damage.
export const BROKEN_SHARE = 0.27;
export function damageCaused(avgDps, breakValue, cards) {
  const known = cards?.length > 1 && cards.every((card) => Number(card?.avgDps) >= 0 && card.avgDps !== null && Number(card.breakValue) >= 0 && card.breakValue !== null);
  const team = known ? cards.reduce((sum, card) => sum + Number(card.avgDps), 0) : 0;
  const broke = known ? cards.reduce((sum, card) => sum + Number(card.breakValue), 0) : 0;
  if (!(broke > 0)) return Number(avgDps);
  return Math.round(avgDps * (1 - BROKEN_SHARE) + BROKEN_SHARE * team * (Number(breakValue) || 0) / broke);
}

// One ranking for every role. runs: { who, cycle, bossId, slot, bracket, score (the team's), measures: [{ measure,
// value, scored }] }: the measure with the most points counts; scored false: the value only sets the mark the others are
// compared with. Same result as seasonPoints; each entry's value and Parse are that measure's, named by run.measure.
export function combinedPoints(runs, { key = () => "" } = {}) {
  const bests = new Map();                                     // field + measure -> { top, of: who -> their best value }
  const topScore = new Map();                                  // field -> the best Challenge Score
  const fieldOf = (run) => `${run.cycle}|${run.bossId}|${run.bracket ?? 0}|${key(run)}`;
  for (const run of runs) {
    const field = fieldOf(run);
    for (const { measure, value } of run.measures) {
      if (!(value > 0)) continue;
      const id = `${field}|${measure}`;
      if (!bests.has(id)) bests.set(id, { top: 0, of: new Map() });
      const held = bests.get(id);
      held.top = Math.max(held.top, value);
      held.of.set(run.who, Math.max(held.of.get(run.who) || 0, value));
    }
    if (run.score > 0) topScore.set(field, Math.max(topScore.get(field) || 0, run.score));
  }
  const fights = new Map();
  const byPlayer = new Map();
  for (const run of runs) {
    const field = fieldOf(run);
    let main = null;
    for (const { measure, value, scored = true } of run.measures) {
      if (!scored || !(value > 0)) continue;
      const { top, of } = bests.get(`${field}|${measure}`);
      let beaten = 0;
      for (const [who, other] of of) if (who !== run.who && value >= other) beaten += 1;
      const parse = of.size > 1 ? Math.floor((100 * beaten) / (of.size - 1)) : 100;
      const points = fightPoints(value / top, parse);
      if (!main || points > main.points) main = { measure, value, parse, points, players: of.size };
    }
    if (!run.who || !main) continue;
    const team = run.score > 0 ? (TEAM_POINTS * run.score) / topScore.get(field) : 0;
    const fight = `${run.cycle}|${run.bossId}`;
    fights.set(fight, run.slot);
    const id = `${run.who}\u0000${key(run)}`;
    if (!byPlayer.has(id)) byPlayer.set(id, new Map());
    const entry = { who: run.who, key: key(run), fight, slot: run.slot, bracket: run.bracket ?? null, value: main.value, parse: main.parse,
      points: main.points / 2 + team, players: main.players,
      run: { ...run, measure: main.measure } };
    const held = byPlayer.get(id).get(fight);
    if (!held || entry.points > held.points) byPlayer.get(id).set(fight, entry);
  }
  return standings(byPlayer, fights);
}
