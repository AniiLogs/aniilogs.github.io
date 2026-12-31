// The player's own page on their profile: what may be saved, and what a visitor gets of it. Kept in
// profiles.preferences_json as $.profilePage:
//   { look: { background, color, font, picture }, status, links: [address], headline, line, blocks: [{ id, type, title, size, column, height, hidden, text, form }], tabbed }
// tabbed: arranged since the page has tabs; an older one closes up where a neighbour went to another tab.
// column: where on the row's six columns a narrower part starts, kept once the player has dragged it. Without it the
// page picks the side.
// The photos' block also has { cover: photo id, order: [photo id], captions: { photo id: text } }: the cover first and
// large, then the photos in that order, then all others, newest first.
// Everything the player writes is plain text; the page draws it as text, never as HTML.

// the site's own blocks (one of each; their id is their type) and the player's (several of each, "text-1", "aniimo-2")
export const SITE_BLOCKS = Object.freeze(["about", "trophies", "photos", "interlink", "sim", "eggheist", "collection", "history"]);
const OWN_BLOCKS = Object.freeze({ text: 1000, aniimo: 300 });      // type -> the longest text
const OWN_BLOCKS_MAX = 12;
const SIZES = Object.freeze(["third", "half", "wide", "full"]);
const COLUMNS = Object.freeze({ third: [0, 2, 4], half: [0, 3], wide: [0, 2], full: [] });      // public/profile-page.js has the same
const HEIGHTS = Object.freeze(["short", "medium", "tall"]);
const BACKGROUNDS = Object.freeze(["plains", "coral", "night", "emblem", "plain"]);
const COLORS = Object.freeze(["mint", "green", "gold", "pink", "violet", "blue", "coral"]);
const FONTS = Object.freeze(["classic", "bold", "calm"]);
const PHOTO = /^photo:([A-Za-z0-9_-]{1,64})$/u;
const PHOTO_ID = /^[A-Za-z0-9_-]{1,64}$/u;
const FORM = /^\d{4,10}$/u;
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

// A page as sent or stored, cleaned; null when anything in it isn't allowed.
export function cleanProfilePage(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const look = raw.look ?? {};
  if (typeof look !== "object" || Array.isArray(look)) return null;
  const { background = "plains", color = "mint", font = "classic", picture = "" } = look;
  if (!BACKGROUNDS.includes(background) && !PHOTO.test(background)) return null;
  if (!COLORS.includes(color) || !FONTS.includes(font) || (picture && !FORM.test(String(picture)))) return null;
  const headline = words(raw.headline, HEADLINE_MAX);
  const line = words(raw.line, LINE_MAX);
  const status = words(raw.status, STATUS_MAX);
  if (headline === null || line === null || status === null) return null;
  const links = raw.links === undefined ? [] : Array.isArray(raw.links) && raw.links.length <= LINKS_MAX ? raw.links.map(cleanLink) : [null];
  if (links.includes(null)) return null;
  if (!Array.isArray(raw.blocks) || raw.blocks.length > SITE_BLOCKS.length + OWN_BLOCKS_MAX) return null;
  const blocks = raw.blocks.map(cleanBlock);
  if (blocks.includes(null) || new Set(blocks.map((block) => block.id)).size !== blocks.length) return null;
  if (blocks.filter((block) => Object.hasOwn(OWN_BLOCKS, block.type)).length > OWN_BLOCKS_MAX) return null;
  return { look: { background, color, font, ...(picture ? { picture: String(picture) } : {}) }, status, links: [...new Set(links)], headline, line, blocks, ...(raw.tabbed === true ? { tabbed: true } : {}) };
}

export function storedProfilePage(prefsJson) {
  try {
    return cleanProfilePage(JSON.parse(prefsJson || "{}")?.profilePage);
  } catch {
    return null;
  }
}

// the photo a page has as its background, or ""
export const backgroundPhoto = (page) => PHOTO.exec(page?.look?.background || "")?.[1] || "";

// The same arrangement as { order, hidden, widths, heights } of the site's cards (profileLayout): what keeps a hidden
// card's data on the server, and what an older copy of the page still reads.
export function layoutOfPage(page) {
  const site = page.blocks.filter((block) => SITE_BLOCKS.includes(block.type));
  const pick = (value) => Object.fromEntries(site.map((block) => [block.id, value(block)]).filter(([, size]) => size));
  const widths = pick((block) => ({ wide: 2, full: 3 })[block.size]);
  const heights = pick((block) => block.height);
  return {
    order: site.map((block) => block.id),
    hidden: site.filter((block) => block.hidden).map((block) => block.id),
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

// The page as it is kept once some photos are gone: nothing about them stays, the background included.
export function pageWithPhotos(page, photoIds) {
  const there = new Set(photoIds);
  const background = backgroundPhoto(page);
  return {
    ...page,
    look: background && !there.has(background) ? { ...page.look, background: "plains" } : page.look,
    blocks: page.blocks.map((block) => (block.type === "photos" ? blockWithPhotos(block, there) : block)),
  };
}

// What a visitor gets: no hidden block, the player's own words only while "About me" is public, and a photo as the
// background only while the photos are. photoIds: the photos they get; nothing is said about any other (a deleted one).
export function pageForVisitor(page, { about, photos, hidden = [], photoIds = [] }) {
  if (!page) return null;
  const gone = new Set(hidden);
  const there = new Set(photoIds);
  const { background, ...look } = page.look;
  return {
    look: { ...look, background: backgroundPhoto(page) && !photos ? "plain" : background },
    status: about ? page.status : "",
    links: about ? page.links : [],
    headline: about ? page.headline : "",
    line: about ? page.line : "",
    ...(page.tabbed ? { tabbed: true } : {}),
    blocks: page.blocks
      .filter((block) => !block.hidden && !gone.has(block.id) && (about || !(Object.hasOwn(OWN_BLOCKS, block.type) || block.type === "about")))
      .map(({ title, ...block }) => ({
        ...(block.type === "photos" ? blockWithPhotos(block, there, about) : block),
        ...(title && about ? { title } : {}),
      })),
  };
}

// Everything the player wrote on a page, for staff who look at a report; and the page without it.
export const wordsOfPage = (page) => (page ? [page.headline, page.line, page.status, ...page.links, ...page.blocks.flatMap((block) => [block.title, block.text, ...Object.values(block.captions || {})])].filter(Boolean) : []);
export const pageWithoutWords = (page) => ({ ...page, status: "", links: [], headline: "", line: "", blocks: page.blocks.map(({ title, text, captions, ...block }) => block) });
