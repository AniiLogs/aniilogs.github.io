// game-audit: n/a (no game facts)
// The top of a player's page and its four tabs. The page is saved as one list of parts (profile-page.js); here is
// which tab each of them shows on, the picture and the numbers at the top, and the site's own parts beside them.
// ?tab=season opens a tab; without it, or with one this profile has nothing for, it is the first that has something.

const AniiProfileTabs = (() => {
  const TABS = ["overview", "season", "collection", "photos"];
  const PLACES = { about: ["overview"], history: ["overview", "season"], trophies: ["season"], interlink: ["season"], sim: ["season"], eggheist: ["season"],
    collection: ["collection"], photos: ["photos"] };
  const of = (block) => PLACES[block.type] || ["overview"];       // what the player wrote themselves: Overview
  const has = (tab, block) => of(block).includes(tab);
  function fromAddress(search) {
    const tab = new URLSearchParams(search).get("tab");
    return TABS.includes(tab) ? tab : "overview";
  }
  function address(search, tab) {
    const next = new URLSearchParams(search);
    if (tab === "overview") next.delete("tab"); else next.set("tab", tab);
    return `?${next}`;
  }
  // The tabs to offer. blocks: the parts with something to show; fixed: the tabs the site's own parts are on (a headline
  // is on Overview). The owner gets all four, a visitor only those that hold something, or Overview when none does;
  // the runs, on Overview too, are no reason for a Season tab.
  function shown({ blocks, fixed, owner }) {
    const tabs = TABS.filter((tab) => owner || fixed.includes(tab) || blocks.some((block) => of(block)[0] === tab));
    return tabs.length ? tabs : ["overview"];
  }
  // Parts beside each other whose neighbour is out (in another tab, or empty) share the row it left: id -> { size,
  // column }. A row where a part had its side keeps the order of the sides; without one the page picks (column "").
  // blocks: the page's parts in order; a group ends at a part that takes the whole row. One that lost nobody stays.
  const SPANS = { third: 2, half: 3, wide: 4, full: 6 };
  function closeUp(blocks, isOut) {
    const sizes = new Map();
    let group = [];
    const close = () => {
      const left = group.filter((block) => !isOut(block));
      if (left.length < group.length) {
        const rows = [];
        for (const block of left) {
          const row = rows.at(-1);
          const span = SPANS[block.size] || 6;
          if (row && row.span + span <= 6) row.span += span; else rows.push({ span, parts: [] });
          rows.at(-1).parts.push(block);
        }
        for (const { parts } of rows) {
          const sided = parts.some(({ column }) => Number.isInteger(column));
          if (sided) parts.sort((a, b) => (a.column ?? 0) - (b.column ?? 0));
          const [ids, spans] = [parts.map(({ id }) => id), parts.map(({ size }) => SPANS[size] || 6)];
          const [one, two] = spans;
          const names = ids.length === 1 ? ["full"] : ids.length === 3 ? ["third", "third", "third"]
            : one === two ? ["half", "half"] : one > two ? ["wide", "third"] : ["third", "wide"];
          let column = 0;
          ids.forEach((id, index) => {
            sizes.set(id, { size: names[index], column: sided && names[index] !== "full" ? column : "" });
            column += SPANS[names[index]];
          });
        }
      }
      group = [];
    };
    for (const block of blocks) if (block.size === "full" && !isOut(block)) close(); else group.push(block);
    close();
    return sizes;
  }
  // A page from before the tabs, with the widths and sides its tabs show: what Edit profile starts from, so that the page
  // looks in it as it does outside, and from then on as it was arranged there (page.tabbed). isOut: the empty parts.
  function settled(page, isOut) {
    if (page.tabbed) return page;
    const shown = page.blocks.filter((block) => !block.hidden);
    // a part on two tabs keeps the width of its first one, and counts as a neighbour on both
    const sizes = new Map([...TABS].reverse().flatMap((tab) => [...closeUp(shown, (block) => !of(block).includes(tab) || isOut(block))]));
    return { ...page, tabbed: true, blocks: page.blocks.map((block) => {
      const now = sizes.get(block.id);
      if (!now) return block;
      const { column, ...rest } = block;
      return { ...rest, size: now.size, ...(now.column === "" ? {} : { column: now.column }) };
    }) };
  }
  // The numbers at the top: only the ones this profile has. [name, value]
  function keyNumbers(overview) {
    const characters = overview.characters || [];
    const main = characters.find((character) => character.name && character.name === overview.main?.name) || characters[0];
    const { aniilog = {}, lists = [] } = overview.collection || {};
    const badges = (Array.isArray(lists) ? lists : []).find((list) => list?.id === "badges");
    return [
      ["Level", main?.level],
      ["Interlink stars", overview.leaderboards?.interlinkParts?.current?.stars],
      ["Sparkling", overview.gameStats?.sparklingAniimo ?? aniilog.sparkling],
      ["Badges", badges?.done],
    ].filter(([, value]) => Number.isInteger(value) && value > 0);
  }
  return { TABS, of, has, fromAddress, address, shown, closeUp, settled, keyNumbers };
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
  const seen = kept.photos && page.look.background.startsWith("photo:") ? { ...page, look: { ...page.look, background: "plain" } } : page;
  return !kept.about ? seen : { ...seen, status: "", links: [], headline: "", line: "",
    blocks: seen.blocks.filter((block) => !AniiProfilePage.isOwn(block)).map(({ title, captions, ...block }) => block) };
}

// ---- the top
let artAsked = "";
async function drawArt(page) {
  const art = pagePart("art");
  const block = page.blocks.find((item) => item.id === "photos");
  const cover = block?.cover && !block.hidden && (overviewSeen().photos || []).find((photo) => String(photo.id) === block.cover);
  const behind = /^photo:(.+)$/u.exec(page.look.background)?.[1];
  const wanted = cover ? `cover:${cover.id}` : page.look.background;
  if (wanted === artAsked) return;
  artAsked = wanted;
  art.classList.toggle("is-photo", Boolean(cover || behind));
  art.style.removeProperty("background-image");
  let source = "";
  if (cover || behind) source = await photoSource(cover || { id: behind, url: `/api/photos/${encodeURIComponent(behind)}` }).catch(() => "");
  else if (wanted !== "plain") source = contentFile(`assets/profile/backgrounds/${wanted}.webp`);
  if (!source || wanted !== artAsked) return;
  // until it is here, the background's own colours (profile-page.css)
  const picture = new Image();
  picture.addEventListener("load", () => { if (wanted === artAsked) art.style.backgroundImage = `url("${source}")`; });
  picture.src = source;
}
function drawKeys(overview) {
  const list = pagePart("keys");
  const items = AniiProfileTabs.keyNumbers(overview).map(([label, value]) => {
    const item = element("li");
    item.append(element("strong", "", numberFormat.format(value)), element("small", "", label));
    return item;
  });
  list.replaceChildren(...items);
  list.hidden = !items.length;
}
// Edit profile and the link stand under the top for the owner; for a visitor the link and Report close the page
function placeShare(visitor) {
  const share = profileOverview.querySelector("[data-profile-share]");
  share.classList.toggle("is-foot", visitor);
  if (visitor) pageRoot.append(share); else pagePart("nav").before(share);
}

// ---- the site's own parts: the badges worn, About, the places, the numbers from the game's Profile screen
let fixedForVisitor = false;
function drawFixed() {
  const seen = overviewSeen();
  const visitor = Boolean(ownPage.publicId || ownPage.edit?.peeking);
  drawKeys(seen);
  drawFacts({ overview: seen });
  drawPlaces({ overview: seen });
  renderGameStats(seen.gameStats);
  pagePart("stats").hidden = profileOverview.querySelector("[data-overview-stats]").hidden;
  void drawWorn(seen);                             // profile-worn.js
  if (visitor !== fixedForVisitor && !ownPage.publicId) renderCollection(ownPage.overview.collection, visitor);      // profile-collection.js
  fixedForVisitor = visitor;
  sitePanel("history").querySelector("[data-history-visibility]")?.toggleAttribute("hidden", visitor);
}

// ---- the tabs
const TAB_EMPTY = {
  overview: "Write a few words or show an Aniimo here: press Edit profile.",
  season: "Your scores, places and runs show up here once you play Interlink, the Sim or Egg Heist with aLogs open.",
  collection: "Your Aniilog, Lumin Amber, pins and badges show up here once you play with aLogs open.",
  photos: "The photos you upload from the aLogs app show up here.",
};
const fixedParts = () => [...pagePart("fixed").querySelectorAll("[data-fixed]")];
const partFilled = (block, editing) => !block.hidden && (AniiProfilePage.isOwn(block) ? Boolean(editing || block.text || block.form)
  : !sitePanel(block.id).hidden && !ownPage.away.has(block.id));
function tabsNow(page) {
  const editing = Boolean(ownPage.edit) && !ownPage.edit.peeking;
  return AniiProfileTabs.shown({
    blocks: page.blocks.filter((block) => partFilled(block, editing)),
    fixed: [...fixedParts().filter((part) => !part.hidden).map((part) => part.dataset.fixed), ...(pagePart("headline").hidden ? [] : ["overview"])],
    owner: !ownPage.publicId && !ownPage.edit?.peeking,
  });
}
// before the parts are placed: a tab this profile has nothing for isn't open, but the first that has something
function settleTab(page) {
  const tabs = tabsNow(page);
  if (!tabs.includes(ownPage.tab)) [ownPage.tab] = tabs;
}
function drawTabs(page, editing) {
  const { tab } = ownPage;
  const tabs = tabsNow(page);
  const nav = pagePart("nav");
  const visitor = Boolean(ownPage.publicId || ownPage.edit?.peeking);
  pageRoot.dataset.tab = tab;
  nav.hidden = tabs.length < 2;
  for (const button of nav.children) {
    const open = button.dataset.nav === tab;
    button.hidden = !tabs.includes(button.dataset.nav);
    button.setAttribute("aria-selected", String(open));
    button.tabIndex = open ? 0 : -1;
  }
  pagePart("body").setAttribute("aria-labelledby", `pp-nav-${tab}`);
  for (const part of fixedParts()) part.classList.toggle("is-other-tab", part.dataset.fixed !== tab);
  for (const name of ["headline", "start"]) pagePart(name).classList.toggle("is-other-tab", tab !== "overview");
  // a tab without a part: its owner reads in a line how it fills, a visitor that there is nothing on the whole page
  const parts = page.blocks.some((block) => AniiProfileTabs.has(tab, block) && partFilled(block, editing));
  const fixed = fixedParts().some((part) => !part.hidden && part.dataset.fixed === tab);
  const words = tab === "overview" && !(pagePart("headline").hidden && pagePart("start").hidden);
  const empty = pagePart("empty");
  empty.textContent = parts || words ? "" : visitor ? (fixed || tabs.length > 1 ? "" : "Nothing here yet") : TAB_EMPTY[tab];
  empty.hidden = !empty.textContent;
  pagePart("body").classList.toggle("has-side", fixed);
  pagePart("body").classList.toggle("has-main", Boolean(parts || words || !empty.hidden));
}
// the badges come later than the rest (profile-worn.js)
function fixedCame() {
  if (!ownPage.page) return;
  drawTabs(pageSeen(ownPage.edit?.page || ownPage.page), Boolean(ownPage.edit) && !ownPage.edit.peeking);
  fitBlocks();                                     // profile-fit.js: the column beside them came or went
}
function setTab(tab) {
  ownPage.tab = tab;
  if (PROFILE_VIEW) window.history.replaceState(null, "", `${window.location.pathname}${AniiProfileTabs.address(window.location.search, tab)}${window.location.hash}`);
}
function openTab(tab) {
  if (!ownPage.page || tab === ownPage.tab) return;
  setTab(tab);
  if (ownPage.edit) drawEditing(); else drawPage();
  // from far down on one tab to the start of the next
  const under = pagePart("body").getBoundingClientRect().top - pagePart("nav").getBoundingClientRect().bottom;
  if (under < 0) pageScroller().scrollBy({ top: under - 12, behavior: "instant" });      // profile-edit.js
}
// a part that was added or brought back opens its tab; true when that is another one
function followPart(block) {
  if (!block || block.hidden || AniiProfileTabs.has(ownPage.tab, block)) return false;
  setTab(AniiProfileTabs.of(block)[0]);
  return true;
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
