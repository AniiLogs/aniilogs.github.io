// game-audit: n/a keeps the numbers aLogs reads from the game's Profile screen; nothing of the game's is stated here
// How the Profile screen's numbers grew: a row a day in character_numbers (migration 0057) when one of them changed,
// and for a profile what came on top in the last 30 days.
const DAY_S = 86400;
export const GROWTH_DAYS = 30;
const KEYS = Object.freeze(["aniimoPoint", "sparklingAniimo", "stylePoints", "prismanaAniimo"]);
const dayOf = (seconds) => Math.floor(seconds / DAY_S);

// sent: what the app just sent; before and after: the character's stats without and with it. The first numbers after
// this began are kept too: growth is counted from them. A day has one row, its last numbers.
export async function keepNumbers(env, gameUid, { sent, before, after, now }) {
  if (!KEYS.some((key) => sent[key] !== undefined)) return;
  const changed = KEYS.some((key) => after[key] !== before?.[key]) ? 1 : 0;
  const numbers = JSON.stringify(Object.fromEntries(KEYS.filter((key) => after[key] !== undefined).map((key) => [key, after[key]])));
  await env.DB.prepare(
    `INSERT INTO character_numbers (game_uid, day, numbers_json)
     SELECT ?, ?, ? WHERE ? = 1 OR NOT EXISTS (SELECT 1 FROM character_numbers WHERE game_uid = ?)
     ON CONFLICT(game_uid, day) DO UPDATE SET numbers_json = excluded.numbers_json`,
  ).bind(gameUid, dayOf(now), numbers, changed, gameUid).run();
}

// { since: seconds, aniimoPoint: 12, ... }: what the numbers gained on the ones known 30 days ago, or on the first ones
// kept when that is less. since: the day those are from, which can be longer ago: a day without a row can mean the
// numbers stayed or that nobody read them. Only the ones that grew; null when none did.
export async function numbersGrowth(env, gameUid, stats, now) {
  const from = dayOf(now) - GROWTH_DAYS;
  const row = await env.DB.prepare(
    `SELECT day, numbers_json AS numbers FROM character_numbers WHERE game_uid = ?
       AND day = COALESCE((SELECT MAX(day) FROM character_numbers WHERE game_uid = ? AND day <= ?), (SELECT MIN(day) FROM character_numbers WHERE game_uid = ?))`,
  ).bind(gameUid, gameUid, from, gameUid).first();
  if (!row) return null;
  const then = JSON.parse(row.numbers);
  const grown = KEYS.filter((key) => Number.isInteger(then[key]) && stats[key] > then[key]).map((key) => [key, stats[key] - then[key]]);
  return grown.length ? { since: Number(row.day) * DAY_S, ...Object.fromEntries(grown) } : null;
}
