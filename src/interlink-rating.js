// game-audit: n/a the AniiLogs Interlink Rating, worked out from runs players send; no game rules of its own
// The Interlink Rating (WIP, the owner's point system, 2 Dec; explained on the Guides page, public/guides/rating-guide.js):
//   - one figure per player per fight (a week's boss), main and team size: their best Avg DPS there
//   - each player's figure against the typical one of the same main on that fight and team size: the median of every
//     player's best with that main, blended (RATING_POOL players' worth) with what the main's season strength says a
//     typical run there would be, so a main few people use isn't judged on one or two runs. 100 = typical
//   - Parse: the share of that group the player beat, once RATING_POOL or more players are in it
//   - a main's season Rating: its best Rating on each fight of the season (any team size), summed over every fight the
//     season's boards have runs on, divided by their number (a fight not played with that main counts 0)
//   - a player's season Rating: their best main, then each next main (best first, up to RATING_MAINS) adding
//     RATING_STEP^(place-1) of what it has above 100
// Pure: interlinkRating(runs) takes { who, cycle, bossId, partySize, main, avgDps } and gives every player's Rating.
export const RATING_POOL = 10;
export const RATING_STEP = 0.6;
export const RATING_MAINS = 10;

function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const round1 = (value) => Math.round(value * 10) / 10;

// A player's season Rating from their mains' season Ratings (any order).
export function seasonRating(mainRatings) {
  const sorted = mainRatings.filter(Number.isFinite).sort((a, b) => b - a).slice(0, RATING_MAINS);
  if (!sorted.length) return 0;
  return sorted.slice(1).reduce((total, rating, index) => total + RATING_STEP ** (index + 1) * Math.max(0, rating - 100), sorted[0]);
}

export function interlinkRating(runs) {
  // each player's best per fight, team size and main
  const best = new Map();
  for (const run of runs) {
    const dps = Number(run.avgDps);
    if (!run.who || !run.main || !(dps > 0)) continue;
    const group = `${run.cycle}|${run.bossId}|${run.partySize ?? 0}`;
    const key = `${run.who}\u0000${group}\u0000${run.main}`;
    const held = best.get(key);
    if (!held || dps > held.dps) best.set(key, { who: run.who, group, fight: `${run.cycle}|${run.bossId}`, main: run.main, dps, run });
  }
  const entries = [...best.values()];
  // the group's median over every player and main, and each main's own
  const byGroup = new Map();
  const byGroupMain = new Map();
  for (const entry of entries) {
    if (!byGroup.has(entry.group)) byGroup.set(entry.group, []);
    byGroup.get(entry.group).push(entry.dps);
    const key = `${entry.group}\u0000${entry.main}`;
    if (!byGroupMain.has(key)) byGroupMain.set(key, []);
    byGroupMain.get(key).push(entry);
  }
  const groupMedian = new Map([...byGroup].map(([group, values]) => [group, median(values)]));
  // a main's season strength: its runs against their group's median, settled towards 1 (typical) while it has few
  const strengthRuns = new Map();
  for (const entry of entries) {
    if (!strengthRuns.has(entry.main)) strengthRuns.set(entry.main, []);
    strengthRuns.get(entry.main).push(entry.dps / groupMedian.get(entry.group));
  }
  const strength = new Map([...strengthRuns].map(([main, ratios]) => {
    const n = ratios.length;
    return [main, (n * median(ratios) + RATING_POOL) / (n + RATING_POOL)];
  }));
  // every entry's Rating and Parse
  for (const [key, group] of byGroupMain) {
    const [groupKey, main] = key.split("\u0000");
    const n = group.length;
    const prior = groupMedian.get(groupKey) * strength.get(main);
    const typical = (n * median(group.map((entry) => entry.dps)) + RATING_POOL * prior) / (n + RATING_POOL);
    for (const entry of group) {
      entry.rating = (100 * entry.dps) / typical;
      entry.players = n;
      entry.parse = n >= RATING_POOL ? Math.floor((100 * group.filter((other) => other.dps < entry.dps).length) / (n - 1)) : null;
    }
  }
  // per player: each main's best Rating per fight (any team size), then the season
  const fights = new Set(entries.map((entry) => entry.fight));
  const players = new Map();
  for (const entry of entries) {
    if (!players.has(entry.who)) players.set(entry.who, new Map());
    const mains = players.get(entry.who);
    if (!mains.has(entry.main)) mains.set(entry.main, new Map());
    const perFight = mains.get(entry.main);
    const held = perFight.get(entry.fight);
    if (!held || entry.rating > held.rating) perFight.set(entry.fight, entry);
  }
  const results = [];
  for (const [who, mains] of players) {
    const mainList = [...mains].map(([main, perFight]) => ({
      main,
      rating: [...perFight.values()].reduce((total, entry) => total + entry.rating, 0) / fights.size,
      fights: [...perFight.values()],
    })).sort((a, b) => b.rating - a.rating);
    // the player's best entry on each fight they played, whichever main
    const byFight = new Map();
    for (const { fights: played } of mainList) {
      for (const entry of played) if (!byFight.has(entry.fight) || entry.rating > byFight.get(entry.fight).rating) byFight.set(entry.fight, entry);
    }
    results.push({
      who,
      rating: round1(seasonRating(mainList.map((main) => main.rating))),
      mains: mainList.map((main) => ({ main: main.main, rating: round1(main.rating), fights: main.fights.length })),
      fights: [...byFight.values()].map((entry) => ({ fight: entry.fight, main: entry.main, partySize: entry.run.partySize ?? null,
        rating: round1(entry.rating), parse: entry.parse, players: entry.players, avgDps: entry.dps, run: entry.run })),
    });
  }
  return { fights: fights.size, players: results.sort((a, b) => b.rating - a.rating) };
}
