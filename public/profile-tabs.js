// game-audit: n/a (no game facts)
// The tabs of a player's page: which are offered, which is open (?tab=season; without it, or with one this profile has
// nothing for, the first that has something), and the numbers over them. Also the page as a visitor gets it, for Preview.

const AniiProfileTabs = (() => {
  const { TABS } = AniiProfileBlocks;
  function fromAddress(search) {
    const tab = new URLSearchParams(search).get("tab");
    return TABS.includes(tab) ? tab : "overview";
  }
  function address(search, tab) {
    const next = new URLSearchParams(search);
    if (tab === "overview") next.delete("tab"); else next.set("tab", tab);
    return `?${next}`;
  }
  // The tabs to offer. filled: the tabs with a block that shows something; placed: the ones with any block. A visitor gets
  // those that hold something, the owner also those that will, and all four while they edit; Overview when there is none.
  function shown({ filled, placed = [], editing = false }) {
    const tabs = TABS.filter((tab) => editing || filled.includes(tab) || placed.includes(tab));
    return tabs.length ? tabs : ["overview"];
  }
  // The numbers a player can show, as [key, name, value]: only the ones this profile has. picked: which, in this order;
  // without a choice the first four of the list.
  const NUMBERS = [["level", "Level"], ["stars", "Interlink stars"], ["sparkling", "Sparkling"], ["badges", "Badges"], ["aniimo", "Aniimo Point"], ["style", "Style Points"],
    ["prismana", "Prismana Aniimo"], ["lumin", "Lumin Amber"]];
  function keyNumbers(overview, picked = null) {
    const characters = overview.characters || [];
    const main = characters.find((character) => character.name && character.name === overview.main?.name) || characters[0];
    const { aniilog = {}, lists = [], lumens = {} } = overview.collection || {};
    const badges = (Array.isArray(lists) ? lists : []).find((list) => list?.id === "badges");
    const { gameStats } = overview;
    const values = { level: main?.level, stars: overview.leaderboards?.interlinkParts?.current?.stars, sparkling: gameStats?.sparklingAniimo ?? aniilog.sparkling, badges: badges?.done,
      aniimo: gameStats?.aniimoPoint, style: gameStats?.stylePoints, prismana: gameStats?.prismanaAniimo, lumin: lumens.collected };
    const has = NUMBERS.map(([key, name]) => [key, name, values[key]]).filter(([, , value]) => Number.isInteger(value) && value > 0);
    return picked ? has.filter(([key]) => picked.includes(key)) : has.slice(0, 4);
  }
  return { TABS, NUMBERS, fromAddress, address, shown, keyNumbers };
})();
window.AniiProfileTabs = AniiProfileTabs;

// the profile as whoever looks at it gets it: in Preview without what its owner keeps to themselves
function overviewSeen() {
  const { overview, publicId, edit } = ownPage;
  if (publicId || !edit?.peeking) return overview;
  const kept = keptPrivate();                      // profile-page.js
  return {
    ...overview,
    ...(kept.about ? { characters: [], main: null, worn: null, profile: { ...overview.profile, joinedAt: null } } : {}),
    ...(kept.interlink ? { leaderboards: null } : {}),
    ...(kept.collection ? { collection: null, gameStats: null } : {}),
    ...(kept.photos ? { photos: [] } : {}),
  };
}
// and the page they made, as the server gives it to a visitor (src/profile-page.js, pageForVisitor)
function pageSeen(page) {
  if (!ownPage.edit?.peeking) return page;
  const kept = keptPrivate();
  const isPhoto = (value) => String(value || "").startsWith("photo:");
  const { look } = page;
  const gone = ({ id, type, on, at, phone, hidden }) => ({ id, type, on, at, phone, hidden, gone: true });      // only its place
  const seen = !kept.photos ? page : { ...page, look: { ...look, ...(isPhoto(look.background) ? { background: "plain" } : {}), ...(isPhoto(look.cover) ? { cover: "" } : {}) },
    blocks: page.blocks.map(({ photo, ...block }) => block) };
  return !kept.about ? seen : { ...seen, status: "", links: [], headline: "", line: "",
    blocks: seen.blocks.map(({ title, captions, ...block }) => (AniiProfileBlocks.isOwn(block) ? gone(block) : block)) };
}

function drawKeys(overview, picked) {
  const list = pagePart("keys");
  const items = AniiProfileTabs.keyNumbers(overview, picked).map(([, label, value]) => {
    const item = element("li");
    item.append(element("strong", "", numberFormat.format(value)), element("small", "", label));
    return item;
  });
  list.replaceChildren(...items);
  list.hidden = !items.length;
}

// ---- the site's own parts: the badges worn, About, the places, the numbers from the game's Profile screen
let fixedForVisitor = false;
function drawFixed() {
  const seen = overviewSeen();
  const visitor = Boolean(ownPage.publicId || ownPage.edit?.peeking);
  drawFacts({ overview: seen });
  drawPlaces({ overview: seen });
  renderGameStats(seen.gameStats);
  pagePart("stats").hidden = profileOverview.querySelector("[data-overview-stats]").hidden;
  void drawWorn(seen);                             // profile-worn.js
  if (visitor !== fixedForVisitor && !ownPage.publicId) renderCollection(ownPage.overview.collection, visitor);      // profile-collection.js
  fixedForVisitor = visitor;
  sitePanel("history").querySelector("[data-history-visibility]")?.toggleAttribute("hidden", visitor);
}
// the badges come later than the rest (profile-worn.js); nobody loses the field they are writing in for them
function fixedCame() {
  if (!ownPage.page || pageRows.contains(document.activeElement)) return;
  if (ownPage.edit) redrawPage(); else drawPage();      // profile-edit.js
}

// ---- the tabs
const TAB_EMPTY = {
  overview: "Write a few words or show an Aniimo here: press Edit profile.",
  season: "Your scores, places and runs show up here once you play Interlink, the Sim or Egg Heist with aLogs open.",
  collection: "Your Aniilog, Lumin Amber, pins and badges show up here once you play with aLogs open.",
  photos: "The photos you upload from the aLogs app show up here.",
};
function tabsNow(page) {
  const on = (blocks) => [...new Set(blocks.map((block) => block.on))];
  const placed = page.blocks.filter((block) => !block.hidden);
  return AniiProfileTabs.shown({
    filled: on(placed.filter((block) => block.type !== "tabs" && blockFilled(block))),      // profile-page.js
    placed: ownPage.publicId || ownPage.edit?.peeking ? [] : on(placed),
    editing: Boolean(ownPage.edit) && !ownPage.edit.peeking,
  });
}
// before the blocks are placed: a tab this profile has nothing for isn't open, but the first that has something
function settleTab(page) {
  const tabs = tabsNow(page);
  if (!tabs.includes(ownPage.tab)) [ownPage.tab] = tabs;
}
function drawTabs(page, editing) {
  const { tab } = ownPage;
  const tabs = tabsNow(page);
  for (const button of pagePart("nav").children) {
    const open = button.dataset.nav === tab;
    button.hidden = !tabs.includes(button.dataset.nav);
    button.setAttribute("aria-selected", String(open));
    button.tabIndex = open ? 0 : -1;
  }
  // a tab without anything: its owner reads in a line how it fills, a visitor that there is nothing on the whole page
  const visitor = Boolean(ownPage.publicId || ownPage.edit?.peeking);
  const all = !AniiProfileBlocks.hasTabs(page);
  const filled = page.blocks.some((block) => !block.hidden && !["picture", "name", "tabs", "share", "line", "cover"].includes(block.type)
    && (all || block.on === tab || (visitor && block.on === "all")) && blockFilled(block));
  const empty = pagePart("empty");
  empty.textContent = editing || filled ? "" : visitor ? "Nothing here yet" : TAB_EMPTY[all ? "overview" : tab];
  empty.hidden = !empty.textContent;
}
function setTab(tab) {
  ownPage.tab = tab;
  if (PROFILE_VIEW) window.history.replaceState(null, "", `${window.location.pathname}${AniiProfileTabs.address(window.location.search, tab)}${window.location.hash}`);
}
function openTab(tab) {
  if (!ownPage.page || tab === ownPage.tab) return;
  setTab(tab);
  const nav = pagePart("nav");
  const was = nav.getBoundingClientRect().top;
  if (ownPage.edit) drawEditing(); else drawPage();
  // the tabs stay under the pointer, whatever is higher or lower now
  const moved = nav.getBoundingClientRect().top - was;
  if (Math.abs(moved) > 1) pageScroller().scrollBy({ top: moved, behavior: "instant" });      // profile-edit.js
}
// a block that was added, brought back or moved opens the tab it is on
function followPart(block) {
  if (!block || block.hidden) return;
  if (block.on !== "all" && block.on !== ownPage.tab && AniiProfileBlocks.hasTabs(ownPage.edit.page)) setTab(block.on);
}
pagePart("nav").addEventListener("click", (event) => {
  const button = event.target.closest("[data-nav]");
  if (button) openTab(button.dataset.nav);
});
pagePart("nav").addEventListener("keydown", (event) => {
  const buttons = [...pagePart("nav").children].filter((button) => !button.hidden);
  const at = buttons.indexOf(event.target.closest("[data-nav]"));
  const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: buttons.length - 1 }[event.key];
  if (at < 0 || to === undefined) return;
  event.preventDefault();
  const next = buttons[(to + buttons.length) % buttons.length];
  openTab(next.dataset.nav);
  next.focus({ preventScroll: true });
});
