// The player's own page on their profile: what may be saved, and what a visitor gets of it. Kept in
// profiles.preferences_json as $.profilePage:
//   { look: { background, color, font, picture }, headline, line, blocks: [{ id, type, title, size, height, hidden, text, form }] }
// Everything the player writes is plain text; the page draws it as text, never as HTML.

// the site's own blocks (one of each; their id is their type) and the player's (several of each, "text-1", "aniimo-2")
export const SITE_BLOCKS = Object.freeze(["about", "trophies", "photos", "interlink", "sim", "eggheist", "collection", "history"]);
const OWN_BLOCKS = Object.freeze({ text: 1000, aniimo: 300 });      // type -> the longest text
const OWN_BLOCKS_MAX = 12;
const SIZES = Object.freeze(["third", "half", "wide", "full"]);
const HEIGHTS = Object.freeze(["short", "medium", "tall"]);
const BACKGROUNDS = Object.freeze(["plains", "coral", "night", "emblem", "plain"]);
const COLORS = Object.freeze(["mint", "green", "gold", "pink", "violet", "blue", "coral"]);
const FONTS = Object.freeze(["classic", "bold", "calm"]);
const PHOTO = /^photo:([A-Za-z0-9_-]{1,64})$/u;
const FORM = /^\d{4,10}$/u;
export const HEADLINE_MAX = 80;
export const LINE_MAX = 120;
export const TITLE_MAX = 40;

// plain text without control characters; null when it isn't text or is too long. lines: line breaks stay.
function words(value, max, lines = false) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;
  const text = value.replace(/\r\n?/gu, "\n").replace(lines ? /[\u0000-\u0009\u000b-\u001f\u007f]/gu : /[\u0000-\u001f\u007f]/gu, " ").trim();
  return [...text].length <= max ? text : null;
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
  if (headline === null || line === null) return null;
  if (!Array.isArray(raw.blocks) || raw.blocks.length > SITE_BLOCKS.length + OWN_BLOCKS_MAX) return null;
  const blocks = raw.blocks.map(cleanBlock);
  if (blocks.includes(null) || new Set(blocks.map((block) => block.id)).size !== blocks.length) return null;
  if (blocks.filter((block) => Object.hasOwn(OWN_BLOCKS, block.type)).length > OWN_BLOCKS_MAX) return null;
  return { look: { background, color, font, ...(picture ? { picture: String(picture) } : {}) }, headline, line, blocks };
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

// What a visitor gets: no hidden block, the player's own words only while "About me" is public, and a photo as the
// background only while the photos are.
export function pageForVisitor(page, { about, photos, hidden = [] }) {
  if (!page) return null;
  const gone = new Set(hidden);
  const { background, ...look } = page.look;
  return {
    look: { ...look, background: backgroundPhoto(page) && !photos ? "plain" : background },
    headline: about ? page.headline : "",
    line: about ? page.line : "",
    blocks: page.blocks
      .filter((block) => !block.hidden && !gone.has(block.id) && (about || !(Object.hasOwn(OWN_BLOCKS, block.type) || block.type === "about")))
      .map(({ title, ...block }) => (title && about ? { ...block, title } : block)),
  };
}
