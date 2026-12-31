// The player's own page around the profile's cards: background, picture, colour, headline and blocks they place
// themselves, beside a column that has the same shape on every profile. The server checks and keeps it
// (src/profile-page.js); showProfilePage() draws it, "Edit profile" changes it in place. Loaded after profile.js and
// shares its names (element, profileOverview, apiFetch, siteConfig, trophyCard, ownPhotoUrl, saveProfileForm).

// ---------------------------------------------------------------- the page as data (no DOM: tested on its own)
const AniiProfilePage = (() => {
  const SITE_BLOCKS = ["about", "trophies", "photos", "interlink", "sim", "eggheist", "collection", "history"];
  const OWN_BLOCKS = ["text", "aniimo"];
  const OWN_BLOCKS_MAX = 12;
  const SIZES = ["third", "half", "wide", "full"];
  const COLUMNS = { third: [0, 2, 4], half: [0, 3], wide: [0, 2], full: [] };      // where on the row's six a part may start
  const HEIGHTS = ["", "short", "medium", "tall"];
  // the site's own page: what everyone starts with
  const SITE_SIZES = { interlink: "half", sim: "half", eggheist: "half", collection: "half" };
  const isOwn = (block) => OWN_BLOCKS.includes(block.type);

  const siteBlock = (id) => ({ id, type: id, size: SITE_SIZES[id] || "full" });
  function defaultPage() {
    return { look: { background: "plains", color: "mint", font: "classic" }, status: "", links: [], headline: "", line: "", blocks: SITE_BLOCKS.map(siteBlock) };
  }
  // the page to draw: the saved one, else the site's with the cards as they were arranged before (1 column was about
  // half of this page's width, 2 and 3 all of it). A card the page doesn't name goes last, shown.
  function pageOf(saved, layout) {
    const page = saved ? structuredClone(saved) : defaultPage();
    if (!saved && layout && (layout.order?.length || layout.hidden?.length)) {
      const order = (layout.order || []).filter((id) => SITE_BLOCKS.includes(id));
      page.blocks = [...(order.includes("about") ? [] : ["about"]), ...order].map((id) => ({
        ...siteBlock(id),
        ...(order.includes(id) ? { size: layout.widths?.[id] > 1 || !SITE_SIZES[id] ? "full" : "half" } : {}),
        ...(HEIGHTS.includes(layout.heights?.[id]) && layout.heights[id] ? { height: layout.heights[id] } : {}),
      }));
    }
    const named = new Set(page.blocks.map((block) => block.id));
    page.blocks.push(...SITE_BLOCKS.filter((id) => !named.has(id)).map(siteBlock));
    if (!saved) for (const block of page.blocks) if (layout?.hidden?.includes(block.id)) block.hidden = true;
    return page;
  }
  const change = (page, id, values) => ({ ...page, blocks: page.blocks.map((block) => (block.id === id ? sided({ ...block, ...values }) : block)) });
  // a part whose side is kept, with another width: the nearest place that width has
  function sided({ column, ...block }) {
    const places = COLUMNS[block.size] || [];
    if (!Number.isInteger(column) || !places.length) return block;
    return { ...block, column: places.reduce((best, at) => (Math.abs(at - column) < Math.abs(best - column) ? at : best)) };
  }
  // where a drag ended: the part in front of `before` ("" = last), on the side it keeps (columns: its id -> column)
  function placeBlock(page, id, { before, columns }) {
    const moved = moveBlock(page, id, { before });
    return { ...moved, blocks: moved.blocks.map((block) => (Object.hasOwn(columns, block.id) ? sided({ ...block, column: columns[block.id] }) : block)) };
  }
  const removeBlock = (page, id) => ({ ...page, blocks: page.blocks.filter((block) => block.id !== id) });
  // step: -1 or +1 among the blocks that show (skip: ids of cards with nothing to show); before: the id it goes in
  // front of ("" = last)
  function moveBlock(page, id, { step = 0, before = null, skip = [] } = {}) {
    const moved = page.blocks.find((block) => block.id === id);
    if (!moved || before === id) return page;
    const rest = page.blocks.filter((block) => block.id !== id);
    let at = rest.length;
    if (before !== null) at = before ? rest.findIndex((block) => block.id === before) : rest.length;
    else {
      const shown = page.blocks.filter((block) => !block.hidden && !skip.includes(block.id));
      const next = shown[shown.indexOf(moved) + step];
      if (!next || !step) return page;
      at = rest.indexOf(next) + (step > 0 ? 1 : 0);
    }
    if (at < 0) return page;
    return { ...page, blocks: [...rest.slice(0, at), moved, ...rest.slice(at)] };
  }
  // a new block of the player's, first on the page; null when there are enough
  function addBlock(page, type, values = {}) {
    const own = page.blocks.filter(isOwn);
    if (own.length >= OWN_BLOCKS_MAX) return null;
    const used = own.filter((block) => block.type === type).map((block) => Number(block.id.split("-")[1]));
    const id = `${type}-${Math.max(0, ...used) + 1}`;
    return { page: { ...page, blocks: [{ id, type, size: "full", ...values }, ...page.blocks] }, id };
  }
  // the size whose share of the row is nearest to this one (0 to 1): the corner grip
  function sizeAt(share) {
    const parts = { third: 1 / 3, half: 1 / 2, wide: 2 / 3, full: 1 };
    return SIZES.reduce((best, size) => (Math.abs(parts[size] - share) < Math.abs(parts[best] - share) ? size : best), "full");
  }
  // the player's photos in their order: the cover, the ones they placed, then all others as they come (newest first).
  // ids: every photo's id, newest first; choice: the photos' block ({ cover, order, captions })
  const PHOTO_ORDER_MAX = 60;
  const CAPTIONS_MAX = 200;
  function photoOrder(ids, { cover = "", order = [] } = {}) {
    const placed = order.filter((id) => id !== cover && ids.includes(id));
    const known = new Set([cover, ...placed]);
    return { cover: ids.includes(cover) ? cover : "", placed, list: [...placed, ...ids.filter((id) => !known.has(id))] };
  }
  // the order after moving one photo (not the cover) by a step, or in front of another ("" = last): all up to the last
  // place that changed are placed from then on. null when nothing moves, or it is further down than an order is kept.
  function movePhoto(ids, choice, id, { step = 0, before = null } = {}) {
    const { placed, list } = photoOrder(ids, choice);
    const from = list.indexOf(id);
    const rest = list.filter((other) => other !== id);
    const to = before === null ? from + step : before ? rest.indexOf(before) : rest.length;
    if (from < 0 || to < 0 || to > rest.length || to === from || to >= PHOTO_ORDER_MAX) return null;
    const count = from > to ? Math.max(to + 1, placed.length + (from >= placed.length ? 1 : 0)) : Math.max(to + 1, placed.length);
    return [...rest.slice(0, to), id, ...rest.slice(to)].slice(0, Math.min(count, PHOTO_ORDER_MAX));
  }
  // the cover on or off; the one before goes to the front of the others
  function coverPhoto(ids, choice, id) {
    const { cover, placed } = photoOrder(ids, choice);
    return { cover: cover === id ? "" : id, order: [...(cover ? [cover] : []), ...placed.filter((other) => other !== id)].slice(0, PHOTO_ORDER_MAX) };
  }
  // where a link may go, as the server has it (src/profile-page.js cleanLink): the site, the address kept, and the name
  // in it to show ("" when it is only a code)
  const LINKS_MAX = 5;
  const LINK_SITES = [
    ["discord", "Discord", /^(?:discord\.gg|discord(?:app)?\.com\/invite)\/([A-Za-z0-9-]{2,64})$/u, "https://discord.gg/", () => ""],
    ["youtube", "YouTube", /^youtube\.com\/((?:@|c\/|user\/)[\p{L}\p{M}\p{N}._·-]{1,60}|channel\/UC[A-Za-z0-9_-]{22})$/u, "https://www.youtube.com/", (at) => (at.startsWith("channel/") ? "" : at.replace(/^(?:c|user)\//u, ""))],
    ["youtube", "YouTube", /^(?:youtube\.com\/(?:watch|shorts|live)|youtu\.be)\/([A-Za-z0-9_-]{11})$/u, "https://www.youtube.com/watch?v=", () => ""],
    ["twitch", "Twitch", /^twitch\.tv\/([A-Za-z0-9_]{3,25})$/u, "https://www.twitch.tv/", (at) => at],
    ["x", "X", /^(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})$/u, "https://x.com/", (at) => `@${at}`],
    ["steam", "Steam", /^steamcommunity\.com\/(id\/[A-Za-z0-9_-]{2,32}|profiles\/\d{17})$/u, "https://steamcommunity.com/", (at) => (at.startsWith("id/") ? at.slice(3) : "")],
  ];
  function linkOf(raw) {
    const text = String(raw || "").trim();
    if (!text || text.length > 300) return null;
    let place;
    try {
      const url = new URL(/^https?:\/\//iu.test(text) ? text : `https://${text}`);
      if (url.username || url.password || url.port) return null;
      const host = url.hostname.replace(/^(?:www|m|music)\./u, "");
      const path = decodeURIComponent(url.pathname).replace(/\/+$/u, "");
      place = `${host}${path}${host === "youtube.com" && path === "/watch" ? `/${url.searchParams.get("v") || ""}` : ""}`;
    } catch {
      return null;
    }
    for (const [site, name, pattern, start, handle] of LINK_SITES) {
      const found = pattern.exec(place);
      if (found) return { site, name, url: encodeURI(`${start}${found[1]}`), handle: handle(found[1]) };
    }
    return null;
  }
  return { PHOTO_ORDER_MAX, CAPTIONS_MAX, photoOrder, movePhoto, coverPhoto, LINKS_MAX, linkOf, SITE_BLOCKS, SIZES, HEIGHTS, OWN_BLOCKS_MAX, COLUMNS, isOwn, defaultPage, pageOf, change, removeBlock, moveBlock, placeBlock, addBlock, sizeAt };
})();
window.AniiProfilePage = AniiProfilePage;

// ---------------------------------------------------------------- drawing it
const PAGE_BACKGROUNDS = [["plains", "Meadow"], ["coral", "Coral bay"], ["night", "Night sky"], ["emblem", "Emblem"]];
const PAGE_COLORS = [["mint", "Mint"], ["green", "Green"], ["gold", "Gold"], ["pink", "Pink"], ["violet", "Violet"], ["blue", "Blue"], ["coral", "Coral"]];
const PAGE_FONTS = [["classic", "Classic"], ["bold", "Bold"], ["calm", "Calm"]];
const PAGE_HEIGHT_NAMES = { "": "Auto", short: "Short", medium: "Medium", tall: "Tall" };

const pageRoot = profileOverview.querySelector("[data-page]");
const pageGrid = pageRoot.querySelector(".profile-overview-grid");
const pagePart = (name) => profileOverview.querySelector(`[data-page-${name}]`);
const sitePanel = (id) => pageGrid.querySelector(`:scope > [data-overview-panel="${id}"]`);
const siteTitles = new Map(AniiProfilePage.SITE_BLOCKS.map((id) => [id, sitePanel(id).querySelector("h3").textContent]));
const contentFile = (path) => {
  const base = String(siteConfig.contentBaseUrl || "").replace(/\/+$/u, "");
  return base ? `${base}/${path}` : "";
};
const pageText = (english) => window.AniipediaI18n?.translate(english) || english;

// what is on screen: the profile as the server sent it, the page drawn from it, and the edit while there is one
const ownPage = { overview: null, publicId: "", page: null, edit: null, tab: "overview", noRuns: false, away: new Set() };

// every Aniimo by its form id: { id, name, icon, label }, path: the icon's in the content release
let pageAniimo = null;
function aniimoForms() {
  pageAniimo ||= loadContentData("aniilog_data.json").then((data) => new Map((data?.entries || []).filter((entry) => entry.form_id && entry.name)
    .map((entry) => [String(entry.form_id), { id: String(entry.form_id), name: entry.name, label: entry.form_label || "", path: entry.icon || "", icon: entry.icon ? contentFile(entry.icon) : "" }])));
  return pageAniimo;
}

// The Aniimo they picked, else their Discord picture, else the Aniimo they earn the most AniiPoints with, else their
// name's first letter
function mostUsedAniimo(main) {
  if (!main?.icon || !ownPage.overview) return;
  ownPage.mostUsed = main;
  drawPicture((ownPage.edit?.page || ownPage.page).look.picture);
}
function drawPicture(form) {
  const holder = pagePart("picture");
  const name = String(ownPage.overview?.profile?.displayName || "?");
  const letter = element("span", "pp-letter", [...name][0]?.toUpperCase() || "?");
  letter.dataset.i18nSkip = "";
  holder.replaceChildren(letter);
  const avatar = ownPage.overview?.profile?.avatarUrl;
  if (!form && avatar) {
    const picture = element("img");
    picture.alt = "";
    picture.addEventListener("error", () => picture.replaceWith(letter), { once: true });
    picture.src = avatar;
    holder.replaceChildren(picture);
  } else if (!form && ownPage.mostUsed) {
    const picture = element("img");
    picture.alt = ownPage.mostUsed.name;
    picture.addEventListener("load", () => { if (letter.isConnected) holder.replaceChildren(picture); }, { once: true });
    picture.src = contentFile(ownPage.mostUsed.icon);
  }
  if (!form) return;
  void aniimoForms().then((forms) => {
    const known = forms.get(form);
    if (!known?.icon || (ownPage.edit?.page || ownPage.page).look.picture !== form) return;
    const picture = element("img");
    picture.alt = known.name;
    picture.addEventListener("load", () => holder.replaceChildren(picture), { once: true });
    picture.src = known.icon;
  });
}

// a photo's address: anyone's on a public profile, your own with your sign-in
const photoSource = async (photo) => (ownPage.publicId ? `${API_URL.replace(/\/api$/u, "")}${photo.url}` : ownPhotoUrl(photo));
let wallAsked = 0;
async function drawLook(look) {
  const photo = /^photo:(.+)$/u.exec(look.background)?.[1];
  pageRoot.dataset.color = look.color;
  pageRoot.dataset.font = look.font;
  pageRoot.dataset.background = photo ? "photo" : look.background;
  document.body.classList.toggle("has-page-wall", look.background !== "plain");
  const wall = pagePart("wall");
  const asked = ++wallAsked;
  let source = "";
  if (photo) source = await photoSource({ id: photo, url: `/api/photos/${encodeURIComponent(photo)}` }).catch(() => "");
  else if (look.background !== "plain") source = contentFile(`assets/profile/backgrounds/${look.background}.webp`);
  if (asked !== wallAsked) return;
  wall.style.removeProperty("background-image");
  if (!source) return;
  // only once it's here: until then, and when it's gone, the background's own colours show
  const picture = new Image();
  picture.addEventListener("load", () => { if (asked === wallAsked) wall.style.backgroundImage = `url("${source}")`; });
  picture.src = source;
}

function drawFacts({ overview }) {
  const part = pagePart("facts");
  const characters = overview.characters || [];
  const main = characters.find((character) => character.name && character.name === overview.main?.name) || characters[0];
  const rows = [];
  const add = (label, value, skip = false) => {
    const row = element("div");
    const text = element("dd", "", value);
    if (skip) text.dataset.i18nSkip = "";
    row.append(element("dt", "", label), text);
    rows.push(row);
    return row;
  };
  const named = (character) => `${character.name || `UID ${character.gameUid}`}${{ female: " ♀", male: " ♂" }[character.gender] || ""}`;
  if (main) {
    add("Character", named(main), true);
    if (Number.isInteger(main.level)) add("Level", numberFormat.format(main.level));
    const addMeter = (label, done, total) => {
      const row = add(label, `${numberFormat.format(done)} / ${numberFormat.format(total)}`);
      const meter = element("span", "profile-meter");
      const fill = element("i");
      fill.style.width = `${Math.min(100, (done / total) * 100).toFixed(1)}%`;
      meter.setAttribute("aria-hidden", "true");
      meter.append(fill);
      row.append(meter);
    };
    if (Number.isInteger(main.exp) && main.expNeeded > 0) addMeter("EXP", main.exp, main.expNeeded);
    const top = ProfileProgress.toTop(main);               // profile-progress.js
    if (top) addMeter(`EXP to level ${top.level}`, top.done, top.total);
    if (main.server) add("Server", main.server);
    const others = characters.filter((character) => character !== main);
    if (others.length) add("Also plays", others.map(named).join(", "), true);
  }
  if (overview.profile?.joinedAt) {
    add("Joined AniiLogs", new Date(overview.profile.joinedAt * 1000).toLocaleDateString(window.AniipediaI18n?.intlLocale, { dateStyle: "medium" }));
  }
  part.querySelector("dl").replaceChildren(...rows);
  part.hidden = !rows.length;
}

// one line per mode with a place on its board, the best of each
function drawPlaces({ overview }) {
  const boards = overview.leaderboards || {};
  const rows = [];
  const add = (mode, label, detail, position, players, href, icon = null) => {
    const row = element("li");
    const mark = element("span", `pp-mark is-${mode}`);
    mark.setAttribute("aria-hidden", "true");
    mark.append(icon || trophyIcon({ interlink: "score", sim: "time", eggheist: "rank" }[mode]));
    const text = element("span", "pp-place-text");
    const line = element("small");
    line.append(...facts(detail));                 // profile.js
    text.append(element("strong", "", label), line);
    const place = element("a", "pp-place", `#${numberFormat.format(position)}`);
    place.href = href;
    place.append(element("small", "", `of ${numberFormat.format(players)}`));
    row.append(mark, text, place);
    rows.push(row);
  };
  const season = boards.interlinkParts?.current || (boards.interlinkSeason ? { ...boards.interlinkSeason, label: `Season ${boards.interlinkSeason.season}` } : null);
  if (season?.rank) add("interlink", "Holo-Battle Interlink", [season.label, `${numberFormat.format(season.stars || 0)} stars`], season.rank, season.players, "/leaderboard/?mode=interlink");
  const best = (rowsOf) => (rowsOf || []).filter((entry) => entry.position).sort(AniiProfileFaces.betterPlace)[0];
  const sim = best(boards.sim_run);
  if (sim) add("sim", "Holo-Battle Sim", sim.trialName ? [sim.trialName, clockTime(sim.clearTimeS)] : [`Best clear ${clockTime(sim.clearTimeS)}`], sim.position, sim.players, boardLink(sim, "sim_run").href);
  const heist = (boards.eggheist_season || []).find((entry) => entry.position);
  if (heist) add("eggheist", "Egg Heist", [heist.seasonRank?.name || "Unranked"], heist.position, heist.players, boardLink(heist, "eggheist_season").href, eggRankIcon(heist.seasonRank?.tier));
  const part = pagePart("places");
  part.querySelector("ul").replaceChildren(...rows);
  part.hidden = !rows.length;
}

// text the player types on the page itself: saved with the page, one Undo step per visit to the field
// a textarea as high as its text; it must be on the page
function growField(field) { field.style.height = "auto"; field.style.height = `${field.scrollHeight + 2}px`; }
function writingField({ value, max, label, placeholder = "", lines = false, wraps = false, className = "", put }) {
  const tall = lines || wraps;                            // wraps: one line of text that breaks when it is long (the headline)
  const field = element(tall ? "textarea" : "input", `pp-write ${className}`);
  if (!tall) field.type = "text";
  field.value = value;
  field.maxLength = max;
  // the translator leaves a textarea alone, its hint included
  field.placeholder = tall ? pageText(placeholder) : placeholder;
  field.setAttribute("aria-label", tall ? pageText(label) : label);
  if (tall) { field.rows = lines ? 3 : 1; requestAnimationFrame(() => { if (field.isConnected) growField(field); }); }
  if (wraps) field.addEventListener("keydown", (event) => { if (event.key === "Enter" && !event.isComposing) event.preventDefault(); });
  let noted = false;
  field.addEventListener("focus", () => { noted = false; });
  field.addEventListener("input", () => {
    if (!noted) { noted = true; noteStep(); }
    put(wraps ? field.value.replace(/\s*\n\s*/gu, " ") : field.value);
    if (tall) growField(field);
    syncEditBar();
  });
  return field;
}
const playerText = (tag, className, text) => {
  const node = element(tag, className, text);
  node.dataset.i18nSkip = "";
  return node;
};

function drawHeadline(page, editing) {
  const box = pagePart("headline");
  box.replaceChildren();
  if (editing) {
    box.append(
      writingField({ value: page.headline, max: 80, label: "Headline", placeholder: "Write a headline", className: "is-headline", wraps: true, put: (text) => { ownPage.edit.page.headline = text; } }),
      writingField({ value: page.line, max: 120, label: "Line under the headline", placeholder: "One line about you", className: "is-line", wraps: true, put: (text) => { ownPage.edit.page.line = text; } }),
    );
  } else {
    if (page.headline) box.append(playerText("p", "pp-headline-text", page.headline));
    if (page.line) box.append(playerText("p", "pp-headline-line", page.line));
  }
  box.hidden = !box.childElementCount;
}

// the status under the name, and the player's links: a button each, to the few sites the server lets through
const LINK_ICONS = {
  discord: () => document.querySelector("svg[data-discord-icon]")?.querySelector("path")?.getAttribute("d"),
  youtube: () => "M4.5 5h15A2.5 2.5 0 0 1 22 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 16.5v-9A2.5 2.5 0 0 1 4.5 5ZM10 8.5v7l6-3.5Z",
  twitch: () => "M5 2h16v12l-5 5h-4l-3 3H7v-3H3V6ZM6 4v12h4v2.5L12.5 16H16l3-3V4ZM10.5 7h2v5h-2ZM15 7h2v5h-2Z",
  x: () => "M3 3h5.6l4.5 6.1L18.3 3H21l-6.7 7.8L21.7 21h-5.6l-4.9-6.7L5.4 21H2.7l7.2-8.5ZM6.5 4.8 17 19.2h1.5L8 4.8Z",
  steam: () => "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM15 6a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Zm0 1.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM3.5 12.5l5 2.1a2.5 2.5 0 0 1 1.6-.3L12.2 12l1.6 1.6-1.5 2a2.6 2.6 0 1 1-5 .9L4 15Z",
};
function linkIcon(site) {
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  path.setAttribute("fill", "currentColor");
  path.setAttribute("fill-rule", "evenodd");
  path.setAttribute("d", LINK_ICONS[site]?.() || "");
  icon.append(path);
  return icon;
}
function linkRow(text, index) {
  const row = element("li", "pp-link-row");
  const mark = element("span", "pp-link-mark");
  const note = element("small");
  const show = (value) => {
    const link = AniiProfilePage.linkOf(value);
    mark.replaceChildren(...(link ? [linkIcon(link.site)] : []));
    note.textContent = link || !value.trim() ? "" : "Only Discord, YouTube, Twitch, X and Steam links work here.";
  };
  const field = writingField({ value: text, max: 300, label: "Link", placeholder: "youtube.com/@name", className: "is-link", put: (value) => {
    const { page } = ownPage.edit;
    ownPage.edit.page = { ...page, links: page.links.map((link, at) => (at === index ? value : link)) };
    show(value);
  } });
  field.inputMode = "url";
  field.dataset.i18nSkip = "";
  const remove = element("button", "profile-tool-button", "✕");
  remove.type = "button";
  remove.title = "Remove this link";
  remove.setAttribute("aria-label", "Remove this link");
  remove.addEventListener("click", () => { const { page } = ownPage.edit; commit({ ...page, links: page.links.filter((link, at) => at !== index) }); });
  show(text);
  row.append(mark, field, remove, note);
  return row;
}
function drawSocial(page, editing) {
  const box = pagePart("social");
  const links = page.links || [];
  box.replaceChildren();
  if (editing) {
    box.append(writingField({ value: page.status || "", max: 80, label: "Status", placeholder: "What are you up to?", className: "is-status", wraps: true, put: (text) => { ownPage.edit.page.status = text; } }));
    const list = element("ul", "pp-link-rows");
    list.append(...links.map(linkRow));
    const add = element("button", "profile-tool-button pp-add", "Link");
    add.type = "button";
    add.title = "Discord, YouTube, Twitch, X or Steam";
    add.disabled = links.length >= AniiProfilePage.LINKS_MAX;
    add.addEventListener("click", () => {
      const { page: now } = ownPage.edit;               // with what was typed since this was drawn
      commit({ ...now, links: [...(now.links || []), ""] });
      pagePart("social").querySelector("li:last-child input")?.focus();
    });
    box.append(list, add);
  } else {
    if (page.status) box.append(playerText("p", "pp-status", page.status));
    const list = element("ul", "pp-links");
    for (const link of links.map(AniiProfilePage.linkOf).filter(Boolean)) {
      const item = element("li");
      const button = element("a", "pp-link");
      button.href = link.url;
      button.target = "_blank";
      button.rel = "noopener noreferrer nofollow ugc";
      button.dataset.i18nSkip = "";
      button.title = link.handle ? `${link.name}: ${link.handle}` : link.name;
      button.setAttribute("aria-label", button.title);
      button.append(linkIcon(link.site), element("span", "", link.handle || link.name));
      item.append(button);
      list.append(item);
    }
    if (list.childElementCount) box.append(list);
  }
  box.hidden = !box.childElementCount;
}

// what a new page's owner can do first; only they see it, until they save a page
function drawStart(show) {
  const box = pagePart("start");
  box.hidden = !show;
  if (!show) { box.replaceChildren(); return; }
  const steps = [
    ["Choose a picture and a background", "Any Aniimo, a place in the game or your own photo.", "Choose", () => startEditing("looks")],
    ["Write a line about you", "It shows at the top of your page.", "Write", () => startEditing("headline")],
    ["Add a status and your links", "What you're up to, and your Discord, YouTube, Twitch, X or Steam.", "Add", () => startEditing("status")],
    ["Show an Aniimo", "Pick one and say why.", "Pick", () => startEditing("aniimo")],
    ["Get aLogs", "It fills in your level, runs, places and photos while you play.", "Get it", "/companion/"],
  ].map(([title, text, action, target], index) => {
    const item = element("li");
    const words = element("span");
    words.append(element("strong", "", title), element("small", "", text));
    const button = element(typeof target === "string" ? "a" : "button", `profile-tool-button${index ? "" : " is-primary"}`, action);
    if (typeof target === "string") button.href = target; else { button.type = "button"; button.addEventListener("click", target); }
    item.append(words, button);
    return item;
  });
  const list = element("ol");
  list.append(...steps);
  box.replaceChildren(element("h3", "", "Make it yours"), element("p", "", "Only you see this box."), list);
}

// Every change in edit mode draws the parts anew. The forms and the pictures are kept once they are here, so that a part
// has its full height at once and nothing below it jumps.
let aniimoKnown = null;
const aniimoPictures = new Map();                 // block id -> { form, picture, look }
function aniimoBody(block, editing) {
  const body = element("div", "pp-aniimo");
  const art = element("div", "pp-aniimo-art");
  const words = element("div", "pp-aniimo-words");
  const name = element("h4", "", editing ? "No Aniimo picked yet" : "");
  words.append(name);
  if (editing) {
    const pick = element("button", "profile-tool-button", block.form ? "Pick another" : "Pick an Aniimo");
    pick.type = "button";
    pick.addEventListener("click", () => pickAniimo((form) => commit(AniiProfilePage.change(ownPage.edit.page, block.id, { form }), block.id)));
    words.append(pick, writingField({ value: block.text || "", max: 300, lines: true, label: "Why this Aniimo", placeholder: "Say why", put: (text) => { putBlock(block.id, { text }); } }));
  } else if (block.text) words.append(playerText("p", "", block.text));
  body.append(words, art);
  const fill = (forms) => {
    const known = forms.get(block.form);
    if (!known) return;
    const link = element("a", "", known.name);
    link.href = window.AniilogsAniimoLink?.url(known.id) || `/explorer/?aniimo=${encodeURIComponent(known.id)}`;
    name.replaceChildren(link);
    if (known.label) name.after(element("small", "", known.label));
    let kept = aniimoPictures.get(block.id);
    if (kept?.form !== block.form) {
      const picture = element("img");
      kept = { form: block.form, picture, look: "" };
      picture.alt = "";
      // newer Aniimo have no portrait: the picture their own page has, and only then the head
      const left = [contentFile(`assets/aniimo-art/large/${known.id}.webp`), known.icon].filter(Boolean);
      picture.addEventListener("error", () => {
        const next = left.shift();
        if (!next) { kept.gone = true; picture.remove(); return; }
        picture.parentElement?.classList.remove("is-whole");
        kept.look = next === known.icon ? "is-head" : "is-whole";
        picture.parentElement?.classList.add(kept.look);
        picture.src = next;
      });
      picture.src = contentFile(`assets/profile/aniimo/${known.id}.webp`);
      aniimoPictures.set(block.id, kept);
    }
    if (kept.look) art.classList.add(kept.look);
    art.replaceChildren(...(kept.gone ? [] : [kept.picture]));
  };
  if (block.form && aniimoKnown) fill(aniimoKnown);
  else if (block.form) void aniimoForms().then((forms) => { aniimoKnown = forms; fill(forms); });
  return body;
}

// the block's element: the site's own card, or a new one for the player's
function blockPanel(block, editing) {
  if (!AniiProfilePage.isOwn(block)) return sitePanel(block.id);
  const panel = element("article", "profile-panel is-own");
  panel.dataset.ownBlock = block.id;
  panel.append(element("h3"));
  if (block.type === "aniimo") panel.append(aniimoBody(block, editing));
  else if (editing) panel.append(writingField({ value: block.text || "", max: 1000, lines: true, label: "Text", placeholder: "Write something", put: (text) => { putBlock(block.id, { text }); } }));
  else panel.append(playerText("p", "pp-text", block.text || ""));
  return panel;
}
const blockTitle = (block) => ({ text: "Text", aniimo: "Aniimo" })[block.type] || siteTitles.get(block.id);

function drawAbout(editing) {
  const panel = sitePanel("about");
  const bio = editing ? ownPage.edit.bio : ownPage.edit?.bio ?? ownPage.overview.profile?.bio ?? "";
  panel.hidden = !editing && (!bio || Boolean(ownPage.edit?.peeking && keptPrivate().about));
  overviewBody("about").replaceChildren(editing
    ? writingField({ value: bio, max: 500, lines: true, label: "About me", placeholder: "A little about your Aniimo adventure…", put: (text) => { ownPage.edit.bio = text; } })
    : playerText("p", "pp-text", bio));
}

// the photos' card (its pictures are renderPhotos's in profile.js): the player's cover, order and captions, and while
// they edit, the tools for these on every photo
const PHOTOS_SHOWN = 6;
function drawPhotos(page, editing) {
  const grid = overviewBody("photos").querySelector(".profile-photo-grid");
  const choice = page.blocks.find((block) => block.id === "photos");
  if (!grid || !choice) return;
  const ids = (ownPage.overview.photos || []).map((photo) => String(photo.id));
  const { cover, list } = AniiProfilePage.photoOrder(ids, choice);
  const captions = choice.captions || {};
  const figures = new Map([...grid.querySelectorAll(":scope > [data-photo]")].map((figure) => [figure.dataset.photo, figure]));
  for (const old of grid.parentElement.querySelectorAll(".pp-photo-hint")) old.remove();
  const fullHint = element("p", "pp-photo-hint", "You have 200 captions. Empty one to write another.");
  if (editing) grid.before(element("p", "pp-photo-hint", "New photos come after the ones you placed."), fullHint);
  // with every caption used, the empty fields close until one is emptied
  const syncRoom = (written) => {
    const full = ids.filter((id) => written[id]?.trim()).length >= AniiProfilePage.CAPTIONS_MAX;
    fullHint.hidden = !full;
    for (const field of grid.querySelectorAll("input.pp-caption")) field.disabled = full && !field.value.trim();
  };
  for (const [index, id] of [...(cover ? [cover] : []), ...list].entries()) {
    const figure = figures.get(id);
    if (!figure) continue;
    const text = Object.hasOwn(captions, id) ? captions[id] : "";
    figure.classList.toggle("is-cover", id === cover);
    figure.querySelector("a > img").alt = text;
    for (const old of figure.querySelectorAll(".pp-caption, .pp-photo-tools")) old.remove();
    const caption = figure.querySelector("figcaption");
    if (editing) {
      figure.prepend(photoTools(id, id === cover, index - (cover ? 1 : 0), list.length));
      const field = writingField({ value: text, max: 120, label: "Caption", placeholder: "Write a caption", className: "pp-caption", put: (written) => {
        const block = ownPage.edit.page.blocks.find((item) => item.id === "photos");
        const all = Object.entries({ ...block.captions, [id]: written }).filter(([photo, words]) => ids.includes(photo) && words.trim());
        putBlock("photos", { captions: Object.fromEntries(all) });
        syncRoom(Object.fromEntries(all));
      } });
      caption.prepend(field);
    } else if (text) caption.prepend(playerText("p", "pp-caption", text));
    if (grid.children[index] !== figure) grid.insertBefore(figure, grid.children[index] || null);
  }
  if (editing) syncRoom(captions);
  // many photos: the cover and the first six, then "Show all" (a block with its own height scrolls instead)
  grid.parentElement.querySelector(":scope > .pp-unfold")?.remove();
  for (const figure of grid.children) delete figure.dataset.folded;
  const first = PHOTOS_SHOWN + (cover ? 1 : 0);
  if (!editing && !choice.height && ids.length > first + 1) grid.after(foldButton(grid, first, `Show all ${ids.length}`));
}
function photoTools(id, isCover, index, count) {
  const ids = ownPage.overview.photos.map((photo) => String(photo.id));
  const choice = () => ownPage.edit.page.blocks.find((block) => block.id === "photos");
  const put = (values, tool) => {
    if (!values) return;
    commit(AniiProfilePage.change(ownPage.edit.page, "photos", values));
    const tools = pageGrid.querySelector(`[data-photo="${id}"] .pp-photo-tools`);
    (tools?.querySelector(`[data-tool="${tool}"]:not(:disabled)`) || tools?.querySelector("button"))?.focus({ preventScroll: true });
  };
  const move = (where, tool) => {
    const order = AniiProfilePage.movePhoto(ids, choice(), id, where);
    put(order && { order }, tool);
  };
  const tools = element("div", "pp-photo-tools");
  const star = toolButton("cover", "★", "Cover: first here, and at the top of your page", () => put(AniiProfilePage.coverPhoto(ids, choice(), id), "cover"));
  star.setAttribute("aria-pressed", String(isCover));
  if (isCover) { tools.append(star); return tools; }
  const handle = element("span", "pp-handle", "⠿");
  handle.title = "Drag to move";
  handle.setAttribute("aria-hidden", "true");
  handle.addEventListener("pointerdown", (event) => dragItem(event, {
    node: handle.closest("figure"),
    grid: handle.closest(".profile-photo-grid"),
    others: ":scope > [data-photo]:not(.is-cover):not(.is-dragging)",
    drop: ({ before }) => move({ before }, "cover"),
  }));
  tools.append(
    handle, star,
    toolButton("first", "⇤", "Move to the front", () => move({ before: AniiProfilePage.photoOrder(ids, choice()).list[0] }, "first"), index === 0),
    toolButton("back", "←", "Move one forward", () => move({ step: -1 }, "back"), index === 0 || index > AniiProfilePage.PHOTO_ORDER_MAX),
    toolButton("on", "→", "Move one back", () => move({ step: 1 }, "on"), index >= Math.min(count, AniiProfilePage.PHOTO_ORDER_MAX) - 1),
  );
  return tools;
}

// a visitor doesn't get the cards with nothing in them; the owner does: they say how to fill them. In Preview the owner
// sees what a visitor gets.
// what the owner's own choice (Name and privacy) keeps from visitors; only Preview has to work it out itself
function keptPrivate() {
  const custom = profilePublic.value === "custom";
  const kept = (part) => custom && !profileParts.querySelector(`input[value="${part}"]`)?.checked;
  const standings = kept("standings");
  return { interlink: standings, sim: standings, eggheist: standings, trophies: standings, about: kept("about"), photos: kept("photos"), collection: kept("collection"),
    history: document.querySelector("[data-profile-runs-public]").value !== "public" };
}
// The cards that stay out: those with nothing in them, and for a visitor (and in Preview) what the owner keeps to
// themselves. While editing all of them are there, to be arranged. Kept in ownPage.away; panel.hidden is the loader's
// (profile.js): a card this profile can't have.
function findEmptyCards({ overview, publicId, edit, noRuns }) {
  const asVisitor = Boolean(publicId || edit?.peeking);
  if (edit && !edit.peeking) return new Set();
  const boards = overview.leaderboards || {};
  const parts = boards.interlinkParts;
  const { aniilog = {}, lumens = {}, pins = {} } = overview.collection || {};
  const empty = {
    interlink: !boards.interlinkSeason?.total && !parts?.current?.weeksPlayed && !parts?.previous?.length,
    sim: !boards.sim_run?.length,
    eggheist: !boards.eggheist_season?.length,
    collection: ![aniilog.standard, aniilog.sparkling, aniilog.special, lumens.collected, lumens.sources, pins.collected].some((count) => count > 0)
      && !collectionListsShown(overview.collection?.lists, asVisitor).length,
    trophies: !trophyCard.list.length || (asVisitor && trophyCard.list.every((trophy) => trophyCard.hidden.has(trophy.id))),
    photos: !overview.photos?.length,
    history: Boolean(noRuns),
  };
  const kept = asVisitor && !publicId ? keptPrivate() : {};
  return new Set(AniiProfilePage.SITE_BLOCKS.filter((id) => empty[id] || kept[id]));
}
// a site card that isn't on this tab now: the profile can't have it, it is empty, or it belongs to another tab
const cardOut = (block) => !AniiProfileTabs.has(ownPage.tab, block)
  || (!AniiProfilePage.isOwn(block) && (sitePanel(block.id).hidden || ownPage.away.has(block.id)));
// The runs come after the rest of the page (profile-runs.js)
window.hideEmptyRuns = (none) => {
  ownPage.noRuns = none;
  if (ownPage.page && !ownPage.edit) drawPage();
};
// On a page nobody has arranged yet, a half card with nothing beside it takes the whole row
function arrangeUntouched(shown, untouched) {
  const halves = shown.filter((block) => block.size === "half");
  if (untouched && halves.length === 1) blockNode(halves[0]).dataset.size = "full";
}
const blockNode = (block) => pageGrid.querySelector(`:scope > [data-block="${block.id}"]`);

function drawBlocks(page, editing) {
  for (const panel of pageGrid.querySelectorAll(":scope > [data-own-block]")) panel.remove();
  drawAbout(editing);
  drawPhotos(page, editing);
  const skip = page.blocks.filter(cardOut).map((block) => block.id);
  const shown = page.blocks.filter((block) => !block.hidden && !skip.includes(block.id));
  for (const block of page.blocks) {
    if (block.hidden && AniiProfilePage.isOwn(block)) continue;
    const panel = blockPanel(block, editing);
    panel.dataset.block = block.id;
    panel.classList.toggle("is-arranged-off", Boolean(block.hidden) || skip.includes(block.id));
    panel.dataset.size = block.size;
    panel.dataset.column = block.column ?? "";
    panel.dataset.height = block.height || "";
    // an empty text or Aniimo block is only something to its owner while they edit
    if (AniiProfilePage.isOwn(block)) panel.hidden = !editing && !block.text && !block.form;
    panel.querySelector(":scope > [data-block-tools]")?.remove();
    panel.querySelector(":scope > .pp-grip")?.remove();
    const heading = panel.querySelector("h3");
    const title = block.title || "";
    heading.toggleAttribute("data-i18n-skip", Boolean(title));
    if (editing) {
      heading.replaceChildren(writingField({ value: title, max: 40, label: `Heading: ${blockTitle(block)}`, placeholder: pageText(blockTitle(block)), className: "is-title", put: (text) => { putBlock(block.id, { title: text }); } }));
    } else if (heading.querySelector("input") || title || heading.hasAttribute("data-named")) {
      heading.textContent = title || (AniiProfilePage.isOwn(block) ? "" : blockTitle(block));
    }
    heading.toggleAttribute("data-named", Boolean(title));
    heading.hidden = !editing && !title && AniiProfilePage.isOwn(block);
    if (editing && shown.includes(block)) panel.append(blockTools(block, shown.indexOf(block), shown.length, skip), sizeGrip(block));
    pageGrid.append(panel);
  }
  arrangeUntouched(shown, !ownPage.edit && !ownPage.overview.page && !ownPage.overview.layout?.order?.length);
  drawAlone(shown.filter((block) => !blockNode(block).hidden), page, editing);
  drawTabs(page, editing);                       // profile-tabs.js
  // the fields have their height before the parts are measured, or a part counts as short
  for (const field of pageRoot.querySelectorAll("textarea.pp-write")) growField(field);
  window.fitBlocks?.();                          // profile-fit.js
}

// a part with the tab to itself takes the whole row, whatever width it keeps for the day it gets company; on the page
// itself, parts whose neighbours are in another tab share the row between them (profile-tabs.js), until the player
// arranges the page on its tabs (page.tabbed): then it stands exactly as they see it in Edit profile
function drawAlone(shown, page, editing) {
  if (!editing && !page.tabbed) for (const [id, { size, column }] of AniiProfileTabs.closeUp(page.blocks.filter((block) => !block.hidden), (block) => !shown.includes(block))) {
    const panel = blockNode({ id });
    panel.dataset.size = size;
    panel.dataset.column = column;
  }
  pageGrid.classList.toggle("is-alone", shown.length === 1);
  if (shown.length === 1) blockNode(shown[0]).dataset.size = "full";
}

function drawPage() {
  const editing = Boolean(ownPage.edit) && !ownPage.edit.peeking;
  const page = pageSeen(ownPage.edit?.page || ownPage.page);      // profile-tabs.js
  ownPage.away = findEmptyCards(ownPage);
  if (ownPage.drawnEditing !== editing) fitAfresh();     // the fields are longer than what they hold (profile-fit.js)
  ownPage.drawnEditing = editing;
  pageRoot.classList.toggle("is-editing", editing);
  document.body.classList.toggle("is-editing-page", Boolean(ownPage.edit));
  void drawLook(page.look);
  drawPicture(page.look.picture);
  void drawArt(page);                            // profile-tabs.js
  drawSocial(page, editing);
  drawHeadline(page, editing);
  drawStart(!ownPage.publicId && !ownPage.edit && !ownPage.overview.page);
  settleTab(page);                               // profile-tabs.js
  drawBlocks(page, editing);
}

function showProfilePage(overview, publicId = "") {
  if (ownPage.edit) return;                      // a reload under an open edit would throw it away
  Object.assign(ownPage, { overview, publicId, page: AniiProfilePage.pageOf(overview.page, overview.layout) });
  ownPage.tab = AniiProfileTabs.fromAddress(window.location.search);
  pagePart("open").hidden = Boolean(publicId);
  drawReporting(publicId);                       // profile-report.js
  placeShare(Boolean(publicId));                 // profile-tabs.js
  drawFixed();
  drawPage();
}

// ---------------------------------------------------------------- Edit profile
// The page itself is the editor: what the player changes is a draft (ownPage.edit.page) until Save sends all of it.
const UNDO_STEPS = 50;
const editSnapshot = () => ({ page: structuredClone(ownPage.edit.page), bio: ownPage.edit.bio });
function noteStep() {
  const { undo } = ownPage.edit;
  pagePart("status").textContent = "";            // what the last Save said is about the page before this
  ownPage.edit.redo = [];
  undo.push(editSnapshot());
  if (undo.length > UNDO_STEPS) undo.shift();
}
function putBlock(id, values) { ownPage.edit.page = AniiProfilePage.change(ownPage.edit.page, id, values); }
// one change of the page: drawn at once, one Undo step
function commit(page, focusId = "", which = "") {
  if (page === ownPage.edit.page) return;
  noteStep();
  ownPage.edit.page = page;
  if (focusId) { ownPage.edit.picked = focusId; followPart(page.blocks.find((block) => block.id === focusId)); }
  drawEditing();
  if (!focusId) return;
  const panel = pageGrid.querySelector(`:scope > [data-block="${focusId}"]`);
  const button = (which && panel?.querySelector(`[data-block-tools] [data-tool="${which}"]:not(:disabled)`)) || panel?.querySelector("[data-block-tools] button");
  button?.focus({ preventScroll: Boolean(which) });
}
const editChanged = () => {
  const { edit } = ownPage;
  const trophies = trophyCard.draft || edit.trophies;
  return JSON.stringify([edit.page, edit.bio]) !== edit.start || edit.form || edit.main !== (ownPage.overview.main?.gameUid || "")
    || Boolean(trophies && (trophies.size !== edit.trophiesSaved.size || [...trophies].some((key) => !edit.trophiesSaved.has(key))));
};
function syncEditBar() {
  const { edit } = ownPage;
  pagePart("undo").disabled = !edit?.undo.length || edit.peeking || edit.saving;
  pagePart("redo").disabled = !edit?.redo.length || edit.peeking || edit.saving;
  pagePart("save").disabled = pagePart("cancel").disabled = Boolean(edit?.saving);
}

function toolButton(tool, text, label, action, disabled = false) {
  const button = element("button", "", text);
  button.type = "button";
  button.dataset.tool = tool;
  button.setAttribute("aria-label", label);
  button.title = label;
  button.disabled = disabled;
  button.addEventListener("click", action);
  return button;
}
function blockTools(block, index, count, skip) {
  const tools = element("div", "pp-tools");
  tools.dataset.blockTools = "";
  const own = AniiProfilePage.isOwn(block);
  const handle = element("span", "pp-handle", "⠿");
  handle.title = "Drag to move";
  handle.setAttribute("aria-hidden", "true");
  handle.addEventListener("pointerdown", (event) => dragItem(event, {
    node: handle.closest("[data-block]"),
    grid: pageGrid,
    others: ":scope > [data-block]:not(.is-arranged-off):not([hidden]):not(.is-dragging)",
    // hidden blocks keep their place in the list; "last" means after everything
    plan: fitPlan(block.id, event),               // profile-fit.js; none where the parts stand one under the other
    drop: (to) => commit(to.columns ? AniiProfilePage.placeBlock(ownPage.edit.page, block.id, to)
      : AniiProfilePage.moveBlock(ownPage.edit.page, block.id, { before: to.before }), block.id),
  }));
  tools.append(
    handle,
    toolButton("up", "↑", "Move up", () => commit(stepPart(block.id, -1, skip), block.id, "up"), index === 0),
    toolButton("down", "↓", "Move down", () => commit(stepPart(block.id, 1, skip), block.id, "down"), index === count - 1),
    widthButtons(block, (values, tool) => commit(AniiProfilePage.change(ownPage.edit.page, block.id, values), block.id, tool)),     // profile-edit.js
    own ? toolButton("remove", "Remove", "Remove this part", () => commit(AniiProfilePage.removeBlock(ownPage.edit.page, block.id)))
      : toolButton("hide", "Hide", "Take this part off your page", () => commit(AniiProfilePage.change(ownPage.edit.page, block.id, { hidden: true }))),
  );
  return tools;
}

// Drag a block or a photo by its handle, with a mouse, a pen or a finger: a line shows where it will go. node: what is
// dragged, in grid; others: the selector of what it can go between; drop({ before: id, "" = last }): done.
// plan: instead of the line, the parts themselves show how they will stand (fitPlan); drop gets its answer.
// scroller: what scrolls along at its edges, when it isn't the page.
// The line takes no part in the grid: nothing may move under the pointer, or the target would move with it.
function dragItem(event, { node: panel, grid, others, drop, plan = null, scroller: inner = null }) {
  if (event.button) return;
  event.preventDefault();
  const line = element("div", "pp-drop");
  const pointer = event.pointerId;
  panel.classList.add("is-dragging");
  let before;                                     // undefined: it stays where it is
  let y = event.clientY;
  let frame = 0;
  const place = (x) => {
    if (plan) { before = plan.show(x, y); return; }
    const panels = [...grid.querySelectorAll(others)];
    const boxes = [panel, ...panels].map((node) => {
      const box = node.getBoundingClientRect();
      return { node, box, dx: Math.max(box.left - x, 0, x - box.right), dy: Math.max(box.top - y, 0, y - box.bottom) };
    });
    // the one under the pointer, else the nearest beside it, else (between two rows) the nearest of all
    const beside = boxes.filter(({ dy }) => dy === 0);
    const { node: over, box } = (beside.length ? beside : boxes).reduce((best, next) => (Math.hypot(next.dx, next.dy) < Math.hypot(best.dx, best.dy) ? next : best));
    const zoom = pageZoom();                       // profile-fit.js
    const narrow = box.width < grid.clientWidth * zoom * 0.7;
    const after = narrow ? x > box.left + box.width / 2 : y > box.top + box.height / 2;
    const target = (after ? panels[panels.indexOf(over) + 1] : over) || null;
    const next = panels.find((node) => panel.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) || null;
    if (over === panel || target === next) {      // still, or again, where it was: no move
      line.remove();
      before = undefined;
      return;
    }
    before = target;
    const area = grid.getBoundingClientRect();
    const gaps = getComputedStyle(grid);
    const [left, top] = [(box.left - area.left) / zoom - grid.clientLeft, (box.top - area.top) / zoom - grid.clientTop];
    const [width, height] = [box.width / zoom, box.height / zoom];
    const half = (parseFloat(narrow ? gaps.columnGap : gaps.rowGap) || 0) / 2;
    line.classList.toggle("is-upright", narrow);
    line.style.left = `${narrow ? left + (after ? width + half : -half) : left}px`;
    line.style.top = `${narrow ? top : top + (after ? height + half : -half)}px`;
    line.style.width = narrow ? "" : `${width}px`;
    line.style.height = narrow ? `${height}px` : "";
    if (!line.isConnected) grid.append(line);
  };
  let x = event.clientX;
  // near the window's edge the page scrolls along (on wide screens the body is what scrolls: site-chrome.css)
  const scroller = inner || pageScroller();       // profile-edit.js
  // the edges are where the page is still seen: under the bar and its choices, over the sheet on a phone
  const sheet = pagePart("panel");
  const isSheet = getComputedStyle(sheet).position === "fixed";
  const upper = () => (inner ? inner.getBoundingClientRect().top + 60 : Math.max(150, pagePart("edit").getBoundingClientRect().bottom + 40));
  const lower = () => (inner ? inner.getBoundingClientRect().bottom - 24 : isSheet ? sheet.getBoundingClientRect().top - 40 : window.innerHeight - 90);
  const scroll = () => {
    const step = (y < upper() ? -1 : y > lower() ? 1 : 0) * (inner ? 5 : 14);
    if (step) { scroller.scrollBy({ top: step, behavior: "instant" }); place(x); }     // the site scrolls smoothly: late for place()
    frame = requestAnimationFrame(scroll);
  };
  const move = (next) => { if (next.pointerId !== pointer) return; ({ clientX: x, clientY: y } = next); place(x); };
  const end = (next) => {
    if (next.pointerId !== undefined && next.pointerId !== pointer) return;
    // where it is let go, not where it last moved; a plan already shows it, and what it shows is what counts
    if (next.type === "pointerup" && !(plan && next.clientX === x && next.clientY === y)) { ({ clientX: x, clientY: y } = next); place(x); }
    cancelAnimationFrame(frame);
    for (const [name, listener] of listeners) window.removeEventListener(name, listener);
    line.remove();
    panel.classList.remove("is-dragging");
    const dropped = next.type === "pointerup" && before !== undefined;
    plan?.end(dropped);
    if (dropped) drop(plan ? before : { before: before?.dataset.block || before?.dataset.part || before?.dataset.photo || "" });
  };
  const escape = (key) => { if (key.key === "Escape") end({ type: "cancel" }); };
  const listeners = [["pointermove", move], ["pointerup", end], ["pointercancel", end], ["keydown", escape]];
  for (const [name, listener] of listeners) window.addEventListener(name, listener);
  frame = requestAnimationFrame(scroll);
}

// the corner grip: pull it to a third, half, two thirds or the full width
function sizeGrip(block) {
  const grip = element("span", "pp-grip", "↔");
  grip.title = "Drag to change the width";
  grip.setAttribute("aria-hidden", "true");
  grip.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    event.preventDefault();
    grip.setPointerCapture(event.pointerId);
    const panel = grip.parentElement;
    let { size } = block;
    const move = (next) => {
      size = AniiProfilePage.sizeAt((next.clientX - panel.getBoundingClientRect().left) / (pageGrid.clientWidth * pageZoom()));
      panel.dataset.size = size;
    };
    grip.addEventListener("pointermove", move);
    const end = (next) => {
      grip.removeEventListener("pointermove", move);
      if (next.type === "pointerup" && size !== block.size) commit(AniiProfilePage.change(ownPage.edit.page, block.id, { size }), block.id);
      else panel.dataset.size = block.size;
    };
    grip.addEventListener("pointerup", end, { once: true });
    grip.addEventListener("pointercancel", end, { once: true });
  });
  return grip;
}

// ---- the panel under the bar: background, picture, colour, headline letters, parts to add
function lookGroup(title, ...nodes) {
  const group = element("section", "pp-edit-group");
  const row = element("div", "pp-choices");
  row.append(...nodes);
  group.append(element("h3", "", title), row);
  return group;
}
function lookChoice(label, on, className, action) {
  const button = element("button", `pp-choice ${className}`);
  button.type = "button";
  button.title = label;
  button.setAttribute("aria-label", label);
  button.setAttribute("aria-pressed", String(on));
  button.addEventListener("click", action);
  return button;
}
function drawEditPanel() {
  const { page } = ownPage.edit;
  const { look } = page;
  const setLook = (values) => commit({ ...page, look: { ...look, ...values } });
  const photo = look.background.startsWith("photo:");
  const photos = ownPage.overview.photos || [];
  const backgrounds = PAGE_BACKGROUNDS.map(([id, label]) => {
    const choice = lookChoice(label, look.background === id, "is-place", () => setLook({ background: id }));
    choice.dataset.background = id;
    const source = contentFile(`assets/profile/backgrounds/${id}-small.webp`);
    if (source) choice.style.backgroundImage = `url("${source}")`;
    return choice;
  });
  const own = lookChoice("One of your photos", photo, "is-word", () => pickPhoto((id) => setLook({ background: `photo:${id}` })));
  own.textContent = "Photo";
  own.disabled = !photos.length;
  if (own.disabled) own.title = "Photos come from the aLogs app. You have none on your profile yet.";
  const plain = lookChoice("No background", look.background === "plain", "is-word", () => setLook({ background: "plain" }));
  plain.textContent = "Plain";
  const picture = element("button", "profile-tool-button", look.picture ? "Pick another Aniimo" : "Pick an Aniimo");
  picture.type = "button";
  picture.addEventListener("click", () => pickAniimo((form) => setLook({ picture: form })));
  const noPicture = element("button", "profile-tool-button", "None");
  noPicture.type = "button";
  noPicture.disabled = !look.picture;
  noPicture.addEventListener("click", () => { const { picture: gone, ...rest } = look; commit({ ...page, look: rest }); });
  const colors = PAGE_COLORS.map(([id, label]) => {
    const choice = lookChoice(label, look.color === id, "is-color", () => setLook({ color: id }));
    choice.dataset.color = id;
    return choice;
  });
  const fonts = PAGE_FONTS.map(([id, label]) => {
    const choice = lookChoice(label, look.font === id, "is-word is-font", () => setLook({ font: id }));
    choice.dataset.font = id;
    choice.textContent = label;
    return choice;
  });
  let character = [];
  const groups = [lookGroup("Background", ...backgrounds, own, plain), lookGroup("Picture", picture, noPicture), lookGroup("Colour", ...colors), lookGroup("Headline letters", ...fonts)];
  const characters = (ownPage.overview.characters || []).filter((character) => character.gameUid);
  if (characters.length > 1) {
    const select = element("select", "pp-main-character");
    select.setAttribute("aria-label", "Main character");
    for (const character of characters) {
      const option = playerText("option", "", character.name || `UID ${character.gameUid}`);
      option.value = character.gameUid;
      option.selected = character.gameUid === ownPage.edit.main;
      select.append(option);
    }
    select.addEventListener("change", () => { ownPage.edit.main = select.value; });
    character = [lookGroup("Main character", select)];
  }
  pagePart("looks").replaceChildren(...groups);
  pagePart("character").replaceChildren(...character);
  // the player's parts, then the site's that aren't on the page
  const tray = [["text", "Text"], ["aniimo", "Aniimo"]].map(([type, label]) => {
    const button = element("button", "profile-tool-button pp-add", label);
    button.type = "button";
    button.disabled = page.blocks.filter(AniiProfilePage.isOwn).length >= AniiProfilePage.OWN_BLOCKS_MAX;
    button.addEventListener("click", () => addOwnBlock(type));
    return button;
  });
  for (const block of page.blocks.filter((item) => item.hidden && !AniiProfilePage.isOwn(item))) {
    const button = element("button", "profile-tool-button pp-add", blockTitle(block));
    button.type = "button";
    button.addEventListener("click", () => commit(AniiProfilePage.change(AniiProfilePage.moveBlock(page, block.id, { before: AniiProfileEdit.newPlace(page, ownPage.edit.picked, block.id) }), block.id, { hidden: false }), block.id));
    tray.push(button);
  }
  pagePart("tray").replaceChildren(...tray);
}
function addOwnBlock(type) {
  const add = (values) => {
    const added = AniiProfilePage.addBlock(ownPage.edit.page, type, values);
    if (!added) return;
    const picked = followPart(added.page.blocks[0]) ? "" : ownPage.edit.picked;      // from another tab: first of this one
    commit(AniiProfilePage.moveBlock(added.page, added.id, { before: AniiProfileEdit.newPlace(added.page, picked, added.id) }));
    pickPart(added.id);
    const panel = pageGrid.querySelector(`:scope > [data-block="${added.id}"]`);
    const field = panel?.querySelector("textarea");
    field?.focus({ preventScroll: true });       // on a phone the sheet folds away for it (profile-edit.js)
    showOnPage(panel, Boolean(field) && choicesAreSheet());
  };
  if (type === "aniimo") pickAniimo((form) => add({ form })); else add({});
}

// ---- the two pickers: any Aniimo, or one of the player's photos
function pickerDialog(title) {
  const dialog = element("dialog", "pp-dialog");
  const head = element("div", "pp-dialog-head");
  const close = element("button", "profile-tool-button", "Close");
  close.type = "button";
  close.addEventListener("click", () => dialog.close());
  head.append(element("h3", "", title), close);
  dialog.append(head);
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
const foldName = (text) => String(text || "").normalize("NFD").replace(/[̀-ͯ]/gu, "").toLowerCase();
function pickAniimo(put) {
  const dialog = pickerDialog("Pick an Aniimo");
  const search = element("input", "pp-dialog-search");
  search.type = "search";
  search.placeholder = "Find an Aniimo";
  search.setAttribute("aria-label", "Find an Aniimo");
  const list = element("ul", "pp-dialog-grid");
  const note = element("p", "pp-dialog-note", "Loading…");
  dialog.append(search, note, list);
  search.focus();
  void aniimoForms().then((forms) => {
    note.textContent = forms.size ? "" : "The Aniimo couldn't be loaded right now.";
    const items = [...forms.values()].map((known) => {
      const item = element("li");
      const button = element("button");
      button.type = "button";
      const picture = element("img");
      picture.alt = ""; picture.loading = "lazy"; picture.src = known.icon;
      button.append(picture, element("span", "", known.name), element("small", "", known.label));
      button.addEventListener("click", () => { dialog.close(); put(known.id); });
      item.append(button);
      return { item, words: foldName([known.name, known.label, pageText(known.name), pageText(known.label)].join(" ")) };
    });
    list.append(...items.map(({ item }) => item));
    search.addEventListener("input", () => {
      const asked = foldName(search.value).split(/\s+/u).filter(Boolean);
      let shown = 0;
      for (const { item, words } of items) { item.hidden = !asked.every((word) => words.includes(word)); if (!item.hidden) shown += 1; }
      note.textContent = shown ? "" : "No Aniimo matches that.";
    });
  });
}
function pickPhoto(put) {
  const dialog = pickerDialog("Pick a photo");
  const list = element("ul", "pp-dialog-grid is-photos");
  dialog.append(list);
  // each loads when it comes into view: a profile can hold hundreds
  const watch = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      watch.unobserve(entry.target);
      const picture = entry.target.querySelector("img");
      void ownPhotoUrl(entry.target.photo).then((source) => { if (source) picture.src = source; }).catch(() => {});
    }
  }, { root: dialog, rootMargin: "200px" });
  for (const photo of ownPage.overview.photos || []) {
    const item = element("li");
    const button = element("button");
    button.type = "button";
    button.photo = photo;
    const when = photo.takenAt ? new Date(photo.takenAt * 1000).toLocaleDateString(window.AniipediaI18n?.intlLocale, { dateStyle: "medium" }) : "";
    button.append(element("img"), element("span", "", when));
    button.querySelector("img").alt = "";
    button.addEventListener("click", () => { dialog.close(); put(String(photo.id)); });
    item.append(button);
    list.append(item);
    watch.observe(button);
  }
  dialog.addEventListener("close", () => watch.disconnect(), { once: true });
}

// ---- opening, looking as a visitor, saving
function drawEditing() {
  drawPage();
  drawEditPanel();
  drawEditAround();                              // profile-edit.js
  syncEditBar();
}
function startEditing(first = "") {
  if (ownPage.edit || ownPage.publicId || !ownPage.page) return;
  if (first) ownPage.tab = "overview";
  const page = AniiProfileTabs.settled(structuredClone(ownPage.page), (block) => !AniiProfilePage.isOwn(block) && (sitePanel(block.id).hidden || ownPage.away.has(block.id)));
  const bio = ownPage.overview.profile?.bio || "";
  ownPage.edit = { page, bio, start: JSON.stringify([page, bio]), undo: [], redo: [], picked: "", tab: "look", peeking: false, saving: false, form: false,
    main: ownPage.overview.main?.gameUid || "", trophies: null, trophiesSaved: new Set(trophyCard.hidden) };
  chooseTrophies(true);
  // a first page starts with the ready-made ones; whoever came to write gets the room to write
  if (first === "headline" || first === "status") ownPage.edit.tab = "";
  else if (!first && !ownPage.overview.page) ownPage.edit.tab = "ready";
  pagePart("edit").hidden = false;
  pagePart("status").textContent = "";
  profileOverview.querySelector("[data-overview-status]").textContent = "";      // "Your page is saved." of the last time
  drawEditing();
  if (first === "headline" || first === "status") pagePart(first === "status" ? "social" : first).querySelector("textarea")?.focus();
  else if (first === "aniimo") addOwnBlock("aniimo");
  else pagePart("edit").scrollIntoView({ block: "start", behavior: "smooth" });
}
// Preview may have left a tab with nothing for visitors: back to the one the player had open
function backToOwnTab() { if (PROFILE_VIEW) ownPage.tab = AniiProfileTabs.fromAddress(window.location.search); }
function peekAsVisitor(on) {
  const { edit } = ownPage;
  if (!edit || edit.peeking === on) return;
  edit.peeking = on;
  if (on) { edit.trophies = trophyCard.draft; chooseTrophies(false); if (edit.trophies) { trophyCard.hidden = edit.trophies; drawTrophies(); } }
  else { trophyCard.hidden = edit.trophies || trophyCard.hidden; chooseTrophies(true); edit.trophies = null; }
  pagePart("peek").setAttribute("aria-pressed", String(on));
  pagePart("peek").textContent = on ? "Back to editing" : "Preview";
  pagePart("panel").hidden = on;
  if (!on) backToOwnTab();
  drawFixed();
  drawEditing();
}
function stopEditing() {
  const { edit } = ownPage;
  if (!edit) return;
  ownPage.edit = null;
  trophyCard.hidden = edit.trophiesSaved;
  chooseTrophies(false);
  pagePart("edit").hidden = true;
  pagePart("panel").hidden = false;
  for (const part of ["picture-change", "art-change"]) pagePart(part).hidden = true;
  pagePart("peek").setAttribute("aria-pressed", "false");
  pagePart("peek").textContent = "Preview";
  if (edit.form) void loadPrivateProfile(profileDisplayName.value);     // the form's own changes go too
  if (edit.peeking) { backToOwnTab(); drawFixed(); }
  drawPage();
}
async function saveOwnPage() {
  const { edit } = ownPage;
  if (!edit || edit.saving) return;
  if (edit.peeking) peekAsVisitor(false);
  const note = pagePart("status");
  const links = (edit.page.links || []).map((link) => link.trim()).filter(Boolean);
  if (!links.every(AniiProfilePage.linkOf)) {
    note.textContent = "Only Discord, YouTube, Twitch, X and Steam links work here.";
    [...pagePart("social").querySelectorAll(".is-link")].find((field) => field.value.trim() && !AniiProfilePage.linkOf(field.value))?.focus();
    return;
  }
  edit.saving = true;
  syncEditBar();
  note.textContent = "Saving…";
  let failed = "Could not save. Your changes are still here.";
  try {
    if (edit.form) {
      if (!await saveProfileForm()) {
        // a missing name: said here in the bar, which stays in sight, and its field opens
        if (!profileDisplayName.value.trim()) { failed = "Enter a display name."; openEditTab("who"); profileDisplayName.focus(); }      // profile-edit.js
        throw new Error("form");
      }
      edit.form = false;
    }
    if (edit.main && edit.main !== (ownPage.overview.main?.gameUid || "")) {
      const main = await apiFetch("/profile/main", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ gameUid: edit.main }) });
      if (!main.ok) throw new Error("main");
    }
    const choice = trophyCard.draft;
    trophyCard.hidden = edit.trophiesSaved;
    if (!await saveTrophyChoice()) throw new Error("trophies");
    edit.trophiesSaved = new Set(choice || trophyCard.hidden);
    const response = await apiFetch("/profile/page", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...edit.page, links, ...(edit.bio === (ownPage.overview.profile?.bio || "") ? {} : { bio: edit.bio }) }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.page) {
      failed = window.AniipediaI18n?.serverMessage(payload, failed) || payload.error || failed;
      throw new Error("page");
    }
    edit.form = false;
    ownPage.edit = { ...edit, form: false };
    stopEditing();
    await loadProfileOverview();
    profileOverview.querySelector("[data-overview-status]").textContent = "Your page is saved.";
  } catch {
    note.textContent = failed;
    if (ownPage.edit) { ownPage.edit.saving = false; syncEditBar(); }
  }
}
pagePart("open").addEventListener("click", () => startEditing());
pagePart("save").addEventListener("click", () => void saveOwnPage());
pagePart("peek").addEventListener("click", () => peekAsVisitor(!ownPage.edit?.peeking));
pagePart("cancel").addEventListener("click", () => {
  if (editChanged() && !window.confirm(pageText("Leave without saving? Your changes will be lost."))) return;
  stopEditing();
});
for (const [button, from, to] of [["undo", "undo", "redo"], ["redo", "redo", "undo"]]) pagePart(button).addEventListener("click", () => {
  const { edit } = ownPage;
  const step = edit?.[from].pop();
  if (!step) return;
  pagePart("status").textContent = "";            // as in noteStep: the page is another one now
  edit[to].push(editSnapshot());
  Object.assign(edit, step);
  drawEditing();
});
profileEditor.addEventListener("input", () => { if (ownPage.edit) { ownPage.edit.form = true; pagePart("status").textContent = ""; } });
window.addEventListener("beforeunload", (event) => { if (ownPage.edit && editChanged()) event.preventDefault(); });
