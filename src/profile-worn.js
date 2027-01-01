// game-audit: n/a checks and passes on the game's ids; what they are is in data/profile_worn.json (public/profile-worn.js)
// What a character wears on the game's Profile screen: its title, avatar frame and four badges, as aLogs sends them
// with the character's stats (POST /api/leaderboard/characters/stats) and the profile shows them
// (public/profile-worn.js). Only ids of the game's own tables, all of them optional:
//   titles       0 to 2 ids of show_title_data: a whole title, or its first and second half; [] = no title text worn (the background-only titles, type 4, have none)
//   headFrame    an id of player_head_frame_data (the game's 1, and 0, are "no frame")
//   shownBadges  4 ids of player_badge_data by their place, 0 = an empty place
// A bad value drops that field alone, so what was kept of it stays. An id nobody here knows is kept: after a game
// update aLogs can be ahead of the site, and the page shows it once its list has it.
const ID_MAX = 2_000_000_000;
export const TITLES_MAX = 2;
export const SHOWN_BADGES = 4;
export const NO_FRAME = 1;

const isId = (value) => Number.isInteger(value) && value >= 1 && value <= ID_MAX;

export function cleanWorn(raw) {
  const out = {};
  const { titles, headFrame, shownBadges } = raw || {};
  if (Array.isArray(titles) && titles.length <= TITLES_MAX && titles.every(isId) && new Set(titles).size === titles.length) out.titles = [...titles];
  if (headFrame === 0 || isId(headFrame)) out.headFrame = headFrame || NO_FRAME;
  if (Array.isArray(shownBadges) && shownBadges.length === SHOWN_BADGES && shownBadges.every((id) => id === 0 || isId(id))) out.shownBadges = [...shownBadges];
  return out;
}

// for a profile: what of it there is to show, or null. Some titles have a form for a female and one for a male character.
export function wornForProfile(stats) {
  const { titles = [], headFrame = NO_FRAME, shownBadges = [] } = cleanWorn(stats);
  const badges = shownBadges.filter(Boolean);
  if (!titles.length && headFrame === NO_FRAME && !badges.length) return null;
  return {
    ...(titles.length ? { titles } : {}),
    ...(titles.length && stats.gender ? { gender: stats.gender } : {}),
    ...(headFrame === NO_FRAME ? {} : { headFrame }),
    ...(badges.length ? { shownBadges: badges } : {}),
  };
}

// the numbers of a character's stats, without what it wears (that has its own place and its own privacy)
export function statsWithoutWorn({ titles, headFrame, shownBadges, ...numbers }) {
  return numbers;
}
