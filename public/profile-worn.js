// game-audit: 4238634 2026-12-26 show_title_data, player_head_frame_data, player_badge_data, sys_config_data (SHOW_TITLES_REVERT_LANGUAGES); code: ShowTitleUtils, ClientTextUtils.concatByLanguage, BadgeUtils
// What the player's character wears in the game, on their profile: the title under the name, the avatar frame around the
// picture and the shown badges with their tier. The API sends the game's ids (overview.worn); their names in the 13
// languages come from data/profile_worn.json, their pictures from assets/profile/worn/. An id that file doesn't have
// yet (the game was updated) isn't shown. Loaded before profile.js, whose names it uses once a profile is there.

const ProfileWorn = (() => {
  // The game puts a title's second half first in these languages, and joins the halves with a space but in these
  const SECOND_HALF_FIRST = new Set(["es-ES", "fr-FR", "id-ID", "pt-PT", "th-TH", "vi-VN"]);
  const BETWEEN_HALVES = { "th-TH": "\u200b", ja: "", "zh-CN": "", "zh-TW": "" };
  const FIRST_HALF = 1;
  const SECOND_HALF = 2;
  // the game has no word for the fourth; its code calls it rainbow
  const TIERS = Object.freeze({ 1: "Bronze badge", 2: "Silver badge", 3: "Gold badge", 4: "Rainbow badge" });

  // a name in that language, English without it; some have a form for a male and one for a female character
  function nameIn(data, names, locale, gender = "") {
    const name = names?.[Math.max(0, data.languages.indexOf(locale))];
    return Array.isArray(name) ? name[gender === "female" ? 1 : 0] : name || "";
  }
  // Half a title says something else than the whole: with an id the list doesn't have, there is none
  function title(data, worn, locale) {
    const parts = (worn?.titles || []).map((id) => data?.titles?.[id]);
    if (!parts.length || parts.some((part) => !part)) return "";
    if (parts.length === 2 && parts[0][0] === SECOND_HALF && parts[1][0] === FIRST_HALF) parts.reverse();
    const words = parts.map(([, names]) => nameIn(data, names, locale, worn.gender));
    if (SECOND_HALF_FIRST.has(locale)) words.reverse();
    return words.filter(Boolean).join(BETWEEN_HALVES[locale] ?? " ");
  }
  function frame(data, worn, locale) {
    const names = data?.frames?.[worn?.headFrame];
    return names ? { id: worn.headFrame, name: nameIn(data, names, locale) } : null;
  }
  // to pick one from: all but those no player has been seen with, and for which the game's files give no way to get them
  const NOT_SEEN = Object.freeze([39, 44, 45, 46]);
  const frames = (data, locale) => Object.keys(data?.frames || {}).map(Number).filter((id) => !NOT_SEEN.includes(id)).sort((a, b) => b - a).map((id) => frame(data, { headFrame: id }, locale));
  // the four that move in the game (isDynamic in player_head_frame_data)
  const MOVING = Object.freeze([18, 19, 27, 49]);
  // the game's avatars or profile cards (data/profile_looks.json), in the game's own order
  const looks = (data, kind, locale) => Object.entries(data?.[kind] || {}).map(([id, names]) => ({ id: Number(id), name: nameIn(data, names, locale) }));
  function badges(data, worn, locale) {
    return (worn?.shownBadges || []).filter((id) => data?.badges?.[id])
      .map((id) => ({ id, tier: data.badges[id][0], name: nameIn(data, data.badges[id][1], locale) }));
  }
  return { TIERS, MOVING, title, frame, frames, badges, looks };
})();
if (typeof module !== "undefined") module.exports = ProfileWorn;

const wornPicture = (kind, id) => contentFile(`assets/profile/worn/${kind}-${id}.webp`);
// A frame that moves has two more: -moving.avif, its loop made from the game's own parts (AVIF: a quarter of an animated
// WebP, with soft edges), and -still.webp, the loop's first moment (it stands exactly where the loop does, the game's own small
// picture doesn't). Who asked their device for less motion gets the still one, and so does a browser without moving AVIF.
const lessMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const frameLoop = (id) => contentFile(`assets/profile/worn/frame-${id}-moving.avif`);
const frameMoves = (id) => ProfileWorn.MOVING.includes(id) && !lessMotion();
const pictureLoaded = (source) => new Promise((resolve) => {
  const picture = new Image();
  picture.addEventListener("load", () => resolve(source), { once: true });
  picture.addEventListener("error", () => resolve(""), { once: true });
  picture.src = source;
});

let wornAsked = 0;
async function drawWorn({ worn }) {
  const asked = ++wornAsked;
  const data = worn ? await loadContentData("profile_worn.json") : null;
  if (asked !== wornAsked) return;                 // another profile was opened meanwhile
  const locale = window.AniipediaI18n?.locale || "en";
  const title = pagePart("title");
  title.textContent = ProfileWorn.title(data, worn, locale);
  title.hidden = !title.textContent;
  const list = ProfileWorn.badges(data, worn, locale).map(({ id, tier, name }) => {
    const item = element("li");
    item.dataset.tier = tier;
    const picture = element("img");
    picture.alt = "";
    picture.src = wornPicture("badge", id);
    picture.addEventListener("error", () => picture.remove(), { once: true });      // the name says it too
    const words = element("strong", "", name);
    words.dataset.i18nSkip = "";
    item.append(picture, words, element("small", "", ProfileWorn.TIERS[tier] || ""));
    return item;
  });
  pagePart("badges").querySelector("ul").replaceChildren(...list);
  pagePart("badges").hidden = !list.length;
  fixedCame();                                    // profile-tabs.js
}

// Around the picture once it is here: the frame picked for the page, "none", or else the one worn in the game. The
// picture itself is drawn anew by drawPicture (profile-page.js)
let frameDrawn = 0;
async function drawFrame(picked) {
  const id = picked === "none" ? 0 : Number(picked) || overviewSeen().worn?.headFrame || 0;
  if (id === frameDrawn) return;
  frameDrawn = id;
  const holder = pagePart("picture");
  const data = id ? await loadContentData("profile_worn.json") : null;
  if (id !== frameDrawn) return;
  const frame = ProfileWorn.frame(data, { headFrame: id }, window.AniipediaI18n?.locale || "en");
  if (!frame) { holder.classList.remove("has-frame"); holder.removeAttribute("title"); return; }
  const show = (source) => {
    if (!source || id !== frameDrawn) return;
    holder.style.setProperty("--pp-frame", `url("${source}")`);
    holder.classList.add("has-frame");
    holder.title = frame.name;
  };
  const moves = ProfileWorn.MOVING.includes(id);
  show((moves && await pictureLoaded(wornPicture("frame", `${id}-still`))) || await pictureLoaded(wornPicture("frame", id)));
  if (frameMoves(id) && id === frameDrawn) show(await pictureLoaded(frameLoop(id)));
}
