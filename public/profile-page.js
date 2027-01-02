// The player's own page: blocks on a canvas (profile-blocks.js) in the look they picked, on a background. The server checks and
// keeps it (src/profile-page.js); showProfilePage() draws it, "Edit profile" changes it in place (profile-edit.js).
// Loaded after profile.js and shares its names (element, profileOverview, apiFetch, siteConfig, trophyCard, ownPhotoUrl,
// saveProfileForm).

// ---------------------------------------------------------------- the page as data (no DOM: tested on its own)
const AniiProfilePage = (() => {
  const SITE_BLOCKS = ["about", "trophies", "photos", "interlink", "sim", "eggheist", "collection", "history"];
  const HEIGHTS = ["", "short", "medium", "tall"];
  // the page from before the canvas, for the ones that were never saved since (profile-blocks.js puts it on one)
  const SITE_SIZES = { interlink: "half", sim: "half", eggheist: "half", collection: "half" };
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
  return { PHOTO_ORDER_MAX, CAPTIONS_MAX, photoOrder, movePhoto, coverPhoto, LINKS_MAX, linkOf, SITE_BLOCKS, HEIGHTS, defaultPage, pageOf };
})();
window.AniiProfilePage = AniiProfilePage;

// ---------------------------------------------------------------- drawing it
const PAGE_BACKGROUNDS = [["plains", "Meadow"], ["coral", "Coral bay"], ["night", "Night sky"], ["emblem", "Emblem"]];
const PAGE_COLORS = [["mint", "Mint"], ["green", "Green"], ["gold", "Gold"], ["pink", "Pink"], ["violet", "Violet"], ["blue", "Blue"], ["coral", "Coral"]];
const PAGE_FONTS = [["classic", "Classic"], ["bold", "Bold"], ["calm", "Calm"], ["type", "Typewriter"], ["hand", "Handwritten"], ["wide", "Poster"]];
const PAGE_HEIGHT_NAMES = { "": "Auto", short: "Short", medium: "Medium", tall: "Tall" };

const pageRoot = profileOverview.querySelector("[data-page]");
const pagePart = (name) => profileOverview.querySelector(`[data-page-${name}]`);
const pageRows = pagePart("rows");                 // the canvas
const pageFrame = pageRows.parentElement;
const pageBank = pagePart("bank");
// every part of a page once; the ones that aren't on it wait in the bank
const pageParts = new Map([...pageBank.children].map((node) => [node.dataset.part, node]));
const sitePanel = (id) => pageParts.get(id);
const siteTitles = new Map(Object.entries(AniiProfileBlocks.SITE).map(([id, [name]]) => [id, sitePanel(id).querySelector("h3")?.textContent || name]));
const contentFile = (path) => {
  const base = String(siteConfig.contentBaseUrl || "").replace(/\/+$/u, "");
  return base ? `${base}/${path}` : "";
};
const pageText = (english) => window.AniipediaI18n?.translate(english) || english;

// what is on screen: the profile as the server sent it, the page drawn from it, and the edit while there is one
const ownPage = { overview: null, publicId: "", page: null, edit: null, tab: "overview", noRuns: false, away: new Set(), canvas: null };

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
// "avatar:4", "card:31": the address of that picture of the game; "" for anything else
const gameLook = (kind, value) => { const id = new RegExp(`^${kind}:(\\d+)$`, "u").exec(value || "")?.[1]; return id ? contentFile(`assets/profile/looks/${kind}-${id}.webp`) : ""; };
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
  const gameAvatar = gameLook("avatar", form);
  if (gameAvatar) {
    const picture = element("img");
    picture.alt = "";
    picture.addEventListener("load", () => { if ((ownPage.edit?.page || ownPage.page).look.picture === form) holder.replaceChildren(picture); }, { once: true });
    picture.src = gameAvatar;
    return;
  }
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
let wallDrawn = "";
async function drawLook(look) {
  const photo = /^photo:(.+)$/u.exec(look.background)?.[1];
  pageRoot.dataset.color = look.color;
  pageRoot.dataset.font = look.font;
  pageRoot.dataset.corners = look.corners;
  pageRoot.dataset.background = photo ? "photo" : look.background;
  document.body.classList.toggle("has-page-wall", look.background !== "plain");
  void drawFrame(look.frame);                      // profile-worn.js
  if (wallDrawn === look.background) return;
  wallDrawn = look.background;
  const wall = pagePart("wall");
  const asked = ++wallAsked;
  let source = "";
  if (photo) source = await photoSource({ id: photo, url: `/api/photos/${encodeURIComponent(photo)}` }).catch(() => "");
  else if (!["plain", "color"].includes(look.background)) source = contentFile(`assets/profile/backgrounds/${look.background}.webp`);
  if (asked !== wallAsked) return;
  wall.style.removeProperty("background-image");
  if (!source) return;
  // only once it's here: until then, and when it's gone, the background's own colours show
  const picture = new Image();
  picture.addEventListener("load", () => { if (asked === wallAsked) wall.style.backgroundImage = `url("${source}")`; });
  picture.src = source;
}
// the cover's picture
const coverPictures = new Map();                 // what is picked -> its address, once it is here
function drawCover(cover) {
  const node = sitePanel("cover");
  node.dataset.cover = /^(?:photo|card):/u.test(cover) ? "photo" : cover;
  node.style.removeProperty("background-image");
  if (!cover || cover === "color") return;
  const show = () => { node.style.backgroundImage = `linear-gradient(transparent 35%, rgba(6, 12, 15, 0.72)), url("${coverPictures.get(cover)}")`; };
  if (coverPictures.has(cover)) { show(); return; }
  const photo = /^photo:(.+)$/u.exec(cover)?.[1];
  void (async () => {
    const source = photo ? await photoSource({ id: photo, url: `/api/photos/${encodeURIComponent(photo)}` }).catch(() => "") : gameLook("card", cover) || contentFile(`assets/profile/backgrounds/${cover}.webp`);
    if (!source) return;
    const picture = new Image();
    picture.addEventListener("load", () => {
      coverPictures.set(cover, source);
      if ((ownPage.edit?.page || ownPage.page).look.cover === cover) show();
    });
    picture.src = source;
  })();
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

// a field the player types in: saved with the page, one Undo step per visit to it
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

function drawHeadline(page) {
  const box = pagePart("headline");
  box.replaceChildren();
  if (page.headline) box.append(playerText("p", "pp-headline-text", page.headline));
  if (page.line) box.append(playerText("p", "pp-headline-line", page.line));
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
function drawSocial(page) {
  const box = pagePart("social");
  box.replaceChildren();
  if (page.status) box.append(playerText("p", "pp-status", page.status));
  const list = element("ul", "pp-links");
  for (const link of (page.links || []).map(AniiProfilePage.linkOf).filter(Boolean)) {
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
function aniimoBody(block) {
  const body = element("div", "pp-aniimo");
  const art = element("div", "pp-aniimo-art");
  const words = element("div", "pp-aniimo-words");
  const name = element("h4", "", block.form ? "" : "No Aniimo picked yet");
  words.append(name);
  if (block.text) words.append(playerText("p", "", block.text));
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
      picture.src = contentFile(portraitPath(known.id));
      aniimoPictures.set(block.id, kept);
    }
    if (kept.look) art.classList.add(kept.look);
    art.replaceChildren(...(kept.gone ? [] : [kept.picture]));
  };
  if (block.form && aniimoKnown) fill(aniimoKnown);
  else if (block.form) void aniimoForms().then((forms) => { aniimoKnown = forms; fill(forms); });
  return body;
}

// one of the player's photos by itself, with a line under it
const placedPhotos = new Map();                  // photo id -> its picture, kept so that a change of the page doesn't load it anew
function photoBody(block) {
  const body = element("figure", "pp-photo");
  if (block.photo) {
    let picture = placedPhotos.get(block.photo);
    if (!picture) {
      picture = element("img");
      picture.alt = "";
      placedPhotos.set(block.photo, picture);
      void photoSource({ id: block.photo, url: `/api/photos/${encodeURIComponent(block.photo)}` }).then((source) => { if (source) picture.src = source; }).catch(() => {});
    }
    body.append(picture);
  }
  if (block.text) body.append(playerText("figcaption", "", block.text));
  return body;
}

// the block's element: the site's own part, or a new one for the player's
function blockPanel(block) {
  if (!AniiProfileBlocks.isOwn(block)) return sitePanel(block.id);
  if (block.type === "line") return element("hr", "pp-line");
  const panel = element("article", "profile-panel is-own");
  panel.append(element("h3"));
  if (block.type === "aniimo") panel.append(aniimoBody(block));
  else if (block.type === "photo") panel.append(photoBody(block));
  else panel.append(playerText("p", "pp-text", block.text || ""));
  return panel;
}
const blockTitle = (block) => ({ text: "Text", aniimo: "Aniimo", photo: "Photo", line: "Line" })[block.type] || siteTitles.get(block.id);

function drawAbout() {
  const bio = aboutText();
  sitePanel("about").hidden = !bio || Boolean(ownPage.edit?.peeking && keptPrivate().about);
  overviewBody("about").replaceChildren(playerText("p", "pp-text", bio));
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
  if (!editing && !ownPage.sized.has("photos") && ids.length > first + 1) grid.after(foldButton(grid, first, `Show all ${ids.length}`));
}
function photoTools(id, isCover, index, count) {
  const ids = ownPage.overview.photos.map((photo) => String(photo.id));
  const choice = () => ownPage.edit.page.blocks.find((block) => block.id === "photos");
  const put = (values, tool) => {
    if (!values) return;
    commit(AniiProfileBlocks.change(ownPage.edit.page, "photos", values));
    const tools = pageRows.querySelector(`[data-photo="${id}"] .pp-photo-tools`);
    (tools?.querySelector(`[data-tool="${tool}"]:not(:disabled)`) || tools?.querySelector("button"))?.focus({ preventScroll: true });
  };
  const move = (where, tool) => {
    const order = AniiProfilePage.movePhoto(ids, choice(), id, where);
    put(order && { order }, tool);
  };
  const tools = element("div", "pp-photo-tools");
  const star = toolButton("cover", "★", "First and large", () => put(AniiProfilePage.coverPhoto(ids, choice(), id), "cover"));
  star.setAttribute("aria-pressed", String(isCover));
  if (isCover) { tools.append(star); return tools; }
  const handle = element("span", "pp-handle", "⠿");
  handle.title = "Drag to move";
  handle.setAttribute("aria-hidden", "true");
  handle.addEventListener("pointerdown", (event) => dragPhoto(event, {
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
// The runs come after the rest of the page (profile-runs.js)
window.hideEmptyRuns = (none) => {
  ownPage.noRuns = none;
  if (ownPage.page && !ownPage.edit) drawPage();
};
const blockNode = (id) => pageRows.querySelector(`[data-block="${id}"]`);

// ---- a block with what stands around it: its backdrop and its title. While editing it is drawn as a visitor gets it, or the
// page would look different then; only a block of the player's own that is still empty says so.
const BARE = new Set(["picture", "name", "social", "quote", "tabs", "share", "line", "cover"]);       // they stand on the page by themselves
// whether a visitor sees anything of it
function blockFilled(block) {
  if (block.gone || block.type === "gone") return false;                    // what the player keeps to themselves: only its place is left
  switch (block.type) {
    case "text": return Boolean(block.text);
    case "aniimo": return Boolean(block.form || block.text);
    case "photo": return Boolean(block.photo);
    case "line": case "picture": case "name": return true;
    case "cover": return Boolean(ownPage.drawn.look.cover);
    case "social": return Boolean(ownPage.drawn.status || ownPage.drawn.links?.length);
    case "quote": return Boolean(ownPage.drawn.headline || ownPage.drawn.line);
    case "tabs": return tabsNow(ownPage.drawn).length > 1;
    case "share": return Boolean(ownPage.publicId || ownPage.overview.profile?.publicId);
    case "about": return Boolean(aboutText()) && !ownPage.away.has("about");
    default: return !sitePanel(block.id).hidden && !ownPage.away.has(block.id);
  }
}
function blockBox(block, page) {
  const { look } = page;
  const box = element("div", "pp-block");
  const panel = blockPanel(block);
  const bare = BARE.has(block.type);
  Object.assign(box.dataset, { block: block.id, type: block.type, back: block.back || (bare ? "none" : look.back), bar: block.bar || look.bar });
  for (const name of ["color", "font", "scale", "align"]) if (block[name]) box.dataset[name] = block[name];
  const heading = panel.querySelector(":scope > h3");
  if (heading) {
    const title = block.title || "";
    heading.toggleAttribute("data-i18n-skip", Boolean(title));
    heading.textContent = title || (AniiProfileBlocks.isOwn(block) ? "" : blockTitle(block));
    heading.hidden = box.dataset.bar === "none" || !heading.textContent;
  }
  if (panel.nodeName === "ARTICLE" && !AniiProfileBlocks.isOwn(block)) panel.classList.toggle("is-away", ownPage.away.has(block.id));
  box.append(panel);
  if (!blockFilled(block)) {
    box.classList.add("is-empty");
    const words = element("p", "pp-nothing");
    words.append(element("strong", "", blockTitle(block)), " ", element("span", "", block.type === "tabs" ? "Visitors see them once two tabs have something." : "Nothing here yet. Visitors don't see it."));
    box.append(words);
  }
  return box;
}

// ---- the canvas. It is as wide as it is on every screen (AniiProfileBlocks.CANVAS) and is drawn larger or smaller as a
// whole, so nothing on it changes its place with the window or the browser's zoom. Narrow windows get the phone's.
const PHONE_BELOW = 760;                         // px of room for the page
const deviceNow = () => ((ownPage.edit ? ownPage.edit.phone || choicesAreSheet() : pageFrame.clientWidth < PHONE_BELOW) ? "phone" : "at");      // profile-edit.js
function fitCanvas() {
  const { width } = AniiProfileBlocks.CANVAS[ownPage.canvas.device];
  const most = ownPage.canvas.device === "at" ? 4 : ownPage.edit && !choicesAreSheet() ? 1.1 : 1.5;
  pageRows.style.width = `${width}px`;
  pageRows.style.zoom = Math.min(most, pageFrame.clientWidth / width);
}
function drawBlocks(page, editing) {
  const Blocks = AniiProfileBlocks;
  const device = deviceNow();
  const items = Blocks.itemsOf(page, device);
  ownPage.sized = new Set(items.filter((item) => item.sized).map((item) => item.id));
  drawAbout();
  drawPhotos(page, editing && ownPage.edit.choosing === "photos");
  const nodes = new Map();
  const parts = (Blocks.hasTabs(page) ? ["all", ownPage.tab] : ["all"]).map((on) => {
    const own = items.filter(Blocks.inPart(page, on));
    const empty = new Set();
    for (const { id } of own) {
      const block = Blocks.find(page, id);
      if (blockFilled(block) || (editing && (Blocks.isOwn(block) || ownPage.edit.picked === id))) nodes.set(id, blockBox(block, page)); else empty.add(id);
    }
    return { on, items: Blocks.widen(own, empty, Blocks.CANVAS[device].gap) };
  });
  ownPage.canvas = { device, parts, nodes };
  pageRoot.classList.toggle("is-phone", device === "phone");
  fitCanvas();
  // in the order they are read in, a cover under the others
  const order = parts.flatMap((part) => [...part.items].sort((a, b) => Number(Boolean(b.cover)) - Number(Boolean(a.cover)) || a.y - b.y || a.x - b.x));
  pageRows.replaceChildren(...order.map(({ id }) => nodes.get(id)).filter(Boolean));
  const placed = new Set(pageRows.querySelectorAll("[data-part]"));
  pageBank.append(...[...pageParts.values()].filter((part) => !placed.has(part)));
  drawTabs(page, editing);                       // profile-tabs.js
  placeBlocks();
  blockSizes.disconnect();
  for (const node of nodes.values()) blockSizes.observe(node);
}
// every block at its place: first as wide as it is, then, with the height it has at that width, under each other
function sizeBlock(node, { w, h, sized, id }) {
  node.style.width = `${w}px`;
  const type = node.dataset.type;
  const keeps = sized && (AniiProfileBlocks.SCROLLS.has(type) || type === "photo");
  node.classList.toggle("is-sized", Boolean(sized));
  node.style.height = keeps ? `${h}px` : "";
  node.style.minHeight = sized && !keeps ? `${h}px` : "";
}
function placeBlocks(parts = ownPage.canvas.parts) {
  const { nodes, device } = ownPage.canvas;
  const { gap } = AniiProfileBlocks.CANVAS[device];
  for (const { items } of parts) for (const item of items) if (nodes.has(item.id) && !item.cover) sizeBlock(nodes.get(item.id), item);
  let top = 0;
  const shown = parts.map(({ on, items }) => {
    const there = AniiProfileBlocks.settle(items, (item) => nodes.get(item.id)?.offsetHeight || 0, gap);
    const part = { on, top, items: there };
    top += Math.max(0, ...there.filter((item) => item.h).map((item) => item.y + item.h + gap));
    return part;
  });
  showPlaces(shown);
  ownPage.canvas.shown = shown;
}
function showPlaces(shown, except = "") {
  const { nodes, device } = ownPage.canvas;
  for (const part of shown) {
    const covers = part.items.filter((item) => item.cover && nodes.has(item.id));
    for (const item of part.items) {
      const node = nodes.get(item.id);
      if (!node || item.id === except) continue;
      // the tabs stay in sight when nothing is beside them: the one block in the flow of the page, pushed to its place
      const sticks = item.id === "tabs" && !(ownPage.edit && !ownPage.edit.peeking) && !covers.some((cover) => AniiProfileBlocks.onCover(cover, item))
        && !part.items.some((other) => other !== item && !other.cover && other.h && other.y < item.y + item.h && item.y < other.y + other.h);
      node.classList.toggle("is-sticky", sticks);
      node.style.margin = sticks ? `${part.top + item.y}px 0 0 ${item.x}px` : "";
      node.style.left = sticks ? "" : `${item.x}px`;
      node.style.top = sticks ? "" : `${part.top + item.y}px`;
      node.style.width = `${item.w}px`;
      if (item.cover) node.style.height = `${item.h}px`;
      node.classList.toggle("is-on-cover", covers.some((cover) => cover !== item && AniiProfileBlocks.onCover(cover, item)));
    }
  }
  const end = Math.max(0, ...shown.flatMap((part) => part.items.filter((item) => item.h).map((item) => part.top + item.y + item.h)));
  pageRows.style.height = `${end + (ownPage.edit && !ownPage.edit.peeking ? 160 : 0)}px`;
  return device;
}
// pictures and lists that come later, and a list that is unfolded, move what is under them
const blockSizes = new ResizeObserver(() => { if (ownPage.canvas && !ownPage.canvas.held) placeBlocks(); });
let frameWidth = 0;
new ResizeObserver(() => {
  if (!ownPage.canvas || pageFrame.clientWidth === frameWidth) return;
  frameWidth = pageFrame.clientWidth;
  if (deviceNow() === ownPage.canvas.device) fitCanvas(); else if (ownPage.edit) drawEditing(); else drawPage();
}).observe(pageFrame);

const aboutText = () => ownPage.edit?.bio ?? ownPage.overview.profile?.bio ?? "";
function drawPage() {
  const editing = Boolean(ownPage.edit) && !ownPage.edit.peeking;
  const page = pageSeen(ownPage.edit?.page || ownPage.page);      // profile-tabs.js
  ownPage.drawn = page;
  ownPage.away = findEmptyCards(ownPage);
  pageRoot.classList.toggle("is-editing", editing);
  document.body.classList.toggle("is-editing-page", Boolean(ownPage.edit));
  void drawLook(page.look);
  drawPicture(page.look.picture);
  drawCover(page.look.cover || "");
  drawSocial(page);
  drawHeadline(page);
  drawKeys(overviewSeen(), page.blocks.find((block) => block.id === "numbers")?.pick);      // profile-tabs.js
  drawStart(!ownPage.publicId && !ownPage.edit && !ownPage.overview.page);
  settleTab(page);                               // profile-tabs.js
  drawBlocks(page, editing);
}
// a private profile, or none: only its name
window.showGonePage = () => { ownPage.canvas = null; pageRows.removeAttribute("style"); pageRows.replaceChildren(sitePanel("name")); };

function showProfilePage(overview, publicId = "") {
  if (ownPage.edit) return;                      // a reload under an open edit would throw it away
  const { page: saved, layout } = overview;
  // from before the canvas: the page as it was saved, or only its cards in an order
  const old = !(saved?.v >= 2) && (saved || layout?.order?.length || layout?.hidden?.length) ? AniiProfilePage.pageOf(saved, layout) : null;
  Object.assign(ownPage, { overview, publicId, page: AniiProfileBlocks.pageOf(old || saved) });
  ownPage.tab = AniiProfileTabs.fromAddress(window.location.search);
  pagePart("open").hidden = Boolean(publicId);
  drawReporting(publicId);                       // profile-report.js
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
function putBlock(id, values) { ownPage.edit.page = AniiProfileBlocks.change(ownPage.edit.page, id, values); }
// one change of the page: drawn at once, one Undo step. id: the block it is about; tool: the button to stay on
function commit(page, id = "", tool = "") {
  if (page === ownPage.edit.page) return;
  noteStep();
  ownPage.edit.page = page;
  if (id) { ownPage.edit.picked = id; followPart(AniiProfileBlocks.find(page, id)); }
  drawEditing();
  if (tool) editPanel.querySelector(`[data-tool="${tool}"]:not(:disabled)`)?.focus({ preventScroll: true });
}
const editChanged = () => {
  const { edit } = ownPage;
  const trophies = trophyCard.draft || trophyCard.hidden;
  return JSON.stringify([edit.page, edit.bio]) !== edit.start || edit.form || edit.main !== (ownPage.overview.main?.gameUid || "")
    || trophies.size !== edit.trophiesSaved.size || [...trophies].some((key) => !edit.trophiesSaved.has(key));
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
// Drag a photo by its handle, with a mouse, a pen or a finger: a line shows where it will go. node: what is dragged, in
// grid; others: the selector of what it can go between; drop({ before: id, "" = last }): done. The line takes no part in
// the grid: nothing may move under the pointer, or the target would move with it.
function dragPhoto(event, { node: panel, grid, others, drop }) {
  if (event.button) return;
  event.preventDefault();
  event.stopPropagation();
  const line = element("div", "pp-drop");
  panel.classList.add("is-dragging");
  let before;                                     // undefined: it stays where it is
  const place = (x, y) => {
    const figures = [...grid.querySelectorAll(others)];
    const boxes = [panel, ...figures].map((node) => {
      const box = node.getBoundingClientRect();
      return { node, box, far: Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom)) };
    });
    const { node: over, box } = boxes.reduce((best, next) => (next.far < best.far ? next : best));
    const zoom = pageZoom(grid);                   // profile-edit.js
    const upright = box.width < grid.clientWidth * zoom * 0.7;
    const after = upright ? x > box.left + box.width / 2 : y > box.top + box.height / 2;
    const target = (after ? figures[figures.indexOf(over) + 1] : over) || null;
    const next = figures.find((node) => panel.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) || null;
    if (over === panel || target === next) { line.remove(); before = undefined; return; }
    before = target;
    const area = grid.getBoundingClientRect();
    const half = (parseFloat(getComputedStyle(grid)[upright ? "columnGap" : "rowGap"]) || 0) / 2;
    const [left, top, width, height] = [box.left - area.left, box.top - area.top, box.width, box.height].map((value) => value / zoom);
    line.classList.toggle("is-upright", upright);
    Object.assign(line.style, { left: `${upright ? left + (after ? width + half : -half) : left}px`, top: `${upright ? top : top + (after ? height + half : -half)}px`,
      width: upright ? "" : `${width}px`, height: upright ? `${height}px` : "" });
    if (!line.isConnected) grid.append(line);
  };
  followPointer(event, { move: place, end(dropped) {      // profile-edit.js
    line.remove();
    panel.classList.remove("is-dragging");
    if (dropped && before !== undefined) drop({ before: before?.dataset.photo || "" });
  } });
}

// ---- the pickers: any Aniimo, one of the player's photos, a frame for the picture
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
const foldName = (text) => window.AniilogsSearch.plain(text).normalize("NFD").replace(/[̀-ͯ]/gu, "").toLowerCase();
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
      const asked = window.AniilogsSearch.parts(foldName(search.value)).map((part) => part.split(/\s+/u).filter(Boolean));
      let shown = 0;
      for (const { item, words } of items) { item.hidden = !window.AniilogsSearch.any(asked, (one) => one.every((word) => words.includes(word))); if (!item.hidden) shown += 1; }
      note.textContent = shown ? "" : "No Aniimo matches that.";
    });
  });
}
// One of the game's pictures, whichever the player has there. rows: a promise of [{ id, name, source, moving }]; what moves
// does so under the pointer, or with the keyboard on it: many at once would be a lot to load and to look at
function pickGamePicture({ title, look, now, rows, put }) {
  const dialog = pickerDialog(title);
  const list = element("ul", `pp-dialog-grid ${look}`);
  const note = element("p", "pp-dialog-note", "Loading…");
  dialog.append(note, list);
  void rows.then((found) => {
    note.textContent = found.length ? "" : "The pictures couldn't be loaded right now.";
    list.append(...found.map(({ id, name, source, moving }) => {
      const item = element("li");
      const button = element("button");
      button.type = "button";
      button.setAttribute("aria-pressed", String(id === now));
      const picture = element("img");
      picture.alt = ""; picture.loading = "lazy"; picture.src = source;
      const words = element("span", "", name);
      words.dataset.i18nSkip = "";
      button.append(picture, words);
      if (moving) {
        const move = async () => { if (await pictureLoaded(moving) && button.matches(":hover, :focus-visible")) picture.src = moving; };
        const rest = () => { if (!button.matches(":hover, :focus-visible")) picture.src = source; };
        for (const event of ["pointerenter", "focus"]) button.addEventListener(event, move);
        for (const event of ["pointerleave", "blur"]) button.addEventListener(event, rest);
      }
      button.addEventListener("click", () => { dialog.close(); put(id); });
      item.append(button);
      return item;
    }));
  });
}
const pageLocale = () => window.AniipediaI18n?.locale || "en";
// the avatar frames, newest first
const pickFrame = (now, put) => pickGamePicture({ title: "Pick a frame", look: "is-frames", now, put, rows: loadContentData("profile_worn.json")
  .then((data) => ProfileWorn.frames(data, pageLocale()).map(({ id, name }) => ({ id: String(id), name,
    source: wornPicture("frame", ProfileWorn.MOVING.includes(id) ? `${id}-still` : id), moving: frameMoves(id) ? frameLoop(id) : "" }))) });
const pickGameLook = (kind, title, look, now, put) => pickGamePicture({ title, look, now, put, rows: loadContentData("profile_looks.json")
  .then((data) => ProfileWorn.looks(data, `${kind}s`, pageLocale()).map(({ id, name }) => ({ id: `${kind}:${id}`, name, source: gameLook(kind, `${kind}:${id}`) }))) });
const pickAvatar = (now, put) => pickGameLook("avatar", "Pick an avatar", "is-avatars", now, put);
const pickCard = (now, put) => pickGameLook("card", "Pick a profile card", "is-cards", now, put);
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
  drawEditAround();                              // profile-edit.js
  syncEditBar();
}
function startEditing(first = "") {
  if (ownPage.edit || ownPage.publicId || !ownPage.page) return;
  if (first) ownPage.tab = "overview";
  const page = structuredClone(ownPage.page);
  const bio = ownPage.overview.profile?.bio || "";
  ownPage.edit = { page, bio, start: JSON.stringify([page, bio]), undo: [], redo: [], picked: "", choosing: "", tab: "parts", phone: false, peeking: false, saving: false, form: false,
    main: ownPage.overview.main?.gameUid || "", trophiesSaved: new Set(trophyCard.hidden) };
  // whoever came to write gets the block to write in; on a phone the choices wait folded
  if (first === "headline" || first === "status") {
    const id = first === "status" ? "social" : "quote";
    ownPage.edit.page = AniiProfileBlocks.show(page, id);
    Object.assign(ownPage.edit, { picked: id, tab: "part" });
  } else if (choicesAreSheet()) ownPage.edit.tab = "";
  pagePart("edit").hidden = false;
  pagePart("status").textContent = "";
  profileOverview.querySelector("[data-overview-status]").textContent = "";      // "Your page is saved." of the last time
  drawEditing();
  if (first === "headline" || first === "status") editPanel.querySelector("[data-tab-box=part] .pp-write")?.focus();
  else if (first === "aniimo") addOwnBlock("aniimo");
  else pagePart("edit").scrollIntoView({ block: "start", behavior: "smooth" });
}
// Preview may have left a tab with nothing for visitors: back to the one the player had open
function backToOwnTab() { if (PROFILE_VIEW) ownPage.tab = AniiProfileTabs.fromAddress(window.location.search); }
function peekAsVisitor(on) {
  const { edit } = ownPage;
  if (!edit || edit.peeking === on) return;
  edit.peeking = on;
  if (on) stopChoosing();                        // profile-edit.js
  pagePart("peek").setAttribute("aria-pressed", String(on));
  pagePart("peek").textContent = on ? "Back to editing" : "Preview";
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
  pagePart("panel").hidden = true;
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
  stopChoosing();
  const note = pagePart("status");
  const links = (edit.page.links || []).map((link) => link.trim()).filter(Boolean);
  if (!links.every(AniiProfilePage.linkOf)) {
    note.textContent = "Only Discord, YouTube, Twitch, X and Steam links work here.";
    pickPart("social");
    [...editPanel.querySelectorAll(".is-link")].find((field) => field.value.trim() && !AniiProfilePage.linkOf(field.value))?.focus();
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
    const choice = trophyCard.hidden;
    Object.assign(trophyCard, { hidden: edit.trophiesSaved, draft: new Set(choice) });
    const saved = await saveTrophyChoice();
    Object.assign(trophyCard, { hidden: choice, draft: null });
    if (!saved) throw new Error("trophies");
    edit.trophiesSaved = new Set(choice);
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
