// game-audit: 4238634 2026-12-29 player_level_data (needExp, needTitle), player_title_data; code: ClientMainPlayer.getPlayerNeedExp, LuaUIUtils.getMaxCurrentLv
// How far a player has come, from numbers their profile already has: the way to the highest level by the game's EXP
// table, and how much the Profile screen's numbers grew (src/profile-history.js). Loaded before profile.js, whose names
// it uses once a profile is there.

const ProfileProgress = (() => {
  // the EXP to reach level 2, 3, ... 70. Higher levels need a rank above Trailblazer III, which the game doesn't have yet
  const LEVEL_EXP = Object.freeze([
    200, 225, 250, 275, 300, 325, 350, 375, 400, 425, 450, 475, 500, 525, 550, 575, 600, 625, 650, 700,
    750, 800, 850, 900, 1000, 1100, 1200, 1300, 1400, 1700, 2000, 2300, 2600, 2900, 3250, 3600, 3950, 4300, 4700, 4800,
    4900, 5000, 5100, 5200, 5300, 5400, 5500, 5600, 5700, 7200, 8700, 10200, 11700, 13250, 14250, 15450, 16950, 18950, 21950, 30000,
    42500, 55000, 67500, 80000, 105000, 130000, 155000, 180000, 205000,
  ]);
  const TOP_LEVEL = LEVEL_EXP.length + 1;
  const FROM_LEVEL = 50;       // most of the EXP is in the last levels: before this the way would be an empty bar
  // { level, done, total }: the EXP earned of all it takes to the highest level, by today's table. null before level
  // 50 and at the top, without the EXP, or when the game asks for other EXP than the table says (it was updated).
  function toTop({ level, exp, expNeeded } = {}) {
    if (!Number.isInteger(level) || level < FROM_LEVEL || level >= TOP_LEVEL || !Number.isInteger(exp) || expNeeded !== LEVEL_EXP[level - 1]) return null;
    const sum = (list) => list.reduce((all, one) => all + one, 0);
    return { level: TOP_LEVEL, done: sum(LEVEL_EXP.slice(0, level - 1)) + exp, total: sum(LEVEL_EXP) };
  }
  return { LEVEL_EXP, TOP_LEVEL, FROM_LEVEL, toTop };
})();
if (typeof module !== "undefined") module.exports = ProfileProgress;

// "+12 since Nov 29" under one of the numbers; null when it didn't grow
function growthLine(growth, key) {
  if (!(growth?.[key] > 0) || !growth.since) return null;
  const day = new Date(growth.since * 1000).toLocaleDateString(window.AniipediaI18n?.intlLocale, { month: "short", day: "numeric", timeZone: "UTC" });
  return element("small", "profile-game-stat-growth", `+${numberFormat.format(growth[key])} since ${day}`);
}
