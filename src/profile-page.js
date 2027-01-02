// The player's own page on their profile: what may be saved, and what a visitor gets of it. Kept in
// profiles.preferences_json as $.profilePage (and $.profilePageRows, below):
//   { look: { background, color, font, picture }, status, links: [address], headline, line, blocks: [{ id, type, title, size, column, height, hidden, text, form }], tabbed }
// tabbed: arranged since the page has tabs; an older one closes up where a neighbour went to another tab.
// column: where on the row's six columns a narrower part starts, kept once the player has dragged it. Without it the
// page picks the side.
// The photos' block also has { cover: photo id, order: [photo id], captions: { photo id: text } }: the cover first and
// large, then the photos in that order, then all others, newest first.
// Since the editor with rows (v: 2) a page is { v: 2, look: { ..., back, bar, corners, cover }, status, links, headline, line,
// rows: [{ tab, widths, cover, tall, place }], blocks: [{ id, type, row, col, hidden, title, height, back, bar, scale, font,
// align, color, pick, ... }] }: public/profile-blocks.js says what they mean. The old form is still read, and saved by an
// older copy of the page. One with rows is kept as $.profilePageRows, and beside it in $.profilePage the same page in the old
// form with rows: true (olderPage): a server from before reads that one and never touches the other, and what it saves
// has no such mark, so it counts from then on.
// Since the canvas (v: 3) a page is { v: 3, look, status, links, headline, line, phoneOwn, blocks: [{ id, type, on, at: [x, y, width, height,
// sized], phone: [the same], hidden, ... }] }: every block at its place on a canvas 1180 wide, on a phone 345. Kept as
// $.profilePageFree, and in $.profilePage in the oldest form with free: true, by the same rule. Whatever writes a page writes all
// of it (keptPage).
// Everything the player writes is plain text; the page draws it as text, never as HTML.

// the site's own blocks (one of each; their id is their type) and the player's (several of each, "text-1", "aniimo-2")
export const SITE_BLOCKS = Object.freeze(["about", "trophies", "photos", "interlink", "sim", "eggheist", "collection", "history"]);
const OWN_BLOCKS = Object.freeze({ text: 1000, aniimo: 300 });      // type -> the longest text
// with rows: every part of the page is a block, and there are two more of the player's
export const PAGE_BLOCKS = Object.freeze(["picture", "name", "social", "quote", "about", "facts", "badges", "numbers", "places", "trophies", "interlink", "sim", "eggheist",
  "history", "stats", "collection", "photos", "cover", "tabs", "share"]);
export const PAGE_OWN = Object.freeze({ text: 1000, aniimo: 300, photo: 120, line: 0 });
const PAGE_OWN_MAX = 20;
export const CANVAS = Object.freeze({ at: 1180, phone: 345 });      // how wide a page is, as public/profile-blocks.js has it
const LOWEST = 40000;                             // no block stands further down
const HIGHEST = 8000;
const ROWS_MAX = 40;
const ROW_TABS = Object.freeze(["all", "overview", "season", "collection", "photos"]);
// what a look or a block may be, by the name it is kept under; the first is what goes without saying
export const PAGE_CHOICES = Object.freeze({
  back: ["glass", "solid", "none"], bar: ["plain", "bar", "none"], corners: ["round", "square"], scale: ["", "s", "l", "xl"], align: ["", "left", "center", "right"], stand: ["", "top", "middle", "bottom"],
  tall: ["", "low", "tall"], place: ["", "top", "middle"],
});
export const PAGE_NUMBERS = Object.freeze(["level", "stars", "sparkling", "badges", "aniimo", "style", "prismana", "lumin"]);
const OWN_BLOCKS_MAX = 12;
const SIZES = Object.freeze(["third", "half", "wide", "full"]);
const COLUMNS = Object.freeze({ third: [0, 2, 4], half: [0, 3], wide: [0, 2], full: [] });      // public/profile-page.js has the same
const HEIGHTS = Object.freeze(["short", "medium", "tall"]);
const BACKGROUNDS = Object.freeze(["plains", "coral", "night", "emblem", "plain"]);
const PAGE_BACKGROUNDS = Object.freeze([...BACKGROUNDS, "color"]);
const PAGE_FONTS = Object.freeze(["classic", "bold", "calm", "type", "hand", "wide"]);
const COLORS = Object.freeze(["mint", "green", "gold", "pink", "violet", "blue", "coral"]);
const FONTS = Object.freeze(["classic", "bold", "calm"]);
const PHOTO = /^photo:([A-Za-z0-9_-]{1,64})$/u;
const PHOTO_ID = /^[A-Za-z0-9_-]{1,64}$/u;
const FORM = /^\d{4,10}$/u;
const FRAME = /^[1-9]\d{0,5}$/u;                 // an avatar frame of the game, by its id
const AVATAR = /^avatar:[1-9]\d{0,5}$/u;         // one of the game's avatars as the picture, in place of an Aniimo
const CARD = /^card:[1-9]\d{0,5}$/u;             // one of the game's profile cards as the cover
export const HEADLINE_MAX = 80;
export const LINE_MAX = 120;
export const TITLE_MAX = 40;
export const STATUS_MAX = 80;
export const LINKS_MAX = 5;
export const CAPTION_MAX = 120;
export const CAPTIONS_MAX = 200;
export const PHOTO_ORDER_MAX = 60;

// The only places a link may go: the pattern is matched against "host/path", and the address kept is rebuilt from what
// it caught, so nothing else of what was typed stays. The page has the same list (public/profile-page.js linkOf); a
// test holds the two together.
const LINK_SITES = Object.freeze([
  [/^(?:discord\.gg|discord(?:app)?\.com\/invite)\/([A-Za-z0-9-]{2,64})$/u, "https://discord.gg/"],
  [/^youtube\.com\/((?:@|c\/|user\/)[\p{L}\p{M}\p{N}._·-]{1,60}|channel\/UC[A-Za-z0-9_-]{22})$/u, "https://www.youtube.com/"],
  [/^(?:youtube\.com\/(?:watch|shorts|live)|youtu\.be)\/([A-Za-z0-9_-]{11})$/u, "https://www.youtube.com/watch?v="],
  [/^twitch\.tv\/([A-Za-z0-9_]{3,25})$/u, "https://www.twitch.tv/"],
  [/^(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})$/u, "https://x.com/"],
  [/^steamcommunity\.com\/(id\/[A-Za-z0-9_-]{2,32}|profiles\/\d{17})$/u, "https://steamcommunity.com/"],
]);
export function cleanLink(raw) {
  if (typeof raw !== "string" || raw.length > 300) return null;
  let place;
  try {
    const url = new URL(/^https?:\/\//iu.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`);
    if (url.username || url.password || url.port) return null;
    const host = url.hostname.replace(/^(?:www|m|music)\./u, "");
    const path = decodeURIComponent(url.pathname).replace(/\/+$/u, "");
    place = `${host}${path}${host === "youtube.com" && path === "/watch" ? `/${url.searchParams.get("v") || ""}` : ""}`;
  } catch {
    return null;
  }
  for (const [pattern, start] of LINK_SITES) {
    const found = pattern.exec(place);
    if (found) return encodeURI(`${start}${found[1]}`);
  }
  return null;
}

// plain text without control characters; null when it isn't text or is too long. lines: line breaks stay.
function words(value, max, lines = false) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;
  const text = value.replace(/\r\n?/gu, "\n").replace(lines ? /[\u0000-\u0009\u000b-\u001f\u007f]/gu : /[\u0000-\u001f\u007f]/gu, " ").trim();
  return [...text].length <= max ? text : null;
}

// what the player did with their photos, as { cover, order, captions } without what is empty; null when it isn't allowed
function cleanPhotoChoice({ cover, order = [], captions = {} }) {
  const isId = (id) => typeof id === "string" && PHOTO_ID.test(id);
  if (cover && !isId(cover)) return null;
  if (!Array.isArray(order) || order.length > PHOTO_ORDER_MAX || !order.every(isId)) return null;
  if (!captions || typeof captions !== "object" || Array.isArray(captions)) return null;
  const texts = Object.entries(captions).map(([id, text]) => [id, words(text, CAPTION_MAX)]);
  if (texts.some(([id, text]) => !isId(id) || text === null)) return null;
  const written = texts.filter(([, text]) => text);
  if (written.length > CAPTIONS_MAX) return null;
  const rest = [...new Set(order)].filter((id) => id !== cover);
  return { ...(cover ? { cover } : {}), ...(rest.length ? { order: rest } : {}), ...(written.length ? { captions: Object.fromEntries(written) } : {}) };
}

// what the player wrote around the blocks: { status, links, headline, line }
function cleanWords(raw) {
  const headline = words(raw.headline, HEADLINE_MAX);
  const line = words(raw.line, LINE_MAX);
  const status = words(raw.status, STATUS_MAX);
  if (headline === null || line === null || status === null) return null;
  const links = raw.links === undefined ? [] : Array.isArray(raw.links) && raw.links.length <= LINKS_MAX ? raw.links.map(cleanLink) : [null];
  if (links.includes(null)) return null;
  return { status, links: [...new Set(links)], headline, line };
}

function cleanBlock(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { id, type } = raw;
  const own = Object.hasOwn(OWN_BLOCKS, type);
  if (own ? !new RegExp(`^${type}-[1-9]\\d{0,2}$`, "u").test(id) : !(SITE_BLOCKS.includes(type) && id === type)) return null;
  const block = { id, type };
  const title = words(raw.title, TITLE_MAX);
  if (title === null) return null;
  if (title) block.title = title;
  if (raw.size !== undefined && !SIZES.includes(raw.size)) return null;
  block.size = raw.size || "full";
  if (raw.column !== undefined && !Number.isInteger(raw.column)) return null;
  if (COLUMNS[block.size].includes(raw.column)) block.column = raw.column;
  if (raw.height) {
    if (!HEIGHTS.includes(raw.height)) return null;
    block.height = raw.height;
  }
  if (raw.hidden) block.hidden = true;
  if (own) {
    const text = words(raw.text, OWN_BLOCKS[type], true);
    if (text === null) return null;
    if (text) block.text = text;
  }
  if (type === "aniimo") {
    if (raw.form && !FORM.test(String(raw.form))) return null;
    if (raw.form) block.form = String(raw.form);
  }
  if (type === "photos") {
    const choice = cleanPhotoChoice(raw);
    if (!choice) return null;
    Object.assign(block, choice);
  }
  return block;
}

// ---- a page of rows: null when anything in it isn't allowed, or a block has no place that is there
const allowed = (name, value) => value === undefined || PAGE_CHOICES[name].includes(value);
function cleanRow(raw) {
  if (!raw || typeof raw !== "object" || !ROW_TABS.includes(raw.tab) || !Array.isArray(raw.widths) || !raw.widths.length || raw.widths.length > 3) return null;
  if (!raw.widths.every((width) => Number.isInteger(width) && width >= 2) || raw.widths.reduce((sum, width) => sum + width, 0) !== 12) return null;
  if (!allowed("tall", raw.tall) || !allowed("place", raw.place)) return null;
  return { tab: raw.tab, widths: [...raw.widths], ...(raw.cover ? { cover: true } : {}), ...(raw.tall ? { tall: raw.tall } : {}), ...(raw.place ? { place: raw.place } : {}) };
}
// a place on a canvas as [x, y, width, height], with a 1 when the player pulled it to that height; null when it isn't one
function cleanPlace(raw, width) {
  if (!Array.isArray(raw) || raw.length < 4 || raw.length > 5 || !raw.every(Number.isInteger)) return null;
  const [x, y, w, h, sized = 0] = raw;
  if (x < 0 || y < 0 || y > LOWEST || w < 20 || x + w > width + 1 || h < 0 || h > HIGHEST) return null;
  return [x, y, Math.min(w, width - x), h, ...(sized === 1 ? [1] : [])];
}
// rows: the page's, null on a canvas
function cleanPageBlock(raw, rows) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { id, type } = raw;
  const own = Object.hasOwn(PAGE_OWN, type);
  if (own ? !new RegExp(`^${type}-[1-9]\\d{0,2}$`, "u").test(id) : !(PAGE_BLOCKS.includes(type) && id === type)) return null;
  const block = { id, type };
  if (raw.hidden) block.hidden = true;
  if (!rows) {
    if (raw.on !== undefined && !ROW_TABS.includes(raw.on)) return null;
    if (raw.on) block.on = raw.on;
    for (const [name, width] of Object.entries(CANVAS)) {
      if (raw[name] === undefined) continue;
      const place = cleanPlace(raw[name], width);
      if (!place) return null;
      block[name] = place;
    }
    if (!raw.hidden && !(block.on && block.at)) return null;
  } else if (!raw.hidden) {
    if (!Number.isInteger(raw.row) || !Number.isInteger(raw.col) || !(rows[raw.row]?.widths[raw.col] > 0)) return null;
    Object.assign(block, { row: raw.row, col: raw.col });
  }
  const title = words(raw.title, TITLE_MAX);
  if (title === null) return null;
  if (title) block.title = title;
  if (rows && raw.height && !HEIGHTS.includes(raw.height)) return null;
  if (rows && raw.height) block.height = raw.height;
  for (const name of ["back", "bar", "scale", "align", ...(rows ? ["stand"] : [])]) {
    if (!allowed(name, raw[name])) return null;
    if (raw[name]) block[name] = raw[name];
  }
  for (const [name, list] of [["font", PAGE_FONTS], ["color", COLORS]]) {
    if (raw[name] && !list.includes(raw[name])) return null;
    if (raw[name]) block[name] = raw[name];
  }
  if (own) {
    const text = words(raw.text, PAGE_OWN[type], true);
    if (text === null) return null;
    if (text) block.text = text;
  }
  if (type === "aniimo" && raw.form) {
    if (!FORM.test(String(raw.form))) return null;
    block.form = String(raw.form);
  }
  if (type === "photo" && raw.photo) {
    if (typeof raw.photo !== "string" || !PHOTO_ID.test(raw.photo)) return null;
    block.photo = raw.photo;
  }
  if (type === "numbers" && raw.pick !== undefined) {
    if (!Array.isArray(raw.pick) || !raw.pick.every((key) => PAGE_NUMBERS.includes(key))) return null;
    block.pick = [...new Set(raw.pick)];
  }
  if (type === "photos") {
    const choice = cleanPhotoChoice(raw);
    if (!choice) return null;
    Object.assign(block, choice);
  }
  return block;
}
// a page of rows (v: 2) or on a canvas (v: 3): { look, rows, blocks }
function cleanBlocksPage(raw) {
  const look = raw.look ?? {};
  if (typeof look !== "object" || Array.isArray(look)) return null;
  const { background = "plains", color = "mint", font = "classic", picture = "", back = "glass", bar = "plain", corners = "round", cover = "", frame = "" } = look;
  if (!PAGE_BACKGROUNDS.includes(background) && !PHOTO.test(background)) return null;
  if (cover && (cover === "plain" || !PAGE_BACKGROUNDS.includes(cover)) && !PHOTO.test(cover) && !CARD.test(cover)) return null;
  if (!COLORS.includes(color) || !PAGE_FONTS.includes(font) || (picture && !FORM.test(String(picture)) && !AVATAR.test(String(picture)))) return null;
  if (!allowed("back", back) || !allowed("bar", bar) || !allowed("corners", corners) || (frame && frame !== "none" && !FRAME.test(String(frame)))) return null;
  if (raw.v === 2 && (!Array.isArray(raw.rows) || raw.rows.length > ROWS_MAX)) return null;
  const rows = raw.v === 2 ? raw.rows.map(cleanRow) : null;
  if (rows && (rows.includes(null) || rows.filter((row) => row.cover).length > 1)) return null;
  if (!Array.isArray(raw.blocks) || raw.blocks.length > PAGE_BLOCKS.length + PAGE_OWN_MAX) return null;
  const blocks = raw.blocks.map((block) => cleanPageBlock(block, rows));
  if (blocks.includes(null) || new Set(blocks.map((block) => block.id)).size !== blocks.length) return null;
  if (blocks.filter((block) => Object.hasOwn(PAGE_OWN, block.type)).length > PAGE_OWN_MAX) return null;
  return { look: { background, color, font, back, bar, corners, cover, ...(picture ? { picture: String(picture) } : {}), ...(frame ? { frame: String(frame) } : {}) }, rows, blocks };
}

// A page as sent or stored, cleaned; null when anything in it isn't allowed.
export function cleanProfilePage(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (raw.v === 2 || raw.v === 3) {
    const made = cleanBlocksPage(raw);
    const said = made && cleanWords(raw);
    if (!said) return null;
    return raw.v === 2 ? { v: 2, look: made.look, ...said, rows: made.rows, blocks: made.blocks }
      : { v: 3, look: made.look, ...said, ...(raw.phoneOwn === true ? { phoneOwn: true } : {}), blocks: made.blocks };
  }
  const look = raw.look ?? {};
  if (typeof look !== "object" || Array.isArray(look)) return null;
  const { background = "plains", color = "mint", font = "classic", picture = "" } = look;
  if (!BACKGROUNDS.includes(background) && !PHOTO.test(background)) return null;
  if (!COLORS.includes(color) || !FONTS.includes(font) || (picture && !FORM.test(String(picture)))) return null;
  const said = cleanWords(raw);
  if (!said) return null;
  if (!Array.isArray(raw.blocks) || raw.blocks.length > SITE_BLOCKS.length + OWN_BLOCKS_MAX) return null;
  const blocks = raw.blocks.map(cleanBlock);
  if (blocks.includes(null) || new Set(blocks.map((block) => block.id)).size !== blocks.length) return null;
  if (blocks.filter((block) => Object.hasOwn(OWN_BLOCKS, block.type)).length > OWN_BLOCKS_MAX) return null;
  return { look: { background, color, font, ...(picture ? { picture: String(picture) } : {}) }, ...said, blocks, ...(raw.tabbed === true ? { tabbed: true } : {}) };
}

export function storedProfilePage(prefsJson) {
  try {
    const { profilePage, profilePageRows, profilePageFree } = JSON.parse(prefsJson || "{}") || {};
    return (profilePage?.free === true && cleanProfilePage(profilePageFree)) || (profilePage?.rows === true && cleanProfilePage(profilePageRows)) || cleanProfilePage(profilePage);
  } catch {
    return null;
  }
}

// A page with rows, or on a canvas, in the old form, as near as it gets: the cards in their order, about as wide as they are, what is hidden
// and every word. No places on a row: the old page picks them.
export function olderPage(page) {
  const { background, color, font, picture } = page.look;
  const spot = (block) => (block.hidden ? [LOWEST * 9, 0] : page.v === 2 ? [block.row, block.col] : [ROW_TABS.indexOf(block.on) * LOWEST + block.at[1], block.at[0]]);
  const old = page.blocks.filter(({ type }) => SITE_BLOCKS.includes(type) || Object.hasOwn(OWN_BLOCKS, type))
    .map((block, index) => ({ block, index, at: spot(block) })).sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1] || a.index - b.index);
  const own = old.filter(({ block }) => Object.hasOwn(OWN_BLOCKS, block.type)).slice(0, OWN_BLOCKS_MAX);
  const off = hiddenOn(page);                      // the old page has no way to hide these: left out, the page with rows keeps them
  return {
    look: { background: BACKGROUNDS.includes(background) || photoOf(background) ? background : "plain", color, font: FONTS.includes(font) ? font : "classic", ...(FORM.test(picture || "") ? { picture } : {}) },
    status: off.has("social") ? "" : page.status, links: off.has("social") ? [] : page.links,
    headline: off.has("quote") ? "" : page.headline, line: off.has("quote") ? "" : page.line, tabbed: true,
    blocks: old.filter((entry) => SITE_BLOCKS.includes(entry.block.type) || own.includes(entry)).map(({ block }) => {
      const width = block.hidden ? 12 : page.v === 2 ? page.rows[block.row].widths[block.col] : Math.round((block.at[2] * 12) / CANVAS.at);
      const { id, type, title, height, hidden, text, form, cover, order, captions } = block;
      const size = width <= 4 ? "third" : width <= 6 ? "half" : width <= 9 ? "wide" : "full";
      return JSON.parse(JSON.stringify({ id, type, title, size, height, hidden, text, form, cover, order, captions }));
    }),
  };
}

// what to store for a page, as three JSON texts: [$.profilePage, $.profilePageRows, $.profilePageFree]
export const keptPage = (page) => (page.v === 2 ? [JSON.stringify({ ...olderPage(page), rows: true }), JSON.stringify(page), "null"]
  : page.v === 3 ? [JSON.stringify({ ...olderPage(page), free: true }), "null", JSON.stringify(page)] : [JSON.stringify(page), "null", "null"]);
export const KEEP_PAGE = "json_set(COALESCE(preferences_json, '{}'), '$.profilePage', json(?), '$.profilePageRows', json(?), '$.profilePageFree', json(?))";

// the photo a page has as its background, or ""; and all it shows outside the photos' block: background, cover, blocks
const photoOf = (value) => PHOTO.exec(value || "")?.[1] || "";
export const backgroundPhoto = (page) => photoOf(page?.look?.background);
export const placedPhotos = (page) => [...new Set([backgroundPhoto(page), photoOf(page?.look?.cover), ...(page?.blocks || []).map((block) => block.photo)].filter(Boolean))];
// the ones of them a visitor sees: not those of a hidden block
export const shownPhotos = (page) => placedPhotos({ ...page, look: hiddenOn(page).has("cover") ? { ...page.look, cover: "" } : page.look, blocks: page.blocks.filter((block) => !block.hidden) });

// The same arrangement as { order, hidden, widths, heights } of the site's cards (profileLayout): what keeps a hidden
// card's data on the server, and what an older copy of the page still reads.
export function layoutOfPage(page) {
  // the numbers of the game's Profile screen stand in two blocks: hidden once both are
  const numbers = page.v >= 2 && ["stats", "numbers"].every((id) => page.blocks.find((block) => block.id === id)?.hidden) ? ["stats"] : [];
  const site = page.blocks.filter((block) => SITE_BLOCKS.includes(block.type));
  const pick = (value) => Object.fromEntries(site.map((block) => [block.id, value(block)]).filter(([, size]) => size));
  const widths = pick((block) => ({ wide: 2, full: 3 })[block.size]);
  const heights = pick((block) => block.height);
  return {
    order: site.map((block) => block.id),
    hidden: [...site.filter((block) => block.hidden).map((block) => block.id), ...numbers],
    ...(Object.keys(widths).length ? { widths } : {}),
    ...(Object.keys(heights).length ? { heights } : {}),
  };
}

// the photos' block with only the photos in `there` (a Set of ids), and without captions when captions is false
function blockWithPhotos({ cover, order = [], captions = {}, ...block }, there, withCaptions = true) {
  return { ...block, ...cleanPhotoChoice({
    cover: there.has(cover) ? cover : "",
    order: order.filter((id) => there.has(id)),
    captions: withCaptions ? Object.fromEntries(Object.entries(captions).filter(([id]) => there.has(id))) : {},
  }) };
}

const withoutPhoto = ({ photo, ...block }) => block;

// The page as it is kept once some photos are gone: nothing about them stays, the background included.
export function pageWithPhotos(page, photoIds) {
  const there = new Set(photoIds);
  const background = backgroundPhoto(page);
  return {
    ...page,
    look: { ...page.look, ...(background && !there.has(background) ? { background: "plains" } : {}), ...(photoOf(page.look.cover) && !there.has(photoOf(page.look.cover)) ? { cover: "" } : {}) },
    blocks: page.blocks.map((block) => (block.type === "photos" ? blockWithPhotos(block, there) : block.photo && !there.has(block.photo) ? withoutPhoto(block) : block)),
  };
}

// the blocks the player hid on a page of rows or on a canvas; an older page has only the cards, which the arrangement leaves out
const hiddenOn = (page) => new Set(page?.v >= 2 ? page.blocks.filter((block) => block.hidden).map((block) => block.id) : []);

// What a visitor gets: no hidden block and nothing it says, the player's own words only while "About me" is public, and a
// photo as the background only while the photos are. photoIds: the photos they get; nothing is said about any other (a
// deleted one).
export function pageForVisitor(page, { about, photos, hidden = [], photoIds = [] }) {
  if (!page) return null;
  const gone = new Set(hidden);
  const there = new Set(photoIds);
  const { background, ...look } = page.look;
  if (photoOf(look.cover) && !there.has(photoOf(look.cover))) look.cover = "";
  const off = hiddenOn(page);
  if (off.has("picture")) { delete look.picture; delete look.frame; }
  if (off.has("cover")) look.cover = "";
  // What the player keeps to themselves leaves only its place on the canvas: the blocks under it move up by it.
  const seen = (block) => !block.hidden && !gone.has(block.id);
  const allowedToSay = (block) => about || !(Object.hasOwn(PAGE_OWN, block.type) || block.type === "about");
  const places = page.v === 3 ? page.blocks.filter((block) => !block.hidden && !(seen(block) && allowedToSay(block)))
    .map(({ on, at, phone }, index) => ({ id: `gone-${index + 1}`, type: "gone", on, at, ...(phone ? { phone } : {}) })) : [];
  const says = (id) => about && !off.has(id);
  return {
    ...(page.v === 2 ? { v: 2, rows: page.rows } : page.v === 3 ? { v: 3, ...(page.phoneOwn ? { phoneOwn: true } : {}) } : {}),
    look: { ...look, background: backgroundPhoto(page) && !photos ? "plain" : background },
    status: says("social") ? page.status : "",
    links: says("social") ? page.links : [],
    headline: says("quote") ? page.headline : "",
    line: says("quote") ? page.line : "",
    ...(page.tabbed ? { tabbed: true } : {}),
    blocks: [...page.blocks
      .filter((block) => seen(block) && allowedToSay(block))
      .map((block) => (block.photo && !there.has(block.photo) ? withoutPhoto(block) : block))
      .map(({ title, ...block }) => ({
        ...(block.type === "photos" ? blockWithPhotos(block, there, about) : block),
        ...(title && about ? { title } : {}),
      })), ...places],
  };
}

// The rest of a visitor's answer (publicProfile in src/index.js) without what only a hidden block shows: "A block you hide
// is never sent to anyone else" (public/privacy.html). The cards of the boards are left out there, by the arrangement.
const GAME_NUMBERS = Object.freeze({ sparkling: "sparklingAniimo", aniimo: "aniimoPoint", style: "stylePoints", prismana: "prismanaAniimo" });
const WORN_IN = Object.freeze({ titles: "name", gender: "name", headFrame: "picture", shownBadges: "badges" });
const mainOf = ({ characters, main }) => characters.find((character) => character.name && character.name === main?.name) || characters[0];
// the numbers the page shows: the picked ones, else the first four it has (keyNumbers in public/profile-tabs.js)
function numbersShown(answer, pick) {
  const { leaderboards, gameStats, collection } = answer;
  const values = { level: mainOf(answer)?.level, stars: leaderboards?.interlinkParts?.current?.stars, sparkling: gameStats?.sparklingAniimo ?? collection?.aniilog?.sparkling,
    badges: (collection?.lists || []).find((list) => list?.id === "badges")?.done, aniimo: gameStats?.aniimoPoint, style: gameStats?.stylePoints,
    prismana: gameStats?.prismanaAniimo, lumin: collection?.lumens?.collected };
  const has = PAGE_NUMBERS.filter((key) => Number.isInteger(values[key]) && values[key] > 0);
  return pick ? has.filter((key) => pick.includes(key)) : has.slice(0, 4);
}
export function withoutHiddenFacts(answer, page) {
  const off = hiddenOn(page);
  if (!off.size) return answer;
  const numbers = off.has("numbers") ? [] : numbersShown(answer, page.blocks.find((block) => block.id === "numbers")?.pick);
  const some = (entries) => (entries.length ? Object.fromEntries(entries) : null);
  const main = mainOf(answer);
  return {
    ...answer,
    ...(off.has("facts") ? { profile: { ...answer.profile, joinedAt: null }, characters: main && numbers.includes("level") ? [{ name: main.name, level: main.level }] : [] } : {}),
    gameStats: off.has("stats") && answer.gameStats ? some(numbers.filter((key) => Number.isInteger(answer.gameStats[GAME_NUMBERS[key]])).map((key) => [GAME_NUMBERS[key], answer.gameStats[GAME_NUMBERS[key]]])) : answer.gameStats,
    worn: answer.worn && some(Object.entries(answer.worn).filter(([key]) => !off.has(WORN_IN[key]))),
  };
}

// Everything the player wrote on a page, for staff who look at a report; and the page without it.
export const wordsOfPage = (page) => (page ? [page.headline, page.line, page.status, ...page.links, ...page.blocks.flatMap((block) => [block.title, block.text, ...Object.values(block.captions || {})])].filter(Boolean) : []);
export const pageWithoutWords = (page) => ({ ...page, status: "", links: [], headline: "", line: "", blocks: page.blocks.map(({ title, text, captions, ...block }) => block) });
