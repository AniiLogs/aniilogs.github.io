// game-audit: n/a share links to board placements; the figures come from the boards (src/index.js)
// Short links to a placement on an Interlink boss board (migration 0037), or on a Holo-Battle Sim board (ladder
// "simClear": a season's trial and difficulty, fastest Victory, a row per player): https://aniilogs-api.pages.dev/<code>.
// - POST /api/links { run, ladder, player? } gives the placement's link, making it the first time (no sign-in; only a
//   run on a board gets one, and the same placement always gets the same code).
// - GET /<code>: a link-preview crawler (Discord, Reddit, X, iMessage...) gets a small page of Open Graph tags with the
//   placement as the board shows it now; a person is sent on to the boards with that run open.
// - GET /api/links/<code>.png: the 1200x630 card in those tags (src/placement-card.js), drawn once per look and kept
//   in R2 under the placement and everything the picture shows.
const CARD_WIDTH = 1200; const CARD_HEIGHT = 630;                // src/placement-card.js draws it (deps.drawCard)

// letters and digits that can't be mistaken for each other (no 0/o, 1/l/i)
const CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
const CODE_LENGTH = 5;
export const PLACEMENT_CODE = /^[23456789abcdefghjkmnpqrstuvwxyz]{5}$/u;
export const PLACEMENT_PATH = /^\/([23456789abcdefghjkmnpqrstuvwxyz]{5})\/?$/u;
// The link as handed out: /lb/<code> (the form players know from aniilogs.github.io/lb/<code>), and /lb/<name> for the
// boards: /lb or /lb/home the leaderboards, /lb/interlink, /lb/sim and /lb/egg one board each (public/short-link.js).
export const LB_PATH = /^\/lb(?:\/([^/]*))?\/?$/iu;
export const LB_BOARDS = Object.freeze({ "": "/leaderboard/", home: "/leaderboard/", interlink: "/leaderboard/?mode=interlink",
  sim: "/leaderboard/?mode=sim", egg: "/leaderboard/?mode=eggheist" });
export const PLACEMENT_CARD_PATH = /^\/api\/links\/([23456789abcdefghjkmnpqrstuvwxyz]{5})\.png$/u;
const RUN_ID = /^[A-Za-z0-9_-]{8,40}$/u;
const BOARDS_PATH = "/leaderboard/";
// The runs that have a link of their own (runLink): the board's mode, and the ladder a short link is made for
const RUN_LINKS = Object.freeze({ interlink_run: { mode: "interlink", ladder: "score" }, sim_run: { mode: "sim", ladder: "simClear" },
  eggheist_match: { mode: "eggheist", ladder: null } });
const FULL_ROWS = 25;                                    // a "View all" page (public/leaderboard/leaderboard.js)

// The ladders, as the boards name them; proof: which of a row's figures (and its run) the ladder ranks
export const PLACEMENT_LADDERS = Object.freeze({
  score: { label: "Score", proof: "score" },
  stars: { label: "Stars", proof: "score" },
  clear: { label: "Fastest clear", proof: "clear" },
  teamDps: { label: "Team DPS", proof: "teamDps" },
  dps: { label: "Avg DPS", proof: "dps", one: true, key: "avgDps" },
  break: { label: "BREAK damage", proof: "break", one: true, key: "breakValue" },
  heal: { label: "Healing", proof: "heal", one: true, key: "heal" },
  simClear: { label: "Fastest clear", proof: "sim", sim: true },
});

// A Sim run's team as the boards show it (public/leaderboard/leaderboard.js simFilled): what the Victory screen gave,
// made whole from the Training Details party when a card wasn't read; the MVP first.
export function simTeamOf(setup) {
  const team = Array.isArray(setup?.team) ? setup.team.filter((member) => member?.name) : [];
  const party = (setup?.prep?.party || []).filter((member) => member?.name && !member.swap);
  const left = team.map((member) => member.name);
  const missing = party.filter((member) => { const at = left.indexOf(member.name); if (at < 0) return true; left.splice(at, 1); return false; });
  let whole = team;
  if (missing.length && team.length + missing.length <= 4) {
    const mvp = missing.length === 1 && !team.some((member) => member.mvp);
    const read = [...(setup?.formsRead || [])];
    const formOf = (name) => { const at = read.findIndex((item) => item.name === name); return at < 0 ? undefined : read.splice(at, 1)[0].form; };
    whole = [...team, ...missing.map((member) => ({ name: member.name, form: formOf(member.name), ...(mvp ? { mvp: true } : {}) }))];
  }
  return [...whole].sort((a, b) => (b.mvp ? 1 : 0) - (a.mvp ? 1 : 0));
}

// Solo / Duo / Trio: a run that had fewer than four real players, bots filling the rest (who is a bot: src/bots.js,
// realPlayersOf). A full team gets none. It's information only: it never changes a place.
export const TEAM_TAGS = Object.freeze({ 1: "Solo", 2: "Duo", 3: "Trio" });

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/gu, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// the cards' own words in a page's text (not in an attribute): only what could start markup
const escapeText = (value) => String(value ?? "").replace(/[&<>]/gu, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const number = (value) => (value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value).toLocaleString("en-US"));
function duration(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(Number(seconds))) return null;
  const total = Math.round(Number(seconds));
  const hours = Math.floor(total / 3600); const minutes = Math.floor((total % 3600) / 60); const secs = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}` : `${minutes}:${secs}`;
}
// The words below come from tr: the link's language (src/link-language.js, createLinkTexts), English by default
// How the run ended, as the boards say it (clearText in leaderboard.js)
function resultText(entry, twoBosses, tr) {
  const time = entry.runTimeS ?? entry.clearTimeS;
  if (entry.outcome === "unconfirmed") return duration(time);
  const killed = tr.t(twoBosses ? "both_killed" : "boss_killed");
  const timedOut = tr.t("timed_out");
  const ending = entry.outcome === "ended-early" ? tr.t("early_exit") : entry.outcome === "cleared" ? killed
    : entry.outcome === "time-up" ? timedOut : entry.clearTimeS != null ? killed : time != null ? timedOut : null;
  if (!ending) return tr.t("menu_proof");
  return time == null ? ending : tr.t("ending_time", { ending, time: duration(time) });
}
// "Week of Nov 18 – Nov 25", as the boards name a week (in UTC here)
function weekText(week, tr) {
  if (!week?.start || !week?.end) return null;
  return tr.t("week_of", { start: tr.day(week.start), end: tr.day(week.end) });
}
const nameOf = (entry) => entry.discordName || entry.player || "Pathfinder";
// The tags' and their preview sentences' words (the tag itself counts real players)
const TAG_WORDS = Object.freeze({ 1: "solo", 2: "duo", 3: "trio" });
// the ladders' names
const LADDER_WORDS = Object.freeze({ score: "ladder_score", stars: "ladder_stars", clear: "ladder_clear", teamDps: "ladder_team_dps",
  dps: "ladder_avg_dps", break: "ladder_break", heal: "ladder_heal", simClear: "ladder_clear" });
// the boss's place in the week, as the boards name it
const SLOT_WORDS = Object.freeze({ Left: "slot_left", Center: "slot_center", Right: "slot_right" });
// a card in another language draws spaces where its numbers have no-break ones
const cardSpaces = (value) => (typeof value === "string" ? value.replace(/[\u00a0\u202f]/gu, " ") : value);
// The card's players: every player of the run as its viewer lists them (the run's lineup: bots marked AI, a player whose
// name the site leaves out as "Player"), highest Avg DPS first, no Avg DPS last. On a one-player ladder the placement's
// player is marked (added if the run's list doesn't name them). A run with no list: the board row's players.
const dpsOf = (entry) => (entry.avgDps == null || !Number.isFinite(Number(entry.avgDps)) ? null : Number(entry.avgDps));
const byDps = (a, b) => (dpsOf(a) === null ? (dpsOf(b) === null ? 0 : 1) : dpsOf(b) === null ? -1 : dpsOf(b) - dpsOf(a));
// tr: the link's language (numbers and the word "Player"); none: English
export function cardPlayers({ ladder, lead, members, lineup }, tr = null) {
  const figure = tr ? (value) => (value === null ? null : tr.number(value)) : number;
  const unnamed = tr ? tr.t("player") : "Player";
  const listed = Array.isArray(lineup) ? lineup.filter((entry) => entry && (entry.name || entry.aniimo || entry.unnamed)) : [];
  if (!listed.length) return [...members].sort(byDps).map((entry) => ({ name: nameOf(entry), dps: figure(dpsOf(entry)), mark: Boolean(ladder.one) }));
  const who = String(lead.player || "").toLowerCase();
  const rows = listed.map((entry) => ({ name: entry.name ? String(entry.name) : unnamed, avgDps: dpsOf(entry), ai: entry.ai === true,
    mark: Boolean(ladder.one) && Boolean(entry.name) && String(entry.name).toLowerCase() === who }));
  if (ladder.one && !rows.some((row) => row.mark)) rows.unshift({ name: nameOf(lead), avgDps: dpsOf(lead), ai: false, mark: true });
  rows.sort(byDps);
  const shown = rows.slice(0, 4);
  if (ladder.one && !shown.some((row) => row.mark)) shown[3] = rows.find((row) => row.mark);   // the placement's player always shows
  return shown.map(({ name, avgDps, ai, mark }) => ({ name, dps: figure(avgDps), ...(ai ? { ai: true } : {}), mark }));
}

// Letters in other scripts for the names on a card (scripts/build-card-script-packs.mjs): one pack per 256 code points,
// kept in R2 as card-glyphs/v1/<block>.bin, read when a name needs it and kept in the isolate. A pack that isn't there
// (yet) is asked again after 5 minutes; until then its letters are boxes, as before packs existed.
export const GLYPH_PACK_BLOCK = /^[0-9a-f]{2}00$/u;
export const glyphPackKey = (block) => `card-glyphs/v1/${block}.bin`;
// a pack's letters: code point -> [advance in 1/16 px, left, top, width, height, byte offset, pictures, placing?]; null if
// it isn't one. A pack with placing rules (Thai: scripts/build-card-script-packs.mjs) gives its letters an 8th item:
// { kinds: ["b" | "m"], mark: [[kind, class, x, y]] (as a mark), base: [[kind, anchors]] (as a letter or mark marks sit
// on), below, short: the code point of its shape over a below mark, split: { to: [code points], before: Set } }
export async function readGlyphPack(block, bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const data = new Uint8Array(await new Response(stream).arrayBuffer());
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data.length < 8 || String.fromCharCode(...data.subarray(0, 4)) !== "ACP1" || data[4] !== 1) return null;
  const count = view.getUint16(6, true);
  const start = 8 + count * 12;
  if (start > data.length) return null;
  const pictures = data.subarray(start);
  const base = parseInt(block, 16);
  const letters = new Map();
  for (let i = 0; i < count; i += 1) {
    const at = 8 + i * 12;
    const width = data[at + 6]; const height = data[at + 7]; const offset = view.getUint32(at + 8, true);
    if (offset + Math.ceil((width * height) / 2) > pictures.length) return null;
    letters.set(base + data[at], [view.getUint16(at + 2, true), view.getInt8(at + 4), view.getInt8(at + 5), width, height, offset, pictures]);
  }
  const tail = data.length >= 8 && String.fromCharCode(...data.subarray(data.length - 4)) === "ANC1" ? view.getUint32(data.length - 8, true) : -1;
  if (tail >= 0 && tail <= data.length - 8 - start) {
    const rules = JSON.parse(new TextDecoder().decode(data.subarray(data.length - 8 - tail, data.length - 8)));
    const kinds = (rules.kinds || []).map((kind) => kind.t);
    const info = (low) => {
      const glyph = letters.get(base + Number(low));
      if (!glyph) return null;
      return glyph[7] || (glyph[7] = { kinds, mark: [], base: [], below: false, short: null, split: null });
    };
    (rules.kinds || []).forEach((kind, i) => {
      for (const [low, [cls, x, y]] of Object.entries(kind.m || {})) info(low)?.mark.push([i, cls, x, y]);
      for (const [low, anchors] of Object.entries(kind.b || {})) info(low)?.base.push([i, anchors]);
    });
    for (const low of rules.below || []) { const item = info(low); if (item) item.below = true; }
    for (const [low, to] of Object.entries(rules.short || {})) { const item = info(low); if (item && letters.has(base + to)) item.short = base + to; }
    for (const [low, { to, before }] of Object.entries(rules.split || {})) {
      const item = info(low);
      if (item && to.every((l) => letters.has(base + l))) item.split = { to: to.map((l) => base + l), before: new Set(before.map((l) => base + l)) };
    }
  }
  return letters;
}
const PACK_RETRY_MS = 5 * 60 * 1000;

// The packs a card needs, read from R2 side by side and kept in the isolate (shared by every kind of link card).
// cardLetters(env, names, words?): names are drawn on the names' size (blocksFor(texts, "body")); words, a card's own
// words in another language, by the letter set each is drawn in ({ label: [...], small: [...] }). Returns { found: the
// blocks read, extra: code point -> glyph, complete: every letter of the words can be drawn (else the picture is
// drawn in English) }. blocksFor(texts, font) -> blocks; outside(texts, font) -> the code points that font can't draw.
// prepare: how the card writes a text before drawing it (cardText: dashes and quotes it has letters for)
export function createCardLetters({ blocksFor, outside = null, prepare = (text) => text }) {
  const packs = new Map();                               // block -> { at, found, letters: Promise<Map | null> }
  function pack(env, block) {
    const kept = packs.get(block);
    if (kept && (kept.found || Date.now() - kept.at < PACK_RETRY_MS)) return kept.letters;
    const entry = { at: Date.now(), found: false };
    entry.letters = (async () => {
      const object = env.EVIDENCE ? await env.EVIDENCE.get(glyphPackKey(block)) : null;
      if (!object) return null;
      const letters = await readGlyphPack(block, new Uint8Array(await new Response(object.body).arrayBuffer()));
      entry.found = Boolean(letters);
      return letters;
    })().catch((error) => { console.error("Could not read a card letter pack", error); return null; });
    packs.set(block, entry);
    return entry.letters;
  }
  return async function cardLetters(env, names, words = null) {
    const blocks = new Set(blocksFor(names.filter(Boolean), "body"));
    const sets = Object.entries(words || {}).map(([font, texts]) => [font, texts.filter((text) => typeof text === "string" && text).map(prepare)]);
    for (const [font, texts] of sets) for (const block of blocksFor(texts, font)) blocks.add(block);
    const sorted = [...blocks].sort();
    const loaded = await Promise.all(sorted.map((block) => pack(env, block)));   // read side by side
    const extra = new Map(); const found = [];
    sorted.forEach((block, i) => {
      if (!loaded[i]) return;
      found.push(block);
      for (const [cp, glyph] of loaded[i]) extra.set(cp, glyph);
    });
    let complete = true;
    if (words && outside) {
      for (const [font, texts] of sets) for (const cp of outside(texts, font)) if (!extra.has(cp)) complete = false;
    }
    return { found, extra, complete };
  };
}

// The small page a link-preview crawler is given: Open Graph and Twitter tags (a 1200x630 card when there is an image)
// and a line or two for anyone who opens it without being sent on. Shared by every short link (/lb/, /a/, /m/).
// indexable: a page meant for search results (an Aniimo's): no noindex, and its address as the canonical one.
// lang: the page's language (<html lang>), the link's (src/link-language.js).
export function linkPage(status, { title, description = "", url = null, image = null, imageAlt = "", body, tabTitle = title, indexable = false,
  lang = "en" }) {
  const meta = [
    ["name", "description", description], ["name", "theme-color", "#f5eecb"], !indexable && ["name", "robots", "noindex"],
    ["property", "og:site_name", "AniiLogs"], ["property", "og:type", "website"], ["property", "og:title", title],
    ["property", "og:description", description], url && ["property", "og:url", url],
    image && ["property", "og:image", image], image && ["property", "og:image:type", "image/png"],
    image && ["property", "og:image:width", String(CARD_WIDTH)], image && ["property", "og:image:height", String(CARD_HEIGHT)],
    image && ["property", "og:image:alt", imageAlt], ["name", "twitter:card", image ? "summary_large_image" : "summary"],
    ["name", "twitter:title", title], ["name", "twitter:description", description], image && ["name", "twitter:image", image],
  ].filter(Boolean).filter(([, , value]) => value !== "");
  const html = `<!doctype html>\n<html lang="${escapeHtml(lang)}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n`
    + `<title>${escapeHtml(tabTitle)}</title>\n`
    + (indexable && url ? `<link rel="canonical" href="${escapeHtml(url)}">\n` : "")
    + meta.map(([attr, name, value]) => `<meta ${attr}="${escapeHtml(name)}" content="${escapeHtml(value)}">`).join("\n")
    + `\n<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1215;color:#f4f4e9;font:16px/1.5 Inter,system-ui,sans-serif}`
    + `main{max-width:40rem;padding:24px 16px}a{color:#62d9b3}p,li{color:#9bb5b2}h2{font-size:1.1rem;margin:1.4em 0 .4em}`
    + `ul{padding-left:1.2em}table{border-collapse:collapse}th,td{padding:2px 12px 2px 0;text-align:left}strong{color:#f4f4e9}</style>\n</head>\n<body>\n<main>\n${body}\n</main>\n</body>\n</html>\n`;
  return new Response(html, { status, headers: {
    "content-type": "text/html; charset=utf-8",
    "cache-control": status === 200 ? "public, max-age=60" : "no-store",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    "referrer-policy": "strict-origin-when-cross-origin", "x-content-type-options": "nosniff", vary: "user-agent",
  } });
}
export const escapeLinkHtml = escapeHtml;

// Link-preview crawlers say who they are; anyone else is a person and is sent straight on.
export const LINK_CRAWLER = /bot\b|bot\/|crawler|spider|facebookexternalhit|facebot|embedly|iframely|slack|discord|telegram|whatsapp|skypeuripreview|vkshare|mastodon|bluesky|cardyb|preview/iu;
export const isLinkCrawler = (request) => LINK_CRAWLER.test(request.headers.get("user-agent") || "");

// The address links are made on: LINK_ORIGIN (the site's own domain once it is attached to this project, e.g.
// https://aniilogs.app) or, unset, the host the request came to.
export const linkOriginOf = (request, env) => (/^https:\/\/[a-z0-9.-]+$/u.test(String(env.LINK_ORIGIN || ""))
  ? String(env.LINK_ORIGIN) : new URL(request.url).origin);

// A card picture: for a year when the address names the exact look (?v=), else for five minutes
export const cardPngResponse = (body, immutable) => new Response(body, { status: 200, headers: {
  "content-type": "image/png", "cache-control": immutable ? "public, max-age=31536000, immutable" : "public, max-age=300",
  "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'",
} });

// texts(env, lang): the link's words (src/link-language.js createLinkTexts); cardLetters: createCardLetters above
export function createPlacementLinks({ boardData, copyGroupSql, json, browserWriteAllowed, readJsonBody, siteOrigin, drawCard, runPlayers = null,
  cardLetters = null, texts, simBoard = null }) {
  const letters = cardLetters || (async () => ({ found: [], extra: new Map(), complete: false }));
  // The card to draw and its letters. Its blocks go in card.packs, so the stored picture changes once a pack arrives.
  // A card in another language draws its own words when every letter of them is there (allFonts: the packs' letters on
  // every size); else the picture is the English card (the preview's text stays in the language).
  async function picture(env, found, tr) {
    const english = tr.english ? null : await texts(env, "en");
    const { card } = describe(found, tr);
    const names = [...card.players.map((player) => player.name), card.who];
    if (!tr.english) {
      // each word by the letter set the card draws it in (src/placement-card.js drawPlacementCard; a title in the
      // strictest of its sizes)
      const words = { label: [card.mode, card.listLabel, card.tag ? String(card.tag).toUpperCase() : null, card.aiLabel],
        title36: [card.boss], small: [found.sim ? null : card.slot, card.week, card.ranked, card.extra], figure: [card.figure],
        body: [card.result, ...card.players.map((player) => player.dps)] };
      const local = await letters(env, names, words);
      if (local.complete) return { card: local.found.length ? { ...card, packs: local.found } : card, extra: local.extra, allFonts: true, lang: tr.lang };
    }
    const shown = english ? describe(found, english).card : card;
    const { found: blocks, extra } = await letters(env, [...shown.players.map((player) => player.name), shown.who]);
    return { card: blocks.length ? { ...shown, packs: blocks } : shown, extra, allFonts: false, lang: "en" };
  }
  // the run a link was made for, and every copy of it (one Interlink run sent by each of its players); a Sim run (sim)
  // is one player's and has no copies
  async function runOf(env, submissionId, sim = false) {
    if (sim) {
      const run = await env.DB.prepare(
        "SELECT submission_id AS id, kind, status, cycle, trial, difficulty FROM leaderboard_submissions WHERE submission_id = ?",
      ).bind(submissionId).first();
      if (!run || run.status !== "visible" || run.kind !== "sim_run" || !run.trial) return null;
      return { ...run, copies: new Set([run.id]) };
    }
    const run = await env.DB.prepare(
      `SELECT s.submission_id AS id, s.cycle, s.boss_id AS bossId, s.kind, s.status, ${copyGroupSql("s")} AS grp
       FROM leaderboard_submissions s WHERE s.submission_id = ?`,
    ).bind(submissionId).first();
    if (!run || run.status !== "visible" || !["interlink_run", "interlink_best"].includes(run.kind) || !run.cycle || !run.bossId) return null;
    const { results } = await env.DB.prepare(
      `SELECT s.submission_id AS id FROM leaderboard_submissions s WHERE ${copyGroupSql("s")} = ? LIMIT 50`,
    ).bind(run.grp).all();
    return { ...run, copies: new Set([run.id, ...(results || []).map((row) => row.id)]) };
  }

  // The placement as the board shows it now: the board everyone sees first (every server, linked players), ranked by
  // the ladder, team ladders by team rows. Null when the run isn't on it (any more).
  async function placement(env, link) {
    const ladder = PLACEMENT_LADDERS[link.ladder];
    if (!ladder || !RUN_ID.test(String(link.submissionId))) return null;
    const run = await runOf(env, link.submissionId, Boolean(ladder.sim));
    if (!run) return null;
    if (ladder.sim) {
      // the run's board (its season, trial and difficulty) as the boards list it; null when the run isn't its player's row
      const board = simBoard ? await simBoard(env, run) : null;
      const lead = board?.entries.find((entry) => entry.submissionId === run.id);
      if (!lead) return null;
      const index = board.entries.indexOf(lead);
      return { ladder, ladderId: link.ladder, run, sim: true, lead, members: [lead], record: board.entries[0]?.clearTimeS ?? null,
        place: lead.rank, offset: Math.max(0, Math.floor(index / FULL_ROWS) * FULL_ROWS), proofId: run.id };
    }
    const params = new URLSearchParams({ cycle: String(run.cycle), boss: String(run.bossId), ladder: link.ladder });
    if (!ladder.one) params.set("rows", "teams");
    const data = await boardData(env, params);
    const boss = data?.bosses?.find((item) => String(item.id) === String(run.bossId));
    if (!boss) return null;
    const onRun = boss.entries.filter((entry) => run.copies.has(entry.proofIds?.[ladder.proof]));
    let lead; let members;
    if (ladder.one) {
      lead = onRun.find((entry) => String(entry.player || "").toLowerCase() === link.player);
      members = lead ? [lead] : [];
    } else {
      // copies read differently can be two team rows: the one with the asked copy, else the higher one
      const team = (onRun.find((entry) => entry.proofIds?.[ladder.proof] === link.submissionId) || onRun[0])?.team;
      members = team === undefined ? [] : boss.entries.filter((entry) => entry.team === team);
      lead = members[0];
    }
    if (!lead) return null;
    const listed = (data.cycle?.bosses || []).find((item) => String(item.id) === String(boss.id));
    const bossNames = listed?.second?.name ? [listed.name || boss.name, listed.second.name] : [boss.name];
    const bossName = bossNames.join(" + ");
    // where the row is on "View all" (25 a page: team rows on team ladders, players on the others)
    const index = ladder.one ? boss.entries.indexOf(lead) : lead.team - 1;
    const proofId = lead.proofIds?.[ladder.proof] || link.submissionId;
    // every player of the run, as its viewer lists them (bots too): not only the board row's credited players
    const lineup = runPlayers ? await runPlayers(env, proofId) : null;
    return { ladder, ladderId: link.ladder, run, boss, bossName, bossNames, twoBosses: Boolean(listed?.second), week: data.cycle, lead, members, lineup,
      place: lead.rank, offset: Math.max(0, Math.floor(index / FULL_ROWS) * FULL_ROWS), proofId };
  }

  // A Sim placement's card and preview: the time, how far from the record, the board, the player and the team
  function describeSim(found, tr) {
    const { lead, place, record } = found;
    const figure = duration(lead.clearTimeS) || "–";
    const gap = place === 1 || record == null || !(lead.clearTimeS > record) ? tr.t("the_record")
      : tr.t("behind_record", { time: duration(lead.clearTimeS - record) });
    const mode = tr.name("Holo-Battle Sim");
    const board = [tr.name(lead.trialName || lead.trial), tr.name(lead.difficulty)].filter(Boolean).join(" - ") || mode;
    const season = lead.cycle != null ? tr.t("season", { n: lead.cycle }) : null;
    const who = nameOf(lead);
    const setup = lead.extra?.setup || {};
    const team = simTeamOf(setup).slice(0, 4);
    const style = tr.name(setup.style || setup.prep?.style || null);
    const title = [tr.t("place_on", { place, ladder: board }), season].filter(Boolean).join(" · ");
    const teamText = team.length ? ` ${tr.t("sim_team", { names: tr.list(team.map((member) => (member.mvp ? tr.t("name_mvp", { name: member.name }) : member.name))) })}` : "";
    // English says the gap in lower case ("the record"); other languages as written
    const description = `${tr.t("sim_cleared", { who, time: figure, gap: tr.english ? gap.toLowerCase() : gap })}${teamText}`
      + `${style ? ` ${tr.t("sentence", { text: tr.t("style", { style }) })}` : ""} ${tr.t("sentence", { text: season ? tr.t("mode_season", { mode, season }) : mode })}`;
    const card = { mode: tr.english ? "HOLO-BATTLE SIM" : tr.upper(mode), listLabel: tr.upper(tr.t("team")), place, ladder: tr.t("ladder_clear"),
      figure, boss: board, slot: who, who, week: season, stars: null, result: gap, extra: style ? tr.t("style", { style }) : null, tag: null,
      players: team.map((member) => ({ name: member.name, dps: member.mvp ? tr.t("mvp") : member.level ? tr.t("level", { level: member.level }) : null, mark: false })) };
    return { title, description, card: tr.english ? card : localCard(card, tr) };
  }

  // What the card and the preview say, in the link's language (tr)
  function describe(found, tr) {
    if (found.sim) return describeSim(found, tr);
    const { ladder, ladderId, lead, members } = found;
    const realPlayers = members.map((entry) => entry.realPlayers).find(Boolean) || null;
    const tagWord = TAG_WORDS[realPlayers] || null;
    const tag = tagWord ? tr.t(tagWord) : null;
    const stars = Number.isFinite(Number(lead.stars)) && lead.stars !== null ? Number(lead.stars) : null;
    const figureOf = (value) => (value === null || value === undefined || !Number.isFinite(Number(value)) ? null : tr.number(value));
    const label = tr.t(LADDER_WORDS[ladderId]);
    const score = figureOf(lead.score);
    const withStars = (plain, starred, values) => tr.t(stars !== null ? starred : plain, { ...values, stars: String(stars) });
    let figure; let extra; let sentence;
    if (ladderId === "clear") {
      figure = duration(lead.clearTimeS); extra = score ? tr.t("score_figure", { score }) : null;
      sentence = withStars("cleared_in", "cleared_in_stars", { time: String(figure) });
    } else if (ladderId === "teamDps") {
      figure = figureOf(lead.teamDps); extra = score ? tr.t("score_figure", { score }) : null;
      sentence = withStars("team_dps_figure", "team_dps_figure_stars", { figure: String(figure) });
    } else if (ladder.one) {
      figure = figureOf(lead[ladder.key]); extra = score ? tr.t("score_figure", { score }) : null;
      sentence = withStars("ladder_figure", "ladder_figure_stars", { ladder: label, figure: String(figure) });
    } else {
      figure = score; extra = figureOf(lead.teamDps) ? tr.t("team_dps_figure", { figure: figureOf(lead.teamDps) }) : null;
      sentence = stars !== null ? tr.t("score_stars", { score: String(score), stars: String(stars) }) : String(score);
    }
    const players = cardPlayers(found, tr);
    const week = weekText(found.week, tr);
    const slot = found.boss.slot ? (SLOT_WORDS[found.boss.slot] ? tr.t(SLOT_WORDS[found.boss.slot]) : found.boss.slot) : null;
    const result = resultText(lead, found.twoBosses, tr);
    const bossName = tr.english ? found.bossName : (found.bossNames || [found.bossName]).map((name) => tr.name(name)).join(" + ");
    const mode = tr.name("Holo-Battle Interlink");
    const title = [tr.t("place_on", { place: found.place, ladder: label }), bossName, week].filter(Boolean).join(" · ");
    const names = tr.list(players.map((player) => (player.ai ? tr.t("name_ai", { name: player.name }) : player.name)));
    const description = [tr.t("players_sentence", { names, sentence: sentence || figure || tr.t("on_the_board") }),
      tagWord ? tr.t(`${tagWord}_sentence`) : null, result ? tr.t("sentence", { text: result }) : null, extra ? tr.t("sentence", { text: extra }) : null,
      tr.t("sentence", { text: slot ? tr.t("interlink_slot", { mode, slot }) : mode })].filter(Boolean).join(" ");
    // twoBosses: since 21 Nov a two-boss title is drawn in full (smaller); being part of the card's hash (cardKey), it
    // makes the cards kept with the cut title be drawn again. Single-boss cards keep their hash and their kept picture.
    const card = { place: found.place, ladder: label, figure: figure || "–", boss: bossName, slot, week, stars,
      result, extra, tag, players, ...(found.twoBosses ? { twoBosses: true } : {}) };
    return { title, description, card: tr.english ? card : localCard({ ...card, mode: tr.upper(mode), listLabel: tr.upper(tr.t("ladder_avg_dps")) }, tr) };
  }
  // A card in another language: its words that English cards leave to the drawing ("ranked by", the AI pill), its
  // language (so its picture is kept apart), and plain spaces in its numbers
  function localCard(card, tr) {
    return { ...card, figure: cardSpaces(card.figure), extra: cardSpaces(card.extra), result: cardSpaces(card.result),
      players: card.players.map((player) => ({ ...player, dps: cardSpaces(player.dps) })),
      ranked: tr.t("ranked_by", { ladder: card.ladder }), aiLabel: tr.upper(tr.t("ai")), lang: tr.lang };
  }

  async function cardKey(code, card) {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(card))));
    const hash = [...digest.slice(0, 8)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    return { hash, key: `placement-cards/${code}/${card.place}-${hash}.png` };
  }

  async function linkOf(env, code) {
    if (!PLACEMENT_CODE.test(String(code))) return null;
    return env.DB.prepare("SELECT code, submission_id AS submissionId, ladder, player FROM placement_links WHERE code = ?").bind(code).first();
  }

  function boardsUrl(env, found, code) {
    if (found.sim) {
      const params = new URLSearchParams({ mode: "sim", kind: "sim_run" });
      if (found.run.cycle != null) params.set("cycle", String(found.run.cycle));
      params.set("trial", String(found.run.trial));
      if (found.run.difficulty) params.set("difficulty", String(found.run.difficulty));
      if (found.offset) params.set("offset", String(found.offset));
      params.set("run", found.proofId);
      params.set("link", code);
      return `${siteOrigin(env)}${BOARDS_PATH}?${params}`;
    }
    const params = new URLSearchParams({ mode: "interlink", kind: "interlink_boss", week: String(found.run.cycle), boss: String(found.boss.id), ladder: found.ladderId });
    if (!found.ladder.one) params.set("rows", "teams");
    if (found.offset) params.set("offset", String(found.offset));
    params.set("run", found.proofId);
    params.set("link", code);
    return `${siteOrigin(env)}${BOARDS_PATH}?${params}`;
  }

  const page = linkPage;
  function unavailable(env, tr) {
    const boards = `${siteOrigin(env)}${BOARDS_PATH}`;
    return page(404, { title: `${tr.t("run_unavailable")} · AniiLogs`, description: tr.t("run_not_on_boards"), lang: tr.htmlLang,
      body: `<h1>${escapeText(tr.t("run_unavailable"))}</h1>\n<p>${escapeText(tr.t("run_left_boards"))}</p>\n<p><a href="${escapeHtml(boards)}">${escapeText(tr.t("open_leaderboards"))}</a></p>` });
  }

  // a crawler gets the preview; a person goes straight to the run on the boards
  const CRAWLER = LINK_CRAWLER;
  const linkOrigin = linkOriginOf;
  // the link's language: ?lang= (src/link-language.js)
  const textsOf = (request, env) => texts(env, new URL(request.url).searchParams.get("lang"));

  async function open(request, env, code) {
    const link = await linkOf(env, code);
    const found = link ? await placement(env, link) : null;
    if (!found) return unavailable(env, await textsOf(request, env));
    const target = boardsUrl(env, found, link.code);
    if (!CRAWLER.test(request.headers.get("user-agent") || "")) {
      return new Response(null, { status: 302, headers: { location: target, "cache-control": "no-store", vary: "user-agent" } });
    }
    const tr = await textsOf(request, env);
    const origin = new URL(request.url).origin;
    const { title, description } = describe(found, tr);
    const { card, lang } = await picture(env, found, tr);
    const { hash } = await cardKey(link.code, card);
    // a picture in another language says which, so the card's address draws it in that language
    const image = `${origin}/api/links/${link.code}.png?p=${found.place}&v=${hash}${lang !== "en" ? `&lang=${lang}` : ""}`;
    return page(200, { title, tabTitle: `${title} · AniiLogs`, description, url: `${linkOrigin(request, env)}/lb/${link.code}${tr.query ? `?${tr.query}` : ""}`,
      image, imageAlt: `${title}: ${description}`, lang: tr.htmlLang,
      body: `<h1>${escapeHtml(title)}</h1>\n<p>${escapeHtml(description)}</p>\n<p><a href="${escapeHtml(target)}">${escapeText(tr.t("open_it"))}</a></p>` });
  }

  const pngResponse = cardPngResponse;

  // The card: kept in R2 under the link, the place and a hash of everything it shows, so the same look is drawn once
  // and a new place (or a changed name or figure) draws a new one. ?p=&v= (from the preview's tags) finds a kept one
  // without reading the board; ?lang= draws it in that language.
  async function cardImage(request, env, code) {
    const link = await linkOf(env, code);
    if (!link) return json({ error: "Not found" }, 404);
    const params = new URL(request.url).searchParams;
    const asked = /^\d{1,6}$/u.test(params.get("p") || "") && /^[0-9a-f]{16}$/u.test(params.get("v") || "")
      ? `placement-cards/${link.code}/${params.get("p")}-${params.get("v")}.png` : null;
    const store = env.EVIDENCE || null;
    if (asked && store) {
      const kept = await store.get(asked);
      if (kept) return pngResponse(kept.body, true);
    }
    const found = await placement(env, link);
    if (!found) return json({ error: "This run isn't available." }, 404);
    const { card, extra, allFonts } = await picture(env, found, await textsOf(request, env));
    const { key } = await cardKey(link.code, card);
    if (store && key !== asked) {
      const kept = await store.get(key);
      if (kept) return pngResponse(kept.body, false);
    }
    const png = await drawCard(card, extra, allFonts);
    if (store) {
      const put = store.put(key, png, { httpMetadata: { contentType: "image/png" } });
      if (env.waitUntil) env.waitUntil(put.catch((error) => console.error("Could not keep a placement card", error)));
      else await put;
    }
    return pngResponse(png, key === asked);
  }

  function newCode() {
    const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
    return [...bytes].map((byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
  }

  // POST /api/links { run, ladder, player? }: the placement's link. The same placement (any copy of the run) gives the
  // code it already has; a new one is only made for a run on the board, so there can't be more links than board rows.
  async function create(request, env) {
    if (!browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
    let body;
    try {
      body = await readJsonBody(request, 1024);
    } catch (error) {
      return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
    }
    const ladderId = String(body?.ladder || "");
    const ladder = PLACEMENT_LADDERS[ladderId];
    const submissionId = String(body?.run || "");
    const player = ladder?.one ? String(body?.player || "").trim().toLowerCase().slice(0, 40) : "";
    if (!ladder || !RUN_ID.test(submissionId) || (ladder.one && !player)) {
      return json({ error: "Send run (a board run's id), ladder and, on a one-player ladder, player." }, 400);
    }
    const run = await runOf(env, submissionId, Boolean(ladder.sim));
    if (!run) return json({ error: "This run isn't on a board." }, 404);
    const code = await keptCode(env, run, ladderId, player)
      || (await placement(env, { submissionId, ladder: ladderId, player }) ? await makeCode(env, submissionId, ladderId, player) : "");
    if (code === "") return json({ error: "This run isn't on a board." }, 404);
    if (!code) return json({ error: "Links are unavailable right now." }, 503);
    return json({ code, url: `${linkOrigin(request, env)}/lb/${code}` });
  }

  // the code a placement already has (asked for through any copy of the run)
  async function keptCode(env, run, ladderId, player) {
    const copies = [...run.copies].slice(0, 50);
    const existing = await env.DB.prepare(
      `SELECT code FROM placement_links WHERE ladder = ? AND player = ? AND submission_id IN (${copies.map(() => "?").join(", ")})
       ORDER BY created_at ASC, code ASC LIMIT 1`,
    ).bind(ladderId, player, ...copies).first();
    return existing?.code || null;
  }

  // a new code for a placement that has none (the caller looked); null when it can't be stored
  async function makeCode(env, submissionId, ladderId, player) {
    const now = Math.floor(Date.now() / 1000);
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const code = newCode();
      try {
        await env.DB.prepare("INSERT OR IGNORE INTO placement_links (code, submission_id, ladder, player, created_at) VALUES (?, ?, ?, ?, ?)")
          .bind(code, submissionId, ladderId, player, now).run();
      } catch (error) {
        console.error("Could not store a placement link", error);
        return null;
      }
      // ours, or the one a call at the same moment made for this placement; none: the code was taken, try another
      const stored = await env.DB.prepare("SELECT code FROM placement_links WHERE submission_id = ? AND ladder = ? AND player = ?")
        .bind(submissionId, ladderId, player).first();
      if (stored) return stored.code;
    }
    return null;
  }

  // The link to one run, for its sender's app (the send's answer, ?link=1): its place's short link while it is the run
  // a board shows (Score for Interlink, Fastest clear for a Holo-Battle Sim run), else the boards with the run open,
  // /leaderboard/?run=<id>. Null while the run isn't there for other people (hidden, held, waiting for its clip), and
  // for records that aren't runs.
  async function runLink(request, env, submissionId) {
    const row = await env.DB.prepare("SELECT kind, status FROM leaderboard_submissions WHERE submission_id = ?").bind(submissionId).first();
    if (!row || row.status !== "visible" || !Object.hasOwn(RUN_LINKS, row.kind)) return null;
    const { mode, ladder } = RUN_LINKS[row.kind];
    if (ladder) {
      try {
        const found = await placement(env, { submissionId, ladder, player: "" });
        const code = found && (await keptCode(env, found.run, ladder, "") || await makeCode(env, submissionId, ladder, ""));
        if (code) return `${linkOrigin(request, env)}/lb/${code}`;
      } catch (error) {
        console.error("A run's short link failed; its own link is given", error);
      }
    }
    return `${siteOrigin(env) || linkOrigin(request, env)}${BOARDS_PATH}?${new URLSearchParams({ mode, run: submissionId })}`;
  }

  return { create, open, cardImage, runLink };
}
