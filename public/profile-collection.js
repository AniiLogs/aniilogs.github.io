// game-audit: n/a the totals come from the API; the lists' names are the Checklists page's, but for the clothing
// The Collection card of a profile: the Aniilog, the ambers and the map as before, then how far each list of the
// Checklists page is ticked (collection.lists: { id, done, total }). The API leaves `lists` out while it has no data for
// them; the card is then what it was. Loaded before profile.js, whose names it uses once a profile is there.

const COLLECTION_LIST_NAMES = Object.freeze({
  badges: "Badges", titles: "Titles", "egg-showcase": "Egg Heist", "home-index": "Home Index", wardrobe: "Clothing",
  avatars: "Avatars & cards", journal: "Journal",
});
// The lists to show: the known ones. A visitor gets those with a tick; the owner all of them, once one has a tick.
function collectionListsShown(lists, publicView) {
  const known = (Array.isArray(lists) ? lists : []).filter(({ id, total } = {}) => Object.hasOwn(COLLECTION_LIST_NAMES, id) && total > 0);
  const ticked = known.filter(({ done }) => done > 0);
  return publicView || !ticked.length ? ticked : known;
}
// 0 only for nothing, 100 only for everything
const collectionPercent = (done, total) => (done >= total ? 100 : done > 0 ? Math.min(99, Math.max(1, Math.round((done / total) * 100))) : 0);
if (typeof module !== "undefined") module.exports = { COLLECTION_LIST_NAMES, collectionListsShown, collectionPercent };

function collectionTile({ id, done, total }) {
  const percent = collectionPercent(done, total);
  const tile = element("li", percent === 100 ? "is-done" : "");
  const ring = element("span", "pp-ring", `${percent}%`);
  ring.style.setProperty("--done", `${percent}%`);
  ring.setAttribute("aria-hidden", "true");
  const words = element("span", "pp-list-words");
  words.append(element("strong", "", COLLECTION_LIST_NAMES[id]), element("small", "", `${numberFormat.format(done)} / ${numberFormat.format(total)}`));
  tile.append(ring, words);
  return tile;
}

function renderCollection(collection, publicView = false) {
  const { aniilog = {}, lumens = {}, pins = {}, lists } = collection || {};
  // a visitor gets the rows with something in them: a 0 mostly means the app hasn't sent that yet
  const row = (label, done, total) => (publicView && !done ? null : progressRow(label, done || 0, total));
  const group = (heading, rows) => { const shown = rows.filter(Boolean); return shown.length ? [element("h4", "", heading), rowList(shown)] : []; };
  const link = (label, href) => { const node = element("a", "profile-position", label); node.href = href; return node; };
  const note = element("p", "", publicView ? "Counted from the AniiLogs map checklist and desktop app. " : "Counted from your map checklist and the desktop app. ");
  note.append(link("Open the map", "/explorer/"));
  const tiles = element("ul", "pp-lists");
  tiles.append(...collectionListsShown(lists, publicView).map(collectionTile));
  if (tiles.childElementCount || (!publicView && lists?.length)) note.append(" · ", link("Checklists", "/explorer/?view=checklist"));
  overviewBody("collection").replaceChildren(
    ...group("Aniilog", [
      row("Standard", aniilog.standard, aniilog.forms),
      row("Sparkling", aniilog.sparkling, aniilog.sparklingForms ?? aniilog.forms),
      aniilog.specialTotal ? row("Special records", aniilog.special, aniilog.specialTotal) : null,
    ]),
    ...group("Lumin Amber", [lumens.collected != null
      ? row("Lumin Amber collected", lumens.collected, lumens.total)
      : row("Lumin Amber spots collected", lumens.sources, lumens.sourceTotal)]),
    ...group("Map", [row("Pins collected", pins.collected, null)]),
    ...(tiles.childElementCount ? [element("h4", "", "Ticked on the checklists"), tiles] : []),
    note,
  );
}
