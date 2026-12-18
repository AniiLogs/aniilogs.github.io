// game-audit: n/a splits what is typed in a search box; no game data
// Several searches at once, as the site's boxes split them (public/multi-search.js; test/multi-search.test.js keeps the
// two alike): "wind; fire" -> ["wind", "fire"]. At most SEARCH_PARTS_MAX, so one request can't ask for endless ones.
export const SEARCH_PARTS_MAX = 6;
export function searchParts(text) {
  return String(text ?? "").split(/[;；]/u).map((part) => part.trim()).filter(Boolean).slice(0, SEARCH_PARTS_MAX);
}
