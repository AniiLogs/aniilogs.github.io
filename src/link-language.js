// game-audit: n/a the link cards' own words; the game's names come from the content release's text
// Link cards in the reader's language. A short link (/lb/<code>, /m/<code>, /a/<slug>) may carry ?lang=<code>, one of
// the game's 13 languages as the site names them (public/explorer/localization.js); the site's share buttons add the
// sharer's language when it isn't English. A crawler then gets og:title, og:description, og:image:alt and <html lang>
// in that language, and a card picture drawn in it.
// - The cards' own words: CARD_TEXTS below by a stable id (English), translated in public/i18n/<language>/cards.json
//   ("cards.<id>"), read by the API from the site's own files. A new text: add it here and to en/cards.json (the test
//   keeps the two the same), then to every language (docs/i18n.md).
// - The game's names (bosses, Aniimo, maps, elements, Training Styles...): the site's names catalogue
//   (public/i18n/<language>/names.json, by its English), else the game's own text for the content release (a small
//   index the API cuts from data/i18n/<language>.json; src/index.js linkGameText), else the English.
// - Numbers, dates and lists by the language's own rules (Intl).
// English (no ?lang=, or an unknown one) is exactly what the cards said before languages: the same words, the same
// pictures (their hashes don't change).
export const LINK_LANGUAGES = Object.freeze({
  en: "en", "de-DE": "de", "es-ES": "es", "fr-FR": "fr", "id-ID": "id", "zh-CN": "zh-CN", "zh-TW": "zh-TW", ja: "ja",
  ko: "ko", "pt-PT": "pt", "ru-RU": "ru", "th-TH": "th", "vi-VN": "vi",
});

// ?lang= as the site writes it (any letter case); a bare language finds its one code ("de" -> de-DE, "zh" -> zh-CN,
// "pt-BR" -> pt-PT, as the site's picker does). Anything else, or none: English.
export function linkLanguage(value) {
  const asked = String(value ?? "").trim().replace(/_/gu, "-").toLowerCase();
  if (!asked || asked.length > 16) return "en";
  const codes = Object.keys(LINK_LANGUAGES);
  const exact = codes.find((code) => code.toLowerCase() === asked);
  if (exact) return exact;
  if (/^zh-(?:tw|hk|mo|hant)/u.test(asked)) return "zh-TW";
  const base = asked.split("-")[0];
  return codes.find((code) => code.toLowerCase().split("-")[0] === base) || "en";
}
export const linkLanguageOf = (url) => linkLanguage(new URL(url).searchParams.get("lang"));
// the query a link adds for its language: "" for English
export const languageQuery = (lang) => (lang && lang !== "en" ? `lang=${encodeURIComponent(lang)}` : "");

// The cards' own words, by id (public/i18n/<language>/cards.json holds them as "cards.<id>"). {name} puts a value in;
// {n, plural, one {...} other {...}} picks the form by the language's rules, "#" being the number.
export const CARD_TEXTS = Object.freeze({
  // placement links (src/placement-links.js)
  place_on: "#{place} on {ladder}",
  ladder_score: "Score",
  ladder_stars: "Stars",
  ladder_clear: "Fastest clear",
  ladder_team_dps: "Team DPS",
  ladder_avg_dps: "Avg DPS",
  ladder_break: "BREAK damage",
  ladder_heal: "Healing",
  week_of: "Week of {start} – {end}",
  boss_killed: "Boss Killed",
  both_killed: "Both Killed",
  early_exit: "Early Exit",
  timed_out: "Timed Out",
  menu_proof: "Menu proof",
  ending_time: "{ending}: {time}",
  solo: "Solo",
  duo: "Duo",
  trio: "Trio",
  solo_sentence: "Solo: one player and three bots.",
  duo_sentence: "Duo: two players and two bots.",
  trio_sentence: "Trio: three players and a bot.",
  cleared_in: "cleared in {time}",
  cleared_in_stars: "cleared in {time} with {stars} stars",
  team_dps_figure: "Team DPS {figure}",
  team_dps_figure_stars: "Team DPS {figure}, {stars} stars",
  ladder_figure: "{ladder} {figure}",
  ladder_figure_stars: "{ladder} {figure}, in a run with {stars} stars",
  score_stars: "{score} with {stars} stars",
  score_figure: "Score {score}",
  on_the_board: "on the board",
  players_sentence: "{names}: {sentence}.",
  sentence: "{text}.",
  name_ai: "{name} (AI)",
  name_mvp: "{name} (MVP)",
  player: "Player",
  ai: "AI",
  team: "Team",
  slot_left: "Left",
  slot_center: "Center",
  slot_right: "Right",
  interlink_slot: "{mode}, {slot} boss",
  interlink_boss: "Interlink boss",
  ranked_by: "ranked by {ladder}",
  open_it: "Open it on AniiLogs",
  run_unavailable: "This run isn't available",
  run_not_on_boards: "This run isn't on the AniiLogs boards.",
  run_left_boards: "It may have left the boards.",
  open_leaderboards: "Open the leaderboards",
  // Holo-Battle Sim placements
  season: "Season {n}",
  the_record: "The record",
  behind_record: "+{time} behind the record",
  sim_cleared: "{who}: cleared in {time} ({gap}).",
  sim_team: "Team: {names}.",
  style: "{style} style",
  mode_season: "{mode}, {season}",
  level: "Lv {level}",
  mvp: "MVP",
  // map pin links (src/map-links.js)
  pins_on: "{n, plural, one {# pin} other {# pins}} on {map}",
  pins_kinds_on: "{n, plural, one {# pin} other {# pins}} of {kinds} kinds on {map}",
  open_on_map: "Open them on the AniiLogs interactive map.",
  the_map: "the AniiLogs map",
  pins_on_label: "{n, plural, one {Pin on} other {Pins on}}",
  kinds_of_pin: "{kinds} kinds of pin",
  interactive_map: "Interactive map",
  open_them: "Open them on the map",
  pins_unavailable: "This pin link isn't available",
  pins_not_on_map: "These pins aren't on the AniiLogs map.",
  open_the_map: "Open the map",
  // Aniimo links (src/aniimo-links.js)
  aniilog_number: "Aniilog {number}",
  aniimo_tab: "{title} - Aniimo stats, skills and where to find it",
});

// ICU-style {n, plural, ...} and {name}: values put in; a plural's number shown as format(n)
function pluralBlock(text, start) {               // the end of the block that opens at text[start] ("{")
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    if (text[i] === "{") depth += 1;
    else if (text[i] === "}") { depth -= 1; if (depth === 0) return i; }
  }
  return -1;
}
export function renderCardText(message, values = {}, { plural = null, number = (n) => String(n) } = {}) {
  const text = String(message ?? "");
  let out = "";
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] !== "{") { out += text[i]; continue; }
    const end = pluralBlock(text, i);
    if (end < 0) { out += text.slice(i); break; }
    const inner = text.slice(i + 1, end);
    const head = inner.match(/^\s*([A-Za-z_]\w*)\s*(?:,\s*plural\s*,([^]*))?$/u);
    if (!head) { out += text.slice(i, end + 1); i = end; continue; }
    const value = values[head[1]];
    if (head[2] === undefined) { out += value === undefined || value === null ? "" : String(value); i = end; continue; }
    const forms = new Map();
    for (let k = 0; k < head[2].length;) {
      const key = head[2].slice(k).match(/^\s*(=\d+|[a-z]+)\s*\{/u);
      if (!key) break;
      const open = k + key[0].length - 1;
      const close = pluralBlock(head[2], open);
      if (close < 0) break;
      forms.set(key[1], head[2].slice(open + 1, close));
      k = close + 1;
    }
    const n = Number(value);
    const category = forms.has(`=${n}`) ? `=${n}` : plural ? plural.select(n) : n === 1 ? "one" : "other";
    const form = forms.get(category) ?? forms.get("other") ?? "";
    out += renderCardText(form.replace(/#/gu, () => number(n)), values, { plural, number });
    i = end;
  }
  return out;
}

// The game's text as the link cards look it up: by its English with its spaces made one (as the Aniimo index keeps
// it, src/aniimo-links.js), at most 400 characters
export const gameTextKey = (text) => String(text ?? "").replace(/\s+/gu, " ").trim().slice(0, 400);

// The game's own text for the link cards, cut from the content release's data/i18n/<language>.json (about 20 MB, too
// much to read per link): its "display" table (English -> the language) for the English texts wanted, keyed by
// gameTextKey. bytes: the file; wanted: the English texts. The table is found in the file's bytes and only it is
// read; a file laid out otherwise is read whole.
export function gameTextIndex(bytes, wanted) {
  // an ASCII marker's first place from `from` (Horspool: most bytes are skipped)
  const find = (marker, from = 0) => {
    const m = marker.length; const last = m - 1;
    const code = Array.from(marker, (c) => c.charCodeAt(0));
    const skip = new Uint8Array(256).fill(m);
    for (let i = 0; i < last; i += 1) skip[code[i]] = last - i;
    for (let at = from; at + last < bytes.length; at += skip[bytes[at + last]]) {
      let k = last;
      while (k >= 0 && bytes[at + k] === code[k]) k -= 1;
      if (k < 0) return at;
    }
    return -1;
  };
  let display = null;
  const start = find('"display":{');
  const end = start >= 0 ? find('},"templates":', start) : -1;
  if (start >= 0 && end > start) {
    try { display = JSON.parse(new TextDecoder().decode(bytes.subarray(start + '"display":'.length, end + 1))); } catch { display = null; }
  }
  if (!display) display = JSON.parse(new TextDecoder().decode(bytes))?.display || {};
  const index = {};
  const left = new Set();                                // wanted texts the table doesn't have word for word
  for (const english of wanted) {
    const key = gameTextKey(english);
    if (!key) continue;
    const text = Object.hasOwn(display, english) ? display[english] : Object.hasOwn(display, key) ? display[key] : null;
    if (typeof text === "string" && text) index[key] = text; else left.add(key);
  }
  if (left.size) {                                       // the rest by their English with spaces made one
    for (const [english, text] of Object.entries(display)) {
      if (typeof text !== "string" || !text || !/\s\s|[\t\n\r]|^\s|\s$/u.test(english)) continue;
      const key = gameTextKey(english);
      if (left.has(key)) { index[key] = text; left.delete(key); }
    }
  }
  return index;
}

// "A, B and C" as English cards always said it
const englishList = (names) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

// texts(env, lang): the words for one language. loadCatalogue(env, language, area) -> the catalogue's object or null;
// loadGameText(env, language) -> { english: text } (the game's own names) or null. Each kept in the isolate.
export function createLinkTexts({ loadCatalogue = async () => null, loadGameText = async () => null } = {}) {
  const english = Object.freeze({
    lang: "en", htmlLang: "en", english: true, query: "",
    t: (id, values) => renderCardText(CARD_TEXTS[id] ?? id, values, { number: (n) => Number(n).toLocaleString("en-US") }),
    name: (text) => text,
    number: (value) => Number(value).toLocaleString("en-US"),
    list: englishList,
    day: (unix) => new Date(unix * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
    upper: (text) => String(text ?? "").toUpperCase(),
  });
  // lang: a ?lang= value as asked (linkLanguage reads it)
  return async function texts(env, lang) {
    const code = linkLanguage(lang);
    if (code === "en") return english;
    const intl = LINK_LANGUAGES[code];
    const [cards, enNames, names, enCommon, common, game] = await Promise.all([
      loadCatalogue(env, code, "cards"), loadCatalogue(env, "en", "names"), loadCatalogue(env, code, "names"),
      loadCatalogue(env, "en", "common"), loadCatalogue(env, code, "common"), Promise.resolve(loadGameText(env, code)).catch(() => null),
    ]);
    // a game name's English -> its text in the language: the names catalogue, then the site's shared words ("Holo-Battle
    // Interlink", "Aniilog"); only single names and words, not sentences
    const byEnglish = new Map();
    for (const [english, local] of [[enNames, names], [enCommon, common]]) {
      for (const [id, text] of Object.entries(english || {})) if (!byEnglish.has(text) && local?.[id] && !/[{<]/u.test(text)) byEnglish.set(text, local[id]);
    }
    const plural = new Intl.PluralRules(intl);
    const numberFormat = new Intl.NumberFormat(intl);
    const number = (value) => numberFormat.format(Number(value));
    return Object.freeze({
      lang: code, htmlLang: intl, english: false, query: languageQuery(code),
      t: (id, values) => renderCardText(cards?.[`cards.${id}`] ?? CARD_TEXTS[id] ?? id, values, { plural, number }),
      name: (text) => {
        if (text === null || text === undefined || text === "") return text;
        const key = String(text);
        return byEnglish.get(key) || game?.[gameTextKey(key)] || key;
      },
      number,
      list: (items) => new Intl.ListFormat(intl, { style: "long", type: "conjunction" }).format(items.map(String)),
      day: (unix) => new Date(unix * 1000).toLocaleDateString(intl, { month: "short", day: "numeric", timeZone: "UTC" }),
      upper: (text) => String(text ?? "").toLocaleUpperCase(intl),
    });
  };
}
