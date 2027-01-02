// game-audit: unaudited release-data policies (build 3535596), Interlink and Holo-Battle Sim leaderboard rules from the game tables
import { KEPT, withReadCache } from "./read-cache.js";
import { ALOGS_TICKS } from "./alogs-ticks.js";
import { commentsApi, commentsPath } from "./comments.js";
import { KEEP_PAGE, cleanProfilePage, keptPage, layoutOfPage, pageForVisitor, pageWithoutWords, pageWithPhotos, placedPhotos, shownPhotos, storedProfilePage, withoutHiddenFacts, wordsOfPage } from "./profile-page.js";
import { cleanWorn, statsWithoutWorn, wornForProfile } from "./profile-worn.js";
import { keepNumbers, numbersGrowth } from "./profile-history.js";
import { profileReportsApi } from "./profile-reports.js";
import { LINK_STANDS, playerLinksApi } from "./player-links.js";
import { CARD_ATLAS, CARD_ATLAS_BYTES, CARD_FONTS } from "./card-glyphs.js";
import { cardText, decodePng, drawAniimoCard, drawMapCard, drawPlacementCard, lettersOutside, MAP_BASE_SCALE, MAP_CARD_BOX, packBlocksFor } from "./placement-card.js";
import { createLinkTexts, gameTextIndex, LINK_LANGUAGES } from "./link-language.js";
import { INTERLINK_WEEK_ADVICE } from "./interlink-week-advice.js";
import { INTERLINK_WEEK_BUFFS } from "./interlink-week-buffs.js";
import { withoutArena } from "./arena-effects.js";
import { BEST_POINTS, combinedPoints, damageCaused, MIDDLE_WEIGHT, seasonPoints } from "./interlink-rating.js";
import { supportShares } from "./support-share.js";
import { fightKey, fightMenu, fightsOf, fightSql, secondOf } from "./interlink-fights.js";
import { EXCLUDED_FIGHTS } from "./interlink-excluded-fights.js";
import { INTERLINK_BUFF_NAMES, INTERLINK_BUFF_TEXT, INTERLINK_BUFF_TEXT_BY_ID } from "./interlink-buff-text.js";
import { withMessageCode } from "./messages.js";
import { searchParts } from "./multi-search.js";
// A buff whose name another buff has today (Resurgence: 109 up to week 3005, 113 after it): its id, by the stored id or,
// for a run stored without one, by its week; null for every other buff
function interlinkSharedNameId(buff, cycle) {
  const id = buff?.id === undefined || buff?.id === null ? "" : String(buff.id);
  if (id) return INTERLINK_BUFF_TEXT_BY_ID[id] ? id : null;
  return interlinkBuffName(buff) === "Resurgence" && Number(cycle) < 4000 ? "109" : null;
}
// A shown Interlink buff's full text, and its id when its name alone doesn't say which buff it is
function interlinkBuffFacts(buff, cycle) {
  const id = interlinkSharedNameId(buff, cycle);
  const desc = id ? INTERLINK_BUFF_TEXT_BY_ID[id] : interlinkBuffText(interlinkBuffName(buff), buff.level);
  return { ...(id ? { id } : {}), ...(desc ? { desc } : {}) };
}
// A stored Interlink buff's name: the current name of the id the app matched, else the name it sent
function interlinkBuffName(buff) {
  const id = buff?.id === undefined || buff?.id === null ? "" : String(buff.id);
  return INTERLINK_BUFF_NAMES[id] || String(buff?.name || "");
}
// A buff's full description (the owner, 29 Nov: on hover). A picked buff's text is its level's; a name the app read as
// "A or B" (it couldn't tell them apart) gets both texts.
function interlinkBuffText(name, level = null) {
  const one = (part) => {
    const text = INTERLINK_BUFF_TEXT[part.trim()];
    if (typeof text === "string") return text;
    if (text && typeof text === "object") return text[String(level)] || text["1"] || null;
    return null;
  };
  const parts = String(name || "").split(/ or /u).map((part) => [part.trim(), one(part)]).filter(([, text]) => text);
  if (!parts.length) return null;
  return parts.length === 1 ? parts[0][1] : parts.map(([part, text]) => `${part}: ${text}`).join("\n");
}
// What the game's boss screen says about this week and the known weeks to come (interlink-week-advice.js), each buff with
// its full text; null when the week shown is over
function interlinkAdvice(list, cycle, now = Date.now() / 1000) {
  if (!cycle || cycle.end < now) return null;
  const weeks = Object.fromEntries(list.filter((week) => week.end >= now && INTERLINK_WEEK_ADVICE[week.id])
    .map((week) => [week.id, INTERLINK_WEEK_ADVICE[week.id]]));
  if (!Object.keys(weeks).length) return null;
  const names = new Set(Object.values(weeks).flatMap((week) => [...week.offers, ...week.assists]));
  return { weeks, buffs: Object.fromEntries([...names].map((name) => [name, interlinkBuffText(name) || ""])) };
}
// A boss's fixed buffs in an Interlink week (INTERLINK_WEEK_BUFFS: its effect and arena mechanic), each with its full
// text; slot: the boss's place in the week (0 left, 1 center, 2 right). A week without one of them leaves it out; null
// when the week has neither.
function interlinkWeekBuffs(cycleId, slot) {
  const fixed = Number.isInteger(slot) && slot >= 0 ? INTERLINK_WEEK_BUFFS[String(cycleId)]?.[slot] : null;
  const kinds = Object.entries(fixed || {}).filter(([, buff]) => buff?.name);
  if (!kinds.length) return null;
  return Object.fromEntries(kinds.map(([kind, buff]) => [kind, { ...buff, ...(interlinkBuffText(buff.name) ? { desc: interlinkBuffText(buff.name) } : {}) }]));
}
import { botName, botSql, botsOf, cardSeats, lineupBySeat, lineupSeats, nameSkeleton, NEAR_FLOOR, partyBySeat, realPlayersOf, seatKey, seatNameSimilarity, slotIsBot, withSeatCp } from "./bots.js";
import { cardPngResponse, createCardLetters, createPlacementLinks, escapeLinkHtml, GLYPH_PACK_BLOCK, glyphPackKey, isLinkCrawler, LB_BOARDS, LB_PATH, linkOriginOf, linkPage, PLACEMENT_CARD_PATH, PLACEMENT_CODE, PLACEMENT_PATH, readGlyphPack } from "./placement-links.js";
import { ANIIMO_CARD_PATH, ANIIMO_INDEX_VERSION, ANIIMO_PATH, aniimoLinkIndex, createAniimoLinks } from "./aniimo-links.js";
import { createMapLinks, MAP_LINK_API_PATH, MAP_LINK_PATH } from "./map-links.js";
import { createOutings, OUTINGS_PICTURE_PATH } from "./outings.js";
import { bossRecords, copyAgreement, eggCheckLimits, eggFigureOf, eggOutliers, eggStandingChecks, fightLogChecks, interlinkCards, interlinkCheckLimits, interlinkVerdict, limitPreview, outliersOf, RETIRED_RULES, screenCheckLimits, screenChecks, staffReasons } from "./run-checks.js";
import { fightStats, parseFightCsv } from "./fight-log.js";
import { feedbackThreads } from "./feedback-threads.js";
import { WAITING, discord, reviewConfig, reviewInteraction, syncReviews } from "./review-post.js";
import { SIM_BOSS_NAMES } from "./sim-bosses.js";
import { ENDING_READER_VERSION, gizmosWithRow, headNames, mergedGizmos, MAINS_READER_VERSION, packArts, PICTURE_READER_VERSION, pictureReader, unpackArts } from "./picture-reader.js";
import { RUN_FACTS, pageOfRun, runTotals, viewerClock } from "./run-totals.js";
import { sanitizeStages, simLevelFlags, simLevels, simLevelsLogLine, simRoute } from "./sim-levels.js";
const DISCORD_API = "https://discord.com/api/v10";
const SESSION_COOKIE = "__Host-aniilogs_session";
const OAUTH_COOKIE = "__Host-aniilogs_oauth";
const DEV_PREVIEW_TICKET_SECONDS = 60;
const DEV_PREVIEW_COOKIE_SECONDS = 15 * 60;
const OAUTH_LIFETIME_SECONDS = 10 * 60;
const AUTH_HANDOFF_LIFETIME_SECONDS = 5 * 60;
const SESSION_LIFETIME_SECONDS = 30 * 24 * 60 * 60;
const SHARE_LIFETIME_SECONDS = 3 * 60 * 60;
const SHARE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
// (a player who ticked everything needs some 700 KB; a D1 row holds 2 MB)
// One tick takes about 165 characters (its id in the list and again in the change log), and there are some 7,000 to make.
// The tables take 1,900,000 characters (migrations/0056), D1 two million bytes.
const MAX_PROGRESS_BYTES = 1536 * 1024;
const CONTENT_RELEASE = "3535596";
const ASSET_FALLBACK_RELEASE = "3509129";
const CONTENT_PATH_PREFIX = `/api/content/releases/${CONTENT_RELEASE}/`;
const RELEASE_PATCH_KEY = `releases/${CONTENT_RELEASE}/data/release_patch.json.gz`;
const PUBLIC_RELEASE_DATA = new Set([
  "aniilog_data.json",
  "aniilog_media.json",
  "aniimo_art.json", // the cut-out pictures' sizes and the films' bounds (public/explorer/aniilog-parts.js)
  "aniimo_moves.json", // the cards' small films (assets/aniimo-moves) and where they lie over the still picture (public/explorer/aniilog-moving.js)
  // the areas' borders for the Checklists page's maps (public/explorer/checklist.js)
  "checklist_areas.json",
  "checklist_collections.json", // the lists the game itself keeps (public/explorer/checklist-collections.js)
  "checklist_data.json",
  "item_places.json", // where items are found (public/explorer/itemlog-places.js)
  "itemlog_data.json",
  "map_site_data.json",
  "party_forms.json", // every form's head portrait, tile by tile (assets/party-heads/forms-*.webp): public/explorer/party-picture.js
  // the Party screen's head portraits, tile by tile (assets/party-heads/heads.webp): the run viewer reads each
  // player's lead Aniimo from the run's Party picture with them (public/party-portraits.js)
  "party_heads.json",
  "petmanual-artwork-manifest.remote.json",
  "profile_looks.json", // the avatars and profile cards to pick on a profile page, in the 13 languages (public/profile-page.js)
  "profile_worn.json", // titles, avatar frames and badges by id, in the 13 languages (public/profile-worn.js)
  "rarity-manifest.remote.json",
  "team_builder_data.json",
]);
const PRIVATE_RELEASE_SEGMENTS = new Set([
  "qa", "private", "private-extract", "source", "src", "renderer", "shader", "shaders",
  "authored-runtime", "material-textures", "resources", "asset-bundles", "asset-packages",
  "game-files", "captures", "raw-captures", "dev",
]);
const TURNTABLE_FRAME_PATH = /^assets\/aniimo-turntables\/([0-9]+)\/(common|sparkling-(?:0[1-9]|1[0-2]))\/frame-([0-9]{3})\.(png|webp)$/u;

const encoder = new TextEncoder();

export function parseCookies(header) {
  const cookies = {};
  for (const item of String(header || "").split(";")) {
    const separator = item.indexOf("=");
    if (separator < 1) continue;
    const name = item.slice(0, separator).trim();
    const value = item.slice(separator + 1).trim();
    if (name) cookies[name] = value;
  }
  return cookies;
}

export function safeReturnTo(value) {
  const path = String(value || "").trim();
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return "/";
  try {
    const parsed = new URL(path, "https://aniilogs.invalid");
    return parsed.origin === "https://aniilogs.invalid"
      ? `${parsed.pathname}${parsed.search}${parsed.hash}`
      : "/";
  } catch {
    return "/";
  }
}

function configuredPublicSiteOrigin(env) {
  const value = String(env?.PUBLIC_SITE_ORIGIN || "").replace(/\/+$/u, "");
  if (!value) return "";
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost"
      ? parsed.origin
      : "";
  } catch {
    return "";
  }
}

// The site's old address (GitHub Pages, now a forwarder to PUBLIC_SITE_ORIGIN): its pages, still open in tabs, and
// older aLogs builds call the API from there, so it is accepted like the site's own origin, and a sign-in started
// there comes back to the same page on the new address.
const LEGACY_SITE_ORIGINS = Object.freeze(["https://aniilogs.github.io"]);

export function siteOriginAllowed(origin, env) {
  return Boolean(origin && (origin === configuredPublicSiteOrigin(env) || LEGACY_SITE_ORIGINS.includes(origin)));
}

export function safeClientReturnTo(value, request, env) {
  const apiOrigin = new URL(request.url).origin;
  const publicOrigin = configuredPublicSiteOrigin(env) || apiOrigin;
  try {
    const parsed = new URL(String(value || "/"), publicOrigin);
    if (LEGACY_SITE_ORIGINS.includes(parsed.origin)) return `${publicOrigin}${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (parsed.origin !== publicOrigin) return `${publicOrigin}/`;
    return `${parsed.origin}${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return `${publicOrigin}/`;
  }
}

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

function base64UrlText(value) {
  return base64Url(encoder.encode(value));
}

function decodeBase64UrlText(value) {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  return new TextDecoder().decode(Uint8Array.from(binary, (character) => character.charCodeAt(0)));
}

function randomToken(byteLength = 32) {
  return base64Url(crypto.getRandomValues(new Uint8Array(byteLength)));
}

async function sha256(value) {
  return base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
}

async function hmac(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return base64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value))));
}

function constantTimeEqual(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

async function signedValue(payload, secret) {
  const body = base64UrlText(JSON.stringify(payload));
  return `${body}.${await hmac(body, secret)}`;
}

async function readSignedValue(value, secret) {
  const [body, signature, ...extra] = String(value || "").split(".");
  if (!body || !signature || extra.length) return null;
  const expected = await hmac(body, secret);
  if (!constantTimeEqual(signature, expected)) return null;
  try {
    return JSON.parse(decodeBase64UrlText(body));
  } catch {
    return null;
  }
}

function cookie(name, value, maxAge) {
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

function clearCookie(name) {
  return `${name}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

function developerPreviewBridgeSecret(env) {
  const secret = String(env.QA_BRIDGE_SECRET || "");
  return secret.length >= 32 ? secret : null;
}

async function issueDeveloperPreviewTicket(request, env) {
  const secret = developerPreviewBridgeSecret(env);
  if (!secret || !env.DB) return json({ error: "Developer preview is unavailable." }, 503);
  if (!browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await currentAccount(request, env);
  if (!account?.developerModeAvailable) return json({ error: "Developer access required." }, 403);
  const nonce = randomToken(32);
  const ticket = `${nonce}.${await hmac(`aniilogs-qa-preview-v1:${nonce}`, secret)}`;
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    "INSERT INTO auth_handoffs (handoff_hash, discord_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
  ).bind(await sha256(ticket), account.discordId, now, now + DEV_PREVIEW_TICKET_SECONDS).run();
  return json({
    ticket,
    launchUrl: "https://aniilogs-renderer-qa-3634150.pages.dev/qa/current3634150/redeem",
    expiresInSeconds: DEV_PREVIEW_TICKET_SECONDS,
  });
}

async function redeemDeveloperPreviewTicket(request, env) {
  const secret = developerPreviewBridgeSecret(env);
  if (!secret || !env.DB) return json({ error: "Developer preview is unavailable." }, 503);
  const authorization = request.headers.get("authorization") || "";
  const suppliedSecret = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!constantTimeEqual(suppliedSecret, secret)) return json({ error: "Service authorization required." }, 403);
  const body = await readJsonBody(request, 2048);
  const ticket = String(body?.ticket || "");
  const [nonce, signature, ...extra] = ticket.split(".");
  if (!nonce || !signature || extra.length || !/^[A-Za-z0-9_-]{32,128}$/u.test(nonce)
    || !constantTimeEqual(signature, await hmac(`aniilogs-qa-preview-v1:${nonce}`, secret))) {
    return json({ error: "Invalid or expired preview handoff." }, 403);
  }
  const ticketHash = await sha256(ticket);
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(
    "SELECT discord_id AS discordId, expires_at AS expiresAt FROM auth_handoffs WHERE handoff_hash = ? LIMIT 1",
  ).bind(ticketHash).first();
  if (!row || Number(row.expiresAt) <= now) return json({ error: "Invalid or expired preview handoff." }, 403);
  const consumed = await env.DB.prepare(
    "DELETE FROM auth_handoffs WHERE handoff_hash = ? AND expires_at > ?",
  ).bind(ticketHash, now).run();
  if (Number(consumed?.meta?.changes) !== 1) return json({ error: "Preview handoff already used." }, 403);
  const discordId = String(row.discordId);
  let developer = developerAccountAllowed(discordId, env);
  if (!developer) developer = DEVELOPER_MODE_ROLES.has(await storedDeveloperRole(discordId, env) || "player");   // not a tester
  if (!developer) return json({ error: "Developer access revoked." }, 403);
  return json({ ok: true, discordId, maxSessionSeconds: DEV_PREVIEW_COOKIE_SECONDS });
}

// The site's pages: public/_headers sends this policy with every static file (test/site-move.test.js keeps the two
// the same); the worker sends it on the site's files it hands out itself (the asset fallback in handleRequest).
// Not exported as a constant: workerd reads every named export of the worker module as an entrypoint.
const SITE_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'none'",
  // Cloudflare Web Analytics: its script, and where it sends the visit (no cookies; on in the dashboard for aniilogs.app)
  "connect-src 'self' blob: https://api.github.com https://aniilogs-api.pages.dev https://cloudflareinsights.com",
  "font-src 'self'",
  // the settings hand-off to the in-progress Aniimo viewer posts its one-use ticket there (submitDeveloperPreviewHandoff)
  "form-action 'self' https://aniilogs-renderer-qa-3634150.pages.dev",
  "frame-ancestors 'none'",
  // 'self': on the mock-up pages (public/preview/), whose mock-ups, the explorer and the start page are the only files of
  // the site that may be framed (public/_headers)
  "frame-src 'self' https://aniilogs-renderer-qa-3634150.pages.dev",
  "img-src 'self' data: blob: https://aniilogs-api.pages.dev https://cdn.discordapp.com https://worldx-website-cdn.aniimo.com",
  "media-src 'self' blob: https://aniilogs-api.pages.dev",
  "object-src 'none'",
  "script-src 'self' https://aniilogs-api.pages.dev https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline'",
].join("; ");
export function siteContentSecurityPolicy() {
  return SITE_CONTENT_SECURITY_POLICY;
}

function securityHeaders(headers = new Headers(), localPreview = false) {
  const localContentOrigin = localPreview ? " http://127.0.0.1:8788" : "";
  headers.set("content-security-policy", [
    "default-src 'self'",
    "base-uri 'none'",
    `connect-src 'self' blob: https://api.github.com https://aniilogs-api.pages.dev${localContentOrigin}`,
    "font-src 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    `img-src 'self' data: blob: https://aniilogs-api.pages.dev https://cdn.discordapp.com https://worldx-website-cdn.aniimo.com${localContentOrigin}`,
    `media-src 'self' https://aniilogs-api.pages.dev${localContentOrigin}`,
    "object-src 'none'",
    `script-src 'self' https://aniilogs-api.pages.dev${localContentOrigin}`,
    "style-src 'self'",
  ].join("; "));
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-frame-options", "DENY");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  return headers;
}

// A board the player just looked at is answered from their own browser for a few seconds, so clicking back and forth
// between boards doesn't ask the API (and its database) again each time. Only that browser keeps it ("private": the
// answer can carry the player's own marks), and never a player's own list (?mine=1), which changes as they send runs.
const BOARD_REUSE_SECONDS = 10;
function reusedBriefly(response, url) {
  if (response?.status !== 200 || url.searchParams.get("mine") === "1") return response;
  response.headers.set("cache-control", `private, max-age=${BOARD_REUSE_SECONDS}`);
  return response;
}

// An error ({ error: "English" }) goes out with its stable code (src/messages.js), so the site and the app can show it in
// the reader's language; the English stays for older clients.
function json(body, status = 200, headers = {}) {
  const responseHeaders = securityHeaders(new Headers(headers));
  responseHeaders.set("content-type", "application/json; charset=utf-8");
  responseHeaders.set("cache-control", "no-store");
  return new Response(JSON.stringify(withMessageCode(body)), { status, headers: responseHeaders });
}

function redirect(location, cookies = []) {
  const headers = securityHeaders(new Headers({ location, "cache-control": "no-store" }));
  for (const value of cookies) headers.append("set-cookie", value);
  return new Response(null, { status: 302, headers });
}

function validContentKey(pathname) {
  if (!pathname.startsWith(CONTENT_PATH_PREFIX)) return null;
  let key;
  try {
    key = decodeURIComponent(pathname.slice(CONTENT_PATH_PREFIX.length));
  } catch {
    return null;
  }
  if (!key || key.startsWith("/") || key.includes("\\") || key.split("/").some((part) => !part || part === "." || part === "..")) {
    return null;
  }
  return `releases/${CONTENT_RELEASE}/${key}`;
}

function publicReleaseContentKey(key) {
  const relative = key.slice(`releases/${CONTENT_RELEASE}/`.length);
  const segments = relative.toLowerCase().split("/");
  // Map icons for reward containers (source:clay_pot …) are named after their item ids, not source files.
  if (/^assets\/icons\/source_[a-z0-9_]+\.png$/u.test(segments.join("/"))) return true;
  if (segments.some((segment) => PRIVATE_RELEASE_SEGMENTS.has(segment)
    || /^(?:private|source|shader|renderer|asset-package|qa)[-_.]/u.test(segment)
    || segment.startsWith("."))) return false;

  // The formula guide's public copy, without the game's code (the developers' copy is under dev/, never served here),
  // and its lines in the game's other languages (guides/i18n/<locale>/guide-text.json)
  if (segments[0] === "guides") {
    return /^guides\/(?:(?:formulas|skill-formulas|verification)\.json|i18n\/[a-z]{2}(?:-[a-z]{2})?\/guide-text\.json)$/u.test(segments.join("/"));
  }
  if (segments[0] === "data") {
    const dataPath = segments.slice(1).join("/");
    return PUBLIC_RELEASE_DATA.has(dataPath)
      || /^(?:i18n|maps)\/[a-z0-9-]+\.json$/u.test(dataPath);
  }
  // The only reviewed files under media are finished Pet Manual captures.
  if (segments[0] === "media") {
    return /^media\/aniimo\/petmanual\/[0-9]+\/[\w-]+\.mp4$/u.test(segments.join("/"));
  }
  if (segments[0] !== "assets") return false;
  if (segments[1] === "aniimo-turntables") return TURNTABLE_FRAME_PATH.test(relative);
  return /\.(?:png|webp|avif|jpe?g|mp4|glb)$/iu.test(relative);
}

async function approvedTurntableFrame(key, env) {
  const relative = key.slice(`releases/${CONTENT_RELEASE}/`.length);
  if (!relative.startsWith("assets/aniimo-turntables/")) return true;
  const match = TURNTABLE_FRAME_PATH.exec(relative);
  if (!match) return false;
  const [, formId, appearanceId, frameNumber, format] = match;
  const manifestKey = `releases/${CONTENT_RELEASE}/data/petmanual-artwork-manifest.remote.json`;
  const manifestObject = await env.CONTENT.get(manifestKey);
  if (!manifestObject) return false;
  let manifest;
  try {
    manifest = await new Response(manifestObject.body).json();
  } catch {
    return false;
  }
  if (manifest?.schema !== "aniilogs.private.petmanual-artwork-manifest.v1"
    || manifest.reviewStatus !== "approved"
    || String(manifest.sourcePackage ?? "") !== CONTENT_RELEASE) return false;
  const form = manifest.forms?.[formId];
  if (String(form?.formId ?? "") !== formId) return false;
  const variant = form.variants?.find?.((entry) => entry?.id === appearanceId);
  const expectedStyle = appearanceId === "common" ? null : Number(appearanceId.slice(-2));
  if (!variant || variant.renderVerified !== true
    || (expectedStyle === null ? variant.style != null : variant.style !== expectedStyle)
    || !/^[a-f0-9]{64}$/iu.test(String(variant.representativeHash || ""))) return false;
  const frames = variant.turntable;
  return frames?.renderVerified === true
    && frames.transparentBackground === true
    && frames.basePath === `./assets/aniimo-turntables/${formId}/${appearanceId}`
    && frames.format === format
    && Number.isInteger(frames.frameCount)
    && frames.frameCount >= 12
    && frames.frameCount <= 120
    && Number(frameNumber) < frames.frameCount;
}

// aLogs' plug-ins made outside it (aLogs issue 340): the owner's signed list of approved plug-ins and each approved
// download, read-only from the content bucket's plugins/ keys. aLogs checks the list's signature and each download's
// sha256 itself; this only serves the files. Uploads are by hand (wrangler r2 object put), never through the API.
const PLUGIN_FILES_PREFIX = "/api/plugins/";
const PLUGIN_FILE_NAME = /^(?:approved\.json(?:\.sig)?|[a-z0-9-]{1,32}\/[a-z0-9-]{1,32}-\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?\.zip)$/u;

async function getPluginFile(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "Method not allowed" }, 405);
  const name = new URL(request.url).pathname.slice(PLUGIN_FILES_PREFIX.length);
  if (!PLUGIN_FILE_NAME.test(name)) return json({ error: "Not found" }, 404);
  if (!env.CONTENT) return json({ error: "Content storage is unavailable." }, 503);
  const key = `plugins/${name}`;
  const object = request.method === "HEAD" ? await env.CONTENT.head(key) : await env.CONTENT.get(key);
  if (!object) return json({ error: "Not found" }, 404);
  const headers = securityHeaders(new Headers());
  headers.set("content-type", name.endsWith(".zip") ? "application/zip"
    : name.endsWith(".sig") ? "text/plain; charset=utf-8" : "application/json; charset=utf-8");
  if (object.httpEtag) headers.set("etag", object.httpEtag);
  if (Number.isFinite(object.size)) headers.set("content-length", String(object.size));
  // a download's name carries its version, so it never changes; the list does, and aLogs looks every few hours
  headers.set("cache-control", name.endsWith(".zip") ? "public, max-age=31536000, immutable" : "public, max-age=300");
  return new Response(request.method === "HEAD" ? null : object.body, { status: 200, headers });
}

// Whether the browser's kept copy is this version of the file (If-None-Match). Cloudflare compresses the answer on its
// way out and marks its tag as weak (W/"…"), so the tags are compared without that mark.
function hasThisVersion(request, tag) {
  const bare = (value) => value.trim().replace(/^W\//u, "");
  return Boolean(tag) && (request.headers.get("if-none-match") || "").split(",").some((value) => bare(value) === bare(tag));
}

async function getReleaseContent(request, env) {
  if (String(env.CONTENT_RELEASE_ENABLED || "").toLowerCase() !== "true") {
    return json({ error: "Release content is unavailable pending review." }, 404);
  }
  if (!env.CONTENT) return json({ error: "Content storage is unavailable." }, 503);
  const key = validContentKey(new URL(request.url).pathname);
  if (!key || !publicReleaseContentKey(key)) return json({ error: "Not found" }, 404);
  if (!await approvedTurntableFrame(key, env)) return json({ error: "Not found" }, 404);
  const read = (objectKey) => request.method === "HEAD" ? env.CONTENT.head(objectKey) : env.CONTENT.get(objectKey);
  let object = await read(key);
  const rootReleaseData = new RegExp(`^releases/${CONTENT_RELEASE}/data/[^/]+\\.json$`, "u");
  if (!object && request.method !== "HEAD" && rootReleaseData.test(key)) {
    object = await materializeReleaseData(key, env);
  }
  if (!object && key.startsWith(`releases/${CONTENT_RELEASE}/data/`)) {
    object = await read(key.replace(
      `releases/${CONTENT_RELEASE}/data/`,
      `releases/${ASSET_FALLBACK_RELEASE}/data/`,
    ));
  }
  if (!object && key.startsWith(`releases/${CONTENT_RELEASE}/assets/`)
    && !key.includes("/assets/aniimo-turntables/")) {
    object = await read(key.replace(
      `releases/${CONTENT_RELEASE}/assets/`,
      `releases/${ASSET_FALLBACK_RELEASE}/assets/`,
    ));
  }
  if (!object) return json({ error: "Not found" }, 404);
  const headers = securityHeaders(new Headers());
  object.writeHttpMetadata?.(headers);
  if (!headers.has("content-type")) {
    const extension = key.slice(key.lastIndexOf(".")).toLowerCase();
    const fallbackTypes = {
      ".avif": "image/avif",
      ".json": "application/json; charset=utf-8",
      ".mp4": "video/mp4",
      ".png": "image/png",
      ".webp": "image/webp",
    };
    headers.set("content-type", fallbackTypes[extension] || "application/octet-stream");
  }
  if (object.httpEtag) headers.set("etag", object.httpEtag);
  if (Number.isFinite(object.size)) headers.set("content-length", String(object.size));
  headers.set(
    "cache-control",
    key.endsWith(".json")
      ? "public, max-age=60, must-revalidate"
      : "public, max-age=31536000, immutable",
  );
  // unchanged since the browser last had it: only say so. A language's game text is 8 MB, and every page after the
  // first minute asked for it again.
  if (hasThisVersion(request, object.httpEtag)) {
    await object.body?.cancel?.();
    headers.delete("content-length");
    return new Response(null, { status: 304, headers });
  }
  return new Response(request.method === "HEAD" ? null : object.body, { status: 200, headers });
}

async function materializeReleaseData(key, env) {
  if (typeof env.CONTENT.put !== "function") return null;
  const filename = key.slice(key.lastIndexOf("/") + 1);
  const baselineKey = `releases/${ASSET_FALLBACK_RELEASE}/data/${filename}`;
  const [baselineObject, patchObject] = await Promise.all([
    env.CONTENT.get(baselineKey),
    env.CONTENT.get(RELEASE_PATCH_KEY),
  ]);
  if (!baselineObject || !patchObject) return null;

  const [payload, patch] = await Promise.all([
    new Response(baselineObject.body).json(),
    new Response(patchObject.body.pipeThrough(new DecompressionStream("gzip"))).json(),
  ]);
  if (patch.package_version !== Number(CONTENT_RELEASE)) return null;

  if (filename === "map_site_data.json") {
    payload.data_quality = { ...(payload.data_quality || {}), package_version: patch.package_version };
  } else {
    payload.package_version = patch.package_version;
  }
  if (filename === "itemlog_data.json") {
    for (const entry of payload.entries || []) {
      if (Object.hasOwn(patch.item_descriptions || {}, entry.item_id)) {
        entry.description = patch.item_descriptions[entry.item_id];
      }
      if (Object.hasOwn(patch.item_icons || {}, entry.item_id)) {
        entry.icon = patch.item_icons[entry.item_id];
      }
      if (Object.hasOwn(patch.item_rv_details || {}, entry.item_id)) {
        entry.rv_details = patch.item_rv_details[entry.item_id];
      }
      if (Object.hasOwn(patch.item_held_details || {}, entry.item_id)) {
        entry.held_item_details = patch.item_held_details[entry.item_id];
      }
      if (Object.hasOwn(patch.item_audit || {}, entry.item_id)) {
        Object.assign(entry, patch.item_audit[entry.item_id]);
      }
    }
    payload.generated_at_utc = patch.generated_at;
    payload.source_policy = "Current game files; every added description is resolved from the build 3535596 English localization archive.";
    payload.audit_status = "Build 3535596 names and descriptions validated; parameterized and genuinely absent descriptions remain blank.";
    payload.totals.items_with_descriptions = (payload.entries || []).filter((entry) => Boolean(entry.description)).length;
    payload.totals.items_without_descriptions = (payload.entries || []).length - payload.totals.items_with_descriptions;
    payload.totals.descriptions_added_in_3535596 = Object.keys(patch.item_descriptions || {}).length;
    payload.totals.icons_added_in_3535596 = Object.keys(patch.item_icons || {}).length;
    payload.totals.items_without_icons = (payload.entries || []).filter((entry) => !entry.icon).length;
    payload.totals.items_with_rv_details = Object.keys(patch.item_rv_details || {}).length;
    payload.totals.items_with_held_item_details = Object.keys(patch.item_held_details || {}).length;
    payload.totals.rv_level_unlock_items = (payload.entries || []).filter((entry) => entry.rv_details?.unlock_requirement?.rv_level).length;
    payload.totals.rv_components = (payload.entries || []).filter((entry) => entry.rv_details?.component).length;
    payload.totals.rv_production_unlock_items = (payload.entries || []).filter((entry) => entry.rv_details?.production_unlocks?.length).length;
    payload.totals.developer_only_items = (payload.entries || []).filter((entry) => entry.client_visibility?.status === "developer-only").length;
    payload.totals.player_facing_items = (payload.entries || []).length - payload.totals.developer_only_items;
    payload.totals.client_defined_items = (payload.entries || []).filter((entry) => entry.client_visibility?.reason !== "legacy-map-alias").length;
    payload.totals.items_with_client_source_references = (payload.entries || []).filter((entry) => entry.source_references?.length).length;
    payload.totals.items_with_unlock_references = (payload.entries || []).filter((entry) => entry.unlock_references?.length).length;
    payload.totals.items_with_map_targets = (payload.entries || []).filter((entry) => entry.map_targets?.length).length;
    payload.client_visibility_policy = patch.item_visibility_policy || "";
  }
  if (filename === "aniilog_data.json") {
    const byFormId = new Map((payload.entries || []).map((entry) => [String(entry.form_id), entry]));
    for (const entry of patch.aniimo_entries || []) byFormId.set(String(entry.form_id), entry);
    payload.entries = [...byFormId.values()];
    for (const entry of payload.entries || []) {
      if (Object.hasOwn(patch.aniimo_traits || {}, entry.form_id)) entry.traits = patch.aniimo_traits[entry.form_id];
      if (Object.hasOwn(patch.aniimo_abilities || {}, entry.form_id)) {
        const abilities = patch.aniimo_abilities[entry.form_id];
        entry.skills = abilities.skills || [];
        entry.ultimates = abilities.ultimates || [];
        entry.mobility_skills = abilities.mobility_skills || [];
      }
    }
    payload.generated_at = patch.generated_at;
    payload.publication_status = "private_reviewed";
    payload.data_quality = {
      ...(payload.data_quality || {}),
      trait_policy: "Exactly one trait per published form, joined to its assigned feature ID in build 3535596 pet_data; catalog-only traits are excluded.",
      trait_forms_reconciled: Object.keys(patch.aniimo_traits || {}).length,
      traits_without_icons: (payload.entries || []).flatMap((entry) => (entry.traits || [])
        .filter((trait) => !trait.icon)
        .map((trait) => ({ form_id: entry.form_id, trait_id: trait.trait_id }))),
      ability_descriptions_added_in_3535596: Object.keys(patch.aniimo_abilities || {}).length,
      abilities_without_descriptions: (payload.entries || []).flatMap((entry) => [
        ...(entry.skills || []).map((ability) => ({ form_id: entry.form_id, field: "skills", ability })),
        ...(entry.ultimates || []).map((ability) => ({ form_id: entry.form_id, field: "ultimates", ability })),
        ...(entry.mobility_skills || []).map((ability) => ({ form_id: entry.form_id, field: "mobility_skills", ability })),
      ].filter(({ ability }) => !ability.description).map(({ form_id, field, ability }) => ({ form_id, field, name: ability.name }))),
      entries_without_traits: (payload.entries || []).filter((entry) => !entry.traits?.length).map((entry) => entry.form_id),
      special_roster_policy: "Lunara, Fennelun, Helion, and Soleon are current-client special forms outside the ordinary country roster and are joined by stable form ID.",
    };
    payload.totals.entries = payload.entries.length;
    payload.totals.starter_special_forms = (patch.aniimo_entries || []).length;
    payload.totals.starter_special_families = 2;
  }
  if (filename === "aniilog_media.json") {
    const byFormId = new Map((payload.entries || []).map((entry) => [String(entry.form_id), entry]));
    for (const entry of patch.aniimo_media_entries || []) byFormId.set(String(entry.form_id), entry);
    payload.entries = [...byFormId.values()];
  }
  if (filename === "checklist_data.json") {
    payload.special_entries = patch.checklist_special_entries || [];
    payload.lumin_guides = patch.lumin_guides || [];
    payload.totals.special_entries = payload.special_entries.length;
  }

  const body = JSON.stringify(payload);
  await env.CONTENT.put(key, body, { httpMetadata: { contentType: "application/json; charset=utf-8" } });
  return env.CONTENT.get(key);
}

function oauthConfigured(env) {
  return Boolean(
    env.DISCORD_CLIENT_ID
    && env.DISCORD_CLIENT_SECRET
    && env.SESSION_SECRET
    && configuredPublicSiteOrigin(env)
    && env.DB,
  );
}

function redirectUri(request) {
  return `${new URL(request.url).origin}/api/auth/discord/callback`;
}

function discordAvatarUrl(user) {
  if (!user?.id || !user?.avatar) return null;
  const extension = String(user.avatar).startsWith("a_") ? "gif" : "png";
  return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${extension}?size=128`;
}

async function startDiscordLogin(request, env) {
  if (!oauthConfigured(env)) {
    return json({ error: "Discord sign-in is awaiting deployment credentials." }, 503);
  }
  const url = new URL(request.url);
  const now = Math.floor(Date.now() / 1000);
  const state = randomToken();
  // The desktop app's sign-in: it listens on 127.0.0.1:<app_port> and holds the secret behind app_challenge
  const appPort = Number.parseInt(url.searchParams.get("app_port") || "", 10);
  const appChallenge = url.searchParams.get("app_challenge") || "";
  const app = url.searchParams.has("app_port")
    ? (appPort >= 1024 && appPort <= 65535 && /^[A-Za-z0-9_-]{43}$/u.test(appChallenge) ? { port: appPort, challenge: appChallenge } : null)
    : undefined;
  if (app === null) return json({ error: "Invalid app sign-in request." }, 400);
  const stateCookie = await signedValue({
    state,
    returnTo: safeClientReturnTo(url.searchParams.get("return_to"), request, env),
    app: app || null,
    expiresAt: now + OAUTH_LIFETIME_SECONDS,
  }, env.SESSION_SECRET);
  const authorize = new URL("https://discord.com/oauth2/authorize");
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("client_id", env.DISCORD_CLIENT_ID);
  authorize.searchParams.set("scope", "identify");
  authorize.searchParams.set("redirect_uri", redirectUri(request));
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("prompt", "consent");
  return redirect(authorize.toString(), [cookie(OAUTH_COOKIE, stateCookie, OAUTH_LIFETIME_SECONDS)]);
}

async function exchangeDiscordCode(request, env, code) {
  const form = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID,
    client_secret: env.DISCORD_CLIENT_SECRET,
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri(request),
  });
  const response = await fetch(`${DISCORD_API}/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: form,
  });
  if (!response.ok) throw new Error(`Discord token exchange failed: ${response.status}`);
  return response.json();
}

async function fetchDiscordUser(accessToken) {
  const response = await fetch(`${DISCORD_API}/users/@me`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new Error(`Discord identity lookup failed: ${response.status}`);
  return response.json();
}

async function completeDiscordLogin(request, env) {
  const url = new URL(request.url);
  const failureLocation = (status, returnTo = "/") => {
    const destination = new URL(safeClientReturnTo(returnTo, request, env));
    destination.searchParams.set("auth", status);
    destination.hash = "";
    return destination.toString();
  };
  if (!oauthConfigured(env)) {
    return redirect(failureLocation("unavailable"), [clearCookie(OAUTH_COOKIE)]);
  }
  const state = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  const stored = await readSignedValue(parseCookies(request.headers.get("cookie"))[OAUTH_COOKIE], env.SESSION_SECRET);
  if (url.searchParams.get("error")) {
    if (stored?.app?.port) return redirect(`http://127.0.0.1:${stored.app.port}/callback?error=cancelled`, [clearCookie(OAUTH_COOKIE)]);
    return redirect(failureLocation("cancelled", stored?.returnTo), [clearCookie(OAUTH_COOKIE)]);
  }
  const now = Math.floor(Date.now() / 1000);
  if (!stored || stored.state !== state || Number(stored.expiresAt) <= now || !code) {
    return redirect(failureLocation("invalid", stored?.returnTo), [clearCookie(OAUTH_COOKIE)]);
  }

  try {
    const token = await exchangeDiscordCode(request, env, code);
    const user = await fetchDiscordUser(token.access_token);
    if (!/^\d{5,30}$/u.test(String(user.id || "")) || !String(user.username || "").trim()) {
      throw new Error("Discord returned an invalid user identity");
    }
    await env.DB.prepare(
      `INSERT INTO users (
        discord_id, discord_username, discord_global_name, discord_avatar_hash, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(discord_id) DO UPDATE SET
        discord_username = excluded.discord_username,
        discord_global_name = excluded.discord_global_name,
        discord_avatar_hash = excluded.discord_avatar_hash,
        updated_at = excluded.updated_at`,
    ).bind(
      String(user.id),
      String(user.username).slice(0, 80),
      user.global_name ? String(user.global_name).slice(0, 80) : null,
      user.avatar ? String(user.avatar).slice(0, 128) : null,
      now,
      now,
    ).run();
    await env.DB.prepare(
      // Public by default (the owner picks Private or Custom in Edit profile), at a random link id
      `INSERT OR IGNORE INTO profiles (discord_id, display_name, bio, is_public, public_id, created_at, updated_at)
       VALUES (?, ?, NULL, 1, ?, ?, ?)`,
    ).bind(
      String(user.id),
      String(user.global_name || user.username).slice(0, 80),
      shareId() + shareId().slice(0, 4),
      now,
      now,
    ).run();

    const rawHandoff = randomToken(48);
    const handoffHash = await sha256(rawHandoff);
    const app = stored.app && Number.isInteger(stored.app.port) ? stored.app : null;
    await env.DB.prepare(
      "INSERT INTO auth_handoffs (handoff_hash, discord_id, created_at, expires_at, app_challenge) VALUES (?, ?, ?, ?, ?)",
    ).bind(handoffHash, String(user.id), now, now + AUTH_HANDOFF_LIFETIME_SECONDS, app ? app.challenge : null).run();
    await env.DB.prepare("DELETE FROM auth_handoffs WHERE expires_at <= ?").bind(now).run();
    if (app) return redirect(`http://127.0.0.1:${app.port}/callback?code=${encodeURIComponent(rawHandoff)}`, [clearCookie(OAUTH_COOKIE)]);
    const destination = new URL(safeClientReturnTo(stored.returnTo, request, env));
    destination.hash = `aniilogs_auth=${encodeURIComponent(rawHandoff)}`;
    return redirect(destination.toString(), [clearCookie(OAUTH_COOKIE)]);
  } catch (error) {
    console.error("Discord sign-in failed", error);
    return redirect(failureLocation("failed", stored.returnTo), [clearCookie(OAUTH_COOKIE)]);
  }
}

export function developerAccountAllowed(discordId, env) {
  const allowedIds = String(env.DEVELOPER_DISCORD_IDS || "")
    .split(",")
    .map((value) => value.trim())
    .filter((value) => /^\d{15,22}$/u.test(value));
  return allowedIds.includes(String(discordId || "")) || administratorAccountAllowed(discordId, env);
}

export function administratorAccountAllowed(discordId, env) {
  const allowedIds = String(env.ADMIN_DISCORD_IDS || "")
    .split(",")
    .map((value) => value.trim())
    .filter((value) => /^\d{15,22}$/u.test(value));
  return allowedIds.includes(String(discordId || ""));
}

// Roles, lowest to highest: player, tester (the aLogs Beta Menu only), developer (Developer Mode), administrator,
// owner. The owner is the ADMIN_DISCORD_IDS secret; tester, developer and administrator are rows in developer_roles.
// Developer and above get the same Developer Mode access; a tester gets none of it. Managing roles is checked by
// permission name: whoever grants developers grants testers too.
const ROLE_PERMISSIONS = Object.freeze({
  owner: Object.freeze(["roles.grant.developer", "roles.grant.administrator", "logs.read", "logs.clear", "beta.manage", "accounts.transfer", "runs.delete", "menu.trust", "runs.hold"]),
  administrator: Object.freeze(["roles.grant.developer", "logs.read", "accounts.transfer"]),
  developer: Object.freeze([]),
  tester: Object.freeze([]),
  player: Object.freeze([]),
});
const GRANTABLE_ROLES = new Set(["tester", "developer", "administrator"]);
const STORED_ROLES = new Set(["tester", "developer", "administrator"]);
const DEVELOPER_MODE_ROLES = new Set(["developer", "administrator", "owner"]);
const BETA_ROLES = new Set(["tester", "developer", "administrator", "owner"]);

export function ownerAccountAllowed(discordId, env) {
  return administratorAccountAllowed(discordId, env);
}

// storedRole: the developer_roles row's role ("tester", "developer" or "administrator"), or null without a row.
export function accountRole(discordId, env, storedRole) {
  if (ownerAccountAllowed(discordId, env)) return "owner";
  if (storedRole === "administrator") return "administrator";
  if (storedRole === "developer" || developerAccountAllowed(discordId, env)) return "developer";
  if (storedRole === "tester") return "tester";
  return "player";
}

export function accountPermissions(role) {
  return [...(ROLE_PERMISSIONS[role] || ROLE_PERMISSIONS.player)];
}

export function can(account, permission) {
  return Array.isArray(account?.permissions) && account.permissions.includes(permission);
}

// Until migration 0026 adds developer_roles.role, every row is a developer and no administrator can be stored.
function missingRoleColumn(error) {
  return /no such column:?\s*(?:developer_roles\.)?role\b|has no column named role\b/iu.test(String(error?.message || error));
}

async function storedDeveloperRole(discordId, env) {
  let row;
  try {
    row = await env.DB.prepare(
      "SELECT discord_id AS discordId, role FROM developer_roles WHERE discord_id = ? LIMIT 1",
    ).bind(String(discordId)).first();
  } catch (error) {
    if (!missingRoleColumn(error)) throw error;
    row = await env.DB.prepare(
      "SELECT discord_id AS discordId FROM developer_roles WHERE discord_id = ? LIMIT 1",
    ).bind(String(discordId)).first();
  }
  return row ? (STORED_ROLES.has(row.role) ? row.role : "developer") : null;
}

async function accountRoleFields(discordId, env) {
  let stored = null;
  if (!ownerAccountAllowed(discordId, env)) {
    try {
      stored = await storedDeveloperRole(discordId, env);
    } catch (error) {
      console.error("Could not read developer role", error);
    }
  }
  const role = accountRole(discordId, env, stored);
  return { developerModeAvailable: DEVELOPER_MODE_ROLES.has(role), role, permissions: accountPermissions(role) };
}

async function currentAccount(request, env) {
  if (!env.DB) return null;
  const authorization = request.headers.get("authorization") || "";
  const bearerMatch = authorization.match(/^Bearer ([A-Za-z0-9_-]{32,256})$/u);
  const rawSession = bearerMatch?.[1] || parseCookies(request.headers.get("cookie"))[SESSION_COOKIE];
  if (!rawSession) return null;
  const sessionHash = await sha256(rawSession);
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(
    `SELECT
      users.discord_id AS discordId,
      users.discord_username AS discordUsername,
      users.discord_global_name AS discordGlobalName,
      users.discord_avatar_hash AS discordAvatarHash,
      profiles.display_name AS displayName,
      profiles.is_public AS isPublic,
      sessions.expires_at AS expiresAt
    FROM sessions
    JOIN users ON users.discord_id = sessions.discord_id
    LEFT JOIN profiles ON profiles.discord_id = users.discord_id
    WHERE sessions.session_hash = ? AND sessions.expires_at > ?
    LIMIT 1`,
  ).bind(sessionHash, now).first();
  if (!row) return null;
  const { role, permissions } = await accountRoleFields(row.discordId, env);
  return {
    discordId: String(row.discordId),
    username: String(row.discordUsername),
    globalName: row.discordGlobalName ? String(row.discordGlobalName) : null,
    avatarUrl: discordAvatarUrl({ id: row.discordId, avatar: row.discordAvatarHash }),
    displayName: row.displayName ? String(row.displayName) : null,
    profilePublic: Number(row.isPublic) === 1,
    sessionExpiresAt: Number(row.expiresAt),
    developerModeAvailable: DEVELOPER_MODE_ROLES.has(role),
    developerAdminAvailable: role === "owner",
    role,
    permissions,
  };
}

// PUT grants `role` ("developer" unless the body asks for "tester" or "administrator"); DELETE removes the row. Administrators
// manage developers only: granting, changing or removing an administrator needs the owner's permission.
async function updateDeveloperRole(request, env, discordId, enabled) {
  if (!browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await currentAccount(request, env);
  if (!can(account, "roles.grant.developer")) return json({ error: "Role management access required." }, 403);
  if (!/^\d{15,22}$/u.test(discordId)) return json({ error: "A valid Discord user ID is required." }, 400);
  if (ownerAccountAllowed(discordId, env)) {
    return json({ error: "Owner access is configured separately and cannot be changed here." }, 403);
  }
  const body = enabled ? await readJsonBody(request, 256) : null;
  const role = enabled ? (body?.role ?? "developer") : null;
  if (enabled && !GRANTABLE_ROLES.has(role)) return json({ error: "Role must be tester, developer or administrator." }, 400);
  const current = await storedDeveloperRole(discordId, env);
  if ((role === "administrator" || current === "administrator") && !can(account, "roles.grant.administrator")) {
    return json({ error: "Only the owner can grant, change or remove the administrator role." }, 403);
  }
  const now = Math.floor(Date.now() / 1000);
  if (enabled) {
    try {
      await env.DB.prepare(
        `INSERT INTO developer_roles (discord_id, role, granted_by_discord_id, created_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(discord_id) DO UPDATE SET role = excluded.role, granted_by_discord_id = excluded.granted_by_discord_id`,
      ).bind(discordId, role, account.discordId, now).run();
    } catch (error) {
      if (!missingRoleColumn(error)) throw error;
      if (role !== "developer") return json({ error: `The ${role} role needs database migration 0026 first.` }, 503);
      await env.DB.prepare(
        `INSERT INTO developer_roles (discord_id, granted_by_discord_id, created_at)
         VALUES (?, ?, ?)
         ON CONFLICT(discord_id) DO UPDATE SET granted_by_discord_id = excluded.granted_by_discord_id`,
      ).bind(discordId, account.discordId, now).run();
    }
  } else {
    await env.DB.prepare("DELETE FROM developer_roles WHERE discord_id = ?").bind(discordId).run();
  }
  return json({ ok: true, discordId, developer: enabled, role: enabled ? role : "player" });
}

async function listDeveloperAccounts(request, env) {
  const account = await currentAccount(request, env);
  if (!can(account, "roles.grant.developer")) return json({ error: "Role management access required." }, 403);
  const accountList = (roleColumn) => env.DB.prepare(
    `SELECT users.discord_id AS discordId,
            users.discord_username AS discordUsername,
            users.discord_global_name AS discordGlobalName,
            developer_roles.discord_id AS grantedDeveloperId${roleColumn ? ", developer_roles.role AS grantedRole" : ""}
       FROM users
       LEFT JOIN developer_roles ON developer_roles.discord_id = users.discord_id
      ORDER BY users.updated_at DESC, users.discord_id ASC
      LIMIT 2001`,
  ).all();
  let result;
  try {
    result = await accountList(true);
  } catch (error) {
    if (!missingRoleColumn(error)) throw error;
    result = await accountList(false);
  }
  const rows = result?.results || [];
  return json({
    accounts: rows.slice(0, 2000).map((row) => {
      const discordId = String(row.discordId);
      const stored = row.grantedDeveloperId ? (STORED_ROLES.has(row.grantedRole) ? row.grantedRole : "developer") : null;
      const role = accountRole(discordId, env, stored);
      return {
        discordId,
        discordUsername: String(row.discordUsername),
        discordGlobalName: row.discordGlobalName ? String(row.discordGlobalName) : null,
        developerModeAvailable: DEVELOPER_MODE_ROLES.has(role),
        developerAdminAvailable: role === "owner",
        role,
      };
    }),
    truncated: rows.length > 2000,
  });
}

export function sameOriginWrite(request) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  return origin === new URL(request.url).origin && (!site || site === "same-origin");
}

export function browserWriteAllowed(request, env) {
  if (sameOriginWrite(request)) return true;
  const origin = request.headers.get("origin") || "";
  return siteOriginAllowed(origin, env);
}

function corsResponse(request, env, response) {
  const url = new URL(request.url);
  if (url.pathname.startsWith(CONTENT_PATH_PREFIX) && (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS")) {
    const headers = new Headers(response.headers);
    headers.set("access-control-allow-origin", "*");
    headers.set("access-control-allow-methods", "GET, HEAD, OPTIONS");
    headers.set("access-control-max-age", "86400");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
  // the desktop app (its own origin) signs in and sends log reports from anywhere; both carry no browser cookie
  if (url.pathname.startsWith("/api/auth/app/") || url.pathname === "/api/logs/reports"
    || url.pathname === "/api/logs/beta" || url.pathname === "/api/beta/tests" || url.pathname.startsWith("/api/beta/tests/")
    || url.pathname === "/api/beta/formula-checks" || url.pathname.startsWith("/api/beta/formula-checks/")) {
    const headers = new Headers(response.headers);
    headers.set("access-control-allow-origin", "*");
    headers.set("access-control-allow-headers", "authorization, content-type");
    headers.set("access-control-allow-methods", "GET, POST, OPTIONS");
    headers.set("access-control-max-age", "600");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
  // developers read and clear log reports from the aLogs app too (bearer token only, never a cookie)
  if (url.pathname === "/api/admin/log-reports" || url.pathname.startsWith("/api/admin/log-reports/")
    || url.pathname === "/api/profile/photos" || url.pathname.startsWith("/api/profile/photos/") || url.pathname.startsWith("/api/photos/")
    || url.pathname === "/api/account/preferences") {
    const headers = new Headers(response.headers);
    headers.set("access-control-allow-origin", "*");
    headers.set("access-control-allow-headers", "authorization, content-type");
    headers.set("access-control-allow-methods", "GET, POST, PUT, DELETE, OPTIONS");
    headers.set("access-control-max-age", "600");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
  const origin = request.headers.get("origin") || "";
  // the boards' public answers and the Aniimo icons' list, for the leaderboards page inside a mock-up page's frame, which has no origin
  // (/preview/leaderboards/, public/explorer/in-frame.js): read only, and never with a sign-in ("*" sends no cookie)
  if (origin === "null" && request.method === "GET"
    && (url.pathname.startsWith("/api/leaderboard/") || url.pathname.startsWith("/api/sim-art/") || url.pathname === "/api/aniimo/icons")) {
    const headers = new Headers(response.headers);
    headers.set("access-control-allow-origin", "*");
    headers.append("vary", "Origin");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
  if (!siteOriginAllowed(origin, env)) return response;
  const headers = new Headers(response.headers);
  headers.set("access-control-allow-origin", origin);
  headers.set("access-control-allow-headers", "authorization, content-type");
  headers.set("access-control-allow-methods", "GET, HEAD, OPTIONS, POST, PUT, PATCH, DELETE");
  headers.set("access-control-max-age", "600");
  headers.append("vary", "Origin");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function exchangeAuthHandoff(request, env) {
  if (!browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  let body;
  try {
    body = await readJsonBody(request, 4096);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const rawHandoff = String(body.handoff || "");
  if (!/^[A-Za-z0-9_-]{32,256}$/u.test(rawHandoff)) return json({ error: "Invalid sign-in handoff." }, 400);
  const handoffHash = await sha256(rawHandoff);
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(
    "SELECT discord_id AS discordId, expires_at AS expiresAt, app_challenge AS appChallenge FROM auth_handoffs WHERE handoff_hash = ? LIMIT 1",
  ).bind(handoffHash).first();
  if (!row || Number(row.expiresAt) <= now || row.appChallenge) {
    if (row && !row.appChallenge) await env.DB.prepare("DELETE FROM auth_handoffs WHERE handoff_hash = ?").bind(handoffHash).run();
    return json({ error: "Sign-in handoff expired or was already used." }, 401);
  }
  const consumed = await env.DB.prepare("DELETE FROM auth_handoffs WHERE handoff_hash = ?")
    .bind(handoffHash)
    .run();
  if (Number(consumed.meta?.changes || 0) !== 1) {
    return json({ error: "Sign-in handoff expired or was already used." }, 401);
  }
  const rawSession = randomToken(48);
  await env.DB.prepare(
    "INSERT INTO sessions (session_hash, discord_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
  ).bind(await sha256(rawSession), String(row.discordId), now, now + SESSION_LIFETIME_SECONDS).run();
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now).run();
  return json({ token: rawSession, expiresAt: now + SESSION_LIFETIME_SECONDS });
}

// The desktop app trades its one-time code (plus the secret behind its challenge) for a desktop token: the same kind
// players used to copy from the website, labelled so they can see and revoke it there.
async function exchangeAppSignIn(request, env) {
  let body;
  try {
    body = await readJsonBody(request, 4096);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const code = String(body.code || "");
  const verifier = String(body.verifier || "");
  if (!/^[A-Za-z0-9_-]{32,256}$/u.test(code) || !/^[A-Za-z0-9_-]{43,128}$/u.test(verifier)) {
    return json({ error: "Invalid sign-in code." }, 400);
  }
  const handoffHash = await sha256(code);
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(
    "SELECT discord_id AS discordId, expires_at AS expiresAt, app_challenge AS appChallenge FROM auth_handoffs WHERE handoff_hash = ? LIMIT 1",
  ).bind(handoffHash).first();
  const challenge = base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(verifier))));
  if (!row || !row.appChallenge || Number(row.expiresAt) <= now || row.appChallenge !== challenge) {
    return json({ error: "Sign-in code expired or was already used. Try signing in again." }, 401);
  }
  const consumed = await env.DB.prepare("DELETE FROM auth_handoffs WHERE handoff_hash = ?").bind(handoffHash).run();
  if (Number(consumed.meta?.changes || 0) !== 1) {
    return json({ error: "Sign-in code expired or was already used. Try signing in again." }, 401);
  }
  const label = `aLogs app (${String(body.device || "this PC").replace(/[^\w .-]/gu, "").slice(0, 40) || "this PC"})`;
  const raw = `${LEADERBOARD_TOKEN_PREFIX}${randomToken(36)}`;
  await env.DB.prepare(
    "INSERT INTO leaderboard_tokens (token_hash, discord_id, label, created_at) VALUES (?, ?, ?, ?)",
  ).bind(await sha256(raw), String(row.discordId), label, now).run();
  const user = await env.DB.prepare(
    "SELECT discord_username AS username, discord_global_name AS globalName FROM users WHERE discord_id = ? LIMIT 1",
  ).bind(String(row.discordId)).first();
  return json({ token: raw, account: { name: user?.globalName || user?.username || "Discord account" } });
}

// Who the app's token belongs to (for "Signed in as ..."), and signing the app out (revokes its token).
async function appAccount(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account?.viaToken) return json({ authenticated: false }, 401);
  const user = await env.DB.prepare(
    "SELECT discord_username AS username, discord_global_name AS globalName, discord_avatar_hash AS avatar FROM users WHERE discord_id = ? LIMIT 1",
  ).bind(account.discordId).first();
  const beta = await betaTester(account);
  const permissions = account.permissions || [];
  // beta and permissions sit inside account too: aLogs 0.1.28 RC43/RC44 read account.beta and account.permissions
  return json({
    authenticated: true,
    // avatarUrl: the Discord avatar for the app's account pill (null when the account has none)
    account: { name: user?.globalName || user?.username || "Discord account", avatarUrl: discordAvatarUrl({ id: account.discordId, avatar: user?.avatar }), beta, permissions },
    beta,
    permissions,
  });
}
async function appSignOut(request, env) {
  const raw = bearerToken(request);
  if (!raw.startsWith(LEADERBOARD_TOKEN_PREFIX)) return json({ error: "Authentication required." }, 401);
  await env.DB.prepare("UPDATE leaderboard_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL")
    .bind(Math.floor(Date.now() / 1000), await sha256(raw)).run();
  return json({ ok: true });
}

// The app's own view of the website signs in with the app's account: a one-time handoff, put in the page's #fragment
// (never sent to a server), which the page redeems like after a normal sign-in.
async function appSiteHandoff(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account?.viaToken) return json({ error: "Authentication required." }, 401);
  const raw = randomToken(48);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    "INSERT INTO auth_handoffs (handoff_hash, discord_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
  ).bind(await sha256(raw), account.discordId, now, now + AUTH_HANDOFF_LIFETIME_SECONDS).run();
  return json({ handoff: raw });
}

async function logout(request, env) {
  if (!browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const authorization = request.headers.get("authorization") || "";
  const rawSession = authorization.match(/^Bearer ([A-Za-z0-9_-]{32,256})$/u)?.[1]
    || parseCookies(request.headers.get("cookie"))[SESSION_COOKIE];
  if (rawSession && env.DB) {
    await env.DB.prepare("DELETE FROM sessions WHERE session_hash = ?")
      .bind(await sha256(rawSession))
      .run();
  }
  return json({ ok: true }, 200, { "set-cookie": clearCookie(SESSION_COOKIE) });
}

async function readJsonBody(request, maxBytes) {
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > maxBytes) throw new RangeError("Request body is too large.");
  const text = await request.text();
  if (encoder.encode(text).byteLength > maxBytes) throw new RangeError("Request body is too large.");
  try {
    return JSON.parse(text || "{}");
  } catch {
    throw new TypeError("Request body must be valid JSON.");
  }
}

export function progressPayload(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const tracking = value.tracking;
  const completed = value.completed;
  const preferences = value.preferences;
  if (!Array.isArray(tracking) || tracking.length > 5000) return null;
  if (!Array.isArray(completed) || completed.length > 15000) return null;
  if (!preferences || typeof preferences !== "object" || Array.isArray(preferences)) return null;
  if (completed.some((entry) => typeof entry !== "string" || entry.length > 240)) return null;
  if (tracking.some((entry) => !entry || typeof entry !== "object" || Array.isArray(entry))) return null;
  const payload = { schemaVersion: 1, tracking, completed, preferences };
  if (value.completedChanges !== undefined) {
    const changes = completionChanges(value.completedChanges);
    if (!changes) return null;
    if (Object.keys(changes).length) payload.completedChanges = changes;
  }
  // (the account's own copy only: whose list it goes into, and which revision of it is in there; see joinAccountProgress)
  if (/^\d{1,24}$/u.test(value.joined?.uid)) payload.joined = { uid: value.joined.uid, revision: Number(value.joined.revision) || 0 };
  return payload;
}

const MAX_COMPLETION_CHANGES = 15000;

// The change log behind completion flags: { id: [1 = set | 0 = cleared, unix ms] }. It lets the website, other
// devices and the desktop app each change flags without a stale copy undoing a newer change.
export function completionChanges(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > MAX_COMPLETION_CHANGES) return null;
  const changes = {};
  for (const [id, change] of entries) {
    if (!id || id.length > 240 || !Array.isArray(change) || change.length !== 2) return null;
    if ((change[0] !== 0 && change[0] !== 1) || !Number.isSafeInteger(change[1]) || change[1] < 0) return null;
    changes[id] = [change[0], change[1]];
  }
  return changes;
}

// What a browser sends without the ticks only aLogs makes (alogs-ticks.js): the ones already saved stay as they
// are, whatever an old page, a browser's own copy or a made-up request says. The rest is taken as always.
function withoutALogsTicks(progress) {
  if (!ALOGS_TICKS.on) return progress;
  const byHand = (id) => !ALOGS_TICKS.only(id);
  return {
    ...progress,
    completed: progress.completed.filter(byHand),
    ...(progress.completedChanges ? { completedChanges: Object.fromEntries(Object.entries(progress.completedChanges).filter(([id]) => byHand(id))) } : {}),
  };
}

// Newest change wins per flag. A flag listed as completed without a logged change counts as set at time 0, so any
// logged clear overrides it, and a flag missing from one side is not a clear.
export function mergeCompletion(...snapshots) {
  const latest = new Map();
  for (const snapshot of snapshots) {
    if (!snapshot) continue;
    const changes = snapshot.completedChanges || {};
    for (const id of snapshot.completed || []) {
      if (!changes[id] && !latest.has(id)) latest.set(id, [1, 0]);
    }
    for (const [id, change] of Object.entries(changes)) {
      const prior = latest.get(id);
      if (!prior || change[1] > prior[1] || (change[1] === prior[1] && change[0] === 1)) latest.set(id, change);
    }
  }
  const completed = [...latest].filter(([, change]) => change[0] === 1).map(([id]) => id);
  const logged = [...latest].filter(([, change]) => change[1] > 0)
    .sort((a, b) => b[1][1] - a[1][1]).slice(0, MAX_COMPLETION_CHANGES);
  return { completed, completedChanges: Object.fromEntries(logged) };
}

function withCompletion(progress, completion) {
  const next = { ...progress, completed: completion.completed };
  delete next.completedChanges;
  if (Object.keys(completion.completedChanges).length) next.completedChanges = completion.completedChanges;
  return next;
}

// Where progress is kept: the account's own copy (a Discord id, as before) or one game character's copy
// ({ uid, discordId }, see progressScope), so characters on different servers keep their own checklists.
const progressTable = (scope) => (typeof scope === "string"
  ? { table: "progress_snapshots", key: "discord_id", id: scope, owner: scope }
  : { table: "character_progress", key: "game_uid", id: scope.uid, owner: scope.discordId });

async function storedProgressRow(env, scope) {
  const { table, key, id } = progressTable(scope);
  return env.DB.prepare(
    `SELECT revision, data_json AS dataJson, updated_at AS updatedAt FROM ${table} WHERE ${key} = ?`,
  ).bind(id).first();
}

// ?uid=<game UID>: that character's progress. It must be one of the account's linked characters. The first one's list
// starts as the account's own, so nothing tracked before is lost; the next ones' start with its settings only.
// No uid: the account's own progress.
async function progressScope(request, env, account, uid = new URL(request.url).searchParams.get("uid")) {
  if (!uid) return { scope: account.discordId };
  if (!/^\d{1,24}$/u.test(uid)) return { error: json({ error: "uid must be a game UID." }, 400) };
  const owned = await env.DB.prepare("SELECT 1 AS ok, json_extract(stats_json, '$.gender') AS gender FROM game_characters WHERE game_uid = ? AND discord_id = ?")
    .bind(uid, account.discordId).first();
  if (!owned) return { error: json({ error: "That character isn't linked to this account." }, 404) };
  const now = Math.floor(Date.now() / 1000);
  const started = await env.DB.prepare(
    `INSERT OR IGNORE INTO character_progress (game_uid, discord_id, revision, data_json, created_at, updated_at)
     SELECT ?, ?, 1, COALESCE((SELECT CASE
           WHEN json_extract(data_json, '$.joined') IS NULL
             AND NOT EXISTS (SELECT 1 FROM character_progress WHERE discord_id = own.discord_id) THEN data_json
           ELSE json_object('schemaVersion', 1, 'tracking', json('[]'), 'completed', json('[]'),
             'preferences', json(COALESCE(json_extract(data_json, '$.preferences'), '{}'))) END
         FROM progress_snapshots own WHERE discord_id = ? AND json_valid(data_json)),
       '{"schemaVersion":1,"tracking":[],"completed":[],"preferences":{}}'), ?, ?`,
  ).bind(uid, account.discordId, account.discordId, now, now).run();
  if (Number(started?.meta?.changes) === 1) {
    // (the first one's: the account's own ticks belong to this character from now on, see joinAccountProgress)
    await env.DB.prepare(
      `UPDATE progress_snapshots SET revision = revision + 1, data_json = json_set(data_json, '$.joined', json_object('uid', ?, 'revision', 0))
        WHERE discord_id = ? AND json_valid(data_json) AND json_extract(data_json, '$.joined') IS NULL
          AND NOT EXISTS (SELECT 1 FROM character_progress WHERE discord_id = ? AND game_uid <> ?)`,
    ).bind(uid, account.discordId, account.discordId, uid).run();
  }
  return { scope: { uid, discordId: account.discordId }, gender: knownGender(owned.gender) };
}

const knownGender = (gender) => (CHARACTER_GENDERS.includes(gender) ? gender : null);

// Read-modify-write of one account's snapshot, retried when another write lands in between.
async function updateProgress(env, scope, change) {
  const { table, key, id, owner } = progressTable(scope);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const row = await storedProgressRow(env, scope);
    let previous = null;
    if (row) {
      try {
        previous = progressPayload(JSON.parse(row.dataJson));
      } catch {
        previous = null;
      }
    }
    const next = change(previous);
    // (a page never says this: what is stored stays)
    delete next.joined;
    if (previous?.joined) next.joined = previous.joined;
    const encoded = JSON.stringify(next);
    if (encoder.encode(encoded).byteLength > MAX_PROGRESS_BYTES) return { error: "Progress payload is too large.", status: 413 };
    const now = Math.floor(Date.now() / 1000);
    const result = row
      ? await env.DB.prepare(
        `UPDATE ${table} SET revision = revision + 1, data_json = ?, updated_at = ? WHERE ${key} = ? AND revision = ?`,
      ).bind(encoded, now, id, Number(row.revision)).run()
      : table === "progress_snapshots"
        ? await env.DB.prepare(
          `INSERT INTO progress_snapshots (discord_id, revision, data_json, created_at, updated_at)
           VALUES (?, 1, ?, ?, ?) ON CONFLICT(discord_id) DO NOTHING`,
        ).bind(id, encoded, now, now).run()
        : await env.DB.prepare(
          `INSERT INTO character_progress (game_uid, discord_id, revision, data_json, created_at, updated_at)
           VALUES (?, ?, 1, ?, ?, ?) ON CONFLICT(game_uid) DO NOTHING`,
        ).bind(id, owner, encoded, now, now).run();
    if (Number(result?.meta?.changes) === 1) {
      const saved = await storedProgressRow(env, scope);
      return { progress: next, revision: Number(saved.revision), updatedAt: Number(saved.updatedAt) };
    }
  }
  return { error: "Progress changed during the save. Try again.", status: 409 };
}

const joinTimers = (list, more) => {
  const known = new Set(list.map((entry) => entry.id));
  return [...list, ...more.filter((entry) => !known.has(entry.id))].slice(0, 5000);
};

// The account's own copy holds what browsers ticked before they knew of a character: they kept showing it although their
// menu named the main character, whose list the desktop app fills. It goes into one character's list: the first one's
// (progressScope), or for an account that had several already, the one that is the main one the first time. That stays
// the one, so another main later never gets those ticks. What still comes into the copy after that (a page open since
// before) follows into the same list. The newest change of each tick wins, so joining it again changes nothing.
const joinedCharacter = (env, discordId) => env.DB.prepare(
  `SELECT gc.game_uid AS gameUid FROM progress_snapshots ps
     JOIN game_characters gc ON gc.discord_id = ps.discord_id AND gc.game_uid = json_extract(ps.data_json, '$.joined.uid')
    WHERE ps.discord_id = ? AND json_valid(ps.data_json)`,
).bind(discordId).first();

async function joinAccountProgress(env, discordId) {
  const own = await env.DB.prepare(
    `SELECT revision, data_json AS dataJson FROM progress_snapshots
      WHERE discord_id = ? AND json_valid(data_json) AND json_extract(data_json, '$.joined.revision') IS NOT revision`,
  ).bind(discordId).first();
  const before = own ? progressPayload(JSON.parse(own.dataJson)) : null;
  if (!before) return;
  const uid = (await (before.joined ? joinedCharacter : mainCharacter)(env, discordId))?.gameUid;
  if (!uid) return;
  const saved = await updateProgress(env, { uid, discordId }, (previous) => {
    const list = previous || { schemaVersion: 1, tracking: [], completed: [], preferences: {} };
    const next = withCompletion(list, mergeCompletion(list, before));
    // (its timers once: one that was taken off since doesn't come back. What the browsers were set to: as before, a new
    // one starts with it)
    return before.joined ? next : { ...next, tracking: joinTimers(list.tracking, before.tracking),
      preferences: { ...list.preferences, ...before.preferences } };
  });
  // (too much for one list, or changed too often just now: both stay as they are, tried again at the next visit)
  if (saved.error) return;
  await env.DB.prepare(
    `UPDATE progress_snapshots SET revision = revision + 1,
       data_json = json_set(data_json, '$.joined', json_object('uid', ?, 'revision', revision + 1))
      WHERE discord_id = ? AND revision = ?`,
  ).bind(uid, discordId, Number(own.revision)).run();
}

// ?character=main: the main character's list, the one the profile shows, and `character` says whose it is (null: no
// character is linked, so it is the account's own); ?uid= then only names the one the page shows so far.
// ?since=<revision>: a page that has that one is told so, without the list.
// gender: the shown character's ("female", "male", null: not known), as some clothes differ by it; none without a character.
async function getProgress(request, env) {
  const account = await currentAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  const query = new URL(request.url).searchParams;
  const followsMain = query.get("character") === "main";
  const main = followsMain ? await mainCharacter(env, account.discordId) : null;
  const uid = followsMain ? main?.gameUid || "" : query.get("uid") || "";
  const whose = followsMain ? { character: main ? { gameUid: main.gameUid, name: main.name || null } : null } : {};
  const since = Number(query.get("since"));
  if (Number.isSafeInteger(since) && since > 0 && uid === (query.get("uid") || "")) {
    const now = await (uid
      ? env.DB.prepare(`SELECT cp.revision, json_extract(gc.stats_json, '$.gender') AS gender FROM character_progress cp JOIN game_characters gc ON gc.game_uid = cp.game_uid
          WHERE cp.game_uid = ? AND gc.discord_id = ?`).bind(uid, account.discordId)
      : env.DB.prepare("SELECT revision FROM progress_snapshots WHERE discord_id = ?").bind(account.discordId)).first();
    if (Number(now?.revision) === since) return json({ revision: since, unchanged: true, ...whose, ...(uid ? { gender: knownGender(now.gender) } : {}) });
  }
  const { scope, error, gender } = await progressScope(request, env, account, uid);
  if (error) return error;
  if (uid) whose.gender = gender;
  if (uid) {
    try {
      await joinAccountProgress(env, account.discordId);
    } catch (joinError) {
      console.error("Could not join an account's own progress with its character's", joinError);
    }
  }
  const row = await storedProgressRow(env, scope);
  if (!row) return json({ revision: 0, progress: null, updatedAt: null, ...whose });
  try {
    const progress = JSON.parse(row.dataJson);
    delete progress.joined;
    if (uid) await tellDeveloperMode(env, account.discordId, progress);
    return json({ revision: Number(row.revision), progress, updatedAt: Number(row.updatedAt), ...whose });
  } catch {
    return json({ error: "Stored progress is invalid." }, 500);
  }
}

// Developer Mode is switched for the account; a character's copy only has it as it was when that copy began.
async function tellDeveloperMode(env, discordId, progress) {
  const own = await env.DB.prepare(
    `SELECT json_extract(data_json, '$.preferences.developerMode') AS developerMode FROM progress_snapshots
      WHERE discord_id = ? AND json_valid(data_json)`,
  ).bind(discordId).first();
  progress.preferences = { ...progress.preferences };
  delete progress.preferences.developerMode;
  if (own?.developerMode === 0 || own?.developerMode === 1) progress.preferences.developerMode = own.developerMode === 1;
}

async function putProgress(request, env) {
  if (!browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await currentAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  let body;
  try {
    body = await readJsonBody(request, MAX_PROGRESS_BYTES);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const sent = progressPayload(body.progress);
  if (!sent) return json({ error: "Progress payload has an invalid shape." }, 400);
  const progress = withoutALogsTicks(sent);
  let { scope, error } = await progressScope(request, env, account);
  if (error) return error;
  // Only the explicit owner mode endpoint may change this server-owned flag; an old tab's stale value is ignored.
  delete progress.preferences.developerMode;
  // ?join=1: ticks and timers a browser kept for a list it doesn't show. They are added; what is there stays.
  const joins = new URL(request.url).searchParams.get("join") === "1";
  if (joins && scope === account.discordId) {
    // (the account's own list went to a character: what one more browser kept goes straight there, its timers too)
    const uid = (await joinedCharacter(env, account.discordId))?.gameUid;
    if (uid) scope = { uid, discordId: account.discordId };
  }
  const saved = await updateProgress(env, scope, (previous) => {
    const list = joins && previous ? { ...previous, tracking: joinTimers(previous.tracking, progress.tracking) } : progress;
    const next = withCompletion(list, mergeCompletion(previous, progress));
    const developerMode = previous?.preferences?.developerMode;
    if (typeof developerMode === "boolean") next.preferences = { ...next.preferences, developerMode };
    return next;
  });
  if (saved.error) return json({ error: saved.error }, saved.status);
  return json({ ok: true, revision: saved.revision, updatedAt: saved.updatedAt });
}

// Completion flags for the desktop app (desktop token) or the website (session): read them, or set and clear some.
async function getCompletion(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  const { scope, error } = await progressScope(request, env, account);
  if (error) return error;
  const row = await storedProgressRow(env, scope);
  let progress = null;
  try {
    progress = row ? progressPayload(JSON.parse(row.dataJson)) : null;
  } catch {
    progress = null;
  }
  return json({ revision: Number(row?.revision || 0), completed: progress?.completed || [] });
}

// Which of the checklist's ticks stand for which pages of the game's Journey Journal, for aLogs, which reads the pages in the
// game: a find on the map can hold several pages, one page can lie in several places, and some have no place at all.
// Nobody's own data: the same for everyone.
async function journalTicks(env) {
  const [checklist, lists] = await Promise.all([releaseChecklist(env), releaseCollections(env)]);
  if (!Array.isArray(checklist?.entries) || !lists?.journal) return json({ error: "The checklist isn't available right now." }, 503);
  const pins = checklist.entries.filter((entry) => entry?.category === "journal" && entry.counts_toward_total !== false && entry.journal_pages?.length)
    .map((entry) => ({ id: String(entry.completion_states?.[0]?.id || ""), pages: entry.journal_pages.map(Number) }));
  const rows = lists.journal.map(({ id }) => ({ id, pages: [Number(id.slice("page:".length))] }));
  return json({ ticks: [...pins, ...rows].filter(({ id, pages }) => id && pages.every(Number.isSafeInteger)) });
}

function completionIds(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 5000) return null;
  const ids = value.map((id) => (typeof id === "string" ? id.trim() : ""));
  return ids.every((id) => id && id.length <= 240) ? ids : null;
}

async function patchCompletion(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  let body;
  try {
    body = await readJsonBody(request, 256 * 1024);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const set = completionIds(body?.set);
  const clear = completionIds(body?.clear);
  if (!set || !clear || !(set.length + clear.length)) {
    return json({ error: "Send set and/or clear as lists of completion ids." }, 400);
  }
  // (viaToken: the desktop app's own token; a browser's session comes as a bearer token too)
  if (!account.viaToken && [...set, ...clear].some((id) => ALOGS_TICKS.only(id))) {
    return json({ error: "aLogs ticks this by itself: open My Collections in aLogs on a PC." }, 403);
  }
  const { scope, error } = await progressScope(request, env, account);
  if (error) return error;
  const now = Date.now();
  const changes = Object.fromEntries([...clear.map((id) => [id, [0, now]]), ...set.map((id) => [id, [1, now]])]);
  const saved = await updateProgress(env, scope, (previous) => withCompletion(
    previous || { schemaVersion: 1, tracking: [], completed: [], preferences: {} },
    mergeCompletion(previous, { completed: [], completedChanges: changes }),
  ));
  // (aLogs gives up what is answered with 413; what has no room yet it should keep and send again)
  if (saved.error) return json({ error: saved.error }, saved.status === 413 ? 503 : saved.status);
  return json({ ok: true, revision: saved.revision, set: set.length, cleared: clear.length });
}

function shareId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return [...bytes].map((byte) => SHARE_ALPHABET[byte % SHARE_ALPHABET.length]).join("");
}

export function validShareSelection(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  if (typeof value.m !== "string" || !value.m || value.m.length > 80) return false;
  if (!Array.isArray(value.g) || value.g.length < 1 || value.g.length > 5000) return false;
  return value.g.every((group) => (
    Array.isArray(group) && group.length >= 1 && group.length <= 3
    && typeof group[0] === "string" && group[0].length <= 160
    && (group[1] === undefined || group[1] === "s" || group[1] === "x")
    && (group[2] === undefined || (
      Array.isArray(group[2]) && group[2].length <= 20000
      && group[2].every((id) => typeof id === "string" && id.length <= 240)
    ))
  ));
}

async function createMapShare(request, env) {
  if (!browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await currentAccount(request, env);
  if (!account) return json({ error: "Sign in with Discord to create a short link." }, 401);
  let body;
  try {
    body = await readJsonBody(request, 24576);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  if (body.version !== 1 || !validShareSelection(body.selection)) {
    return json({ error: "Shared pin selection is invalid." }, 400);
  }
  const selectionJson = JSON.stringify(body.selection);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare("DELETE FROM map_shares WHERE expires_at <= ?").bind(now).run();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const id = shareId();
    const result = await env.DB.prepare(
      `INSERT OR IGNORE INTO map_shares
       (share_id, creator_discord_id, selection_json, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).bind(id, account.discordId, selectionJson, now, now + SHARE_LIFETIME_SECONDS).run();
    if (Number(result.meta?.changes || 0) === 1) return json({ id, expiresAt: now + SHARE_LIFETIME_SECONDS }, 201);
  }
  return json({ error: "Could not allocate a share ID." }, 503);
}

async function getMapShare(id, env) {
  if (!/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz]{8}$/u.test(id)) {
    return json({ error: "Share not found." }, 404);
  }
  const row = await env.DB.prepare(
    "SELECT selection_json AS selectionJson, expires_at AS expiresAt FROM map_shares WHERE share_id = ?",
  ).bind(id).first();
  if (!row) return json({ error: "Share not found." }, 404);
  const now = Math.floor(Date.now() / 1000);
  if (Number(row.expiresAt) <= now) {
    await env.DB.prepare("DELETE FROM map_shares WHERE share_id = ?").bind(id).run();
    return json({ error: "Share expired." }, 410);
  }
  return json({ selection: JSON.parse(row.selectionJson), expiresAt: Number(row.expiresAt) });
}

// What a profile shows to others. Public: every part. Private: nothing (the page is "not found"). Custom: the parts
// its owner ticked. The owner always sees all of it. Online status keeps its own switch (Show my online status).
// My runs ("history") has its own switch too, private unless its owner makes it public (the owner, 7 Nov): visitors
// then see the list and its link, on a profile that is itself Public or Custom. A Custom list that ticked Battle
// History before the switch existed counts as public until the switch is used.
const PROFILE_PARTS = Object.freeze(["standings", "history", "collection", "photos", "about", "directory"]);
function profileVisibility(isPublic, prefsJson) {
  let prefs = {};
  try { prefs = JSON.parse(prefsJson || "{}") || {}; } catch { prefs = {}; }
  const visibility = prefs.visibility;
  const custom = visibility?.mode === "custom";
  const runsPublic = typeof prefs.runsPublic === "boolean" ? prefs.runsPublic : custom && (visibility.parts || []).includes("history");
  if (Number(isPublic) !== 1) return { mode: "private", parts: [], runsPublic };
  const shown = (part) => (part === "history" ? runsPublic : !custom || (visibility.parts || []).includes(part));
  return { mode: custom ? "custom" : "public", parts: PROFILE_PARTS.filter(shown), runsPublic };
}
// SQL: a profile that shows in Online now, Recently joined, the player search and the sitemap (alias p)
const LISTED_PROFILE = `(p.is_public = 1 AND p.public_id IS NOT NULL
  AND (COALESCE(json_extract(p.preferences_json, '$.visibility.mode'), 'public') <> 'custom'
    OR EXISTS (SELECT 1 FROM json_each(COALESCE(p.preferences_json, '{}'), '$.visibility.parts') WHERE value = 'directory')))`;

// Shown by: each player picks the name the site shows for them (Edit profile > Show me by, or the app through
// /api/account/preferences): their in-game name (the default; their display name instead while "Let players find me by
// my display name" is on) or their Discord name (global name, else username), drawn with a Discord logo. Kept in
// profiles.preferences_json as $.nameShown = "discord"; the in-game choice is the key's absence. The Discord name only
// ever leaves the server for a player who picked it.
const NAME_CHOICES = Object.freeze(["game", "discord"]);
function nameShownOf(prefsJson) {
  try { return JSON.parse(prefsJson || "{}")?.nameShown === "discord" ? "discord" : "game"; } catch { return "game"; }
}
// SQL: the Discord name of account <who> when, and only when, its owner picked it; else NULL
const discordNameSql = (who) => `(SELECT COALESCE(dn.discord_global_name, dn.discord_username) FROM users dn
  JOIN profiles dp ON dp.discord_id = dn.discord_id
  WHERE dn.discord_id = ${who} AND json_extract(dp.preferences_json, '$.nameShown') = 'discord')`;
async function saveNameShown(env, discordId, choice) {
  await env.DB.prepare(`UPDATE profiles SET preferences_json = CASE WHEN ? = 'discord'
      THEN json_set(COALESCE(preferences_json, '{}'), '$.nameShown', 'discord')
      ELSE json_remove(COALESCE(preferences_json, '{}'), '$.nameShown') END WHERE discord_id = ?`).bind(choice, discordId).run();
}

// Custom: the parts it shows (kept in preferences_json); Public or Private drop the list. My runs ("history") isn't on
// the Custom list: it has its own switch (runsPublic).
async function saveCustomParts(env, discordId, visibility, publicParts) {
  const custom = visibility === "custom" ? JSON.stringify({ mode: "custom", parts: PROFILE_PARTS.filter((part) => part !== "history" && (publicParts || []).includes(part)) }) : null;
  await env.DB.prepare(`UPDATE profiles SET preferences_json = CASE WHEN ? IS NULL THEN json_remove(COALESCE(preferences_json, '{}'), '$.visibility')
    ELSE json_set(COALESCE(preferences_json, '{}'), '$.visibility', json(?)) END WHERE discord_id = ?`).bind(custom, custom, discordId).run();
}
// Who can see the profile, from the aLogs app (General Settings › Account) or the site: Public, Custom (with its parts)
// or Private, the same as Edit profile's. A profile made public for the first time gets its random link id.
async function saveVisibility(env, discordId, visibility, publicParts, now) {
  const current = await env.DB.prepare("SELECT public_id AS publicId FROM profiles WHERE discord_id = ?").bind(discordId).first();
  const isPublic = visibility !== "private";
  const publicId = current?.publicId || (isPublic ? shareId() + shareId().slice(0, 4) : null);
  await env.DB.prepare("UPDATE profiles SET is_public = ?, public_id = ?, updated_at = ? WHERE discord_id = ?")
    .bind(isPublic ? 1 : 0, publicId, now, discordId).run();
  await saveCustomParts(env, discordId, visibility, publicParts);
}

async function ownProfile(request, env) {
  const account = await currentAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  const row = await env.DB.prepare(
    "SELECT display_name AS displayName, bio, is_public AS isPublic, public_id AS publicId, findable_by_name AS findableByName, show_presence AS showPresence, listed_in_search AS listedInSearch, preferences_json AS prefs, updated_at AS updatedAt FROM profiles WHERE discord_id = ?",
  ).bind(account.discordId).first();
  const isPublic = Number(row?.isPublic || 0) === 1;
  const { prefs, ...shown } = row || {};
  const { mode, parts, runsPublic } = profileVisibility(row?.isPublic, prefs);
  // profileUid: the main character's game UID, the address of the profile link (?profile=<UID>)
  const main = await mainCharacter(env, account.discordId);
  return json({ profile: { ...shown, isPublic, visibility: mode, publicParts: parts, runsPublic, nameShown: nameShownOf(prefs), findableByName: Number(row?.findableByName || 0) === 1, showPresence: Number(row?.showPresence ?? 1) === 1, listedInSearch: Number(row?.listedInSearch ?? 1) === 1, publicId: isPublic ? row?.publicId || null : null, profileUid: main?.gameUid || null } });
}

async function updateOwnProfile(request, env) {
  if (!browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await currentAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  let body;
  try {
    body = await readJsonBody(request, 4096);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const displayName = String(body.displayName || "").trim();
  // the site edits the About me text on the page itself (PUT /api/profile/page); without one here it stays as it is
  const bio = body.bio === undefined
    ? (await env.DB.prepare("SELECT bio FROM profiles WHERE discord_id = ?").bind(account.discordId).first())?.bio || ""
    : String(body.bio || "").trim();
  if (!displayName || displayName.length > 80 || bio.length > 500) {
    return json({ error: "Profile fields are invalid." }, 400);
  }
  if (body.isPublic !== undefined && typeof body.isPublic !== "boolean") {
    return json({ error: "isPublic must be true or false." }, 400);
  }
  if (body.findableByName !== undefined && typeof body.findableByName !== "boolean") {
    return json({ error: "findableByName must be true or false." }, 400);
  }
  if (body.showPresence !== undefined && typeof body.showPresence !== "boolean") {
    return json({ error: "showPresence must be true or false." }, 400);
  }
  if (body.listedInSearch !== undefined && typeof body.listedInSearch !== "boolean") {
    return json({ error: "listedInSearch must be true or false." }, 400);
  }
  if (body.runsPublic !== undefined && typeof body.runsPublic !== "boolean") {
    return json({ error: "runsPublic must be true or false." }, 400);
  }
  if (body.nameShown !== undefined && !NAME_CHOICES.includes(body.nameShown)) {
    return json({ error: "nameShown must be game or discord." }, 400);
  }
  if (body.visibility !== undefined && !["public", "private", "custom"].includes(body.visibility)) {
    return json({ error: "visibility must be public, private or custom." }, 400);
  }
  if (body.publicParts !== undefined && (!Array.isArray(body.publicParts) || !body.publicParts.every((part) => PROFILE_PARTS.includes(part)))) {
    return json({ error: `publicParts must list some of: ${PROFILE_PARTS.join(", ")}.` }, 400);
  }
  // Public by default (Public, Private or Custom; editing the name or bio never changes it). A public profile has a
  // random id for its link (never the Discord id). Being found by the display name is a separate opt-in (off by
  // default), and only matters while the profile is public.
  const current = await env.DB.prepare(
    "SELECT is_public AS isPublic, public_id AS publicId, findable_by_name AS findableByName, show_presence AS showPresence, listed_in_search AS listedInSearch FROM profiles WHERE discord_id = ?",
  ).bind(account.discordId).first();
  const isPublic = body.visibility ? body.visibility !== "private"
    : typeof body.isPublic === "boolean" ? body.isPublic : Number(current?.isPublic || 0) === 1;
  const findableByName = typeof body.findableByName === "boolean" ? body.findableByName : Number(current?.findableByName || 0) === 1;
  const showPresence = typeof body.showPresence === "boolean" ? body.showPresence : Number(current?.showPresence ?? 1) === 1;
  const listedInSearch = typeof body.listedInSearch === "boolean" ? body.listedInSearch : Number(current?.listedInSearch ?? 1) === 1;
  const publicId = current?.publicId || (isPublic ? shareId() + shareId().slice(0, 4) : null);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    "UPDATE profiles SET display_name = ?, bio = ?, is_public = ?, public_id = ?, findable_by_name = ?, show_presence = ?, listed_in_search = ?, updated_at = ? WHERE discord_id = ?",
  ).bind(displayName, bio || null, isPublic ? 1 : 0, publicId, findableByName ? 1 : 0, showPresence ? 1 : 0, listedInSearch ? 1 : 0, now, account.discordId).run();
  if (!showPresence) {     // turned off: what was kept goes too
    await env.DB.prepare("UPDATE game_characters SET presence_state = NULL, presence_at = NULL WHERE discord_id = ?").bind(account.discordId).run();
  }
  if (body.visibility) await saveCustomParts(env, account.discordId, body.visibility, body.publicParts);
  if (typeof body.runsPublic === "boolean") {
    await env.DB.prepare("UPDATE profiles SET preferences_json = json_set(COALESCE(preferences_json, '{}'), '$.runsPublic', json(?)) WHERE discord_id = ?")
      .bind(body.runsPublic ? "true" : "false", account.discordId).run();
  }
  if (body.nameShown !== undefined) await saveNameShown(env, account.discordId, body.nameShown);
  const saved = await env.DB.prepare("SELECT preferences_json AS prefs FROM profiles WHERE discord_id = ?").bind(account.discordId).first();
  const { mode, parts, runsPublic } = profileVisibility(isPublic ? 1 : 0, saved?.prefs);
  return json({ ok: true, profile: { displayName, bio: bio || null, isPublic, visibility: mode, publicParts: parts, runsPublic, nameShown: nameShownOf(saved?.prefs), findableByName, showPresence, listedInSearch, publicId: isPublic ? publicId : null, updatedAt: now } });
}

// ---------------------------------------------------------------- profile overview
// Everything the owner's profile gathers: linked characters, leaderboard standing and collection progress.
// Profiles are private, so this is only ever the signed-in owner's own overview.

// Parsed once per content bucket binding and version of the file (new data under the same release: parsed again).
const checklistCache = new WeakMap();

// The release checklist gives the totals and Lumen amounts; without it the overview still counts flags.
async function releaseChecklist(env) {
  if (String(env.CONTENT_RELEASE_ENABLED || "").toLowerCase() !== "true" || !env.CONTENT) return null;
  return keptForFileVersion(checklistCache, env, "data/checklist_data.json", async () => {
    const key = `releases/${CONTENT_RELEASE}/data/checklist_data.json`;
    const object = await env.CONTENT.get(key)
      || await materializeReleaseData(key, env)
      || await env.CONTENT.get(`releases/${ASSET_FALLBACK_RELEASE}/data/checklist_data.json`);
    return object ? new Response(object.body).json() : null;
  });
}

// The lists the game itself keeps (checklist_collections.json), as the profile counts them: only ids, and for clothes
// whose character wears them and their Style Points. The file is 440 KB with every name and picture; this is kept instead.
const collectionListsCache = new WeakMap();
const COLLECTION_LISTS = [
  ["badges", ["badge"]], ["titles", ["title"]], ["egg-showcase", ["egg"]], ["home-index", ["home"]], ["wardrobe", ["wear"]],
  ["avatars", ["avatar", "frame", "card"]], ["journal", ["page"]],
];

export function collectionLists(data) {
  if (!Array.isArray(data?.entries)) return null;
  const listOf = new Map(COLLECTION_LISTS.flatMap(([id, kinds]) => kinds.map((kind) => [kind, id])));
  const lists = Object.fromEntries(COLLECTION_LISTS.map(([id]) => [id, new Map()]));
  for (const entry of data.entries) {
    const id = String(entry?.id || "");
    lists[listOf.get(id.split(":", 1)[0])]?.set(id, { id, body: entry.body || "", points: Number(entry.points) || 0 });
  }
  return Object.fromEntries(Object.entries(lists).map(([id, rows]) => [id, [...rows.values()]]));
}

async function releaseCollections(env) {
  if (String(env.CONTENT_RELEASE_ENABLED || "").toLowerCase() !== "true" || !env.CONTENT) return null;
  return keptForFileVersion(collectionListsCache, env, "data/checklist_collections.json", async () => {
    const object = await env.CONTENT.get(`releases/${CONTENT_RELEASE}/data/checklist_collections.json`)
      || await env.CONTENT.get(`releases/${ASSET_FALLBACK_RELEASE}/data/checklist_collections.json`);
    return object ? collectionLists(await new Response(object.body).json()) : null;
  });
}

// How much of each list is ticked, in the Checklists page's order. Ids no list has don't count. A piece of clothing is for
// a female character, a male one or both: the pieces for both count, and those of the side with more ticks (none: the larger).
function collectionListTotals(completed, checklist, lists, changes) {
  const has = (row) => completed.has(row.id);
  const sum = (rows) => rows.reduce((total, row) => total + row.points, 0);
  // the Journal counts pages, as the game does: a find can hold several, and one page can lie in several places
  const journal = new Map();
  for (const entry of checklist.entries) {
    if (entry?.category !== "journal" || entry.counts_toward_total === false) continue;
    for (const state of entry.completion_states || []) {
      const id = String(state?.id || "").trim();
      if (!id || state.counts_toward_total === false) continue;
      const done = completionStateDone(state, id, completed, changes);
      for (const page of entry.journal_pages?.length ? entry.journal_pages : [id]) journal.set(page, journal.get(page) || done);
    }
  }
  return COLLECTION_LISTS.map(([id]) => {
    let rows = lists[id];
    if (id === "wardrobe") {
      const sides = ["f", "m"].map((body) => rows.filter((row) => row.body === body))
        .sort((a, b) => b.filter(has).length - a.filter(has).length || b.length - a.length);
      rows = [...rows.filter((row) => row.body !== "f" && row.body !== "m"), ...sides[0]];
      return { id, done: rows.filter(has).length, total: rows.length, points: sum(rows.filter(has)), pointsTotal: sum(rows) };
    }
    const pinned = id === "journal" ? [...journal.values()] : [];
    return { id, done: rows.filter(has).length + pinned.filter(Boolean).length, total: rows.length + pinned.length };
  });
}

function completionQuantity(state) {
  const value = Number(state?.quantity ?? 1);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 1;
}

// Is this checklist state done, by its id or by one it had before (legacy_completion_ids)? The explorer's own rule
// (migrateChecklistCompletionIds): an untick of the new id made since the old one's tick wins.
function completionStateDone(state, id, completed, changes) {
  if (completed.has(id)) return true;
  const old = (state.legacy_completion_ids || []).map((oldId) => String(oldId || "").trim()).filter((oldId) => completed.has(oldId));
  if (!old.length) return false;
  const tickedAt = Math.max(...old.map((oldId) => changes[oldId]?.[1] || 0));
  const lastChange = changes[id];
  return !(lastChange?.[0] === 0 && lastChange[1] >= tickedAt);
}

// Collection progress from completion flags: Aniilog standard/sparkling, special records, Lumens and map pins.
// changes: the change log kept with them (completedChanges). lists: collectionLists; without it the summary has no `lists`.
export function collectionSummary(completedIds, checklist = null, changes = {}, lists = null) {
  const completed = new Set(completedIds || []);
  const flagged = (pattern) => [...completed].filter((id) => pattern.test(id)).length;
  const summary = {
    aniilog: {
      standard: flagged(/^aniimo:[^:]+:standard$/u),
      sparkling: flagged(/^aniimo:[^:]+:sparkling$/u),
      forms: null,
      sparklingForms: null,                  // fewer: some forms have no Sparkling, or one that doesn't count
      special: flagged(/^aniimo-special:[^:]+:seen$/u),
      specialTotal: null,
    },
    lumens: { sources: flagged(/^amber:.+:collected$/u), sourceTotal: null, collected: null, total: null },
    pins: { collected: flagged(/^pin:.+:collected$/u) },
  };
  if (!checklist || !Array.isArray(checklist.entries)) return summary;
  const forms = checklist.entries.filter((entry) => entry?.category === "aniimo" && entry.counts_toward_total !== false);
  summary.aniilog.forms = forms.length;
  // the Sparkling of an Aniimo with Transmog (Irisalis, Tempestra) can be ticked but doesn't count, as in the game's Aniilog
  const sparklings = forms.flatMap((entry) => (entry.completion_states || []).filter((state) => /:sparkling$/u.test(state?.id)));
  const extras = sparklings.filter((state) => state.counts_toward_total === false);
  summary.aniilog.sparklingForms = sparklings.length - extras.length;
  summary.aniilog.sparkling -= extras.filter((state) => completed.has(state.id)).length;
  // a "choose one" group (Lunara or Helion) is one record, as on the Checklists page
  if (Array.isArray(checklist.special_entries)) {
    const record = (entry) => entry.choice_group || entry.id;
    const done = checklist.special_entries.filter((entry) => (entry.completion_states || []).some((state) => completed.has(state.id)));
    summary.aniilog.special = new Set(done.map(record)).size;
    summary.aniilog.specialTotal = new Set(checklist.special_entries.map(record)).size;
  }
  const seen = new Set();
  // Lumin Amber as the Checklists page counts it: a row the file leaves out of the total (a puzzle without Amber, a
  // find listed twice) isn't counted, and a region stops at the game's own cap (Breezy Plains: 200)
  const lumens = { sources: 0, sourceTotal: 0, collected: 0, total: 0 };
  const regions = new Map();
  for (const entry of checklist.entries) {
    if (entry?.category !== "ambers" || entry.counts_toward_total === false) continue;
    const region = regions.get(entry.map_id) || { collected: 0, total: 0 };
    regions.set(entry.map_id, region);
    for (const state of entry.completion_states || []) {
      const id = String(state?.id || "").trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      lumens.sourceTotal += 1;
      region.total += completionQuantity(state);
      if (completionStateDone(state, id, completed, changes)) {
        lumens.sources += 1;
        region.collected += completionQuantity(state);
      }
    }
  }
  for (const [map, region] of regions) {
    const cap = checklist.lumin_region_caps?.[map] ?? Infinity;
    lumens.collected += Math.min(region.collected, cap);
    lumens.total += Math.min(region.total, cap);
  }
  summary.lumens = lumens;
  if (lists) summary.lists = collectionListTotals(completed, checklist, lists, changes || {});
  return summary;
}

// The owner's best entry on each board (as the board shows it) and its position among every player on that board.
// Interlink boss boards rank per boss, Egg Heist per season, the rest across everyone. sort: another of the board's
// sorts (Egg Heist matches by fastest escape), ranked as the board ranks it with that sort.
// The rows and their order are the board's own (boardRowsSql, as leaderboardEntries lists them: linked players, a
// teammate credited with a run, one row per player), ranked within each board the profile links to (a boss, an Egg
// Heist season, a Sim season's trial and difficulty), so a profile never shows another place than the board.
async function boardStandings(env, discordId, kind, sort = null) {
  const sortKey = sort && Object.hasOwn(LEADERBOARD_SORTS, sort) ? sort : LEADERBOARD_DEFAULT_SORT[kind];
  const where = ["s.kind = ?", "s.status = 'visible'", onBoards(false)];
  if (kind === "eggheist_season") where.push("s.cycle IS NOT NULL");
  // a run whose boss wasn't recognised can't stand on a boss's board (it was a second row beside the real one)
  if (kind === "interlink_run" || kind === "interlink_best") where.push("s.boss_id IS NOT NULL");
  const { filtered, orderBy } = boardRowsSql(kind, sortKey, LEADERBOARD_SORTS[sortKey], where,
    { cycles: sortKey === "clear_time_s" && kind === "interlink_run" ? await interlinkCycles(env) : [] });
  const group = kind === "interlink_run" || kind === "interlink_best" ? "boss_id" : kind === "eggheist_season" ? "cycle"
    : kind === "sim_run" ? "cycle, trial, difficulty" : "kind";
  const { results } = await env.DB.prepare(
    `SELECT * FROM (SELECT f.*, ROW_NUMBER() OVER (PARTITION BY ${group} ORDER BY ${orderBy("")}, created_at ASC) AS position,
         COUNT(*) OVER (PARTITION BY ${group}) AS players
       FROM (${filtered}) f)
     WHERE who = ?
     ORDER BY ${kind === "eggheist_season" ? "cycle DESC" : kind === "sim_run" ? "cycle DESC, trial, difficulty" : group !== "kind" ? "boss_name, boss_id" : "position"}`,
  ).bind(kind, discordId).all();
  return (results || []).map((row) => ({
    position: Number(row.position),
    players: Number(row.players),
    submissionId: row.submission_id,
    character: row.teammate || row.characterName || null,
    gameUid: row.teammate ? row.teammate_uid : row.game_uid,
    cycle: row.cycle,
    boss: row.boss_id == null ? null : { id: row.boss_id, name: row.boss_name, level: row.boss_level },
    score: row.score,
    seasonRank: row.rank_tier == null ? null : { tier: row.rank_tier, subtier: row.rank_subtier, name: row.rank_name },
    seasonProgress: kind === "eggheist_season" ? seasonProgress(row.extra_json) : null,
    stars: row.stars,
    clearTimeS: row.clear_time_s,
    floors: row.floors,
    partySize: row.party_size,
    ...(kind === "sim_run" ? { trial: row.trial || null, trialName: row.trial ? simStageName(row.trial, row.difficulty, row.cycle) : null } : {}),
    ...(kind === "sim_run" || kind === "eggheist_match" ? { difficulty: row.difficulty || null } : {}),
    ...(kind === "eggheist_match" ? { defeats: row.defeats ?? null, cleared: row.cleared == null ? null : Boolean(row.cleared) } : {}),
    playedAt: row.played_at,
  }));
}

// An Egg Heist season entry's progress for the profile, from what the app read in the game (its `extra`): where the
// next rank starts (Rank Info "1319/2370"), the last match's gain and the bar after it ("1337/1350 +18"). Only these
// fields, and only whole numbers, ever leave the server.
function seasonProgress(extraJson) {
  const extra = parseJsonColumn(extraJson) || {};
  const whole = (value) => (Number.isInteger(value) && value >= 0 && value < 1e9 ? value : null);
  const bar = Array.isArray(extra.bar) && extra.bar.length === 2 && extra.bar.every((v) => whole(v) != null) ? extra.bar : null;
  const progress = { nextRankAt: whole(extra.nextRankAt), lastGain: Number.isInteger(extra.lastGain) && Math.abs(extra.lastGain) < 1e9 ? extra.lastGain : null, bar, barAt: bar && Number.isInteger(extra.barAt) && extra.barAt > 0 && extra.barAt < 1e10 ? extra.barAt : null };
  return Object.values(progress).some((v) => v != null) ? progress : null;
}

// The account's main character: the one it picked (profiles.main_game_uid, while still linked to it), else the most
// recently seen character proven in the game menu, else the most recently seen one. Null without characters.
async function mainCharacter(env, discordId) {
  return env.DB.prepare(
    `SELECT gc.game_uid AS gameUid, gc.character_name AS name, gc.verified_at IS NOT NULL AS verified,
       gc.game_uid = p.main_game_uid AS picked
     FROM game_characters gc LEFT JOIN profiles p ON p.discord_id = gc.discord_id
     WHERE gc.discord_id = ?
     ORDER BY gc.game_uid = p.main_game_uid DESC, gc.verified_at IS NOT NULL DESC, gc.last_seen_at DESC LIMIT 1`,
  ).bind(discordId).first();
}

// The collection progress a profile shows: its main character's checklists (kept per UID), else the account's.
async function profileProgressRow(env, discordId, main) {
  return (main && await storedProgressRow(env, { uid: main.gameUid, discordId })) || storedProgressRow(env, discordId);
}

// PUT /api/profile/main {gameUid}: pick the main character (one of the account's), or null for automatic.
async function setMainCharacter(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  let body;
  try {
    body = await readJsonBody(request, 256);
  } catch (error) {
    return json({ error: error.message }, 400);
  }
  const gameUid = body.gameUid === null ? null : boundedText(body.gameUid, 24, /^\d+$/u);
  if (gameUid === undefined) return json({ error: "gameUid must be a game UID or null." }, 400);
  if (gameUid && !await env.DB.prepare("SELECT 1 AS ok FROM game_characters WHERE game_uid = ? AND discord_id = ?")
    .bind(gameUid, account.discordId).first()) return json({ error: "That character isn't linked to this account." }, 404);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    `INSERT INTO profiles (discord_id, display_name, bio, is_public, public_id, created_at, updated_at, main_game_uid)
     VALUES (?, NULL, NULL, 1, lower(hex(randomblob(8))), ?, ?, ?)
     ON CONFLICT(discord_id) DO UPDATE SET main_game_uid = excluded.main_game_uid, updated_at = excluded.updated_at`,
  ).bind(account.discordId, now, now, gameUid).run();
  return json({ ok: true, main: await mainCharacter(env, account.discordId) });
}

// The saved progress of a profileProgressRow; null when there is none or it can't be read.
function savedProgress(row) {
  try {
    return row ? progressPayload(JSON.parse(row.dataJson)) : null;
  } catch {
    return null;
  }
}

async function ownProfileOverview(request, env) {
  const account = await currentAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  const [profile, characters, main] = await Promise.all([
    env.DB.prepare(
      "SELECT display_name AS displayName, bio, is_public AS isPublic, public_id AS publicId, preferences_json AS prefs, created_at AS joinedAt FROM profiles WHERE discord_id = ?",
    ).bind(account.discordId).first(),
    env.DB.prepare(
      `SELECT game_uid AS gameUid, character_name AS name, last_seen_at AS lastSeenAt, json_extract(stats_json, '$.level') AS level, json_extract(stats_json, '$.exp') AS exp,
         json_extract(stats_json, '$.expNeeded') AS expNeeded,
         json_extract(stats_json, '$.gender') AS gender, json_extract(stats_json, '$.server') AS server
       FROM game_characters WHERE discord_id = ? ORDER BY last_seen_at DESC`,
    ).bind(account.discordId).all(),
    mainCharacter(env, account.discordId),
  ]);
  const ownProgress = await profileProgressRow(env, account.discordId, main);
  const progress = savedProgress(ownProgress);
  // Board positions follow the leaderboard gate: hidden while leaderboards are a preview the owner can't read.
  // Trophies (each personal best with its place on the board) go with the standing.
  let leaderboards = null;
  let trophies = null;
  if (leaderboardAllowed(account, env)) ({ leaderboards, trophies } = await profileBoards(env, account.discordId));
  return json({
    profile: {
      // the owner's own page: their display name, or their Discord name (with the logo) when they picked it
      ...(nameShownOf(profile?.prefs) === "discord"
        ? { displayName: account.globalName || account.username, nameSource: "discord" }
        : { displayName: profile?.displayName || account.globalName || account.username }),
      bio: profile?.bio || null,
      avatarUrl: account.avatarUrl,
      isPublic: Number(profile?.isPublic || 0) === 1,
      visibility: profileVisibility(profile?.isPublic, profile?.prefs).mode,
      runsPublic: profileVisibility(profile?.isPublic, profile?.prefs).runsPublic,
      ...(Number(profile?.isPublic || 0) === 1 && profile?.publicId ? { publicId: profile.publicId } : {}),
      // the main character's game UID: the profile link's address (?profile=<UID>)
      profileUid: main?.gameUid || null,
      joinedAt: Number(profile?.joinedAt) || null,
    },
    layout: storedProfileLayout(profile?.prefs),
    page: storedProfilePage(profile?.prefs),           // null: the player hasn't made one yet
    // the owner gets every trophy, and which ones visitors don't see
    hiddenTrophies: storedHiddenTrophies(profile?.prefs),
    characters: (characters.results || []).map(({ level, gender, server, exp, expNeeded, ...row }) => ({ ...row, ...characterDetails({ level, gender, server, exp, expNeeded }) })),
    main: main ? { gameUid: main.gameUid, name: main.name, picked: Boolean(main.picked) } : null,
    presence: await profilePresence(env, account.discordId),
    leaderboards,
    trophies,
    photos: await profilePhotos(env, account.discordId, true),
    ...(await characterStats(env, main)),
    collection: collectionSummary(progress?.completed, await releaseChecklist(env), progress?.completedChanges, await releaseCollections(env)),
    progressUpdatedAt: ownProgress ? Number(ownProgress.updatedAt) : null,
  });
}

// A profile its owner made public: name, about, characters, board standing and collection progress. No Discord
// identity (id, username, avatar). Private or unknown ids are a plain 404.
// Finds public profiles by a character name (part of it) or a game UID (all of it, or its start), and by the display
// name of owners who opted in to that. Only profiles their owners made public, and only what a public profile shows.
// Several at once ("ann; ben"): what each finds, taken in turns so one common name can't crowd out the others; a
// player found by two of them is listed once, with the characters both found.
const PROFILE_RESULTS = 10;
async function searchProfiles(request, env) {
  const searches = [...new Set(searchParts(new URL(request.url).searchParams.get("q")))].filter((q) => q.length >= 2 && q.length <= 40);
  const lists = await Promise.all(searches.map((q) => findProfiles(env, q)));
  const found = new Map();
  for (let at = 0; at < PROFILE_RESULTS; at += 1) {
    for (const entry of lists.map((list) => list[at]).filter(Boolean)) {
      const known = found.get(entry.publicId);
      if (!known) found.set(entry.publicId, entry);
      else known.characters.push(...entry.characters.filter((character) => !known.characters.some((one) => one.gameUid === character.gameUid)));
    }
  }
  return json({ results: [...found.values()].slice(0, searches.length > 1 ? 2 * PROFILE_RESULTS : PROFILE_RESULTS) });
}
async function findProfiles(env, q) {
  const byUid = /^\d{4,24}$/u.test(q);
  const like = `%${q.toLowerCase().replace(/[\\%_]/gu, (c) => `\\${c}`)}%`;
  const { results } = await env.DB.prepare(
    `SELECT p.public_id AS publicId, gc.character_name AS name, gc.game_uid AS gameUid, ${discordNameSql("p.discord_id")} AS discordName
     FROM game_characters gc JOIN profiles p ON p.discord_id = gc.discord_id
     WHERE ${LISTED_PROFILE} AND gc.character_name IS NOT NULL
       AND ${byUid ? "gc.game_uid LIKE ?" : "LOWER(gc.character_name) LIKE ? ESCAPE '\\'"}
     ORDER BY gc.last_seen_at DESC LIMIT 30`,
  ).bind(byUid ? `${q}%` : like).all();
  const named = byUid ? { results: [] } : await env.DB.prepare(
    `SELECT p.public_id AS publicId, CASE WHEN p.findable_by_name = 1 THEN p.display_name END AS displayName,
       ${discordNameSql("p.discord_id")} AS discordName,
       (SELECT json_group_array(json_object('name', gc.character_name, 'gameUid', gc.game_uid)) FROM game_characters gc
        WHERE gc.discord_id = p.discord_id AND gc.character_name IS NOT NULL) AS charactersJson
     FROM profiles p
     WHERE ${LISTED_PROFILE} AND ((p.findable_by_name = 1 AND LOWER(p.display_name) LIKE ?1 ESCAPE '\\')
       OR LOWER(${discordNameSql("p.discord_id")}) LIKE ?1 ESCAPE '\\')
     ORDER BY p.updated_at DESC LIMIT 10`,
  ).bind(like).all();
  const seen = new Map();
  for (const row of named.results || []) {
    let characters = [];
    try { characters = JSON.parse(row.charactersJson || "[]"); } catch { characters = []; }
    seen.set(row.publicId, { publicId: row.publicId, ...(row.discordName ? { displayName: row.discordName, nameSource: "discord" }
      : { displayName: row.displayName }), characters });
  }
  const byName = new Set(seen.keys());
  for (const row of results || []) {
    const entry = seen.get(row.publicId) || { publicId: row.publicId, ...(row.discordName ? { displayName: row.discordName, nameSource: "discord" } : {}), characters: [] };
    if (!byName.has(row.publicId)) entry.characters.push({ name: row.name, gameUid: row.gameUid });
    seen.set(row.publicId, entry);
  }
  return [...seen.values()].slice(0, PROFILE_RESULTS);
}

// The name a public profile goes by: its display name when its owner lets players find them by it, else its main
// character's (as mainCharacter picks it). For SQL over profiles p.
const PUBLIC_NAME_SQL = `COALESCE(CASE WHEN p.findable_by_name = 1 THEN p.display_name END,
  (SELECT gc.character_name FROM game_characters gc WHERE gc.discord_id = p.discord_id AND gc.character_name IS NOT NULL
   ORDER BY gc.game_uid IS (SELECT main.main_game_uid FROM profiles main WHERE main.discord_id = gc.discord_id) DESC,
     gc.verified_at IS NOT NULL DESC, gc.last_seen_at DESC LIMIT 1), 'Pathfinder')`;

// GET /api/profiles/directory: the Profiles page's Recently joined (public profiles, newest first) and Online now
// (public profiles showing their status). Players online with a private profile are only counted, never named.
async function profilesDirectory(env) {
  const now = Math.floor(Date.now() / 1000);
  const fresh = now - PRESENCE_FRESH_S;
  const onlineListed = `${LISTED_PROFILE} AND COALESCE(p.show_presence, 1) = 1
         AND EXISTS (SELECT 1 FROM game_characters gc WHERE gc.discord_id = p.discord_id AND gc.presence_at > ?1
           AND gc.presence_state IN ('online', 'afk'))`;
  const [recent, online, others, counts] = await Promise.all([
    env.DB.prepare(
      // only players with a name to show: an account with no character read yet and no Discord name picked would only
      // read "Pathfinder" (the owner, 3 Dec); it still counts in joinedThisWeek
      `SELECT * FROM (SELECT p.public_id AS publicId, ${PUBLIC_NAME_SQL} AS name, ${discordNameSql("p.discord_id")} AS discordName,
         p.created_at AS joinedAt FROM profiles p WHERE ${LISTED_PROFILE})
       WHERE discordName IS NOT NULL OR name <> 'Pathfinder' ORDER BY joinedAt DESC LIMIT 8`,
    ).all(),
    env.DB.prepare(
      `SELECT p.public_id AS publicId, ${PUBLIC_NAME_SQL} AS name, ${discordNameSql("p.discord_id")} AS discordName,
         CASE WHEN EXISTS (SELECT 1 FROM game_characters gc WHERE gc.discord_id = p.discord_id AND gc.presence_at > ?1
           AND gc.presence_state = 'online') THEN 'online' ELSE 'afk' END AS state
       FROM profiles p
       WHERE ${onlineListed}
       ORDER BY state = 'online' DESC, p.updated_at DESC LIMIT 24`,
    ).bind(fresh).all(),
    env.DB.prepare(
      `SELECT COUNT(DISTINCT gc.discord_id) AS count FROM game_characters gc LEFT JOIN profiles p ON p.discord_id = gc.discord_id
       WHERE gc.presence_at > ? AND gc.presence_state IN ('online', 'afk') AND NOT COALESCE(${LISTED_PROFILE}, 0)`,
    ).bind(fresh).first(),
    // the sidebar's one-line summary on phones: everyone online (listed or only counted) and accounts made this week
    env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM profiles p WHERE ${onlineListed}) AS listedOnline,
         (SELECT COUNT(*) FROM profiles WHERE created_at > ?2) AS joinedThisWeek`,
    ).bind(fresh, now - 7 * 86400).first(),
  ]);
  // a player's name as they chose it: the Discord name (marked) only for those who picked it
  const named = ({ discordName, name, ...row }) => ({ ...row, name: discordName || name, ...(discordName ? { nameSource: "discord" } : {}) });
  return json({
    recent: (recent.results || []).map((row) => named({ ...row, joinedAt: Number(row.joinedAt) || null })),
    online: { players: (online.results || []).map(named), others: Number(others?.count || 0) },
    counts: { online: Number(counts?.listedOnline || 0) + Number(others?.count || 0), joinedThisWeek: Number(counts?.joinedThisWeek || 0) },
  });
}

// ---------------------------------------------------------------- Battle History
// Every record a player has: the ones they sent, newest first, plus Interlink runs a teammate's app sent with this
// player's proven UID in the party (as CREDITED_RUNS credits them; a run both sent shows once, as their own). The
// boards stay best-per-player; this is the whole record. It follows the profile: the owner's own, or a public
// profile's for anyone. Names as on screen, a profile link only for public profiles, never a UID.
const HISTORY_PAGE = 20;
const HISTORY_PAGE_SIZES = Object.freeze([20, 30, 50]);
// My runs' search box (the owner's own view only): every word has to match something about the run - the boss, the
// trial or rank, a teammate's name (Battle Data or the Party screen), a lead Aniimo (as sent, or as the Party picture
// showed it: extra.leads), the mode, or the day it was played (in the viewer's time zone, ?zone= and ?tz=:
// "2026-11-03", "Nov", "November 3"). Never a UID. "boss; name" finds the runs that match either search; the words of
// all of them together are capped, which keeps the query well inside D1's limits (100 values, 100 KB).
const HISTORY_SEARCH_WORDS = 18;
const HISTORY_MODE_WORDS = Object.freeze({ interlink: "holo-battle interlink", sim: "holo-battle sim simulation trial training", eggheist: "egg heist eggheist" });
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// A two-boss fight is found by either boss: its runs are stored under the first one's name (list: the weeks), in the
// weeks where that boss was half of the pair.
// the viewer's time zone: ?zone= its name, ?tz= today's minutes east of UTC for a zone the server doesn't know
const clockOf = (params) => viewerClock({ zone: params.get("zone") || "", minutes: Number.parseInt(params.get("tz") || "0", 10) });
function historySearch(params, binds, list = []) {
  const fights = fightsOf(list);
  const pairs = [...fights].flatMap(([id, kinds]) => [...kinds].filter(([other]) => other)
    .map(([other, { second }]) => ({ sql: fightSql(fights, `${id}-${other}`), second: second.name.toLowerCase() }))).filter((pair) => pair.sql);
  let left = HISTORY_SEARCH_WORDS;
  const searches = searchParts(params.get("q")).map((part) => {
    const words = part.slice(0, 80).toLowerCase().split(/\s+/u).filter(Boolean).slice(0, Math.min(6, left)).map((word) => word.slice(0, 40));
    left -= words.length;
    return words;
  }).filter((words) => words.length);
  if (!searches.length) return [];
  const local = `at + ${clockOf(params).sql("at")}, 'unixepoch'`;
  const day = `strftime('%Y-%m-%d', ${local}) || ' ' || (CASE strftime('%m', ${local}) ${MONTH_NAMES.map((name, i) => `WHEN '${String(i + 1).padStart(2, "0")}' THEN '${name}'`).join(" ")} END)
    || ' ' || CAST(strftime('%d', ${local}) AS INTEGER)`;
  const like = (n) => `LIKE ?${n} ESCAPE '\\'`;
  const names = (column, path, n, field = "name") => `EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(${column}) THEN ${column} END, '${path}') item
    WHERE json_extract(item.value, '$.${field}') ${like(n)})`;
  const matches = (word) => {
    const n = binds.push(`%${word.replace(/[\\%_]/gu, (c) => `\\${c}`)}%`);
    const modes = Object.entries(HISTORY_MODE_WORDS).filter(([, text]) => text.includes(word)).map(([mode]) => `'${mode}'`);
    const paired = pairs.filter((pair) => pair.second.includes(word)).map((pair) => ` OR ${pair.sql}`).join("");
    return `(${["boss_name", "rank_name", "trial", "difficulty"].map((column) => `${column} ${like(n)}`).join(" OR ")}${paired}
      OR ${names("players_json", "$", n)} OR ${names("extra_json", "$.lineup", n)}
      OR ${names("extra_json", "$.lineup", n, "aniimo")} OR ${names("extra_json", "$.leads.cards", n)}
      OR (${day}) ${like(n)}${modes.length ? ` OR mode IN (${modes.join(", ")})` : ""}${"menu best".includes(word) ? " OR kind = 'interlink_best'" : ""})`;
  };
  return [`(${searches.map((words) => `(${words.map(matches).join(" AND ")})`).join(" OR ")})`];
}
// aLogs' Party-screen lineup (extra.lineup) as the site passes it on: for every player, slot, name, AI, and when read
// their lead Aniimo, its level, CP and team comp; self marks the player who sent the run.
function publicLineup(lineup) {
  if (!Array.isArray(lineup)) return null;
  const text = (value) => (typeof value === "string" ? value.slice(0, 40) : undefined);
  const level = (value) => (Number.isInteger(value) && value >= 1 && value <= 999 ? value : undefined);
  // the Party screen's slot, 0-3 (seat 1-4): 0 is the first seat, kept
  const slot = (value) => (Number.isInteger(value) && value >= 0 && value <= 3 ? value : undefined);
  return lineup.slice(0, 4).filter((item) => item && typeof item === "object").map((item) => JSON.parse(JSON.stringify({
    slot: slot(item.slot), name: text(slotIsBot(item, lineup) ? botName(item.name) : item.name), ai: slotIsBot(item, lineup), self: item.self === true || undefined,
    // every player's lead, its level and CP, and the team they went in with (public, the owner's decision)
    aniimo: text(item.aniimo) ?? text(item.lead?.name) ?? text(item.lead), aniimoLevel: level(item.aniimoLevel) ?? level(item.lead?.level),
    cp: Number.isInteger(item.cp) && item.cp >= 0 && item.cp <= 10000000 ? item.cp : undefined,
    // [{ aniimo | name, aniimoLevel | level, cp }] or names
    team: Array.isArray(item.team) ? item.team.slice(0, 6).map((member) => (typeof member === "string" ? { aniimo: text(member) } : {
      aniimo: text(member?.aniimo) ?? text(member?.name), aniimoLevel: level(member?.aniimoLevel) ?? level(member?.level),
      cp: Number.isInteger(member?.cp) && member.cp >= 0 && member.cp <= 10000000 ? member.cp : undefined,
    })).filter((member) => member.aniimo) : undefined,
  })));
}
// aLogs' Holo-Battle Sim setup (extra.setup, from the Victory screen and the gizmo row) as the boards pass it on: the
// team (MVP marked) and the MVP's shares, the Training Style, core and Alpha Transformation, each gizmo series with
// its count and the gizmos picked (or `picked` alone when the row's icons weren't matched), and the coins. Any part
// can be missing; only text and numbers in range go out.
// read: extra.simForms, the forms staff read off the run's Victory picture (saveSimForms): each one goes to the first
// Aniimo of that name with no form of its own (what aLogs sent wins); the ones left (an Aniimo whose card wasn't read,
// shown from the Training Details party) are listed as formsRead.
const SIM_FORM_KEY = /^\d{5,9}$/u;
function publicSimSetup(setup, read = null) {
  if (!setup || typeof setup !== "object" || Array.isArray(setup)) return null;
  const text = (value, max = 40) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined);
  const whole = (value, max) => (Number.isInteger(value) && value >= 0 && value <= max ? value : undefined);
  const list = (value, max) => (Array.isArray(value) ? value.slice(0, max).filter((item) => item && typeof item === "object") : []);
  const gizmo = (item) => ({ name: text(item.name, 60), series: text(item.series, 24), rarity: text(item.rarity, 20) });
  const shares = setup.mvpShares && typeof setup.mvpShares === "object" ? setup.mvpShares : {};
  const share = (value) => (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? value : undefined);
  const clean = JSON.parse(JSON.stringify({
    // name: the species (aLogs reads it from the card's art since 0.1.37, 14 Nov); nickname: the card's own text when the
    // player renamed it; form: the key of the card art that fits (aLogs 0.1.39 B8+; the game has one per form)
    team: list(setup.team, 5).map((member) => ({ name: text(member.name), nickname: text(member.nickname, 24),
      level: whole(member.level, 999) || undefined, mvp: member.mvp === true || undefined,
      form: SIM_FORM_KEY.test(String(member.form ?? "")) ? String(member.form) : undefined }))
      .filter((member) => member.name),
    mvpShares: { damage: share(shares.damage), taken: share(shares.taken), healing: share(shares.healing) },
    style: SIM_RULES.styles.includes(setup.style) ? setup.style : undefined,
    core: text(setup.core),
    transform: text(setup.transform),
    gizmos: list(setup.gizmos, 12).map((row) => ({ series: text(row.series, 24), count: whole(row.count, 99),
      picked: list(row.picked, 30).map(({ series: _series, ...item }) => gizmo(item)).filter((item) => item.name) })).filter((row) => row.series),
    picked: list(setup.picked, 40).map(gizmo).filter((item) => item.name),
    coins: whole(setup.coins, 1e9),
    // the Training Details screen (aLogs 0.1.39+): the trial, level and difficulty, the style, and the party's five
    // slots with their CP, the one that didn't fight marked swap; mismatch: what disagreed with the Victory screen
    prep: setup.prep && typeof setup.prep === "object" && !Array.isArray(setup.prep) ? {
      trial: text(setup.prep.trial, 60), level: whole(setup.prep.level, 200), difficulty: text(setup.prep.difficulty, 24),
      style: SIM_RULES.styles.includes(setup.prep.style) ? setup.prep.style : undefined,
      party: list(setup.prep.party, 5).map((member) => ({ slot: whole(member.slot, 5) || undefined, name: text(member.name),
        cp: whole(member.cp, 10000000), swap: member.swap === true || undefined })),
      mismatch: Array.isArray(setup.prep.mismatch) ? setup.prep.mismatch.filter((item) => ["trial", "difficulty"].includes(item)) : undefined,
    } : undefined,
  }));
  if (clean.prep && !clean.prep.mismatch?.length) delete clean.prep.mismatch;
  const forms = Array.isArray(read?.forms) ? read.forms.filter((item) => typeof item?.name === "string" && SIM_FORM_KEY.test(String(item.form ?? ""))) : [];
  const left = [];
  for (const item of forms) {
    const member = (clean.team || []).find((m) => m.name === item.name && !m.form);
    if (member) member.form = String(item.form);
    else left.push({ name: item.name, form: String(item.form) });
  }
  if (left.length) clean.formsRead = left;
  for (const [key, value] of Object.entries(clean)) {
    if ((Array.isArray(value) && !value.length) || (value && typeof value === "object" && !Object.keys(value).length)) delete clean[key];
  }
  for (const row of clean.gizmos || []) if (!row.picked.length) delete row.picked;
  return Object.keys(clean).length ? clean : null;
}
// Copies of one shared run (extra.sharedRun): a player's own copy (sent by their account) is the one their app read
// best, so wherever one of several copies is shown for a player - their board row and its proof, a best, the history,
// the Party screen's lineup - their own copy comes first, then the newest aLogs build (aLogs-0.1.37+rc.13 is newer than
// +rc.12, and the 0.1.37 release newer than its RCs), then the order used before (the owner, 14 Nov: a teammate's app
// misread names that the player's own copy had right).
export function clientVersionRank(version) {
  const match = /^(?:[^-]*-)?(\d+)\.(\d+)\.(\d+)(?:\+rc\.(\d+))?/u.exec(String(version || ""));
  if (!match) return -1;
  const [, major, minor, patch, rc] = match.map(Number);
  return major * 1e12 + minor * 1e8 + patch * 1e4 + (match[4] == null ? 9999 : Math.min(rc, 9998));
}
// the same rank in SQL, for ORDER BY
function clientVersionSql(column) {
  const tail = (text) => `substr(${text}, instr(${text}, '.') + 1)`;
  const core = `substr(${column}, instr(${column}, '-') + 1)`;
  return `COALESCE(CAST(${core} AS INTEGER) * 1000000000000 + CAST(${tail(core)} AS INTEGER) * 100000000
    + CAST(${tail(tail(core))} AS INTEGER) * 10000
    + CASE WHEN instr(${column}, '+rc.') > 0 THEN MIN(CAST(substr(${column}, instr(${column}, '+rc.') + 4) AS INTEGER), 9998) ELSE 9999 END, -1)`;
}
// which copies are one run (a run nobody else sent is its own group), and the order of a row's copies: its player's
// (who's) own copy, then the newest build
const COPY_GROUP = (alias) => `COALESCE(json_extract(${alias}.extra_json, '$.sharedRun'), ${alias}.submission_id)`;
const OWN_COPY_FIRST = (alias) => `(${alias}.discord_id = ${alias}.who) DESC, ${clientVersionSql(`${alias}.client_version`)} DESC`;
// CREDITED_RUNS with each row's run_first: when the first copy of its run reached AniiLogs (the "first to get there"
// tiebreak, so a player's own copy can win over a teammate's copy of the same run without passing an earlier run)
// oneBoard: only one Interlink week and boss (binds: cycle, boss id): every copy of a run is on its run's week and boss
// (runCopies), so run_first is the same and far fewer rows are read
const CREDITED_COPIES = (oneBoard = false, kinds = null) => (oneBoard
  ? `(SELECT cc.*, MIN(cc.created_at) OVER (PARTITION BY ${COPY_GROUP("cc")}) AS run_first
  FROM ${creditedRuns(kinds)} cc WHERE cc.cycle = ? AND cc.boss_id = ?)`
  // every board: the first arrivals on their own (every credited row's copy is in them), not a sort of all the runs' wide rows
  : `(SELECT cc.*, arrived.run_first FROM ${creditedRuns(kinds)} cc
  JOIN (SELECT ${COPY_GROUP("c")} AS run_group, MIN(c.created_at) AS run_first FROM leaderboard_submissions c
    WHERE ${ON_BOARDS("c")}${kinds ? ` AND c.kind IN (${kinds})` : ""} GROUP BY run_group) arrived ON arrived.run_group = ${COPY_GROUP("cc")})`);
// The other copies of these shared runs, each run's newest build first: sharedRun -> [{ id, discordId, lineup, buffs }]
async function sharedCopies(env, sharedIds) {
  const ids = [...new Set(sharedIds.filter((id) => typeof id === "string"))];
  const copiesOf = new Map();
  if (!ids.length) return copiesOf;
  const copies = await allIn(env, ids, (list) => `SELECT submission_id AS id, discord_id AS discordId, client_version AS version, created_at AS at,
      json_extract(extra_json, '$.sharedRun') AS shared, json_extract(extra_json, '$.lineup') AS lineup, buffs_json AS buffs
    FROM leaderboard_submissions WHERE json_extract(extra_json, '$.sharedRun') IN (${list})`);
  copies.sort((a, b) => clientVersionRank(b.version) - clientVersionRank(a.version) || a.at - b.at || String(a.id).localeCompare(String(b.id)));
  for (const copy of copies) {
    const list = copiesOf.get(copy.shared) || [];
    const buffs = parseJsonColumn(copy.buffs);
    list.push({ id: copy.id, discordId: copy.discordId, lineup: publicLineup(parseJsonColumn(copy.lineup)), buffs: Array.isArray(buffs) ? buffs : [] });
    copiesOf.set(copy.shared, list);
  }
  return copiesOf;
}
// The Season Buffs of an Interlink run (ids 6011-6027: Coordinated Offensive, Joint Defense, by level); every other
// buff a run's Party screen lists is the leader's Special Offering.
const INTERLINK_SEASON_BUFFS = new Set(["Coordinated Offensive", "Joint Defense"]);
const isSeasonBuff = (buff) => /^6\d{3}$/u.test(String(buff?.id ?? "")) || INTERLINK_SEASON_BUFFS.has(interlinkBuffName(buff));
// A shared Interlink run's buffs filled in from every copy of it (the owner's report, 2 Dec: the copy a team row showed
// had read the two Season Buffs only, another copy the leader's Special Offering too). Every player's app reads the
// same leader's Party screen, so what one copy missed another may have read. The shown copy's own reads always stay
// (a value copies disagree on - a level, an offering - is the shown copy's). A Season Buff it lacks comes from the other
// copies; a Special Offering, when it has none, too. Where the other copies disagree, the read most of them agree on wins,
// a tie a sure read's (with an id) over an unsure "A or B", else the first copy's (newest build first, as sharedCopies
// lists them). own: this copy's stored buffs (buffs_json);
// others: the other copies' stored buffs. Returns stored-shape buffs: the Season Buffs, then the offering.
export function mergedBuffs(own, others) {
  const mine = (Array.isArray(own) ? own : []).filter((buff) => buff && typeof buff === "object" && buff.name);
  const lists = (others || []).map((list) => (Array.isArray(list) ? list : []).filter((buff) => buff && typeof buff === "object" && buff.name));
  if (!lists.some((list) => list.length)) return mine;
  const name = (buff) => interlinkBuffName(buff);
  // the read most copies agree on (one vote a copy), a tie a sure read's (one with an id) over an "A or B", else the
  // first copy's
  const agreed = (candidates) => {
    const votes = new Map();
    for (const buff of candidates) {
      const key = buff.level == null ? name(buff) : `${name(buff)}|${buff.level}`;
      const entry = votes.get(key) || { count: 0, buffs: [] };
      entry.count += 1; entry.buffs.push(buff);
      votes.set(key, entry);
    }
    let best = null;
    const sure = (entry) => entry.buffs.some((buff) => buff.id != null);   // a read the app matched to one buff
    for (const entry of votes.values()) if (!best || entry.count > best.count || (entry.count === best.count && sure(entry) && !sure(best))) best = entry;
    return best ? best.buffs.find((buff) => buff.id != null) || best.buffs[0] : null;
  };
  const season = mine.filter(isSeasonBuff);
  const offerings = mine.filter((buff) => !isSeasonBuff(buff));
  const have = new Set(season.map(name));
  const missing = [];                                   // Season Buffs this copy lacks, in the order the copies list them
  for (const list of lists) for (const buff of list) if (isSeasonBuff(buff) && !have.has(name(buff)) && !missing.includes(name(buff))) missing.push(name(buff));
  for (const wanted of missing) {
    const buff = agreed(lists.map((list) => list.find((one) => isSeasonBuff(one) && name(one) === wanted)).filter(Boolean));
    if (buff) season.push(buff);
  }
  if (!offerings.length) {
    const buff = agreed(lists.map((list) => list.find((one) => !isSeasonBuff(one))).filter(Boolean));
    if (buff) offerings.push(buff);
  }
  return [...season, ...offerings];
}
// A run's buffs as its row shows them: an Interlink run's filled in from its other copies (mergedBuffs), any other
// run's as stored. row: kind, submission id, buffs_json; copiesOf: sharedCopies' answer; shared: the run's sharedRun.
function shownBuffs(kind, submissionId, buffsJson, shared, copiesOf) {
  const own = parseJsonColumn(buffsJson);
  if (kind !== "interlink_run" || typeof shared !== "string") return Array.isArray(own) ? own : [];
  const others = (copiesOf.get(shared) || []).filter((copy) => copy.id !== submissionId).map((copy) => copy.buffs);
  return mergedBuffs(own, others);
}
// A shared run's lineup filled in from every copy of it. Each player's slot comes from their own copy first (their
// app saw their own panel best): its name, that they're a player and not AI, and their details. A slot nobody's own
// copy read keeps this copy's name; its details from this copy, else the first other copy (newest build) that read
// them. Copies are matched by the Party screen's slot (the same on every copy), by name only when a slot is missing:
// a copy that read one name on two slots can't put a player on the wrong one. Another copy never overrides what a
// player's own copy read.
// One player's Party read, filled in from teammates' copies of the same run: a player is found in another copy by slot
// (else by name), and takes their own copy's name and the fullest details. A name shown twice is a misread
// (14 Nov: a copy read two players as one, beside the others' Aniimo, and shifted a third): then, and only then, its
// players are named by what the copies agree on - their own copy's read first, a copy that names no one twice over one that does,
// one marking several players as its sender (older builds) least - and a name nothing settles is left out rather than
// shown on the wrong player. Old runs' copies often disagree on who sat where; the rest of a lineup stays as it was.
export function mergedLineup(own, copies) {
  if (!own) return own;
  const detail = (entry) => Boolean(entry?.aniimo || entry?.team?.length || Number.isInteger(entry?.cp));
  const same = (a, b) => (a.slot != null && b.slot != null ? a.slot === b.slot : Boolean(a.name && a.name === b.name));
  const merged = own.map((entry) => {
    const others = copies.flatMap((lineup) => lineup || []).filter((other) => other && same(entry, other));
    const theirs = entry.self ? null : others.find((other) => other.self);
    if (entry.ai && !theirs) return { ...entry };
    const out = theirs ? { ...entry, ...(theirs.name ? { name: theirs.name } : {}), ai: false } : { ...entry };
    const best = (theirs && detail(theirs) ? theirs : null) || (detail(entry) ? entry : null)
      || (entry.self ? null : others.find(detail)) || null;
    if (best && best !== entry) Object.assign(out, { aniimo: best.aniimo, aniimoLevel: best.aniimoLevel, cp: best.cp, team: best.team });
    return out;
  });
  const count = (lineup) => (lineup || []).reduce((n, entry) => n.set(entry?.name, (n.get(entry?.name) || 0) + 1), new Map());
  const shown = count(merged);
  const twice = [...shown].filter(([name, n]) => name && n > 1).map(([name]) => name);
  if (twice.length) {
    const sources = [own, ...copies.filter(Array.isArray)];
    const weight = (lineup, entry) => {
      const selves = lineup.filter((other) => other?.self).length;
      if (entry.self && selves === 1) return 3;
      return [...count(lineup)].some(([name, n]) => name && n > 1) || selves > 1 ? 0.5 : 1;
    };
    // the copy that named someone twice may have shifted the others too (14 Nov: two names one slot along): all of its
    // players are named again
    const open = merged.map((_, index) => index);
    const used = new Set();
    const claims = [];
    for (const index of open) {
      const votes = new Map();
      for (const lineup of sources) {
        const match = lineup === own ? own[index] : lineup.find((other) => other && same(own[index], other));
        if (match?.name) votes.set(match.name, (votes.get(match.name) || 0) + weight(lineup, match));
      }
      for (const [name, w] of votes) claims.push({ index, name, w });
    }
    claims.sort((a, b) => b.w - a.w);
    const named = new Map();
    for (const claim of claims) {
      if (named.has(claim.index) || used.has(claim.name)) continue;
      named.set(claim.index, claim.name); used.add(claim.name);
    }
    for (const index of open) {
      if (named.has(index)) merged[index].name = named.get(index); else delete merged[index].name;
    }
  }
  return merged.map((entry) => JSON.parse(JSON.stringify(entry)));
}
// The proof viewer's Avg DPS column: each Party-screen player's Average DPS from the run's Battle Data card (this copy's
// players_json), only where the card is surely that player's - never one player's DPS on another's row. The sender's
// slot takes the card marked as the sender's (one of each), unless the names say otherwise (the slot's name on another
// card, or the card's name on another slot); any other
// slot takes the one card whose name reads the same (nameSkeleton) when no other slot or card has that name. Everything
// else is null: the viewer says Not captured.
// The run viewer's Total Damage (proof-viewer.js totalDamage): a card's result-screen highlight when it is the game's
// own "Total Damage Dealt", sent with the player it is surely theirs (wherever the Avg DPS goes); anyone else's is
// worked out in the viewer from their Avg DPS and the fight's time.
const RESULT_TOTAL_DAMAGE = "Total Damage Dealt";
export function cardTotalDamage(card) {
  return { ...(card?.stat === RESULT_TOTAL_DAMAGE && Number.isInteger(card.value) && card.value > 0 ? { stat: card.stat, value: card.value } : {}), ...card?.figures };
}
// An Interlink card's other figures for the run viewer: BREAK, damage taken and healing off Battle Data, and the result
// screen's highlight. They go where the card's Avg DPS and Total Damage go (cardTotalDamage passes `figures` on), so
// never to a player the card isn't surely of. Only the game's ten highlights are passed on, as read: any other text can
// be a misread. aLogs 0.1.49 and older sent "Least Hits Taken" as "Most Hits Taken", its opposite, so that one is left
// out for them, unless it was checked on the run's picture (statChecked, migration 0062). The game gives a title to lower places too, so it never means the team's best.
const RESULT_HIGHLIGHTS = new Set([RESULT_TOTAL_DAMAGE, "Best Strike Damage", "Total BREAK Damage", "Dealt the Last Strike", "Targets Defeated",
  "Most Damage Taken", "Most Healing", "Most Hits Taken", "Least Hits Taken", "Most Support Provided"]);
const HITS_TAKEN_SURE_AFTER = "0.1.49";
export function cardFigures(card, clientVersion) {
  const count = (value) => (Number.isInteger(value) && value >= 0 ? value : undefined);
  const known = RESULT_HIGHLIGHTS.has(card?.stat)
    && (card.stat !== "Most Hits Taken" || card.statChecked === true || clientVersionRank(clientVersion) > clientVersionRank(HITS_TAKEN_SURE_AFTER));
  return JSON.parse(JSON.stringify({ breakValue: count(card?.breakValue), damageTaken: count(card?.damageTaken), heal: count(card?.heal),
    highlight: known ? { title: card.stat, value: card.stat === "Dealt the Last Strike" ? undefined : count(card.value) } : undefined,
    lastStrike: card?.lastStrike === true ? true : undefined }));
}
export function lineupDps(lineup, players) {
  if (!Array.isArray(lineup)) return lineup;
  const cards = (Array.isArray(players) ? players : []).filter((card) => card && typeof card === "object");
  const key = (name) => (typeof name === "string" && name.trim() ? nameSkeleton(name) : null);
  const tally = (list) => list.reduce((n, item) => (key(item.name) ? n.set(key(item.name), (n.get(key(item.name)) || 0) + 1) : n), new Map());
  const slotNames = tally(lineup);
  const cardNames = tally(cards);
  const unique = (name) => Boolean(name) && slotNames.get(name) === 1 && cardNames.get(name) === 1;
  const byName = (entry) => (unique(key(entry.name)) ? cards.find((card) => key(card.name) === key(entry.name)) : null);
  const selfSlots = lineup.filter((entry) => entry?.self);
  const selfCards = cards.filter((card) => card.self === true);
  const sender = selfSlots.length === 1 && selfCards.length === 1 ? selfSlots[0] : null;
  const found = new Map();
  if (sender) {
    // the two marks disagree with the names (the sender's name on another card, or the card's name on another slot): neither
    const named = byName(sender);
    const card = selfCards[0];
    const elsewhere = unique(key(card.name)) && key(card.name) !== key(sender.name);
    if ((!named || named === card) && !elsewhere) found.set(sender, card);
  }
  for (const entry of lineup) {
    if (!entry || found.has(entry) || entry === sender) continue;
    const card = byName(entry);
    // the sender's card is theirs alone
    if (card && !(sender && card === selfCards[0]) && ![...found.values()].includes(card)) found.set(entry, card);
  }
  const dps = (card) => (Number.isInteger(card?.avgDps) && card.avgDps > 0 ? card.avgDps : null);
  return lineup.map((entry) => (entry ? { ...entry, avgDps: dps(found.get(entry)), ...cardTotalDamage(found.get(entry)) } : entry));
}
// A player on the run's Battle Data cards whom no Party-screen slot matched (the Party read missed them: 21 Nov, a
// four-player run whose Party picture gave three slots) is listed after the slots with what the card says: the name,
// AI or not, and the Avg DPS. Only while the run has fewer than four players listed, and never a card whose name reads
// like a slot's (that's the slot's player, read twice). A name the boards keep out (unsettled) is left off: such a row
// has `unnamed` and shows as "Player". Cards in their own order.
export function lineupWithCards(lineup, players) {
  if (!Array.isArray(lineup)) return lineup;
  const cards = (Array.isArray(players) ? players : []).filter((card) => card && typeof card === "object");
  const key = (name) => (typeof name === "string" && name.trim() ? nameSkeleton(name) : null);
  const slotKeys = new Set(lineup.map((entry) => key(entry?.name)).filter(Boolean));
  const dpsOf = (card) => (Number.isInteger(card?.avgDps) && card.avgDps > 0 ? card.avgDps : null);
  const shown = lineup.filter((entry) => entry && (entry.name || entry.aniimo));
  const taken = new Set(shown.map((entry) => entry.avgDps).filter((dps) => dps != null));
  const out = [...lineup];
  const made = new Map();                                                // an entry made from a card -> that card
  let count = shown.length;
  for (const card of cards) {
    if (count >= 4) break;
    if (key(card.name) && slotKeys.has(key(card.name))) continue;
    const bot = slotIsBot(card, lineup);
    if (!key(card.name) && !bot && dpsOf(card) === null) continue;      // nothing to show
    if (dpsOf(card) !== null && taken.has(dpsOf(card))) continue;                     // its card is already on a slot
    const named = typeof card.name === "string" && card.name.trim() && !card.unsettled;
    out.push({ ...(named ? { name: (bot ? botName(card.name) : String(card.name)).slice(0, 40) } : { unnamed: true }), ai: bot, avgDps: dpsOf(card), ...cardTotalDamage(card), fromBattleData: true });
    made.set(out[out.length - 1], card);
    count += 1;
  }
  return lineupSlots(out, players, made);
}
// The Party picture's card for every viewer entry: an entry with no slot 0-3 (one made from a Battle Data card, or a
// Party read without one) takes its card's seat (cardSeats) as slot = seat - 1, only while no other entry holds that
// slot. Its card: the card it was made from (made: entry -> card), else the one card whose name reads the same
// (nameSkeleton). A slot an entry has is never changed, and the order stays. Without one the viewer shows no lead.
export function lineupSlots(lineup, players, made = new Map()) {
  if (!Array.isArray(lineup)) return lineup;
  const list = Array.isArray(players) ? players : [];
  const seats = cardSeats(list, lineup);
  const usable = (slot) => Number.isInteger(slot) && slot >= 0 && slot <= 3;
  const held = new Set(lineup.map((entry) => entry?.slot).filter(usable));
  const key = (name) => (typeof name === "string" && name.trim() ? nameSkeleton(name) : null);
  return lineup.map((entry) => {
    if (!entry || typeof entry !== "object" || usable(entry.slot)) return entry;
    let index = made.has(entry) ? list.indexOf(made.get(entry)) : -1;
    if (index < 0 && key(entry.name)) {
      const same = list.map((card, at) => ({ card, at })).filter(({ card }) => card && typeof card === "object" && key(card.name) === key(entry.name));
      if (same.length === 1) index = same[0].at;
    }
    const seat = index >= 0 ? seats[index] : null;
    if (!seat || held.has(seat - 1)) return entry;
    held.add(seat - 1);
    return { ...entry, slot: seat - 1 };
  });
}
// A run's lineup as it is shown with its cards at hand (merged: the lineup after mergedLineup; null: no Party read). A
// four-card run: rebuilt by seat (lineupBySeat: card s's player with seat s's Party data), withDps adding each card's
// own Average DPS. Fewer cards: as before (withDps: lineupDps then lineupWithCards; else lineupSlots).
function seatedLineup(merged, players, withDps = false) {
  if (!Array.isArray(merged)) return merged;
  const bySeat = lineupBySeat(players, merged);
  if (bySeat) {
    if (!withDps) return bySeat;
    const dps = (card) => (Number.isInteger(card?.avgDps) && card.avgDps > 0 ? card.avgDps : null);
    return bySeat.map((entry, index) => ({ ...entry, avgDps: dps(players[index]), ...cardTotalDamage(players[index]) }));
  }
  return withDps ? lineupWithCards(lineupDps(merged, players), players) : lineupSlots(merged, players);
}
// The mains read off a Battle Data picture, each with its player's place in players_json (card). A picture with fewer cards
// than the run has players (mains.of; someone left before the end) has card k for the k-th player with numbers.
function mainCards(players, mains) {
  const cards = Array.isArray(mains?.cards) ? mains.cards : [];
  if (!Number.isInteger(mains?.of) || !Array.isArray(players) || mains.of >= players.length) return cards;
  const numbered = players.flatMap((slot, i) => (hasCard(slot) ? [i] : []));
  return numbered.length === mains.of ? cards.map((item) => ({ ...item, card: numbered[item.card] })) : [];
}
// A run with no Party read on any copy: its players by their Battle Data cards, each with the main their card's portrait
// shows (extra.mains, server-only: { v, at, cards: [{ card: the card's place in players_json, name: the species }] }, read
// off the run's own Battle Data picture; the app can't set it). The portrait is the player's main: checked on 270 cards of
// runs whose Party screen was read (19 Dec). Null without such a reading.
export function lineupFromMains(players, mains) {
  const cards = mainCards(players, mains);
  if (!cards.length || !Array.isArray(players) || !players.length || players.length > 4) return null;
  const seats = cardSeats(players, null);
  return players.map((card, index) => {
    if (!card || typeof card !== "object") return null;
    const read = cards.find((item) => item?.card === index);
    return { slot: (seats[index] || index + 1) - 1, ...(typeof card.name === "string" && card.name && !card.unsettled ? { name: card.name } : { unnamed: true }),
      ai: slotIsBot(card, null), ...(card.self === true ? { self: true } : {}), ...(typeof read?.name === "string" ? { aniimo: read.name } : {}),
      avgDps: Number.isInteger(card.avgDps) && card.avgDps > 0 ? card.avgDps : null, ...cardTotalDamage(card) };
  }).filter(Boolean);
}
// A lineup whose mains the run's own Battle Data picture puts right: each seat found on one card by its Avg DPS takes the
// main that card shows. A seat whose main was another's (the app paired a name with the wrong card) takes that Aniimo's
// own level, CP and team when one other seat has them, else goes without.
export function lineupWithMains(lineup, players, mains) {
  const cards = mainCards(players, mains);
  if (!Array.isArray(lineup) || !cards.length || !Array.isArray(players)) return lineup;
  const fold = (value) => String(value ?? "").trim().toLowerCase();
  return lineup.map((seat) => {
    if (!seat || seat.avgDps == null) return seat;
    const on = players.flatMap((card, index) => (card?.avgDps === seat.avgDps ? [index] : []));
    const read = on.length === 1 ? cards.find((item) => item?.card === on[0])?.name : null;
    if (!read || fold(read) === fold(seat.aniimo)) return seat;
    const { aniimoLevel: _level, cp: _cp, team: _team, nickname: _nickname, ...own } = seat;
    const theirs = lineup.filter((other) => other && other !== seat && fold(other.aniimo) === fold(read));
    const from = theirs.length === 1 ? Object.fromEntries(["aniimoLevel", "cp", "team"].filter((key) => theirs[0][key] !== undefined).map((key) => [key, theirs[0][key]])) : {};
    return { ...own, aniimo: read, ...from };
  });
}
// The run's players as the run viewer lists them (and the placement card): the Party screen's lineup filled in from every
// copy (mergedLineup), then seatedLineup (by seat on a four-card run; else each with their Avg DPS (lineupDps), and
// players only the Battle Data cards had (lineupWithCards)). extra: the copy's parsed extra_json; playersJson its
// players_json. clientVersion: the copy's aLogs, for the run viewer of an Interlink run: each player then has their
// card's other figures too (cardFigures). Null when the copy has no Party read. copiesOf: sharedCopies' answer when the caller read it already.
async function runLineup(env, submissionId, extra, playersJson, { leads = true, copiesOf = null, clientVersion = null } = {}) {
  const copies = extra?.sharedRun ? ((copiesOf || await sharedCopies(env, [extra.sharedRun])).get(extra.sharedRun) || []) : [];
  const cards = parseJsonColumn(playersJson);
  const players = clientVersion && Array.isArray(cards)
    ? cards.map((card) => (card && typeof card === "object" ? { ...card, figures: cardFigures(card, clientVersion) } : card)) : cards;
  const lineup = seatedLineup(mergedLineup(publicLineup(extra?.lineup), copies.filter((copy) => copy.id !== submissionId).map((copy) => copy.lineup)),
    players, true);
  if (!Array.isArray(lineup)) return lineupFromMains(players, extra?.mains);
  return leads ? lineupWithMains(lineupWithLeads(lineup, extra?.leads), players, extra?.mains) : lineup;
}

// Each player's lead Aniimo as the run's Party picture shows it (issue 130). The site can't decode pictures, so the
// reading is made in a browser (public/party-portraits.js, the run viewer's) and stored only when a staff member's
// viewer sends it (POST /api/leaderboard/submissions/<id>/leads, logs.read): a reading anyone could post would let
// anyone rewrite a run's lineup, and a look-alike rule can't tell a right reading from a wrong one here (a renamed
// Aniimo's card prints a nickname, nothing like its species). extra.leads = { v, at, cards: [{ card, name, sent,
// sentSpecies }] }: card is the Party screen's slot (0-3), name the species read, sent the lead this lineup had there
// when it was read, sentSpecies whether that name is an Aniimo's (false: a nickname). The same rules as the viewer's
// applyLeads: the picture decides, a nickname is kept beside the species, a card read twice keeps only the lead, an AI
// teammate and a lead that changed since the reading stay as they are.
export const LEAD_SURE = (r) => Boolean(r && Number.isFinite(r.score) && Number.isFinite(r.margin)
  && ((r.score >= 0.55 && r.margin >= 0.15) || (r.score >= 0.68 && r.margin >= 0.10)));
export function lineupWithLeads(lineup, leads) {
  const cards = Array.isArray(leads?.cards) ? leads.cards : [];
  if (!Array.isArray(lineup) || !cards.length) return lineup;
  const fold = (value) => String(value ?? "").trim().toLowerCase();
  const facts = (p) => JSON.stringify([fold(p.aniimo), p.aniimoLevel ?? null, p.cp ?? null, (p.team || []).map((m) => fold(m.aniimo))]);
  return lineup.map((player) => {
    if (!player || typeof player !== "object" || !Number.isInteger(player.slot) || player.ai) return player;
    const read = cards.find((item) => item?.card === player.slot);
    if (!read || typeof read.name !== "string" || !read.name) return player;
    const sent = player.aniimo;
    if (fold(sent) !== fold(read.sent)) return player;                       // the lineup changed since the reading
    if (fold(sent) === fold(read.name)) return player;
    const renamed = Boolean(sent) && read.sentSpecies === false;
    const copied = !renamed && Boolean(sent) && lineup.some((other) => other !== player && other && facts(other) === facts(player));
    const team = copied ? undefined : (player.team || []).map((member) => (fold(member.aniimo) === fold(sent) && sent
      ? { ...member, aniimo: read.name, ...(renamed ? { nickname: sent } : {}) } : member));
    const out = { ...player, aniimo: read.name, ...(renamed ? { nickname: sent } : {}), team };
    if (copied) { delete out.aniimoLevel; delete out.cp; }
    if (!out.team) delete out.team;
    return out;
  });
}

// The species the Party heads pack knows (data/party_heads.json's names), lower case; null when it isn't there
let partyHeadNames = null;
async function partyHeadSpecies(env) {
  if (!partyHeadNames) {
    partyHeadNames = (async () => {
      const object = await env.CONTENT?.get(`releases/${CONTENT_RELEASE}/data/party_heads.json`);
      if (!object) return null;
      const meta = JSON.parse(await new Response(object.body).text());
      return Array.isArray(meta?.names) ? new Map(meta.names.map((name) => [String(name).toLowerCase(), String(name)])) : null;
    })().catch(() => null).then((names) => { if (!names) partyHeadNames = null; return names; });
  }
  return partyHeadNames;
}

// POST /api/leaderboard/submissions/<id>/sim-forms { forms: [{ name, form }] }: the form of each Aniimo of a Sim run as
// its stored Victory picture shows it, read by staff on their own PC with aLogs' card matcher (runs sent before aLogs
// sent forms, 0.1.39 B8). Staff only (logs.read). A form must be one of that Aniimo's card arts (its species' key and two
// more digits, the sim-art cards index). Stored beside what the app sent (extra.simForms), which it never changes, and
// replaces an earlier reading; publicSimSetup shows it.
async function saveSimForms(request, env, submissionId) {
  const account = await leaderboardAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  let body;
  try { body = (await readJsonBody(request, 4096)) || {}; } catch (error) { return json({ error: error.message }, error instanceof RangeError ? 413 : 400); }
  if (!Array.isArray(body.forms) || !body.forms.length || body.forms.length > 5) return json({ error: "forms must be a list of 1 to 5." }, 400);
  const index = env.EVIDENCE ? await env.EVIDENCE.get(simArtKey("index", "cards")) : null;
  const cards = index ? JSON.parse(await new Response(index.body).text()) : null;
  if (!cards) return json({ error: "The card index isn't available." }, 503);
  const forms = [];
  for (const item of body.forms) {
    const name = String(item?.name ?? ""); const form = String(item?.form ?? "");
    const base = Object.hasOwn(cards, name) ? String(cards[name]) : null;
    if (!base || !SIM_FORM_KEY.test(form) || !(form === base || (form.length === base.length + 2 && form.startsWith(base)))) {
      return json({ error: `${name || "?"}: not one of that Aniimo's forms.` }, 400);
    }
    forms.push({ name, form });
  }
  const row = await env.DB.prepare("SELECT kind FROM leaderboard_submissions WHERE submission_id = ?").bind(submissionId).first();
  if (!row || row.kind !== "sim_run") return json({ error: "No Holo-Battle Sim run." }, 404);
  const read = { v: 1, at: Math.floor(Date.now() / 1000), forms };
  await env.DB.prepare(`UPDATE leaderboard_submissions SET extra_json = json_set(COALESCE(CASE WHEN json_valid(extra_json) THEN extra_json END, '{}'),
    '$.simForms', json(?)) WHERE submission_id = ?`).bind(JSON.stringify(read), submissionId).run();
  return json({ ok: true, stored: forms.length });
}

// POST /api/leaderboard/submissions/<id>/leads { cards: [{ card, name, score, margin }] }: a staff member's viewer
// stores what the run's Party picture shows (only cards the reading is sure of, the viewer's own rule checked again).
// Replaces an earlier reading. Answers { ok, stored, lineup }.
async function saveRunLeads(request, env, submissionId) {
  const account = await leaderboardAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  let body;
  try { body = (await readJsonBody(request, 4096)) || {}; } catch (error) { return json({ error: error.message }, error instanceof RangeError ? 413 : 400); }
  if (!Array.isArray(body.cards) || body.cards.length > 4) return json({ error: "cards must be a list of at most 4." }, 400);
  const species = await partyHeadSpecies(env);
  if (!species) return json({ error: "The Party heads pack isn't available." }, 503);
  const row = await env.DB.prepare("SELECT extra_json AS extraJson, players_json AS playersJson FROM leaderboard_submissions WHERE submission_id = ?")
    .bind(submissionId).first();
  const extra = parseJsonColumn(row?.extraJson) || {};
  if (!row || !extra.proofParty) return json({ error: "No run with a Party picture." }, 404);
  const seen = new Set();
  const reads = [];
  for (const item of body.cards) {
    const card = item?.card;
    if (!Number.isInteger(card) || card < 0 || card > 3 || seen.has(card)) return json({ error: "card must be 0-3, once each." }, 400);
    seen.add(card);
    const name = species.get(String(item?.name ?? "").toLowerCase());
    if (!name) return json({ error: "name must be an Aniimo of the Party heads pack." }, 400);
    if (!LEAD_SURE(item)) continue;                                          // not clear enough to count
    reads.push({ card, name });
  }
  // what each card's lead was when read, against the lineup as shown without any earlier reading
  const base = await runLineup(env, submissionId, extra, row.playersJson, { leads: false }) || [];
  const cards = reads.map(({ card, name }) => {
    const entry = base.find((item) => item?.slot === card);
    const sent = typeof entry?.aniimo === "string" ? entry.aniimo : null;
    return { card, name, sent, sentSpecies: sent ? species.has(sent.toLowerCase()) : null };
  });
  const leads = { v: 1, at: Math.floor(Date.now() / 1000), cards };
  await env.DB.prepare(`UPDATE leaderboard_submissions SET extra_json = json_set(COALESCE(CASE WHEN json_valid(extra_json) THEN extra_json END, '{}'),
    '$.leads', json(?)) WHERE submission_id = ?`).bind(JSON.stringify(leads), submissionId).run();
  return json({ ok: true, stored: cards.length, lineup: lineupWithLeads(base, leads) });
}

// GET /api/admin/lead-reads?limit=: staff, the runs with a Party picture whose leads aren't stored yet, newest first,
// for a pass that reads them in the browser: { runs: [{ submissionId, mode }], left }
async function pendingLeadReads(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  const limit = Math.min(50, Math.max(1, Number.parseInt(new URL(request.url).searchParams.get("limit") || "20", 10) || 20));
  const where = `json_valid(extra_json) AND json_extract(extra_json, '$.proofParty') IS NOT NULL AND json_extract(extra_json, '$.leads') IS NULL
    AND json_extract(extra_json, '$.lineup') IS NOT NULL`;
  const { results } = await env.DB.prepare(`SELECT submission_id AS submissionId, kind FROM leaderboard_submissions WHERE ${where}
    ORDER BY created_at DESC LIMIT ?`).bind(limit).all();
  const left = await env.DB.prepare(`SELECT COUNT(*) AS n FROM leaderboard_submissions WHERE ${where}`).first();
  return json({ runs: (results || []).map((run) => ({ submissionId: run.submissionId, mode: LEADERBOARD_KINDS[run.kind] === "eggheist" ? "eggheist" : "interlink" })),
    left: Number(left?.n) || 0 });
}

// My runs' sortable columns (?sort=&order=): Played (newest first, the default), Mode, Fight (the boss, trial or
// rank's name), Result (score, then the fastest time; a lost Sim run is below every won one) and Party (its size). Rows without the value go last either
// way; ties stay newest first.
const HISTORY_SORTS = Object.freeze({
  played: { natural: "DESC", sql: () => [] },
  mode: { natural: "ASC", sql: (dir) => [`mode ${dir}`, `kind ${dir}`] },
  fight: { natural: "ASC", sql: (dir) => [`(COALESCE(boss_name, trial, rank_name) IS NULL)`, `LOWER(COALESCE(boss_name, trial, rank_name)) ${dir}`, `difficulty ${dir}`] },
  result: { natural: "DESC", sql: (dir) => ["(score IS NULL)", `score ${dir}`, `(kind = 'sim_run' AND COALESCE(outcome, '') = 'invalid') ${dir === "DESC" ? "ASC" : "DESC"}`, "(clear_time_s IS NULL)", `clear_time_s ${dir === "DESC" ? "ASC" : "DESC"}`] },
  party: { natural: "DESC", sql: (dir) => ["(party_size IS NULL)", `party_size ${dir}`] },
  dps: { natural: "DESC", sql: (dir) => ["(team_dps IS NULL)", `team_dps ${dir}`] },
});
export function historyOrder(params) {
  const sort = Object.hasOwn(HISTORY_SORTS, params?.get("sort") || "") ? params.get("sort") : "played";
  const asked = String(params?.get("order") || "").toUpperCase();
  const dir = asked === "ASC" || asked === "DESC" ? asked : HISTORY_SORTS[sort].natural;
  const newest = sort === "played" ? [`at ${dir}`, `submission_id ${dir}`] : ["at DESC", "submission_id DESC"];
  return { sort, order: dir.toLowerCase(), sql: [...HISTORY_SORTS[sort].sql(dir), ...newest].join(", ") };
}
// what staff (or Claude) said when they verified a run (runCheckBadge)
const CHECK_REVIEW = (s) => `CASE WHEN ${s}.verify_state = 'confirmed' AND json_valid(${s}.verify_json) THEN json_extract(${s}.verify_json, '$.review') END`;
const HISTORY_COLUMNS = `c.submission_id, c.discord_id, c.kind, c.mode, c.server, c.cycle, c.boss_id, c.boss_name, c.boss_level, c.score, c.stars,
  c.clear_time_s, c.cleared, c.floors, c.team_dps, c.party_size, c.difficulty, c.trial, c.rank_tier, c.rank_subtier, c.rank_name,
  c.players_json, c.buffs_json, c.extra_json, c.evidence_key, c.battle_evidence_key, c.proof_pruned_at, c.verify_state, ${CHECK_REVIEW("c")} AS check_review, c.status, c.outcome, c.played_at,
  c.created_at, COALESCE(c.played_at, c.created_at) AS at`;

async function battleHistory(env, discordId, params, { owner }) {
  const uids = ((await env.DB.prepare("SELECT game_uid AS uid FROM game_characters WHERE discord_id = ?").bind(discordId).all()).results || [])
    .map((row) => String(row.uid)).filter((uid) => /^\d{4,24}$/u.test(uid)).slice(0, 10);
  // a visitor sees what the public boards show: never a hidden run, nor an invalid one (quit: on no board)
  const own = `SELECT ${KEPT} ${HISTORY_COLUMNS}, 0 AS credited FROM leaderboard_submissions c
    WHERE c.discord_id = ?1 AND c.kind <> 'interlink_week' AND ${MENU_COUNTS("c")}${owner ? "" : " AND c.status = 'visible' AND COALESCE(c.outcome, '') <> 'invalid'"}`;
  // a teammate's copy: only through a UID of this account's that's proven (or confirmed in that party), and not a
  // run this player also sent themselves (same game instance)
  const credited = uids.length ? `SELECT ${HISTORY_COLUMNS}, 1 AS credited FROM leaderboard_submissions c
    WHERE c.kind = 'interlink_run' AND c.status = 'visible' AND c.discord_id <> ?1${owner ? "" : " AND COALESCE(c.outcome, '') <> 'invalid'"}
      AND (${uids.map((uid) => `instr(c.players_json, '"${uid}"') > 0`).join(" OR ")})
      AND EXISTS (SELECT 1 FROM json_each(c.players_json) pl JOIN game_characters gc ON gc.game_uid = json_extract(pl.value, '$.uid')
        WHERE gc.discord_id = ?1 AND NOT ${botSql("pl", "c")}
          AND (gc.verified_at IS NOT NULL OR json_extract(pl.value, '$.confirmed') = 1))
      AND ${["instanceId", "sharedRun"].map((key) => `(json_extract(c.extra_json, '$.${key}') IS NULL OR json_extract(c.extra_json, '$.${key}') NOT IN (
        SELECT json_extract(mine.extra_json, '$.${key}') FROM leaderboard_submissions mine WHERE mine.discord_id = ?1 AND mine.kind = 'interlink_run'
          AND json_extract(mine.extra_json, '$.${key}') IS NOT NULL))`).join(" AND ")}
      -- one teammate's copy of a shared run is enough: the newest build's, then the first sent
      AND c.submission_id IN (SELECT submission_id FROM (SELECT twin.submission_id, ROW_NUMBER() OVER (
          PARTITION BY COALESCE(json_extract(twin.extra_json, '$.sharedRun'), twin.submission_id)
          ORDER BY ${clientVersionSql("twin.client_version")} DESC, twin.created_at ASC, twin.submission_id ASC) AS pick
        FROM leaderboard_submissions twin WHERE twin.kind = 'interlink_run' AND twin.status = 'visible' AND twin.discord_id <> ?1
          AND (${uids.map((uid) => `instr(twin.players_json, '"${uid}"') > 0`).join(" OR ")})) WHERE pick = 1)` : null;
  const all = `SELECT * FROM (${own}${credited ? ` UNION ALL ${credited}` : ""})`;
  const where = [];
  const binds = [discordId];
  const mode = LEADERBOARD_MODES.includes(params.get("mode")) ? params.get("mode") : "";
  if (mode) { where.push(`mode = ?${binds.push(mode)}`); }
  // My runs: menu bests on their own, and the search box
  if (params.get("mode") === "menu") where.push("kind = 'interlink_best'");
  // the weeks: a week's dates and a two-boss fight's second boss (also found by the search box)
  const weekList = await interlinkCycles(env);
  where.push(...historySearch(params, binds, weekList));
  // a part of an Interlink season (?split=<week id block>, Season 1.0 is 3, 1.1 is 4), and with ?best=1 only the
  // runs that are this player's best of each boss and week in it (as the boards and the season totals count them)
  const split = /^\d{1,4}$/u.test(String(params.get("split") || "")) ? Number(params.get("split")) : null;
  if (split !== null) where.push(`mode = 'interlink' AND CAST(cycle AS INTEGER) / ${INTERLINK_RULES.splitBlock} = ?${binds.push(split)}`);
  // which runs are those bests: asked for all weeks, as the profile does (profileBoards), so both read it once
  let bests = null;
  const bestRuns = async () => {
    if (bests) return bests;
    const played = (await tallied()).some((item) => item.mode === "interlink");
    const rows = played ? await interlinkBests(env, weekList.map((cycle) => cycle.id), weekList) : [];
    bests = new Set(rows.filter((row) => row.discordId === discordId).map((row) => row.runId));
    return bests;
  };
  const boss = String(params.get("boss") || "");
  const cycle = /^[A-Za-z0-9_.-]{1,24}$/u.test(params.get("cycle") || "") ? params.get("cycle") : null;
  const fight = fightSql(fightsOf(weekList), boss, undefined, cycle);   // a boss's id, or one of its two-boss fights
  if (fight) where.push(fight);
  else if (/^[A-Za-z0-9_-]{1,40}$/u.test(boss)) where.push(`boss_id = ?${binds.push(boss)}`);
  if (cycle) where.push(`cycle = ?${binds.push(cycle)}`);
  // what this player's record has, in one search: the filter menus, and the total when nothing is filtered
  let tally = null;
  const tallied = async () => {
    tally ||= ((await env.DB.prepare(`SELECT mode, kind, boss_id AS bossId, boss_name AS bossName, cycle, COUNT(*) AS count FROM (${all})
      GROUP BY mode, kind, boss_id, boss_name, cycle`).bind(discordId).all()).results || []);
    return tally;
  };
  if (params.get("best") === "1") where.push(`submission_id IN (SELECT value FROM json_each(?${binds.push(JSON.stringify([...await bestRuns()]))}))`);
  const filtered = `${all}${where.length ? ` WHERE ${where.join(" AND ")}` : ""}`;
  // the page after "<at>.<submissionId>" (newest first)
  const before = String(params.get("before") || "").match(/^(\d{1,12})\.([A-Za-z0-9_-]{8,40})$/u);
  const page = before
    ? `SELECT * FROM (${filtered}) WHERE at < ?${binds.push(Number(before[1]))} OR (at = ?${binds.length} AND submission_id < ?${binds.push(before[2])})`
    : filtered;
  // My runs pages by number (?page=, 20, 30 or 50 a page) with the total; the profile card by "before"
  const asked = !before ? Number.parseInt(params.get("page") || "", 10) : NaN;
  const numbered = Number.isInteger(asked) && asked >= 1 && asked <= 10000;
  const limit = numbered ? (HISTORY_PAGE_SIZES.includes(Number(params.get("limit"))) ? Number(params.get("limit")) : HISTORY_PAGE)
    : Math.min(Math.max(Number.parseInt(params.get("limit") || String(HISTORY_PAGE), 10) || HISTORY_PAGE, 1), 50);
  const pageBinds = [...binds];
  // My runs' column headers (numbered pages only; the profile card and "before" stay newest first)
  const { sort, order, sql: orderSql } = historyOrder(numbered ? params : null);
  const wantsMenus = !before && (!numbered || asked === 1);
  // the whole filtered list in its order, a few columns of it: the totals and the days over it, and the page a run
  // is on (?run=<id>, a link to one run)
  const whole = numbered ? (await env.DB.prepare(`SELECT ${RUN_FACTS} FROM (${filtered}) ORDER BY ${orderSql}`).bind(...pageBinds).all()).results || [] : null;
  const pageNumber = numbered && params.get("run") ? pageOfRun(whole, params.get("run"), limit) : asked;
  const clock = clockOf(params);
  const counted = numbered ? runTotals(whole, { outcomeOf: (row) => interlinkOutcome(row, weekList), best: await bestRuns(), clock }) : null;
  const { results } = await env.DB.prepare(`${page} ORDER BY ${orderSql} LIMIT ${limit + 1}${numbered ? ` OFFSET ${(pageNumber - 1) * limit}` : ""}`).bind(...binds).all();
  const rows = (results || []).slice(0, limit);
  // My runs: a run whose stars and score a menu best of the same boss and week matches opens with the menu's picture
  // beside its own (as on the boards, menuProofId)
  const menuOf = new Map();
  if (rows.some((row) => row.kind === "interlink_run")) {
    const { results: menus } = await env.DB.prepare(
      `SELECT submission_id AS id, cycle, boss_id AS bossId, stars, score FROM leaderboard_submissions
       WHERE discord_id = ? AND kind = 'interlink_best' AND status = 'visible' AND evidence_key IS NOT NULL
         AND discord_id IN (SELECT discord_id FROM menu_trusted) ORDER BY created_at ASC`,
    ).bind(discordId).all();
    for (const menu of menus || []) {
      const key = `${menu.cycle}|${menu.bossId}|${menu.stars}|${menu.score}`;
      if (!menuOf.has(key)) menuOf.set(key, menu.id);
    }
  }
  const profiles = await partyProfiles(env, rows);
  // a week's dates, for its label ("Week of Oct 28")
  const weekDates = (id, server) => { const week = interlinkCycle(weekList, id); return week ? serverWeekDays(week, server) : {}; };
  // the filter menus (first page only): what this player's record has
  let filters;
  if (wantsMenus) {
    const list = await tallied();
    const text = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
    const groups = (items, key) => {
      const found = new Map();
      for (const item of items) found.set(key(item), [...(found.get(key(item)) || []), item]);
      return [...found].map(([value, of]) => ({ value, of, count: of.reduce((sum, item) => sum + item.count, 0) }));
    };
    const modes = groups(list, (item) => item.mode).sort((x, y) => y.count - x.count || text(x.value, y.value)).map(({ value, count }) => ({ value, count }));
    const bosses = fightMenu(weekList, list.filter((item) => item.bossId != null).map((item) => ({ ...item, id: item.bossId, name: item.bossName })));
    const weeks = groups(list.filter((item) => item.cycle != null && item.mode === "interlink"), (item) => item.cycle)
      .map(({ value, count }) => ({ value, count })).sort((x, y) => (Number.parseInt(y.value, 10) || 0) - (Number.parseInt(x.value, 10) || 0) || text(x.value, y.value));
    // the parts of the Interlink seasons (Season 1.0, 1.1), newest first
    const seasons = [...interlinkPartsOf(weekList).values()].map((part) => ({ value: String(part.split), label: part.label, start: part.start,
      count: weeks.filter((row) => part.cycles.some((cycle) => String(cycle.id) === String(row.value))).reduce((sum, row) => sum + row.count, 0) }))
      .filter((part) => part.count).sort((x, y) => y.start - x.start).map(({ start: _start, ...part }) => part);
    filters = { modes, bosses, seasons,
      weeks: weeks.map((row) => ({ ...row, ...weekDates(row.value) })) };
    const menus = list.filter((item) => item.kind === "interlink_best").reduce((sum, item) => sum + item.count, 0);
    if (menus) filters.modes.push({ value: "menu", count: menus });
  }
  // the other copies of shared runs (sent by teammates), for the players their apps read
  const copiesOf = await sharedCopies(env, rows.map((row) => parseJsonColumn(row.extra_json)?.sharedRun));
  // every name in the lineups with the UID it is known by (lineupUids)
  const withUids = await lineupUids(env, rows.map((row) => publicLineup(parseJsonColumn(row.extra_json)?.lineup) || []));
  const last = rows.at(-1);
  return {
    runs: rows.map((row) => {
      const extra = parseJsonColumn(row.extra_json) || {};
      const copies = (copiesOf.get(extra.sharedRun) || []).filter((copy) => copy.id !== row.submission_id).map((copy) => copy.lineup);
      return {
        submissionId: row.submission_id,
        credited: Boolean(row.credited),      // from a teammate's copy of the run
        kind: row.kind,
        mode: row.mode,
        cycle: row.cycle,
        seasonLabel: row.kind === "sim_run" ? simSeasonLabel(row.cycle) : undefined,
        week: row.cycle ? weekDates(row.cycle, row.server) : null,
        boss: row.boss_id ? { id: row.boss_id, name: row.boss_name, level: row.boss_level, ...pairField(weekList, row.boss_id, row.cycle) } : null,
        score: row.score,
        stars: row.stars,
        clearTimeS: row.clear_time_s,
        cleared: row.cleared == null ? null : Boolean(row.cleared),
        outcome: row.kind === "sim_run" ? (row.outcome === "invalid" ? "failed" : null) : interlinkOutcome(row, weekList),
        floors: row.floors,
        teamDps: row.team_dps,
        partySize: row.party_size,
        difficulty: row.difficulty || null,
        trialName: row.trial ? simStageName(row.trial, row.difficulty, row.cycle) : null,
        rank: row.rank_tier == null ? null : { tier: row.rank_tier, subtier: row.rank_subtier, name: row.rank_name },
        players: withProfiles(parseJsonColumn(row.players_json), profiles, extra.lineup) || [],
        lineup: withUids(lineupWithLeads(seatedLineup(mergedLineup(publicLineup(extra.lineup), copies), parseJsonColumn(row.players_json)), extra.leads)),
        // the buffs the party went in with (the leader picks them on the Party screen)
        buffs: shownBuffs(row.kind, row.submission_id, row.buffs_json, extra.sharedRun, copiesOf).slice(0, 12).map((buff) => ({ name: interlinkBuffName(buff), ...(Number.isInteger(buff.level) ? { level: buff.level } : {}) })),
        newBests: Array.isArray(extra.newBests) ? extra.newBests.slice(0, 8) : null,
        hasEvidence: Boolean(row.evidence_key),
        hasBattleEvidence: Boolean(row.battle_evidence_key),
        hasFullScreens: Object.keys(extra.proofFull || {}),
        hasPartyScreen: Boolean(extra.proofParty),
        gizmoShots: Array.isArray(extra.proofGizmos) ? extra.proofGizmos.length : 0,
        captures: Math.max(1, (copiesOf.get(extra.sharedRun) || []).length),     // how many players' apps captured this run
        proofPrunedAt: row.proof_pruned_at || null,
        check: runCheckBadge(row.verify_state, row.check_review),
        ...(row.kind === "interlink_run" && menuOf.get(`${row.cycle}|${row.boss_id}|${row.stars}|${row.score}`)
          ? { menuProofId: menuOf.get(`${row.cycle}|${row.boss_id}|${row.stars}|${row.score}`) } : {}),
        ...(owner && row.status !== "visible" ? { hidden: true } : {}),
        ...(bests?.has(row.submission_id) ? { best: true } : {}),      // this player's best of its boss and week
        playedAt: row.played_at,
        ...(counted ? { day: clock.day(row.at) } : {}),
      };
    }),
    next: (results || []).length > limit && last ? `${last.at}.${last.submission_id}` : null,
    ...(counted ? { sort, order, page: pageNumber, pageSize: limit, total: whole.length, pages: Math.max(1, Math.ceil(whole.length / limit)),
      totals: counted.totals, days: Object.fromEntries(rows.map((row) => clock.day(row.at)).map((day) => [day, counted.days[day]])) } : {}),
    ...(filters ? { filters } : {}),
  };
}

// GET /api/profile/history (your own) and GET /api/profiles/<publicId>/history (a public profile's)
async function ownBattleHistory(request, env) {
  const account = await currentAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  if (!leaderboardAllowed(account, env)) return json({ runs: [], next: null, filters: { modes: [], bosses: [], weeks: [] } });
  return json(await battleHistory(env, account.discordId, new URL(request.url).searchParams, { owner: true }));
}
async function publicBattleHistory(request, env, id) {
  const resolved = await resolveProfileId(env, id);
  if (resolved.private) return json({ error: "This profile is private.", private: true }, 404);
  const profile = await env.DB.prepare("SELECT discord_id AS discordId, preferences_json AS prefs FROM profiles WHERE public_id = ? AND is_public = 1").bind(resolved.publicId).first();
  // My runs open to visitors, and the Battle History block not hidden: a hidden block is never sent to anyone else
  if (!profile || !profileVisibility(1, profile.prefs).parts.includes("history")
    || storedProfileLayout(profile.prefs).hidden.includes("history")) return json({ error: "Profile not found." }, 404);
  if (!leaderboardPublic(env)) return json({ runs: [], next: null, filters: { modes: [], bosses: [], weeks: [] } });
  return json(await battleHistory(env, profile.discordId, new URL(request.url).searchParams, { owner: false }));
}

// Picture retention. An Interlink run's pictures are replaced as soon as a better run of that boss and week comes in
// from a result screen, once that run has its own pictures and isn't under review (the owner, 2 Nov: proof is
// overwritten by a higher score). A best sent from the game's menu never replaces a run's pictures: it's shown beside
// them (the owner, 7 Nov). Any other run that is nobody's current best keeps its full screens and fight pictures
// 7 days and its crops 90 days; a current best (for its sender, or for a teammate it credits) and a run under review
// keep everything, and every run keeps its numbers. Pages has no scheduled runs, so a few go after each submission (pruneProofs(env, max)).
// "Best" errs on keeping: a teammate's best is judged against the runs that teammate sent.
// When the whole screens and fight pictures go, a small proof file takes their place (proofRecordOf, extra.proofRecord):
// what they showed that matters, kept as long as the run (the owner, 23 Nov: "after a week, a json file ... that holds
// the information for proof", issue 129).
// An Interlink run a better one replaced keeps all its pictures 4 days, not none: staff need the
// fight pictures of every run for a while, not only of each player's best (the owner, 3 Dec: "4 days at most").
const RETENTION = Object.freeze({ fullScreensS: 7 * 86400, cropsS: 90 * 86400, replacedFullS: 4 * 86400 });
// A fight log up to this size (gzip, as sent; aLogs' logs are about 30-40 KB) is copied into the proof file, so it
// outlives the 90-day crops; a bigger one is only named there.
const PROOF_RECORD_LOG_BYTES = 64 * 1024;
// A run's score: the one the app read, else the one the picture check read off its proof when that reading agreed with
// it (match) and gave the same stars (2 Nov: Abzu's 15-star Scorchhowl came in without its score, 15,218 on the
// picture, and the board showed his 13-star run).
const RUN_SCORE = (s) => `COALESCE(${s}.score, CASE WHEN ${s}.verify_state = 'match'
  AND json_extract(${s}.verify_json, '$.reading.result.stars') = ${s}.stars
  AND typeof(json_extract(${s}.verify_json, '$.reading.result.score')) = 'integer'
  AND json_extract(${s}.verify_json, '$.reading.result.score') > 0 THEN json_extract(${s}.verify_json, '$.reading.result.score') END)`;

const BETTER_INTERLINK = (b, c) => `(COALESCE(${b}.stars, -1) > COALESCE(${c}.stars, -1) OR (COALESCE(${b}.stars, -1) = COALESCE(${c}.stars, -1)
  AND (COALESCE(${RUN_SCORE(b)}, -1) > COALESCE(${RUN_SCORE(c)}, -1) OR (COALESCE(${RUN_SCORE(b)}, -1) = COALESCE(${RUN_SCORE(c)}, -1) AND ${b}.created_at < ${c}.created_at))))`;
// an outlier staff haven't decided yet (run checks: no state, the outlier kept in the check)
const WAITING_OUTLIER = (s) => `(${s}.verify_state IS NULL AND json_valid(COALESCE(${s}.verify_json, '{}')) AND json_extract(${s}.verify_json, '$.outlier[0]') IS NOT NULL)`;
// the better run has its own pictures and is through its check (5 minutes in, not waiting for or failing a reading), so
// the older proof is never gone before the run that replaces it has held up
const PROVEN_BETTER = `b.evidence_key IS NOT NULL AND COALESCE(b.verify_state, '') NOT IN ('pending', 'mismatch', 'unreadable') AND NOT ${WAITING_OUTLIER("b")}
  AND COALESCE(json_extract(b.verify_json, '$.queued'), 0) = 0 AND b.created_at < CAST(strftime('%s', 'now') AS INTEGER) - 300`;
// a run holding its sender's best of a ladder's figure for that boss and week: its ladder's proof. A tie goes to the better run
const SELF_FIGURE = (s, figure) => `(SELECT json_extract(me.value, '$.${figure}') FROM json_each(${s}.players_json) me WHERE json_extract(me.value, '$.self') = 1)`;
const HOLDS_BEST = (figure, better) => `(${figure("c")} > 0 AND NOT EXISTS (SELECT 1 FROM leaderboard_submissions b
    WHERE b.discord_id = c.discord_id AND b.kind = 'interlink_run' AND b.cycle IS c.cycle AND b.boss_id IS c.boss_id AND b.status = 'visible'
      AND COALESCE(b.outcome, '') <> 'invalid' AND b.submission_id <> c.submission_id AND ${figure("b")} > 0
      AND (${figure("b")} ${better} ${figure("c")} OR (${figure("b")} = ${figure("c")} AND ${BETTER_INTERLINK("b", "c")}))))`;
const CLEAR_TIME = (s) => `(CASE WHEN ${s}.cleared = 1 THEN ${s}.clear_time_s END)`;
const FIGURE_BEST = [...["avgDps", "breakValue", "heal"].map((figure) => HOLDS_BEST((s) => SELF_FIGURE(s, figure), ">")),
  HOLDS_BEST((s) => `${s}.team_dps`, ">"), HOLDS_BEST(RUN_SCORE, ">"), HOLDS_BEST(CLEAR_TIME, "<")].join(" OR ");
const NOBODYS_BEST = `(
  (c.kind IN ('interlink_run', 'interlink_best') AND NOT (c.kind = 'interlink_run' AND COALESCE(c.outcome, '') <> 'invalid' AND COALESCE((${FIGURE_BEST}), 0))
    AND EXISTS (SELECT 1 FROM leaderboard_submissions b WHERE b.discord_id = c.discord_id AND b.kind = 'interlink_run'
      AND b.cycle IS c.cycle AND b.boss_id IS c.boss_id AND b.status = 'visible' AND COALESCE(b.outcome, '') <> 'invalid' AND b.submission_id <> c.submission_id
      AND ${PROVEN_BETTER} AND ${BETTER_INTERLINK("b", "c")})
    AND NOT EXISTS (SELECT 1 FROM json_each(c.players_json) pl JOIN game_characters gc ON gc.game_uid = json_extract(pl.value, '$.uid')
      WHERE gc.discord_id <> c.discord_id AND (gc.verified_at IS NOT NULL OR json_extract(pl.value, '$.confirmed') = 1)
        AND NOT EXISTS (SELECT 1 FROM leaderboard_submissions b WHERE b.discord_id = gc.discord_id AND b.kind = 'interlink_run'
          AND b.cycle IS c.cycle AND b.boss_id IS c.boss_id AND b.status = 'visible' AND COALESCE(b.outcome, '') <> 'invalid'
          AND ${PROVEN_BETTER} AND ${BETTER_INTERLINK("b", "c")})))
  OR (c.kind = 'sim_run'
    AND EXISTS (SELECT 1 FROM leaderboard_submissions b WHERE b.discord_id = c.discord_id AND b.kind = 'sim_run' AND b.cycle IS c.cycle AND b.trial IS c.trial
      AND b.difficulty IS c.difficulty AND b.status = 'visible' AND COALESCE(b.outcome, '') <> 'invalid' AND b.submission_id <> c.submission_id AND b.cleared = 1
      AND (COALESCE(c.cleared, 0) = 0 OR b.clear_time_s < c.clear_time_s OR (b.clear_time_s = c.clear_time_s AND b.created_at < c.created_at))))
) AND COALESCE(c.verify_state, '') NOT IN ('pending', 'mismatch') AND NOT ${WAITING_OUTLIER("c")}
  AND NOT (json_valid(c.verify_json) AND json_extract(c.verify_json, '$.reviewOnly.flags[0]') IS NOT NULL
    AND json_extract(c.verify_json, '$.reviewOnly.decision') IS NULL)`;     // a run waiting for staff keeps its pictures

const REPLACED_AT_ONCE = "c.kind IN ('interlink_run', 'interlink_best')";
async function pruneProofs(env, max) {
  if (!env.EVIDENCE) return 0;
  const now = Math.floor(Date.now() / 1000);
  let pruned = 0;
  try {
    // the whole screens and the fight's pictures after 7 days, a proof file in their place
    const full = (await env.DB.prepare(
      `SELECT c.submission_id AS submissionId, c.discord_id AS discordId, c.extra_json AS extraJson, c.kind, c.server, c.cycle, c.boss_id AS bossId,
         c.boss_name AS bossName, c.boss_level AS bossLevel, ${RUN_SCORE("c")} AS score, c.stars, c.clear_time_s AS clearTimeS, c.cleared,
         c.difficulty, c.trial, c.rank_name AS rankName, c.team_dps AS teamDps, c.players_json AS playersJson, c.verify_state AS verifyState,
         c.verify_json AS verifyJson, c.created_at AS createdAt, c.created_at < ? AS aged
       FROM leaderboard_submissions c
       WHERE (json_extract(c.extra_json, '$.proofFull') IS NOT NULL OR json_extract(c.extra_json, '$.proofFight') IS NOT NULL)
         AND (c.created_at < ? OR (${REPLACED_AT_ONCE} AND c.created_at < ?)) AND ${NOBODYS_BEST}
       ORDER BY c.created_at ASC LIMIT ?`,
    ).bind(now - RETENTION.fullScreensS, now - RETENTION.fullScreensS, now - RETENTION.replacedFullS, max).all()).results || [];
    for (const row of full) {
      const extra = parseJsonColumn(row.extraJson) || {};
      const pictures = [...Object.values(extra.proofFull || {}), ...(Array.isArray(extra.proofFight) ? extra.proofFight : [])];
      // the proof file first: a picture is never gone before what it showed is kept
      const recordKey = `evidence/${row.discordId}/${row.submissionId}-proof.json`;
      const record = await proofRecordOf(env, row, extra, now);
      await env.EVIDENCE.put(recordKey, JSON.stringify(record), { httpMetadata: { contentType: "application/json" } });
      for (const key of pictures) await env.EVIDENCE.delete(key);
      await env.DB.prepare(`UPDATE leaderboard_submissions SET extra_json = json_set(json_remove(extra_json, '$.proofFull', '$.proofFight'),
        '$.proofRecord', ?) WHERE submission_id = ?`).bind(recordKey, row.submissionId).run();
      pruned += 1;
    }
    // the crops (and the fight logs; their figures stay) after 90 days
    const crops = (await env.DB.prepare(
      `SELECT c.submission_id AS submissionId, c.evidence_key AS evidenceKey, c.battle_evidence_key AS battleKey, c.extra_json AS extraJson
       FROM leaderboard_submissions c
       WHERE (c.evidence_key IS NOT NULL OR c.battle_evidence_key IS NOT NULL OR json_extract(c.extra_json, '$.proofParty') IS NOT NULL
              OR json_extract(c.extra_json, '$.proofGizmos') IS NOT NULL OR json_extract(c.extra_json, '$.proofFightLog') IS NOT NULL
              OR json_extract(c.extra_json, '$.proofFightLogs') IS NOT NULL)
         AND c.proof_pruned_at IS NULL AND (c.created_at < ? OR (${REPLACED_AT_ONCE} AND c.created_at < ?)) AND ${NOBODYS_BEST}
       ORDER BY c.created_at ASC LIMIT ?`,
    ).bind(now - RETENTION.cropsS, now - RETENTION.replacedFullS, max).all()).results || [];
    for (const row of crops) {
      for (const key of proofKeys(row)) await env.EVIDENCE.delete(key);
      await env.DB.prepare(`UPDATE leaderboard_submissions SET evidence_key = NULL, battle_evidence_key = NULL, proof_pruned_at = ?,
        extra_json = json_remove(extra_json, '$.proofFull', '$.proofParty', '$.proofGizmos', '$.proofFight', '$.proofFightLog', '$.proofFightLogs') WHERE submission_id = ?`).bind(now, row.submissionId).run();
      pruned += 1;
    }
  } catch (error) {
    if (/proof_pruned_at/u.test(String(error?.message))) { console.error("Picture retention needs migration 0033", error); return 0; }
    throw error;
  }
  return pruned;
}

// A run's proof file (issue 129), written when its whole screens and fight pictures go: what they showed that matters,
// in one small JSON, staff only. The run's numbers as stored (what the app read off the screens), the second reading of
// the whole screens and the run check (verify_json), when each fight picture was taken, the fight log's figures, and of
// each picture removed its size and R2 etag (its MD5 for a single upload: the picture can be matched to a copy later).
// The fight log itself is copied in, gzip as sent and base64, when it is at most PROOF_RECORD_LOG_BYTES. The run's
// numbers stay in D1 too; the file is the snapshot of what was proven, kept as long as the run.
async function proofRecordOf(env, row, extra, now) {
  const full = extra.proofFull || {};
  const fights = Array.isArray(extra.proofFight) ? extra.proofFight : [];
  const shots = new Map((fightShots(extra.fightShots, row.kind) || []).map((item) => [item.n, item]));
  const about = async (key) => {
    const head = env.EVIDENCE.head ? await env.EVIDENCE.head(key).catch(() => null) : null;
    return head ? { bytes: Number(head.size) || null, ...(head.etag ? { etag: String(head.etag) } : {}) } : { bytes: null };
  };
  const pictures = [];
  for (const [name, shot] of [["evidence", "full"], ["battle", "battle_full"]]) {
    if (full[name]) pictures.push({ shot, ...(await about(full[name])) });
  }
  for (const [i, key] of fights.entries()) {
    const shot = shots.get(i + 1);
    pictures.push({ shot: `fight${i + 1}`, ...(Number.isFinite(shot?.t) ? { t: shot.t } : {}), ...(shot?.fight ? { fight: shot.fight } : {}),
      ...(shot?.level ? { level: shot.level } : {}), ...(await about(key)) });
  }
  // a Holo-Battle Sim run's fight logs: each copied in as Interlink's one is
  const statsByLog = objectList(extra.fightStatsByLog) || [];
  const fightLogs = [];
  for (const key of Array.isArray(extra.proofFightLogs) ? extra.proofFightLogs : []) {
    const n = simFightLogNumber(key);
    if (!n) continue;
    const fight = statsByLog.find((item) => item.n === n)?.fight;
    const object = await env.EVIDENCE.get(key).catch(() => null);
    const bytes = object ? new Uint8Array(await new Response(object.body).arrayBuffer()) : null;
    fightLogs.push({ n, ...(Number.isInteger(fight) ? { fight } : {}), ...(!bytes ? { bytes: null }
      : bytes.length <= PROOF_RECORD_LOG_BYTES ? { bytes: bytes.length, gzipBase64: base64Of(bytes) } : { bytes: bytes.length }) });
  }
  let fightLog = null;
  if (typeof extra.proofFightLog === "string") {
    const object = await env.EVIDENCE.get(extra.proofFightLog).catch(() => null);
    const bytes = object ? new Uint8Array(await new Response(object.body).arrayBuffer()) : null;
    fightLog = !bytes ? { bytes: null }
      : bytes.length <= PROOF_RECORD_LOG_BYTES ? { bytes: bytes.length, gzipBase64: base64Of(bytes) } : { bytes: bytes.length };
  }
  const check = parseJsonColumn(row.verifyJson);
  const record = {
    version: 1,
    submissionId: row.submissionId,
    sentAt: row.createdAt,
    keptAt: now,
    why: row.aged ? "7 days" : "replaced by a better run",
    fight: await proofFight(env, row),
    run: { kind: row.kind, score: row.score ?? null, stars: row.stars ?? null, clearTimeS: row.clearTimeS ?? null,
      cleared: row.cleared == null ? null : Boolean(row.cleared), teamDps: row.teamDps ?? null, players: parseJsonColumn(row.playersJson) || [] },
    check: { state: row.verifyState || null, ...(check && typeof check === "object" && !Array.isArray(check) ? check : {}) },
    pictures,
    ...(extra.fightStats && typeof extra.fightStats === "object" && !Array.isArray(extra.fightStats) ? { fightStats: extra.fightStats } : {}),
    ...(typeof extra.fightLogNote === "string" ? { fightLogNote: extra.fightLogNote } : {}),
    ...(fightLog ? { fightLog } : {}),
    ...(statsByLog.length ? { fightStatsByLog: statsByLog } : {}),
    ...(objectList(extra.fightLogNotes) ? { fightLogNotes: objectList(extra.fightLogNotes) } : {}),
    ...(fightLogs.length ? { fightLogs } : {}),
  };
  return JSON.parse(JSON.stringify(record));
}

function base64Of(bytes) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

// A run's proof file (extra.proofRecord), or null
async function storedProofRecord(env, extra) {
  if (typeof extra?.proofRecord !== "string" || !env.EVIDENCE) return null;
  const object = await env.EVIDENCE.get(extra.proofRecord).catch(() => null);
  if (!object) return null;
  try {
    return JSON.parse(await new Response(object.body).text());
  } catch {
    return null;
  }
}

// The profile's cards, as its owner arranged them: { order, hidden } of card ids, kept in profiles.preferences_json.
// Ids are checked for shape only, so a card the site adds later needs no server change (it goes last until arranged).
const PROFILE_CARD_ID = /^[a-z][a-z0-9-]{0,31}$/u;
function cleanProfileLayout(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const list = (value) => (Array.isArray(value) && value.length <= 32 && value.every((id) => PROFILE_CARD_ID.test(String(id)))
    ? [...new Set(value.map(String))] : null);
  const order = list(raw.order ?? []);
  const hidden = list(raw.hidden ?? []);
  if (!order || !hidden) return null;
  // a card's width in columns (2 or 3; 1 is the default) and its tallest height before it scrolls
  const sizes = (value, allowed) => {
    if (value === undefined || value === null) return {};
    if (typeof value !== "object" || Array.isArray(value)) return null;
    const entries = Object.entries(value);
    if (entries.length > 32 || !entries.every(([id, size]) => PROFILE_CARD_ID.test(id) && allowed.includes(size))) return null;
    return Object.fromEntries(entries);
  };
  const widths = sizes(raw.widths, [2, 3]);
  const heights = sizes(raw.heights, ["short", "medium", "tall", "none"]);
  if (!widths || !heights) return null;
  const layout = { order, hidden };
  if (Object.keys(widths).length) layout.widths = widths;
  if (Object.keys(heights).length) layout.heights = heights;
  return layout;
}
function storedProfileLayout(prefsJson) {
  try {
    return cleanProfileLayout(JSON.parse(prefsJson || "{}").profileLayout) || { order: [], hidden: [] };
  } catch {
    return { order: [], hidden: [] };
  }
}

// PUT /api/profile/layout {order, hidden, widths?, heights?}: the owner's arrangement; empty lists put it back to the site's default.
async function saveProfileLayout(request, env) {
  if (!browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await currentAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  let body;
  try {
    body = await readJsonBody(request, 4096);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const layout = cleanProfileLayout(body);
  if (!layout) return json({ error: "layout must be { order, hidden }: lists of card ids, with optional widths (2 or 3) and heights (short, medium, tall, none)." }, 400);
  const now = Math.floor(Date.now() / 1000);
  const empty = !layout.order.length && !layout.hidden.length && !layout.widths && !layout.heights;
  await env.DB.prepare(
    `INSERT INTO profiles (discord_id, display_name, bio, is_public, public_id, created_at, updated_at, preferences_json)
     VALUES (?1, NULL, NULL, 1, lower(hex(randomblob(8))), ?2, ?2, CASE WHEN ?3 IS NULL THEN NULL ELSE json_object('profileLayout', json(?3)) END)
     ON CONFLICT(discord_id) DO UPDATE SET updated_at = ?2, preferences_json = CASE WHEN ?3 IS NULL
       THEN json_remove(COALESCE(preferences_json, '{}'), '$.profileLayout')
       ELSE json_set(COALESCE(preferences_json, '{}'), '$.profileLayout', json(?3)) END`,
  ).bind(account.discordId, now, empty ? null : JSON.stringify(layout)).run();
  return json({ layout });
}

// PUT /api/profile/page { look, status, links, headline, line, blocks, bio? }: the player's own page as its edit mode saves it, all at
// once (src/profile-page.js says what's allowed). bio: the About me text, when it was edited too.
async function saveProfilePage(request, env) {
  if (!browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await currentAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  let body;
  try {
    body = await readJsonBody(request, 192 * 1024);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  let page = cleanProfilePage(body);
  const bio = body?.bio === undefined ? null : String(body.bio || "").trim();
  if (!page || (bio !== null && bio.length > 500)) return json({ error: "This page can't be saved: one of its parts isn't allowed or is too long." }, 400);
  const photoIds = await photoIdsOf(env, account.discordId);
  if (!placedPhotos(page).every((photo) => photoIds.includes(photo))) return json({ error: "That photo isn't on your profile any more." }, 400);
  page = pageWithPhotos(page, photoIds);
  const now = Math.floor(Date.now() / 1000);
  const [pageJson, rowsJson, freeJson] = keptPage(page);
  const layout = layoutOfPage(page);
  await env.DB.prepare(
    `INSERT INTO profiles (discord_id, display_name, bio, is_public, public_id, created_at, updated_at, preferences_json)
     VALUES (?1, NULL, NULLIF(?5, ''), 1, lower(hex(randomblob(8))), ?2, ?2, json_object('profilePage', json(?3), 'profilePageRows', json(?6), 'profilePageFree', json(?7), 'profileLayout', json(?4)))
     ON CONFLICT(discord_id) DO UPDATE SET updated_at = ?2, bio = CASE WHEN ?5 IS NULL THEN bio ELSE NULLIF(?5, '') END,
       preferences_json = json_set(COALESCE(preferences_json, '{}'), '$.profilePage', json(?3), '$.profilePageRows', json(?6), '$.profilePageFree', json(?7), '$.profileLayout', json(?4))`,
  ).bind(account.discordId, now, pageJson, JSON.stringify(layout), bio, rowsJson, freeJson).run();
  return json({ page, layout, ...(bio === null ? {} : { bio: bio || null }) });
}

// The trophies the owner hides from visitors: a list of trophy ids ("interlink-dps", "sim-2-earth", ...) kept in
// profiles.preferences_json as $.hiddenTrophies. Ids are checked for shape only, so a trophy added later needs no
// server change; every trophy shows until its owner hides it.
const TROPHY_KEY = /^[a-z0-9][a-z0-9_.:-]{0,63}$/u;
function cleanHiddenTrophies(raw) {
  if (!Array.isArray(raw) || raw.length > 100 || !raw.every((key) => typeof key === "string" && TROPHY_KEY.test(key))) return null;
  return [...new Set(raw)];
}
function storedHiddenTrophies(prefsJson) {
  try {
    return cleanHiddenTrophies(JSON.parse(prefsJson || "{}").hiddenTrophies) || [];
  } catch {
    return [];
  }
}

// PUT /api/profile/trophies {hidden: [trophy id, ...]}: the trophies visitors don't see; [] shows them all again.
async function saveHiddenTrophies(request, env) {
  if (!browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await currentAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  let body;
  try {
    body = await readJsonBody(request, 8192);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const hidden = cleanHiddenTrophies(body?.hidden);
  if (!hidden) return json({ error: "hidden must be a list of at most 100 trophy ids (lower-case letters, digits, - _ . :)." }, 400);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    `INSERT INTO profiles (discord_id, display_name, bio, is_public, public_id, created_at, updated_at, preferences_json)
     VALUES (?1, NULL, NULL, 1, lower(hex(randomblob(8))), ?2, ?2, CASE WHEN ?3 IS NULL THEN NULL ELSE json_object('hiddenTrophies', json(?3)) END)
     ON CONFLICT(discord_id) DO UPDATE SET updated_at = ?2, preferences_json = CASE WHEN ?3 IS NULL
       THEN json_remove(COALESCE(preferences_json, '{}'), '$.hiddenTrophies')
       ELSE json_set(COALESCE(preferences_json, '{}'), '$.hiddenTrophies', json(?3)) END`,
  ).bind(account.discordId, now, hidden.length ? JSON.stringify(hidden) : null).run();
  return json({ hidden });
}

// Search engines: the site's robots.txt names this sitemap, listing the public profiles whose owners leave
// "List my profile in search engines" on. Only the random public id is in it, never a Discord id or UID.
async function profilesSitemap(env) {
  const origin = configuredPublicSiteOrigin(env) || "https://aniilogs.app";
  const rows = await env.DB.prepare(
    `SELECT p.public_id AS publicId, p.updated_at AS updatedAt FROM profiles p
     WHERE ${LISTED_PROFILE} AND p.listed_in_search = 1 ORDER BY p.updated_at DESC LIMIT 5000`,
  ).all();
  const urls = (rows.results || []).filter((row) => /^[A-Za-z0-9]{8,24}$/u.test(String(row.publicId))).map((row) => {
    const lastmod = Number(row.updatedAt) > 0 ? `<lastmod>${new Date(Number(row.updatedAt) * 1000).toISOString().slice(0, 10)}</lastmod>` : "";
    return `<url><loc>${origin}/?profile=${row.publicId}</loc>${lastmod}</url>`;
  });
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
  return new Response(body, {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}

// ?profile=<game UID>: game UIDs are public, so a character's UID opens the profile of the account that linked it - its
// public profile, or "private" when that account's profile isn't public. Profile ids keep working as before.
async function resolveProfileId(env, id) {
  if (!/^\d{1,24}$/u.test(id) || await env.DB.prepare("SELECT 1 AS ok FROM profiles WHERE public_id = ? AND is_public = 1").bind(id).first())
    return { publicId: id };
  const row = await env.DB.prepare(
    "SELECT p.public_id AS publicId, p.is_public AS isPublic FROM game_characters gc LEFT JOIN profiles p ON p.discord_id = gc.discord_id WHERE gc.game_uid = ?",
  ).bind(id).first();
  if (!row) return { publicId: id };   // no such character: the usual "not found"
  return Number(row.isPublic) === 1 && row.publicId ? { publicId: row.publicId } : { private: true };
}

async function publicProfile(request, env, id) {
  const resolved = await resolveProfileId(env, id);
  if (resolved.private) return json({ error: "This profile is private.", private: true }, 404);
  const publicId = resolved.publicId;
  const profile = await env.DB.prepare(
    `SELECT discord_id AS discordId, bio, display_name AS displayName, findable_by_name AS findableByName, listed_in_search AS listedInSearch, preferences_json AS prefs, created_at AS joinedAt,
       ${discordNameSql("pr.discord_id")} AS discordName FROM profiles pr WHERE public_id = ? AND is_public = 1`,
  ).bind(publicId).first();
  if (!profile) return json({ error: "Profile not found." }, 404);
  // the owner opening their own link: the page shows them their own profile (with Edit) at this address
  const viewer = bearerToken(request) ? await currentAccount(request, env).catch(() => null) : null;
  // the blocks the owner hid never leave the server: the page only gets the ids, to leave them out
  const layout = storedProfileLayout(profile.prefs);
  const hiddenCards = new Set(layout.hidden);
  const storedPage = storedProfilePage(profile.prefs);
  const parts = profileVisibility(1, profile.prefs).parts.filter((part) => part !== "history" || !hiddenCards.has("history"));
  const shows = (part) => parts.includes(part);
  const [characters, main] = await Promise.all([
    env.DB.prepare(`SELECT character_name AS name, json_extract(stats_json, '$.level') AS level, json_extract(stats_json, '$.exp') AS exp,
         json_extract(stats_json, '$.expNeeded') AS expNeeded,
      json_extract(stats_json, '$.gender') AS gender, json_extract(stats_json, '$.server') AS server FROM game_characters
      WHERE discord_id = ? AND character_name IS NOT NULL ORDER BY last_seen_at DESC`)
      .bind(profile.discordId).all(),
    mainCharacter(env, profile.discordId),
  ]);
  const progressRow = await profileProgressRow(env, profile.discordId, main);
  const progress = savedProgress(progressRow);
  const stats = await characterStats(env, main);
  // board standing and trophies: only with the "standings" part (Custom), never a UID
  let leaderboards = null;
  let trophies = null;
  if (leaderboardPublic(env) && shows("standings")) {
    ({ leaderboards, trophies } = await profileBoards(env, profile.discordId));
    for (const [kind, card] of Object.entries(LEADERBOARD_KINDS)) {
      leaderboards[kind] = hiddenCards.has(card) ? [] : leaderboards[kind].map(({ gameUid, ...entry }) => entry);
    }
    if (hiddenCards.has("interlink")) Object.assign(leaderboards, { interlinkSeason: null, interlinkParts: null });
    // nor do the trophies the owner hid, one by one or with the whole card
    const hidden = new Set(storedHiddenTrophies(profile.prefs));
    trophies = hiddenCards.has("trophies") ? null : trophies.filter((trophy) => !hidden.has(trophy.id));
  }
  const allPhotos = photosPublic(1, profile.prefs);
  const onPage = allPhotos ? [] : photosOnPage(1, profile.prefs);
  const photos = allPhotos || onPage.length ? (await profilePhotos(env, profile.discordId, false)).filter((photo) => allPhotos || onPage.includes(photo.id)) : [];
  return json(withoutHiddenFacts({
    // the display name only when its owner lets players find them by it; otherwise their main character's name
    // or their Discord name (marked) when they picked it
    profile: { ...(profile.discordName ? { displayName: profile.discordName, nameSource: "discord" }
      : { displayName: (Number(profile.findableByName) === 1 && profile.displayName) || main?.name || characters.results?.[0]?.name || "Pathfinder" }), bio: shows("about") && !hiddenCards.has("about") ? profile.bio || null : null, avatarUrl: null, isPublic: true, listedInSearch: Number(profile.listedInSearch ?? 1) === 1,
      joinedAt: shows("about") ? Number(profile.joinedAt) || null : null },
    main: main?.name ? { name: main.name } : null,
    ...(viewer?.discordId === profile.discordId ? { own: true } : {}),
    parts,                                 // the parts this profile shows (the page leaves out the rest)
    layout,
    page: pageForVisitor(storedPage, { about: shows("about"), photos: allPhotos || onPage.length > 0, hidden: layout.hidden, photoIds: photos.map((photo) => photo.id) }),
    characters: shows("about") ? (characters.results || []).map((row) => ({ name: row.name, ...characterDetails(row) })) : [],
    presence: await profilePresence(env, profile.discordId),
    leaderboards,
    trophies,
    photos,
    // the Profile screen's numbers go with the collection, what the character wears with the characters
    gameStats: shows("collection") && !hiddenCards.has(storedPage?.v >= 2 ? "stats" : "collection") ? profileScreenNumbers(stats.gameStats) : null,
    worn: shows("about") ? stats.worn : null,
    collection: shows("collection") && !hiddenCards.has("collection") ? collectionSummary(progress?.completed, await releaseChecklist(env), progress?.completedChanges, await releaseCollections(env)) : null,
  }, storedPage));
}

// Profile photos: pictures players took in Aniimo, uploaded from the aLogs app (WebP, kept privately in R2 under
// photos/). They show wherever the profile shows - to the owner, and to everyone once the profile is public - with what
// the game recorded: when, which character, the Aniimo in it and where. Public views never carry the UID.
const PHOTO_MAX_BYTES = 4 * 1024 * 1024;
const PHOTOS_PER_ACCOUNT = 500;

function cleanPhotoMeta(raw) {
  const meta = raw && typeof raw === "object" ? raw : {};
  const gamePhotoId = String(meta.gamePhotoId || "");
  if (!/^[A-Za-z0-9_-]{8,64}$/u.test(gamePhotoId)) return { error: "The photo's game id is missing." };
  const int = (value, low, high) => (Number.isInteger(value) && value >= low && value <= high ? value : null);
  const num = (value) => (typeof value === "number" && Number.isFinite(value) && Math.abs(value) < 1e7 ? value : null);
  const gameUid = /^\d{6,20}$/u.test(String(meta.gameUid || "")) ? String(meta.gameUid) : null;
  const aniimo = Array.isArray(meta.aniimo) ? [...new Set(meta.aniimo.filter((id) => int(id, 1, 1e9) != null))].slice(0, 20) : [];
  return {
    gamePhotoId, gameUid,
    takenAt: int(meta.takenAt, 1e9, 1e10),
    sceneId: int(meta.sceneId, 0, 1e7),
    pos: meta.pos && typeof meta.pos === "object" ? { x: num(meta.pos.x), y: num(meta.pos.y), z: num(meta.pos.z) } : { x: null, y: null, z: null },
    aniimo,
    width: int(meta.width, 1, 10000),
    height: int(meta.height, 1, 10000),
  };
}

async function uploadProfilePhoto(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account) return json({ error: "Sign in to upload photos." }, 401);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  if (!env.EVIDENCE) return json({ error: "Photo uploads are unavailable." }, 503);
  if (Number(request.headers.get("content-length") || 0) > PHOTO_MAX_BYTES + 16384) return json({ error: "The photo is too large." }, 413);
  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "Could not read the upload." }, 400);
  }
  const photo = form.get("photo");
  if (!photo || typeof photo === "string" || !photo.size) return json({ error: "The photo is missing." }, 400);
  if (photo.size > PHOTO_MAX_BYTES) return json({ error: "The photo is too large." }, 413);
  const head = new Uint8Array(await photo.slice(0, 12).arrayBuffer());
  const text = (a, b) => String.fromCharCode(...head.slice(a, b));
  if (text(0, 4) !== "RIFF" || text(8, 12) !== "WEBP") return json({ error: "Photos are uploaded as WebP." }, 400);
  let meta;
  try {
    meta = cleanPhotoMeta(JSON.parse(String(form.get("meta") || "{}")));
  } catch {
    return json({ error: "The photo's details are invalid." }, 400);
  }
  if (meta.error) return json({ error: meta.error }, 400);
  if (meta.gameUid) {
    const owner = await env.DB.prepare("SELECT discord_id AS discordId FROM game_characters WHERE game_uid = ? LIMIT 1").bind(meta.gameUid).first();
    if (owner && owner.discordId !== account.discordId) return json({ error: "This character is linked to another account." }, 409);
  }
  const existing = await env.DB.prepare(
    "SELECT photo_id AS id FROM profile_photos WHERE discord_id = ? AND game_photo_id = ?",
  ).bind(account.discordId, meta.gamePhotoId).first();
  if (existing) return json({ ok: true, id: existing.id, duplicate: true });
  // staff took it off (profile-reports.js): the app sends new photos by itself, so it would be back at once
  if (await env.DB.prepare("SELECT 1 AS ok FROM profile_photo_removals WHERE discord_id = ? AND game_photo_id = ?").bind(account.discordId, meta.gamePhotoId).first()) {
    return json({ error: "Staff removed this photo from your profile." }, 403);
  }
  const { count } = await env.DB.prepare("SELECT COUNT(*) AS count FROM profile_photos WHERE discord_id = ?").bind(account.discordId).first();
  if (Number(count) >= PHOTOS_PER_ACCOUNT) return json({ error: `A profile holds up to ${PHOTOS_PER_ACCOUNT} photos: delete some first.` }, 409);

  const id = randomToken(12);
  const key = `photos/${account.discordId}/${id}.webp`;
  await env.EVIDENCE.put(key, photo.stream(), { httpMetadata: { contentType: "image/webp" } });
  await env.DB.prepare(
    `INSERT INTO profile_photos (photo_id, discord_id, game_photo_id, game_uid, taken_at, scene_id, pos_x, pos_y, pos_z,
       aniimo_json, width, height, size_bytes, photo_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(id, account.discordId, meta.gamePhotoId, meta.gameUid, meta.takenAt, meta.sceneId, meta.pos.x, meta.pos.y, meta.pos.z,
    JSON.stringify(meta.aniimo), meta.width, meta.height, photo.size, key, Math.floor(Date.now() / 1000)).run();
  return json({ ok: true, id }, 201);
}

// An account's photos, newest first. `owner` adds what only the owner sees (the UID and the game's photo id).
async function profilePhotos(env, discordId, owner) {
  const { results } = await env.DB.prepare(
    `SELECT p.photo_id AS id, p.game_photo_id AS gamePhotoId, p.game_uid AS gameUid, p.taken_at AS takenAt, p.scene_id AS sceneId,
       p.pos_x AS x, p.pos_y AS y, p.pos_z AS z, p.aniimo_json AS aniimo, p.width, p.height, gc.character_name AS character
     FROM profile_photos p LEFT JOIN game_characters gc ON gc.game_uid = p.game_uid AND gc.discord_id = p.discord_id
     WHERE p.discord_id = ? ORDER BY COALESCE(p.taken_at, p.created_at) DESC LIMIT ?`,
  ).bind(discordId, PHOTOS_PER_ACCOUNT).all();
  return (results || []).map((row) => ({
    id: row.id,
    url: `/api/photos/${row.id}`,
    takenAt: row.takenAt,
    character: row.character || null,
    sceneId: row.sceneId,
    pos: row.x == null ? null : { x: row.x, y: row.y, z: row.z },
    aniimo: parseJsonColumn(row.aniimo) || [],
    width: row.width,
    height: row.height,
    ...(owner ? { gameUid: row.gameUid, gamePhotoId: row.gamePhotoId } : {}),
  }));
}

async function listOwnPhotos(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  return json({ photos: await profilePhotos(env, account.discordId, true) });
}

const photoIdsOf = async (env, discordId) => (await env.DB.prepare("SELECT photo_id AS id FROM profile_photos WHERE discord_id = ?").bind(discordId).all()).results.map((row) => row.id);

// One photo gone for good: its file, its row, and what the player's page says about it (cover, place, caption,
// background). photo: { id, discordId, photoKey }; also: more statements for the same batch.
async function dropPhoto(env, photo, also = []) {
  await env.EVIDENCE?.delete(photo.photoKey);
  const profile = await env.DB.prepare("SELECT preferences_json AS prefs FROM profiles WHERE discord_id = ?").bind(photo.discordId).first();
  const page = storedProfilePage(profile?.prefs);
  const left = page ? (await photoIdsOf(env, photo.discordId)).filter((id) => id !== photo.id) : [];
  await env.DB.batch([
    env.DB.prepare("DELETE FROM profile_photos WHERE photo_id = ?").bind(photo.id),
    ...(page ? [env.DB.prepare(`UPDATE profiles SET preferences_json = ${KEEP_PAGE} WHERE discord_id = ?`)
      .bind(...keptPage(pageWithPhotos(page, left)), photo.discordId)] : []),
    ...also,
  ]);
}

async function deleteProfilePhoto(request, env, photoId) {
  const account = await leaderboardAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const row = await env.DB.prepare("SELECT discord_id AS discordId, photo_key AS photoKey FROM profile_photos WHERE photo_id = ?").bind(photoId).first();
  if (!row) return json({ error: "Photo not found." }, 404);
  if (row.discordId !== account.discordId && !account.developerModeAvailable) return json({ error: "You can only delete your own photos." }, 403);
  await dropPhoto(env, { ...row, id: photoId });
  return json({ ok: true });
}

// Photos are for anyone while the profile shows them: public, with Photos ticked (Custom) and the card not hidden.
const photosTicked = (isPublic, prefsJson) => profileVisibility(isPublic, prefsJson).parts.includes("photos");
function photosPublic(isPublic, prefsJson) {
  return photosTicked(isPublic, prefsJson) && !storedProfileLayout(prefsJson).hidden.includes("photos");
}
// On a page of blocks the photos on the page itself (background, cover, a photo's own block) show without that card too.
function photosOnPage(isPublic, prefsJson) {
  const page = storedProfilePage(prefsJson);
  return page?.v >= 2 && photosTicked(isPublic, prefsJson) ? shownPhotos(page) : [];
}

// The picture itself: for anyone while its profile shows photos, else for its owner (and developers) only.
async function profilePhotoImage(request, env, photoId) {
  const row = await env.DB.prepare(
    `SELECT p.discord_id AS discordId, p.photo_key AS photoKey, COALESCE(pr.is_public, 0) AS isPublic, pr.preferences_json AS prefs
     FROM profile_photos p LEFT JOIN profiles pr ON pr.discord_id = p.discord_id WHERE p.photo_id = ?`,
  ).bind(photoId).first();
  if (!row || !env.EVIDENCE) return json({ error: "Photo not found." }, 404);
  const visible = photosPublic(row.isPublic, row.prefs) || photosOnPage(row.isPublic, row.prefs).includes(photoId);
  if (!visible) {
    const account = await leaderboardAccount(request, env);
    if (!account || (account.discordId !== row.discordId && !account.developerModeAvailable)) return json({ error: "Photo not found." }, 404);
  }
  const object = await env.EVIDENCE.get(row.photoKey);
  if (!object) return json({ error: "Photo not found." }, 404);
  const headers = securityHeaders(new Headers());
  headers.set("content-type", "image/webp");
  headers.set("cache-control", visible ? "public, max-age=3600" : "private, no-store");
  return new Response(object.body, { status: 200, headers });
}

async function deleteOwnAccount(request, env) {
  if (!browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await currentAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  let body;
  try {
    body = await readJsonBody(request, 512);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  if (body.confirmation !== "DELETE") {
    return json({ error: "Type DELETE to confirm account deletion." }, 400);
  }

  const discordId = account.discordId;
  if (env.EVIDENCE) {
    const { results } = await env.DB.prepare(
      `SELECT evidence_key AS evidenceKey, battle_evidence_key AS battleKey, extra_json AS extraJson, created_at AS createdAt FROM leaderboard_submissions
       WHERE discord_id = ? AND (evidence_key IS NOT NULL OR battle_evidence_key IS NOT NULL OR json_extract(extra_json, '$.proofRecord') IS NOT NULL)`,
    ).bind(discordId).all();
    for (const row of results || []) {
      for (const key of runFileKeys(row)) await env.EVIDENCE.delete(key);
    }
    await dropClips(env, "submission_id IN (SELECT submission_id FROM leaderboard_submissions WHERE discord_id = ?)", discordId)
      .catch((error) => console.error("Deleting an account's clips failed", error));
    const photos = await env.DB.prepare("SELECT photo_key AS photoKey FROM profile_photos WHERE discord_id = ?").bind(discordId).all();
    for (const row of photos.results || []) {
      await env.EVIDENCE.delete(row.photoKey);
    }
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM auth_handoffs WHERE discord_id = ?").bind(discordId),
    env.DB.prepare("DELETE FROM leaderboard_tokens WHERE discord_id = ?").bind(discordId),
    env.DB.prepare("DELETE FROM leaderboard_submissions WHERE discord_id = ?").bind(discordId),
    env.DB.prepare("UPDATE leaderboard_submissions SET sent_by = NULL WHERE sent_by = ?").bind(discordId),
    env.DB.prepare("DELETE FROM game_characters WHERE discord_id = ?").bind(discordId),
    env.DB.prepare("DELETE FROM interlink_presence WHERE discord_id = ?").bind(discordId),
    env.DB.prepare("DELETE FROM player_sightings WHERE seen_by = ?").bind(discordId),
    env.DB.prepare("DELETE FROM sim_teams WHERE discord_id = ?").bind(discordId),
    env.DB.prepare("DELETE FROM battle_parties WHERE discord_id = ?").bind(discordId),
    env.DB.prepare("DELETE FROM own_aniimo WHERE discord_id = ?").bind(discordId),
    env.DB.prepare("DELETE FROM profile_photos WHERE discord_id = ?").bind(discordId),
    env.DB.prepare("DELETE FROM map_shares WHERE creator_discord_id = ?").bind(discordId),
    env.DB.prepare("DELETE FROM progress_snapshots WHERE discord_id = ?").bind(discordId),
    env.DB.prepare("DELETE FROM profiles WHERE discord_id = ?").bind(discordId),
    env.DB.prepare("DELETE FROM sessions WHERE discord_id = ?").bind(discordId),
    env.DB.prepare("DELETE FROM users WHERE discord_id = ?").bind(discordId),
  ]);
  return json({ ok: true }, 200, { "set-cookie": clearCookie(SESSION_COOKIE) });
}

// ---------------------------------------------------------------- leaderboards
// Holo-Battle Interlink and Holo-Battle Sim records submitted by the desktop meter, which reads the game's own
// result screens. Gated: until LEADERBOARD_PUBLIC is "true", only developer accounts can submit or read.

// Interlink (boss rush) weeks from the game client data (bossrush cycle table, region 1 times): which three bosses
// each week has and the season it belongs to. Regenerate when a game patch adds weeks.
const INTERLINK_CYCLES = Object.freeze([
  {"id":"1","season":0,"start":1760644800,"end":1769155199,"level":36,"bosses":[{"id":"80000095","name":"Alpha Geoclaw"},{"id":"80000096","name":"Alpha Minespine"},{"id":"80000097","name":"Alpha Tubster"}]},
  {"id":"1000","season":0,"start":1769630400,"end":1770278399,"level":36,"bosses":[{"id":"80000095","name":"Alpha Geoclaw"},{"id":"80000096","name":"Alpha Minespine"},{"id":"80000097","name":"Alpha Tubster"}]},
  {"id":"1001","season":0,"start":1770235200,"end":1770623999,"level":36,"bosses":[{"id":"80000098","name":"Alpha Scorchhowl"},{"id":"80000096","name":"Alpha Minespine"},{"id":"80000097","name":"Alpha Tubster"}]},
  {"id":"1002","season":1,"start":1770580800,"end":1775375999,"level":60,"bosses":[{"id":"80000095","name":"Alpha Geoclaw"},{"id":"80000096","name":"Alpha Minespine"},{"id":"80000097","name":"Alpha Tubster"}]},
  {"id":"1003","season":0,"start":1775332800,"end":1782806399,"level":36,"bosses":[{"id":"80000099","name":"Alpha Irisal"},{"id":"80000097","name":"Alpha Tubster"},{"id":"80000101","name":"Alpha Bouldus"}]},
  {"id":"2000","season":116,"start":1783540800,"end":1784534399,"level":60,"bosses":[{"id":"80000099","name":"Alpha Irisal"},{"id":"80000097","name":"Alpha Tubster"},{"id":"80000101","name":"Alpha Bouldus"}]},
  {"id":"2001","season":116,"start":1784145600,"end":1785139199,"level":60,"bosses":[{"id":"80000098","name":"Alpha Scorchhowl"},{"id":"80000096","name":"Alpha Minespine"},{"id":"80000102","name":"Alpha Panpanta"}]},
  {"id":"2002","season":116,"start":1784750400,"end":1785743999,"level":60,"bosses":[{"id":"80000099","name":"Alpha Irisal"},{"id":"80000097","name":"Alpha Tubster"},{"id":"80000101","name":"Alpha Bouldus"}]},
  {"id":"3000","season":1,"start":1790193600,"end":1790582399,"level":1,"bosses":[{"id":"80000099","name":"Alpha Irisal"},{"id":"80000097","name":"Alpha Tubster"},{"id":"80000101","name":"Alpha Bouldus"}]},
  {"id":"3001","season":1,"start":1790798400,"end":1791187199,"level":1,"bosses":[{"id":"80000098","name":"Alpha Scorchhowl"},{"id":"80000096","name":"Alpha Minespine"},{"id":"80000103","name":"Alpha Luminelle"}]},
  {"id":"3002","season":1,"start":1791403200,"end":1791791999,"level":1,"bosses":[{"id":"80000104","name":"Alpha Blazen"},{"id":"80000105","name":"Omega Sherro"},{"id":"80000106","name":"Alpha Grizbo"}]},
  {"id":"3003","season":1,"start":1792008000,"end":1792396799,"level":1,"bosses":[{"id":"80000099","name":"Alpha Irisal"},{"id":"80000102","name":"Alpha Panpanta"},{"id":"80000108","name":"Alpha Rookey"}]},
  {"id":"3005","season":1,"start":1792612800,"end":1793001599,"level":1,"bosses":[{"id":"80000109","name":"Omega Sherro"},{"id":"80000107","name":"Omega Infergon"},{"id":"80000100","name":"Omega Tucking"}]},
]);

const LEADERBOARD_TOKEN_PREFIX = "alb_";
const MAX_SUBMISSION_BYTES = 64 * 1024;
// A run's proof: the app sends JPEGs - the cropped result screen ("evidence", from aLogs B2 at native size, ~0.3-0.6 MB
// at 4K), the whole screen ("evidence_full", at most 1920 wide, ~0.2-0.4 MB) and the same pair for Battle Data
// ("battle", "battle_full"), and the Party screen as it was when the battle started ("party": the leader or anyone can
// still change their Aniimo until then, so it's the last capture). Each image is capped here; anything larger isn't a
// screenshot from the app. Holo-Battle Sim's run also sends its Gizmo screen, a whole screen for each part of the list
// ("gizmo1"...), at most MAX_GIZMO_SHOTS of them. An Interlink run can also send pictures of the fight itself ("fight1"
// ... "fight12", each right after the biggest hit of a part of the fight): for staff only, never public (the owner).
const MAX_EVIDENCE_BYTES = 1536 * 1024;
const MAX_GIZMO_SHOTS = 24;                                    // aLogs sends up to 20: a long list takes more than 12
const MAX_FIGHT_SHOTS = 12;
const EVIDENCE_PARTS = 5 + 12 + MAX_FIGHT_SHOTS;            // for the size limits: the Gizmo views are far under a part's most
// A Holo-Battle Sim run's update can bring pictures and a log of every fight of the run (staff only, as Interlink's):
// "fight1" ... "fight40" (extra.fightShots [{ n, t, fight }]: fight = the fight's 1-based number in the run; or, for a
// picture of a level without a boss fight, [{ n, t, level }]) and
// "fightlog1" ... "fightlog6" (extra.fightLogs [{ n, fight, rows }]), each log the same CSV as Interlink's.
const MAX_SIM_FIGHT_SHOTS = 40;
const MAX_SIM_FIGHTS = 24;
const MAX_SIM_LEVEL = 40;
const MAX_SIM_FIGHT_LOGS = 6;
// The fight log ("fightlog", with the fight pictures, staff only): aLogs' fight CSV, gzip-compressed (src/fight-log.js
// reads it). Kept as sent; read under hard caps. One that is too big, isn't gzip or has too few rows is left out: it
// never rejects or holds up the run (extra.fightLogNote says why).
const FIGHT_LOG = Object.freeze({ bytes: 400 * 1024, unpacked: 3 * 1024 * 1024, lines: 30000 });
// The largest request: every picture and log a run can send (Interlink's limit; a Holo-Battle Sim run's, with its
// fights' pictures and logs, is checked once the request says it is one; room for 24 of its pictures at their largest:
// they are a sixth of that, so all 40 fit)
const MAX_REQUEST_BYTES = MAX_SUBMISSION_BYTES + EVIDENCE_PARTS * MAX_EVIDENCE_BYTES + FIGHT_LOG.bytes + 16384;
const MAX_SIM_REQUEST_BYTES = MAX_SUBMISSION_BYTES + (EVIDENCE_PARTS - MAX_FIGHT_SHOTS + 24) * MAX_EVIDENCE_BYTES
  + (1 + MAX_SIM_FIGHT_LOGS) * FIGHT_LOG.bytes + 32768;
const FIGHT_LOG_TYPES = new Set(["application/gzip", "application/x-gzip", "application/octet-stream"]);
const EVIDENCE_TYPES = Object.freeze({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" });
const LEADERBOARD_KINDS = Object.freeze({
  interlink_run: "interlink",
  interlink_week: "interlink",
  interlink_best: "interlink",
  sim_run: "sim",
  eggheist_season: "eggheist",
  eggheist_match: "eggheist",
});
const LEADERBOARD_MODES = Object.freeze(["interlink", "sim", "eggheist"]);
// Sortable columns and their natural direction (lower clear time is better).
const LEADERBOARD_SORTS = Object.freeze({
  standing: "DESC",
  score: "DESC",
  stars: "DESC",
  clear_time_s: "ASC",
  team_dps: "DESC",
  meter_dps: "DESC",
  meter_damage: "DESC",
  floors: "DESC",
  party_size: "ASC",
  boss_level: "DESC",
  played_at: "DESC",
  p_dps: "DESC",
  p_break: "DESC",
  p_taken: "DESC",
  p_heal: "DESC",
  difficulty: "DESC",
  player: "ASC",
  cycle: "DESC",
  cleared: "DESC",
  style: "ASC",
});
// Egg Heist difficulties, hardest first
// Holo-Battle Sim stages, from the client's tables (rogue_difficulty_data, rogue_season_data), newest season first.
// Season 1: an element (Grass, Water, Fire) at Easy, Normal (the English client says "Common") or Hard ("Training of
// Water - Hard", Basic Training) or at Challenge ("Crucible of Fire - Challenge", which the Victory screen also calls
// "Trial of Fire", Elemental Crucible). Season 2: Earth, Lightning or Dark at Easy to Trial ("Earth Training - Trial");
// the game's own leaderboard ranks Trial only. A run is stored by season (cycle), element (trial) and difficulty: one
// board each. The facets send these rules to the page; a game update that adds a season only needs one added here.
// season: the rotation number in the game tables (rogue_season_data index + 1), which runs are stored under (cycle);
// label: the game season it belongs to. The game numbers Sim rotations on their own: game Season 1 had rotations 1
// and 2 (shown as its two splits, like Interlink), game Season 2 began with rotation 3 on 10 Dec 2026.
const simSeason = (season, label, start, end, elements, stages) => Object.freeze({
  season, label, start: Date.parse(start) / 1000, end: Date.parse(end) / 1000, elements: Object.freeze(elements),
  difficulties: Object.freeze(stages.flatMap((stage) => stage.difficulties)),     // easiest to hardest
  stages: Object.freeze(stages.map((stage) => Object.freeze({ ...stage, difficulties: Object.freeze(stage.difficulties) }))),
});
const SIM_RULES = Object.freeze({
  seasons: Object.freeze([
    simSeason(3, "Season 2", "2026-12-10T02:00:00Z", "2027-01-20T23:59:59Z", ["Fire", "Lightning", "Ice"], [
      { id: "training", label: "Training", name: "{element} Training", difficulties: ["Easy", "Normal", "Hard", "Challenge", "Trial"] },
    ]),
    simSeason(2, "Season 1 · Split 2", "2026-10-29T02:00:00Z", "2026-12-09T23:59:59Z", ["Earth", "Lightning", "Dark"], [
      { id: "training", label: "Training", name: "{element} Training", difficulties: ["Easy", "Normal", "Hard", "Challenge", "Trial"] },
    ]),
    simSeason(1, "Season 1 · Split 1", "2026-07-31T20:00:00Z", "2026-10-28T23:59:59Z", ["Grass", "Water", "Fire"], [
      { id: "basic", label: "Basic Training", name: "Training of {element}", difficulties: ["Easy", "Normal", "Hard"] },
      { id: "crucible", label: "Elemental Crucible", name: "Crucible of {element}", alias: "Trial of {element}", difficulties: ["Challenge"] },
    ]),
  ]),
  aliases: Object.freeze({ Common: "Normal" }),                                     // Season 1's English Normal
  // the Training Styles, the tabs of the game's own Holo-Battle Sim leaderboard (rank_base_data 30001-30003)
  styles: Object.freeze(["Energy", "Surge", "Defense", "Vitality", "Ironclad", "Valor", "Wealth", "Assault"]),     // Assault: Season 2
  // each style's Alpha Transformation (the game's rogue_transform_data, by the gizmo series' id): the alpha on the Victory
  // screen says which style the run ended with, whatever was picked at the start
  alphas: Object.freeze({ Irisal: "Energy", Blazen: "Surge", Tubster: "Defense", Leafy: "Vitality", Helgon: "Ironclad", Scorchhowl: "Valor",
    Stellarys: "Wealth", Jeburst: "Assault" }),
  confirmed: true,
});
// A Sim run's style is its alpha's. aLogs before 0.1.40 (RC38) named it from the first Core instead, which can be of any
// style: from those only the alpha counts, and without one the run has no style.
const SIM_STYLE_FROM_ALPHA = "0.1.40+rc.38";
function settledSimStyle(setup, clientVersion) {
  if (!setup || typeof setup !== "object" || Array.isArray(setup)) return setup;
  const alpha = Object.hasOwn(SIM_RULES.alphas, String(setup.transform)) ? SIM_RULES.alphas[setup.transform] : null;
  if (alpha) return { ...setup, style: alpha };
  const rank = clientVersionRank(clientVersion);
  if (rank < 0 || rank >= clientVersionRank(SIM_STYLE_FROM_ALPHA) || !setup.style) return setup;
  const { style: _style, ...rest } = setup;
  return rest;
}
// "Training of Water", "Trial of Fire", "Crucible of Fire", "Earth Training" or just "Fire": the element, or null
function simElement(trial) {
  const match = String(trial || "").trim().match(/^(?:(?:Training|Trial|Crucible) of )?([A-Za-z]+)(?: Training)?$/iu);
  const word = match?.[1].toLowerCase();
  return SIM_RULES.seasons.flatMap((season) => season.elements).find((element) => element.toLowerCase() === word) || null;
}
// the season a run belongs to: the one with its element (the one it was played in, should a later season reuse it)
function simSeasonOf(element, playedAt = null, cycle = null) {
  const sent = SIM_RULES.seasons.find((season) => String(season.season) === String(cycle ?? ""));
  if (sent && (!element || sent.elements.includes(element))) return sent;
  const seasons = SIM_RULES.seasons.filter((season) => !element || season.elements.includes(element));
  return seasons.find((season) => playedAt && season.start <= playedAt && playedAt <= season.end)
    || seasons.find((season) => playedAt && season.start <= playedAt) || seasons.at(-1) || null;
}
// the game season a stored rotation (cycle) belongs to, for pages: "Season 2", "Season 1 · Split 2"
function simSeasonLabel(cycle) {
  return SIM_RULES.seasons.find((season) => String(season.season) === String(cycle ?? ""))?.label || null;
}
// Egg Heist's seasons, by the game's season_stage_timeline_data (the same on all four servers; from the first stage's
// start to the last one's end, in seconds). A new season goes in here once the game's files have it.
const EGG_SEASONS = Object.freeze([
  Object.freeze({ cycle: "S1", start: 1789502400, end: 1796860799 }),       // 2026-09-15 20:00 - 2026-12-09 23:59:59 UTC
  Object.freeze({ cycle: "S2", start: 1796868000, end: 1804118399 }),       // 2026-12-10 02:00 - 2027-03-03 23:59:59 UTC
]);
// the season a match was played in; null between and outside the known ones
function eggSeasonAt(at) {
  return EGG_SEASONS.find((season) => season.start <= at && at <= season.end)?.cycle || null;
}
function simDifficulty(difficulty) {
  return SIM_RULES.aliases[difficulty] || difficulty;
}
function simStage(difficulty, season = null) {
  const seasonRules = typeof season === "object" && season ? season : simSeasonOf(null, null, season);
  return seasonRules?.stages.find((stage) => stage.difficulties.includes(difficulty)) || null;
}
function simStageName(element, difficulty, cycle = null) {
  const stage = simStage(difficulty, simSeasonOf(element, null, cycle));
  return element && stage ? stage.name.replace("{element}", element) : element || null;
}

const DIFFICULTY_RANK_SQL = (prefix) => `CASE ${prefix}difficulty WHEN 'Chaos' THEN 4 WHEN 'Nightmare' THEN 3 WHEN 'Hard' THEN 2 WHEN 'Normal' THEN 1 ELSE 0 END`;
// Sorts that only order the rows: each player's row is still their best by the board's main measure (best loot,
// best score...), then the list is ordered by name, date, difficulty, season, outcome, Training Style or party size.
// Rows without the value stay on the board, last (difficulty keeps only rows that have one).
const DISPLAY_SORTS = new Set(["player", "played_at", "difficulty", "cycle", "cleared", "style", "party_size"]);
const LEADERBOARD_DEFAULT_SORT = Object.freeze({
  interlink_run: "score",
  interlink_week: "score",
  interlink_best: "score",
  sim_run: "clear_time_s",
  eggheist_season: "standing",
  eggheist_match: "score",
});

export function leaderboardPublic(env) {
  return String(env?.LEADERBOARD_PUBLIC || "").toLowerCase() === "true";
}

async function accountIsDeveloper(discordId, env) {
  if (developerAccountAllowed(discordId, env)) return true;
  try {
    return Boolean(await env.DB.prepare(
      "SELECT discord_id AS discordId FROM developer_roles WHERE discord_id = ? LIMIT 1",
    ).bind(String(discordId)).first());
  } catch (error) {
    console.error("Could not read developer role", error);
    return false;
  }
}

function bearerToken(request) {
  return (request.headers.get("authorization") || "").match(/^Bearer ([A-Za-z0-9_-]{32,256})$/u)?.[1] || "";
}

// The desktop app authenticates with a leaderboard token; the website with its normal session.
async function leaderboardAccount(request, env) {
  if (!env.DB) return null;
  const raw = bearerToken(request);
  if (raw.startsWith(LEADERBOARD_TOKEN_PREFIX)) {
    const tokenHash = await sha256(raw);
    const row = await env.DB.prepare(
      `SELECT leaderboard_tokens.discord_id AS discordId
       FROM leaderboard_tokens
       JOIN users ON users.discord_id = leaderboard_tokens.discord_id
       WHERE leaderboard_tokens.token_hash = ? AND leaderboard_tokens.revoked_at IS NULL
       LIMIT 1`,
    ).bind(tokenHash).first();
    if (!row) return null;
    await env.DB.prepare("UPDATE leaderboard_tokens SET last_used_at = ? WHERE token_hash = ?")
      .bind(Math.floor(Date.now() / 1000), tokenHash).run();
    const discordId = String(row.discordId);
    return { discordId, viaToken: true, ...await accountRoleFields(discordId, env) };
  }
  const account = await currentAccount(request, env);
  return account ? { ...account, viaToken: false } : null;
}

function leaderboardAllowed(account, env) {
  return leaderboardPublic(env) || Boolean(account?.developerModeAvailable);
}

function gatedResponse(account) {
  return account
    ? json({ error: "Leaderboards are in developer preview." }, 403)
    : json({ error: "Authentication required." }, 401);
}

async function leaderboardStatus(request, env) {
  const account = await leaderboardAccount(request, env);
  return json({
    public: leaderboardPublic(env),
    authenticated: Boolean(account),
    canRead: leaderboardAllowed(account, env),
    canSubmit: Boolean(account) && leaderboardAllowed(account, env),
    canModerate: Boolean(account?.developerModeAvailable),
    canDeleteRuns: can(account, "runs.delete"),         // any run, from the proof viewer: the owner only
    evidenceStorage: Boolean(env.EVIDENCE),
  });
}

async function createLeaderboardToken(request, env) {
  if (!browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await currentAccount(request, env);
  if (!account || !leaderboardAllowed(account, env)) return gatedResponse(account);
  let body;
  try {
    body = await readJsonBody(request, 1024);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const label = String(body.label || "Desktop meter").trim().slice(0, 60) || "Desktop meter";
  const raw = `${LEADERBOARD_TOKEN_PREFIX}${randomToken(36)}`;
  const tokenHash = await sha256(raw);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    "INSERT INTO leaderboard_tokens (token_hash, discord_id, label, created_at) VALUES (?, ?, ?, ?)",
  ).bind(tokenHash, account.discordId, label, now).run();
  return json({ token: raw, tokenId: tokenHash.slice(0, 12), label, createdAt: now }, 201);
}

async function listLeaderboardTokens(request, env) {
  const account = await currentAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  const { results } = await env.DB.prepare(
    `SELECT token_hash AS tokenHash, label, created_at AS createdAt, last_used_at AS lastUsedAt
     FROM leaderboard_tokens WHERE discord_id = ? AND revoked_at IS NULL ORDER BY created_at DESC`,
  ).bind(account.discordId).all();
  return json({
    tokens: (results || []).map((row) => ({
      tokenId: String(row.tokenHash).slice(0, 12),
      label: row.label,
      createdAt: Number(row.createdAt),
      lastUsedAt: row.lastUsedAt == null ? null : Number(row.lastUsedAt),
    })),
  });
}

async function revokeLeaderboardToken(request, env, tokenId) {
  if (!browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await currentAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  if (!/^[A-Za-z0-9_-]{12}$/u.test(tokenId)) return json({ error: "Token not found." }, 404);
  const result = await env.DB.prepare(
    `UPDATE leaderboard_tokens SET revoked_at = ?
     WHERE discord_id = ? AND substr(token_hash, 1, 12) = ? AND revoked_at IS NULL`,
  ).bind(Math.floor(Date.now() / 1000), account.discordId, tokenId).run();
  if (Number(result.meta?.changes || 0) < 1) return json({ error: "Token not found." }, 404);
  return json({ ok: true });
}

function boundedInteger(value, min, max) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max ? number : undefined;
}

function boundedNumber(value, min, max) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max ? number : undefined;
}

// nameSkeleton (names that look the same) lives in bots.js, beside the seat rule that also uses it
export { nameSkeleton };

function boundedText(value, maxLength, pattern = null) {
  if (value === null || value === undefined || value === "") return null;
  const text = String(value).trim();
  if (!text || text.length > maxLength || (pattern && !pattern.test(text))) return undefined;
  return text;
}

// Validates and normalizes one desktop submission. Returns { record } or { error }.
export function leaderboardSubmission(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "Submission must be an object." };
  const kind = String(value.kind || "");
  const mode = LEADERBOARD_KINDS[kind];
  if (!mode) return { error: "Unknown submission kind." };
  const boss = value.boss && typeof value.boss === "object" ? value.boss : {};
  const rank = value.rank && typeof value.rank === "object" ? value.rank : {};
  const record = {
    kind,
    mode,
    clientRunId: boundedText(value.clientRunId, 120, /^[A-Za-z0-9_.:-]+$/u),
    gameUid: boundedText(value.gameUid, 24, /^\d+$/u),
    cycle: boundedText(value.cycle, 24, /^[A-Za-z0-9_.-]+$/u),
    bossId: boundedText(boss.id, 24, /^[A-Za-z0-9_-]+$/u),
    bossName: boundedText(boss.name, 80),
    bossLevel: boundedInteger(boss.level, 1, 200),
    score: boundedInteger(value.score, 0, 1e9),
    rankTier: boundedInteger(rank.tier, 1, 7),
    rankSubtier: boundedInteger(rank.subtier, 1, 10),
    rankName: boundedText(rank.name, 40),
    stars: boundedInteger(value.stars, 0, 10000),
    clearTimeS: boundedNumber(value.clearTimeS, 0, 7 * 24 * 3600),
    cleared: value.cleared === undefined || value.cleared === null ? null : (value.cleared ? 1 : 0),
    floors: boundedInteger(value.floors, 0, 100),
    teamDps: boundedInteger(value.teamDps, 0, 1e12),
    meterDps: boundedInteger(value.meterDps, 0, 1e12),
    meterDamage: boundedInteger(value.meterDamage, 0, 1e15),
    partySize: boundedInteger(value.partySize, 1, 4),
    clientVersion: boundedText(value.clientVersion, 40),
    server: boundedText(value.server, 40),
    playedAt: boundedInteger(value.playedAt, 1.5e9, 4e9),
    // Egg Heist matches and Holo-Battle Sim runs: the difficulty shown on the end screen; Egg Heist's Total Defeats
    difficulty: boundedText(value.difficulty, 20, /^[A-Za-z ]+$/u),
    // Holo-Battle Sim: the trial named on the Victory screen ("Training of Water", "Trial of Fire")
    trial: boundedText(value.trial, 40, /^[A-Za-z][A-Za-z' -]*$/u),
    defeats: boundedInteger(value.defeats, 0, 1000),
  };
  const bad = Object.entries(record).find(([, field]) => field === undefined);
  if (bad) return { error: `Field ${bad[0]} is invalid.` };
  // a Holo-Battle Sim run names one of the game's stages: stored by season (cycle) and element, with a difficulty
  // that season's stages have
  if (record.kind === "sim_run") {
    if (record.trial !== null) {
      record.trial = simElement(record.trial);
      if (!record.trial) return { error: "Field trial is invalid." };
    }
    const season = record.trial ? simSeasonOf(record.trial, record.playedAt) : null;
    record.cycle = season ? String(season.season) : null;
    if (record.difficulty !== null) {
      record.difficulty = simDifficulty(record.difficulty);
      const allowed = season ? season.difficulties : SIM_RULES.seasons.flatMap((item) => item.difficulties);
      if (!allowed.includes(record.difficulty)) return { error: "Field difficulty is invalid." };
    }
  } else record.trial = null;
  if (!record.clientRunId) return { error: "clientRunId is required." };

  const players = value.players ?? [];
  if (!Array.isArray(players) || players.length > 4) return { error: "players must be a list of up to 4." };
  const cleanPlayers = [];
  for (const player of players) {
    if (!player || typeof player !== "object" || Array.isArray(player)) return { error: "Each player must be an object." };
    const clean = {
      name: boundedText(player.name, 40),
      stat: boundedText(player.stat, 60),
      value: boundedInteger(player.value, 0, 1e15),
      avgDps: boundedInteger(player.avgDps, 0, 1e12),
      breakValue: boundedInteger(player.breakValue, 0, 1e15),
      damageTaken: boundedInteger(player.damageTaken, 0, 1e15),
      heal: boundedInteger(player.heal, 0, 1e15),
      ai: player.ai === undefined ? null : Boolean(player.ai),
      self: player.self === undefined ? null : Boolean(player.self),
      uid: boundedText(player.uid, 24, /^\d+$/u),     // the teammate's UID, when the game showed it with the run
    };
    if (Object.values(clean).some((field) => field === undefined)) return { error: "A player field is invalid." };
    if (clean.name) clean.skel = nameSkeleton(clean.name);
    // the "Last Strike" stamp on their Battle Data card (aLogs above 0.1.54), beside any award; older ones don't send it
    if (record.kind === "interlink_run" && player.lastStrike === true) clean.lastStrike = true;
    cleanPlayers.push(clean);
  }
  // one stamp for each boss, and a run has two at most: more were misread, so they are nobody's (two: submitLeaderboardRecord)
  if (cleanPlayers.filter((player) => player.lastStrike).length > 2) for (const player of cleanPlayers) delete player.lastStrike;

  const buffs = value.buffs ?? [];
  if (!Array.isArray(buffs) || buffs.length > 64) return { error: "buffs must be a list of up to 64." };
  const cleanBuffs = [];
  for (const buff of buffs) {
    if (!buff || typeof buff !== "object" || Array.isArray(buff)) return { error: "Each buff must be an object." };
    const clean = {
      name: boundedText(buff.name, 80),
      id: boundedText(buff.id, 24, /^[A-Za-z0-9_-]+$/u),
      floor: boundedInteger(buff.floor, 0, 100),
      level: boundedInteger(buff.level, 0, 100),
    };
    if (Object.values(clean).some((field) => field === undefined) || !clean.name) return { error: "A buff field is invalid." };
    cleanBuffs.push(clean);
  }

  // a season standing belongs to a season: without one it would sit on the ladder as a second row for the player
  if (record.kind === "eggheist_season" && !record.cycle) return { error: "An Egg Heist standing needs its season (cycle)." };

  let extraJson = null;
  if (value.extra !== undefined && value.extra !== null) {
    if (typeof value.extra !== "object" || Array.isArray(value.extra)) return { error: "extra must be an object." };
    // a Sim win's level record (extra.stages) is bounded on its own (sanitizeStages) and doesn't count towards the
    // limit of the rest; the whole submission still has MAX_SUBMISSION_BYTES
    const sim = record.kind === "sim_run";
    const { stages, ...rest } = value.extra;
    if (encoder.encode(JSON.stringify(sim ? rest : value.extra)).byteLength > 8192) return { error: "extra is too large." };
    const simStages = sim && stages !== undefined ? sanitizeStages(stages) : null;
    if (sim && rest.setup) rest.setup = settledSimStyle(rest.setup, record.clientVersion);
    extraJson = JSON.stringify(sim ? { ...rest, ...(simStages ? { stages: simStages } : {}) } : value.extra);
  }
  record.playersJson = cleanPlayers.length ? JSON.stringify(cleanPlayers) : null;
  record.buffsJson = cleanBuffs.length ? JSON.stringify(cleanBuffs) : null;
  record.extraJson = extraJson;
  if (record.partySize === null && cleanPlayers.length) record.partySize = cleanPlayers.length;
  return { record };
}

// extra.fightShots, the app's list of when each fight picture was taken: [{ n: 1..12, t: seconds into the fight }], at
// most MAX_FIGHT_SHOTS, one per picture. A bad entry (no whole n in 1..12, or an n already listed) is dropped; a bad t
// (not a finite number in 0..3600) leaves the entry without its time. Null when nothing is left.
// A Holo-Battle Sim run's (kind "sim_run"): [{ n: 1..40, t, fight: 1..24 }], or with level: 1..40 in place of fight
// (a level's own picture, t seconds into it), at most MAX_SIM_FIGHT_SHOTS; an entry with neither is dropped too.
function fightShots(value, kind = null) {
  if (!Array.isArray(value)) return null;
  const sim = kind === "sim_run";
  const max = sim ? MAX_SIM_FIGHT_SHOTS : MAX_FIGHT_SHOTS;
  const seen = new Set();
  const shots = [];
  for (const item of value) {
    if (shots.length >= max) break;
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const n = item.n;
    if (!Number.isInteger(n) || n < 1 || n > max || seen.has(n)) continue;
    const of = !sim ? {} : Number.isInteger(item.fight) && item.fight >= 1 && item.fight <= MAX_SIM_FIGHTS ? { fight: item.fight }
      : item.fight === undefined && Number.isInteger(item.level) && item.level >= 1 && item.level <= MAX_SIM_LEVEL ? { level: item.level } : null;
    if (!of) continue;
    seen.add(n);
    const t = item.t;
    shots.push({ n, ...(typeof t === "number" && Number.isFinite(t) && t >= 0 && t <= 3600 ? { t: Math.round(t * 10) / 10 } : {}), ...of });
  }
  return shots.length ? shots : null;
}

// extra.fightLogs, a Holo-Battle Sim run's list of which fight each log part is of: [{ n: 1..6, fight: 1..24, rows }]
// -> Map n -> fight. A bad entry (no whole n in 1..6, an n already listed, no whole fight in 1..24) is dropped.
function simFightLogs(value) {
  const fights = new Map();
  for (const item of Array.isArray(value) ? value.slice(0, 64) : []) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const { n, fight } = item;
    if (!Number.isInteger(n) || n < 1 || n > MAX_SIM_FIGHT_LOGS || fights.has(n)) continue;
    if (!Number.isInteger(fight) || fight < 1 || fight > MAX_SIM_FIGHTS) continue;
    fights.set(n, fight);
  }
  return fights;
}
// The number of a Holo-Battle Sim fight log's key ("...-fightlog3.csv.gz" -> 3), or null
function simFightLogNumber(key) {
  const match = /-fightlog([1-9]\d?)\.csv\.gz$/u.exec(String(key || ""));
  return match ? Number(match[1]) : null;
}
// A stored list of objects (server-only extra fields), or null
function objectList(value) {
  const list = Array.isArray(value) ? value.filter((item) => item && typeof item === "object" && !Array.isArray(item) && Number.isInteger(item.n)) : [];
  return list.length ? list : null;
}

async function readSubmissionRequest(request) {
  const type = request.headers.get("content-type") || "";
  if (!type.toLowerCase().startsWith("multipart/form-data")) {
    return { body: await readJsonBody(request, MAX_SUBMISSION_BYTES), evidence: null };
  }
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > MAX_SIM_REQUEST_BYTES) throw new RangeError("Request body is too large.");
  const form = await request.formData();
  const text = String(form.get("submission") || "");
  if (encoder.encode(text).byteLength > MAX_SUBMISSION_BYTES) throw new RangeError("Submission is too large.");
  let body;
  try {
    body = JSON.parse(text || "{}");
  } catch {
    throw new TypeError("Submission must be valid JSON.");
  }
  // only a Holo-Battle Sim run may be bigger than Interlink's limit (its fights' pictures and logs)
  const sim = body?.kind === "sim_run";
  if (!sim && declared > MAX_REQUEST_BYTES) throw new RangeError("Request body is too large.");
  // the result screen ("evidence") and, for a best run, its Battle Data screen ("battle")
  const picture = (name) => {
    const file = form.get(name);
    if (!file || typeof file === "string") return null;
    if (!EVIDENCE_TYPES[file.type]) throw new TypeError("Evidence must be a JPEG, PNG or WebP image.");
    if (file.size > MAX_EVIDENCE_BYTES) throw new RangeError("Evidence image is too large.");
    return file;
  };
  const evidence = picture("evidence");
  const battle = evidence ? picture("battle") : null;
  // the whole screens the crops came from (aLogs B2 on): kept for a second reading and for review
  const gizmos = [];
  for (let i = 1; evidence && i <= MAX_GIZMO_SHOTS; i += 1) {
    const view = picture(`gizmo${i}`);
    if (!view) break;
    gizmos.push(view);
  }
  // the fight's pictures (staff only), in N order; a gap ends the list, and any other "fightN" is ignored. A Holo-Battle
  // Sim run sends its fights' pictures with an update that may not repeat the result screen: whether the run has one
  // is checked when it is stored
  const fights = [];
  for (let i = 1; (evidence || sim) && i <= (sim ? MAX_SIM_FIGHT_SHOTS : MAX_FIGHT_SHOTS); i += 1) {
    const view = picture(`fight${i}`);
    if (!view) break;
    fights.push(view);
  }
  // the fight log: checked when the run is stored (readFightLog), never a reason to turn the run away
  const log = evidence ? form.get("fightlog") : null;
  // a Holo-Battle Sim run's fight logs ("fightlog1"...), in N order; a gap ends the list
  const fightLogs = [];
  for (let i = 1; sim && i <= MAX_SIM_FIGHT_LOGS; i += 1) {
    const part = form.get(`fightlog${i}`);
    if (!part || typeof part === "string") break;
    fightLogs.push(part);
  }
  return { body, evidence, battle, evidenceFull: evidence ? picture("evidence_full") : null, battleFull: battle ? picture("battle_full") : null,
    party: picture("party"), gizmos, fights, fightLog: log && typeof log !== "string" ? log : null, fightLogs };
}

// A fight log part -> { bytes, stats } to keep, or { note } saying why it was left out ("too large", "not gzip", "no
// rows", "too few rows"). Decompressed under FIGHT_LOG's caps: reading stops at the first one passed.
async function readFightLog(file) {
  if (!FIGHT_LOG_TYPES.has(String(file.type || "").toLowerCase())) return { note: "not gzip" };
  if (file.size > FIGHT_LOG.bytes) return { note: "too large" };
  let bytes;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { note: "unreadable" };
  }
  if (bytes.length > FIGHT_LOG.bytes) return { note: "too large" };
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return { note: "not gzip" };
  let text = "";
  try {
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
    const decoder = new TextDecoder();
    let size = 0;
    let lines = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      for (const byte of value) if (byte === 10) lines += 1;
      if (size > FIGHT_LOG.unpacked || lines > FIGHT_LOG.lines) {
        await reader.cancel().catch(() => {});
        return { note: "too large" };
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } catch {
    return { note: "not gzip" };
  }
  const rows = parseFightCsv(text);
  if (!rows.length) return { note: "no rows" };
  const stats = fightStats(rows);
  return stats ? { bytes, stats } : { note: "too few rows" };
}

// Two app users in one Interlink run both send it: same week and boss, stored within five minutes of each other (the
// site's clock only: the app's played time follows the sender's PC clock, which betas sent off by whole hours), - when
// both apps read it from the game log - in the same dungeon instance, and either two or more Battle Data
// cards in common, or the same score, stars and time, or the same party on the Party screen (the same players in the
// same slots, at least two of them real players: a misread number then doesn't split one run in two). Only full runs
// (result screen, timer, party) count: a best score read off the prep screen says nothing about who was in a run.
// The instance id stays server-side (see leaderboardEntries), so nobody can copy it into a made-up run. All copies of
// one run are then settled together (settledRun): each sender's slot in the other copies gets their UID (from their own
// submission, whose UID only their account can send) and is marked confirmed. That is how a teammate's row gets a UID
// with the run - no name matching after the fact.
const CORROBORATE_WINDOW_S = 5 * 60;
const CORROBORATE_PASSES = 5;
// Whether a nearby copy (already through the query's gates) is the same fight as mine. Two copies that both carry
// cards and share none are two fights, whatever their numbers or Party screens say (two teams on the capped score in
// the same minutes; the same team's next run). Names never decide it.
function sameRunCopy(me, other) {
  const mine = parseJsonColumn(me.playersJson) || [];
  const theirs = parseJsonColumn(other.playersJson) || [];
  const shared = sharedBattleData(mine, theirs);
  if (shared >= 2) return true;
  if (shared === 0 && mine.filter(hasBattleData).length >= 2 && theirs.filter(hasBattleData).length >= 2) return false;
  return (other.score === me.score && other.stars === me.stars && other.clearTimeS === me.clearTimeS)
    || sameParty((parseJsonColumn(me.extraJson) || {}).lineup, (parseJsonColumn(other.extraJson) || {}).lineup);
}
// A run sent without its sender's UID (the app hadn't read it yet, as after the game's 10 Dec update) joins no other
// copy and credits nobody. The account that sent it says whose it is: its one proven character whose exact name is on
// exactly one real player's card of the run (and on the run's server, when both are known). Two that fit: left alone.
async function fillSenderUid(env, submissionId, { dryRun = false } = {}) {
  const run = await env.DB.prepare(
    "SELECT discord_id AS discordId, kind, game_uid AS gameUid, server, players_json AS playersJson FROM leaderboard_submissions WHERE submission_id = ?",
  ).bind(submissionId).first();
  if (!run || run.kind !== "interlink_run" || run.gameUid) return null;
  const cards = (parseJsonColumn(run.playersJson) || []).filter((slot) => slot && typeof slot === "object" && slot.ai !== true && typeof slot.name === "string" && slot.name);
  if (!cards.length) return null;
  const { results } = await env.DB.prepare(
    `SELECT game_uid AS gameUid, character_name AS name, CASE WHEN json_valid(stats_json) THEN json_extract(stats_json, '$.server') END AS server
     FROM game_characters WHERE discord_id = ? AND verified_at IS NOT NULL AND character_name IS NOT NULL`,
  ).bind(run.discordId).all();
  const fits = (results || []).filter((one) => (!run.server || !one.server || one.server === run.server)
    && cards.filter((slot) => nameSkeleton(slot.name) === nameSkeleton(one.name)).length === 1 && cards.some((slot) => slot.name === one.name));
  if (fits.length !== 1) return null;
  if (!dryRun) {
    await env.DB.prepare("UPDATE leaderboard_submissions SET game_uid = ? WHERE submission_id = ? AND game_uid IS NULL")
      .bind(String(fits[0].gameUid), submissionId).run();
  }
  return String(fits[0].gameUid);
}
// The copies of the run this submission is in: it, the nearby copies that are the same run, and every row already
// linked to one of them (extra.sharedRun). Null when the submission isn't an Interlink run with a score.
async function runCopies(env, submissionId) {
  const me = await env.DB.prepare(
    `SELECT submission_id AS id, discord_id AS discordId, kind, game_uid AS gameUid, cycle, boss_id AS bossId, score, stars,
       clear_time_s AS clearTimeS, created_at AS sentAt, players_json AS playersJson,
       extra_json AS extraJson, json_extract(extra_json, '$.instanceId') AS instanceId, server, uid_check AS uidCheck
     FROM leaderboard_submissions WHERE submission_id = ?`,
  ).bind(submissionId).first();
  // a run whose UID isn't seen yet says nothing about anybody else's
  if (!me || me.kind !== "interlink_run" || me.score == null || UID_UNSEEN.has(me.uidCheck)) return null;
  let matches = [];
  if (me.gameUid) {
    const { results: nearby } = await env.DB.prepare(
      `SELECT submission_id AS id, players_json AS playersJson, extra_json AS extraJson, score, stars, clear_time_s AS clearTimeS
       FROM leaderboard_submissions
       WHERE kind = 'interlink_run' AND submission_id <> ? AND discord_id <> ? AND game_uid IS NOT NULL AND game_uid <> ?
         AND COALESCE(uid_check, '') NOT IN ('waiting', 'other', 'unread')
         AND cycle IS ? AND boss_id IS ?
         AND ABS(created_at - ?) <= ?
         AND (? IS NULL OR json_extract(extra_json, '$.instanceId') IS NULL OR json_extract(extra_json, '$.instanceId') = ?)
         AND (? IS NULL OR server IS NULL OR server = ?)
       ORDER BY submission_id LIMIT 40`,
    ).bind(me.id, me.discordId, me.gameUid, me.cycle, me.bossId,
      me.sentAt, CORROBORATE_WINDOW_S, me.instanceId, me.instanceId, me.server, me.server).all();
    matches = (nearby || []).filter((other) => sameRunCopy(me, other));
  }
  const ids = [me.id, ...matches.map((other) => other.id)];
  const linked = [...new Set([me, ...matches].map((row) => (parseJsonColumn(row.extraJson) || {}).sharedRun).filter((id) => typeof id === "string"))].slice(0, 40);
  const { results: rows } = await env.DB.prepare(
    `SELECT submission_id AS id, discord_id AS discordId, game_uid AS gameUid, players_json AS playersJson, extra_json AS extraJson,
       client_version AS version, created_at AS at, cycle, boss_id AS bossId, ${CHECK_REVIEW("leaderboard_submissions")} AS review
     FROM leaderboard_submissions
     WHERE kind = 'interlink_run' AND (submission_id IN (${ids.map(() => "?").join(", ")})${linked.length
       ? ` OR json_extract(extra_json, '$.sharedRun') IN (${linked.map(() => "?").join(", ")})` : ""})
     ORDER BY submission_id`,
  ).bind(...ids, ...linked).all();
  const uids = [...new Set((rows || []).map((row) => row.gameUid).filter(Boolean))];
  const named = new Map();
  if (uids.length) {
    const { results: characters } = await env.DB.prepare(
      `SELECT game_uid AS gameUid, character_name AS name FROM game_characters WHERE game_uid IN (${uids.map(() => "?").join(", ")})`,
    ).bind(...uids).all();
    for (const row of characters || []) if (row.name) named.set(String(row.gameUid), row.name);
  }
  // the names on the cards and Party screens that are a linked character's: they win a tie between two reads (settledRun)
  const read = new Set((rows || []).flatMap((row) => [...(parseJsonColumn(row.playersJson) || []).flatMap((slot) => [slot?.name, slot?.read?.name]),
    ...((parseJsonColumn(row.extraJson) || {}).lineup || []).map((entry) => entry?.name)]).filter((name) => typeof name === "string" && name));
  const { results: linkedNames } = read.size > 1 ? await env.DB.prepare(
    "SELECT DISTINCT character_name AS name FROM game_characters WHERE character_name IN (SELECT value FROM json_each(?))",
  ).bind(JSON.stringify([...read])).all() : { results: [] };
  const known = (linkedNames || []).map((one) => one.name);
  // and those on the cards of three or more other runs these senders sent: people they play with
  const senders = [...new Set((rows || []).map((row) => row.discordId).filter(Boolean))];
  const { results: metNames } = read.size > 1 && senders.length ? await env.DB.prepare(
    `SELECT json_extract(slot.value, '$.name') AS name, COUNT(DISTINCT COALESCE(json_extract(run.extra_json, '$.sharedRun'), run.submission_id)) AS runs
     FROM leaderboard_submissions AS run, json_each(run.players_json) AS slot
     WHERE run.kind = 'interlink_run' AND run.discord_id IN (SELECT value FROM json_each(?1)) AND run.submission_id NOT IN (SELECT value FROM json_each(?2))
       AND json_extract(slot.value, '$.name') IN (SELECT value FROM json_each(?3)) AND json_extract(slot.value, '$.unsettled') IS NULL
     GROUP BY 1 HAVING runs >= 3`,
  ).bind(JSON.stringify(senders), JSON.stringify((rows || []).map((row) => row.id)), JSON.stringify([...read])).all() : { results: [] };
  const met = (metNames || []).map((one) => [one.name, Number(one.runs)]);
  return (rows || []).map((row) => {
    const extra = parseJsonColumn(row.extraJson) || {};
    return {
      row,
      sharedRun: typeof extra.sharedRun === "string" ? extra.sharedRun : null,
      // for the "I was in this run" notes (presenceNotesFor): the fight's instance, week and boss
      instanceId: typeof extra.instanceId === "string" && extra.instanceId ? extra.instanceId : null, cycle: row.cycle ?? null, bossId: row.bossId ?? null,
      copy: { id: row.id, discordId: row.discordId || null, gameUid: row.gameUid || null, ownName: (row.gameUid && named.get(String(row.gameUid))) || null, version: row.version,
        at: row.at, players: parseJsonColumn(row.playersJson) || [], lineup: Array.isArray(extra.lineup) ? extra.lineup : null, mains: extra.mains || null, known, met,
        ...(correctedByClaude(row.review) ? { corrected: true } : {}) },
    };
  });
}
// What a pass changes in one copy's players, slot by slot (a pass never adds or removes a slot).
function settledChanges(before, after) {
  const counts = { renamed: 0, confirmed: 0, uidsRemoved: 0, unsettled: 0, settled: 0 };
  after.forEach((slot, index) => {
    const old = before[index] || {};
    if (!slot || typeof slot !== "object") return;
    if ((old.name ?? null) !== (slot.name ?? null)) counts.renamed += 1;
    if (slot.confirmed && (!old.confirmed || old.uid !== slot.uid)) counts.confirmed += 1;
    if (old.confirmed && old.uid && old.uid !== slot.uid) counts.uidsRemoved += 1;
    if (slot.unsettled && !old.unsettled) counts.unsettled += 1;
    if (old.unsettled && !slot.unsettled) counts.settled += 1;
  });
  return counts;
}
// Settles every copy of the submission's run (settledRun) and links them as one shared run (server-only
// extra.sharedRun, for Battle History and the boards). Requests for copies of one run overlap (three players' apps send
// within seconds): a copy's players are only written where they are still what this pass read, and the group is read
// again until a pass finds nothing to change, so no request undoes another's work and the end result is the same
// whatever order the copies arrive in. Returns counts only (no names); with dryRun nothing is written and the counts say
// what would change. members: the copies' submission ids (for the administrators' walk over stored runs).
async function corroborateRun(env, submissionId, { dryRun = false } = {}) {
  const summary = { copies: 0, changed: 0, linked: 0, renamed: 0, confirmed: 0, uidsRemoved: 0, unsettled: 0, settled: 0, senders: 0 };
  if (await fillSenderUid(env, submissionId, { dryRun })) summary.senders = 1;
  const changed = new Set();
  let members = [];
  for (let pass = 1; pass <= CORROBORATE_PASSES; pass += 1) {
    const group = await runCopies(env, submissionId);
    if (!group) return { ...summary, members };
    members = group.map((entry) => entry.copy.id);
    summary.copies = group.length;
    const settled = settledRun(group.map((entry) => entry.copy));
    // the "I was in this run" notes of the fight's players who have no copy, on top of the copies' own answer
    const notesOf = await presenceNotesFor(env, group);
    const companions = await companionNotes(env, group);
    const sightings = await sightingNotes(env, group);
    const copyUids = new Set(group.map((entry) => entry.copy.gameUid).filter(Boolean).map(String));
    for (const entry of group) {
      const players = settled.get(entry.copy.id);
      const given = notesOf ? notesOf(entry) : [];
      const notes = [...given];
      for (const one of [...companions, ...sightings]) if (!notes.some((note) => note.gameUid === one.gameUid)) notes.push(one);
      if (notes.length || (players || []).some((slot) => slot?.noted === true)) {
        settled.set(entry.copy.id, presencePlayers(players, notes, { copyUids, lineup: entry.copy.lineup }));
      }
      // and each card its own seat's Party CP (withSeatCp), kept through every rewrite
      settled.set(entry.copy.id, withSeatCp(settled.get(entry.copy.id), entry.copy.lineup));
    }
    const writes = group.map((entry) => ({ entry, next: settled.get(entry.copy.id) }))
      .filter(({ entry, next }) => stableJson(next) !== stableJson(entry.copy.players));
    // the group's id: the smallest sharedRun already on a member, else the smallest member id
    const ids = group.map((entry) => entry.copy.id).sort();
    const linkedIds = group.map((entry) => entry.sharedRun).filter(Boolean).sort();
    const groupId = group.length >= 2 ? linkedIds[0] || ids[0] : null;
    const links = groupId ? group.filter((entry) => entry.sharedRun !== groupId) : [];
    if (!writes.length && !links.length) return { ...summary, members };
    if (dryRun) {
      for (const { entry, next } of writes) {
        for (const [key, value] of Object.entries(settledChanges(entry.copy.players, next))) summary[key] += value;
      }
      summary.changed = writes.length;
      summary.linked = links.filter((entry) => !entry.sharedRun).length;
      return { ...summary, members };
    }
    for (const { entry, next } of writes) {
      const result = await env.DB.prepare("UPDATE leaderboard_submissions SET players_json = ? WHERE submission_id = ? AND players_json IS ?")
        .bind(JSON.stringify(next), entry.copy.id, entry.row.playersJson).run();
      if (!Number(result?.meta?.changes)) continue;     // another request wrote it first: the next pass reads it again
      changed.add(entry.copy.id);
      for (const [key, value] of Object.entries(settledChanges(entry.copy.players, next))) summary[key] += value;
    }
    for (const entry of links) {
      const result = await env.DB.prepare("UPDATE leaderboard_submissions SET extra_json = json_set(COALESCE(extra_json, '{}'), '$.sharedRun', ?) WHERE submission_id = ?")
        .bind(groupId, entry.copy.id).run();
      if (Number(result?.meta?.changes) && !entry.sharedRun) summary.linked += 1;
      if (Number(result?.meta?.changes)) changed.add(entry.copy.id);
    }
    summary.changed = changed.size;
  }
  console.error(`Copies of a run did not settle in ${CORROBORATE_PASSES} passes`, submissionId);
  return { ...summary, members };
}
// JSON with its keys sorted, to compare two players lists by content
function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(",")}}`;
  return JSON.stringify(value ?? null);
}

// One run from all its copies: who sat in which slot of each copy and what they're called. No database, no clock: the
// answer depends only on the set of copies (sorted by id here), and its own answer fed back in gives the same answer.
// copies: [{ id, gameUid, ownName (the sender's linked character's name), version (client_version), at (created_at),
// players (players_json as stored, marks included), lineup (extra.lineup), mains (extra.mains, the site's reading),
// known (the names read that are a linked character's), met ([name, runs]: the names read that are on three or more other runs of these senders) }]. Returns a Map id -> players (new lists).
//
// The server keeps what the app read: a slot it renames (or turns from AI into a player) keeps the app's value in
// slot.read, so every pass votes on the apps' reads, never on its own earlier answers. Slots stored before that have no
// read: their values are the reads.
//
// 000. Numbers on the wrong players (cardsOnTheirPlayers): a copy that missed a card, or a run someone left before the end.
// 00. A copy whose names sit on the wrong cards: two or more of its cards show another main than the Party screen has for the
//    name on them, while another copy of the same cards has every name where the pictures say. It takes that copy's names
//    (and its sender's mark goes with their name). With no such copy nothing moves: a wrong Party read looks the same.
// 0. An app that marked a team-mate's card as its sender's: the mark moves to the card the other copies name them on.
//    One that marked no card at all: the sender's is the one real player's card with their character's exact name; with
//    no such card, the one another copy has their name on; else the one card left when every other is someone else's, by a name that is known (known, met, a sender's).
// 1. Card seats: slots of different copies with the same Battle Data card are one player (a card two slots of one copy
//    share, or that one copy alone has, says nothing).
// 2. A card seat holding a copy's own (self) slot is that sender's - unless two senders' own slots share it (the card is
//    neither's: they go by name), or two other copies agree on another name there and each also reads one of the
//    sender's names on another slot (the sender's own copy is the one whose cards shifted: its own slot goes by name).
// 3. Everything else goes by name: a sender is found in the other copies by their names (linked character, own slot),
//    the rest form seats of one lookalike-folded name. A slot carrying a sender's name while that sender sits on another
//    slot of the copy carries a name that belongs elsewhere: it neither votes nor joins by name.
// 4. A seat's name: its sender's; else what most copies read (two at least); else the Party screen's name; else, for a
//    run only one app sent whose Party screen can't check it, the name as read. Nothing else settles a name: the slot
//    keeps its read and is marked unsettled (on no board), rather than credit a misread name.
// 5. A sender's slot in every other copy gets their name, UID and confirmed; a UID this pass gives to another slot of
//    the copy is taken off the old one. A UID the app itself sent with a team-mate (the game showed it) is left alone.
// Before the names: each Battle Data card's numbers on the player they belong to. Changes work's players in place; what it
// gives back is right already, so a second pass changes nothing.
// a. A copy whose app missed a card's number: the numbers after it moved up a seat and the last player has none (2 Nov:
//    five runs of one old build). Another copy with a number on every seat, the same ones in the same order, has the seats.
// b. Someone left before the end: Battle Data has fewer cards than the Party screen had players, and the app counted the
//    cards from the first seat on (4 Dec: every copy of the run gave one player's numbers to another). The portraits say
//    whose card each is, when they fit the Party screen's seats in one way only; every copy with the same cards follows.
// c. A copy without any Battle Data: each player takes their numbers from another copy whose result screen says the same
//    of every one of them, in the same order; the cards then say who they are.
function cardsOnTheirPlayers(work) {
  const skelOf = (name) => (typeof name === "string" && name ? nameSkeleton(name) : null);
  const fold = (value) => String(value ?? "").trim().toLowerCase();
  // a card by the two numbers every read of it has (an old build put the missed card's other values on its neighbour)
  const keyOf = (slot) => (hasCard(slot) ? `${slot.avgDps}|${slot.breakValue}` : null);
  // (the Last Strike stamp is on the card, so it goes where the card's numbers go)
  const onCard = [...BATTLE_DATA_FIELDS, "lastStrike"];
  const numbers = (slot) => Object.fromEntries(onCard.filter((field) => slot && Object.hasOwn(slot, field)).map((field) => [field, slot[field]]));
  const put = (slot, values) => { for (const field of onCard) delete slot[field]; Object.assign(slot, values); };
  const whole = (players) => players.every((slot) => slot && typeof slot === "object");
  // a
  const before = work.map(({ players }) => players.map(keyOf));
  work.forEach(({ players }, c) => {
    const own = before[c].filter(Boolean);
    if (own.length < 2 || own.length === players.length || new Set(own).size !== own.length || !whole(players)) return;
    const other = work.findIndex((_, o) => o !== c && before[o].length === players.length && before[o].every(Boolean)
      && new Set(before[o]).size === before[o].length && before[o].filter((key) => own.includes(key)).join() === own.join());
    if (other < 0) return;
    const values = work[other].players.map(numbers);
    players.forEach((slot, i) => put(slot, values[i]));
  });
  // c
  const result = (slot) => (slot?.stat && Number.isFinite(slot.value) ? `${slot.stat}|${slot.value}` : null);
  work.forEach(({ players }, c) => {
    const own = players.map(result);
    if (before[c].some(Boolean) || own.length < 2 || !own.every(Boolean) || new Set(own).size !== own.length || !whole(players)) return;
    for (let o = 0; o < work.length; o += 1) {
      const theirs = work[o].players.map(result);
      if (o === c || !before[o].some(Boolean) || theirs.filter((one) => own.includes(one)).join() !== own.join()) continue;
      players.forEach((slot, i) => { const from = work[o].players[theirs.indexOf(own[i])]; if (hasCard(from)) put(slot, numbers(from)); });
      return;
    }
  });
  // b
  const told = new Map();                       // the cards' numbers in order -> whose they are: [{ name, ai }]
  for (const { copy, players } of work) {
    const own = players.map(keyOf).filter(Boolean);
    const party = (Array.isArray(copy.lineup) ? copy.lineup : []).filter((entry) => entry && Number.isInteger(entry.slot)).sort((a, b) => a.slot - b.slot);
    const mains = copy.mains;
    const of = Number.isInteger(mains?.of) ? mains.of : players.length;
    if (own.length < 2 || own.length !== of || of >= party.length || party.length > 4 || party.some((entry) => !entry.name || !entry.aniimo)) continue;
    const names = Array.from({ length: of }, (_, card) => (Array.isArray(mains?.cards) ? mains.cards : []).find((item) => item?.card === card)?.name);
    if (names.some((name) => !name)) continue;
    const ways = [];
    const walk = (card, from, seats) => {
      if (card === of) { ways.push(seats); return; }
      for (let i = from; i < party.length; i += 1) if (fold(party[i].aniimo) === fold(names[card])) walk(card + 1, i + 1, [...seats, i]);
    };
    walk(0, 0, []);
    if (ways.length === 1 && !told.has(own.join())) told.set(own.join(), { party, seats: ways[0] });
  }
  for (const { copy, players } of work) {
    if (!told.size || !whole(players)) continue;
    const numbered = players.filter((slot) => keyOf(slot));
    const found = told.get(numbered.map(keyOf).join());
    if (!found) continue;
    const { party, seats } = found;
    if (players.length === party.length) {
      // every player is listed, in the Party screen's order: the numbers move
      if (players.some((slot, i) => slot.name && skelOf(slot.name) !== skelOf(party[i].name) && party.some((entry, j) => j !== i && skelOf(entry.name) === skelOf(slot.name)))) continue;
      const values = numbered.map(numbers);
      players.forEach((slot, i) => put(slot, seats.includes(i) ? values[seats.indexOf(i)] : {}));
    } else if (players.length === seats.length) {
      // only the cards are listed: the names move
      const ownSkel = skelOf(copy.ownName);
      const names = seats.map((seat) => party[seat]);
      const mine = names.flatMap((entry, i) => (ownSkel ? skelOf(entry.name) === ownSkel : entry.self === true) ? [i] : []);
      const marked = players.some((slot) => slot.self === true);
      if (marked && mine.length !== 1) continue;
      players.forEach((slot, i) => {
        if (skelOf(slot.name) !== skelOf(names[i].name)) {
          Object.assign(slot, { name: names[i].name, skel: nameSkeleton(names[i].name), ai: names[i].ai === true });
          delete slot.uid;
          delete slot.confirmed;
        }
        if (marked) { if (i === mine[0]) slot.self = true; else delete slot.self; }
      });
    }
  }
}
export function settledRun(input) {
  const copies = [...(Array.isArray(input) ? input : [])].sort((a, b) => (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0));
  const skelOf = (name) => (typeof name === "string" && name ? nameSkeleton(name) : null);
  const better = (a, b) => clientVersionRank(copies[b].version) - clientVersionRank(copies[a].version)
    || (Number(copies[a].at) || 0) - (Number(copies[b].at) || 0) || a - b;    // copy indexes, sorted by id already
  // each copy's slots as the app read them
  const work = copies.map((copy) => {
    const players = (Array.isArray(copy.players) ? copy.players : []).map((slot) => {
      if (!slot || typeof slot !== "object") return slot;
      const out = { ...slot };
      const read = out.read && typeof out.read === "object" ? out.read : {};
      if (Object.hasOwn(read, "name")) {
        out.name = read.name;
        if (typeof out.name === "string" && out.name) out.skel = nameSkeleton(out.name); else delete out.skel;
      }
      if (Object.hasOwn(read, "ai")) out.ai = read.ai;
      if (Object.hasOwn(read, "self")) out.self = read.self;
      delete out.read;
      delete out.unsettled;
      return out;
    });
    return { copy, players };
  });
  // what the app read, kept for slot.read
  const sent = work.map(({ players }) => players.map((slot) => (slot && typeof slot === "object" ? { name: slot.name ?? null, ai: slot.ai ?? null, self: slot.self ?? null } : null)));
  // (a copy corrected by hand keeps its numbers where they are)
  const byHand = work.filter(({ copy }) => copy.corrected).map((one) => [one, one.players.map((slot) => ({ ...slot }))]);
  cardsOnTheirPlayers(work);
  for (const [one, players] of byHand) one.players = players;
  const known = new Set(copies.flatMap((copy) => copy.known || []).map((name) => nameSkeleton(name)));
  const met = new Map();                          // skeleton -> how many other runs of the senders have it
  for (const [name, runs] of copies.flatMap((copy) => copy.met || [])) met.set(nameSkeleton(name), Math.max(runs, met.get(nameSkeleton(name)) || 0));
  const others = new Set([...known, ...met.keys(), ...copies.map((copy) => skelOf(copy.ownName)).filter(Boolean)]);
  work.forEach((one, c) => {
    const { copy, players } = one;
    const raw = players.map((slot) => (slot && typeof slot === "object" ? { name: slot.name ?? null, ai: slot.ai ?? null, self: slot.self ?? null } : null));
    const ownSkel = skelOf(copy.ownName);
    let self = players.findIndex((slot) => slot?.self === true);
    if (self < 0 && ownSkel) self = players.findIndex((slot) => slot && skelOf(slot.name) === ownSkel);
    if (self < 0 && ownSkel) {                    // the card the other copies have their name on
      const on = new Set(work.flatMap((other, o) => (o === c ? [] : other.players.flatMap((slot) => {
        const i = hasCard(slot) && skelOf(slot.name) === ownSkel ? players.findIndex((one) => hasBattleData(one) && sameBattleData(one, slot)) : -1;
        return i >= 0 ? [i] : [];
      }))));
      if (on.size === 1) self = [...on][0];
    }
    if (self < 0 && ownSkel && players.length === 4) {
      const left = players.flatMap((slot, i) => (slot && (slot.ai === true || others.has(skelOf(slot.name))) ? [] : [i]));
      if (left.length === 1) self = left[0];
    }
    const names = new Set([ownSkel, self >= 0 ? skelOf(raw[self].name) : null].filter(Boolean));
    const name = copy.ownName || (self >= 0 ? raw[self].name : null) || null;
    work[c] = { copy, players, raw, self, names, name };
  });
  const cardKeys = work.map(({ players }) => players.map((slot) => (hasBattleData(slot) ? BATTLE_DATA_FIELDS.map((field) => slot[field]).join("|") : null)));
  // 00. names on the wrong cards, put right by a copy that agrees with the pictures
  const againstPictures = work.map(({ copy, raw }) => {
    const told = { right: 0, wrong: 0 };
    for (const { card, name } of mainCards(raw, copy.mains)) {
      const seats = (Array.isArray(copy.lineup) ? copy.lineup : []).filter((entry) => entry?.aniimo && raw[card]?.name && skelOf(entry.name) === skelOf(raw[card].name));
      if (seats.length === 1) told[String(seats[0].aniimo).toLowerCase() === String(name).toLowerCase() ? "right" : "wrong"] += 1;
    }
    return told;
  });
  work.forEach((one, c) => {
    if (againstPictures[c].wrong < 2) return;
    const whole = (keys) => keys.length >= 2 && keys.every(Boolean) && new Set(keys).size === keys.length;
    const sure = work.findIndex((other, o) => o !== c && againstPictures[o].wrong === 0 && againstPictures[o].right >= 2 && whole(cardKeys[o])
      && cardKeys[o].length === cardKeys[c].length && cardKeys[c].every((key) => cardKeys[o].includes(key)) && other.raw.every((slot) => slot?.name));
    if (sure < 0 || !whole(cardKeys[c])) return;
    const names = cardKeys[c].map((key) => work[sure].raw[cardKeys[sure].indexOf(key)]);
    if (names.every((slot, i) => skelOf(slot.name) === skelOf(one.raw[i]?.name))) return;     // the Party read is what differs
    const ownSkel = skelOf(one.copy.ownName);
    const mine = ownSkel ? names.flatMap((slot, i) => (skelOf(slot.name) === ownSkel ? [i] : [])) : [];
    if (one.self >= 0 && mine.length !== 1) return;
    names.forEach((slot, i) => {
      const self = one.self >= 0 ? (i === mine[0] ? true : null) : one.raw[i].self;
      Object.assign(one.raw[i], { name: slot.name, ai: slot.ai, self });
      Object.assign(one.players[i], { name: slot.name, skel: nameSkeleton(slot.name), ai: slot.ai, self });
      delete one.players[i].uid;
      delete one.players[i].confirmed;
    });
    if (one.self >= 0) one.self = mine[0];
    one.names = new Set([ownSkel, one.self >= 0 ? skelOf(one.raw[one.self].name) : null].filter(Boolean));
  });
  // 0. an app that marked a team-mate's card as its sender's own: the card it marked carries another name, and the other
  // copies read the sender's character name on one other card of this copy (never on the marked one)
  const ownSeats = work.map(({ copy, raw, self }, o) => {
    const ownSkel = skelOf(copy.ownName);
    if (self < 0 || !ownSkel || raw[self].self !== true || skelOf(raw[self].name) === ownSkel) return -1;
    const found = new Set();
    work.forEach((other, c) => {
      if (c === o) return;
      other.raw.forEach((slot, i) => {
        const key = cardKeys[c][i];
        if (!key || skelOf(slot?.name) !== ownSkel) return;
        const seats = cardKeys[o].flatMap((own, index) => (own === key ? [index] : []));
        if (seats.length === 1) found.add(seats[0]);
      });
    });
    return found.size === 1 && !found.has(self) ? [...found][0] : -1;
  });
  ownSeats.forEach((i, c) => {
    if (i < 0) return;
    const one = work[c];
    one.players[one.self].self = null;
    Object.assign(one.players[i], { self: true, ai: false, name: one.copy.ownName, skel: nameSkeleton(one.copy.ownName) });
    delete one.players[i].uid;
    delete one.players[i].confirmed;
    one.self = i;
    one.names = new Set([skelOf(one.copy.ownName)]);
  });
  const named = (c, i) => Boolean(work[c].raw[i]?.name);
  const isAi = (c, i) => work[c].raw[i]?.ai === true;

  // 1. card seats
  const seats = [];
  const seatOf = new Map();       // "c:i" -> seat
  const at = (c, i) => `${c}:${i}`;
  const join = (seat, c, i) => { seat.slots.set(c, i); seatOf.set(at(c, i), seat); };
  const leave = (seat, c) => { const i = seat.slots.get(c); seat.slots.delete(c); if (i !== undefined) seatOf.delete(at(c, i)); };
  const cards = new Map();
  work.forEach((_, c) => {
    const keys = cardKeys[c];
    keys.forEach((key, i) => {
      if (!key || keys.indexOf(key) !== keys.lastIndexOf(key)) return;
      cards.set(key, [...(cards.get(key) || []), [c, i]]);
    });
  });
  for (const slots of cards.values()) {
    if (slots.length < 2) continue;
    const seat = { slots: new Map(), owner: null, card: true };
    for (const [c, i] of slots) join(seat, c, i);
    seats.push(seat);
  }
  // 2. whose card seat
  for (const seat of [...seats]) {
    const selves = [...seat.slots].filter(([c, i]) => work[c].self === i);
    if (selves.length >= 2) {
      for (const [c] of [...seat.slots]) leave(seat, c);
      seats.splice(seats.indexOf(seat), 1);
    } else if (selves.length === 1) seat.owner = selves[0][0];
  }
  // a slot with a sender's name while that sender sits on another slot of its copy (by card, or their own copy)
  const wrongName = (c, i) => {
    const skel = skelOf(work[c].raw[i]?.name);
    if (!skel) return false;
    return work.some((sender, s) => {
      if (!sender.names.has(skel)) return false;
      if (s === c) return sender.self >= 0 && sender.self !== i;
      const seat = seats.find((one) => one.owner === s && one.card);
      return Boolean(seat && seat.slots.has(c) && seat.slots.get(c) !== i);
    });
  };
  const wrongBefore = new Set();
  work.forEach(({ players }, c) => players.forEach((_, i) => { if (wrongName(c, i)) wrongBefore.add(at(c, i)); }));
  // a sender's own slot outvoted: two other copies agree on a name there that isn't theirs, and each of those copies
  // reads one of the sender's names on another named slot (raw names: those slots count as names that belong elsewhere
  // so far). Copies that only misread the sender's name on the sender's card don't outvote them.
  for (const seat of seats) {
    if (seat.owner == null) continue;
    const o = seat.owner;
    const votes = new Map();
    const elsewhere = (c, i) => work[c].players.some((_, j) => j !== i && j !== work[c].self && named(c, j)
      && work[o].names.has(skelOf(work[c].raw[j].name)));
    for (const [c, i] of seat.slots) {
      if (c === o || !named(c, i) || isAi(c, i) || wrongBefore.has(at(c, i)) || !elsewhere(c, i)) continue;
      const skel = skelOf(work[c].raw[i].name);
      votes.set(skel, (votes.get(skel) || 0) + 1);
    }
    if ([...votes].some(([skel, n]) => n >= 2 && !work[o].names.has(skel))) { leave(seat, o); seat.owner = null; }
  }
  const wrong = new Set();
  work.forEach(({ players }, c) => players.forEach((_, i) => { if (wrongName(c, i)) wrong.add(at(c, i)); }));

  // 3. by name: each sender's seat in the copies their card didn't place them in, then seats of one name
  const senderSeat = new Map();
  work.forEach((sender, o) => {
    let seat = seats.find((one) => one.owner === o);
    if (!seat) {
      seat = { slots: new Map(), owner: o, card: false };
      if (sender.self >= 0 && !seatOf.has(at(o, sender.self))) join(seat, o, sender.self);
      seats.push(seat);
    }
    senderSeat.set(o, seat);
  });
  const free = (c, i) => !seatOf.has(at(c, i)) && work[c].self !== i && named(c, i) && !isAi(c, i) && !wrong.has(at(c, i));
  work.forEach((sender, o) => {
    if (!sender.names.size) return;
    const seat = senderSeat.get(o);
    work.forEach((other, c) => {
      if (c === o || seat.slots.has(c)) return;
      const i = other.players.findIndex((_, index) => free(c, index) && sender.names.has(skelOf(other.raw[index].name)));
      if (i >= 0) join(seat, c, i);
    });
  });
  const byName = new Map();
  work.forEach(({ players }, c) => players.forEach((_, i) => {
    if (!free(c, i)) return;
    const skel = skelOf(work[c].raw[i].name);
    const list = byName.get(skel) || [];
    let seat = list.find((one) => !one.slots.has(c));
    if (!seat) { seat = { slots: new Map(), owner: null, card: false }; list.push(seat); seats.push(seat); byName.set(skel, list); }
    join(seat, c, i);
  }));

  // the Party screen's name of each slot of a copy: own slot with own entry, then equal names one to one, then the last
  // slot and entry left. (When the app pairs a Party member with a result row it sends the entry under the row's name, so a
  // mild misread shows the same wrong name in both places and can't be caught from one copy: only other copies catch it.)
  const lineupNames = new Set();
  const party = work.map(({ copy, players, raw, self }) => {
    const entries = (Array.isArray(copy.lineup) ? copy.lineup : []).filter((entry) => entry && typeof entry.name === "string" && entry.name);
    for (const entry of entries) lineupNames.add(nameSkeleton(entry.name));
    const slots = players.map((_, i) => i).filter((i) => raw[i]?.name);
    const pairs = new Map();
    const left = new Set(entries);
    const ownEntry = entries.find((entry) => entry.self === true && self >= 0 && nameSkeleton(entry.name) === skelOf(raw[self]?.name))
      || entries.find((entry) => entry.self === true);
    if (self >= 0 && slots.includes(self) && ownEntry) { pairs.set(self, ownEntry.name); left.delete(ownEntry); }
    for (const i of slots) {
      if (pairs.has(i)) continue;
      const entry = [...left].find((one) => nameSkeleton(one.name) === skelOf(raw[i].name));
      if (entry) { pairs.set(i, entry.name); left.delete(entry); }
    }
    const open = slots.filter((i) => !pairs.has(i));
    if (open.length === 1 && left.size === 1) pairs.set(open[0], [...left][0].name);
    return { pairs, checkable: Boolean(copy.lineup) && entries.length >= slots.length };
  });
  // the spelling of a name several slots read: the most common, then the newest build's, the earliest, the lowest id
  const spelled = (reads) => {
    const counts = new Map();
    for (const { name } of reads) counts.set(name, (counts.get(name) || 0) + 1);
    const most = Math.max(...counts.values());
    return reads.filter(({ name }) => counts.get(name) === most).sort((a, b) => better(a.c, b.c))[0].name;
  };
  // the most voted lookalike-folded name of some reads (ties: a linked character's, then the one more of the senders'
  // other runs have, then the newest build's copy first)
  const topSkel = (reads) => {
    const counts = new Map();
    for (const { name } of reads) counts.set(nameSkeleton(name), (counts.get(nameSkeleton(name)) || 0) + 1);
    const most = Math.max(...counts.values());
    const tied = new Set([...counts].filter(([, n]) => n === most).map(([skel]) => skel));
    let real = new Set([...tied].filter((skel) => known.has(skel)));
    if (!real.size) {
      // not a name another card of these copies has: that's a neighbour's, read twice
      const free = [...tied].filter((skel) => met.has(skel) && !reads.some(({ c, i }) => work[c].raw.some((slot, j) => j !== i && skelOf(slot?.name) === skel)));
      const runs = Math.max(0, ...free.map((skel) => met.get(skel)));
      real = new Set(free.filter((skel) => met.get(skel) === runs));
    }
    const first = reads.filter(({ name }) => (real.size ? real : tied).has(nameSkeleton(name))).sort((a, b) => better(a.c, b.c))[0];
    return { skel: nameSkeleton(first.name), most, unique: tied.size === 1 };
  };

  // 4. each seat's name, and the rule that settled it (1 sender, 2 most copies, 3 Party screen, 4 one copy unchecked)
  for (const seat of seats) {
    if (seat.owner != null) { seat.name = work[seat.owner].name; seat.rule = 1; continue; }
    const voters = [...seat.slots].filter(([c, i]) => named(c, i) && !isAi(c, i) && !wrong.has(at(c, i))).map(([c, i]) => ({ c, i, name: work[c].raw[i].name }));
    if (!voters.length) { seat.rule = 0; continue; }       // nothing to name (AI reads, or only names that belong elsewhere)
    const vote = topSkel(voters);
    if (vote.unique && vote.most >= 2) { seat.name = spelled(voters.filter(({ name }) => nameSkeleton(name) === vote.skel)); seat.rule = 2; continue; }
    const shown = voters.filter(({ c, i }) => party[c].pairs.has(i)).map(({ c, i }) => ({ c, i, name: party[c].pairs.get(i) }));
    if (shown.length) {
      const top = topSkel(shown);
      const reads = voters.filter(({ name }) => nameSkeleton(name) === top.skel);
      seat.name = spelled(reads.length ? reads : shown.filter(({ name }) => nameSkeleton(name) === top.skel));
      seat.rule = 3;
      continue;
    }
    const onLineup = voters.filter(({ name }) => lineupNames.has(nameSkeleton(name)));
    if (onLineup.length) { seat.name = spelled(onLineup); seat.rule = 3; continue; }
    if (copies.length === 1 && !party[0].checkable) { seat.rule = 4; continue; }
    seat.rule = 5;                                          // nothing settles it
  }
  // the name a slot ends with (null: unsettled or untouched)
  const settledName = (c, i) => {
    const seat = seatOf.get(at(c, i));
    if (!seat) return null;
    if (seat.rule === 4) return work[c].raw[i]?.name || null;
    return seat.rule >= 1 && seat.rule <= 3 ? seat.name : null;
  };
  // a sender no name or card found in a copy takes the slot that settled to one of their names
  work.forEach((sender, o) => {
    const seat = senderSeat.get(o);
    if (!sender.names.size) return;
    work.forEach((other, c) => {
      if (c === o || seat.slots.has(c)) return;
      const i = other.players.findIndex((_, index) => {
        const held = seatOf.get(at(c, index));
        return other.self !== index && !(held && held.owner != null) && sender.names.has(skelOf(settledName(c, index)));
      });
      if (i < 0) return;
      const held = seatOf.get(at(c, i));
      if (held) leave(held, c);
      join(seat, c, i);
    });
  });

  // 5. the slots, and 6. the UIDs
  const out = work.map(({ players }) => players.map((slot) => (slot && typeof slot === "object" ? { ...slot } : slot)));
  const unsettled = new Set();
  const renamed = new Map();     // "c:i" -> name
  for (const seat of seats) {
    for (const [c, i] of seat.slots) {
      if (seat.owner === c) continue;                                  // a sender's own slot stays as read
      if (seat.owner != null) continue;                                // written below with the UID
      if (isAi(c, i) || !named(c, i)) continue;                        // read as AI or unnamed, nobody's: as it is
      if (seat.rule >= 1 && seat.rule <= 3) renamed.set(at(c, i), seat.name);
      else if (seat.rule === 5 || (seat.rule === 0 && wrong.has(at(c, i)))) unsettled.add(at(c, i));
    }
  }
  // a name that belongs elsewhere, on a slot no card seat names: unsettled (else it would be an unclaimed row of that sender)
  for (const key of wrong) if (!seatOf.has(key)) unsettled.add(key);
  // two slots of one copy that end with one name: the one a later rule settled is left unsettled (the copy's own slot
  // counts first: another slot ending with its sender's name would be a second row of them)
  out.forEach((players, c) => {
    const ends = new Map();
    const own = skelOf(work[c].name);
    if (work[c].self >= 0 && own) ends.set(own, [{ i: work[c].self, rule: 0 }]);
    players.forEach((slot, i) => {
      if (!slot || typeof slot !== "object" || work[c].self === i || unsettled.has(at(c, i))) return;
      const seat = seatOf.get(at(c, i));
      const name = seat?.owner != null ? work[seat.owner].name : renamed.get(at(c, i)) ?? (seat?.rule === 4 ? work[c].raw[i].name : null);
      const skel = skelOf(name);
      if (!skel) return;
      ends.set(skel, [...(ends.get(skel) || []), { i, rule: seat?.owner != null ? 1 : seat?.rule ?? 9 }]);
    });
    for (const list of ends.values()) {
      const best = Math.min(...list.map(({ rule }) => rule));
      for (const { i, rule } of list) if (rule > best) { unsettled.add(at(c, i)); renamed.delete(at(c, i)); }
    }
  });
  const result = new Map();
  out.forEach((players, c) => {
    const { raw } = work[c];
    const ownName = work[c].copy.ownName;
    if (ownName && !raw.some((slot) => slot?.self === true)) {       // no card marked as the sender's (rule 0)
      const alike = raw.flatMap((slot, i) => (slot?.name && skelOf(slot.name) === skelOf(ownName) ? [i] : []));
      if (alike.length === 1 && alike[0] === work[c].self && raw[alike[0]].name === ownName && raw[alike[0]].ai !== true) players[alike[0]].self = true;
    }
    const uids = new Map();      // slot index -> the sender's UID this pass gives it
    for (const seat of seats) {
      if (seat.owner == null || seat.owner === c || !seat.slots.has(c)) continue;
      const i = seat.slots.get(c);
      if (unsettled.has(at(c, i))) continue;
      const sender = work[seat.owner];
      if (sender.name) renamed.set(at(c, i), sender.name);
      players[i].ai = false;
      if (sender.copy.gameUid) uids.set(i, String(sender.copy.gameUid));
    }
    // the sender's own slot in their own copy: their UID, and their character's name over a misread of it (the read
    // stays in slot.read), as every other copy gives them (5 Dec: a misread own name left the row without its seat)
    const mine = work[c].self;
    if (mine >= 0 && players[mine] && typeof players[mine] === "object" && !unsettled.has(at(c, mine))) {
      if (work[c].copy.ownName) renamed.set(at(c, mine), work[c].copy.ownName);
    }
    // its UID, not confirmed (confirmed: another copy vouches for it), and only where no other copy gives that slot one
    const ownUid = mine >= 0 && !uids.has(mine) && !unsettled.has(at(c, mine)) && work[c].copy.gameUid
      && ![...uids.values()].includes(String(work[c].copy.gameUid)) ? String(work[c].copy.gameUid) : null;
    players.forEach((slot, i) => {
      if (!slot || typeof slot !== "object") return;
      const name = renamed.get(at(c, i));
      if (name != null && name !== slot.name) Object.assign(slot, { name, skel: nameSkeleton(name) });
      const uid = uids.get(i);
      if (uid) {
        const appUid = slot.uid && !slot.confirmed && String(slot.uid) !== uid;     // the game showed another UID here: kept
        if (!appUid) Object.assign(slot, { uid, confirmed: true });
      } else if (slot.confirmed && slot.uid && [...uids.values()].includes(String(slot.uid))) {
        delete slot.uid;
        delete slot.confirmed;
      }
      if (i === mine && ownUid && (!slot.uid || String(slot.uid) === ownUid)) slot.uid = ownUid;
    });
    result.set(copies[c].id, players.map((slot, i) => {
      if (!slot || typeof slot !== "object") return slot;
      const read = {};
      const was = sent[c][i];
      if ((slot.name ?? null) !== was.name) read.name = was.name;
      if ((slot.ai ?? null) !== was.ai) read.ai = was.ai;
      if ((slot.self ?? null) !== was.self) read.self = was.self;
      const marked = unsettled.has(at(c, i)) && !slot.uid;      // a slot with a UID is that player, whatever its name
      return { ...slot, ...(Object.keys(read).length ? { read } : {}), ...(marked ? { unsettled: true } : {}) };
    }));
  });
  return result;
}

// ---------------------------------------------------------------- "I was in this run" notes (interlink_presence)
// A player whose app followed an Interlink fight to its end but read no result screen has no copy of the run; their
// app sends a note instead (table interlink_presence, migration 0038), and staff can add one by hand (/api/admin/run-seat).
// A note is never a record: nothing here touches a board, a count or a public answer. Its sender is treated, in every
// copy of that fight, like a sender whose own copy is missing (settledRun rule 5): their seat gets their UID, confirmed
// and their character's name. Applied right after settledRun on every pass of corroborateRun, so it follows the copies'
// rules (and the same order-independence) whether the note or the copies came first.
//
// Whether a card is a note-sender's by its name: the same skeleton as one of their names, or near it (bots.js
// nameSimilarity at NEAR_FLOOR); the app's own read counts too. A card the boards keep unnamed (unsettled), or one with
// no name, fits anyone.
function presenceAlike(card, names) {
  if (!card || typeof card !== "object") return false;
  if (card.unsettled === true || typeof card.name !== "string" || !card.name.trim()) return true;
  const own = [card.name, card.read && typeof card.read === "object" ? card.read.name : null].filter((name) => typeof name === "string" && name.trim());
  return names.some((name) => own.some((read) => nameSkeleton(read) === nameSkeleton(name) || seatNameSimilarity(read, name) >= NEAR_FLOOR));
}
// The card a note stands for in one copy (its index), or -1. note: { slot (0-3 or null), names, forced, addedBy }.
// (a) a slot given and four cards: the card at that seat (cardSeats: by position), only when its name is alike (or the
//     note is a staff note forced past the check); a staff note on fewer cards: the card whose seat it is, if one is;
// (b) else (no slot, or no card at that seat on a shorter run) the one card whose name is alike.
export function presenceCard(players, note, lineup = null) {
  const list = Array.isArray(players) ? players : [];
  const names = (Array.isArray(note?.names) ? note.names : []).filter((name) => typeof name === "string" && name.trim());
  // the copy's own sender's card is theirs, never a note's
  const open = (card) => Boolean(card && typeof card === "object" && card.self !== true);
  if (Number.isInteger(note?.slot) && note.slot >= 0 && note.slot <= 3 && (list.length === 4 || note.addedBy)) {
    const at = cardSeats(list, lineup).indexOf(note.slot + 1);
    if (at >= 0) return open(list[at]) && (note.forced || presenceAlike(list[at], names)) ? at : -1;
    if (list.length === 4) return -1;
  }
  if (!names.length) return -1;
  const alike = list.map((_, index) => index).filter((index) => {
    const card = list[index];
    return open(card) && typeof card.name === "string" && card.name.trim() && card.unsettled !== true && presenceAlike(card, names);
  });
  return alike.length === 1 ? alike[0] : -1;
}
// One copy's players with its notes applied (a new list; settledRun's answer for that copy goes in). notes: [{ gameUid,
// name (the name to give: their character's, else the note's), names, slot, forced, addedBy }]; copyUids: the UIDs of
// the senders who have a copy of this run (their own copy links them: a note of theirs does nothing). A slot a note gave
// its UID to is marked `noted` (server-only); when no note gives that UID any more it is taken back, and when a real copy
// of that sender gives it, the mark goes. A slot holding another UID (another account's, or one the game showed) is
// never taken. The app's reads (slot.read) are kept as settledRun keeps them, so every pass gives the same answer.
export function presencePlayers(players, notes, { copyUids = new Set(), lineup = null } = {}) {
  if (!Array.isArray(players)) return players;
  const out = players.map((slot) => (slot && typeof slot === "object" ? { ...slot, ...(slot.read ? { read: { ...slot.read } } : {}) } : slot));
  const active = (Array.isArray(notes) ? notes : []).filter((note) => note && note.gameUid && !copyUids.has(String(note.gameUid)))
    .sort((a, b) => (String(a.gameUid) < String(b.gameUid) ? -1 : String(a.gameUid) > String(b.gameUid) ? 1 : 0));
  for (const slot of out) {
    if (!slot || typeof slot !== "object" || slot.noted !== true) continue;
    if (slot.uid && copyUids.has(String(slot.uid))) { delete slot.noted; continue; }
    if (!active.some((note) => String(note.gameUid) === String(slot.uid))) { delete slot.uid; delete slot.confirmed; delete slot.noted; }
  }
  const setRead = (slot, key, value) => {
    const read = slot.read && typeof slot.read === "object" ? slot.read : {};
    const raw = Object.hasOwn(read, key) ? read[key] : (slot[key] ?? null);
    slot[key] = value;
    if ((value ?? null) === raw) delete read[key]; else read[key] = raw;
    if (Object.keys(read).length) slot.read = read; else delete slot.read;
  };
  for (const note of active) {
    const uid = String(note.gameUid);
    const holder = out.findIndex((slot) => slot && typeof slot === "object" && slot.uid && String(slot.uid) === uid);
    if (holder >= 0 && out[holder].noted !== true) continue;                  // already theirs by a copy or the game
    const index = holder >= 0 ? holder : presenceCard(out, note, lineup);
    if (index < 0) continue;
    const slot = out[index];
    if (slot.uid && String(slot.uid) !== uid) continue;                      // another player's UID: never taken
    if (typeof note.name === "string" && note.name && note.name !== slot.name) {
      setRead(slot, "name", note.name);
      slot.skel = nameSkeleton(note.name);
    }
    if (slot.ai !== false) setRead(slot, "ai", false);
    delete slot.unsettled;
    Object.assign(slot, { uid, confirmed: true, noted: true });
  }
  return out;
}
// The notes that may apply to a group of copies (runCopies), as a function entry -> its notes: a note on an instance id
// is for the copies of that instance on its cycle and boss; a note staff added to a run without one ("run:<id>") is for
// the whole group that copy is in. Null when there are none, or the table isn't there yet (before migration 0038).
async function presenceNotesFor(env, group) {
  const keys = new Set();
  for (const entry of group) {
    if (entry.instanceId) keys.add(entry.instanceId);
    keys.add(`run:${entry.copy.id}`);
    if (entry.sharedRun) keys.add(`run:${entry.sharedRun}`);
  }
  const list = [...keys].slice(0, 90);
  let results;
  try {
    ({ results } = await env.DB.prepare(
      `SELECT p.instance_id AS instanceId, p.game_uid AS gameUid, p.cycle, p.boss_id AS bossId, p.slot, p.name, p.added_by AS addedBy,
         p.forced, c.character_name AS characterName
       FROM interlink_presence p LEFT JOIN game_characters c ON c.game_uid = p.game_uid
       WHERE p.instance_id IN (${list.map(() => "?").join(", ")}) ORDER BY p.discord_id`,
    ).bind(...list).all());
  } catch (error) {
    if (/no such table/iu.test(String(error?.message || error))) return null;
    throw error;
  }
  if (!results?.length) return null;
  const notes = results.map((row) => ({
    instanceId: row.instanceId, cycle: row.cycle ?? null, bossId: row.bossId ?? null, gameUid: String(row.gameUid),
    slot: Number.isInteger(row.slot) ? row.slot : null, forced: Boolean(row.forced), addedBy: row.addedBy || null,
    name: row.characterName || row.name || null, names: [row.characterName, row.name].filter((name) => typeof name === "string" && name),
  }));
  const groupKeys = new Set(group.flatMap((entry) => [`run:${entry.copy.id}`, ...(entry.sharedRun ? [`run:${entry.sharedRun}`] : [])]));
  return (entry) => notes.filter((note) => (note.instanceId.startsWith("run:") ? groupKeys.has(note.instanceId)
    : note.instanceId === entry.instanceId && (note.cycle == null || String(note.cycle) === String(entry.cycle))
      && (note.bossId == null || String(note.bossId) === String(entry.bossId))));
}
// A player whose aLogs wasn't running (or not linked yet) has no copy of the run and no note. Their seat still gets their UID when all of
// this holds: the seat carries their verified character's exact name (one account only), and their own aLogs sent another
// run within COMPANION_WINDOW_S whose party had one of this run's senders, confirmed by that sender's own copy. A name
// alone still claims nothing. Same answer shape as presenceNotesFor's notes; worked out again on every pass, never stored.
// 30 days (the owner, 19 Dec): at 7, a player back after a week with aLogs off missed a whole week's runs by an hour.
const COMPANION_WINDOW_S = 30 * 86400;
const COMPANION_RUNS = 4;             // earlier runs settled again per new run (the rest follow with the next ones)
const openSeat = (slot) => Boolean(slot && typeof slot === "object" && slot.self !== true && (!slot.uid || slot.noted === true)
  && slot.unsettled !== true && typeof slot.name === "string" && slot.name.trim());
async function companionNotes(env, group) {
  const senders = [...new Set(group.map((entry) => entry.copy.gameUid).filter(Boolean).map(String))].slice(0, 8);
  const names = [...new Set(group.flatMap((entry) => entry.copy.players.filter(openSeat).map((slot) => slot.name)))].slice(0, 16);
  if (!senders.length || !names.length) return [];
  const times = group.map((entry) => Number(entry.copy.at) || 0);
  const marks = (list) => list.map(() => "?").join(", ");
  const { results } = await env.DB.prepare(
    `SELECT c.game_uid AS gameUid, c.character_name AS name FROM game_characters c
     WHERE c.verified_at IS NOT NULL AND c.character_name IN (${marks(names)}) AND c.game_uid NOT IN (${marks(senders)})
       AND EXISTS (SELECT 1 FROM leaderboard_submissions r, json_each(r.players_json) pl
         WHERE r.discord_id = c.discord_id AND r.game_uid = c.game_uid AND r.kind = 'interlink_run' AND r.created_at BETWEEN ? AND ?
           AND json_extract(pl.value, '$.confirmed') = 1 AND json_extract(pl.value, '$.noted') IS NULL
           AND json_extract(pl.value, '$.uid') IN (${marks(senders)}))
     ORDER BY c.game_uid`,
  ).bind(...names, ...senders, Math.min(...times) - COMPANION_WINDOW_S, Math.max(...times) + COMPANION_WINDOW_S, ...senders).all();
  const rows = results || [];
  return rows.filter((row) => rows.filter((other) => other.name === row.name).length === 1)
    .map((row) => ({ gameUid: String(row.gameUid), name: row.name, names: [row.name], slot: null, forced: false, addedBy: null }));
}
// A seat no copy and no note links can also get the UID one of the run's own senders saw with that name on the game's
// Profile screen (player card > Profile; the app sends it to /api/leaderboard/characters/sightings), within
// COMPANION_WINDOW_S of the run. Matched by the name's skeleton (look-alikes folded), then seat by seat by presenceCard.
// A name seen with two UIDs links nothing, nor does a UID that is a proven character whose names don't include the one
// seen (a misread UID). Same answer shape as companionNotes'; worked out again on every pass, never stored on the run.
async function sightingNotes(env, group) {
  const accounts = [...new Set(group.map((entry) => entry.copy.discordId).filter(Boolean).map(String))].slice(0, 8);
  const senders = new Set(group.map((entry) => entry.copy.gameUid).filter(Boolean).map(String));
  const skeletons = [...new Set(group.flatMap((entry) => entry.copy.players.filter(openSeat).map((slot) => nameSkeleton(slot.name))))].slice(0, 16);
  if (!accounts.length || !skeletons.length) return [];
  const times = group.map((entry) => Number(entry.copy.at) || 0);
  const marks = (list) => list.map(() => "?").join(", ");
  let results;
  try {
    ({ results } = await env.DB.prepare(
      `SELECT DISTINCT s.game_uid AS gameUid, s.character_name AS name, s.skeleton FROM player_sightings s
       WHERE s.seen_by IN (${marks(accounts)}) AND s.skeleton IN (${marks(skeletons)}) AND s.first_seen_at <= ? AND s.last_seen_at >= ? AND ${LINK_STANDS}
         AND NOT EXISTS (SELECT 1 FROM game_characters gc WHERE gc.game_uid = s.game_uid AND gc.verified_at IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM character_names cn WHERE cn.game_uid = s.game_uid AND cn.skeleton = s.skeleton))
       ORDER BY s.game_uid, s.character_name`,
    ).bind(...accounts, ...skeletons, Math.max(...times) + COMPANION_WINDOW_S, Math.min(...times) - COMPANION_WINDOW_S).all());
  } catch (error) {
    if (/no such table/iu.test(String(error?.message || error))) return [];
    throw error;
  }
  const rows = (results || []).filter((row) => !senders.has(String(row.gameUid)));
  const uidsOf = (skeleton) => new Set(rows.filter((row) => row.skeleton === skeleton).map((row) => String(row.gameUid)));
  const taken = new Set();
  return rows.filter((row) => uidsOf(row.skeleton).size === 1 && !taken.has(String(row.gameUid)) && taken.add(String(row.gameUid)))
    .map((row) => ({ gameUid: String(row.gameUid), name: row.name, names: [row.name], slot: null, forced: false, addedBy: null }));
}
// The player's own Holo-Battle Sim teams as species (aLogs issue 427, migration 0047): POST
// /api/leaderboard/characters/sim-teams with { gameUid, teams: [{ levelId, trial, level, aniimo: [species | null] }] }
// from the desktop app (token only), for one of the account's own characters. The list replaces what that character
// had. GET (signed in) gives the account's teams back for the Team Builder's "Import from game"; nobody else reads them.
const SIM_TEAMS_MAX = 60;
const SIM_TEAM_SLOTS = 5;
async function saveSimTeams(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account || !leaderboardAllowed(account, env)) return gatedResponse(account);
  if (!account.viaToken) return json({ error: "Sim teams are sent by the desktop app." }, 403);
  let body;
  try {
    body = await readJsonBody(request, 32768);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const gameUid = boundedText(body?.gameUid, 20, /^\d{6,20}$/u);
  const list = Array.isArray(body?.teams) ? body.teams : null;
  if (!gameUid || !list || list.length > SIM_TEAMS_MAX) {
    return json({ error: `Send a numeric gameUid and 0 to ${SIM_TEAMS_MAX} teams: { levelId, trial, level, aniimo }.` }, 400);
  }
  const own = await env.DB.prepare("SELECT 1 AS yes FROM game_characters WHERE discord_id = ? AND game_uid = ?").bind(account.discordId, gameUid).first();
  if (!own) return json({ error: "That character isn't linked to this account." }, 404);
  const clean = new Map();
  for (const one of list) {
    const levelId = boundedInteger(one?.levelId, 1, 99999999);
    const slots = Array.isArray(one?.aniimo) && one.aniimo.length <= SIM_TEAM_SLOTS ? one.aniimo : null;
    // each slot a species name (1-40 characters) or null for an Aniimo the app hasn't learned yet
    const aniimo = slots ? slots.map((name) => (name == null ? null : boundedText(name, 40) || false)) : null;
    if (levelId == null || !aniimo || aniimo.includes(false)) {
      return json({ error: `Each team needs a levelId and aniimo: up to ${SIM_TEAM_SLOTS} names (or null).` }, 400);
    }
    if (!aniimo.some(Boolean)) continue;
    clean.set(levelId, { levelId, trial: boundedText(one?.trial, 60) || null, level: boundedInteger(one?.level, 1, 999) ?? null, aniimo });
  }
  const now = Math.floor(Date.now() / 1000);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sim_teams WHERE discord_id = ? AND game_uid = ?").bind(account.discordId, gameUid),
    ...[...clean.values()].map((team) => env.DB.prepare(
      "INSERT INTO sim_teams (discord_id, game_uid, level_id, trial, level, team_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).bind(account.discordId, gameUid, team.levelId, team.trial, team.level, JSON.stringify(team.aniimo), now)),
  ]);
  return json({ ok: true, kept: clean.size });
}
async function ownSimTeams(request, env) {
  const account = await currentAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  let results = [];
  try {
    ({ results } = await env.DB.prepare(
      `SELECT t.game_uid AS gameUid, gc.character_name AS name, t.level_id AS levelId, t.trial, t.level, t.team_json AS team, t.updated_at AS updatedAt
       -- only characters still linked to this account (an unlinked or moved character's teams aren't listed)
       FROM sim_teams t JOIN game_characters gc ON gc.game_uid = t.game_uid AND gc.discord_id = t.discord_id
       WHERE t.discord_id = ? ORDER BY t.game_uid, t.level DESC, t.level_id`,
    ).bind(account.discordId).all());
  } catch (error) {
    if (!/no such table/iu.test(String(error?.message || error))) throw error;
  }
  return json({ teams: (results || []).map(({ team, ...row }) => ({ ...row, gameUid: String(row.gameUid), aniimo: parseJsonColumn(team) || [] })) });
}

// The player's own Battle Parties (aLogs issue 546, migration 0060): POST /api/leaderboard/characters/battle-parties with
// { gameUid, parties: [{ name, aniimo: ["Name · Form" | "Name" | "" (an empty place) | null (not known)], cp: [each one's CP | null] }] } from the
// desktop app (token only), for one of the account's own characters, in the game's order. The list replaces what that
// character had. Kept are the forms' ids, of the forms the Aniilog has; any other is null. GET (signed in) gives them
// back for the Team Builder's import, and to the app itself (token), which goes on with them on a PC that hasn't read them
// yet: then each form's name is with it, as the app sends it. Nobody else reads them.
const BATTLE_PARTIES_MAX = 16;
const BATTLE_PARTY_SLOTS = 4;
// The form a name is: "Name · Form" is that one (with or without the word "Form" at its end), "Name" its basic form (its
// first, when it has none).
function formsByName(forms) {
  const plain = (text) => String(text ?? "").toLowerCase().replace(/\s+/gu, " ").trim();
  const ids = new Map();
  for (const { id, name, form, basic } of forms) {
    const whole = `${plain(name)} · ${plain(form)}`;
    for (const called of form ? [whole, whole.replace(/ form$/u, "")] : []) if (!ids.has(called)) ids.set(called, id);
    if (basic || !ids.has(plain(name))) ids.set(plain(name), id);
  }
  return (text) => ids.get(plain(text)) ?? null;
}
// The other way round, for the app's own lists (GET with its token): a form's name as the app has it. Null: no telling now.
async function namesForApp(account, env) {
  const forms = account.viaToken ? (await aniimoIndexOf(env))?.forms : [];
  if (!forms || (account.viaToken && !forms.length)) return null;
  const names = new Map(forms.map(({ id, name, form }) => [id, form ? `${name} · ${form}` : name]));
  return (id) => (id ? names.get(id) ?? null : id);
}
// A name of the player's own: one line without control or format characters, at most 40.
const partyName = (text) => [...String(text ?? "").normalize("NFC").replace(/[\p{Cf}\p{Cs}]/gu, "").replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, " ").trim()].slice(0, 40).join("").trim();
async function saveBattleParties(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account || !leaderboardAllowed(account, env)) return gatedResponse(account);
  if (!account.viaToken) return json({ error: "Battle Parties are sent by the desktop app." }, 403);
  let body;
  try {
    body = await readJsonBody(request, 16384);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const gameUid = boundedText(body?.gameUid, 20, /^\d{6,20}$/u);
  const list = Array.isArray(body?.parties) ? body.parties : null;
  const isPlace = (one) => one === null || (typeof one === "string" && one.length <= 80);
  const isCps = (cp) => cp === undefined || cp === null || (Array.isArray(cp) && cp.length <= BATTLE_PARTY_SLOTS && cp.every((one) => one === null || isCp(one)));
  if (!gameUid || !list || list.length > BATTLE_PARTIES_MAX
    || !list.every((one) => typeof one?.name === "string" && Array.isArray(one.aniimo) && one.aniimo.length <= BATTLE_PARTY_SLOTS && one.aniimo.every(isPlace) && isCps(one.cp))) {
    return json({ error: `Send a numeric gameUid and 0 to ${BATTLE_PARTIES_MAX} parties: { name, aniimo: up to ${BATTLE_PARTY_SLOTS} names, "" or null, cp: the same places' CP or null }.` }, 400);
  }
  const own = await env.DB.prepare("SELECT 1 AS yes FROM game_characters WHERE discord_id = ? AND game_uid = ?").bind(account.discordId, gameUid).first();
  if (!own) return json({ error: "That character isn't linked to this account." }, 404);
  const forms = (await aniimoIndexOf(env))?.forms;
  if (!forms?.length) return json({ error: "The Aniimo list can't be read right now." }, 503);   // (the app sends it again)
  const formOf = formsByName(forms);
  const parties = list.map(({ name, aniimo, cp }) => {
    const team = aniimo.map((one) => (one === "" ? "" : formOf(one)));
    return { name: partyName(name), team, cps: team.map((form, place) => (form && cp?.[place]) || null) };
  }).filter(({ team }) => team.some(Boolean));
  const now = Math.floor(Date.now() / 1000);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM battle_parties WHERE game_uid = ?").bind(gameUid),
    ...parties.map(({ name, team, cps }, place) => env.DB.prepare(
      "INSERT INTO battle_parties (game_uid, place, discord_id, name, team_json, cp_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).bind(gameUid, place, account.discordId, name, JSON.stringify(team), cps.some(Boolean) ? JSON.stringify(cps) : null, now)),
  ]);
  return json({ ok: true, kept: parties.length });
}
async function ownBattleParties(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  const nameOf = await namesForApp(account, env);
  if (!nameOf) return json({ error: "The Aniimo list can't be read right now." }, 503);   // (the app asks again)
  let results = [];
  try {
    ({ results } = await env.DB.prepare(
      `SELECT p.game_uid AS gameUid, gc.character_name AS character, p.name, p.team_json AS team, p.cp_json AS cp, p.updated_at AS updatedAt
       -- only characters still linked to this account
       FROM battle_parties p JOIN game_characters gc ON gc.game_uid = p.game_uid AND gc.discord_id = p.discord_id
       WHERE p.discord_id = ? ORDER BY p.game_uid, p.place`,
    ).bind(account.discordId).all());
  } catch (error) {
    if (!/no such table/iu.test(String(error?.message || error))) throw error;
  }
  return json({ parties: (results || []).map(({ team, cp, ...row }) => {
    const forms = parseJsonColumn(team) || [];
    return { ...row, gameUid: String(row.gameUid), forms, ...(account.viaToken && { aniimo: forms.map(nameOf) }), cp: parseJsonColumn(cp) || [] };
  }) });
}

// The training of the player's own Aniimo, as the desktop app reads it off the game's Aniimo page (migration 0060): POST
// /api/leaderboard/characters/aniimo with { gameUid, aniimo: [build] } from the desktop app (token only), for one of the
// account's own characters, always the whole list. A build:
//   { aniimo: "Name · Form", at, level, cp                    always there, or the build is left out
//     party: seen in one of the player's Battle Parties       everything from here on only when it was read: a part with
//     gender: "m" | "f" | "" (it has none)                    anything wrong in it is left out like one that wasn't read
//     star: [stage, step], perfect, personality: "ENTJ", potential: [6], stats: [6] (HP, ATK, P.DEF, REGEN, M.DEF, BREAK),
//     skills: [2 picture names | null], ultimate: a picture's name, core_up, item: { icon, quality, level } | null (none),
//     skill_ids: [2 skill numbers | null] (since aLogs 0.1.54, by the skills' names: some Aniimo have two with one picture),
//     trait: a picture's name, grade: 1 Common, 2 Good, 3 Elite, 4 Perfect }
// Pictures stay names here: which skill or item of the current data one is, the Team Builder finds out (own-aniimo.js), so
// that a list sent on the day of a game update isn't cut down to what the site knew the day before. GET (signed in) gives
// the lists back, each build with its `form` in place of the name, for the app itself (token) with the name too; nobody else
// reads them.
const OWN_ANIIMO_MAX = 400;
const isWhole = (value, low, high) => Number.isInteger(value) && value >= low && value <= high;
const isCp = (value) => isWhole(value, 1, 9999999);
const isSix = (value, high) => Array.isArray(value) && value.length === 6 && value.every((one) => isWhole(one, 0, high));
const SKILL_PICTURE = /^ui_skillicon_[a-z0-9_]{1,60}$/u;
const ITEM_PICTURE = /^ui_item_\d{1,9}$/u;
const TRAIT_PICTURE = /^ui_feature_[a-z0-9_]{1,60}$/u;
const isSkill = (name) => typeof name === "string" && SKILL_PICTURE.test(name);
const isSkillId = (id) => typeof id === "string" && /^\d{1,12}$/u.test(id);
const OWN_ANIIMO_PARTS = {
  party: (value) => typeof value === "boolean",
  gender: (value) => ["m", "f", ""].includes(value),
  star: (value) => Array.isArray(value) && value.length === 2 && value.every((one) => isWhole(one, 0, 20)),
  perfect: (value) => typeof value === "boolean",
  personality: (value) => typeof value === "string" && /^[EI][SN][TF][JP]$/u.test(value),
  potential: (value) => isSix(value, 20),
  stats: (value) => isSix(value, 9999999),
  skills: (value) => Array.isArray(value) && value.length === 2 && value.some(isSkill) && value.every((one) => one === null || isSkill(one)),
  skill_ids: (value) => Array.isArray(value) && value.length === 2 && value.some(isSkillId) && value.every((one) => one === null || isSkillId(one)),
  ultimate: isSkill,
  trait: (value) => typeof value === "string" && TRAIT_PICTURE.test(value),
  grade: (value) => isWhole(value, 1, 4),
  core_up: (value) => typeof value === "boolean",
  item: (value) => value === null || (typeof value === "object" && ITEM_PICTURE.test(String(value.icon)) && isWhole(value.quality, 1, 9) && isWhole(value.level, 0, 50)),
};
function ownAniimo(build, formOf, now) {
  if (!build || typeof build !== "object" || typeof build.aniimo !== "string" || build.aniimo.length > 80) return null;
  const form = formOf(build.aniimo);
  if (!form || !isWhole(build.level, 1, 200) || !isCp(build.cp) || !isWhole(build.at, 1, 1e11)) return null;
  const parts = Object.entries(OWN_ANIIMO_PARTS).filter(([part, isRight]) => build[part] !== undefined && isRight(build[part]))
    .map(([part]) => [part, part === "item" && build.item ? { icon: build.item.icon, quality: build.item.quality, level: build.item.level } : build[part]]);
  return { form, at: Math.min(build.at, now), level: build.level, cp: build.cp, ...Object.fromEntries(parts) };   // (a PC's clock can be ahead)
}
async function saveOwnAniimo(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account || !leaderboardAllowed(account, env)) return gatedResponse(account);
  if (!account.viaToken) return json({ error: "Your Aniimo are sent by the desktop app." }, 403);
  let body;
  try {
    body = await readJsonBody(request, 393216);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const gameUid = boundedText(body?.gameUid, 20, /^\d{6,20}$/u);
  const list = Array.isArray(body?.aniimo) ? body.aniimo : null;
  if (!gameUid || !list || list.length > OWN_ANIIMO_MAX) return json({ error: `Send a numeric gameUid and 0 to ${OWN_ANIIMO_MAX} Aniimo.` }, 400);
  const own = await env.DB.prepare("SELECT 1 AS yes FROM game_characters WHERE discord_id = ? AND game_uid = ?").bind(account.discordId, gameUid).first();
  if (!own) return json({ error: "That character isn't linked to this account." }, 404);
  const forms = (await aniimoIndexOf(env))?.forms;
  if (!forms?.length) return json({ error: "The Aniimo list can't be read right now." }, 503);   // (the app sends it again)
  const formOf = formsByName(forms);
  const now = Math.floor(Date.now() / 1000);
  const kept = list.map((build) => ownAniimo(build, formOf, now)).filter(Boolean);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM own_aniimo WHERE game_uid = ?").bind(gameUid),
    ...(kept.length ? [env.DB.prepare("INSERT INTO own_aniimo (game_uid, discord_id, list_json, updated_at) VALUES (?, ?, ?, ?)")
      .bind(gameUid, account.discordId, JSON.stringify(kept), now)] : []),
  ]);
  return json({ ok: true, kept: kept.length });
}
async function readOwnAniimo(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  const nameOf = await namesForApp(account, env);
  if (!nameOf) return json({ error: "The Aniimo list can't be read right now." }, 503);   // (the app asks again)
  let results = [];
  try {
    ({ results } = await env.DB.prepare(
      `SELECT o.game_uid AS gameUid, gc.character_name AS character, o.updated_at AS updatedAt, o.list_json AS list
       -- only characters still linked to this account
       FROM own_aniimo o JOIN game_characters gc ON gc.game_uid = o.game_uid AND gc.discord_id = o.discord_id
       WHERE o.discord_id = ? ORDER BY o.game_uid`,
    ).bind(account.discordId).all());
  } catch (error) {
    if (!/no such table/iu.test(String(error?.message || error))) throw error;
  }
  const named = (build) => (account.viaToken ? { ...build, aniimo: nameOf(build.form) } : build);
  return json({ characters: (results || []).map(({ list, ...row }) => ({ ...row, gameUid: String(row.gameUid), aniimo: (parseJsonColumn(list) || []).map(named) })) });
}

// The last different teams the signed-in player went into Interlink and the Holo-Battle Sim with, out of their own runs,
// newest first, for the Team Builder's import: GET /api/leaderboard/characters/run-teams ->
// { teams: [{ mode, at, gameUid, character, boss | trial, level, aniimo: [{ form, sure, level, cp } | null] }] }, the main one first.
// sure: the run says which form it is; else only the species is known, and `form` is its basic one. What isn't known is
// left out. Hidden runs don't count.
const RUN_TEAMS = 8;
const RUN_TEAMS_LOOK = 80;
async function ownRunTeams(request, env) {
  const account = await currentAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  const forms = (await aniimoIndexOf(env))?.forms;
  if (!forms?.length) return json({ error: "The Aniimo list can't be read right now." }, 503);
  const { results } = await env.DB.prepare(
    `SELECT s.kind, s.game_uid AS gameUid, COALESCE(s.played_at, s.created_at) AS at, s.cycle, s.boss_name AS bossName, s.boss_level AS bossLevel, s.difficulty, s.trial,
       gc.character_name AS character, s.players_json AS players,
       json_extract(s.extra_json, '$.trial', '$.setup', '$.simForms', '$.lineup', '$.leads', '$.mains') AS facts
     FROM leaderboard_submissions s JOIN game_characters gc ON gc.game_uid = s.game_uid AND gc.discord_id = s.discord_id
     WHERE s.discord_id = ?1 AND s.kind IN ('interlink_run', 'sim_run') AND s.status = 'visible'
     ORDER BY s.created_at DESC LIMIT ${RUN_TEAMS_LOOK}`,
  ).bind(account.discordId).all();
  const formOf = formsByName(forms);
  const byId = new Map(forms.map((form) => [String(form.id), form]));
  const speciesOf = (id) => String(byId.get(String(id))?.name ?? "").toLowerCase();
  const many = new Set();   // species with more than one form
  const once = new Set();
  for (const { name } of forms) (once.has(name.toLowerCase()) ? many : once).add(name.toLowerCase());
  const one = ({ name, form, level, cp }) => {
    const id = byId.has(String(form)) ? String(form) : name && formOf(name);
    if (!id) return null;
    return { form: String(id), sure: byId.has(String(form)) || /·/u.test(name) || !many.has(speciesOf(id)), ...(level && { level }), ...(cp && { cp }) };
  };
  const teams = new Map();
  for (const row of results || []) {
    if (teams.size === RUN_TEAMS) break;
    const [trial, setup, simForms, sentLineup, leads, mains] = parseJsonColumn(row.facts) || [];
    const isInterlink = row.kind === "interlink_run";
    const team = (isInterlink ? ownRunMembers(parseJsonColumn(row.players) || [], sentLineup, leads, mains) : ownSimMembers(setup, simForms)).map(one);
    if (!team.some(Boolean)) continue;
    const key = `${row.kind} ${team.map((member) => member?.form ?? "").join()}`;
    if (teams.has(key)) continue;
    teams.set(key, { mode: isInterlink ? "interlink" : "holosim", at: row.at, gameUid: String(row.gameUid), character: row.character, aniimo: team,
      ...(isInterlink ? { boss: row.bossName, level: row.bossLevel } : { trial: trial || simStageName(row.trial, row.difficulty, row.cycle), difficulty: row.difficulty }) });
  }
  return json({ teams: [...teams.values()] });
}
// The player's own team of an Interlink run, the one they fought with first: [{ name, level, cp }].
function ownRunMembers(cards, sent, leads, mains) {
  const { own } = ownRunParty(cards, sent, leads, mains);
  const main = own?.aniimo ? { name: own.aniimo, level: own.aniimoLevel, cp: own.cp } : null;
  const team = (own?.team || []).map((member) => ({ name: member.aniimo, level: member.aniimoLevel, cp: member.cp }));
  const same = (left, right) => String(left).toLowerCase().split("·")[0].trim() === String(right).toLowerCase().split("·")[0].trim();
  const at = main ? team.findIndex((member) => same(member.name, main.name)) : -1;
  if (at >= 0) return [{ ...team[at], ...JSON.parse(JSON.stringify(main)) }, ...team.filter((_, index) => index !== at)].slice(0, 4);
  return [main, ...team].filter(Boolean).slice(0, 4);
}
// The team of a Sim run: [{ name, form, level, cp }], the CP from its Training Details, where one of that name is there.
function ownSimMembers(setup, read) {
  const clean = publicSimSetup(setup, read);
  const party = clean?.prep?.party || [];
  return (clean?.team || []).map(({ name, form, level }) => {
    const [seen, ...more] = party.filter((member) => member.name === name);
    return { name, form, level, cp: more.length ? undefined : seen?.cp };
  });
}

// A player's own Interlink and Holo-Battle Sim runs, for the record aLogs keeps of them on the player's PC (its Run
// History; the owner, 29 Dec): the ones this account has of one character, newest first, OWN_RUNS_PAGE at a time;
// `before` is the `next` of the answer before. Hidden runs are left out. A team mate's UID isn't in it. The pictures a
// run has: "result" at /api/leaderboard/submissions/<id>/evidence, "battle" at .../evidence?shot=battle.
const OWN_RUNS_PAGE = 200;
const OWN_RUN_FACTS = ["starCap", "timeLimitS", "endedByLeader", "trackedFromStart", "trial", "setup.team", "lineup", "leads", "mains"];
// The party as the run viewer lists it (runLineup), but of this copy alone (its team mates' copies would cost a search for
// each run; what only they read is missing here): by the cards' seats, since older aLogs put names on the wrong slots, gave
// two players one name or sent the lobby before, each lead and main as the run's own pictures showed them. Each name as its
// card has it (`players`): the record finds a player's card and party by the name.
function ownRunParty(cards, sent, leads, mains) {
  const read = mergedLineup(publicLineup(sent), []);
  // (fewer than four cards aren't in the seats' order: a name put right on its card since is found by how near the two are,
  // never by who is left over: one player's card and another's slot can be missing)
  const seats = cards.length < 4 && read ? cardSeats(cards, read) : [];
  const named = read && read.map((entry) => {
    const name = Number.isInteger(entry.slot) ? cards[seats.indexOf(entry.slot + 1)]?.name : null;
    return name && entry.name && seatNameSimilarity(name, entry.name) >= NEAR_FLOOR ? { ...entry, name } : entry;
  });
  const seated = seatedLineup(named, cards, true);
  const party = (seated ? lineupWithMains(lineupWithLeads(seated, leads), cards, mains) : lineupFromMains(cards, mains)) || [];
  const byCard = party.length === cards.length && (cards.length === 4 || !seated);
  const lineup = party.map((entry, index) => ({ slot: entry.slot ?? null, name: (byCard ? cards[index]?.name : null) ?? entry.name ?? null, self: entry.self === true,
    ai: entry.ai === true, aniimo: entry.aniimo ?? null, aniimoLevel: entry.aniimoLevel ?? null, cp: entry.cp ?? null, team: (entry.team || []).map(({ aniimo }) => ({ aniimo })) }));
  // whose team it is: the card marked as the player's, else the one with their name. (Not the Party's seat for it: the mark
  // went to the wrong slot together with the name.)
  const mine = (Array.isArray(sent) ? sent : []).filter((entry) => entry?.self === true && entry.name).map((entry) => nameSkeleton(entry.name));
  const called = mine.length === 1 ? lineup.filter((entry) => entry.name && nameSkeleton(entry.name) === mine[0]) : [];
  const own = lineup.find((entry) => entry.self) || (called.length === 1 ? called[0] : null);
  return { lineup, team: (own?.team || []).map((member) => member.aniimo), own: own ? party[lineup.indexOf(own)] : null };
}
async function ownRuns(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  const params = new URL(request.url).searchParams;
  const uid = params.get("uid") || "";
  if (!/^\d{1,24}$/u.test(uid)) return json({ error: "uid must be a game UID." }, 400);
  const before = params.get("before");
  const [, at, id] = /^(\d{1,12})~([A-Za-z0-9_-]{8,40})$/u.exec(before || "") || [];
  if (before && !id) return json({ error: "before must be the next of an earlier answer." }, 400);
  const { results } = await env.DB.prepare(
    `SELECT s.submission_id AS id, s.client_run_id AS clientRunId, s.kind, COALESCE(s.played_at, s.created_at) AS at, s.cycle, s.boss_id AS bossId,
       s.boss_name AS bossName, s.boss_level AS bossLevel, s.difficulty, s.trial, s.clear_time_s AS timeS, s.cleared, ${RUN_SCORE("s")} AS score, s.stars,
       s.team_dps AS teamDps, s.meter_damage AS damage, s.players_json AS players, s.evidence_key IS NOT NULL AS result, s.battle_evidence_key IS NOT NULL AS battle,
       json_extract(s.extra_json, ${OWN_RUN_FACTS.map((name) => `'$.${name}'`).join(", ")}) AS facts
     FROM leaderboard_submissions s
     WHERE s.discord_id = ?1 AND s.kind IN ('interlink_run', 'sim_run') AND s.game_uid = ?2 AND s.status = 'visible'
       ${id ? "AND (COALESCE(s.played_at, s.created_at), s.submission_id) < (?3, ?4)" : ""}
     ORDER BY at DESC, s.submission_id DESC LIMIT ${OWN_RUNS_PAGE + 1}`,
  ).bind(account.discordId, uid, ...(id ? [Number(at), id] : [])).all();
  const weeks = await interlinkCycles(env);
  const rows = (results || []).slice(0, OWN_RUNS_PAGE);
  const last = rows.at(-1);
  return json({
    runs: rows.map((row) => {
      const [starCap, timeLimitS, endedByLeader, fromStart, trial, simTeam, sentLineup, leads, mains] = parseJsonColumn(row.facts) || [];
      const interlink = row.kind === "interlink_run";
      const cards = parseJsonColumn(row.players) || [];
      const { lineup, team } = interlink ? ownRunParty(cards, sentLineup, leads, mains)
        : { lineup: [], team: (publicSimSetup({ team: simTeam })?.team || []).map((member) => member.name) };
      // how many stars there were: as sent, else the week's rule (older aLogs didn't send it, and without it the record
      // can't tell a run whose time ran out)
      const slot = interlink ? (interlinkCycle(weeks, row.cycle)?.bosses || []).findIndex((boss) => String(boss.id) === String(row.bossId)) : -1;
      return {
        id: row.id, clientRunId: row.clientRunId, kind: row.kind, at: row.at,
        week: interlink ? row.cycle : null,
        boss: interlink ? { id: row.bossId, name: row.bossName, level: row.bossLevel } : null,
        second: interlink ? secondOf(weeks, row.bossId, row.cycle) : null,
        trial: interlink ? null : trial || simStageName(row.trial, row.difficulty, row.cycle),
        difficulty: row.difficulty,
        timeS: row.timeS, timeLimitS: timeLimitS ?? null, cleared: row.cleared == null ? null : Boolean(row.cleared),
        score: row.score, stars: row.stars, starCap: starCap ?? (slot >= 0 ? runStarRule(row.cycle, slot, null).cap : null), endedByLeader: endedByLeader === true, fromStart: fromStart ?? null,
        teamDps: row.teamDps, damage: row.damage,
        players: cards.filter(Boolean).map((player) => ({
          name: slotIsBot(player, sentLineup) ? botName(player.name) : player.name ?? null, self: player.self === true, ai: slotIsBot(player, sentLineup), stat: player.stat ?? null, value: player.value ?? null,
          avgDps: player.avgDps ?? null, breakValue: player.breakValue ?? null, damageTaken: player.damageTaken ?? null, heal: player.heal ?? null })),
        lineup, team: team.filter(Boolean),
        pictures: [row.result && "result", row.battle && "battle"].filter(Boolean),
        link: `${configuredPublicSiteOrigin(env)}/leaderboard/?mode=${interlink ? "interlink" : "sim"}&run=${row.id}`,
      };
    }),
    next: (results || []).length > OWN_RUNS_PAGE ? `${last.at}~${last.id}` : null,
  });
}

// The UID each name in these lineups is known by (owner, 17 Dec: "just apply UIDs to names"): a player card an aLogs user
// saw (player_sightings) or a name a player proved in their own game menu (character_names, verified), the exact name,
// case ignored. A name known with two UIDs gets none. Answers a function lineup -> the lineup with `uid` on its names;
// the sender's own slot and bots keep theirs off (the row already says who sent it).
async function lineupUids(env, lineups) {
  const names = [...new Set(lineups.flat().filter((item) => item && typeof item.name === "string" && item.name && item.self !== true && !item.ai)
    .map((item) => item.name.toLowerCase()))].slice(0, 90);
  const uids = new Map();
  if (names.length) {
    const marks = names.map(() => "?").join(", ");
    for (const sql of [
      `SELECT DISTINCT lower(s.character_name) AS name, s.game_uid AS gameUid FROM player_sightings s WHERE lower(s.character_name) IN (${marks}) AND ${LINK_STANDS}`,
      `SELECT DISTINCT lower(character_name) AS name, game_uid AS gameUid FROM character_names WHERE verified = 1 AND lower(character_name) IN (${marks})`,
    ]) {
      try {
        const { results } = await env.DB.prepare(sql).bind(...names).all();
        for (const row of results || []) (uids.get(row.name) || uids.set(row.name, new Set()).get(row.name)).add(String(row.gameUid));
      } catch (error) {
        if (!/no such table/iu.test(String(error?.message || error))) throw error;
      }
    }
  }
  const one = (name) => { const set = uids.get(String(name).toLowerCase()); return set?.size === 1 ? [...set][0] : null; };
  return (lineup) => (Array.isArray(lineup) ? lineup.map((item) => {
    const uid = item && typeof item.name === "string" && item.name && item.self !== true && !item.ai ? one(item.name) : null;
    return uid && /^\d{6,20}$/u.test(uid) ? { ...item, uid } : item;
  }) : lineup);
}
// A sighting from the app: POST /api/leaderboard/characters/sightings with { sightings: [{ gameUid, name, seenAt }] }
// (at most SIGHTINGS_PER_REQUEST; seenAt in unix seconds, within the last SIGHTING_MAX_AGE_S). Only with the desktop
// token. The account's own characters are skipped. Kept per (UID, name, account who saw it); then the account's runs of
// the last COMPANION_WINDOW_S with an open seat of that name are settled again. The answer says how many were kept,
// never anything about the players.
const SIGHTINGS_PER_REQUEST = 10;
const SIGHTING_MAX_AGE_S = 30 * 86400;
const SIGHTING_RUNS = 6;
async function saveSightings(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account || !leaderboardAllowed(account, env)) return gatedResponse(account);
  if (!account.viaToken) return json({ error: "Sightings are sent by the desktop app from the game's Profile screen." }, 403);
  let body;
  try {
    body = await readJsonBody(request, 4096);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const list = Array.isArray(body?.sightings) ? body.sightings : null;
  if (!list || !list.length || list.length > SIGHTINGS_PER_REQUEST) {
    return json({ error: `Send 1 to ${SIGHTINGS_PER_REQUEST} sightings: { gameUid, name, seenAt }.` }, 400);
  }
  const now = Math.floor(Date.now() / 1000);
  const clean = [];
  for (const one of list) {
    const gameUid = boundedText(one?.gameUid, 20, /^\d{6,20}$/u);
    const name = boundedText(one?.name, 40);
    const seenAt = boundedInteger(one?.seenAt, now - SIGHTING_MAX_AGE_S, now + 300);
    if (!gameUid || !name || seenAt == null) return json({ error: "Each sighting needs a numeric gameUid, a name and seenAt (unix seconds, the last 30 days)." }, 400);
    clean.push({ gameUid, name, seenAt: Math.min(seenAt, now) });
  }
  const { results: own } = await env.DB.prepare("SELECT game_uid AS gameUid FROM game_characters WHERE discord_id = ?").bind(account.discordId).all();
  const mine = new Set((own || []).map((row) => String(row.gameUid)));
  // nor a link staff or the player took off (player-links.js)
  const { results: refused } = await env.DB.prepare(`SELECT game_uid AS gameUid, skeleton FROM refused_player_links WHERE game_uid IN (${clean.map(() => "?").join(", ")})`)
    .bind(...clean.map((one) => one.gameUid)).all();
  const off = new Set((refused || []).map((row) => `${row.gameUid} ${row.skeleton}`));
  const kept = clean.filter((one) => !mine.has(one.gameUid) && !off.has(`${one.gameUid} ${nameSkeleton(one.name)}`));
  if (kept.length) {
    await env.DB.batch(kept.map((one) => env.DB.prepare(
      `INSERT INTO player_sightings (game_uid, character_name, skeleton, seen_by, source, first_seen_at, last_seen_at) VALUES (?, ?, ?, ?, 'profile', ?, ?)
       ON CONFLICT(game_uid, character_name, seen_by) DO UPDATE SET first_seen_at = MIN(first_seen_at, excluded.first_seen_at),
         last_seen_at = MAX(last_seen_at, excluded.last_seen_at)`,
    ).bind(one.gameUid, one.name, nameSkeleton(one.name), account.discordId, one.seenAt, one.seenAt)));
    await settleSightings(env, account.discordId, kept, now).catch((error) => console.error("Settling runs after a sighting failed", error));
  }
  return json({ ok: true, kept: kept.length });
}
// The account's recent runs with an open seat whose name is one just seen: settled again (corroborateRun picks the
// sighting up through sightingNotes). Newest first, SIGHTING_RUNS at most per request.
async function settleSightings(env, discordId, sightings, now) {
  const skeletons = [...new Set(sightings.map((one) => nameSkeleton(one.name)))];
  const { results } = await env.DB.prepare(
    `SELECT s.submission_id AS id FROM leaderboard_submissions s
     WHERE s.kind = 'interlink_run' AND s.discord_id = ? AND s.created_at >= ?
       AND EXISTS (SELECT 1 FROM json_each(s.players_json) pl WHERE json_extract(pl.value, '$.skel') IN (${skeletons.map(() => "?").join(", ")})
         AND json_extract(pl.value, '$.uid') IS NULL AND COALESCE(json_extract(pl.value, '$.self'), 0) = 0
         AND COALESCE(json_extract(pl.value, '$.unsettled'), 0) = 0)
     ORDER BY s.created_at DESC LIMIT ?`,
  ).bind(discordId, Math.min(...sightings.map((one) => one.seenAt)) - COMPANION_WINDOW_S, ...skeletons, SIGHTING_RUNS).all();
  const done = new Set();
  for (const { id } of results || []) {
    if (done.has(id)) continue;
    const { members = [] } = await corroborateRun(env, id);
    for (const member of [id, ...members]) done.add(member);
  }
}
// ... and the party's earlier runs, sent before that player's aLogs was on: settled again once this run's copies confirm
// them together.
async function settleCompanions(env, members) {
  const { results: party } = await env.DB.prepare(
    `SELECT s.discord_id AS discordId, s.created_at AS at, c.character_name AS name FROM leaderboard_submissions s
     LEFT JOIN game_characters c ON c.game_uid = s.game_uid WHERE s.submission_id IN (${members.map(() => "?").join(", ")})`,
  ).bind(...members).all();
  const accounts = [...new Set((party || []).map((row) => row.discordId))];
  const names = new Set((party || []).map((row) => row.name).filter(Boolean));
  if (accounts.length < 2 || !names.size) return;
  const latest = Math.max(...party.map((row) => Number(row.at) || 0));
  const marks = (list) => list.map(() => "?").join(", ");
  const { results } = await env.DB.prepare(
    `SELECT s.submission_id AS id FROM leaderboard_submissions s
     WHERE s.kind = 'interlink_run' AND s.discord_id IN (${marks(accounts)}) AND s.created_at BETWEEN ? AND ?
       AND s.submission_id NOT IN (${marks(members)})
       AND EXISTS (SELECT 1 FROM json_each(s.players_json) pl WHERE json_extract(pl.value, '$.name') IN (${marks([...names])})
         AND json_extract(pl.value, '$.uid') IS NULL AND COALESCE(json_extract(pl.value, '$.self'), 0) = 0
         AND COALESCE(json_extract(pl.value, '$.unsettled'), 0) = 0)
     ORDER BY RANDOM() LIMIT ?`,
  ).bind(...accounts, latest - COMPANION_WINDOW_S, latest, ...members, ...names, COMPANION_RUNS).all();
  const done = new Set(members);
  for (const { id } of results || []) {
    if (done.has(id)) continue;
    const { members: copies = [] } = await corroborateRun(env, id);
    for (const one of [id, ...copies]) done.add(one);
  }
}
// Settles every stored copy a note may concern: the copies of its instance (or its run), group by group. -> the ids.
async function settleNoteCopies(env, instanceId, cycle, bossId) {
  const { results } = instanceId.startsWith("run:")
    ? await env.DB.prepare(
      "SELECT submission_id AS id FROM leaderboard_submissions WHERE kind = 'interlink_run' AND (submission_id = ? OR json_extract(extra_json, '$.sharedRun') = ?) ORDER BY submission_id LIMIT 40",
    ).bind(instanceId.slice(4), instanceId.slice(4)).all()
    : await env.DB.prepare(
      `SELECT submission_id AS id FROM leaderboard_submissions WHERE kind = 'interlink_run' AND json_extract(extra_json, '$.instanceId') = ?
         AND (? IS NULL OR cycle = ?) AND (? IS NULL OR boss_id = ?) ORDER BY submission_id LIMIT 40`,
    ).bind(instanceId, cycle, cycle, bossId, bossId).all();
  const done = new Set();
  for (const { id } of results || []) {
    if (done.has(id)) continue;
    const { members = [] } = await corroborateRun(env, id);
    for (const member of [id, ...members]) done.add(member);
  }
  return [...done];
}
// The note sent by the app: POST /api/leaderboard/submissions, kind interlink_presence, with the run's own fields
// (clientRunId, gameUid, server, cycle, boss { id, name, level }, playedAt, clientVersion) and extra { instanceId
// (required), slot? 0-3, name?, game? }. Never a record. Answer: 201 { ok: true }, never anything about other players.
async function submitPresenceNote(env, account, body) {
  const extra = body.extra && typeof body.extra === "object" && !Array.isArray(body.extra) ? body.extra : {};
  const boss = body.boss && typeof body.boss === "object" && !Array.isArray(body.boss) ? body.boss : {};
  const note = {
    clientRunId: boundedText(body.clientRunId, 120, /^[A-Za-z0-9_.:-]+$/u),
    gameUid: boundedText(body.gameUid, 24, /^\d+$/u),
    server: boundedText(body.server, 40),
    cycle: boundedText(body.cycle, 24, /^[A-Za-z0-9_.-]+$/u),
    bossId: boundedText(boss.id ?? body.bossId, 24, /^[A-Za-z0-9_-]+$/u),
    bossName: boundedText(boss.name ?? body.bossName, 80),
    bossLevel: boundedInteger(boss.level ?? body.bossLevel, 1, 200),
    playedAt: boundedInteger(body.playedAt, 1.5e9, 4e9),
    clientVersion: boundedText(body.clientVersion, 40),
    instanceId: boundedText(extra.instanceId, 120, /^(?!run:)[\x21-\x7e]+$/u),
    slot: extra.slot == null ? null : Number.isInteger(extra.slot) && extra.slot >= 0 && extra.slot <= 3 ? extra.slot : undefined,
    name: boundedText(extra.name, 40),
  };
  const bad = Object.entries(note).find(([, field]) => field === undefined);
  if (bad) return json({ error: `Field ${bad[0]} is invalid.` }, 400);
  if (!note.instanceId) return json({ error: "extra.instanceId is required." }, 400);
  if (!note.gameUid) return json({ error: "gameUid is required." }, 400);
  const game = extra.game && typeof extra.game === "object" && !Array.isArray(extra.game) ? extra.game : null;
  if (note.cycle != null) {
    const week = interlinkCycle(await interlinkCycles(env), note.cycle);
    if (week && note.bossId != null) {
      const middle = interlinkSecondMiddle(week, note.bossId);
      if (middle) note.bossId = middle.id;
      const listed = week.bosses.find((item) => String(item.id) === String(note.bossId));
      if (!listed) return json({ error: "That boss isn't one of this week's Interlink bosses." }, 400);
      note.bossName = listed.name;
    }
  }
  // a note has no picture that shows the UID: only its holder's own sign-in sends one
  const holder = await uidHolder(env, note.gameUid);
  if (holder && holder !== account.discordId) return json({ error: "This character is linked to another account." }, 409);
  const now = Math.floor(Date.now() / 1000);
  const existing = await env.DB.prepare("SELECT 1 AS found FROM interlink_presence WHERE discord_id = ? AND instance_id = ?")
    .bind(account.discordId, note.instanceId).first();
  if (!existing) {                                            // the records' daily limit, notes and records together
    const limit = Math.max(1, Number.parseInt(env.DAILY_RUN_LIMIT || "300", 10) || 300);
    const since = Math.floor(Date.now() / 86400000) * 86400;
    const records = await env.DB.prepare("SELECT COUNT(*) AS sent FROM leaderboard_submissions WHERE discord_id = ? AND created_at >= ?").bind(account.discordId, since).first();
    const notes = await env.DB.prepare("SELECT COUNT(*) AS sent FROM interlink_presence WHERE discord_id = ? AND created_at >= ?").bind(account.discordId, since).first();
    if (Number(records?.sent || 0) + Number(notes?.sent || 0) >= limit) return json({ error: `At most ${limit} records a day; try again after 00:00 UTC.` }, 429);
  }
  await env.DB.prepare(
    `INSERT INTO interlink_presence (discord_id, instance_id, game_uid, client_run_id, server, cycle, boss_id, boss_name, boss_level, played_at,
       client_version, slot, name, extra_json, added_by, forced, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, ?)
     ON CONFLICT (discord_id, instance_id) DO UPDATE SET game_uid = excluded.game_uid, client_run_id = excluded.client_run_id,
       server = excluded.server, cycle = excluded.cycle, boss_id = excluded.boss_id, boss_name = excluded.boss_name, boss_level = excluded.boss_level,
       played_at = excluded.played_at, client_version = excluded.client_version, slot = excluded.slot, name = excluded.name,
       extra_json = excluded.extra_json, added_by = NULL, forced = 0, updated_at = excluded.updated_at`,
  ).bind(account.discordId, note.instanceId, note.gameUid, note.clientRunId, note.server, note.cycle, note.bossId, note.bossName, note.bossLevel,
    note.playedAt, note.clientVersion, note.slot, note.name, game ? JSON.stringify({ game }).slice(0, 4000) : null, now, now).run();
  await settleNoteCopies(env, note.instanceId, note.cycle, note.bossId).catch((error) => { console.error("Applying a presence note failed", error); });
  return json({ ok: true }, 201);
}
// Staff (logs.read: administrators and the owner, as the run-check decisions): link one seat of a run to an account by
// hand (a note marked as added by them, applied at once), or take it back.
// POST /api/admin/run-seat { submissionId, seat: 1-4, profileId | "me", force? } -> { ok, seat, copies } (copies: how many
// copies of the run now carry the account's UID by a note); { ..., undo: true } or DELETE -> { ok, undone, seat, copies }
// (copies: how many the UID was taken off). No names in either.
async function adminRunSeat(request, env, method) {
  const account = await leaderboardAccount(request, env);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  let body;
  try { body = (await readJsonBody(request, 1024)) || {}; } catch (error) { return json({ error: error.message }, error instanceof RangeError ? 413 : 400); }
  const submissionId = String(body.submissionId || "");
  const seat = Number(body.seat);
  const undo = method === "DELETE" || body.undo === true;
  if (!/^[A-Za-z0-9_-]{8,40}$/u.test(submissionId)) return json({ error: "submissionId is invalid." }, 400);
  if (![1, 2, 3, 4].includes(seat)) return json({ error: "seat must be 1-4." }, 400);
  const profileId = String(body.profileId || "");
  let target = null;
  if (profileId === "me") target = account.discordId;
  else if (/^[A-Za-z0-9_-]{1,64}$/u.test(profileId)) {
    target = (await env.DB.prepare("SELECT discord_id AS discordId FROM profiles WHERE public_id = ?").bind(profileId).first())?.discordId || null;
  }
  if (!target) return json({ error: "No such profile." }, 404);
  const run = await env.DB.prepare(
    "SELECT submission_id AS id, kind, cycle, boss_id AS bossId, players_json AS playersJson, extra_json AS extraJson FROM leaderboard_submissions WHERE submission_id = ?",
  ).bind(submissionId).first();
  if (!run || run.kind !== "interlink_run") return json({ error: "No such Interlink run." }, 404);
  const extra = parseJsonColumn(run.extraJson) || {};
  const instanceId = typeof extra.instanceId === "string" && extra.instanceId ? extra.instanceId
    : `run:${typeof extra.sharedRun === "string" ? extra.sharedRun : run.id}`;
  const characters = (await env.DB.prepare("SELECT game_uid AS gameUid, character_name AS name FROM game_characters WHERE discord_id = ? ORDER BY game_uid")
    .bind(target).all()).results || [];
  const uids = new Set(characters.map((row) => String(row.gameUid)));
  const notedCopies = async (ids) => {
    if (!ids.length) return 0;
    const { results } = await env.DB.prepare(`SELECT players_json AS p FROM leaderboard_submissions WHERE submission_id IN (${ids.map(() => "?").join(", ")})`).bind(...ids).all();
    return (results || []).filter((row) => (parseJsonColumn(row.p) || []).some((slot) => slot?.noted === true && uids.has(String(slot.uid)))).length;
  };
  try {
    if (undo) {
      const held = await env.DB.prepare("SELECT added_by AS addedBy FROM interlink_presence WHERE discord_id = ? AND instance_id = ?").bind(target, instanceId).first();
      if (!held) return json({ ok: true, undone: false, seat, copies: 0 });
      if (!held.addedBy) return json({ error: "That seat was linked by the player's own app, not by hand." }, 409);
      const before = await settleNoteCopies(env, instanceId, run.cycle, run.bossId);
      const had = await notedCopies(before);
      await env.DB.prepare("DELETE FROM interlink_presence WHERE discord_id = ? AND instance_id = ?").bind(target, instanceId).run();
      const ids = await settleNoteCopies(env, instanceId, run.cycle, run.bossId);
      return json({ ok: true, undone: true, seat, copies: had - await notedCopies(ids) });
    }
    if (!characters.length) return json({ error: "That account has no linked character." }, 409);
    const players = parseJsonColumn(run.playersJson) || [];
    const at = cardSeats(players, extra.lineup).indexOf(seat);
    if (at < 0) return json({ error: "This run has no card at that seat." }, 409);
    const card = players[at];
    if (card?.uid && !uids.has(String(card.uid))) return json({ error: "That seat is already linked to another account." }, 409);
    const fitting = characters.filter((row) => (card?.uid ? String(card.uid) === String(row.gameUid)
      : typeof row.name === "string" && row.name && presenceAlike(card, [row.name])));
    const force = body.force === true;
    const chosen = fitting.length === 1 ? fitting[0] : !fitting.length && force && characters.length === 1 ? characters[0] : null;
    if (!chosen) {
      return json({ error: fitting.length > 1 ? "Several of that account's characters fit that seat."
        : force ? "That account has several characters and none fits that seat."
          : "The card at that seat isn't one of that account's characters (force: true links it anyway)." }, 409);
    }
    const now = Math.floor(Date.now() / 1000);
    await env.DB.prepare(
      `INSERT INTO interlink_presence (discord_id, instance_id, game_uid, cycle, boss_id, slot, name, added_by, forced, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (discord_id, instance_id) DO UPDATE SET game_uid = excluded.game_uid, cycle = excluded.cycle, boss_id = excluded.boss_id,
         slot = excluded.slot, name = excluded.name, added_by = excluded.added_by, forced = excluded.forced, updated_at = excluded.updated_at`,
    ).bind(target, instanceId, String(chosen.gameUid), run.cycle, run.bossId, seat - 1, chosen.name || null, account.discordId,
      force && !fitting.length ? 1 : 0, now, now).run();
    const ids = await settleNoteCopies(env, instanceId, run.cycle, run.bossId);
    return json({ ok: true, seat, copies: await notedCopies(ids) });
  } catch (error) {
    if (/no such table/iu.test(String(error?.message || error))) return json({ error: "Seat links need migration 0038." }, 503);
    throw error;
  }
}

// Staff (logs.read: administrators and the owner, as /api/admin/run-seat): correct a player's name the app misread on a
// stored Interlink run (a 0 read as O). The card at that seat (1P-4P, cardSeats) and the same seat's Party entry
// (extra.lineup, partyBySeat as lineupBySeat finds it; a run with fewer than four cards: the entry on slot seat - 1) are
// renamed on the submission and on every copy of the same run (runCopies) whose card at that seat is a look-alike of the
// old or the new name; a copy with someone else there is left alone (skipped). Then the run is settled again as a new
// copy settles it (corroborateRun), so team rows and unclaimed lines follow. Only a look-alike correction (the same
// nameSkeleton as the card's name) is taken unless force is true; forced says it was. The name is checked as a sent
// player's name is (at most 40 characters, trimmed) and may hold no control or format characters.
// POST /api/admin/run-card-name { submissionId, seat: 1-4, name, force?, dryRun? }
//   -> { ok, dryRun, forced, seat, copies, cards, lineups, skipped, updated, settled }
// copies: the run's copies looked at; cards / lineups: card and Party names renamed (or that would be); skipped: copies
// left alone; updated: copies written (0 on a dry run); settled: what settling the run changed (corroborateRun's counts;
// null on a dry run). Counts and seat numbers only: no names, UIDs or ids, in the answer or the log.
const CARD_NAME = /^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+$/u;
async function adminRunCardName(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  let body;
  try { body = (await readJsonBody(request, 1024)) || {}; } catch (error) { return json({ error: error.message }, error instanceof RangeError ? 413 : 400); }
  const submissionId = String(body.submissionId || "");
  const seat = Number(body.seat);
  if (!/^[A-Za-z0-9_-]{8,40}$/u.test(submissionId)) return json({ error: "submissionId is invalid." }, 400);
  if (![1, 2, 3, 4].includes(seat)) return json({ error: "seat must be 1-4." }, 400);
  const name = typeof body.name === "string" ? boundedText(body.name, 40, CARD_NAME) : undefined;
  if (!name) return json({ error: "name must be 1-40 characters, without control characters." }, 400);
  const force = body.force === true;
  const dryRun = body.dryRun === true;
  const run = await env.DB.prepare(
    "SELECT submission_id AS id, kind, players_json AS playersJson, extra_json AS extraJson FROM leaderboard_submissions WHERE submission_id = ?",
  ).bind(submissionId).first();
  if (!run || run.kind !== "interlink_run") return json({ error: "No such Interlink run." }, 404);
  const players = parseJsonColumn(run.playersJson) || [];
  const extra = parseJsonColumn(run.extraJson) || {};
  const at = cardSeats(players, extra.lineup).indexOf(seat);
  if (at < 0) return json({ error: "This run has no card at that seat." }, 409);
  const oldName = typeof players[at]?.name === "string" && players[at].name.trim() ? players[at].name : null;
  const alike = Boolean(oldName) && nameSkeleton(oldName) === nameSkeleton(name);
  if (!alike && !force) return json({ error: "The new name isn't a look-alike of the card's name (force: true sets it anyway)." }, 409);
  const group = (await runCopies(env, run.id)) || [{ row: run, copy: { id: run.id, players, lineup: Array.isArray(extra.lineup) ? extra.lineup : null } }];
  const skeletons = new Set([nameSkeleton(name), ...(oldName ? [nameSkeleton(oldName)] : [])]);
  const looksAlike = (value) => typeof value === "string" && skeletons.has(nameSkeleton(value));
  const plans = [];
  let skipped = 0;
  let lineups = 0;
  for (const entry of group) {
    const list = entry.copy.players;
    const lineup = entry.copy.lineup;
    const primary = entry.copy.id === run.id;
    const index = cardSeats(list, lineup).indexOf(seat);
    const card = index >= 0 ? list[index] : null;
    if (!card || typeof card !== "object" || (!primary && !looksAlike(card.name))) { skipped += 1; continue; }
    const nextPlayers = card.name === name ? null : list.map((slot, i) => (i === index ? { ...slot, name, skel: nameSkeleton(name) } : slot));
    let nextLineup = null;
    if (Array.isArray(lineup)) {
      const onSlot = lineup.filter((item) => item && typeof item === "object" && item.slot === seat - 1);
      const party = list.length === 4 ? partyBySeat(list, lineup)?.[index] || null : onSlot.length === 1 ? onSlot[0] : null;
      if (party && party.name !== name && (looksAlike(party.name) || (force && primary))) {
        nextLineup = lineup.map((item) => (item === party ? { ...item, name } : item));
        lineups += 1;
      }
    }
    if (nextPlayers || nextLineup) plans.push({ entry, nextPlayers, nextLineup });
  }
  const cards = plans.filter((plan) => plan.nextPlayers).length;
  let updated = 0;
  let settled = null;
  if (!dryRun) {
    for (const { entry, nextPlayers, nextLineup } of plans) {
      const result = await env.DB.prepare(
        `UPDATE leaderboard_submissions SET players_json = COALESCE(?, players_json),
           extra_json = CASE WHEN ? IS NULL THEN extra_json ELSE json_set(COALESCE(extra_json, '{}'), '$.lineup', json(?)) END
         WHERE submission_id = ? AND players_json IS ?`,
      ).bind(nextPlayers ? JSON.stringify(nextPlayers) : null, nextLineup ? 1 : null, nextLineup ? JSON.stringify(nextLineup) : null,
        entry.copy.id, entry.row.playersJson).run();
      if (Number(result?.meta?.changes)) updated += 1;
    }
    if (updated) {
      const { members: _members, ...counts } = await corroborateRun(env, run.id);
      settled = counts;
    }
  }
  const forced = force && !alike;
  console.log(`Run card name: seat ${seat}, ${dryRun ? "dry run" : "applied"}${forced ? ", forced" : ""}, copies ${group.length}, cards ${cards}, `
    + `lineups ${lineups}, skipped ${skipped}, updated ${updated}`);
  return json({ ok: true, dryRun, forced, seat, copies: group.length, cards, lineups, skipped, updated, settled });
}

// A player's Battle Data card in a run: the same four numbers in two copies of a run are the same player.
const BATTLE_DATA_FIELDS = Object.freeze(["avgDps", "breakValue", "damageTaken", "heal"]);
function hasBattleData(player) {
  return Boolean(player) && BATTLE_DATA_FIELDS.every((field) => Number.isFinite(player[field])) && player.avgDps > 0;
}
// A player with a Battle Data card: its Avg DPS at least (another value of it may be unread).
function hasCard(player) {
  return Number.isFinite(player?.avgDps) && player.avgDps > 0;
}
function sameBattleData(a, b) {
  return hasBattleData(a) && hasBattleData(b) && BATTLE_DATA_FIELDS.every((field) => a[field] === b[field]);
}
// How many cards two copies share: two or more is the same fight, whatever else was misread.
function sharedBattleData(a, b) {
  return a.filter((player) => b.some((other) => sameBattleData(player, other))).length;
}

// A run whose Party screen (extra.lineup) shows another party than its result screen: hidden as it arrives (the owner,
// 13 Nov: such runs are rejected; kept hidden so staff can unhide a false alarm). Names are often misread, so only a
// clear case counts: at least 3 readable names on each side (3+ letters/digits with a letter, no other scripts), at most
// one Party name close to a result name (LCS similarity 0.6, names folded for lookalikes), and at least 2 of the others
// real players: names on the result screens of the sender's other runs. A garbled Party read matches nobody, so it
// never counts. Checked against every stored run on 13 Nov: 5 of 299 flagged, all another party.
const PARTY_NAME_SIMILAR = 0.6;
function readableName(name) {
  const skeleton = nameSkeleton(name);
  return skeleton.length >= 3 && /^[a-z0-9<>]+$/u.test(skeleton) && /[a-z]/u.test(String(name).toLowerCase().replace(/[0-9]/gu, ""));
}
function nameSimilarity(a, b) {
  const row = new Array(b.length + 1).fill(0);
  for (const x of a) {
    let previous = 0;
    for (let j = 1; j <= b.length; j += 1) {
      const kept = row[j];
      row[j] = x === b[j - 1] ? previous + 1 : Math.max(row[j], row[j - 1]);
      previous = kept;
    }
  }
  return (2 * row[b.length]) / (a.length + b.length || 1);
}
export function otherParty(players, lineup, knownNames) {
  const names = (list) => [...new Set((Array.isArray(list) ? list : [])
    .filter((entry) => entry && entry.ai !== true && typeof entry.name === "string" && readableName(entry.name))
    .map((entry) => nameSkeleton(entry.name)))];
  const shown = names(players);
  const party = names(lineup);
  if (shown.length < 3 || party.length < 3) return false;
  const missing = party.filter((name) => !shown.some((other) => nameSimilarity(name, other) >= PARTY_NAME_SIMILAR));
  if (party.length - missing.length > 1) return false;
  return missing.filter((name) => knownNames.has(name)).length >= 2;
}
async function hideOtherParty(env, submissionId, discordId, record) {
  const lineup = (parseJsonColumn(record.extraJson) || {}).lineup;
  const players = parseJsonColumn(record.playersJson) || [];
  if (!Array.isArray(lineup) || lineup.length < 3) return false;
  const { results } = await env.DB.prepare(
    "SELECT players_json AS playersJson FROM leaderboard_submissions WHERE discord_id = ? AND submission_id <> ? AND COALESCE(uid_check, '') NOT IN ('waiting', 'other', 'unread') ORDER BY created_at DESC LIMIT 300",
  ).bind(discordId, submissionId).all();
  const known = new Set();
  for (const row of results || []) {
    for (const player of parseJsonColumn(row.playersJson) || []) if (typeof player?.name === "string") known.add(nameSkeleton(player.name));
  }
  if (!otherParty(players, lineup, known)) return false;
  await env.DB.prepare(
    "UPDATE leaderboard_submissions SET status = 'hidden', extra_json = json_set(COALESCE(extra_json, '{}'), '$.autoHidden', 'party') WHERE submission_id = ?",
  ).bind(submissionId).run();
  return true;
}

// Whether two Party screens (extra.lineup) show the same party: every slot both read has the same player (names
// folded for lookalike letters), both read the same slots, and at least two of them are real players.
function sameParty(a, b) {
  const slots = (lineup) => new Map((Array.isArray(lineup) ? lineup : []).filter((entry) => Number.isInteger(entry?.slot) && entry.name)
    .map((entry) => [entry.slot, { skel: nameSkeleton(entry.name), ai: entry.ai === true }]));
  const mine = slots(a);
  const theirs = slots(b);
  if (mine.size < 2 || mine.size !== theirs.size) return false;
  let players = 0;
  for (const [slot, entry] of mine) {
    const other = theirs.get(slot);
    if (!other || other.skel !== entry.skel) return false;
    if (!entry.ai && !other.ai) players += 1;
  }
  return players >= 2;
}

// Records an account has one of for each character (an Egg Heist standing a season, an Interlink week's best): aLogs
// names them by season or week only, so two characters of one account would overwrite each other's. The character that
// has the plain name keeps it; another's is stored under its own.
const ONE_PER_CHARACTER = new Set(["eggheist_season", "interlink_week", "interlink_best"]);
async function characterRunId(env, discordId, record) {
  if (!ONE_PER_CHARACTER.has(record.kind) || !record.gameUid) return record.clientRunId;
  const own = `${record.clientRunId.slice(0, 95)}:${record.gameUid}`;
  const { results } = await env.DB.prepare(
    "SELECT client_run_id AS id, game_uid AS uid FROM leaderboard_submissions WHERE discord_id = ? AND kind = ? AND client_run_id IN (?, ?)",
  ).bind(discordId, record.kind, record.clientRunId, own).all();
  if (results.some((row) => row.id === own)) return own;
  const plain = results.find((row) => row.id === record.clientRunId);
  return plain?.uid && plain.uid !== record.gameUid ? own : record.clientRunId;
}

// The kinds sent with fight pictures, which show the UID (extra.proofFight).
const FIGHT_PICTURE_KINDS = new Set(["interlink_run", "sim_run"]);
// The AniiLogs account that holds a game account (UID); null when nobody has linked it.
async function uidHolder(env, gameUid) {
  if (!gameUid) return null;
  const row = await env.DB.prepare("SELECT discord_id AS discordId FROM game_characters WHERE game_uid = ? LIMIT 1").bind(gameUid).first();
  return row ? String(row.discordId) : null;
}

async function submitLeaderboardRecord(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account || !leaderboardAllowed(account, env)) return gatedResponse(account);
  // Session-cookie writes must come from the site; bearer tokens can't be sent by another site automatically.
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  let parsed;
  try {
    parsed = await readSubmissionRequest(request);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  // an "I was in this run" note: not a record (its own table, never on a board)
  if (parsed.body && typeof parsed.body === "object" && parsed.body.kind === "interlink_presence") return submitPresenceNote(env, account, parsed.body);
  const { record, error } = leaderboardSubmission(parsed.body);
  if (error) return json({ error }, 400);
  // An Interlink run must be on one of its week's three bosses, and takes that boss's name from the week's list
  // (a misread name on the screen never reaches the boards).
  let weeks = null;                                          // the Interlink weeks, read once (the answer's standing too)
  if ((record.kind === "interlink_run" || record.kind === "interlink_best") && record.cycle != null) {
    weeks = await interlinkCycles(env);
    const week = interlinkCycle(weeks, record.cycle);
    if (week) {
      // From week 4003 the middle fight can have two bosses: a run on the second one counts on the middle board.
      const middle = interlinkSecondMiddle(week, record.bossId);
      if (middle) record.bossId = middle.id;
      const boss = week.bosses.find((b) => String(b.id) === String(record.bossId));
      if (!boss) return json({ error: "That boss isn't one of this week's Interlink bosses." }, 400);
      record.bossName = boss.name;
    }
  }
  // two "Last Strike" stamps are one for each boss; against a single boss they were misread, so they are nobody's
  const stamped = parseJsonColumn(record.playersJson) || [];
  if (stamped.filter((player) => player.lastStrike).length === 2 && !await twoBossRun(env, record, parseJsonColumn(record.extraJson) || {})) {
    record.playersJson = JSON.stringify(stamped.map(({ lastStrike, ...player }) => player));
  }
  // A record belongs to the game account (UID) it was played on: it goes to the account that holds the UID, whoever is
  // signed in to aLogs on that PC (the owner, 22 Dec). sent_by keeps who sent it, when that is somebody else.
  const sender = account.discordId;
  const holder = await uidHolder(env, record.gameUid) || sender;
  const sentBy = holder === sender ? null : sender;
  // ... once its fight pictures show the UID (uid_check). Nothing else a record comes with shows it, so the kinds without
  // fight pictures are taken from the holder's own sign-in alone.
  if (sentBy && !FIGHT_PICTURE_KINDS.has(record.kind)) return json({ error: "This character is linked to another account." }, 409);
  record.clientRunId = await characterRunId(env, holder, record);

  const now = Math.floor(Date.now() / 1000);
  const existing = await env.DB.prepare(
    `SELECT submission_id AS submissionId, evidence_key AS evidenceKey, battle_evidence_key AS battleKey, extra_json AS extraJson, created_at AS createdAt,
       score, updated_at AS updatedAt, status, sent_by AS sentBy, uid_check AS uidCheck, outcome, players_json AS playersJson, team_dps AS teamDps,
       ${CHECK_REVIEW("leaderboard_submissions")} AS review FROM leaderboard_submissions
     WHERE discord_id = ? AND kind = ? AND client_run_id = ? LIMIT 1`,
  ).bind(holder, record.kind, record.clientRunId).first();
  // somebody else's sign-in never changes a run its holder (or a third account) sent
  if (sentBy && existing && existing.sentBy !== sentBy) {
    return json({ error: "This run was already sent by another account." }, 409);
  }
  // at most DAILY_RUN_LIMIT (default 300) new records an account a UTC day: far above real play (a run is 3 minutes),
  // so only a broken or abusive sender meets it. Re-sends of a record already stored don't count.
  if (!existing) {
    const limit = Math.max(1, Number.parseInt(env.DAILY_RUN_LIMIT || "300", 10) || 300);
    const today = await env.DB.prepare("SELECT COUNT(*) AS sent FROM leaderboard_submissions WHERE ((discord_id = ?1 AND sent_by IS NULL) OR sent_by = ?1) AND created_at >= ?2")
      .bind(sender, Math.floor(Date.now() / 86400000) * 86400).first();
    if (Number(today?.sent || 0) >= limit) return json({ error: `At most ${limit} records a day; try again after 00:00 UTC.` }, 429);
  }
  const submissionId = existing?.submissionId || randomToken(12);
  let evidenceKey = existing?.evidenceKey || null;
  let battleKey = existing?.battleKey || null;
  // the whole screens: stored beside the crops, and named in the run's server-only extra.proofFull (the app can't
  // set it: anything it sends there is replaced)
  const proofFull = { ...((parseJsonColumn(existing?.extraJson) || {}).proofFull || {}) };   // kept when a re-send has none
  for (const [name, part, suffix] of [["evidence", parsed.evidenceFull, "full"], ["battle", parsed.battleFull, "battle-full"]]) {
    if (!part || !env.EVIDENCE) continue;
    const key = `evidence/${holder}/${submissionId}-${suffix}.${EVIDENCE_TYPES[part.type]}`;
    await env.EVIDENCE.put(key, part.stream(), { httpMetadata: { contentType: part.type } });
    proofFull[name] = key;
  }
  // the Party screen (server-only extra.proofParty): a re-send with a newer one replaces it
  let proofParty = (parseJsonColumn(existing?.extraJson) || {}).proofParty || null;
  if (parsed.party && env.EVIDENCE) {
    proofParty = `evidence/${holder}/${submissionId}-party.${EVIDENCE_TYPES[parsed.party.type]}`;
    await env.EVIDENCE.put(proofParty, parsed.party.stream(), { httpMetadata: { contentType: parsed.party.type } });
  }
  // Holo-Battle Sim's Gizmo screen, a view per part of the list (server-only extra.proofGizmos): a re-send with views
  // replaces them all
  let proofGizmos = (parseJsonColumn(existing?.extraJson) || {}).proofGizmos || null;
  if (parsed.gizmos?.length && env.EVIDENCE) {
    const views = [];
    for (const [i, part] of parsed.gizmos.entries()) {
      const key = `evidence/${holder}/${submissionId}-gizmo${i + 1}.${EVIDENCE_TYPES[part.type]}`;
      await env.EVIDENCE.put(key, part.stream(), { httpMetadata: { contentType: part.type } });
      views.push(key);
    }
    for (const key of proofGizmos || []) if (!views.includes(key)) await env.EVIDENCE.delete(key);
    proofGizmos = views;
  }
  // the fight's pictures, staff only (server-only extra.proofFight, in N order): a re-send with fight pictures replaces
  // them all, one without keeps them (and their times, extra.fightShots, unless it sends new ones), as the Gizmo views
  const stored = parseJsonColumn(existing?.extraJson) || {};
  // a Holo-Battle Sim run's fights' pictures and logs come with an update: taken when this request or the stored run
  // has the result screen (as Interlink's, never without it)
  const sim = record.kind === "sim_run";
  const fightProof = Boolean(parsed.evidence || (sim && existing?.evidenceKey));
  // how it ended, off its own end screen, before anything is stored: a lost run is on no board from the start (simEnding)
  const ending = sim ? await sentEnding(env, parsed, existing, stored, record.cleared) : null;
  if (ending?.lost) record.cleared = 0;
  let proofFight = Array.isArray(stored.proofFight) ? stored.proofFight : null;
  const fightsSent = Boolean(fightProof && parsed.fights?.length && env.EVIDENCE);
  if (fightsSent) {
    const views = [];
    for (const [i, part] of parsed.fights.entries()) {
      const key = `evidence/${holder}/${submissionId}-fight${i + 1}.${EVIDENCE_TYPES[part.type]}`;
      await env.EVIDENCE.put(key, part.stream(), { httpMetadata: { contentType: part.type } });
      views.push(key);
    }
    for (const key of proofFight || []) if (!views.includes(key)) await env.EVIDENCE.delete(key);
    proofFight = views;
  }
  const keptFightShots = !fightsSent && proofFight?.length ? fightShots(stored.fightShots, record.kind) : null;
  // the fight log (server-only extra.proofFightLog, its figures extra.fightStats, extra.fightLogNote when one was left
  // out): a send with a readable log replaces file and figures; one without a log, or with one left out, keeps them
  let proofFightLog = typeof stored.proofFightLog === "string" ? stored.proofFightLog : null;
  let storedFightStats = stored.fightStats && typeof stored.fightStats === "object" && !Array.isArray(stored.fightStats) ? stored.fightStats : null;
  let fightLogNote = typeof stored.fightLogNote === "string" ? stored.fightLogNote : null;
  if (parsed.fightLog && env.EVIDENCE) {
    const log = await readFightLog(parsed.fightLog).catch(() => ({ note: "unreadable" }));
    if (log.stats) {
      proofFightLog = `evidence/${holder}/${submissionId}-fightlog.csv.gz`;
      await env.EVIDENCE.put(proofFightLog, log.bytes, { httpMetadata: { contentType: "application/gzip" } });
      storedFightStats = log.stats;
      fightLogNote = null;
    } else {
      fightLogNote = log.note;
    }
  }
  // a Holo-Battle Sim run's fight logs (server-only extra.proofFightLogs, keys in N order; each kept log's figures in
  // extra.fightStatsByLog [{ n, fight, ...figures }], extra.fightLogNotes [{ n, fight, note }] for those left out): a
  // send with at least one readable log replaces the set, one with none readable keeps it, as Interlink's one log
  let proofFightLogs = Array.isArray(stored.proofFightLogs) ? stored.proofFightLogs.filter((key) => typeof key === "string") : null;
  let fightStatsByLog = objectList(stored.fightStatsByLog);
  let fightLogNotes = objectList(stored.fightLogNotes);
  if (sim && fightProof && parsed.fightLogs?.length && env.EVIDENCE) {
    const fightOf = simFightLogs((parseJsonColumn(record.extraJson) || {}).fightLogs);
    const kept = [];
    const notes = [];
    for (const [i, part] of parsed.fightLogs.entries()) {
      const n = i + 1;
      const fight = fightOf.has(n) ? { fight: fightOf.get(n) } : {};
      const log = await readFightLog(part).catch(() => ({ note: "unreadable" }));
      if (log.stats) kept.push({ n, bytes: log.bytes, stats: { n, ...fight, ...log.stats } });
      else notes.push({ n, ...fight, note: log.note });
    }
    if (kept.length) {
      const keys = [];
      for (const log of kept) {
        const key = `evidence/${holder}/${submissionId}-fightlog${log.n}.csv.gz`;
        await env.EVIDENCE.put(key, log.bytes, { httpMetadata: { contentType: "application/gzip" } });
        keys.push(key);
      }
      for (const key of proofFightLogs || []) if (!keys.includes(key)) await env.EVIDENCE.delete(key);
      proofFightLogs = keys;
      fightStatsByLog = kept.map((log) => log.stats);
    }
    fightLogNotes = notes.length ? notes : null;
  }
  // the proof file left when the whole screens and fight pictures went (pruneProofs): kept on a re-send
  const proofRecord = typeof stored.proofRecord === "string" ? stored.proofRecord : null;
  // the leads staff read off the Party picture (saveRunLeads): the app can't set them; kept on a re-send without a
  // new Party picture, dropped with one (that picture hasn't been read)
  const storedLeads = !parsed.party && stored.leads && typeof stored.leads === "object" ? stored.leads : null;
  // the mains read off the Battle Data picture (lineupFromMains): the app can't set them; kept on a re-send without a new
  // Battle Data picture
  const storedMains = !parsed.battle && stored.mains && typeof stored.mains === "object" ? stored.mains : null;
  // the forms staff read off the Victory picture (saveSimForms): the app can't set them; kept on a re-send
  const storedSimForms = stored.simForms && typeof stored.simForms === "object" ? stored.simForms : null;
  if (record.extraJson || Object.keys(proofFull).length || proofParty || proofGizmos || proofFight?.length || proofFightLog || storedFightStats || fightLogNote
    || proofFightLogs?.length || fightStatsByLog || fightLogNotes || proofRecord || storedLeads || storedMains || storedSimForms || ending?.note || stored.autoHidden === "clip") {
    const extra = parseJsonColumn(record.extraJson) || {};
    delete extra.autoHidden;
    if (stored.autoHidden === "clip") extra.autoHidden = "clip";   // still waiting for its clip
    delete extra.proofRecord;
    delete extra.leads;
    if (storedLeads) extra.leads = storedLeads;
    delete extra.alphaRead;
    delete extra.endingRead;
    if (ending?.note) extra.endingRead = ending.note;
    delete extra.gizmosRead;
    delete extra.gizmosSent;
    delete extra.mains;
    if (storedMains) extra.mains = storedMains;
    delete extra.simForms;
    if (storedSimForms) extra.simForms = storedSimForms;
    delete extra.proofFull;
    delete extra.proofParty;
    delete extra.proofGizmos;
    delete extra.proofFight;
    delete extra.proofFightLog;
    delete extra.fightStats;
    delete extra.fightLogNote;
    delete extra.proofFightLogs;
    delete extra.fightStatsByLog;
    delete extra.fightLogNotes;
    delete extra.fightLogs;               // read above: what it says is kept in fightStatsByLog and fightLogNotes
    delete extra.sharedRun;
    if (Object.hasOwn(extra, "fightShots")) {
      const shots = fightShots(extra.fightShots, record.kind);
      if (shots) extra.fightShots = shots;
      else delete extra.fightShots;
    }
    if (!extra.fightShots && keptFightShots) extra.fightShots = keptFightShots;
    if (Object.keys(proofFull).length) extra.proofFull = proofFull;
    if (proofParty) extra.proofParty = proofParty;
    if (proofGizmos?.length) extra.proofGizmos = proofGizmos;
    if (proofFight?.length) extra.proofFight = proofFight;
    if (proofFightLog) extra.proofFightLog = proofFightLog;
    if (storedFightStats) extra.fightStats = storedFightStats;
    if (fightLogNote) extra.fightLogNote = fightLogNote;
    if (proofFightLogs?.length) extra.proofFightLogs = proofFightLogs;
    if (fightStatsByLog) extra.fightStatsByLog = fightStatsByLog;
    if (fightLogNotes) extra.fightLogNotes = fightLogNotes;
    if (proofRecord) extra.proofRecord = proofRecord;
    record.extraJson = Object.keys(extra).length ? JSON.stringify(extra) : null;
  }
  if (parsed.battle && env.EVIDENCE) {
    battleKey = `evidence/${holder}/${submissionId}-battle.${EVIDENCE_TYPES[parsed.battle.type]}`;
    await env.EVIDENCE.put(battleKey, parsed.battle.stream(), { httpMetadata: { contentType: parsed.battle.type } });
  }
  if (parsed.evidence && env.EVIDENCE) {
    evidenceKey = `evidence/${holder}/${submissionId}.${EVIDENCE_TYPES[parsed.evidence.type]}`;
    await env.EVIDENCE.put(evidenceKey, parsed.evidence.stream(), {
      httpMetadata: { contentType: parsed.evidence.type },
    });
  }
  // aLogs 0.1.37 B19-B23 sent an Interlink run's start in local time read as UTC: stored at its true time by the zone
  // its sender's corrected runs carry (a re-send is judged against when the record first arrived)
  // new fight pictures are read anew; staff's word stands
  const before = existing?.uidCheck ?? null;
  const uidCheck = sentBy ? (before === "accepted" || (before && !fightsSent) ? before : "waiting") : (before === "differs" && !fightsSent ? before : null);
  const zone = record.playedAt != null && playedAtAffected(record.kind, record.clientVersion) ? await senderZone(env, sender) : null;
  const played = arrivalPlayedAt(record.kind, record.clientVersion, record.playedAt, Number(existing?.createdAt) || now, zone);
  // an Egg Heist match belongs to the season it was played in: aLogs up to 0.1.50 sends the one it last saw on Rank Info,
  // which can be an old one or none. Outside the known seasons the sent one stays; without a played time, only a missing
  // one is filled in, by when the match arrived (stored ones: migration 0061)
  if (record.kind === "eggheist_match") record.cycle = played.playedAt != null ? eggSeasonAt(played.playedAt) ?? record.cycle
    : record.cycle ?? eggSeasonAt(Number(existing?.createdAt) || now);
  // a run corrected by hand keeps its numbers, whatever an old copy of it says
  if (existing && correctedByClaude(existing.review)) Object.assign(record, { playersJson: existing.playersJson, teamDps: existing.teamDps, score: existing.score });
  // an Interlink run's cards take their own seat's Party CP (withSeatCp: the bot rule's "a card with CP is a person")
  if (record.kind === "interlink_run" && record.playersJson) {
    const players = parseJsonColumn(record.playersJson);
    const seated = withSeatCp(players, (parseJsonColumn(record.extraJson) || {}).lineup);
    if (seated !== players) record.playersJson = JSON.stringify(seated);
  }
  await env.DB.prepare(
    `INSERT INTO leaderboard_submissions (
      submission_id, discord_id, mode, kind, client_run_id, game_uid, cycle, boss_id, boss_name, boss_level,
      score, rank_tier, rank_subtier, rank_name, stars, clear_time_s, cleared, floors, team_dps, meter_dps, meter_damage, party_size,
      players_json, buffs_json, extra_json, evidence_key, client_version, played_at, created_at, updated_at, server,
      battle_evidence_key, difficulty, defeats, trial, played_at_sent, sent_by, uid_check, outcome
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(discord_id, kind, client_run_id) DO UPDATE SET
      game_uid = excluded.game_uid, cycle = excluded.cycle, boss_id = excluded.boss_id,
      boss_name = excluded.boss_name, boss_level = excluded.boss_level, score = excluded.score,
      rank_tier = excluded.rank_tier, rank_subtier = excluded.rank_subtier, rank_name = excluded.rank_name,
      stars = excluded.stars, clear_time_s = excluded.clear_time_s, cleared = excluded.cleared,
      floors = excluded.floors, team_dps = excluded.team_dps, meter_dps = excluded.meter_dps,
      meter_damage = excluded.meter_damage, party_size = excluded.party_size,
      players_json = excluded.players_json, buffs_json = excluded.buffs_json, extra_json = excluded.extra_json,
      evidence_key = excluded.evidence_key, client_version = excluded.client_version,
      played_at = excluded.played_at, played_at_sent = excluded.played_at_sent, updated_at = excluded.updated_at, server = excluded.server,
      battle_evidence_key = excluded.battle_evidence_key, difficulty = excluded.difficulty, defeats = excluded.defeats,
      trial = excluded.trial, sent_by = excluded.sent_by, uid_check = excluded.uid_check,
      outcome = CASE WHEN excluded.kind = 'sim_run' THEN excluded.outcome ELSE leaderboard_submissions.outcome END`,
  ).bind(
    submissionId, holder, record.mode, record.kind, record.clientRunId, record.gameUid, record.cycle,
    record.bossId, record.bossName, record.bossLevel, record.score, record.rankTier, record.rankSubtier, record.rankName, record.stars, record.clearTimeS,
    record.cleared, record.floors, record.teamDps, record.meterDps, record.meterDamage, record.partySize,
    record.playersJson, record.buffsJson, record.extraJson, evidenceKey, record.clientVersion,
    played.playedAt, now, now, record.server, battleKey, record.difficulty, record.defeats, record.trial, played.sentPlayedAt, sentBy, uidCheck, ending?.lost ? "invalid" : null,
  ).run();
  // the holder's own copy of a run that waited needs no picture
  if (!sentBy && UID_UNSEEN.has(existing?.uidCheck)) await showUidSeen(env, submissionId);
  const unseen = UID_UNSEEN.has(uidCheck);
  // a new run from or for a held account: hidden for good, before the checks below (a re-send keeps it: moderation_json)
  const heldHidden = existing ? false : await holdRun(env, submissionId, [holder, sender], now)
    .catch((error) => { console.error("Holding a run failed", error); return false; });
  // a new run whose Party screen shows another party: hidden (a re-send keeps what staff decided)
  const otherPartyHidden = existing ? false : await hideOtherParty(env, submissionId, holder, record)
    .catch((error) => { console.error("Party check failed", error); return false; });
  // a Holo-Battle Sim run that fails its checks: held for review (re-sends are checked too, so a held run can't be
  // swapped in under an accepted one's id)
  const checkHeld = record.kind === "sim_run"
    ? await checkSimRun(env, submissionId).catch((error) => { console.error("Sim run checks failed", error); return false; })
    : false;
  // its level record's verification ($.levels; after checkSimRun, which can rewrite the check)
  if (record.kind === "sim_run") await storeSimLevels(env, submissionId, record).catch((error) => { console.error("Sim level verification failed", error); });
  const copies = unseen ? null : await corroborateRun(env, submissionId).catch((error) => { console.error("Settling the run's copies failed", error); return null; });
  if (copies?.members.length >= 2) {
    const earlier = settleCompanions(env, copies.members).catch((error) => console.error("Crediting the party's earlier runs failed", error));
    if (env.waitUntil) env.waitUntil(earlier);
    else await earlier;
  }
  // a copy of a run staff hid is hidden too
  const moderatorHidden = await inheritModeration(env, submissionId).catch((error) => { console.error("Hiding a hidden run's copy failed", error); return false; });
  // runs its checks hold get a review thread on Discord, settled ones lose theirs
  if (record.kind === "sim_run") await reviewsInLine(env);
  // the review-only checks (Egg Heist's figures, a result read off the screen, the fight log): listed for staff,
  // nothing else changes
  await reviewOnlyCheck(env, submissionId, record, existing).catch((error) => { console.error("Review-only checks failed", error); });
  // a match compared with the others of its difficulty, and they with it
  if (record.kind === "eggheist_match" && record.difficulty) {
    const comparing = checkEggMatches(env, record.difficulty).catch((error) => { console.error("Comparing Egg Heist matches failed", error); });
    if (env.waitUntil) env.waitUntil(comparing);
    else await comparing;
  }
  try {
    await storeRunOutcome(env, submissionId);
  } catch (error) {
    console.error("Run outcomes need migration 0033", error);
  }
  // the free checks, and for runs that matter the AI reading (shadow mode), after the response when the platform allows
  if (record.kind === "interlink_run" && !unseen) {
    // ... and while today's cap has room, up to 2 of the oldest queued runs (so a raised cap or the daily reset
    // works through the queue by itself)
    // ... and the run's other copies again (an agreeing copy verifies them all)
    // ... and the boss's runs that stand differently with this one (checkOutliersAgain)
    const kept = new Map();
    const checking = checkRun(env, submissionId, { fresh: true, kept }).then(() => checkRunCopies(env, submissionId, kept))
      .then(() => checkOutliersAgain(env, submissionId, kept)).then(() => drainRunChecks(env, 2))
      .catch((error) => console.error("Run checks failed", error));
    if (env.waitUntil) env.waitUntil(checking);
    else await checking;
  }
  // the UID on its fight pictures
  if (fightsSent && uidCheck !== "accepted" && record.gameUid) {
    const seeing = readRunUid(env, submissionId).catch((error) => console.error("Reading a run's UID failed", error));
    if (env.waitUntil) env.waitUntil(seeing);
    else await seeing;
  }
  // this run's pictures (the newest one waiting)
  if (env.waitUntil && pictureModule(env)) env.waitUntil(readWaitingPictures(env, 1).catch((error) => console.error("Reading a run's pictures failed", error)));
  const pruning = pruneProofs(env, 4).catch((error) => console.error("Picture retention failed", error))
    .then(() => dropClips(env, "created_at < ? ORDER BY created_at LIMIT 12", now - CLIP.keepS)).catch((error) => console.error("Clip retention failed", error))
    .then(() => outings.prunePictures(env, 4)).catch((error) => console.error("Outing picture retention failed", error));
  if (env.waitUntil) env.waitUntil(pruning);
  else await pruning;
  // a lost run, or one held back or hidden, has no standing to tell; a failure here never fails the send (the record is stored)
  let standing = null;
  if (!ending?.lost && !unseen && !heldHidden && !otherPartyHidden && !checkHeld && !moderatorHidden && (existing?.status ?? "visible") === "visible") {
    try {
      standing = await submissionStanding(env, holder, submissionId, record, weeks);
    } catch (error) {
      console.error("Could not tell the send's standing", error);
    }
  }
  // a new run waits for its clip, which the app sends next (its standing above is the one it has then)
  if (!existing) await holdForClip(env, submissionId, record.kind, now).catch((error) => console.error("Holding a run for its clip failed", error));
  const link = await sentRunLink(request, env, submissionId);
  return json({
    ok: true,
    submissionId,
    updated: Boolean(existing),
    evidenceStored: Boolean(parsed.evidence && env.EVIDENCE),
    battleEvidenceStored: Boolean(parsed.battle && env.EVIDENCE),
    ...(otherPartyHidden ? { hidden: "party" } : checkHeld ? { hidden: "check" } : {}),
    ...(standing ? { standing } : {}),
    ...link,
  }, existing ? 200 : 201);
}

// The run's link in a send's answer, for an app that copies it for its player (?link=1; any other send pays nothing for
// it): { link } once the run opens for other people; { linkAfterClip: true } for one that only waits for its first
// clip, whose own answer then has the link; else nothing. A failure here never fails the send.
async function sentRunLink(request, env, submissionId) {
  if (new URL(request.url).searchParams.get("link") !== "1") return {};
  try {
    const link = await placementLinks.runLink(request, env, submissionId);
    if (link) return { link };
    const waits = await env.DB.prepare(
      "SELECT 1 AS waits FROM leaderboard_submissions WHERE submission_id = ? AND status = 'hidden' AND moderation_json IS NULL AND json_extract(extra_json, '$.autoHidden') = 'clip'",
    ).bind(submissionId).first();
    return waits ? { linkAfterClip: true } : {};
  } catch (error) {
    console.error("Could not give the run's link", error);
    return {};
  }
}

// What a send did to its sender's place on the board it belongs to (the answer's `standing`), once it is stored and
// settled: { best, position?, of?, counts? }. best: this run is the one the sender's row shows there now (their best);
// only then the row's place, as the boards page, a profile trophy and a placement link state it: position, of (their
// "players": what "#2 of 41" counts) and counts ("teams" or "players"). Null when it can't be told (no row for the
// sender, ...); the app shows "ranking updated" or just "run submitted" from it.
// - interlink_run: the week's Per Boss board of the run's boss on its first ladder, Score (the page opens on it): each
//   player's own best score there (withOwnBest), team rows (rankedLadder), every server, linked players, as
//   interlinkBoards ranks it. "This run" is the row's run or any copy of it (its run group: a team-mate's copy sent
//   first counts). One statement decides best (interlinkShownRun); only a best reads the week's board for the place.
// - sim_run: the season's board of the run's trial and difficulty; eggheist_match: the Matches board (best loot). Each
//   sender's best and its place as a profile states it (boardStandings): one statement, the place with it.
async function submissionStanding(env, discordId, submissionId, record, weeks) {
  if (record.kind === "interlink_run") {
    if (record.cycle == null || record.bossId == null) return null;
    const shown = await interlinkShownRun(env, discordId, submissionId, record);
    if (!shown) return null;
    if (!shown.best) return { best: false };
    const list = weeks || await interlinkCycles(env);
    const rows = (await interlinkBests(env, [record.cycle], list, null, false, record.bossId)).filter((row) => String(row.bossId) === String(record.bossId));
    const board = rankedLadder(rows.map((row) => withOwnBest(row, "score")), "score");
    const mine = board.find((row) => row.discordId === discordId);
    if (!mine) return null;
    // the board as read now has the last word (another send may have landed in between)
    if ((mine.figureGroup ?? mine.runGroup) !== shown.group) return { best: false };
    return { best: true, position: mine.rank, of: board.at(-1)?.team ?? 0, counts: "teams" };
  }
  if (record.kind === "sim_run" || record.kind === "eggheist_match") {
    const same = (a, b) => (a ?? null) === (b ?? null) || String(a) === String(b);
    const mine = (await boardStandings(env, discordId, record.kind)).find((entry) => record.kind === "eggheist_match"
      || (same(entry.cycle, record.cycle) && same(entry.trial, record.trial) && same(entry.difficulty, record.difficulty)));
    if (!mine) return null;
    if (mine.submissionId !== submissionId) return { best: false };
    return { best: true, position: mine.position, of: mine.players, counts: "players" };
  }
  return null;
}

// Which run the sender's row on an Interlink Per Boss board shows on the Score ladder, read for that one board and
// player only: interlinkBests' pick (most stars, then score, a run before a menu best, the first to get there) unless
// another of their runs has a higher score (withOwnBest), the first of those as interlinkBests' own bests order them.
// The copies are read for that week and boss only: every copy of a run is (runCopies). { best, group } (group: this
// send's run group), or null when this send isn't on the boards or the sender has no row there.
async function interlinkShownRun(env, discordId, submissionId, record) {
  const { results } = await env.DB.prepare(
    `SELECT me.status, me.grp, b.runGroup, b.score, b.standingPick, b.standingTop
     FROM (SELECT s.status, ${COPY_GROUP("s")} AS grp FROM leaderboard_submissions s WHERE s.submission_id = ?) me
     LEFT JOIN (
       SELECT ${COPY_GROUP("r")} AS runGroup, r.run_score AS score,
         ROW_NUMBER() OVER (ORDER BY COALESCE(r.stars, -1) DESC, COALESCE(r.run_score, -1) DESC,
           CASE WHEN r.kind = 'interlink_run' THEN 0 ELSE 1 END, r.run_first ASC, ${OWN_COPY_FIRST("r")}, r.created_at ASC) AS standingPick,
         ROW_NUMBER() OVER (ORDER BY (r.run_score IS NULL), r.run_score DESC, r.run_first ASC, ${OWN_COPY_FIRST("r")}, r.created_at ASC,
           r.submission_id ASC) AS standingTop
       FROM (SELECT c.*, ${RUN_SCORE("c")} AS run_score FROM ${CREDITED_COPIES(true)} c) r
       WHERE r.who = ? AND r.status = 'visible' AND r.kind IN ('interlink_run', 'interlink_best')
         AND (r.run_score IS NOT NULL OR r.stars IS NOT NULL) AND ${onBoards(false, "r")}
     ) b ON b.standingPick = 1 OR b.standingTop = 1`,
  ).bind(submissionId, record.cycle, record.bossId, discordId).all();
  const me = results?.[0];
  if (!me || me.status !== "visible") return null;
  const pick = results.find((row) => Number(row.standingPick) === 1);
  const top = results.find((row) => Number(row.standingTop) === 1);
  if (!top || top.score == null) return null;                     // no score: no row on the Score ladder
  const shown = pick && pick.score != null && Number(pick.score) >= Number(top.score) ? pick : top;
  return { best: shown.runGroup === me.grp, group: me.grp };
}


// ---------------------------------------------------------------- run checks (automatic; staff see possible cheats only)
// Every Interlink run is checked as it arrives, and the checks decide by themselves (src/run-checks.js has the rules):
// a run that hangs together passes with nobody looking; only a run that looks possibly cheated goes on the staff list
// (GET /api/admin/run-checks/staff). The tick ("verified") comes from two or more players' copies of the run agreeing,
// or, for a run no second copy confirms, from the second reading: Workers AI (env.AI) reads the run's whole screens
// again and they agree with what the app sent. Shadow mode: a check never holds an Interlink run off the boards.
const VERIFY_MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";
const VERIFY_PROMPTS = Object.freeze({
  // measured on five real runs (stars were missed beside their icon; the time is shown in seconds, "180s")
  result: "This is the end-of-run result screen of the game Aniimo (Holo-Battle Interlink). Read the run's total score, "
    + "the Challenge Rating number (the number next to the star icon), and the battle time as shown. Reply with only JSON, "
    + 'no other text: {"score": <integer>, "stars": <integer>, "time": "<as shown, e.g. 180s or 2:45>"}. Use null for '
    + "anything you cannot read clearly.",
  // a card's rows are always the same four, in order; a blank-looking row is 0 (read otherwise, the values shift)
  battle: "This is the Battle Data screen of the game Aniimo: up to four player cards side by side. Each card has exactly "
    + "four rows in this order: Average DPS, BREAK, Damage Taken, Healing; a row may show 0. For each card, left to right, "
    + "read the player's name and those four numbers. Reply with only JSON, no other text: {\"cards\": [{\"name\": "
    + '"<text>", "avgDps": <integer>, "break": <integer>, "taken": <integer>, "heal": <integer>}]}. Use null for anything '
    + "you cannot read clearly.",
});
const VERIFY_FIELDS = Object.freeze({ result: ["score", "stars", "time"], battle: ["cards"] });

function firstJson(text) {
  const start = String(text || "").indexOf("{");
  const end = String(text || "").lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(String(text).slice(start, end + 1));
  } catch {
    return null;
  }
}

const readNumber = (value) => {
  const number = Number(String(value ?? "").replace(/[^\d.]/gu, ""));
  return value === null || value === undefined || value === "" || !Number.isFinite(number) ? null : Math.round(number);
};
// "2:45", "1:02:03", or seconds as the screen shows them ("180s", 180)
const readSeconds = (value) => {
  const seconds = String(value ?? "").trim().match(/^(\d+)\s*s?$/iu);
  if (seconds) return Number(seconds[1]);
  const match = String(value ?? "").match(/(\d+):(\d{1,2})(?::(\d{1,2}))?/u);
  if (!match) return null;
  return match[3] !== undefined ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) : Number(match[1]) * 60 + Number(match[2]);
};

// The model is asked the way it was from the start (prompt, and the picture as an array of bytes, an input its docs now
// call deprecated); when that gives nothing usable, once more in the chat form its docs show (messages, the picture as
// a data URL). From 13 Nov every reading came back empty with no error, and nothing on the site's side had changed
// (the same JPEG pictures, the same prompts): the second form is a guess at the cause, and each reading records which
// form answered (via) and, when neither did, why.
const PICTURE_TYPES = Object.freeze({ jpg: "image/jpeg", png: "image/png", webp: "image/webp" });
function base64(bytes) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
function modelInput(form, prompt, bytes, type) {
  if (form === "prompt") return { prompt, image: [...bytes], max_tokens: 400 };
  return { messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: `data:${type};base64,${base64(bytes)}` } }] }], max_tokens: 400 };
}
// What one answer gives: { value } (the JSON with at least one of the asked fields) or { why, answer? } - answer is the
// start of the model's text (at most 300 characters) when it had no usable JSON
function modelAnswer(out, fields) {
  const raw = typeof out === "string" ? out : out?.response ?? out?.result?.response ?? null;
  const has = (value) => Boolean(value) && typeof value === "object" && fields.some((field) => Object.hasOwn(value, field));
  if (raw && typeof raw === "object") return has(raw) ? { value: raw } : { why: "the JSON had none of the asked fields", answer: JSON.stringify(raw).slice(0, 300) };
  const text = String(raw ?? "").trim();
  if (!text) return { why: "the model's answer was empty" };
  const value = firstJson(text);
  if (!value) return { why: "no JSON in the answer", answer: text.slice(0, 300) };
  if (!has(value)) return { why: "the JSON had none of the asked fields", answer: text.slice(0, 300) };
  return { value };
}
async function askModel(env, form, prompt, bytes, type, fields) {
  try {
    return modelAnswer(await env.AI.run(VERIFY_MODEL, modelInput(form, prompt, bytes, type)), fields);
  } catch (error) {
    return { why: `the model answered with an error: ${String(error?.message || error).slice(0, 200)}` };
  }
}
// One screen read: { value, via } or { value: null, why, answer?, messages: { why, answer? } }
async function readScreen(env, key, screen) {
  const object = key ? await env.EVIDENCE.get(key) : null;
  if (!object) return { value: null, why: "no picture stored under its key" };
  const bytes = new Uint8Array(await new Response(object.body).arrayBuffer());
  if (!bytes.length) return { value: null, why: "the stored picture is empty" };
  const type = object.httpMetadata?.contentType || PICTURE_TYPES[String(key).split(".").pop()] || "image/jpeg";
  const first = await askModel(env, "prompt", VERIFY_PROMPTS[screen], bytes, type, VERIFY_FIELDS[screen]);
  if (first.value) return { value: first.value, via: "prompt" };
  const second = await askModel(env, "messages", VERIFY_PROMPTS[screen], bytes, type, VERIFY_FIELDS[screen]);
  if (second.value) return { value: second.value, via: "messages", prompt: first.why };
  const part = ({ why, answer }) => ({ why, ...(answer ? { answer } : {}) });
  return { value: null, ...part(first), messages: part(second) };
}
// A reading of a run's pictures as stored in its check: { result, battle?, at, via?, why? } (why: per screen not read)
async function readRun(env, full, { battle = true } = {}) {
  const result = await readScreen(env, full.evidence, "result");
  const cards = battle && full.battle ? await readScreen(env, full.battle, "battle") : null;
  const why = {};
  for (const [name, read] of [["result", result], ["battle", cards]]) {
    if (read && !read.value) why[name] = (({ value: _value, ...rest }) => rest)(read);
  }
  const via = [...new Set([result.via, cards?.via].filter(Boolean))];
  return { result: result.value ?? null, ...(battle ? { battle: cards?.value ?? null } : {}), at: Math.floor(Date.now() / 1000),
    ...(via.length ? { via: via.join(", ") } : {}), ...(Object.keys(why).length ? { why } : {}) };
}

// What a reading found against what the app sent: { checked, differences: [{ field, sent, read }] }.
// A value the reading couldn't make out isn't a difference; Battle Data cards are matched by name, else by order.
function compareReading(row, result, battle) {
  const differences = [];
  let checked = 0;
  const same = (field, sent, read, tolerance = 0) => {
    if (read === null || read === undefined || sent === null || sent === undefined) return;
    checked += 1;
    if (Math.abs(Number(sent) - Number(read)) > tolerance) differences.push({ field, sent, read });
  };
  if (result) {
    same("score", row.score, readNumber(result.score));
    same("stars", row.stars, readNumber(result.stars));
    if (row.cleared === 1) same("time", row.clearTimeS, readSeconds(result.time), 1);
  }
  const players = parseJsonColumn(row.playersJson) || [];
  const cards = Array.isArray(battle?.cards) ? battle.cards : [];
  const key = (name) => String(name || "").toLocaleLowerCase().replace(/\s+/gu, "");
  // a card read as shifted (BREAK missing but Healing there: a 0 row skipped, as the old OCR did) isn't compared
  const suspect = [];
  players.forEach((player, index) => {
    // by name when the reading has the player's name, else by position (it sometimes returns the card's title)
    const card = cards.find((item) => key(item?.name) && key(item.name) === key(player.name)) || cards[index];
    if (!card) return;
    const label = player.name || `card ${index + 1}`;
    if (readNumber(card.break) === null && readNumber(card.heal) !== null) {
      suspect.push(label);
      return;
    }
    same(`${label} Avg DPS`, player.avgDps, readNumber(card.avgDps));
    same(`${label} BREAK`, player.breakValue, readNumber(card.break));
    same(`${label} Damage Taken`, player.damageTaken, readNumber(card.taken));
    same(`${label} Healing`, player.heal, readNumber(card.heal));
  });
  return { checked, differences, ...(suspect.length ? { suspect } : {}) };
}

// The free checks (no AI) on every Interlink run, in three kinds (the owner, 21 Nov: staff look only at possible cheats):
// - flags: a value the game's rules make impossible - more stars than the boss gives ("stars above the cap"). Staff list.
// - misread: numbers that don't hang together in a way a misread explains. No tick, no mark, no staff; counted for the
//   app's reader (POST /api/admin/run-checks/recheck):
//   - stars track score: each star is worth about 1,000, so stars = min(floor(score / 1000), the slot's cap), give or
//     take one (36,230 with 6 stars fails);
//   - the players' Avg DPS add up to about the team DPS (within 35%);
//   - no player's Avg DPS is above the whole team's;
//   - "cleared" only with the slot's full kill stars.
// - notes: kept for staff, never a reason for anything - the players' Avg DPS against the meter's DPS (aLogs' own
//   estimate, often far off), and the star cap aLogs read from the game against the rules' (else the game changed).
// The run's own cap, when sent, is the one the stars and the clear are judged by.
const RUN_CHECK_TOLERANCE = 0.35;
function freeRunChecks(row, cycle) {
  const flags = [];
  const misread = [];
  const notes = [];
  const slot = cycle ? cycle.bosses.findIndex((boss) => String(boss.id) === String(row.bossId)) : -1;
  const sent = sentStarCap(row.extraJson);
  const { cap, clear, ruleCap } = runStarRule(row.cycle, slot, sent);
  // the game's cap for this boss isn't what the site's rules say: the game changed (INTERLINK_RULES needs updating)
  if (sent != null && slot >= 0 && sent !== ruleCap) {
    notes.push({ rule: "star cap matches the rules", sent, expected: ruleCap });
    console.warn(`Interlink star cap: week ${row.cycle} boss ${row.bossId} sent ${sent}, the rules say ${ruleCap}`);
  }
  if (row.stars != null && Number(row.stars) > cap) flags.push({ rule: "stars above the cap", sent: row.stars, expected: cap });
  if (row.score != null && row.stars != null) {
    const expected = Math.min(Math.floor(Number(row.score) / 1000), cap);
    if (Math.abs(Number(row.stars) - expected) > 1) misread.push({ rule: "stars track score", sent: row.stars, expected });
  }
  const players = (parseJsonColumn(row.playersJson) || []).filter((player) => Number.isFinite(Number(player?.avgDps)) && player.avgDps !== null);
  const sum = players.reduce((total, player) => total + Number(player.avgDps), 0);
  const near = (a, b) => Math.abs(a - b) <= RUN_CHECK_TOLERANCE * Math.max(a, b);
  if (players.length && Number(row.teamDps) > 0 && !near(sum, Number(row.teamDps))) {
    misread.push({ rule: "Avg DPS add up to team DPS", sent: row.teamDps, expected: sum });
  }
  if (players.length && Number(row.meterDps) > 0 && !near(sum, Number(row.meterDps))) {
    notes.push({ rule: "Avg DPS add up to the meter's DPS", sent: row.meterDps, expected: sum });
  }
  const team = Number(row.teamDps) || 0;
  for (const player of players) {
    const dps = Number(player.avgDps);
    if (team > 0 && dps > team * 1.1) misread.push({ rule: "Avg DPS plausible", player: player.name || null, sent: dps, teamDps: team });
  }
  if (row.cleared === 1 && row.stars != null && Number(row.stars) < clear) misread.push({ rule: "cleared needs full stars", sent: row.stars, expected: clear });
  return { flags, misread, notes, cap };
}

// Holo-Battle Sim runs get their own free checks as they arrive: the numbers aLogs read off the Victory screen (the
// time, and Data Collection's coins and gizmo row, extra.setup) must be a full run's. The app's word is all the server
// has, so nothing here is refused outright: a run that fails is stored, listed for review (verify_state "mismatch",
// rules.sim), and - when held - hidden until staff confirm it (POST /api/admin/run-checks/<id>), so a false alarm
// costs an honest player a delay, never the run. Only a Victory with its time is checked, and only what the app read
// (a part it couldn't read says nothing).
// - "clear time": under the floor for its difficulty. Held.
// - "coins": fewer than a full run's.
// - "gizmos": a gizmo row read with fewer gizmos in all than a full run's.
//   Either alone is listed for review and stays on the boards (one misread number); both together are a run that
//   collected next to nothing: held.
// The limits aren't in this repository (it is public): they come from the SIM_CHECK_LIMITS secret, JSON
// {"minTimeS": {"<difficulty>": seconds, ...}, "minCoins": n, "minGizmos": n}. Any part can be left out (that rule is
// then off); without the secret, or with one that doesn't parse, no Sim run is checked and nothing already held changes.
export function simCheckLimits(env) {
  let sent;
  try {
    sent = JSON.parse(env?.SIM_CHECK_LIMITS || "null");
  } catch {
    return null;
  }
  if (!sent || typeof sent !== "object" || Array.isArray(sent)) return null;
  const whole = (value) => (Number.isInteger(value) && value > 0 && value <= 1e9 ? value : null);
  const times = sent.minTimeS && typeof sent.minTimeS === "object" && !Array.isArray(sent.minTimeS) ? sent.minTimeS : {};
  const minTimeS = Object.fromEntries(Object.entries(times).filter(([, value]) => whole(value) !== null));
  const limits = { minTimeS, minCoins: whole(sent.minCoins), minGizmos: whole(sent.minGizmos) };
  return Object.keys(minTimeS).length || limits.minCoins || limits.minGizmos ? limits : null;
}
export function simRunChecks(row, limits) {
  const flags = [];
  const time = Number(row.clearTimeS);
  if (!limits || row.cleared !== 1 || row.clearTimeS == null || !Number.isFinite(time)) return flags;
  // no difficulty sent, or one without a floor: the lowest floor
  const floors = Object.values(limits.minTimeS);
  const floor = limits.minTimeS[row.difficulty] ?? (floors.length ? Math.min(...floors) : null);
  if (floor !== null && time < floor) flags.push({ rule: "clear time possible for the difficulty", sent: time, expected: floor, hold: true });
  const setup = (parseJsonColumn(row.extraJson) || {}).setup;
  if (setup && typeof setup === "object" && !Array.isArray(setup)) {
    if (limits.minCoins && Number.isInteger(setup.coins) && setup.coins >= 0 && setup.coins < limits.minCoins) {
      flags.push({ rule: "coins of a full run", sent: setup.coins, expected: limits.minCoins });
    }
    const rows = Array.isArray(setup.gizmos) ? setup.gizmos.filter((item) => item && typeof item === "object" && item.series) : [];
    // a series whose count wasn't read has at least one gizmo
    const gizmos = rows.reduce((total, item) => total + (Number.isInteger(item.count) && item.count > 0 ? item.count : 1), 0);
    if (limits.minGizmos && rows.length && gizmos < limits.minGizmos) flags.push({ rule: "gizmos of a full run", sent: gizmos, expected: limits.minGizmos });
  }
  return flags;
}
export function simRunHeld(flags) {
  return flags.some((flag) => flag.hold) || flags.filter((flag) => !flag.hold).length >= 2;
}

// Runs the Sim checks on a stored run (new or re-sent) and returns whether they hold it off the boards. A re-send
// with the same flags as before changes nothing (whatever staff decided since stands), and a rejected run stays
// rejected. One whose flags changed is judged again: held, listed, or cleared (and shown again if only a check hid it).
const HELD_BY_CHECK = "UPDATE leaderboard_submissions SET status = 'hidden', extra_json = json_set(COALESCE(extra_json, '{}'), '$.autoHidden', 'check') WHERE submission_id = ?";
// (a held run stays hidden whatever the checks find)
const FREED_BY_CHECK = `UPDATE leaderboard_submissions SET status = 'visible', extra_json = json_remove(COALESCE(extra_json, '{}'), '$.autoHidden')
  WHERE submission_id = ? AND COALESCE(json_extract(moderation_json, '$.reason'), 'cheated') IN ('cheated', 'invalid')`;
async function reviewsInLine(env) {
  const syncing = syncReviews(env, RUN_PLAYER_NAME).catch((error) => console.error("Review threads failed", error));
  if (env.waitUntil) env.waitUntil(syncing);
  else await syncing;
}
// A decision made on Discord on a held Sim run (src/review-post.js: the votes', or the owner's), recorded and applied as
// one made on the site (reviewRunCheck); one made there meanwhile stands. record: { by: "votes", up, down } or { by: ID }.
async function decideOnDiscord(env, submissionId, decision, record) {
  const row = await env.DB.prepare("SELECT verify_json AS verifyJson FROM leaderboard_submissions WHERE submission_id = ? AND kind = 'sim_run' AND verify_state = 'mismatch'")
    .bind(submissionId).first();
  const check = parseJsonColumn(row?.verifyJson);
  if (!check?.rules?.sim || check.review) return false;
  check.review = { ...record, decision, at: Math.floor(Date.now() / 1000) };
  if (decision === "rejected") check.held = true;
  const settled = await env.DB.prepare("UPDATE leaderboard_submissions SET verify_state = ?, verify_json = ? WHERE submission_id = ? AND verify_state = 'mismatch'")
    .bind(decision, JSON.stringify(check), submissionId).run();
  if (!Number(settled.meta?.changes)) return false;
  await env.DB.prepare(decision === "confirmed" ? FREED_BY_CHECK : HELD_BY_CHECK).bind(submissionId).run();
  return true;
}
// The limits can change while runs wait for a decision: each held run is judged again by today's limits, and one they no
// longer flag goes on the boards (its Discord thread goes with syncReviews). Never a run staff or the votes decided, one
// staff hid, or a held account's; nothing without limits.
async function recheckHeldSimRuns(env) {
  if (!simCheckLimits(env)) return;
  const { results } = await env.DB.prepare(`SELECT s.submission_id AS id, s.verify_json AS verifyJson FROM leaderboard_submissions s
    WHERE ${WAITING} AND json_extract(s.extra_json, '$.autoHidden') = 'check' ORDER BY s.created_at DESC LIMIT 50`).all();
  for (const run of results || []) {
    await checkSimRun(env, run.id);
    // checkSimRun writes the check anew: what else is kept in it stays
    const { levels, reviewOnly } = parseJsonColumn(run.verifyJson) || {};
    const kept = JSON.stringify({ ...(levels ? { levels } : {}), ...(reviewOnly ? { reviewOnly } : {}) });
    if (kept === "{}") continue;
    await env.DB.prepare("UPDATE leaderboard_submissions SET verify_json = json_patch(COALESCE(CASE WHEN json_valid(verify_json) THEN verify_json END, '{}'), json(?)) WHERE submission_id = ?")
      .bind(kept, run.id).run();
  }
}
// New limits arrive with a deploy, and a deploy starts new instances: the first request each one answers looks at the
// held runs again and brings the Discord threads in line, after its answer is sent.
let heldRunsCheckedWith = null;
function recheckAfterDeploy(env) {
  const limits = env.SIM_CHECK_LIMITS || "";
  if (!limits || !env.waitUntil || heldRunsCheckedWith === limits) return;
  heldRunsCheckedWith = limits;
  env.waitUntil(recheckHeldSimRuns(env).then(() => syncReviews(env, RUN_PLAYER_NAME)).catch((error) => console.error("Checking the held runs again failed", error)));
}
async function checkSimRun(env, submissionId) {
  const row = await env.DB.prepare(
    `SELECT kind, status, cleared, clear_time_s AS clearTimeS, difficulty, extra_json AS extraJson, verify_state AS verifyState,
       verify_json AS verifyJson FROM leaderboard_submissions WHERE submission_id = ?`,
  ).bind(submissionId).first();
  if (!row || row.kind !== "sim_run") return false;
  const limits = simCheckLimits(env);
  const flags = simRunChecks(row, limits);
  const before = parseJsonColumn(row.verifyJson) || {};
  const was = before.rules?.sim ? before : null;
  const hiddenByCheck = Boolean(was?.held) && row.status === "hidden";
  if (!limits) console.warn("Sim run checks are off: SIM_CHECK_LIMITS isn't set or doesn't parse");
  if (!limits || row.verifyState === "rejected" || (was && JSON.stringify(was.rules.flags || []) === JSON.stringify(flags))) {
    // a re-send replaced extra_json: the reason it's hidden goes back on
    if (hiddenByCheck) await env.DB.prepare(HELD_BY_CHECK).bind(submissionId).run();
    return hiddenByCheck;
  }
  if (!flags.length) {
    if (!was) return false;
    await env.DB.prepare("UPDATE leaderboard_submissions SET verify_state = NULL, verify_json = NULL, verify_at = ? WHERE submission_id = ?")
      .bind(Math.floor(Date.now() / 1000), submissionId).run();
    if (hiddenByCheck) await env.DB.prepare(FREED_BY_CHECK).bind(submissionId).run();
    return false;
  }
  const held = simRunHeld(flags);
  await saveRunCheck(env, submissionId, "mismatch", { rules: { sim: true, flags }, held });
  if (held) await env.DB.prepare(HELD_BY_CHECK).bind(submissionId).run();
  else if (hiddenByCheck) await env.DB.prepare(FREED_BY_CHECK).bind(submissionId).run();
  return held;
}

// A Sim win's level verification (sim-levels.js), stored in the check's JSON as $.levels on every send of the record,
// next to what checkSimRun keeps there; verify_state, the boards and the badge never see it. "skip" and "jump" also
// become review-only flags (reviewOnlyCheck). One log line a stored run.
async function storeSimLevels(env, submissionId, record) {
  const levels = simLevels((parseJsonColumn(record.extraJson) || {}).stages, record.clearTimeS);
  console.log(simLevelsLogLine(levels));
  await env.DB.prepare(
    `UPDATE leaderboard_submissions SET verify_json = json_set(COALESCE(CASE WHEN json_valid(verify_json) THEN verify_json END, '{}'), '$.levels', json(?))
     WHERE submission_id = ? AND kind = 'sim_run'`,
  ).bind(JSON.stringify(levels), submissionId).run();
  return levels;
}

// The second reading is for runs that matter and that no second copy confirms: a new personal best for that player,
// boss and week (a Season Ladder total only changes through those), a run in the top VERIFY_TOP_RANK (default 25) of
// its boss board, a run sent without its score - or copies of one run that disagree (interlinkVerdict).
async function runMatters(env, row, submissionId) {
  if (row.score == null) return "no score sent";              // the reading supplies it (checkRun)
  const best = await env.DB.prepare(
    `SELECT MAX(score) AS best FROM leaderboard_submissions
     WHERE discord_id = ? AND cycle = ? AND boss_id = ? AND kind IN ('interlink_run', 'interlink_best') AND ${MENU_COUNTS("leaderboard_submissions")} AND submission_id != ?`,
  ).bind(row.discordId, row.cycle, row.bossId, submissionId).first();
  if (best?.best == null || Number(row.score) > Number(best.best)) return "personal best";
  const above = await env.DB.prepare(
    `SELECT COUNT(*) AS players FROM (SELECT discord_id, MAX(score) AS best FROM leaderboard_submissions
       WHERE status = 'visible' AND COALESCE(outcome, '') <> 'invalid' AND cycle = ? AND boss_id = ? AND kind IN ('interlink_run', 'interlink_best')
         AND ${MENU_COUNTS("leaderboard_submissions")} GROUP BY discord_id)
     WHERE best > ?`,
  ).bind(row.cycle, row.bossId, row.score).first();
  const top = Math.max(0, Number.parseInt(env.VERIFY_TOP_RANK || "25", 10) || 0);
  return Number(above?.players || 0) < top ? "top of its board" : null;
}

// At most VERIFY_DAILY_LIMIT readings a UTC day (default 500, the owner's cap: two screens a run is about 80
// neurons, so at most ~40,000 neurons a day, ~$0.33 above Workers AI's free 10,000), counted from the readings made
// today (each reading of a run counts, and so did the second readings stored on 21 Nov; re-checking a run doesn't).
async function aiReadingsLeft(env) {
  const limit = Math.max(0, Number.parseInt(env.VERIFY_DAILY_LIMIT || "500", 10) || 0);
  const day = Math.floor(Date.now() / 86400000) * 86400;
  const row = await env.DB.prepare(
    `SELECT COALESCE(SUM(COALESCE(json_extract(verify_json, '$.reading.at'), 0) >= ?1), 0)
       + COALESCE(SUM(COALESCE(json_extract(verify_json, '$.reading2.at'), 0) >= ?1), 0) AS used
     FROM leaderboard_submissions WHERE verify_at >= ?1`,
  ).bind(day).first();
  return limit - Number(row?.used || 0);
}

const RUN_CHECK_COLUMNS = `SELECT discord_id AS discordId, kind, cycle, boss_id AS bossId, score, stars, cleared,
  clear_time_s AS clearTimeS, team_dps AS teamDps, meter_dps AS meterDps, players_json AS playersJson, extra_json AS extraJson,
  client_version AS version, verify_state AS verifyState, verify_json AS verifyJson, boss_name AS bossName,
  battle_evidence_key AS battleKey, proof_pruned_at AS prunedAt FROM leaderboard_submissions WHERE submission_id = ?`;
// Writes a run's check. The review-only checks' part ($.reviewOnly, reviewOnlyCheck) is kept as it is.
const saveRunCheck = (env, submissionId, state, detail) => {
  const text = JSON.stringify(detail);
  return env.DB.prepare(
    `UPDATE leaderboard_submissions SET verify_state = ?, verify_at = ?, verify_json = CASE
       WHEN json_valid(verify_json) AND json_extract(verify_json, '$.reviewOnly') IS NOT NULL
         THEN json_set(?, '$.reviewOnly', json(json_extract(verify_json, '$.reviewOnly'))) ELSE ? END
     WHERE submission_id = ?`,
  ).bind(state, Math.floor(Date.now() / 1000), text, text, submissionId).run();
};

// The run's copies (the rows linked as one shared run by corroborateRun, extra.sharedRun): this one first.
async function runCopyRows(env, submissionId, row) {
  const me = { id: submissionId, sender: row.discordId, score: row.score, stars: row.stars, clearTimeS: row.clearTimeS, players: parseJsonColumn(row.playersJson) || [] };
  const shared = (parseJsonColumn(row.extraJson) || {}).sharedRun;
  if (typeof shared !== "string") return { me, copies: [me] };
  const { results } = await env.DB.prepare(
    `SELECT submission_id AS id, discord_id AS sender, score, stars, clear_time_s AS clearTimeS, players_json AS playersJson
     FROM leaderboard_submissions WHERE kind = 'interlink_run' AND submission_id <> ? AND json_extract(extra_json, '$.sharedRun') = ?
     ORDER BY created_at LIMIT 12`,
  ).bind(submissionId, shared).all();
  return { me, copies: [me, ...(results || []).map(({ playersJson, ...copy }) => ({ ...copy, players: parseJsonColumn(playersJson) || [] }))] };
}

// What the players of one fight reached, over all its weeks (run-checks.js bossRecords), for comparing a run with the best of
// them: { runs: Map(id -> { state, listed, settled, counts, players }), records }. The fight is the boss with its second boss
// of that week: a pair is compared with the same pair only, for two bosses at once give other numbers than one of them. kept:
// a Map for one piece of work that checks several runs, so each fight is read once.
const decidedOnDps = (check) => Boolean(check?.reviewOnly?.decision) && (check.reviewOnly.flags || []).some((flag) => RETIRED_RULES.includes(flag.rule));
// once a run's pictures are deleted there is nothing staff could look at
const picturesGone = (row) => Boolean(row.prunedAt) && !row.battleKey;
async function bossField(env, { bossId, cycle }, { cycles = null, kept = null } = {}) {
  const id = String(bossId);
  const list = cycles || await interlinkCycles(env);
  const fightOf = (week) => { const boss = week?.bosses.find((one) => String(one.id) === id); return boss ? `${id}+${boss.second?.id ?? ""}` : null; };
  const key = fightOf(interlinkCycle(list, cycle));
  if (!key) return null;
  if (kept?.has(key)) return kept.get(key);
  const weeks = list.filter((week) => fightOf(week) === key).map((week) => week.id);
  const { results } = await env.DB.prepare(
    `SELECT submission_id AS id, cycle, status, outcome, game_uid AS gameUid, verify_state AS state, players_json AS playersJson,
       battle_evidence_key AS battleKey, proof_pruned_at AS prunedAt, json_extract(extra_json, '$.lineup') AS lineupJson, json_extract(extra_json, '$.mains') AS mainsJson, CASE WHEN json_valid(verify_json) THEN json_extract(verify_json, '$.reviewOnly') END AS reviewJson,
       CASE WHEN json_valid(verify_json) THEN json_extract(verify_json, '$.outlier[0]') IS NOT NULL ELSE 0 END AS listed
     FROM leaderboard_submissions WHERE mode = 'interlink' AND kind = 'interlink_run' AND status IN ('visible', 'hidden')
       AND cycle IN (SELECT value FROM json_each(?)) AND boss_id = ?`,
  ).bind(JSON.stringify(weeks), id).all();
  const runs = new Map((results || []).map((row) => {
    const reviewOnly = parseJsonColumn(row.reviewJson);
    const all = parseJsonColumn(row.playersJson) || [];
    const lineup = parseJsonColumn(row.lineupJson) || [];
    const { cards } = interlinkCards({ players: all, lineup }, slotIsBot);
    // what the week's arena effect gave a player alone comes off first (arena-effects.js), by their card and main Aniimo
    const effect = INTERLINK_WEEK_BUFFS[row.cycle]?.[interlinkCycle(list, row.cycle)?.bosses.findIndex((one) => String(one.id) === id)]?.effect?.name;
    const mains = new Map(mainCards(all, parseJsonColumn(row.mainsJson)).map((item) => [item.card, item.name]));
    const mainOf = (player, card) => mains.get(card - 1) || (player.name && lineup.find((entry) => entry?.name === player.name)?.aniimo) || null;
    return [row.id, {
      id: row.id, state: row.state ?? null, listed: Boolean(row.listed),
      settled: row.state === "confirmed" || row.state === "rejected" || decidedOnDps({ reviewOnly }) || picturesGone(row),
      counts: row.status === "visible" && row.outcome !== "invalid" && row.state !== "rejected" && reviewOnly?.decision?.decision !== "rejected",
      players: cards.filter((item) => item.avgDps > 0).map(({ card, player, avgDps }) => ({ card, sent: avgDps, ...withoutArena(player, effect, mainOf(player, card)),
        uid: player.uid || (player.self === true && row.gameUid) || null, name: player.name ? player.skel || nameSkeleton(player.name) : null })),
    }];
  }));
  const field = { runs, records: bossRecords([...runs.values()]) };
  kept?.set(key, field);
  return field;
}
// A run comes in: the fight's other runs that now stand differently (others reached what one was listed for, or there are
// players to compare with at last) are checked again, and the listed ones' numbers brought up to date. A tick stays.
async function checkOutliersAgain(env, submissionId, kept) {
  const rule = interlinkCheckLimits(env)?.outlier;
  const row = rule && await env.DB.prepare("SELECT boss_id AS bossId, cycle FROM leaderboard_submissions WHERE submission_id = ?").bind(submissionId).first();
  const field = row?.bossId ? await bossField(env, row, { kept }) : null;
  const again = [...(field?.runs.values() || [])].filter((run) => run.id !== submissionId && (run.listed
    || (!run.settled && run.state !== "mismatch" && run.state !== "match" && outliersOf(run.players, field.records, rule).length > 0)));
  for (const { id } of again.slice(0, 20)) await checkRun(env, id, { kept });
}

// Checks one stored Interlink run and saves the outcome (interlinkVerdict). A run a staff member decided is left alone.
// fresh: a new or re-sent run (readings made before are of other pictures). ai: read now while today's cap has room,
// else queue the run ("pending" until it is read). dryRun: nothing is read or written. force: read its pictures again
// (POST /api/admin/run-checks/<id>/read; a staff decision still stands). kept: see bossField. Returns what happened, counts-friendly:
// { outcome, state, changed, misread: [rule], version, staff: [reason] } - or null for a run that isn't an Interlink run.
async function checkRun(env, submissionId, { fresh = false, ai = true, dryRun = false, force = false, cycles = null, retryUnreadable = false, kept = null } = {}) {
  const row = await env.DB.prepare(RUN_CHECK_COLUMNS).bind(submissionId).first();
  if (!row || row.kind !== "interlink_run") return null;
  const before = parseJsonColumn(row.verifyJson) || {};
  const decided = row.verifyState === "confirmed" || row.verifyState === "rejected" || Boolean(before.review);
  if (decided && !force) return { outcome: "staff decided (left alone)", state: row.verifyState, changed: false, misread: [], version: row.version, staff: [] };
  const { flags, misread, notes, cap } = freeRunChecks(row, interlinkCycle(cycles || await interlinkCycles(env), row.cycle));
  // far above what the best of the others reach in the same fight: staff look first. The rest of its check goes on as for any
  // run, so it has its tick at once when it is no outlier any more. A stored run keeps the tick it has.
  const rule = decided || decidedOnDps(before) || picturesGone(row) || (!fresh && row.verifyState === "match") ? null : interlinkCheckLimits(env)?.outlier;
  const list = cycles || await interlinkCycles(env);
  const field = rule && row.bossId ? await bossField(env, row, { cycles: list, kept }) : null;
  const outlier = outliersOf(field?.runs.get(submissionId)?.players || [], field?.records, rule).map((flag) => ({ ...flag, boss: interlinkBossName(list, row.bossId, row.bossName, row.cycle) }));
  if (outlier.length) {
    const { meterFarOff, meter, sum } = interlinkCards({ players: parseJsonColumn(row.playersJson) || [], meterDps: row.meterDps });
    if (meterFarOff) for (const flag of outlier) Object.assign(flag, { meterDps: meter, cardsSum: sum });
  }
  const { me, copies } = await runCopyRows(env, submissionId, row);
  const agreement = copyAgreement(me, copies);
  const full = (parseJsonColumn(row.extraJson) || {}).proofFull || {};
  const readable = Boolean(full.evidence) && (dryRun || Boolean(env.AI && env.EVIDENCE));
  const earlier = !fresh && !force;
  let reading = earlier ? before.reading || null : null;
  // a reading that read nothing, set aside to be read again (POST /api/admin/run-checks/recheck {retryUnreadable})
  if (retryUnreadable && reading && !compareReading(row, reading.result, reading.battle).checked) reading = null;
  let readings = earlier ? Number(before.readings) || (reading ? 1 : 0) : 0;
  let reason = force ? "read on request" : agreement.contradicted ? "copies disagree" : earlier ? before.reason || null : null;
  let asked = Boolean(reason);
  const compared = () => (reading ? compareReading(row, reading.result, reading.battle) : null);
  // what the picture shows against what was sent (readingAgainst: only a plausible reading showing less counts)
  const shown = () => ({ score: readNumber(reading?.result?.score), stars: readNumber(reading?.result?.stars) });
  const judge = () => interlinkVerdict({ flags, misread, agreement, reading: compared(), read: shown(), sent: { score: row.score, stars: row.stars }, cap,
    wanted: Boolean(reason) || !asked, readable });
  let verdict = judge();
  let needs = null;
  for (let step = 0; step < 3; step += 1) {
    if (verdict.needs === "reading" && !asked) {
      asked = true;
      reason = await runMatters(env, row, submissionId);
      verdict = judge();
    }
    needs = verdict.needs || (force && !reading && readable ? "reading" : null);
    if (!needs || dryRun) break;
    if (!ai || await aiReadingsLeft(env) <= 0) {
      // over today's cap: queued ("pending", still ranked); read when there's room - after the 00:00 UTC reset or a
      // higher VERIFY_DAILY_LIMIT, by the next runs that come in or an administrator's drain
      const queued = { rules: { flags, misread, notes }, ...(agreement.senders > 1 ? { copies: { senders: agreement.senders, agreeing: agreement.agreeing } } : {}),
        reason, queued: true, ...(reading ? { model: VERIFY_MODEL, readings, reading } : {}), ...(outlier.length ? { outlier } : {}) };
      const waiting = outlier.length ? null : "pending";
      if (!decided) await saveRunCheck(env, submissionId, waiting, queued);
      return { outcome: "waiting for a reading", state: waiting, changed: (row.verifyState ?? null) !== waiting, misread: misread.map((flag) => flag.rule), version: row.version, staff: outlier.length ? ["outlier"] : [] };
    }
    reading = await readRun(env, full);
    readings += 1;
    needs = null;
    verdict = judge();
  }
  const first = compared();
  const held = outlier.length > 0 && verdict.state !== "mismatch";               // (a mismatch is on the staff list already)
  const state = decided ? row.verifyState : held ? null : verdict.state;
  const detail = {
    rules: { flags, misread, notes },
    ...(agreement.senders > 1 ? { copies: { senders: agreement.senders, agreeing: agreement.agreeing } } : {}),
    ...(verdict.verifiedBy && !held ? { verifiedBy: verdict.verifiedBy } : {}),
    ...(held ? { outlier } : decided && before.outlier ? { outlier: before.outlier } : {}),
    ...(verdict.staff ? { staff: verdict.staff } : {}),
    ...(reason ? { reason } : {}),
    ...(reading ? { model: VERIFY_MODEL, readings, reading, checked: first.checked, differences: first.differences, ...(first.suspect ? { suspect: first.suspect } : {}) } : {}),
    ...(verdict.note ? { readingNote: verdict.note } : {}),
    ...(decided && before.review ? { review: before.review } : {}),
  };
  const outcome = held ? "staff list" : needs ? "would be read"
    : state === "match" ? (verdict.verifiedBy === "copies" ? "verified by copies" : "verified by the reading")
      : state === "mismatch" ? "staff list"
        : state === "unreadable" ? "no badge (picture unreadable)"
          : misread.length ? "no badge (misread)"
            : agreement.oddOneOut ? "no badge (the other copies' numbers stand)"
              : verdict.note ? `no badge (${verdict.note})`
                : reading ? "no badge (the reading differs only on time or Battle Data)" : "no badge (nothing to check it by)";
  const result = { outcome, state, changed: state !== (row.verifyState ?? null), misread: misread.map((flag) => flag.rule), readingNote: verdict.note || null, version: row.version,
    staff: held ? ["outlier"] : (verdict.staff || []).map((item) => (item.why === "impossible" ? item.rule : item.why)) };
  if (dryRun || (!result.changed && stableJson(detail) === stableJson((({ reviewOnly: _review, ...rest }) => rest)(before)))) return result;
  try {
    await saveRunCheck(env, submissionId, state, detail);
  } catch (error) {
    console.error("Run checks need migration 0032", error);
    return result;
  }
  // a run that came in without its score takes the one on its picture, when the reading agrees with the rest and
  // has the same stars (the boards read it the same way for runs checked before this: RUN_SCORE)
  const score = readNumber(reading?.result?.score);
  if (state === "match" && verdict.verifiedBy === "reading" && row.score == null && Number.isInteger(score) && score > 0 && readNumber(reading.result.stars) === Number(row.stars)) {
    await env.DB.prepare("UPDATE leaderboard_submissions SET score = ? WHERE submission_id = ? AND score IS NULL").bind(score, submissionId).run();
  }
  return result;
}
// After a copy arrives, the run's other copies are checked again: an agreeing copy verifies them all.
async function checkRunCopies(env, submissionId, kept = null) {
  const { results } = await env.DB.prepare(
    `SELECT o.submission_id AS id FROM leaderboard_submissions me JOIN leaderboard_submissions o
       ON json_extract(o.extra_json, '$.sharedRun') = json_extract(me.extra_json, '$.sharedRun') AND o.submission_id <> me.submission_id
     WHERE me.submission_id = ? AND json_extract(me.extra_json, '$.sharedRun') IS NOT NULL AND o.kind = 'interlink_run' LIMIT 12`,
  ).bind(submissionId).all();
  for (const { id } of results || []) await checkRun(env, id, { kept });
}

// Reads the oldest queued runs while today's cap has room: up to max of them. Returns how many were read.
async function drainRunChecks(env, max) {
  if (!env.AI || !env.EVIDENCE) return 0;
  const { results } = await env.DB.prepare(
    `SELECT submission_id AS submissionId FROM leaderboard_submissions
     WHERE json_extract(verify_json, '$.queued') = 1 ORDER BY verify_at ASC LIMIT ?`,
  ).bind(Math.max(0, max)).all();
  let read = 0;
  for (const { submissionId } of results || []) {
    if (await aiReadingsLeft(env) <= 0) break;
    const checked = await checkRun(env, submissionId);
    if (checked && checked.outcome !== "waiting for a reading") read += 1;
  }
  return read;
}

// POST /api/admin/run-checks/drain {max} (administrators and the owner): read up to max (default 20, at most 100)
// of the oldest queued runs now, within today's cap. -> { read, queued: how many still wait }
async function drainRunChecksNow(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  let body = {};
  try {
    body = await readJsonBody(request, 256);
  } catch {
    // an empty body: the default
  }
  const max = Math.min(100, Math.max(1, Number.parseInt(body?.max ?? "20", 10) || 20));
  const read = await drainRunChecks(env, max);
  const left = await env.DB.prepare("SELECT COUNT(*) AS queued FROM leaderboard_submissions WHERE json_extract(verify_json, '$.queued') = 1").first();
  return json({ read, queued: Number(left?.queued || 0), readingsLeftToday: Math.max(0, await aiReadingsLeft(env)) });
}

// ---- the picture reader (src/picture-reader.js, docs/picture-reader.md): what a run's own pictures show, read here with
// the game's art, so a misread by any version of the app is put right for every run
// The module: imported by the deployed worker (scripts/build-pages-api.mjs), given by the tests (env.PICTURE_READER).
const pictureModule = (env) => (typeof PICTURE_READER_MODULE === "undefined" ? env.PICTURE_READER || null : PICTURE_READER_MODULE);
const pictureReaders = new WeakMap();                    // the storage binding -> the reader's promise, with the art in it
function sharedPictureReader(env) {
  const module = pictureModule(env);
  if (!module || !env.EVIDENCE?.list) return Promise.resolve(null);
  if (!pictureReaders.has(env.EVIDENCE)) {
    const made = Promise.all([pictureArts(env), gizmoFile(env)]).then(([arts, gizmos]) => (arts.length ? pictureReader(module, [...arts, ...gizmos]) : null))
      .catch((error) => { console.error("The picture reader couldn't start", error); return null; })
      .then((reader) => { if (!reader) pictureReaders.delete(env.EVIDENCE); return reader; });
    pictureReaders.set(env.EVIDENCE, made);
  }
  return pictureReaders.get(env.EVIDENCE);
}
// The gizmos' names, the font they're drawn in and the styles' icons (gizmoArts): made from the game's files after each game
// update and uploaded by the maintainer. Without it gizmos stay as the app read them.
const GIZMO_FILE = "picture-reader/gizmos.bin";
async function gizmoFile(env) {
  const object = await env.EVIDENCE.get(GIZMO_FILE);
  return object ? [{ kind: "gizmos", name: "", bytes: new Uint8Array(await object.arrayBuffer()) }] : [];
}
// The game's art, from the Sim boards' (sim-art/...): every head named by the Aniilog's data, and each style's alpha. Put in
// one file the first time and whenever any of it, or the Aniilog's data, changes (its key), so a new Aniimo needs no step here.
async function pictureArts(env) {
  const base = `sim-art/${CONTENT_RELEASE}/`;
  const heads = [];
  let cursor;
  do {
    const page = await env.EVIDENCE.list({ prefix: `${base}head/`, cursor });
    heads.push(...page.objects);
    cursor = page.truncated ? page.cursor : null;
  } while (cursor);
  if (!heads.length) return [];
  const tag = await releaseFileTag(env, "data/aniilog_data.json");
  const version = (await sha256([PICTURE_READER_VERSION, tag, ...heads.map((item) => `${item.key} ${item.etag}`).sort()].join("\n"))).replace(/[^A-Za-z0-9]/gu, "").slice(0, 24);
  const key = `picture-reader/${CONTENT_RELEASE}/${version}.bin`;
  const kept = await env.EVIDENCE.get(key);
  if (kept) return unpackArts(new Uint8Array(await kept.arrayBuffer()));
  const nameOf = headNames((await aniimoIndexOf(env))?.forms);
  const index = await env.EVIDENCE.get(simArtKey("index", "cards"));
  const cards = index ? await index.json() : {};
  // a head of no Aniimo the site knows (one the game hasn't released) is left out
  const wanted = [
    ...heads.map((item) => ({ kind: "head", name: nameOf(item.key.slice(base.length + 5).replace(/\.webp$/u, "")), key: item.key })),
    ...Object.keys(SIM_RULES.alphas).map((name) => ({ kind: "alpha", name, key: cards[name] ? simArtKey("card", cards[name]) : null })),
  ].filter((item) => item.name && item.key).sort((a, b) => (a.key < b.key ? -1 : 1));
  const arts = [];
  for (let i = 0; i < wanted.length; i += 6) {
    const some = await Promise.all(wanted.slice(i, i + 6).map(async (item) => {
      const object = await env.EVIDENCE.get(item.key);
      return object ? { kind: item.kind, name: item.name, bytes: new Uint8Array(await object.arrayBuffer()) } : null;
    }));
    arts.push(...some.filter(Boolean));
  }
  if (arts.some((art) => art.kind === "head")) await env.EVIDENCE.put(key, packArts(arts), { httpMetadata: { contentType: "application/octet-stream" } });
  return arts;
}
// Reads one run's pictures: an Interlink run's mains off its whole Battle Data screen (extra.mains), a Holo-Battle Sim run's
// alpha off its Victory screen, which says the style it ended with (extra.alphaRead, setup.transform and setup.style), and its
// gizmos (readRunGizmos). Both
// keep the reader's version (v), so a run is read once by each. A picture that's gone leaves what was read before.
// The mains on a Battle Data picture. It has a card for every player, or, when someone left before the end, only for those
// with numbers: the cards sit elsewhere then, so the count that reads is the right one.
function mainsOnCards(reader, bytes, players) {
  const all = reader.mains(bytes, players.length);
  const numbered = players.filter(hasCard).length;
  if (!all || numbered < 2 || numbered >= players.length || all.some((read) => read.name)) return all;
  const fewer = reader.mains(bytes, numbered);
  return fewer && fewer.every((read) => read.name) ? fewer : all;
}
async function readRunPictures(env, submissionId) {
  const row = await env.DB.prepare("SELECT kind, players_json AS playersJson, extra_json AS extraJson, evidence_key AS evidenceKey FROM leaderboard_submissions WHERE submission_id = ?")
    .bind(submissionId).first();
  if (!row) return false;
  const extra = parseJsonColumn(row.extraJson) || {};
  const sim = row.kind === "sim_run";
  const players = parseJsonColumn(row.playersJson) || [];
  const key = sim ? extra.proofFull?.evidence || row.evidenceKey : extra.proofFull?.battle;
  if (!key || (!sim && (!players.length || players.length > 4))) return false;
  const reader = await sharedPictureReader(env);
  if (!reader) return false;
  const object = await env.EVIDENCE.get(key);
  const bytes = object ? new Uint8Array(await object.arrayBuffer()) : null;
  const at = Math.floor(Date.now() / 1000);
  // written only while the run still has the picture that was read (a re-send may have brought another)
  const where = sim ? "COALESCE(json_extract(extra_json, '$.proofFull.evidence'), evidence_key)" : "json_extract(extra_json, '$.proofFull.battle')";
  const write = (set, ...binds) => env.DB.prepare(`UPDATE leaderboard_submissions SET extra_json = ${set} WHERE submission_id = ? AND ${where} = ?`)
    .bind(...binds, submissionId, key).run();
  if (!sim) {
    const found = bytes ? mainsOnCards(reader, bytes, players) : null;
    const cards = found ? found.flatMap((read, card) => (read.name ? [{ card, name: read.name }] : [])) : extra.mains?.cards || [];
    const of = found ? found.length : extra.mains?.of ?? players.length;
    await write("json_set(extra_json, '$.mains', json(?))", JSON.stringify({ v: MAINS_READER_VERSION, at, of, cards }));
    // the pictures can tell which copy has its names right, and whose cards they are when someone left
    if (extra.sharedRun || (Array.isArray(extra.lineup) && of < extra.lineup.length)) await corroborateRun(env, submissionId);
    return true;
  }
  const found = bytes ? reader.alpha(bytes) : null;
  const read = JSON.stringify({ v: PICTURE_READER_VERSION, at, name: found ? found.name : undefined });
  if (!found || !extra.setup || typeof extra.setup !== "object") await write("json_set(COALESCE(extra_json, '{}'), '$.alphaRead', json(?))", read);
  else if (!found.name) await write("json_remove(json_set(extra_json, '$.alphaRead', json(?)), '$.setup.style', '$.setup.transform')", read);
  else await write("json_set(extra_json, '$.alphaRead', json(?), '$.setup.style', ?, '$.setup.transform', ?)", read, SIM_RULES.alphas[found.name], found.name);
  if (extra.setup && typeof extra.setup === "object") {
    const gizmos = await readRunGizmos(env, reader, extra, bytes);
    if (gizmos) {
      await write("json_set(extra_json, '$.gizmosRead', json(?), '$.gizmosSent', json(?), '$.setup.gizmos', json(?))",
        JSON.stringify({ v: PICTURE_READER_VERSION, at, ...gizmos.found }), JSON.stringify(gizmos.sent), JSON.stringify(gizmos.gizmos));
    }
  }
  return true;
}
// A Sim run's gizmos: off the pictures of its Gizmo list, with the app's reading where they end early (mergedGizmos); without
// such pictures, the Victory screen's row fills what the app left out (gizmosWithRow). What the app sent is kept
// (extra.gizmosSent), so a later reading starts from it again. found.missing: how many the counts say are still unnamed - with
// every picture there, a gizmo the names don't have yet. Null when nothing changes.
async function readRunGizmos(env, reader, extra, victory) {
  const sent = extra.gizmosSent !== undefined ? extra.gizmosSent : extra.setup.gizmos ?? null;
  const keys = Array.isArray(extra.proofGizmos) ? extra.proofGizmos : [];
  const pictures = async function* () {
    for (const key of keys) {
      const object = await env.EVIDENCE.get(key);
      if (object) yield new Uint8Array(await object.arrayBuffer());
    }
  };
  const list = keys.length ? await reader.gizmos(pictures()) : null;
  if (list) {
    const gizmos = mergedGizmos(list, sent);
    const missing = gizmos.reduce((sum, row) => sum + (row.complete ? 0 : Math.max(0, (row.count ?? 0) - row.picked.reduce((n, { name }) => n + (/: Final$/u.test(name) ? 3 : / α$/u.test(name) ? 2 : 1), 0))), 0);
    return { gizmos, sent, found: { from: "list", pictures: keys.length, missing } };
  }
  const row = victory ? reader.row(victory) : null;
  const gizmos = row ? gizmosWithRow(row, sent) : null;
  return gizmos && JSON.stringify(gizmos) !== JSON.stringify(sent) ? { gizmos, sent, found: { from: "row" } } : null;
}
// How a Holo-Battle Sim run ended, off its own end screen (reader/src/ending.rs): the app has sent lost runs as clears. A lost
// one isn't cleared and its outcome is "invalid", which every board, count and trophy skips; its player still sees it in their
// history. extra.endingRead: { v, at, result: "won", "lost" or null (not sure), gold, sent: cleared as the app sent it }. A loss
// stands until a picture shows a win, whatever staff or the votes said of the run; a run staff hid stays hidden.
const SIM_PICTURE = "COALESCE(json_extract(extra_json, '$.proofFull.evidence'), evidence_key)";
// read: the reader's answer, null when the picture is gone or can't be read. outcome: the stored run's -> { lost, note }
function simEnding(read, outcome, sent) {
  const lost = read?.result === "lost" || (outcome === "invalid" && read?.result !== "won");
  return { lost, note: { v: ENDING_READER_VERSION, at: Math.floor(Date.now() / 1000), result: read?.result ?? null, ...(read ? { gold: read.gold } : {}), sent } };
}
// A run being sent: off the end screen it came with, else the one stored before. When nothing could be read now, what was stored
// stands, and readWaitingEndings tries again (a note without a version).
async function sentEnding(env, parsed, existing, stored, sent) {
  const parts = [parsed.evidenceFull, parsed.evidence].filter(Boolean);
  const was = { lost: existing?.outcome === "invalid", note: parts.length ? { sent } : stored.endingRead };
  const key = parts.length ? null : stored.proofFull?.evidence || existing?.evidenceKey;
  if (!pictureModule(env) || !env.EVIDENCE || (!parts.length && (!key || stored.endingRead?.v === ENDING_READER_VERSION))) return was;
  try {
    let read = null;
    for (const picture of parts.length ? parts : [await env.EVIDENCE.get(key)]) {
      // (a reader of its own, without art: made in a millisecond or two, and nothing of it is kept)
      if (picture && !read?.result) read = (await pictureReader(pictureModule(env), [])).ending(new Uint8Array(await picture.arrayBuffer())) || read;
    }
    // (the small picture alone says nothing: the whole one stored before is still to be read)
    if (!read?.result && parts.length && !parsed.evidenceFull && stored.proofFull?.evidence) return was;
    return simEnding(read, existing?.outcome, sent);
  } catch (error) {
    console.error("Reading how a Sim run ended failed", error);
    endingsAt = 0;
    return was;
  }
}
// The stored runs this version hasn't read, newest first, max of them; how many it took. pauseMs: between two pictures, so
// the pages this worker is serving go on.
async function readWaitingEndings(env, max, pauseMs = 0) {
  if (!pictureModule(env) || !env.EVIDENCE) return 0;
  const { results } = await env.DB.prepare(
    `SELECT submission_id AS id, ${SIM_PICTURE} AS picture, cleared, outcome, json_extract(extra_json, '$.endingRead.sent') AS sent FROM leaderboard_submissions
     WHERE kind = 'sim_run' AND ${SIM_PICTURE} IS NOT NULL AND COALESCE(json_extract(extra_json, '$.endingRead.v'), 0) < ?
     ORDER BY created_at DESC LIMIT ?`,
  ).bind(ENDING_READER_VERSION, max).all();
  const writes = [];
  const losses = [];
  const failed = (error) => { console.error("Reading how a Sim run ended failed", error); return null; };
  for (const row of results || []) {
    if (pauseMs && writes.length) await new Promise((resolve) => { setTimeout(resolve, pauseMs); });
    const bytes = await env.EVIDENCE.get(row.picture).then(async (object) => (object ? new Uint8Array(await object.arrayBuffer()) : null), () => undefined);
    if (bytes === undefined) continue;                                         // the storage didn't answer: a later turn
    const reader = await pictureReader(pictureModule(env), []).catch(failed);
    if (!reader) break;                                                        // nor did the reader start
    let read = null;
    try { read = bytes && reader.ending(bytes); } catch (error) { failed(error); }
    const sent = row.sent ?? row.cleared;
    const { lost, note } = simEnding(read, row.outcome, sent);
    if (lost) losses.push(row.id);
    // (written only while the run still has the picture that was read, and nobody else has read it)
    writes.push(env.DB.prepare(`UPDATE leaderboard_submissions SET extra_json = json_set(COALESCE(extra_json, '{}'), '$.endingRead', json(?)), cleared = ?, outcome = ?
      WHERE submission_id = ? AND ${SIM_PICTURE} = ? AND COALESCE(json_extract(extra_json, '$.endingRead.v'), 0) < ?`)
      .bind(JSON.stringify(note), lost ? 0 : row.outcome === "invalid" ? sent : row.cleared, lost ? "invalid" : null, row.id, row.picture, ENDING_READER_VERSION));
  }
  // all at once: every write has the kept board answers read anew (board_version)
  if (writes.length) await env.DB.batch(writes);
  for (const id of losses) await reviewOnlyCheck(env, id, { kind: "sim_run", cleared: 0 });       // nobody has to look at its levels
  return (results || []).length;
}
// The UID on a run's fight pictures (docs/picture-reader.md), read once they are in. A run sent with another sign-in than its
// UID's holder's counts once a picture shows exactly that UID, unless two show another; the holder's own is only
// listed for staff when two do. A UID that isn't sure is never taken for either.
const UID_UNSEEN = new Set(["waiting", "other", "unread"]);
const UID_RULE = "UID on the fight pictures";
const uidFlags = (state) => (state === "differs" || state === "other" ? [{ rule: UID_RULE, sent: "another UID", expected: "the run's own" }]
  : state === "unread" ? [{ rule: UID_RULE, sent: "none that can be read", expected: "the run's own" }] : []);
async function readRunUid(env, submissionId) {
  const row = await env.DB.prepare(`SELECT game_uid AS gameUid, sent_by AS sentBy, uid_check AS uidCheck, json_extract(extra_json, '$.proofFight') AS pictures
    FROM leaderboard_submissions WHERE submission_id = ?`).bind(submissionId).first();
  const keys = parseJsonColumn(row?.pictures);
  if (!row?.gameUid || row.uidCheck === "accepted" || !Array.isArray(keys) || !keys.length) return false;
  const waited = UID_UNSEEN.has(row.uidCheck);
  const reader = await sharedPictureReader(env);
  if (!reader?.canReadUid()) return false;                                     // later: it stays waiting
  let seen = false;
  let other = false;
  const others = new Set();                                                    // one picture alone never says it's another UID
  for (const key of keys) {
    const object = await env.EVIDENCE.get(key);
    const uid = object ? reader.uid(new Uint8Array(await object.arrayBuffer())) : null;
    if (uid === String(row.gameUid)) seen = true;
    else if (uid && others.has(uid)) other = true;
    else if (uid) others.add(uid);
    if (other || (seen && !waited)) break;
  }
  const state = waited ? (other ? "other" : seen ? "seen" : "unread") : other ? "differs" : null;
  if (state === row.uidCheck) return true;
  const written = await env.DB.prepare(`UPDATE leaderboard_submissions SET uid_check = ? WHERE submission_id = ? AND uid_check IS ?
    AND json_extract(extra_json, '$.proofFight') = ?`).bind(state, submissionId, row.uidCheck, row.pictures).run();
  if (!Number(written.meta?.changes)) return true;
  const check = parseJsonColumn((await env.DB.prepare("SELECT verify_json AS v FROM leaderboard_submissions WHERE submission_id = ?").bind(submissionId).first())?.v) || {};
  const flags = [...(check.reviewOnly?.flags || []).filter((flag) => flag.rule !== UID_RULE), ...uidFlags(state)];
  if (stableJson(flags) !== stableJson(check.reviewOnly?.flags || [])) {
    await env.DB.prepare(`UPDATE leaderboard_submissions SET verify_json = ${flags.length
      ? "json_set(COALESCE(CASE WHEN json_valid(verify_json) THEN verify_json END, '{}'), '$.reviewOnly', json(?))" : "json_remove(verify_json, ?)"} WHERE submission_id = ?`)
      .bind(flags.length ? JSON.stringify({ flags, at: Math.floor(Date.now() / 1000) }) : "$.reviewOnly", submissionId).run();
  }
  if (state === "seen") await showUidSeen(env, submissionId);
  return true;
}
// A run whose UID is settled goes on the boards, unless something else holds it (a check, staff, its clip), and takes its
// place among the run's copies.
async function showUidSeen(env, submissionId) {
  const shown = await env.DB.prepare(`UPDATE leaderboard_submissions SET status = 'visible' WHERE submission_id = ? AND status = 'hidden'
    AND moderation_json IS NULL AND json_extract(extra_json, '$.autoHidden') IS NULL RETURNING kind`).bind(submissionId).first();
  if (shown) await holdForClip(env, submissionId, shown.kind, Math.floor(Date.now() / 1000));
  const copies = await corroborateRun(env, submissionId);
  if (copies?.members.length >= 2) await settleCompanions(env, copies.members);
  await inheritModeration(env, submissionId);
  await checkRun(env, submissionId, { fresh: true });
}
// The newest runs whose pictures this version hasn't read (those with a player without numbers first), max of them: after each send, so stored runs follow by themselves.
async function readWaitingPictures(env, max) {
  if (!pictureModule(env) || !env.EVIDENCE?.list) return 0;
  const { results } = await env.DB.prepare(
    `SELECT submission_id AS id FROM leaderboard_submissions
     WHERE (kind = 'interlink_run' AND json_extract(extra_json, '$.proofFull.battle') IS NOT NULL AND json_array_length(COALESCE(players_json, '[]')) BETWEEN 1 AND 4
         AND COALESCE(json_extract(extra_json, '$.mains.v'), 0) < ?3)
       OR (kind = 'sim_run' AND COALESCE(json_extract(extra_json, '$.proofFull.evidence'), evidence_key) IS NOT NULL
         AND COALESCE(json_extract(extra_json, '$.alphaRead.v'), 0) < ?1)
     ORDER BY kind = 'interlink_run' AND EXISTS (SELECT 1 FROM json_each(players_json) WHERE json_extract(value, '$.avgDps') IS NULL) DESC,
       created_at DESC LIMIT ?2`,
  ).bind(PICTURE_READER_VERSION, Math.max(0, max), MAINS_READER_VERSION).all();
  let read = 0;
  // first the runs that wait for their UID, whose pictures are in
  const { results: waiting } = await env.DB.prepare(`SELECT submission_id AS id FROM leaderboard_submissions WHERE uid_check = 'waiting'
    AND json_array_length(COALESCE(json_extract(extra_json, '$.proofFight'), '[]')) > 0 ORDER BY created_at DESC LIMIT ?`).bind(Math.max(0, max)).all();
  for (const { id } of waiting || []) if (await readRunUid(env, id)) read += 1;
  for (const { id } of results || []) if (await readRunPictures(env, id)) read += 1;
  return read;
}
// Stored runs catch up by themselves after a deploy with a new version. Reading a picture keeps its worker instance busy for a
// good part of a second, and every page it is serving waits (19 Dec: 8 runs at an instance's first request made profiles take 2 to
// 5 s): so one run at a time, some seconds after the request that set it off, and at most one a minute an instance.
const CATCH_UP = Object.freeze({ afterMs: 6000, everyMs: 60000 });
// The naming rules' version (settledRun): raise it when they change, and every stored run is settled again, once.
const RUN_RULES_VERSION = 2;
// The next stored runs to settle with these rules, max of them; how many were. Requests overlap: each takes its own part.
export async function settleStoredRuns(env, max) {
  const state = await env.DB.prepare("SELECT version, after_id AS afterId FROM run_rules WHERE id = 1").first();
  if (!state) return 0;
  const after = Number(state.version) === RUN_RULES_VERSION ? state.afterId : "";
  const { results } = await env.DB.prepare(
    "SELECT submission_id AS id FROM leaderboard_submissions WHERE kind = 'interlink_run' AND submission_id > ? ORDER BY submission_id LIMIT ?",
  ).bind(after, max).all();
  if (!results?.length) return 0;
  const taken = await env.DB.prepare("UPDATE run_rules SET version = ?, after_id = ? WHERE id = 1 AND version = ? AND after_id = ?")
    .bind(RUN_RULES_VERSION, results[results.length - 1].id, state.version, state.afterId).run();
  if (!Number(taken?.meta?.changes)) return 0;
  for (const { id } of results) {
    try { await corroborateRun(env, id); } catch (error) { console.error("Settling a stored run again failed", error); }
  }
  return results.length;
}
let caughtUpAt = 0;
function readPicturesAfterDeploy(env) {
  if (Date.now() - caughtUpAt < CATCH_UP.everyMs || !env.waitUntil || !env.DB || !pictureModule(env)) return;
  caughtUpAt = Date.now();
  env.waitUntil(new Promise((resolve) => { setTimeout(resolve, CATCH_UP.afterMs); }).then(() => readWaitingPictures(env, 1))
    .catch((error) => console.error("Reading the stored runs' pictures failed", error))
    .then(() => settleStoredRuns(env, 12)).catch((error) => console.error("Settling the stored runs failed", error)));
}
// The Sim runs' endings go faster: a picture takes some hundredths of a second, so ten a turn. An instance that finds none
// waiting stops looking (a new run is read as it is sent).
const ENDINGS = Object.freeze({ afterMs: 2500, everyMs: 60000, runs: 10, pauseMs: 150 });
let endingsAt = 0;
function readEndingsAfterDeploy(env) {
  if (Date.now() - endingsAt < ENDINGS.everyMs || !env.waitUntil || !env.DB || !pictureModule(env)) return;
  endingsAt = Date.now();
  env.waitUntil(new Promise((resolve) => { setTimeout(resolve, ENDINGS.afterMs); }).then(() => readWaitingEndings(env, ENDINGS.runs, ENDINGS.pauseMs))
    .then((read) => { if (!read) endingsAt = Infinity; }).catch((error) => console.error("Reading how the stored Sim runs ended failed", error)));
}
// POST /api/admin/pictures/read {max} (administrators and the owner): reads up to max (default 10, at most 20) waiting runs
// now, and how as many Sim runs ended. -> { read, endings }
async function readPicturesNow(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  let body = {};
  try { body = (await readJsonBody(request, 256)) || {}; } catch { /* the default */ }
  const max = Math.min(20, Math.max(1, Number.parseInt(body.max ?? "10", 10) || 10));
  const endings = await readWaitingEndings(env, max);
  return json({ read: await readWaitingPictures(env, max), endings });
}

// The public badge for a run's check: "verified" (the green tick) when copies of the run agreed or the second reading did;
// { by: "staff", name? } (blue) when a staff member verified it, with their character's name; { by: "claude" } (orange) for a run
// Claude checked and corrected by hand (migration 0063); "pending" only while its check hasn't run yet (queued for the second
// reading). A run on the staff list, one the checks couldn't confirm, and one staff rejected show nothing.
// review: the check's $.review (CHECK_REVIEW); never its account id.
const correctedByClaude = (review) => (typeof review === "string" ? parseJsonColumn(review) : review)?.by === "claude";
function runCheckBadge(state, review = null) {
  if (state !== "confirmed") return state === "match" ? "verified" : state === "pending" ? "pending" : null;
  if (correctedByClaude(review)) return { by: "claude" };
  const name = (typeof review === "string" ? parseJsonColumn(review) : review)?.name;
  return { by: "staff", ...(typeof name === "string" && name ? { name } : {}) };
}

// Review-only checks (Egg Heist's figures, a result read off the screen, an Interlink run's fight log): a run that fails
// one is listed for staff and
// nothing else changes - not its place, its visibility, or any badge. Their flags live in the check's JSON alone
// ($.reviewOnly: { flags, decision? }); verify_state and the badge never see them. Run as a record is stored: a re-send
// with the same flags keeps what staff decided; new flags replace the old (and the decision); none left removes them.
// previous: the stored record before this send ({ score, updatedAt }), for a season standing's points.
async function reviewOnlyCheck(env, submissionId, record, previous) {
  const flags = [];
  if (record.kind === "interlink_run" || record.kind === "eggheist_match") flags.push(...screenChecks(parseJsonColumn(record.extraJson) || {}, screenCheckLimits(env)));
  if (record.kind === "interlink_run") {
    const extra = parseJsonColumn(record.extraJson) || {};
    const limits = interlinkCheckLimits(env);
    // the fight log's figures (stored with this send, or kept from an earlier one)
    flags.push(...fightLogChecks(extra.fightStats, limits));
  }
  // a Sim win whose level counter skipped (simLevels: "skip" or "jump"); a lost run is on no board
  if (record.kind === "sim_run" && record.cleared !== 0) flags.push(...simLevelFlags(simLevels((parseJsonColumn(record.extraJson) || {}).stages, record.clearTimeS)));
  const egg = record.kind.startsWith("eggheist_") ? eggCheckLimits(env) : null;
  if (record.kind === "eggheist_season" && egg?.maxPointsPerMatch && previous?.score != null && previous.updatedAt) {
    const since = await env.DB.prepare(
      "SELECT COUNT(*) AS matches FROM leaderboard_submissions WHERE discord_id = (SELECT discord_id FROM leaderboard_submissions WHERE submission_id = ?) AND kind = 'eggheist_match' AND created_at > ?",
    ).bind(submissionId, previous.updatedAt).first();
    flags.push(...eggStandingChecks({ score: record.score, at: Math.floor(Date.now() / 1000) }, { score: previous.score, at: previous.updatedAt }, since?.matches, egg));
  }
  const stored = await env.DB.prepare("SELECT verify_json AS verifyJson, uid_check AS uidCheck FROM leaderboard_submissions WHERE submission_id = ?").bind(submissionId).first();
  flags.push(...uidFlags(stored?.uidCheck));
  const before = (parseJsonColumn(stored?.verifyJson) || {}).reviewOnly || null;
  // what is on record about the match's own figures stays while they are the same (checkEggMatches judges them)
  if (record.kind === "eggheist_match") {
    const figures = { loot: record.score, defeats: record.defeats, time: record.clearTimeS };
    flags.push(...(before?.flags || []).filter((flag) => eggFigureOf(flag) && Number(figures[eggFigureOf(flag)]) === Number(flag.sent)));
  }
  if (!flags.length && !before) return;
  if (before && stableJson(before.flags) === stableJson(flags)) return;
  if (!flags.length && decidedOnDps({ reviewOnly: before })) return;           // what staff decided about its DPS stays
  if (!flags.length) {
    await env.DB.prepare("UPDATE leaderboard_submissions SET verify_json = json_remove(verify_json, '$.reviewOnly') WHERE submission_id = ? AND json_valid(verify_json)")
      .bind(submissionId).run();
    return;
  }
  await env.DB.prepare(
    `UPDATE leaderboard_submissions SET verify_json = json_set(COALESCE(CASE WHEN json_valid(verify_json) THEN verify_json END, '{}'), '$.reviewOnly', json(?))
     WHERE submission_id = ?`,
  ).bind(JSON.stringify({ flags, at: Math.floor(Date.now() / 1000) }), submissionId).run();
}

// The Egg Heist matches of one difficulty, each compared with the best of the others (run-checks.js eggOutliers), so the staff
// list follows the records by itself: a match others have come near leaves it. Run as a match arrives, and by the recheck.
// Left alone: what staff decided, and (never listed anew) a match whose pictures are deleted. dryRun: nothing is written.
// -> { matches, listed, changed }
async function checkEggMatches(env, difficulty, { dryRun = false } = {}) {
  const { results } = await env.DB.prepare(
    `SELECT submission_id AS id, discord_id AS discordId, game_uid AS gameUid, status, outcome, score, defeats, clear_time_s AS clearTimeS, cleared,
       evidence_key AS battleKey, proof_pruned_at AS prunedAt, verify_state AS state, CASE WHEN json_valid(verify_json) THEN json_extract(verify_json, '$.reviewOnly') END AS reviewJson
     FROM leaderboard_submissions WHERE mode = 'eggheist' AND kind = 'eggheist_match' AND status IN ('visible', 'hidden') AND difficulty = ?`,
  ).bind(difficulty).all();
  const number = (value) => (value === null || value === undefined ? null : Number(value));
  const rows = (results || []).map((row) => ({ ...row, review: parseJsonColumn(row.reviewJson) || null }));
  const outliers = eggOutliers(rows.map((row) => ({
    id: row.id, who: row.gameUid || row.discordId, counts: row.status === "visible" && row.outcome !== "invalid" && row.state !== "rejected" && row.review?.decision?.decision !== "rejected",
    loot: number(row.score), defeats: number(row.defeats), timeS: Number(row.cleared) === 1 ? number(row.clearTimeS) : null,
  })), interlinkCheckLimits(env)?.outlier);
  let listed = 0;
  let changed = 0;
  for (const row of rows) {
    if (row.review?.decision || row.state === "confirmed" || row.state === "rejected") continue;
    const own = picturesGone(row) ? [] : (outliers.get(row.id) || []).map((flag) => ({ ...flag, difficulty }));
    const flags = [...(row.review?.flags || []).filter((flag) => !eggFigureOf(flag)), ...own];
    if (own.length) listed += 1;
    if (stableJson(flags) === stableJson(row.review?.flags || [])) continue;
    changed += 1;
    if (dryRun) continue;
    await env.DB.prepare(`UPDATE leaderboard_submissions SET verify_json = ${flags.length
      ? "json_set(COALESCE(CASE WHEN json_valid(verify_json) THEN verify_json END, '{}'), '$.reviewOnly', json(?))" : "json_remove(verify_json, ?)"} WHERE submission_id = ?`)
      .bind(flags.length ? JSON.stringify({ flags, at: Math.floor(Date.now() / 1000) }) : "$.reviewOnly", row.id).run();
  }
  return { matches: rows.length, listed, changed };
}

// The review list by state (administrators and the owner, like log reports): runs in one check state (?state=,
// default mismatch), newest first, with what was sent, what was read and the differences. POST
// /api/admin/run-checks/<id> {decision: "confirmed" | "rejected"} records the review (shadow mode: the run's place on
// the boards doesn't change). A Holo-Battle Sim run's checks (check.rules.sim) aren't shadow mode: confirmed puts a
// held run on the boards, rejected takes the run off them.
const VERIFY_STATES = Object.freeze(["pending", "match", "mismatch", "unreadable", "confirmed", "rejected"]);
async function listRunChecks(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  const state = new URL(request.url).searchParams.get("state") || "mismatch";
  if (!VERIFY_STATES.includes(state)) return json({ error: "Unknown state." }, 400);
  const { results } = await env.DB.prepare(
    `SELECT submission_id AS submissionId, kind, cycle, boss_id AS bossId, boss_name AS bossName, score, stars, clear_time_s AS clearTimeS,
       trial, difficulty, status, players_json AS playersJson, verify_state AS state, verify_json AS verifyJson, verify_at AS checkedAt, created_at AS sentAt,
       ${RUN_PLAYER_NAME} AS player
     FROM leaderboard_submissions s WHERE verify_state = ?${can(account, "runs.hold") ? "" : ` AND ${NOT_HELD("s.moderation_json")}`}
     ORDER BY verify_at DESC LIMIT 100`,
  ).bind(state).all();
  const list = await interlinkCycles(env);
  return json({
    state,
    runs: (results || []).map(({ playersJson, verifyJson, bossId, ...row }) => ({
      ...row, bossName: interlinkBossName(list, bossId, row.bossName, row.cycle), players: (parseJsonColumn(playersJson) || []).map((player) => (player && typeof player === "object" ? (({ cp: _cp, ...card }) => card)(player) : player)),
      check: parseJsonColumn(verifyJson) || {}, proof: proofLinks(row.submissionId),
    })),
  });
}
const RUN_PLAYER_NAME = `COALESCE((SELECT character_name FROM game_characters gc WHERE gc.discord_id = s.discord_id AND gc.game_uid = s.game_uid),
  (SELECT character_name FROM game_characters gc WHERE gc.discord_id = s.discord_id AND gc.character_name IS NOT NULL
   ORDER BY gc.last_seen_at DESC LIMIT 1))`;
const proofLinks = (submissionId) => ({ crop: `/api/leaderboard/submissions/${submissionId}/evidence`, full: `/api/leaderboard/submissions/${submissionId}/evidence?shot=full`,
  battleFull: `/api/leaderboard/submissions/${submissionId}/evidence?shot=battle_full` });

// The runs waiting for a staff decision: possible cheats only - an Interlink run the checks put on the staff list, one far
// above what the best of the others reach in the same fight (an outlier), a
// Holo-Battle Sim run they hold off the boards, and any run a review-only check flagged - with no decision yet.
const STAFF_LISTED = `((s.verify_state = 'mismatch' AND json_extract(s.verify_json, '$.review') IS NULL
    AND (s.kind = 'interlink_run' OR (s.kind = 'sim_run' AND json_extract(s.verify_json, '$.held') = 1)))
  OR ${WAITING_OUTLIER("s")}
  OR (json_valid(s.verify_json) AND json_extract(s.verify_json, '$.reviewOnly.flags[0]') IS NOT NULL
    AND json_extract(s.verify_json, '$.reviewOnly.decision') IS NULL))`;
// GET /api/admin/run-checks/staff[?count=1] (administrators and the owner): the list (newest first, at most 100), each
// run with its reasons in words, what the reading read where it differs, and what a decision does; ?count=1 the number.
async function staffRunChecks(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  // held runs: listed for the owner only
  const listed = can(account, "runs.hold") ? STAFF_LISTED : `${STAFF_LISTED} AND ${NOT_HELD("s.moderation_json")}`;
  const counted = await env.DB.prepare(`SELECT COUNT(*) AS n FROM leaderboard_submissions s WHERE ${listed}`).first();
  const count = Number(counted?.n || 0);
  if (new URL(request.url).searchParams.get("count") === "1") return json({ count });
  const { results } = await env.DB.prepare(
    `SELECT submission_id AS submissionId, kind, mode, cycle, boss_id AS bossId, boss_name AS bossName, score, stars, clear_time_s AS clearTimeS, cleared,
       trial, difficulty, defeats, team_dps AS teamDps, rank_name AS rankName, status, client_version AS version,
       players_json AS playersJson, verify_state AS state, verify_json AS verifyJson, created_at AS sentAt, ${RUN_PLAYER_NAME} AS player
     FROM leaderboard_submissions s WHERE ${listed} ORDER BY created_at DESC LIMIT 100`,
  ).all();
  const list = await interlinkCycles(env);
  return json({
    count,
    runs: (results || []).map(({ playersJson, verifyJson, state, bossId, ...row }) => {
      const check = parseJsonColumn(verifyJson) || {};
      const listed = (state === "mismatch" || (state === null && check.outlier?.length)) && !check.review;
      const read = check.reading?.result || null;
      return {
        ...row, bossName: interlinkBossName(list, bossId, row.bossName, row.cycle),
        trialName: row.trial ? simStageName(row.trial, row.difficulty, row.cycle) : null,
        players: (parseJsonColumn(playersJson) || []).slice(0, 4).map((player, _i, all) => ({ name: player?.name ?? null, avgDps: player?.avgDps ?? null, ai: slotIsBot(player, all) })),
        reasons: staffReasons(check, state),
        // a Sim win's level verification (storeSimLevels), what backs its verdict
        ...(row.kind === "sim_run" ? { levels: check.levels || null } : {}),
        // what the reading read, where it was read
        read: read ? { score: readNumber(read.score), stars: readNumber(read.stars), time: read.time ?? null } : null,
        copies: check.copies?.senders || 1,
        // what Confirm / Reject do: "boards" (a held Sim run goes on the boards or stays off), "badge" (an Interlink run's
        // badge: Verify shows the blue tick), "nothing" (a review-only check on a run with its tick: the decision is recorded)
        decides: listed && row.kind === "sim_run" ? "boards" : listed || state !== "match" ? "badge" : "nothing",
        proof: proofLinks(row.submissionId),
      };
    }),
  });
}

const VERIFIED_KINDS = new Set(["interlink_run", "interlink_best", "sim_run", "eggheist_match", "eggheist_season"]);
async function reviewRunCheck(request, env, submissionId) {
  const account = await leaderboardAccount(request, env);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  let body;
  try {
    body = await readJsonBody(request, 512);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  if (!["confirmed", "rejected"].includes(body.decision)) return json({ error: "decision must be confirmed or rejected." }, 400);
  const row = await env.DB.prepare(
    `SELECT kind, verify_state AS state, verify_json AS verifyJson FROM leaderboard_submissions WHERE submission_id = ?`,
  ).bind(submissionId).first();
  // any run can be verified (the blue tick); only one the checks have something on can be rejected
  const checked = row && (row.state !== null || parseJsonColumn(row.verifyJson)?.reviewOnly || parseJsonColumn(row.verifyJson)?.outlier?.length);
  if (!row || (!checked && (body.decision === "rejected" || !VERIFIED_KINDS.has(row.kind)))) return json({ error: "No check for this run." }, 404);
  const name = body.decision === "confirmed" ? (await mainCharacter(env, account.discordId))?.name || null : null;
  const decision = { by: account.discordId, ...(name ? { name } : {}), decision: body.decision, at: Math.floor(Date.now() / 1000) };
  const check = parseJsonColumn(row.verifyJson) || {};
  if (check.reviewOnly) check.reviewOnly = { ...check.reviewOnly, decision };
  // a review-only flag alone: the decision is recorded there and nothing else changes (not the state, so not the badge) - but a
  // run without a tick that staff verify gets theirs
  if (check.reviewOnly && row.state !== "mismatch" && !(row.state === null && check.outlier?.length) && !(body.decision === "confirmed" && row.state !== "match")) {
    await env.DB.prepare("UPDATE leaderboard_submissions SET verify_json = ? WHERE submission_id = ?").bind(JSON.stringify(check), submissionId).run();
    return json({ ok: true, submissionId, state: row.state ?? null, reviewOnly: true });
  }
  check.review = decision;
  delete check.queued;                                       // it waits for no reading any more
  if (check.rules?.sim && body.decision === "rejected") check.held = true;
  await env.DB.prepare("UPDATE leaderboard_submissions SET verify_state = ?, verify_json = ? WHERE submission_id = ?")
    .bind(body.decision, JSON.stringify(check), submissionId).run();
  if (check.rules?.sim) {
    await env.DB.prepare(body.decision === "confirmed" ? FREED_BY_CHECK : HELD_BY_CHECK).bind(submissionId).run();
    await reviewsInLine(env);
  }
  return json({ ok: true, submissionId, state: body.decision, check: runCheckBadge(body.decision, decision) });
}

// POST /api/admin/run-checks/recheck {apply?, max?, after?} (administrators and the owner): checks stored Interlink runs
// again with today's rules (checkRun), max runs a call (default 100, at most 300) in the order they were stored, after
// the cursor the last call answered. A dry run unless apply is true. Never touches a run a staff member decided, never
// reads a picture (a run that needs a reading is queued, with apply), and changes nothing but the check's own columns.
// The fixed Avg DPS limits' flags (RETIRED_RULES) come off the review list where staff hadn't decided (retired: how many runs).
// The Egg Heist matches are compared again with the first call (eggs, per difficulty: matches, how many are listed, how many changed).
// Counts only: per outcome, per staff reason, the misreads per rule and app build (for fixing the app's reader), and
// the readings whose difference didn't count, per reason (readingAgainst).
// retryUnreadable: true sets aside a stored reading that read nothing, so the run is read again (queued, with apply) -
// for once the second reading works again.
async function dropRetiredFlags(env, submissionId, check, dryRun) {
  const flags = check?.reviewOnly?.flags || [];
  const left = flags.filter((flag) => !RETIRED_RULES.includes(flag.rule));
  if (check?.reviewOnly?.decision || left.length === flags.length) return false;
  if (!dryRun) {
    await env.DB.prepare(`UPDATE leaderboard_submissions SET verify_json = ${left.length ? "json_set(verify_json, '$.reviewOnly.flags', json(?))" : "json_remove(verify_json, ?)"} WHERE submission_id = ?`)
      .bind(left.length ? JSON.stringify(left) : "$.reviewOnly", submissionId).run();
  }
  return true;
}
async function recheckRunChecks(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  let body = {};
  try { body = (await readJsonBody(request, 512)) || {}; } catch { /* the defaults */ }
  const apply = body.apply === true;
  const max = Math.min(300, Math.max(1, Number.parseInt(body.max ?? "100", 10) || 100));
  const after = String(body.after || "").match(/^(\d{1,12})\.([A-Za-z0-9_-]{1,40})$/u);
  const { results } = await env.DB.prepare(
    `SELECT submission_id AS id, created_at AS at FROM leaderboard_submissions
     WHERE kind = 'interlink_run' AND (? IS NULL OR created_at > ? OR (created_at = ? AND submission_id > ?))
     ORDER BY created_at, submission_id LIMIT ?`,
  ).bind(after ? 1 : null, after ? Number(after[1]) : 0, after ? Number(after[1]) : 0, after ? after[2] : "", max + 1).all();
  const rows = (results || []).slice(0, max);
  const cycles = await interlinkCycles(env);
  const outcomes = {};
  const staff = {};
  const misread = {};
  const readingNotes = {};
  const was = {};
  let changed = 0;
  let retired = 0;
  const kept = new Map();
  for (const row of rows) {
    const before = await env.DB.prepare("SELECT verify_state AS state, verify_json AS verifyJson FROM leaderboard_submissions WHERE submission_id = ?").bind(row.id).first();
    if (await dropRetiredFlags(env, row.id, parseJsonColumn(before?.verifyJson), !apply)) retired += 1;
    const checked = await checkRun(env, row.id, { dryRun: !apply, ai: false, cycles, retryUnreadable: body.retryUnreadable === true, kept });
    if (!checked) continue;
    outcomes[checked.outcome] = (outcomes[checked.outcome] || 0) + 1;
    if (checked.changed) {
      changed += 1;
      const move = `${before?.state || "none"} -> ${checked.state || "none"}`;
      was[move] = (was[move] || 0) + 1;
    }
    for (const reason of checked.staff) staff[reason] = (staff[reason] || 0) + 1;
    // a reading's difference that didn't count, and why (the reader's own failures and harmless misreads)
    if (checked.readingNote) readingNotes[checked.readingNote] = (readingNotes[checked.readingNote] || 0) + 1;
    for (const rule of checked.misread) {
      misread[rule] ||= {};
      misread[rule][checked.version || "unknown"] = (misread[rule][checked.version || "unknown"] || 0) + 1;
    }
  }
  const last = rows.at(-1);
  // with the first rows: the Egg Heist matches, a difficulty at a time (checkEggMatches)
  const eggs = {};
  if (!after) {
    const { results: difficulties } = await env.DB.prepare("SELECT DISTINCT difficulty FROM leaderboard_submissions WHERE kind = 'eggheist_match' AND difficulty IS NOT NULL").all();
    for (const { difficulty } of difficulties || []) eggs[difficulty] = await checkEggMatches(env, difficulty, { dryRun: !apply });
  }
  return json({ dryRun: !apply, rows: rows.length, ...(after ? {} : { eggs }), outcomes, changed, changes: was, staff, retired, misread, readingNotes,
    next: (results || []).length > max && last ? `${last.at}.${last.id}` : null });
}

// POST /api/admin/run-checks/limits {egg?, screen?, interlink?} (administrators and the owner): for candidate limits (the
// JSON the EGG_CHECK_LIMITS, SCREEN_CHECK_LIMITS and INTERLINK_CHECK_LIMITS secrets would hold; all three review only),
// how many stored rows each rule would flag (Interlink: runs, one copy of each), and the distributions to pick them by
// (limitPreview). Reads only; counts and numbers only (no names, no UIDs).
async function previewRunCheckLimits(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  let body = {};
  try { body = (await readJsonBody(request, 4096)) || {}; } catch (error) { return json({ error: error.message }, 400); }
  const { results } = await env.DB.prepare(
    `SELECT submission_id AS submissionId, kind, score, clear_time_s AS clearTimeS, cleared, difficulty, defeats, created_at AS createdAt,
       CASE WHEN kind = 'interlink_run' THEN players_json END AS playersJson, team_dps AS teamDps, meter_dps AS meterDps,
       extra_json AS extraJson FROM leaderboard_submissions
     WHERE kind IN ('eggheist_match', 'eggheist_season', 'interlink_run') OR (json_valid(extra_json) AND json_extract(extra_json, '$.screenCheck') IS NOT NULL)`,
  ).all();
  const rows = (results || []).map(({ extraJson, playersJson, ...row }) => ({ ...row, extra: parseJsonColumn(extraJson) || {}, players: parseJsonColumn(playersJson) || [] }));
  return json(limitPreview(rows, { egg: body.egg ?? null, screen: body.screen ?? null, interlink: body.interlink ?? null }, slotIsBot));
}

// POST /api/admin/run-checks/<id>/read (administrators and the owner): reads one Interlink run's pictures again now,
// inside today's cap, and checks it with that reading (a staff decision stands). -> the state and what the reading
// recorded: which form of asking answered, or why nothing was read.
async function readRunCheckNow(request, env, submissionId) {
  const account = await leaderboardAccount(request, env);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  if (!env.AI || !env.EVIDENCE) return json({ error: "The second reading isn't available here." }, 503);
  if (await aiReadingsLeft(env) <= 0) return json({ error: "Today's readings are used up; try again after 00:00 UTC." }, 429);
  const checked = await checkRun(env, submissionId, { force: true });
  if (!checked) return json({ error: "No Interlink run with that id." }, 404);
  const row = await env.DB.prepare("SELECT verify_state AS state, verify_json AS verifyJson FROM leaderboard_submissions WHERE submission_id = ?").bind(submissionId).first();
  const check = parseJsonColumn(row?.verifyJson) || {};
  const reading = check.reading || {};
  const key = (check.differences || []).filter((item) => ["score", "stars", "time"].includes(item.field));
  return json({
    submissionId, state: row?.state ?? null, outcome: checked.outcome,
    reading: reading.at ? {
      via: reading.via || null, read: { result: Boolean(reading.result), battle: Boolean(reading.battle) }, checked: check.checked ?? 0,
      differences: (check.differences || []).length, keyDifferences: key,
      // why a screen gave nothing (for the result screen, the start of the model's answer too)
      why: Object.fromEntries(Object.entries(reading.why || {}).map(([screen, item]) => [screen, screen === "result" ? item
        : { why: item.why, ...(item.messages ? { messages: { why: item.messages.why } } : {}) }])),
    } : null,
    readingsLeftToday: Math.max(0, await aiReadingsLeft(env)),
  });
}

// ---------------------------------------------------------------- linked game characters
async function listCharacters(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  const { results } = await env.DB.prepare(
    `SELECT game_uid AS gameUid, character_name AS name, source, linked_at AS linkedAt, last_seen_at AS lastSeenAt,
       verified_at IS NOT NULL AS verified
     FROM game_characters WHERE discord_id = ? ORDER BY last_seen_at DESC`,
  ).bind(account.discordId).all();
  const main = await mainCharacter(env, account.discordId);
  return json({ characters: (results || []).map((row) => ({ ...row, main: row.gameUid === main?.gameUid })) });
}

// Claims a character for the signed-in account. The desktop meter calls this with the UID it reads from the game's
// own log ("meter"); the website can add one by hand ("manual"). A UID linked to another account is refused.
// the game menu's strip, or the Profile screen's column (about 0.5-1.5 MB as a PNG at 4K); stored in its D1 row, whose
// limit is 2 MB (a larger proof comes as a JPEG from the app)
const MAX_PROOF_BYTES = 1900 * 1000;

// A character link or dispute from the desktop app: JSON {gameUid, name}, or a form with the same fields plus "proof",
// the strip of the game menu showing the name with the UID under it (and "note" on a dispute).
async function readCharacterRequest(request) {
  const type = request.headers.get("content-type") || "";
  if (!type.toLowerCase().startsWith("multipart/form-data")) return { ...(await readJsonBody(request, 1024)), proof: null };
  if (Number(request.headers.get("content-length") || 0) > MAX_PROOF_BYTES + 4096) throw new RangeError("Request body is too large.");
  const form = await request.formData();
  const file = form.get("proof");
  let proof = null;
  if (file && typeof file !== "string") {
    if (!EVIDENCE_TYPES[file.type]) throw new TypeError("Proof must be a JPEG, PNG or WebP image.");
    if (file.size > MAX_PROOF_BYTES) throw new RangeError("Proof image is too large.");
    proof = { bytes: new Uint8Array(await file.arrayBuffer()), type: file.type };
  }
  return { gameUid: form.get("gameUid"), name: form.get("name"), note: form.get("note"), proof };
}

// Every name a UID has gone by (names can be bought), so runs keep going to whoever held the name when they were played.
async function recordCharacterName(env, gameUid, name, verified, now) {
  if (!name) return;
  await env.DB.prepare(
    `INSERT INTO character_names (game_uid, character_name, skeleton, verified, first_seen_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(game_uid, character_name) DO UPDATE SET last_seen_at = excluded.last_seen_at, skeleton = excluded.skeleton,
       verified = MAX(verified, excluded.verified)`,
  ).bind(gameUid, name, nameSkeleton(name), verified ? 1 : 0, now, now).run();
}

// Characters are linked only by the desktop app, from the game itself: the UID from the game's log and the name from the
// game menu, sent with the menu as proof. A proven link takes a UID over from an unproven one; a UID another account
// already proved stays put, and the app offers to send a dispute instead.
async function linkCharacter(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account || !leaderboardAllowed(account, env)) return gatedResponse(account);
  if (!account.viaToken) return json({ error: "Characters are linked by the desktop app when it sees you in game." }, 403);
  let body;
  try {
    body = await readCharacterRequest(request);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const gameUid = boundedText(body.gameUid, 24, /^\d+$/u);
  const name = boundedText(body.name, 40);
  if (!gameUid) return json({ error: "A numeric game UID is required." }, 400);
  if (name === undefined) return json({ error: "Character name is invalid." }, 400);
  const proven = Boolean(body.proof && name);
  const now = Math.floor(Date.now() / 1000);
  const existing = await env.DB.prepare(
    "SELECT discord_id AS discordId, verified_at AS verifiedAt, character_name AS name FROM game_characters WHERE game_uid = ? LIMIT 1",
  ).bind(gameUid).first();
  if (existing && existing.discordId !== account.discordId) {
    if (!proven || existing.verifiedAt) {
      return json({
        error: existing.verifiedAt
          ? "Another account proved this character from the game menu. If it is yours, send a dispute from the app."
          : "This character is linked to another account. Open the game menu (Esc or Start) so the app can prove it is yours.",
        dispute: Boolean(proven && existing.verifiedAt),
      }, 409);
    }
    await env.DB.prepare(
      `UPDATE game_characters SET discord_id = ?, character_name = ?, source = 'meter', linked_at = ?, last_seen_at = ?,
         verified_at = ? WHERE game_uid = ?`,
    ).bind(account.discordId, name, now, now, now, gameUid).run();
  } else if (existing) {
    // a proven name always wins; an unproven reading never renames a proven character
    await env.DB.prepare(
      `UPDATE game_characters SET last_seen_at = ?, source = 'meter',
         character_name = CASE WHEN ? = 1 OR verified_at IS NULL THEN COALESCE(?, character_name) ELSE character_name END,
         verified_at = CASE WHEN ? = 1 THEN ? ELSE verified_at END
       WHERE game_uid = ?`,
    ).bind(now, proven ? 1 : 0, name, proven ? 1 : 0, now, gameUid).run();
  } else {
    await env.DB.prepare(
      `INSERT INTO game_characters (game_uid, discord_id, character_name, source, linked_at, last_seen_at, verified_at)
       VALUES (?, ?, ?, 'meter', ?, ?, ?)`,
    ).bind(gameUid, account.discordId, name, now, now, proven ? now : null).run();
  }
  if (proven) {
    await env.DB.prepare(
      `INSERT INTO character_proofs (game_uid, discord_id, character_name, image, mime, created_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(game_uid) DO UPDATE SET discord_id = excluded.discord_id, character_name = excluded.character_name,
         image = excluded.image, mime = excluded.mime, created_at = excluded.created_at`,
    ).bind(gameUid, account.discordId, name, body.proof.bytes, body.proof.type, now).run();
  }
  if (proven || !existing?.verifiedAt) await recordCharacterName(env, gameUid, name, proven, now);
  const taken = Boolean(existing && existing.discordId !== account.discordId);
  return json({ ok: true, gameUid, name, verified: proven || Boolean(existing?.verifiedAt && !taken), linked: !existing || taken },
    existing && !taken ? 200 : 201);
}

// The game's Profile screen numbers for a character (Collection Progress), sent by the meter when the player opens
// their own Profile, and the character's level (from the EXP card the game shows when you gain EXP), gender (the mark
// after the name on the Profile screen) and server (as the game's settings name it, e.g. "Aniimo-Americas"). Only for
// a character this account proved from the game, and only whole numbers in range. Each send updates what it has.
// The EXP card also gives the progress into that level: exp of expNeeded, kept only as a pair (exp <= expNeeded).
// With them come the ids of the title, avatar frame and badges the character wears (profile-worn.js): a bad one of
// those is left out and the rest is kept.
const CHARACTER_STATS = Object.freeze(["aniimoPoint", "sparklingAniimo", "stylePoints", "prismanaAniimo", "level"]);
const CHARACTER_STAT_MAX = 10_000_000;
const CHARACTER_LEVEL_MAX = 200;

const CHARACTER_GENDERS = Object.freeze(["female", "male"]);

export function cleanCharacterStats(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = {};
  if (raw.gender !== undefined && raw.gender !== null) {
    if (!CHARACTER_GENDERS.includes(raw.gender)) return null;
    out.gender = raw.gender;
  }
  if (raw.server !== undefined && raw.server !== null) {
    const server = boundedText(raw.server, 40, /^[\p{L}\p{N} ._-]+$/u);
    if (!server) return null;
    out.server = server;
  }
  for (const key of CHARACTER_STATS) {
    const value = raw[key];
    if (value === undefined || value === null) continue;
    if (!Number.isInteger(value) || value < 0 || value > CHARACTER_STAT_MAX) return null;
    if (key === "level" && (value < 1 || value > CHARACTER_LEVEL_MAX)) return null;
    out[key] = value;
  }
  // EXP into the level: only as a pair (a lone one is dropped), whole numbers, exp no more than the level needs
  const whole = (value) => Number.isInteger(value) && value >= 0 && value <= CHARACTER_STAT_MAX;
  if (raw.exp != null && raw.expNeeded != null) {
    if (!whole(raw.exp) || !whole(raw.expNeeded) || raw.expNeeded < 1 || raw.exp > raw.expNeeded) return null;
    out.exp = raw.exp;
    out.expNeeded = raw.expNeeded;
  }
  Object.assign(out, cleanWorn(raw));
  return Object.keys(out).length ? out : null;
}

// POST /api/leaderboard/submissions/breaks (the owner, 29 Nov: past runs get the break counter): the desktop app sends,
// once, the break counts its saved fight logs hold for Interlink runs it sent before it sent them with the run.
// {runs: [{clientRunId, breaks (the fight's total), bosses?: [{id, breaks}]}]}, up to 100 runs. Only the sender's own
// runs, and only a count a run doesn't have yet: extra.breaks (the total) and each extra.bosses entry's breaks.
// Nothing else of a run changes. {updated, unknown}: runs changed, and ids with no run of this account.
// ---------------------------------------------------------------- the clips of a run's fight
// aLogs sends short silent clips of every run's fight (10 s each, at random moments) right after the run, one request a
// clip: staff watch them (run_clips, migration 0042), nobody else, and they go after 7 days. From CLIPS_REQUIRED_FROM
// (unix seconds; unset or 0: never) a newly sent run is off the boards until its first clip is here
// (extra.autoHidden "clip"). Runs stored before that are never touched.
const CLIP_KINDS = Object.freeze(["interlink_run", "sim_run", "eggheist_match"]);
// most: a run's clips (an Interlink fight one a minute, a Sim run's newest); an Egg Heist match has one a minute for up
// to 20 minutes (the owner, 5 Dec: the Matches ladder; aLogs EGG_MAX_CLIPS)
// bytes: aLogs records 1080p at 20 a second, about 6 Mbit/s (8 MB for 10 s; at most 8 Mbit/s, 10 MB) since 5 Dec
const CLIP = Object.freeze({ most: 6, bytes: 10 * 1024 * 1024, least: 20 * 1024, keepS: 7 * 86400 });
const CLIP_MOST = Object.freeze({ eggheist_match: 20 });
function clipsRequired(env, kind, now) {
  const from = Number(env.CLIPS_REQUIRED_FROM);
  return CLIP_KINDS.includes(kind) && Number.isFinite(from) && from > 0 && now >= from;
}
async function holdForClip(env, submissionId, kind, now) {
  if (!clipsRequired(env, kind, now)) return false;
  const held = await env.DB.prepare(
    `UPDATE leaderboard_submissions SET status = 'hidden', extra_json = json_set(COALESCE(extra_json, '{}'), '$.autoHidden', 'clip')
     WHERE submission_id = ? AND status = 'visible' AND NOT EXISTS (SELECT 1 FROM run_clips rc WHERE rc.submission_id = leaderboard_submissions.submission_id)`,
  ).bind(submissionId).run();
  return Number(held.meta?.changes || 0) > 0;
}
// POST /api/leaderboard/submissions/clips (the desktop app; multipart: submission { kind, clientRunId, n, at, t }, clip)
async function saveRunClip(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account || !leaderboardAllowed(account, env)) return gatedResponse(account);
  if (!account.viaToken) return json({ error: "Clips are sent by the desktop app." }, 403);
  if (!env.EVIDENCE) return json({ error: "Clips can't be stored now." }, 503);
  if (Number(request.headers.get("content-length") || 0) > CLIP.bytes + 16384) return json({ error: "The clip is too large." }, 413);
  let sent;
  let file;
  try {
    const form = await request.formData();
    sent = JSON.parse(String(form.get("submission") || "{}"));
    file = form.get("clip");
  } catch {
    return json({ error: "Send the clip with its run as a form." }, 400);
  }
  const clientRunId = boundedText(sent?.clientRunId, 120, /^[A-Za-z0-9_.:-]+$/u);
  const n = sent?.n;
  if (!clientRunId || !CLIP_KINDS.includes(sent.kind) || !Number.isInteger(n) || n < 1 || n > (CLIP_MOST[sent.kind] || CLIP.most)) return json({ error: "Which run and which clip?" }, 400);
  if (!file || typeof file === "string" || file.type !== "video/mp4") return json({ error: "The clip must be an MP4." }, 400);
  if (file.size > CLIP.bytes) return json({ error: "The clip is too large." }, 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length < CLIP.least || String.fromCharCode(...bytes.subarray(4, 8)) !== "ftyp") return json({ error: "The clip can't be read." }, 400);
  const row = await env.DB.prepare("SELECT submission_id AS id FROM leaderboard_submissions WHERE ((discord_id = ?1 AND sent_by IS NULL) OR sent_by = ?1) AND kind = ?2 AND client_run_id = ?3")
    .bind(account.discordId, sent.kind, clientRunId).first();
  if (!row) return json({ error: "Run not found." }, 404);
  const whole = (value, max) => (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max ? Math.round(value) : null);
  const key = `evidence/${account.discordId}/${row.id}-clip${n}.mp4`;
  const now = Math.floor(Date.now() / 1000);
  await env.EVIDENCE.put(key, bytes, { httpMetadata: { contentType: "video/mp4" } });
  await env.DB.prepare(`INSERT INTO run_clips (submission_id, n, evidence_key, at, t, bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(submission_id, n) DO UPDATE SET evidence_key = excluded.evidence_key, at = excluded.at, t = excluded.t, bytes = excluded.bytes, created_at = excluded.created_at`)
    .bind(row.id, n, key, whole(sent.at, 1e11), whole(sent.t, 86400), bytes.length, now).run();
  // a run waiting for its clip counts from here (one staff or a check hid stays hidden)
  await env.DB.prepare(`UPDATE leaderboard_submissions SET status = 'visible', extra_json = json_remove(extra_json, '$.autoHidden')
    WHERE submission_id = ? AND status = 'hidden' AND moderation_json IS NULL AND json_extract(extra_json, '$.autoHidden') = 'clip'`).bind(row.id).run();
  return json({ ok: true, submissionId: row.id, ...(await sentRunLink(request, env, row.id)) });
}
async function runClips(env, submissionId) {
  try {
    return (await env.DB.prepare("SELECT n, evidence_key AS key, at, t FROM run_clips WHERE submission_id = ? ORDER BY n").bind(submissionId).all()).results || [];
  } catch (error) {
    console.error("Clips need migration 0042", error);
    return [];
  }
}
// Clips gone with their run or account (where: a run_clips condition), or for their age
async function dropClips(env, where, ...values) {
  const { results } = await env.DB.prepare(`SELECT submission_id AS id, n, evidence_key AS key FROM run_clips WHERE ${where}`).bind(...values).all();
  for (const clip of results || []) {
    if (env.EVIDENCE) await env.EVIDENCE.delete(clip.key);
    await env.DB.prepare("DELETE FROM run_clips WHERE submission_id = ? AND n = ?").bind(clip.id, clip.n).run();
  }
}

async function saveRunBreaks(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account || !leaderboardAllowed(account, env)) return gatedResponse(account);
  if (!account.viaToken) return json({ error: "Break counts are sent by the desktop app." }, 403);
  let body;
  try {
    body = await readJsonBody(request, 64 * 1024);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const count = (value) => (Number.isInteger(value) && value >= 0 && value <= 999 ? value : null);
  const runs = Array.isArray(body?.runs) ? body.runs.slice(0, 100) : null;
  if (!runs) return json({ error: "Send runs: [{ clientRunId, breaks, bosses: [{ id, breaks }] }]." }, 400);
  let updated = 0;
  let unknown = 0;
  for (const sent of runs) {
    const clientRunId = boundedText(sent?.clientRunId, 120, /^[A-Za-z0-9_.:-]+$/u);
    if (!clientRunId) continue;
    const total = count(sent.breaks);
    const bosses = new Map((Array.isArray(sent.bosses) ? sent.bosses.slice(0, 4) : [])
      .filter((boss) => boss && count(boss.breaks) !== null && boss.id !== undefined && boss.id !== null)
      .map((boss) => [String(boss.id), boss.breaks]));
    const { results } = await env.DB.prepare(
      "SELECT submission_id AS id, extra_json AS extraJson FROM leaderboard_submissions WHERE ((discord_id = ?1 AND sent_by IS NULL) OR sent_by = ?1) AND kind = 'interlink_run' AND client_run_id = ?2",
    ).bind(account.discordId, clientRunId).all();
    if (!results?.length) { unknown += 1; continue; }
    for (const row of results) {
      const extra = parseJsonColumn(row.extraJson) || {};
      let changed = false;
      if (total !== null && count(extra.breaks) === null) { extra.breaks = total; changed = true; }
      if (Array.isArray(extra.bosses)) {
        for (const boss of extra.bosses) {
          const add = boss && bosses.get(String(boss.id));
          if (add !== undefined && count(boss.breaks) === null) { boss.breaks = add; changed = true; }
        }
      }
      if (!changed) continue;
      await env.DB.prepare("UPDATE leaderboard_submissions SET extra_json = ? WHERE submission_id = ?").bind(JSON.stringify(extra), row.id).run();
      updated += 1;
    }
  }
  return json({ updated, unknown });
}

async function saveCharacterStats(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account || !leaderboardAllowed(account, env)) return gatedResponse(account);
  if (!account.viaToken) return json({ error: "Profile numbers are sent by the desktop app from the game's Profile screen." }, 403);
  let body;
  try {
    body = await readJsonBody(request, 1024);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const gameUid = boundedText(body.gameUid, 24, /^\d+$/u);
  const stats = cleanCharacterStats(body.stats);
  if (!gameUid) return json({ error: "A numeric game UID is required." }, 400);
  if (!stats) return json({ error: "Stats must be whole numbers (aniimoPoint, sparklingAniimo, stylePoints, prismanaAniimo, level; exp with expNeeded, exp no more than expNeeded), gender female or male, server a name, titles (up to 2 ids), headFrame (an id), shownBadges (4 ids, 0 = empty)." }, 400);
  const owned = await env.DB.prepare(
    "SELECT verified_at AS verifiedAt, stats_json AS statsJson FROM game_characters WHERE game_uid = ? AND discord_id = ?",
  ).bind(gameUid, account.discordId).first();
  if (!owned?.verifiedAt) return json({ error: "Prove this character from the game first (open the game menu or your Profile)." }, 409);
  let saved = null;
  try { saved = owned.statsJson ? cleanCharacterStats(JSON.parse(owned.statsJson)) : null; } catch { saved = null; }
  const merged = { ...saved, ...stats };        // the level and the Profile screen's numbers arrive separately
  // a new level without its EXP: the old level's EXP no longer applies
  if (stats.level !== undefined && stats.exp === undefined && stats.level !== saved?.level) {
    delete merged.exp;
    delete merged.expNeeded;
  }
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare("UPDATE game_characters SET stats_json = ?, stats_at = ? WHERE game_uid = ? AND discord_id = ?")
    .bind(JSON.stringify(merged), now, gameUid, account.discordId).run();
  // the numbers are saved either way: without the day's row only "how much they grew" misses a step
  await keepNumbers(env, gameUid, { sent: stats, before: saved, after: merged, now })
    .catch((error) => console.error("Keeping the day's profile numbers failed", error));
  return json({ ok: true, gameUid, stats: merged });
}

// Online / AFK, sent by the aLogs app while the game runs: every 2 minutes and on each change, "offline" when the game
// closes. Only for a character this account proved, and only counted for PRESENCE_FRESH_S, so a PC that drops off
// shows offline on its own.
const PRESENCE_STATES = Object.freeze(["online", "afk", "offline"]);
const PRESENCE_FRESH_S = 300;

async function saveCharacterPresence(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account || !leaderboardAllowed(account, env)) return gatedResponse(account);
  if (!account.viaToken) return json({ error: "Online status is sent by the desktop app." }, 403);
  let body;
  try {
    body = await readJsonBody(request, 512);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const gameUid = boundedText(body.gameUid, 24, /^\d+$/u);
  if (!gameUid || !PRESENCE_STATES.includes(body.state)) return json({ error: "Send gameUid and state: online, afk or offline." }, 400);
  const owned = await env.DB.prepare(
    `SELECT gc.verified_at AS verifiedAt, COALESCE(p.show_presence, 1) AS shown
     FROM game_characters gc LEFT JOIN profiles p ON p.discord_id = gc.discord_id WHERE gc.game_uid = ? AND gc.discord_id = ?`,
  ).bind(gameUid, account.discordId).first();
  if (!owned?.verifiedAt) return json({ error: "Prove this character from the game first (open the game menu or your Profile)." }, 409);
  if (Number(owned.shown) !== 1) return json({ ok: true, state: body.state, shown: false });   // turned off: not kept
  await env.DB.prepare("UPDATE game_characters SET presence_state = ?, presence_at = ? WHERE game_uid = ? AND discord_id = ?")
    .bind(body.state, Math.floor(Date.now() / 1000), gameUid, account.discordId).run();
  return json({ ok: true, state: body.state, shown: true });
}

// Settings the website and the aLogs app share, kept with the account so changing one changes both: "Show my online
// status" (also in Edit profile), the theme (a preset id, or "custom" with its colours) and the display language (in
// preferences_json, as the theme: no column of its own). Signed in either way: the site's session or the app's
// desktop token. GET -> { showPresence, theme, nameShown, language }; POST (or PUT) sends any of them. Turning the
// online status off also drops what was kept.
const THEME_ID = /^[a-z0-9-]{1,24}$/u;
const THEME_COLOUR = /^#[0-9a-f]{6}$/iu;
// The display language: one of the game's 13, as public/explorer/localization.js codes them (aLogs' docs/languages.md)
const ACCOUNT_LANGUAGES = Object.freeze(["en", "de-DE", "es-ES", "fr-FR", "id-ID", "zh-CN", "zh-TW", "ja", "ko", "pt-PT", "ru-RU", "th-TH", "vi-VN"]);
function languageOf(prefs) {
  try {
    const language = JSON.parse(prefs || "{}").language;
    return ACCOUNT_LANGUAGES.includes(language) ? language : null;
  } catch {
    return null;
  }
}

export function cleanTheme(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !THEME_ID.test(String(raw.id || ""))) return null;
  const theme = { id: raw.id };
  if (raw.custom !== undefined && raw.custom !== null) {
    if (typeof raw.custom !== "object" || Array.isArray(raw.custom)) return null;
    const entries = Object.entries(raw.custom);
    if (entries.length > 16 || !entries.every(([key, value]) => /^[A-Za-z]{1,24}$/u.test(key) && THEME_COLOUR.test(String(value)))) return null;
    theme.custom = Object.fromEntries(entries);
  }
  return theme;
}

// How the player likes an Aniimo's page in the AniiLogs: its stats as a chart or bars, the damage it takes as a chart
// or a table, for PvE or PvP.
const ANIILOG_CHOICES = Object.freeze({ statView: ["chart", "bars"], matchupView: ["chart", "table"], matchupMode: ["pve", "pvp"] });
// The known choices of what's stored or sent; null when something sent isn't one of them.
function aniilogChoices(value, strict = false) {
  const entries = value && typeof value === "object" && !Array.isArray(value) ? Object.entries(value) : null;
  if (!entries) return strict ? null : {};
  const known = entries.filter(([key, choice]) => Object.hasOwn(ANIILOG_CHOICES, key) && ANIILOG_CHOICES[key].includes(choice));
  return strict && (!known.length || known.length < entries.length) ? null : Object.fromEntries(known);
}

async function accountPreferences(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  if (request.method === "POST" || request.method === "PUT") {
    if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
    let body;
    try {
      body = await readJsonBody(request, 2048);
    } catch (error) {
      return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
    }
    for (const key of ["showPresence", "runsPublic", "findableByName", "listedInSearch"]) {
      if (body[key] !== undefined && typeof body[key] !== "boolean") return json({ error: `${key} must be true or false.` }, 400);
    }
    if (body.nameShown !== undefined && !NAME_CHOICES.includes(body.nameShown)) return json({ error: "nameShown must be game or discord." }, 400);
    if (body.visibility !== undefined && !["public", "private", "custom"].includes(body.visibility)) {
      return json({ error: "visibility must be public, private or custom." }, 400);
    }
    if (body.publicParts !== undefined && (!Array.isArray(body.publicParts) || !body.publicParts.every((part) => PROFILE_PARTS.includes(part)))) {
      return json({ error: `publicParts must list some of: ${PROFILE_PARTS.join(", ")}.` }, 400);
    }
    const theme = body.theme === undefined ? undefined : cleanTheme(body.theme);
    if (theme === null) return json({ error: "theme must be { id, custom? } with #rrggbb colours." }, 400);
    if (body.language !== undefined && !ACCOUNT_LANGUAGES.includes(body.language)) {
      return json({ error: `language must be one of ${ACCOUNT_LANGUAGES.join(", ")}.` }, 400);
    }
    const aniilog = body.aniilog === undefined ? undefined : aniilogChoices(body.aniilog, true);
    if (aniilog === null) return json({ error: "aniilog must be { statView: chart or bars, matchupView: chart or table, matchupMode: pve or pvp }." }, 400);
    const now = Math.floor(Date.now() / 1000);
    if (aniilog) {   // the choices not sent stay as they are
      // (and with nothing new nothing is written: a changed profile has the boards worked out again, board_version)
      await env.DB.prepare(`UPDATE profiles SET preferences_json = json_patch(COALESCE(preferences_json, '{}'), ?1), updated_at = ?2
        WHERE discord_id = ?3 AND json_patch(COALESCE(preferences_json, '{}'), ?1) IS NOT preferences_json`)
        .bind(JSON.stringify({ aniilog }), now, account.discordId).run();
    }
    if (typeof body.showPresence === "boolean") {
      await env.DB.prepare("UPDATE profiles SET show_presence = ?, updated_at = ? WHERE discord_id = ?")
        .bind(body.showPresence ? 1 : 0, now, account.discordId).run();
      if (!body.showPresence) {
        await env.DB.prepare("UPDATE game_characters SET presence_state = NULL, presence_at = NULL WHERE discord_id = ?").bind(account.discordId).run();
      }
    }
    if (theme) {
      await env.DB.prepare("UPDATE profiles SET preferences_json = json_set(COALESCE(preferences_json, '{}'), '$.theme', json(?)), updated_at = ? WHERE discord_id = ?")
        .bind(JSON.stringify(theme), now, account.discordId).run();
    }
    if (body.nameShown !== undefined) await saveNameShown(env, account.discordId, body.nameShown);
    if (body.visibility !== undefined) await saveVisibility(env, account.discordId, body.visibility, body.publicParts, now);
    // Edit profile's other switches: My runs public, found by the display name, listed in search engines
    if (typeof body.runsPublic === "boolean") {
      await env.DB.prepare("UPDATE profiles SET preferences_json = json_set(COALESCE(preferences_json, '{}'), '$.runsPublic', json(?)), updated_at = ? WHERE discord_id = ?")
        .bind(body.runsPublic ? "true" : "false", now, account.discordId).run();
    }
    if (typeof body.findableByName === "boolean") {
      await env.DB.prepare("UPDATE profiles SET findable_by_name = ?, updated_at = ? WHERE discord_id = ?").bind(body.findableByName ? 1 : 0, now, account.discordId).run();
    }
    if (typeof body.listedInSearch === "boolean") {
      await env.DB.prepare("UPDATE profiles SET listed_in_search = ?, updated_at = ? WHERE discord_id = ?").bind(body.listedInSearch ? 1 : 0, now, account.discordId).run();
    }
    if (body.language !== undefined) {
      await env.DB.prepare("UPDATE profiles SET preferences_json = json_set(COALESCE(preferences_json, '{}'), '$.language', ?), updated_at = ? WHERE discord_id = ?")
        .bind(body.language, now, account.discordId).run();
    }
  }
  const row = await env.DB.prepare(`SELECT show_presence AS showPresence, is_public AS isPublic, findable_by_name AS findableByName,
    listed_in_search AS listedInSearch, preferences_json AS prefs FROM profiles WHERE discord_id = ?`)
    .bind(account.discordId).first();
  let theme = null;
  try { theme = cleanTheme(JSON.parse(row?.prefs || "{}").theme); } catch { theme = null; }
  let aniilog = {};
  try { aniilog = aniilogChoices(JSON.parse(row?.prefs || "{}").aniilog); } catch { aniilog = {}; }
  // who can see the profile; Custom's parts without My runs, which keeps its own switch (runsPublic)
  const { mode, parts, runsPublic } = profileVisibility(row?.isPublic, row?.prefs);
  return json({ showPresence: Number(row?.showPresence ?? 1) === 1, theme, nameShown: nameShownOf(row?.prefs), language: languageOf(row?.prefs), aniilog,
    visibility: mode, publicParts: parts.filter((part) => part !== "history"), runsPublic: Boolean(runsPublic),
    findableByName: Number(row?.findableByName || 0) === 1, listedInSearch: Number(row?.listedInSearch ?? 1) === 1 });
}

// The profile's presence: "online" if any of its characters is, else "afk", else "offline" (the game or aLogs isn't
// running: either way nothing was heard for 5 minutes); null for a profile with no character yet, or whose owner turned
// it off (Edit profile > Show my online status).
async function profilePresence(env, discordId) {
  const row = await env.DB.prepare(
    `SELECT (SELECT COALESCE(show_presence, 1) FROM profiles WHERE discord_id = ?1) AS shown,
            (SELECT presence_state FROM game_characters
             WHERE discord_id = ?1 AND presence_at > ?2 AND presence_state IN ('online', 'afk')
             ORDER BY presence_state = 'online' DESC LIMIT 1) AS state,
            (SELECT COUNT(*) FROM game_characters WHERE discord_id = ?1) AS characters`,
  ).bind(discordId, Math.floor(Date.now() / 1000) - PRESENCE_FRESH_S).first();
  if (row && row.shown !== null && Number(row.shown) !== 1) return null;
  return row?.state || (Number(row?.characters) ? "offline" : null);
}

// A character's level, gender and server as the profile lists them (only what's known).
function characterDetails(row) {
  return {
    ...(Number.isInteger(row.level) ? { level: row.level } : {}),
    ...(CHARACTER_GENDERS.includes(row.gender) ? { gender: row.gender } : {}),
    ...(typeof row.server === "string" && row.server ? { server: row.server } : {}),
    ...(Number.isInteger(row.exp) && Number.isInteger(row.expNeeded) && row.expNeeded > 0 ? { exp: row.exp, expNeeded: row.expNeeded } : {}),
  };
}

// The main character's stats, for a profile: { gameStats: {aniimoPoint, ..., seenAt, growth?} or null, worn: its title, avatar
// frame and badges or null }.
async function characterStats(env, main) {
  const none = { gameStats: null, worn: null };
  if (!main?.gameUid) return none;
  const row = await env.DB.prepare("SELECT stats_json AS statsJson, stats_at AS statsAt FROM game_characters WHERE game_uid = ?")
    .bind(main.gameUid).first();
  if (!row?.statsJson) return none;
  try {
    const stats = cleanCharacterStats(JSON.parse(row.statsJson));
    if (!stats) return none;
    const numbers = statsWithoutWorn(stats);
    const growth = await numbersGrowth(env, main.gameUid, numbers, Math.floor(Date.now() / 1000))
      .catch((error) => { console.error("Reading how the profile numbers grew failed", error); return null; });
    return { gameStats: Object.keys(numbers).length ? { ...numbers, seenAt: Number(row.statsAt) || null, ...(growth ? { growth } : {}) } : null, worn: wornForProfile(stats) };
  } catch {
    return none;
  }
}
// For visitors: the numbers alone. The level, gender and server are the characters' (the "about" part), not the collection's.
const PROFILE_SCREEN_NUMBERS = Object.freeze(["aniimoPoint", "sparklingAniimo", "stylePoints", "prismanaAniimo"]);
function profileScreenNumbers(stats) {
  const shown = PROFILE_SCREEN_NUMBERS.filter((key) => stats?.[key] !== undefined).map((key) => [key, stats[key]]);
  return shown.length ? { ...Object.fromEntries(shown), seenAt: stats.seenAt, ...(stats.growth ? { growth: stats.growth } : {}) } : null;
}

// "That character is mine": a player whose proof was refused because another account proved the UID first sends their
// own proof and an optional note. Nothing changes until a developer compares the two proofs.
async function disputeCharacter(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account || !leaderboardAllowed(account, env)) return gatedResponse(account);
  if (!account.viaToken) return json({ error: "Disputes are sent from the desktop app, with the game menu as proof." }, 403);
  let body;
  try {
    body = await readCharacterRequest(request);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const gameUid = boundedText(body.gameUid, 24, /^\d+$/u);
  const name = boundedText(body.name, 40);
  const note = boundedText(body.note, 500);
  if (!gameUid || !name || note === undefined) return json({ error: "A UID, a name and an optional short note are required." }, 400);
  if (!body.proof) return json({ error: "A dispute needs the game menu as proof." }, 400);
  const owner = await env.DB.prepare("SELECT discord_id AS discordId FROM game_characters WHERE game_uid = ?").bind(gameUid).first();
  if (!owner || owner.discordId === account.discordId) return json({ error: "This character isn't held by another account." }, 409);
  const open = await env.DB.prepare(
    "SELECT dispute_id AS id FROM character_disputes WHERE game_uid = ? AND discord_id = ? AND status = 'open'",
  ).bind(gameUid, account.discordId).first();
  if (open) return json({ ok: true, disputeId: open.id, alreadyOpen: true });
  const now = Math.floor(Date.now() / 1000);
  const result = await env.DB.prepare(
    `INSERT INTO character_disputes (game_uid, discord_id, character_name, note, image, mime, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'open', ?) RETURNING dispute_id AS id`,
  ).bind(gameUid, account.discordId, name, note, body.proof.bytes, body.proof.type, now).first();
  return json({ ok: true, disputeId: result?.id ?? null }, 201);
}

async function developerAccount(request, env) {
  const account = await currentAccount(request, env);
  return account?.developerModeAvailable ? account : null;
}

// Developers: the disputes players sent, newest first, with who holds each UID now.
async function listCharacterDisputes(request, env) {
  if (!await developerAccount(request, env)) return json({ error: "Developer access required." }, 403);
  const { results } = await env.DB.prepare(
    `SELECT d.dispute_id AS id, d.game_uid AS gameUid, d.character_name AS name, d.note, d.status, d.created_at AS createdAt,
       d.resolved_at AS resolvedAt, du.discord_username AS claimant, d.discord_id AS claimantId,
       gc.character_name AS holderName, hu.discord_username AS holder, gc.discord_id AS holderId, gc.verified_at AS holderVerifiedAt
     FROM character_disputes d
     JOIN users du ON du.discord_id = d.discord_id
     LEFT JOIN game_characters gc ON gc.game_uid = d.game_uid
     LEFT JOIN users hu ON hu.discord_id = gc.discord_id
     ORDER BY d.status = 'open' DESC, d.created_at DESC LIMIT 100`,
  ).all();
  return json({ disputes: results || [] });
}

// Developers: one proof image - a dispute's ("dispute") or the one the current holder sent ("holder").
async function characterProofImage(request, env, which, id) {
  if (!await developerAccount(request, env)) return json({ error: "Developer access required." }, 403);
  const row = which === "dispute"
    ? await env.DB.prepare("SELECT image, mime FROM character_disputes WHERE dispute_id = ?").bind(Number(id)).first()
    : await env.DB.prepare("SELECT image, mime FROM character_proofs WHERE game_uid = ?").bind(String(id)).first();
  if (!row) return json({ error: "Proof not found." }, 404);
  return new Response(row.image, { headers: { "content-type": row.mime, "cache-control": "private, no-store" } });
}

// Developers: grant a dispute (the UID moves to the player who sent it, with their proof) or reject it.
async function resolveCharacterDispute(request, env, id) {
  if (!browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  if (!await developerAccount(request, env)) return json({ error: "Developer access required." }, 403);
  let body;
  try {
    body = await readJsonBody(request, 256);
  } catch (error) {
    return json({ error: error.message }, 400);
  }
  if (body.action === "transfer") return transferAccount(request, env, id, body);
  if (!["grant", "reject"].includes(body.action)) return json({ error: "action must be grant, reject or transfer." }, 400);
  const dispute = await env.DB.prepare(
    "SELECT game_uid AS gameUid, discord_id AS discordId, character_name AS name, image, mime, status FROM character_disputes WHERE dispute_id = ?",
  ).bind(Number(id)).first();
  if (!dispute) return json({ error: "Dispute not found." }, 404);
  if (dispute.status !== "open") return json({ error: "This dispute is already resolved." }, 409);
  const now = Math.floor(Date.now() / 1000);
  if (body.action === "grant") {
    await env.DB.prepare(
      `UPDATE game_characters SET discord_id = ?, character_name = ?, source = 'meter', linked_at = ?, last_seen_at = ?,
         verified_at = ? WHERE game_uid = ?`,
    ).bind(dispute.discordId, dispute.name, now, now, now, dispute.gameUid).run();
    await env.DB.prepare(
      `INSERT INTO character_proofs (game_uid, discord_id, character_name, image, mime, created_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(game_uid) DO UPDATE SET discord_id = excluded.discord_id, character_name = excluded.character_name,
         image = excluded.image, mime = excluded.mime, created_at = excluded.created_at`,
    ).bind(dispute.gameUid, dispute.discordId, dispute.name, dispute.image, dispute.mime, now).run();
    await recordCharacterName(env, dispute.gameUid, dispute.name, true, now);
  }
  await env.DB.prepare("UPDATE character_disputes SET status = ?, resolved_at = ? WHERE dispute_id = ?")
    .bind(body.action === "grant" ? "granted" : "rejected", now, Number(id)).run();
  return json({ ok: true, status: body.action === "grant" ? "granted" : "rejected" });
}

// Transfer everything (administrators and the owner): a dispute whose claimant is the same player on another Discord
// account (12 Nov: aLogs signed in with a second Discord account, so 26 runs and the character sat on that one). The
// holder's whole AniiLogs account moves to the claimant - every character, run, picture, progress, photo and map
// share - and the claim is forced again: each character stays linked to the claimant but unproven until aLogs, signed
// in as the claimant, sees the game menu, and the holder's aLogs sign-ins are signed out. The holder keeps an empty
// profile. A run the claimant already has (same kind and run id) stays as theirs; the holder's copy stays behind.
async function disputeTransfer(env, id) {
  const dispute = await env.DB.prepare(
    `SELECT d.game_uid AS gameUid, d.discord_id AS toId, d.status, gc.discord_id AS fromId,
       tu.discord_username AS toName, fu.discord_username AS fromName
     FROM character_disputes d JOIN users tu ON tu.discord_id = d.discord_id
     LEFT JOIN game_characters gc ON gc.game_uid = d.game_uid LEFT JOIN users fu ON fu.discord_id = gc.discord_id
     WHERE d.dispute_id = ?`,
  ).bind(Number(id)).first();
  if (!dispute) return { error: json({ error: "Dispute not found." }, 404) };
  if (dispute.status !== "open") return { error: json({ error: "This dispute is already resolved." }, 409) };
  if (!dispute.fromId || dispute.fromId === dispute.toId) return { error: json({ error: "Nobody else holds this character now." }, 409) };
  return { dispute };
}

async function transferCounts(env, fromId) {
  const count = (sql) => env.DB.prepare(sql).bind(fromId).first().then((row) => Number(row?.n || 0));
  return {
    characters: await count("SELECT COUNT(*) AS n FROM game_characters WHERE discord_id = ?"),
    runs: await count("SELECT COUNT(*) AS n FROM leaderboard_submissions WHERE discord_id = ?"),
    photos: await count("SELECT COUNT(*) AS n FROM profile_photos WHERE discord_id = ?"),
    mapShares: await count("SELECT COUNT(*) AS n FROM map_shares WHERE creator_discord_id = ?"),
    appSignIns: await count("SELECT COUNT(*) AS n FROM leaderboard_tokens WHERE discord_id = ?"),
  };
}

// GET: what a transfer would move, for the confirmation.
async function transferPreview(request, env, id) {
  const account = await currentAccount(request, env);
  if (!can(account, "accounts.transfer")) return json({ error: "Administrator access required." }, 403);
  const { dispute, error } = await disputeTransfer(env, id);
  if (error) return error;
  return json({ from: dispute.fromName, to: dispute.toName, ...await transferCounts(env, dispute.fromId) });
}

async function transferAccount(request, env, id, body) {
  const account = await currentAccount(request, env);
  if (!can(account, "accounts.transfer")) return json({ error: "Administrator access required." }, 403);
  if (body.confirm !== "TRANSFER") return json({ error: "Type TRANSFER to confirm." }, 400);
  const { dispute, error } = await disputeTransfer(env, id);
  if (error) return error;
  const { fromId, toId } = dispute;
  const counts = await transferCounts(env, fromId);
  const now = Math.floor(Date.now() / 1000);
  const move = (sql) => env.DB.prepare(sql).bind(toId, fromId);
  await env.DB.batch([
    move("UPDATE OR IGNORE leaderboard_submissions SET discord_id = ? WHERE discord_id = ?"),
    env.DB.prepare("UPDATE game_characters SET discord_id = ?, verified_at = NULL, linked_at = ? WHERE discord_id = ?").bind(toId, now, fromId),
    move("UPDATE character_proofs SET discord_id = ? WHERE discord_id = ?"),
    move("UPDATE character_progress SET discord_id = ? WHERE discord_id = ?"),
    move("UPDATE OR IGNORE profile_photos SET discord_id = ? WHERE discord_id = ?"),
    // cloud map progress: the claimant's own stays if they have one
    move("UPDATE OR IGNORE progress_snapshots SET discord_id = ? WHERE discord_id = ?"),
    move("UPDATE map_shares SET creator_discord_id = ? WHERE creator_discord_id = ?"),
    env.DB.prepare("DELETE FROM leaderboard_tokens WHERE discord_id = ?").bind(fromId),
    env.DB.prepare("UPDATE character_disputes SET status = 'granted', resolved_at = ? WHERE dispute_id = ?").bind(now, Number(id)),
  ]);
  return json({ ok: true, status: "granted", transferred: counts });
}

async function unlinkCharacter(request, env, gameUid) {
  const account = await leaderboardAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const result = await env.DB.prepare(
    "DELETE FROM game_characters WHERE game_uid = ? AND (discord_id = ? OR ? = 1)",
  ).bind(gameUid, account.discordId, account.developerModeAvailable ? 1 : 0).run();
  if (Number(result.meta?.changes || 0) < 1) return json({ error: "Character not found." }, 404);
  // (its Battle Parties and its Aniimo go with it; were that to fail, nobody would see them: ownBattleParties, readOwnAniimo)
  await env.DB.batch([
    env.DB.prepare("DELETE FROM battle_parties WHERE game_uid = ?").bind(gameUid),
    env.DB.prepare("DELETE FROM own_aniimo WHERE game_uid = ?").bind(gameUid),
  ]).catch((error) => console.error("Deleting an unlinked character's Battle Parties and Aniimo failed", error));
  return json({ ok: true });
}

// Developers settle disputes: move a UID to the account that really owns it.
async function reassignCharacter(request, env, gameUid) {
  if (!browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await currentAccount(request, env);
  if (!account?.developerModeAvailable) return json({ error: "Developer access required." }, 403);
  let body;
  try {
    body = await readJsonBody(request, 512);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const discordId = String(body.discordId || "");
  if (!/^\d{15,22}$/u.test(discordId)) return json({ error: "A valid Discord user ID is required." }, 400);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    `INSERT INTO game_characters (game_uid, discord_id, character_name, source, linked_at, last_seen_at)
     VALUES (?, ?, NULL, 'manual', ?, ?)
     ON CONFLICT(game_uid) DO UPDATE SET discord_id = excluded.discord_id, linked_at = excluded.linked_at`,
  ).bind(gameUid, discordId, now, now).run();
  return json({ ok: true, gameUid, discordId });
}

// Builds the WHERE clause shared by entries and facets from query parameters (all values are bound).
// weeks: the Interlink weeks, for a boss filter that means one of a boss's fights.
function leaderboardFilters(params, { includeHidden = false, weeks = [] } = {}) {
  const where = [];
  const binds = [];
  const kind = String(params.get("kind") || "");
  if (LEADERBOARD_KINDS[kind]) {
    where.push("s.kind = ?");
    binds.push(kind);
    if (kind === "eggheist_season") where.push("s.cycle IS NOT NULL");   // early builds sent standings without the season
  } else {
    const mode = LEADERBOARD_MODES.includes(params.get("mode")) ? params.get("mode") : "interlink";
    where.push("s.mode = ?");
    binds.push(mode);
  }
  if (!includeHidden) where.push("s.status = 'visible'");
  const exact = [["cycle", "s.cycle"], ["boss", "s.boss_id"], ["uid", "s.game_uid"], ["server", "s.server"], ["difficulty", "s.difficulty"], ["trial", "s.trial"]];
  for (const [name, column] of exact) {
    let value = String(params.get(name) || "").trim();
    if (name === "trial") value = simElement(value) || value;         // "Training of Water" or "Water"
    const fight = name === "boss" && value ? fightSql(fightsOf(weeks), value, { boss: "s.boss_id", cycle: "s.cycle" }, params.get("cycle")) : null;
    if (fight) where.push(fight);
    else if (value && value.length <= 40) {
      where.push(`${column} = ?`);
      binds.push(value);
    }
  }
  // Holo-Battle Sim: one Training Style, as the game's own leaderboard tabs them (from aLogs' extra.setup)
  const style = String(params.get("style") || "");
  if (SIM_RULES.styles.includes(style)) {
    where.push("json_extract(s.extra_json, '$.setup.style') = ?");
    binds.push(style);
  }
  const integers = [["level", "s.boss_level"], ["party", "s.party_size"]];
  for (const [name, column] of integers) {
    const value = Number(params.get(name));
    if (params.get(name) && Number.isInteger(value)) {
      where.push(`${column} = ?`);
      binds.push(value);
    }
  }
  if (params.get("cleared") === "1") where.push("s.cleared = 1");
  const ranges = [["minScore", "s.score >= ?"], ["maxTime", "s.clear_time_s <= ?"], ["minFloors", "s.floors >= ?"]];
  for (const [name, clause] of ranges) {
    const value = Number(params.get(name));
    if (params.get(name) && Number.isFinite(value)) {
      where.push(clause);
      binds.push(value);
    }
  }
  const players = searchParts(params.get("player")).map((player) => player.slice(0, 40));
  if (players.length) {
    where.push(`(${players.map(() => "gc.character_name LIKE ? ESCAPE '\\' OR s.players_json LIKE ? ESCAPE '\\'").join(" OR ")})`);
    for (const player of players) {
      const like = `%${player.replace(/[\\%_]/gu, (character) => `\\${character}`)}%`;
      binds.push(like, like);
    }
  }
  const buff = String(params.get("buff") || "").trim().slice(0, 80);
  if (buff) {
    where.push("s.buffs_json LIKE ? ESCAPE '\\'");
    binds.push(`%"name":"${JSON.stringify(buff).slice(1, -1).replace(/[\\%_]/gu, (character) => `\\${character}`)}"%`);
  }
  return { where, binds, kind };
}

function parseJsonColumn(value) {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

// Every Interlink run counts for each real player in it, not only the one who sent it: one row per submission for its
// sender (who = their account), plus one per non-AI teammate the sender's app saw on the prep screen. A teammate's row
// belongs to an account only through the teammate's UID recorded with the run (proven by that player in their own game
// menu); a name alone never claims anything - names can be bought, given up and imitated - so without a UID the row
// stays under the name ("name:<name>") for good. The sender's own slot is marked self by the app and isn't counted twice.
// kinds: SQL strings, only runs of those kinds (the same rows a filter on s.kind would leave, without working out the rest)
const creditedRuns = (kinds = null) => `( ${KEPT}
  SELECT c.*, c.discord_id AS who, NULL AS teammate, NULL AS teammate_uid,
    (SELECT json_extract(me.value, '$.avgDps') FROM json_each(c.players_json) me WHERE json_extract(me.value, '$.self') = 1) AS p_dps, (SELECT json_extract(me.value, '$.breakValue') FROM json_each(c.players_json) me WHERE json_extract(me.value, '$.self') = 1) AS p_break,
    (SELECT json_extract(me.value, '$.damageTaken') FROM json_each(c.players_json) me WHERE json_extract(me.value, '$.self') = 1) AS p_taken, (SELECT json_extract(me.value, '$.heal') FROM json_each(c.players_json) me WHERE json_extract(me.value, '$.self') = 1) AS p_heal,
    NULL AS seen_uid
  FROM leaderboard_submissions c WHERE ${ON_BOARDS("c")}${kinds ? ` AND c.kind IN (${kinds})` : ""}
  UNION ALL
  SELECT * FROM (
    SELECT c.*, COALESCE(
        (SELECT gc2.discord_id FROM game_characters gc2
         WHERE gc2.game_uid = json_extract(pl.value, '$.uid')
           AND (gc2.verified_at IS NOT NULL OR json_extract(pl.value, '$.confirmed') = 1)),
        'name:' || lower(json_extract(pl.value, '$.name'))) AS who,
      json_extract(pl.value, '$.name') AS teammate,
      (SELECT gc3.game_uid FROM game_characters gc3
       WHERE gc3.game_uid = json_extract(pl.value, '$.uid')
         AND (gc3.verified_at IS NOT NULL OR json_extract(pl.value, '$.confirmed') = 1)) AS teammate_uid,
      json_extract(pl.value, '$.avgDps') AS p_dps, json_extract(pl.value, '$.breakValue') AS p_break,
      json_extract(pl.value, '$.damageTaken') AS p_taken, json_extract(pl.value, '$.heal') AS p_heal,
      -- the UID the run's evidence put on the seat (a copy, a note, a player card seen: confirmed), shown on the boards
      -- even when that player has no aLogs account (owner, 17 Dec); it never claims the row (who stays the name)
      CASE WHEN json_extract(pl.value, '$.confirmed') = 1 THEN CAST(json_extract(pl.value, '$.uid') AS TEXT) END AS seen_uid
    FROM leaderboard_submissions c, json_each(c.players_json) pl
    WHERE c.kind = 'interlink_run' AND ${ON_BOARDS("c")}${kinds ? ` AND c.kind IN (${kinds})` : ""} AND NOT ${botSql("pl", "c")}
      AND COALESCE(json_extract(pl.value, '$.self'), 0) = 0 AND json_extract(pl.value, '$.name') IS NOT NULL
      -- a name no copy of the run agrees on and no Party screen shows (settledRun): on no board, Show unlinked included
      AND COALESCE(json_extract(pl.value, '$.unsettled'), 0) = 0
      -- older apps don't mark the sender's own slot: skip the slot with the sender's linked character name
      AND json_extract(pl.value, '$.name') <> COALESCE(
        (SELECT character_name FROM game_characters me WHERE me.game_uid = c.game_uid AND me.discord_id = c.discord_id), '')
        COLLATE NOCASE
  ) WHERE who <> discord_id
)`;
const CREDITED_RUNS = creditedRuns();


// The boards only list players with a name: a teammate's name from the run, or a character the sender's account linked.
// A record from an account with no character yet (its app couldn't read the name) stays saved and shows up under the
// name once that player's app links one - nobody is listed as a generic "Pathfinder".
const NAMED_ON_BOARDS = "(s.teammate IS NOT NULL OR EXISTS (SELECT 1 FROM game_characters named WHERE named.discord_id = s.who AND named.character_name IS NOT NULL))";
// By default the boards list linked players only: an aLogs account with a character, and a teammate whose UID a run
// recorded. "Show unlinked" (?unlinked=1) adds everyone else - a teammate known only by the name read off the screen,
// and an account whose app never read its character's name - so doubles and misread names can be found (the owner,
// 6 Nov).
function onBoards(unlinked, alias = "s") {
  const named = NAMED_ON_BOARDS.replaceAll("s.who", `${alias}.who`).replaceAll("s.teammate", `${alias}.teammate`);
  return unlinked ? "1 = 1" : `(${named} AND ${alias}.who NOT LIKE 'name:%')`;
}

// D1 takes at most 100 bound values per query: a long IN (...) list is asked in chunks and the rows put together.
// build(placeholders) returns the SQL with the list's "?, ?, ..." in place; the list's values are its only binds.
const D1_IN_CHUNK = 90;
async function allIn(env, values, build) {
  const rows = [];
  for (let i = 0; i < values.length; i += D1_IN_CHUNK) {
    const chunk = values.slice(i, i + D1_IN_CHUNK);
    const { results } = await env.DB.prepare(build(chunk.map(() => "?").join(", "))).bind(...chunk).all();
    rows.push(...(results || []));
  }
  return rows;
}

// Whether a name nobody claimed looks like a claimed character's name (same skeleton): the boards mark it, since only a
// UID tells two such players apart. A name is never matched to a UID - only a UID recorded with the run is.
async function nameIdentities(env, names) {
  const list = [...new Set(names.filter(Boolean).map((name) => String(name)))].slice(0, 300);
  const skeletons = [...new Set(list.map(nameSkeleton))];
  const rows = await allIn(env, skeletons, (list) =>
    `SELECT cn.character_name AS name, cn.skeleton, cn.game_uid AS gameUid, cn.verified, cn.last_seen_at AS lastSeenAt
     FROM character_names cn JOIN game_characters gc ON gc.game_uid = cn.game_uid
     WHERE cn.skeleton IN (${list})`);
  return (name) => {
    if (!name) return { lookalike: false };
    const skeleton = nameSkeleton(name);
    const same = rows.filter((row) => row.skeleton === skeleton);
    const exact = same.filter((row) => String(row.name).toLowerCase() === String(name).toLowerCase())
      .sort((a, b) => b.verified - a.verified || b.lastSeenAt - a.lastSeenAt)[0];
    return { lookalike: same.length > 0 && !exact };
  };
}

// Party members are matched to accounts by character name (names are unique in the game). Only members whose owner
// made their profile public get a link; everyone else, and AI teammates, show as plain names.
async function partyProfiles(env, rows) {
  const names = new Set();
  const shown = [];
  for (const row of rows) {
    for (const player of parseJsonColumn(row.players_json) || []) {
      if (player?.name && !slotIsBot(player, parseJsonColumn(row.extra_json)?.lineup)) { names.add(String(player.name).toLowerCase()); shown.push(String(player.name)); }
    }
  }
  const identities = await nameIdentities(env, shown);
  if (!names.size) return Object.assign(new Map(), { identities });
  const list = [...names].slice(0, 200);
  const results = await allIn(env, list, (names) =>
    `SELECT lower(gc.character_name) AS name, p.public_id AS publicId FROM game_characters gc
     JOIN profiles p ON p.discord_id = gc.discord_id
     WHERE p.is_public = 1 AND p.public_id IS NOT NULL AND lower(gc.character_name) IN (${names})`);
  return Object.assign(new Map(results.map((row) => [row.name, row.publicId])), { identities });
}
// lineup: the run's Party entries (a slot's CP for the bot rule, bots.js); each player's ai is the site's rule
function withProfiles(players, profiles, lineup = null) {
  if (!Array.isArray(players)) return players;
  return players.map((player) => {
    if (!player || typeof player !== "object") return player;
    // server-only marks: the folded name, recorded UIDs, and what the app read before the copies settled a name
    const { skel: _skeleton, uid: _uid, confirmed: _confirmed, read: _read, unsettled: _unsettled, noted: _noted, cp: _cp, ...shown } = player;
    const ai = slotIsBot(player, lineup);
    if (ai) return { ...shown, name: botName(player.name), ai };
    if (!player.name) return { ...shown, ai };
    // a UID the run's evidence put on the seat (confirmed) is public (owner, 17 Dec); an unconfirmed read stays hidden
    if (player.confirmed === true && player.uid && /^\d{6,20}$/u.test(String(player.uid))) shown.uid = String(player.uid);
    const publicId = profiles.get(String(player.name).toLowerCase());
    const identity = profiles.identities ? profiles.identities(player.name) : { lookalike: false };
    return { ...shown, ai, ...(publicId ? { profileId: publicId } : {}), ...(identity.lookalike ? { lookalike: true } : {}) };
  });
}

// ---------------------------------------------------------------- Interlink weeks and seasons
// Interlink runs weekly: each week (cycle) has three bosses, and a player's week score is their best score on each
// of them added up; a season adds up its weeks. A player's best on a boss is the highest score from any of their
// result-screen runs or battle-prep bests for that week. Every past week stays viewable.

// The weeks: built in, plus what developer accounts' desktop apps uploaded from the game data (newer patches).
// Interlink rules that change with game updates, kept in one place so a patch only needs this edited. The star caps
// come from the game's sys_config_data: BossRushMaxStarSideBoss (15 until the 4000 reset, 20 since) and
// BossRushStarMultiplierMidBoss (2: the center is a side's x2). aLogs reads them with each patch and sends the run's
// boss cap as extra.starCap; a run whose cap differs from these is flagged ("star cap matches the rules").
// - slots: what the game calls the three boss positions, in the order a week lists its bosses (cycle.bosses).
//   slotsConfirmed says whether that order has been checked in the game (the meter reads it: left, middle, right).
// - starCaps: each slot's max stars (caps) and the stars that count as a clear (clear: the game offers ending
//   early from there); the last entry whose fromCycle is at or below the week's id applies. Weeks before 4000:
//   15 stars cleared any boss. From 4000 a kill is every star: 20 / 40 / 20 (the center boss needs 40). A two-boss
//   center (weeks 4003 on) is different: live runs earned all 40 with the second boss still up at the clock's end, so
//   there 40 is the cap and where ending early opens, not proof of a kill (those runs are "time-up" at 3:00).
// - clocks: a fight's clock (sys_config_data BossRushCombatDuration, 180) and the Overtime blessing's extra time (60),
//   from the week each applies (the last entry whose fromCycle is at or below the week's id). A run that ends before
//   its clock without the kill's stars was quit early - the game still shows its result and Battle Data screens.
//   When the game changes them, add an entry from that week: never edit an old one, so past weeks keep their results.
// - splitBlock: weeks are grouped into splits (the game resets stars) by their id block: 3000-3005 is one split,
//   4000 starts the next.
// - seasons: which weeks belong to which season, by week id (the last entry whose fromCycle is at or below the
//   week's id). The season number the weeks upload carries isn't consistent (week 1002 said season 1, 3000-3002
//   season 3, 3003-3005 and 4000+ season 1), so the site doesn't use it. Season 1 began with week 3000: Split 1 is
//   3000-3005, Split 2 started at the 4000 reset. Earlier weeks (test and launch weeks) are "Before Season 1".
//   Season 2 began with week 5000 (10 Dec 2026, the game's Season 2 update, build 4157649).
const INTERLINK_RULES = Object.freeze({
  slots: Object.freeze(["Left", "Center", "Right"]),
  slotsConfirmed: true,
  starCaps: Object.freeze([
    Object.freeze({ fromCycle: 0, caps: Object.freeze([15, 30, 15]), clear: Object.freeze([15, 15, 15]) }),
    Object.freeze({ fromCycle: 4000, caps: Object.freeze([20, 40, 20]), clear: Object.freeze([20, 40, 20]) }),
  ]),
  clocks: Object.freeze([
    Object.freeze({ fromCycle: 0, durationS: 180, overtimeS: 60 }),
  ]),
  splitBlock: 1000,
  seasons: Object.freeze([
    Object.freeze({ season: 0, fromCycle: 0, label: "Before Season 1" }),
    Object.freeze({ season: 1, fromCycle: 3000, label: "Season 1" }),
    Object.freeze({ season: 2, fromCycle: 5000, label: "Season 2" }),
  ]),
});

function interlinkSeasonRule(cycleId) {
  const id = Number(cycleId) || 0;
  return INTERLINK_RULES.seasons.filter((rule) => rule.fromCycle <= id).at(-1) || INTERLINK_RULES.seasons[0];
}

function interlinkClock(cycleId) {
  const id = Number(cycleId) || 0;
  return INTERLINK_RULES.clocks.filter((rule) => rule.fromCycle <= id).at(-1) || INTERLINK_RULES.clocks[0];
}
function interlinkStarRule(cycleId) {
  const id = Number(cycleId) || 0;
  return INTERLINK_RULES.starCaps.filter((rule) => rule.fromCycle <= id).at(-1) || INTERLINK_RULES.starCaps[0];
}

// The cap aLogs sent with the run (extra.starCap), when it's a sane number; else null.
function sentStarCap(extraJson) {
  const cap = (parseJsonColumn(extraJson) || {}).starCap;
  return Number.isInteger(cap) && cap >= 10 && cap <= 100 ? cap : null;
}
// A slot's cap and clear for a run: the rules', or the run's own cap when it sent one. A week where a kill is every
// star (from 4000) takes the sent cap as the clear too; earlier weeks keep their fixed clear (15).
function runStarRule(cycleId, slot, sentCap) {
  const rule = interlinkStarRule(cycleId);
  const ruleCap = slot >= 0 ? rule.caps[slot] : Math.max(...rule.caps);
  const ruleClear = slot >= 0 ? rule.clear[slot] : Math.min(...rule.clear);
  const everyStar = slot >= 0 ? ruleClear === ruleCap : rule.clear.every((value, index) => value === rule.caps[index]);
  if (sentCap == null) return { cap: ruleCap, clear: ruleClear, ruleCap };
  return { cap: sentCap, clear: everyStar ? sentCap : ruleClear, ruleCap };
}

// Whether a run's score is a kill's: from week 4000 a kill always gives 25,000 or more (the middle fight 50,000), and no
// run the leader ended has come near it (20,000 to 21,000, the middle 40,000 to 45,000; every run up to 19 Dec 2026). Null
// when it can't be told.
const INTERLINK_KILL_SCORE = 25000;
function killedByScore(cycleId, slot, score) {
  if (!(Number(cycleId) >= 4000) || !(slot >= 0) || score == null) return null;
  return Number(score) >= INTERLINK_KILL_SCORE * (slot === 1 ? 2 : 1);
}
// A boss that fell in the clock's last two seconds (the owner, 1 Jan 2027): the result screen's time can't tell it from a run
// that timed out, the score can. At the left and right bosses every run since week 4000 has either 25,000 and more or less
// than 23,000, and only the first ever show who dealt the last strike. In the middle the score doesn't tell: with two bosses
// it goes far above a kill's while the second still stands.
function killedAtTheEnd(cycleId, slot, score) {
  return slot !== 1 && killedByScore(cycleId, slot, score) === true;
}
// How an Interlink run ended. The game lets the leader end a run early only once the team has every star; otherwise
// it's a kill (more score) or the clock running out. So:
// - "cleared": every star for its slot that week (or the cap aLogs read), under the clock - a kill (every star at
//   the clock's end is "time-up": a team at full stars keeps hitting for score until time runs out; unless the score is
//   a kill's: killedAtTheEnd);
// - "ended-early": every star, and the leader ended it (aLogs read the game's "The team leader has ended the
//   challenge." notice: extra.endedByLeader; or the score is below any kill's: killedByScore) - valid, but the boss wasn't
//   killed, so it's on no fastest clear board (the owner, 19 Dec);
// - "time-up": the clock ran out without every star (the run's own clock: runTimeLimit);
// - "invalid": under the clock without every star - someone quit before the run could count. It stays in the
//   player's own history and off every board.
// null when the time isn't known.
function interlinkOutcome(row, weeks) {
  if (row.kind !== "interlink_run" || row.clear_time_s == null) return null;
  const week = interlinkCycle(weeks, row.cycle);
  const slot = week ? week.bosses.findIndex((boss) => String(boss.id) === String(row.boss_id)) : -1;
  const { clear } = runStarRule(row.cycle, slot, sentStarCap(row.extra_json));
  const underClock = Number(row.clear_time_s) < runTimeLimit(row.extra_json, row.clear_time_s, row.cycle);
  if ((Number(row.stars) || 0) >= clear) {
    const left = (parseJsonColumn(row.extra_json) || {}).endedByLeader === true || (underClock && killedByScore(row.cycle, slot, row.score) === false);
    return left ? "ended-early" : underClock || killedAtTheEnd(row.cycle, slot, row.score) ? "cleared" : "time-up";
  }
  return underClock ? "invalid" : "time-up";
}
// The run's own clock as it started, which aLogs reads off the game's timer (extra.timeLimitS: 4:00 with the Overtime
// blessing, or a new default), less 2 s for the result screen's rounding. None sent: the run's week's clock
// (interlinkClock), with Overtime's extra time when the run lasted past the plain clock (only Overtime allows that).
function runTimeLimit(extraJson, timeS, cycleId) {
  return timeLimitOf((parseJsonColumn(extraJson) || {}).timeLimitS, timeS, cycleId);
}
function timeLimitOf(sent, timeS, cycleId) {
  if (Number.isInteger(sent) && sent >= 60 && sent <= 900) return sent - 2;
  const { durationS, overtimeS } = interlinkClock(cycleId);
  return Number(timeS) > durationS ? durationS + overtimeS - 2 : durationS;
}
// Keeps an Interlink run's outcome column current (after it's stored or re-sent); the boards skip invalid ones. (A Holo-Battle Sim
// run's is "invalid" when its end screen shows a loss: simEnding.)
function ON_BOARDS(alias) {      // a declaration: CREDITED_RUNS (built at load) uses it
  return `COALESCE(${alias}.outcome, '') <> 'invalid' AND ${MENU_COUNTS(alias)}`;
}
// A score from the game's menu (interlink_best) has no proof behind it: it counts only for accounts the owner chose
// (menu_trusted, the owner, 3 Dec), nobody else's anywhere.
function MENU_COUNTS(alias, who = "discord_id") {
  return `(${alias}.kind <> 'interlink_best' OR ${alias}.${who} IN (SELECT discord_id FROM menu_trusted))`;
}
async function storeRunOutcome(env, submissionId) {
  const row = await env.DB.prepare(
    "SELECT kind, cycle, boss_id, stars, score, cleared, clear_time_s, extra_json FROM leaderboard_submissions WHERE submission_id = ?",
  ).bind(submissionId).first();
  if (!row || row.kind !== "interlink_run") return;
  await outcomeUpdate(env, submissionId, interlinkOutcome(row, await interlinkCycles(env))).run();
}
// (the app sends a kill at the clock's very end as not cleared: the same 3:00 as a run that timed out)
function outcomeUpdate(env, submissionId, outcome) {
  return env.DB.prepare("UPDATE leaderboard_submissions SET outcome = ?1, cleared = CASE WHEN ?1 = 'cleared' AND CAST(cycle AS INTEGER) >= 4000 THEN 1 ELSE cleared END WHERE submission_id = ?2")
    .bind(outcome, submissionId);
}
// Runs stored before the outcome column existed (or whose write failed) get theirs by themselves: the first API read
// in each worker fills up to 500 before it answers, so the boards never show an old invalid run, and once nothing is
// left that worker stops looking. No sign-in, no manual step. Holo-Battle Sim runs stored before seasons were kept get
// their season the same way, from their element.
const OUTCOMES_FILLED = new WeakSet();
async function fillRunOutcomes(env, max = 500) {
  if (!env.DB || OUTCOMES_FILLED.has(env.DB.raw || env.DB)) return null;
  // only rotations 1 and 2 ran before the season was kept with each run, so an element counts as unique among those
  const early = SIM_RULES.seasons.filter((season) => season.season <= 2);
  const onlyIn = early.flatMap((season) => season.elements
    .filter((element) => early.filter((item) => item.elements.includes(element)).length === 1)
    .map((element) => [element, String(season.season)]));
  await env.DB.prepare(`UPDATE leaderboard_submissions SET cycle = CASE trial ${onlyIn.map(() => "WHEN ? THEN ?").join(" ")} END
    WHERE kind = 'sim_run' AND cycle IS NULL AND trial IN (${onlyIn.map(() => "?").join(", ")})`)
    .bind(...onlyIn.flat(), ...onlyIn.map(([element]) => element)).run();
  const { results } = await env.DB.prepare(
    `SELECT submission_id, kind, cycle, boss_id, stars, score, cleared, clear_time_s, extra_json FROM leaderboard_submissions
     WHERE kind = 'interlink_run' AND outcome IS NULL AND clear_time_s IS NOT NULL LIMIT ?`,
  ).bind(max + 1).all();
  const rows = (results || []).slice(0, max);
  const counts = {};
  if (rows.length) {
    const weeks = await interlinkCycles(env);
    await env.DB.batch(rows.map((row) => {
      const outcome = interlinkOutcome(row, weeks);
      counts[outcome] = (counts[outcome] || 0) + 1;
      return outcomeUpdate(env, row.submission_id, outcome);
    }));
  }
  const left = Math.max(0, (results || []).length - rows.length);
  if (!left) OUTCOMES_FILLED.add(env.DB.raw || env.DB);
  return { updated: rows.length, counts, left };
}
// POST /api/admin/run-outcomes {max}: the same fill on demand (not needed: reads do it)
async function backfillRunOutcomes(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  let body = {};
  try { body = await readJsonBody(request, 256); } catch { /* the default */ }
  const max = Math.min(2000, Math.max(1, Number.parseInt(body?.max ?? "500", 10) || 500));
  OUTCOMES_FILLED.delete(env.DB.raw || env.DB);
  const filled = await fillRunOutcomes(env, max);
  const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM leaderboard_submissions WHERE kind = 'interlink_run' AND outcome IS NULL AND clear_time_s IS NOT NULL").first();
  return json({ updated: filled.updated, counts: filled.counts, left: Number(left?.n || 0) });
}

// POST /api/admin/run-names {apply?, max?, after?} (administrators and the owner): settles the names and marks of stored
// Interlink runs' copies again (settledRun, as each new copy does), max runs a call (default 100, at most 500) in the
// order they were stored, after the cursor the last call answered. A dry run unless apply is true: the counts say what
// would change. Each run's group of copies is done once a call. Counts only: no names, UIDs or ids of players.
// A run whose copies fall on two pages of the walk is looked at on both, so a dry run's counts can count it twice (an
// applied run finds nothing the second time).
async function settleRunNames(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  let body = {};
  try { body = (await readJsonBody(request, 512)) || {}; } catch { /* the defaults */ }
  const apply = body.apply === true;
  const max = Math.min(500, Math.max(1, Number.parseInt(body.max ?? "100", 10) || 100));
  const after = String(body.after || "").match(/^(\d{1,12})\.([A-Za-z0-9_-]{1,40})$/u);
  const { results } = await env.DB.prepare(
    `SELECT submission_id AS id, created_at AS at FROM leaderboard_submissions
     WHERE kind = 'interlink_run' AND (? IS NULL OR created_at > ? OR (created_at = ? AND submission_id > ?))
     ORDER BY created_at, submission_id LIMIT ?`,
  ).bind(after ? 1 : null, after ? Number(after[1]) : 0, after ? Number(after[1]) : 0, after ? after[2] : "", max + 1).all();
  const rows = (results || []).slice(0, max);
  const totals = { copies: 0, changed: 0, linked: 0, renamed: 0, confirmed: 0, uidsRemoved: 0, unsettled: 0, settled: 0, senders: 0 };
  const done = new Set();
  let groups = 0;
  for (const row of rows) {
    if (done.has(row.id)) continue;
    const { members, ...counts } = await corroborateRun(env, row.id, { dryRun: !apply });
    done.add(row.id);
    for (const id of members) done.add(id);
    if (!members.length) continue;
    groups += 1;
    for (const key of Object.keys(totals)) totals[key] += Number(counts[key]) || 0;
  }
  const last = rows.at(-1);
  return json({ dryRun: !apply, rows: rows.length, groups, ...totals, next: (results || []).length > max && last ? `${last.at}.${last.id}` : null });
}

// POST /api/admin/sim-levels {apply?, max?, after?} (administrators and the owner): works out stored Holo-Battle Sim
// runs' level verification ($.levels, storeSimLevels) and its review-only flags (reviewOnlyCheck) again from the level
// record each kept (extra.stages), as a new send would: for runs stored before the verification's rules last changed.
// max runs a call (default 200, at most 500) in the order they were stored, after the cursor the last call answered. A
// dry run unless apply is true: the counts say what would change. Idempotent: a run whose stored verification and flags
// are already what the rules give is left alone, so a second apply changes nothing. A changed flag list replaces the
// old one and any decision on it (as a re-send does). Counts only: no names, UIDs or ids.
async function recomputeSimLevels(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  let body = {};
  try { body = (await readJsonBody(request, 512)) || {}; } catch { /* the defaults */ }
  const apply = body.apply === true;
  const max = Math.min(500, Math.max(1, Number.parseInt(body.max ?? "200", 10) || 200));
  const after = String(body.after || "").match(/^(\d{1,12})\.([A-Za-z0-9_-]{1,40})$/u);
  const { results } = await env.DB.prepare(
    `SELECT submission_id AS id, created_at AS at, clear_time_s AS clearTimeS, cleared, extra_json AS extraJson, verify_json AS verifyJson
     FROM leaderboard_submissions
     WHERE kind = 'sim_run' AND (? IS NULL OR created_at > ? OR (created_at = ? AND submission_id > ?))
     ORDER BY created_at, submission_id LIMIT ?`,
  ).bind(after ? 1 : null, after ? Number(after[1]) : 0, after ? Number(after[1]) : 0, after ? after[2] : "", max + 1).all();
  const rows = (results || []).slice(0, max);
  const verdicts = {};
  const totals = { changed: 0, levels: 0, flags: 0 };
  for (const row of rows) {
    const levels = simLevels((parseJsonColumn(row.extraJson) || {}).stages, row.clearTimeS);
    verdicts[levels.verdict] = (verdicts[levels.verdict] || 0) + 1;
    const check = parseJsonColumn(row.verifyJson) || {};
    const levelsDiffer = stableJson(check.levels) !== stableJson(levels);
    const flagsDiffer = stableJson(check.reviewOnly?.flags || []) !== stableJson(row.cleared === 0 ? [] : simLevelFlags(levels));
    if (!levelsDiffer && !flagsDiffer) continue;
    totals.changed += 1;
    if (levelsDiffer) totals.levels += 1;
    if (flagsDiffer) totals.flags += 1;
    if (!apply) continue;
    if (levelsDiffer) {
      await env.DB.prepare(
        `UPDATE leaderboard_submissions SET verify_json = json_set(COALESCE(CASE WHEN json_valid(verify_json) THEN verify_json END, '{}'), '$.levels', json(?))
         WHERE submission_id = ? AND kind = 'sim_run'`,
      ).bind(JSON.stringify(levels), row.id).run();
    }
    if (flagsDiffer) await reviewOnlyCheck(env, row.id, { kind: "sim_run", cleared: row.cleared, extraJson: row.extraJson, clearTimeS: row.clearTimeS }, null);
  }
  const last = rows.at(-1);
  return json({ dryRun: !apply, rows: rows.length, ...totals, verdicts, next: (results || []).length > max && last ? `${last.at}.${last.id}` : null });
}

// aLogs 0.1.37 betas B19 to B23 (RC26 to RC32, the first Rust builds, and the local RC33 and RC34) built an Interlink
// run's played time (the run's start) from the PC's local wall time read as UTC: its played_at is off by the sender's UTC
// offset (west of UTC earlier than the run, east of it later). Only interlink_run: those builds' other records use the
// real clock. RC35 and newer, and the Python builds before, are right.
const PLAYED_AT_LOCAL_AS_UTC = Object.freeze({ version: "0.1.37", rcFrom: 26, rcTo: 34 });
export function playedAtLocalAsUtc(version) {
  const match = /^(?:[^-]*-)?(\d+\.\d+\.\d+)\+rc\.(\d+)$/u.exec(String(version || "").trim());
  return Boolean(match) && match[1] === PLAYED_AT_LOCAL_AS_UTC.version
    && Number(match[2]) >= PLAYED_AT_LOCAL_AS_UTC.rcFrom && Number(match[2]) <= PLAYED_AT_LOCAL_AS_UTC.rcTo;
}
const ZONE_STEP_S = 15 * 60;            // time zones are whole quarter hours
// a normal send: the run's length (its played time is its start; up to 3 minutes, more for two bosses) and the wait for
// Battle Data (up to 45 s) leave at most this much after the zone
const SEND_DELAY_S = 10 * 60;
const MAX_ZONE_S = 14 * 3600;
const AFTER_SENT_TOLERANCE_S = 120;
function playedAtAffected(kind, version) {
  return kind === "interlink_run" && playedAtLocalAsUtc(version);
}
// One record's zone error: (stored - played) floored to 15 minutes; `normal` when the rest is a normal send's delay.
function playedAtZone(playedAt, storedAt) {
  const d = Number(storedAt) - Number(playedAt);
  const zone = Math.floor(d / ZONE_STEP_S) * ZONE_STEP_S;
  return { zone: zone || 0, normal: d - zone <= SEND_DELAY_S };
}
// On arrival (a new record or a re-send) an affected Interlink run takes the zone its sender is already known by
// (senderZone: what most of their corrected runs were shifted by), never one worked out from the arriving record alone:
// a send that went out late would give a wrong one. Stored at its true time with the sent value kept, unless that puts
// the run after the record first arrived (storedAt: now for a new record). A sender with no corrected run yet: as sent,
// for the administrators' route to settle by the sender's vote. Returns { playedAt, sentPlayedAt }.
export function arrivalPlayedAt(kind, version, playedAt, storedAt, zone) {
  if (playedAt == null || !playedAtAffected(kind, version) || !zone || Math.abs(zone) > MAX_ZONE_S) return { playedAt, sentPlayedAt: null };
  if (playedAt + zone > Number(storedAt) + AFTER_SENT_TOLERANCE_S) return { playedAt, sentPlayedAt: null };
  return { playedAt: playedAt + zone, sentPlayedAt: playedAt };
}
// The zone a sender's affected runs were corrected by: the shift most of their corrected Interlink runs carry (a tie:
// none). Null when they have none (never corrected, or their zone is zero).
async function senderZone(env, discordId) {
  const { results } = await env.DB.prepare(
    `SELECT played_at - played_at_sent AS zone, COUNT(*) AS n FROM leaderboard_submissions
     WHERE discord_id = ? AND kind = 'interlink_run' AND played_at_sent IS NOT NULL AND played_at IS NOT NULL
     GROUP BY zone ORDER BY n DESC LIMIT 2`,
  ).bind(discordId).all();
  const [top, next] = results || [];
  return top && (!next || Number(next.n) < Number(top.n)) ? Number(top.zone) : null;
}
// The correction of stored records, decided per sender (one PC clock, one time zone): each affected run's zone error
// (playedAtZone); the value more than half of the sender's normal sends agree on, and at least half of all their affected
// runs, is used for every affected run of theirs (a queued send that went out late included). No agreement, nothing to go
// on, a zone over 14 h: that sender is left alone. Rows: [{ id, sender, kind, version, playedAt, createdAt, sentPlayedAt }]
// (sentPlayedAt: the value a correction replaced, else null; such a row votes with it and isn't moved again). Returns
// { shifts: Map id -> seconds to add, senders, rows }.
export function playedAtShifts(rows) {
  const bySender = new Map();
  for (const row of rows) {
    if (!playedAtAffected(row.kind, row.version) || !Number.isFinite(Number(row.sentPlayedAt ?? row.playedAt)) || !Number.isFinite(Number(row.createdAt))) continue;
    bySender.set(row.sender, [...(bySender.get(row.sender) || []), row]);
  }
  const shifts = new Map();
  const senders = { total: bySender.size, shifted: 0, zero: 0, left: { noNormalSend: 0, noAgreement: 0, tooFew: 0, over14h: 0 } };
  const counts = { affected: 0, alreadyCorrected: 0, change: 0, zero: 0, leftWithSender: 0, laterThanSent: 0 };
  for (const list of bySender.values()) {
    counts.affected += list.length;
    const normal = list.map((row) => playedAtZone(row.sentPlayedAt ?? row.playedAt, row.createdAt)).filter((item) => item.normal);
    const votes = new Map();
    for (const { zone } of normal) votes.set(zone, (votes.get(zone) || 0) + 1);
    const most = Math.max(0, ...votes.values());
    const top = [...votes].filter(([, n]) => n === most).map(([zone]) => zone);
    let reason = null;
    if (!normal.length) reason = "noNormalSend";
    else if (top.length !== 1 || most * 2 <= normal.length) reason = "noAgreement";
    else if (most * 2 < list.length) reason = "tooFew";
    else if (Math.abs(top[0]) > MAX_ZONE_S) reason = "over14h";
    const pending = list.filter((row) => row.sentPlayedAt == null);
    counts.alreadyCorrected += list.length - pending.length;
    if (reason) { senders.left[reason] += 1; counts.leftWithSender += pending.length; continue; }
    const zone = top[0];
    if (zone === 0) { senders.zero += 1; counts.zero += pending.length; continue; }
    let moved = 0;
    for (const row of pending) {
      if (Number(row.playedAt) + zone > Number(row.createdAt) + AFTER_SENT_TOLERANCE_S) { counts.laterThanSent += 1; continue; }
      shifts.set(row.id, zone);
      moved += 1;
    }
    counts.change += moved;
    if (moved) senders.shifted += 1;
  }
  return { shifts, senders, rows: counts };
}

// POST /api/admin/played-times {apply?} (administrators and the owner): corrects the played times of Interlink runs sent
// by the aLogs builds that took the PC's local time as UTC (playedAtShifts). A dry run unless apply is true. The value a
// row had is kept in played_at_sent (put back with played_at = played_at_sent), and a corrected row (by this route or on
// arrival) isn't changed again, so a second run changes nothing. Counts only: no names, UIDs or ids. Nothing but
// played_at moves: a run's week, boss and board come from what the app sent, and copies of one run are matched by when
// they were stored.
async function correctPlayedTimes(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  let body = {};
  try { body = (await readJsonBody(request, 512)) || {}; } catch { /* the defaults */ }
  const apply = body.apply === true;
  const { results: builds } = await env.DB.prepare(
    `SELECT client_version AS version, COUNT(*) AS n, SUM(kind = 'interlink_run') AS runs
     FROM leaderboard_submissions GROUP BY client_version ORDER BY client_version`,
  ).all();
  const versions = (builds || []).map((row) => ({ version: row.version ?? null, rows: Number(row.n) || 0, interlinkRuns: Number(row.runs) || 0,
    affected: playedAtLocalAsUtc(row.version) }));
  const asked = versions.filter((row) => row.affected).map((row) => row.version);
  const rows = asked.length ? await allIn(env, asked, (list) => `SELECT submission_id AS id, discord_id AS sender, kind, client_version AS version,
      played_at AS playedAt, created_at AS createdAt, played_at_sent AS sentPlayedAt
    FROM leaderboard_submissions WHERE kind = 'interlink_run' AND client_version IN (${list}) AND played_at IS NOT NULL`) : [];
  const { shifts, senders, rows: counts } = playedAtShifts(rows);
  const hours = {};
  for (const shift of shifts.values()) {
    const label = `${shift > 0 ? "+" : ""}${shift / 3600}`;
    hours[label] = (hours[label] || 0) + 1;
  }
  let changed = 0;
  if (apply) {
    const writes = rows.filter((row) => shifts.has(row.id)).map((row) => env.DB.prepare(
      `UPDATE leaderboard_submissions SET played_at_sent = played_at, played_at = played_at + ?
       WHERE submission_id = ? AND played_at = ? AND played_at_sent IS NULL`,
    ).bind(shifts.get(row.id), row.id, row.playedAt));
    for (let i = 0; i < writes.length; i += 50) {
      for (const result of await env.DB.batch(writes.slice(i, i + 50))) changed += Number(result?.meta?.changes) || 0;
    }
  }
  return json({ dryRun: !apply, versions, rows: counts, ...(apply ? { changed } : {}), shiftsByHours: hours, senders });
}

function interlinkStarCaps(cycleId) {
  return interlinkStarRule(cycleId).caps;
}

function interlinkSplitOf(cycleId) {
  return Math.floor((Number(cycleId) || 0) / INTERLINK_RULES.splitBlock);
}

// Every season with its splits (weeks grouped by id block, in time order), for the Season Ladder selector.
function interlinkSeasons(list) {
  const seasons = new Map();
  for (const cycle of list) {
    if (cycle.season == null) continue;
    const season = seasons.get(cycle.season) || { season: cycle.season, start: cycle.start, end: cycle.end, splits: new Map() };
    season.start = Math.min(season.start, cycle.start);
    season.end = Math.max(season.end, cycle.end);
    const id = interlinkSplitOf(cycle.id);
    const split = season.splits.get(id) || { id, start: cycle.start, end: cycle.end, weeks: 0 };
    split.start = Math.min(split.start, cycle.start);
    split.end = Math.max(split.end, cycle.end);
    split.weeks += 1;
    season.splits.set(id, split);
    seasons.set(cycle.season, season);
  }
  return [...seasons.values()].sort((a, b) => a.start - b.start).map((season) => ({
    season: season.season, start: season.start, end: season.end,
    label: INTERLINK_RULES.seasons.find((rule) => rule.season === season.season)?.label || `Season ${season.season}`,
    splits: [...season.splits.values()].sort((a, b) => a.start - b.start).map((split, index) => ({ ...split, label: `Split ${index + 1}` })),
  }));
}

// The boards over more than one week (the owner, 27 Dec: "the best scores for left, center, right; across all seasons
// too"). ?range=all, season-<number> or split-<id> gives its weeks so far, or null for one there isn't. In some weeks
// two bosses stand on a side in one run (the center of 4003-4005 and from 5003 on), and their scores go more than twice
// as high: over several weeks those fights are a side of their own, so nobody's best against one boss is hidden by
// their best against two (the owner, 28 Dec). ?side=left, center or right is a side's fights against one boss,
// "<side>-2" those against two.
const INTERLINK_SIDES = Object.freeze(["left", "center", "right"]);
function interlinkRange(value, list, now = Date.now() / 1000) {
  const [, kind, number] = /^(?:(all)|(?:season|split)-(\d{1,6}))$/u.exec(value || "") || [];
  if (!kind && number === undefined) return null;
  const inRange = kind ? () => true : value.startsWith("season") ? (cycle) => cycle.season === Number(number)
    : (cycle) => cycle.season != null && interlinkSplitOf(cycle.id) === Number(number);
  const weeks = list.filter(inRange);
  return weeks.length ? { id: value, weeks: startedWeeks(weeks, now) } : null;
}
function interlinkSide(value) {
  return /^(?:left|center|right)(?:-2)?$/u.test(value || "") ? value : null;
}
function sideOfSlot(week, slot) {
  const boss = week?.bosses[slot];
  return boss && INTERLINK_SIDES[slot] ? `${INTERLINK_SIDES[slot]}${boss.second?.name ? "-2" : ""}` : null;
}
function interlinkSideOf(list, row) {
  return sideOfSlot(interlinkCycle(list, row.cycle), interlinkSlotOf(list, row));
}
// The sides over several weeks, in the game's order: the center both ways in every period, for its menu. (In one week a
// side is just its slot.)
function interlinkSidesOf(weeks) {
  const had = new Set([...INTERLINK_SIDES, "center-2"]);
  for (const week of weeks) INTERLINK_SIDES.forEach((_name, slot) => had.add(sideOfSlot(week, slot)));
  return INTERLINK_SIDES.flatMap((name) => [name, `${name}-2`]).filter((id) => had.has(id));
}
const startedWeeks = (list, now = Date.now() / 1000) => list.filter((cycle) => cycle.start <= now);
const sideSlot = (side) => INTERLINK_SIDES.indexOf(side.split("-")[0]);
function interlinkSlotOf(list, row) {
  return interlinkCycle(list, row.cycle)?.bosses.findIndex((boss) => boss.id === String(row.bossId)) ?? -1;
}
// Each player's best week of a side on a ladder: one row per player and side (interlinkSideOf), whichever boss stood
// there, with its boss and week (row.fight). rows: interlinkBests over the range, each already on the ladder's own best (withOwnBest).
function bestPerSide(rows, list, ladderId) {
  const { key } = INTERLINK_LADDERS[ladderId];
  const figures = ladderFigures(ladderId);
  const best = new Map();
  for (const row of rows) {
    const side = interlinkSideOf(list, row);
    if (!side || row[key] == null || !Number.isFinite(Number(row[key]))) continue;
    const held = best.get(`${row.discordId}|${side}`);
    const order = held ? figures(row, held.row) : -1;
    if (order < 0 || (order === 0 && row.firstAt < held.row.firstAt)) best.set(`${row.discordId}|${side}`, { row, side });
  }
  return [...best.values()].map(({ row, side }) => {
    const week = interlinkCycle(list, row.cycle);
    const boss = week.bosses[sideSlot(side)];
    return { ...row, side, fight: { cycle: week.id, week: serverWeekDays(week, row.server),
      boss: { id: boss.id, name: boss.name, ...(boss.second?.name ? { second: { id: String(boss.second.id), name: boss.second.name } } : {}) } } };
  });
}

// When the newest run in these weeks reached the site (the boards' "last updated").
async function interlinkUpdatedAt(env, cycles) {
  if (!cycles.length) return null;
  const row = await env.DB.prepare(
    `SELECT MAX(s.created_at) AS at FROM ${CREDITED_RUNS} s
     WHERE s.status = 'visible' AND s.kind IN ('interlink_run', 'interlink_best') AND s.cycle IN (${cycles.map(() => "?").join(", ")})`,
  ).bind(...cycles).first();
  return row?.at ?? null;
}

// The ladders a boss board can be ranked by: only figures the game's result screens show. Ties: higher score, then
// whoever got there first. "clear" is the fastest full-star clear and lists only cleared runs.
const INTERLINK_LADDERS = Object.freeze({
  score: { key: "score" },
  stars: { key: "stars" },
  clear: { key: "clearTimeS", ascending: true },
  teamDps: { key: "teamDps" },
  dps: { key: "avgDps" },
  break: { key: "breakValue" },
  heal: { key: "heal" },
});

// Every ladder ranks each player's own best of its figure that week on that boss, whichever run it came from, with that run's
// pictures as its proof (the owner, 8 Nov: a best run's Avg DPS of 78k stood for a 108k run; all ladders, not only one player's
// figures). The whole row is then that run: its score, stars, time, ending and every other figure, never beside another
// run's (the owner, 19 Dec: a timed-out run's Avg DPS stood beside another run's "Boss Killed: 2:44" and BREAK). Most
// stars then score still picks the row a board shows when it isn't ranked by a figure, and the week's totals.
const OWN_BEST_LADDERS = Object.freeze(["score", "clear", "teamDps", "dps", "break", "heal"]);
// A run's own columns as a board row carries them (interlinkBests' names). cleared: it counts as a clear there.
// atTheEnd: its score says the boss fell in the clock's last seconds (killedAtTheEnd).
function boardRun(run, cleared, atTheEnd) {
  // full stars at the clock's end is time-up, as everywhere on the boards
  const timeUp = run.outcome === "cleared" && run.clear != null && !atTheEnd && run.clear >= timeLimitOf(run.sentLimit, run.clear, run.cycle);
  return { kind: run.kind, runId: run.runId, hasProof: Boolean(run.hasProof), score: run.score, stars: run.stars,
    clearTimeS: cleared ? run.clear : null, runTimeS: run.clear, outcome: timeUp ? "time-up" : run.outcome,
    teamDps: run.teamDps, avgDps: run.dps, breakValue: run.break, damageTaken: run.taken, heal: run.heal,
    runGroup: run.runGroup, runFirst: run.runFirst, firstAt: run.firstAt, playedAt: run.playedAt, server: run.server };
}
// A run's figures its picked copy doesn't have (sent without Battle Data), from the other copies of that same run, each
// with its own copy's pictures as its proof (figureRuns).
function fillFromCopies(row, copies = []) {
  for (const [metric, figure] of [["teamDps", "teamDps"], ["dps", "avgDps"], ["break", "breakValue"], ["taken", "damageTaken"], ["heal", "heal"]]) {
    if (row[figure] != null) continue;
    const copy = copies.find((run) => run[figure] != null);
    if (!copy) continue;
    row[figure] = copy[figure];
    row.figureRuns = { ...row.figureRuns, [metric]: copy.hasProof ? copy.runId : null };
  }
}
function withOwnBest(row, ladderId) {
  const best = OWN_BEST_LADDERS.includes(ladderId) && row.ownBests?.[ladderId];
  if (!best) return row;
  const { key, ascending } = INTERLINK_LADDERS[ladderId];
  const now = row[key] == null ? null : Number(row[key]);
  // a menu best's row has a score of its own beside a run's figures: ranked by one of those, it shows that run instead
  const ownRun = row.kind !== "interlink_best" || ladderId === "score";
  if (ownRun && now !== null && (ascending ? best.value >= now : best.value <= now)) return row;
  // a menu best has only its score: the row's run stays behind it (figureGroup / figureFirst: where the score came from)
  const copy = best.run ? { ...row, figureRuns: {}, ...best.run }
    : { ...row, [key]: best.value, figureRuns: { ...row.figureRuns, [ladderId]: best.hasProof ? best.runId : null },
      figureGroup: best.group, figureFirst: best.first, server: best.server };
  delete copy.menuProofId;                                // that row's menu best is of another score
  Object.defineProperty(copy, "ownBests", { value: row.ownBests, enumerable: false });
  return copy;
}

// Ladders of one player's own figure: each player is their own row there, never pooled with their team.
const ONE_PLAYER_LADDERS = Object.freeze(["dps", "break", "heal"]);

// One Interlink run sent by each of its players is one result, so a team ladder ranks runs, not copies: the players
// whose best is the same run, with the same figures, are one team row and share its place. Equal results share a
// place and the next is skipped (1, 2, 2, 4, counting team rows). Ties are listed by when that run first reached
// AniiLogs. Two copies of one run read differently stay two rows. figures(a, b): the ladder's order, no arrival.
// Each row gets rank (its team row's place) and team (the 1-based index of its team row on the board).
function rankedTeams(rows, figures, pooled) {
  const first = (row) => row.figureFirst ?? row.runFirst ?? row.firstAt;
  const teamKey = (row) => (row.runGroup == null ? null : `${row.runGroup}|${row.figureGroup ?? row.runGroup}`);
  const keyOrder = (a, b) => {
    const x = teamKey(a) ?? ""; const y = teamKey(b) ?? "";
    return x < y ? -1 : x > y ? 1 : 0;
  };
  const sorted = rows.sort((a, b) => figures(a, b) || first(a) - first(b) || keyOrder(a, b) || a.firstAt - b.firstAt);
  let teams = 0; let place = 0; let lead = null; let previous = null;
  return sorted.map((row) => {
    const key = teamKey(row);
    const joins = pooled && previous && key !== null && key === teamKey(previous) && figures(previous, row) === 0;
    if (!joins) {
      teams += 1;
      if (!lead || figures(lead, row) !== 0) { place = teams; lead = row; }   // a tie keeps the place of the first row it ties
    }
    previous = row;
    return { rank: place, team: teams, ...row };
  });
}

// a ladder's order: its figure, then the higher score
function ladderFigures(ladderId) {
  const ladder = INTERLINK_LADDERS[ladderId] || INTERLINK_LADDERS.score;
  const value = (row) => Number(row[ladder.key]);
  return (a, b) => (ladder.ascending ? value(a) - value(b) : value(b) - value(a)) || (Number(b.score) || 0) - (Number(a.score) || 0);
}
function rankedLadder(rows, ladderId) {
  const { key } = INTERLINK_LADDERS[ladderId] || INTERLINK_LADDERS.score;
  return rankedTeams(rows.filter((row) => Number.isFinite(Number(row[key])) && row[key] !== null), ladderFigures(ladderId), !ONE_PLAYER_LADDERS.includes(ladderId));
}

async function interlinkCycles(env) {
  const byId = new Map(INTERLINK_CYCLES.map((cycle) => [cycle.id, cycle]));
  try {
    const { results } = await env.DB.prepare(
      "SELECT id, season, start_at AS start, end_at AS end, bosses_json AS bossesJson FROM interlink_cycles",
    ).all();
    for (const row of results || []) {
      const bosses = parseJsonColumn(row.bossesJson);
      if (Array.isArray(bosses) && bosses.length === 3) {
        byId.set(String(row.id), { id: String(row.id), season: row.season, start: Number(row.start), end: Number(row.end), bosses });
      }
    }
  } catch (error) {
    console.error("Could not read uploaded Interlink weeks", error);
  }
  // each week's season from its id (INTERLINK_RULES.seasons), not the uploaded number
  return [...byId.values()].map((cycle) => ({ ...cycle, season: interlinkSeasonRule(cycle.id).season }))
    .sort((a, b) => a.start - b.start);
}

function interlinkCycle(list, id) {
  return list.find((cycle) => cycle.id === String(id)) || null;
}

// A week's days on one server, as the boards show them (serverWeek in public/leaderboard/leaderboard.js): the list's
// start is the first server's (Asia), its end the last one's (Americas); from week 3000 on Europe is 8 hours and
// Americas 12 hours after Asia at both ends. No known server, or an earlier week: the whole window.
const SERVER_WEEKS_FROM = 1790193600;
const SERVER_HOURS = Object.freeze({ "Aniimo-Apac": 0, "Aniimo-Europe": 8, "Aniimo-Americas": 12 });
function serverWeekDays(week, server) {
  const hours = Object.hasOwn(SERVER_HOURS, server || "") ? SERVER_HOURS[server] : null;
  if (hours === null || week.start < SERVER_WEEKS_FROM) return { start: week.start, end: week.end };
  return { start: week.start + hours * 3600, end: week.end - (12 - hours) * 3600 };
}

// The second boss of a two-boss middle fight (weeks 4003 on): the one the weeks upload sent as `bosses2`, or else one
// of the game's second middle bosses. Gives the week's middle boss when bossId is that second boss.
const INTERLINK_SECOND_MIDDLE_IDS = Object.freeze(["80000119", "80000121", "80000123"]);
function interlinkSecondMiddle(week, bossId) {
  const middle = week?.bosses?.[1];
  if (!middle || String(middle.id) === String(bossId)) return null;
  if (middle.second) return String(middle.second.id) === String(bossId) ? middle : null;
  return Number(week.id) >= 4003 && INTERLINK_SECOND_MIDDLE_IDS.includes(String(bossId)) ? middle : null;
}
// A run's boss field for a two-boss fight: { second: { id, name } } (the page names it by both), else nothing.
function pairField(list, bossId, cycleId) {
  const pair = secondOf(list, bossId, cycleId);
  return pair ? { second: pair } : {};
}
// A boss as the site names it: a two-boss fight by both bosses ("Alpha Blazen + Omega Tucking"). It takes the week:
// the same boss can be half of a pair one week and a fight of its own in another.
function interlinkBossName(list, bossId, name, cycleId) {
  const pair = name ? secondOf(list, bossId, cycleId) : null;
  return pair ? `${name} + ${pair.name}` : name ?? null;
}

// The week the site calls current: the one running, and once it has closed (Monday 08:00 UTC) the next one the game
// data already lists, so its bosses show before it opens on Wednesday 20:00 UTC (the owner, 17 Dec). Without a next
// week known, the last one that started. ahead: false keeps the last one that started (a season's standings stay on
// the season just played until its next week opens).
export function currentInterlinkCycle(list, now = Math.floor(Date.now() / 1000), { ahead = true } = {}) {
  const started = list.filter((cycle) => cycle.start <= now);
  const last = started.at(-1);
  if (ahead && last && now > last.end) {
    const next = list.filter((cycle) => cycle.start > now).sort((a, b) => a.start - b.start)[0];
    if (next) return next;
  }
  return last || list[list.length - 1];
}

// Developer accounts' desktop apps send the schedule they read from the game data after a patch.
async function uploadInterlinkCycles(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  if (!account.developerModeAvailable) return json({ error: "Only developer accounts can update the Interlink weeks." }, 403);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  let body;
  try {
    body = await readJsonBody(request, 64 * 1024);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const cycles = Array.isArray(body?.cycles) ? body.cycles : null;
  const validBoss = (boss) => /^\d{1,12}$/u.test(String(boss?.id)) && typeof boss.name === "string" && boss.name.length <= 80;
  // bosses2: the middle fight's second boss (weeks 4003 on), as one boss, a list beside `bosses`, or null.
  // Gives null for none and undefined when it isn't valid.
  const secondMiddle = (cycle) => {
    const raw = Array.isArray(cycle.bosses2) ? cycle.bosses2[1] ?? cycle.bosses2.find(Boolean) ?? null : cycle.bosses2 ?? null;
    if (raw === null) return null;
    return validBoss(raw) ? { id: String(raw.id), name: raw.name.trim() || String(raw.id) } : undefined;
  };
  const valid = (cycle) => cycle && /^\d{1,12}$/u.test(String(cycle.id)) && Number.isSafeInteger(cycle.start)
    && Number.isSafeInteger(cycle.end) && cycle.end > cycle.start && (cycle.season == null || Number.isSafeInteger(cycle.season))
    && Array.isArray(cycle.bosses) && cycle.bosses.length === 3
    && cycle.bosses.every(validBoss) && secondMiddle(cycle) !== undefined;
  if (!cycles || !cycles.length || cycles.length > 200 || !cycles.every(valid)) {
    return json({ error: "Send cycles: [{ id, season, start, end, bosses: [{ id, name } x 3] }]." }, 400);
  }
  const now = Math.floor(Date.now() / 1000);
  await env.DB.batch(cycles.map((cycle) => env.DB.prepare(
    `INSERT INTO interlink_cycles (id, season, start_at, end_at, bosses_json, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET season = excluded.season, start_at = excluded.start_at, end_at = excluded.end_at,
       bosses_json = excluded.bosses_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
  ).bind(String(cycle.id), cycle.season ?? null, cycle.start, cycle.end,
    JSON.stringify(cycle.bosses.map((boss, index) => {
      const second = index === 1 ? secondMiddle(cycle) : null;
      return { id: String(boss.id), name: boss.name.trim() || String(boss.id), ...(second ? { second } : {}) };
    })),
    account.discordId, now)));
  return json({ ok: true, stored: cycles.length });
}

// An Interlink run is a clear only with the stars for a kill (INTERLINK_RULES.starCaps' clear): the game offers
// ending early from there. A run quit early also finishes under the clock, with fewer stars, and app versions up to
// 0.1.21 sent those as cleared. The stars depend on the boss's slot that week (from 4000 the center needs 40), so
// list (the weeks, interlinkCycles) names each week's bosses; a week it doesn't list gets that rule's lowest line.
function clearedSql(kind, list = []) {
  if (kind !== "interlink_run") return "COALESCE(s.cleared, 1) = 1";
  const bySlot = [];
  const middles = [];                                        // where a kill's score is double (killedByScore)
  for (const cycle of list) {
    const clear = interlinkStarRule(cycle.id).clear;
    const middle = String(cycle.bosses[1]?.id);
    if (Number(cycle.id) >= 4000 && /^\d+$/u.test(String(cycle.id)) && /^\d+$/u.test(middle)) middles.push(`(s.cycle = '${cycle.id}' AND s.boss_id = '${middle}')`);
    cycle.bosses.forEach((boss, slot) => {
      if (clear[slot] !== Math.min(...clear) && /^\d+$/u.test(String(cycle.id)) && /^\d+$/u.test(String(boss.id))) {
        bySlot.push(`WHEN s.cycle = '${cycle.id}' AND s.boss_id = '${boss.id}' THEN ${clear[slot]}`);
      }
    });
  }
  // weeks where a kill is every star: a run that sent the game's cap is judged by it
  const sentCap = "json_extract(s.extra_json, '$.starCap')";
  const bySent = INTERLINK_RULES.starCaps.map((rule, index) => {
    if (!rule.clear.every((value, slot) => value === rule.caps[slot])) return null;
    const next = INTERLINK_RULES.starCaps[index + 1]?.fromCycle;
    return `WHEN CAST(s.cycle AS INTEGER) >= ${rule.fromCycle}${next != null ? ` AND CAST(s.cycle AS INTEGER) < ${next}` : ""}
      AND typeof(${sentCap}) = 'integer' AND ${sentCap} BETWEEN 10 AND 100 THEN ${sentCap}`;
  }).filter(Boolean);
  const byWeek = [...INTERLINK_RULES.starCaps].reverse()
    .map((rule) => `WHEN CAST(s.cycle AS INTEGER) >= ${rule.fromCycle} THEN ${Math.min(...rule.clear)}`);
  return `(COALESCE(s.cleared, 1) = 1 AND COALESCE(s.outcome, '') <> 'ended-early' AND COALESCE(s.stars, 0) >= CASE ${[...bySent, ...bySlot, ...byWeek].join(" ")} ELSE ${Math.min(...INTERLINK_RULES.starCaps[0].clear)} END
    AND (s.score IS NULL OR CAST(s.cycle AS INTEGER) < 4000 OR s.score >= ${middles.length ? `CASE WHEN ${middles.join(" OR ")} THEN ${2 * INTERLINK_KILL_SCORE} ELSE ${INTERLINK_KILL_SCORE} END` : INTERLINK_KILL_SCORE}))`;
}

// Each player's one best run per (week, boss) - most stars, then highest score, then the first to get there - and
// everything on their row (score, clear, DPS, BREAK, damage, healing, team DPS) is that run's, its pictures the proof
// for all of it (the owner, 2 Nov: a row is one run, not each figure's best from a different run; on a ladder the row
// is the run with their best of its figure, withOwnBest). With each
// player's in-game name and public profile id (if public).
// bossId (with one week): only that boss's board, its rows as they'd be among the whole week's. proven: only runs with
// their proof pictures count, so a run sent without them leaves its place to the player's best with them.
async function interlinkBests(env, cycles, list, server = null, unlinked = false, bossId = null, proven = false) {
  if (!cycles.length) return [];
  const oneBoard = bossId != null && cycles.length === 1;
  const narrow = oneBoard ? [cycles[0], bossId] : [];        // CREDITED_COPIES(true)'s binds, first in each query
  const bests = (kinds, proofOnly) => env.DB.prepare(
    `SELECT s.who AS discordId, s.server, s.cycle, s.boss_id AS bossId, s.boss_name AS bossName, s.run_score AS score, s.stars,
       CASE WHEN ${clearedSql("interlink_run", list)} AND s.cleared = 1 AND s.clear_time_s IS NOT NULL THEN s.clear_time_s END AS clearTimeS,
       s.p_dps AS avgDps, s.p_break AS breakValue, s.p_taken AS damageTaken, s.p_heal AS heal,
       s.team_dps AS teamDps, json_extract(s.extra_json, '$.starCap') AS sentCap,
       s.submission_id AS runId, s.kind, s.evidence_key IS NOT NULL AS hasProof,
       s.outcome, s.clear_time_s AS runTimeS,               -- how it ended, and the battle's clock for every ending
       json_extract(s.extra_json, '$.timeLimitS') AS sentLimit,
       -- the character that played the run (an account can link several), else the account's latest-seen one
       CASE WHEN s.who LIKE 'name:%' THEN s.teammate ELSE COALESCE(
         (SELECT character_name FROM game_characters gc WHERE gc.discord_id = s.who AND gc.game_uid = COALESCE(s.teammate_uid, s.game_uid)),
         (SELECT character_name FROM game_characters gc WHERE gc.discord_id = s.who AND gc.character_name IS NOT NULL
          ORDER BY gc.last_seen_at DESC LIMIT 1)) END AS player,
       CASE WHEN s.who LIKE 'name:%' THEN NULL ELSE COALESCE(
         (SELECT game_uid FROM game_characters gc WHERE gc.discord_id = s.who AND gc.game_uid = COALESCE(s.teammate_uid, s.game_uid)
            AND gc.character_name IS NOT NULL),
         (SELECT game_uid FROM game_characters gc WHERE gc.discord_id = s.who AND gc.character_name IS NOT NULL
          ORDER BY gc.last_seen_at DESC LIMIT 1)) END AS uid,
       CASE WHEN s.who LIKE 'name:%' THEN s.seen_uid END AS seenUid,   -- an unclaimed teammate's UID from the run
       (SELECT CASE WHEN p.is_public = 1 THEN p.public_id END FROM profiles p WHERE p.discord_id = s.who) AS profileId,
       ${discordNameSql("s.who")} AS discordName,
       s.created_at AS firstAt, COALESCE(s.played_at, s.created_at) AS playedAt,
       ${COPY_GROUP("s")} AS runGroup, s.run_first AS runFirst    -- which run the picked copy is, and when it first arrived
     FROM (SELECT r.*, ROW_NUMBER() OVER (PARTITION BY r.who, r.cycle, r.boss_id
             ORDER BY COALESCE(r.stars, -1) DESC, COALESCE(r.run_score, -1) DESC,
               CASE WHEN r.kind = 'interlink_run' THEN 0 ELSE 1 END, r.run_first ASC, ${OWN_COPY_FIRST("r")}, r.created_at ASC) AS pick
           FROM (SELECT c.*, ${RUN_SCORE("c")} AS run_score FROM ${CREDITED_COPIES(oneBoard, "'interlink_run', 'interlink_best'")} c) r
           WHERE r.status = 'visible' AND r.kind IN (${kinds})${proofOnly ? " AND r.evidence_key IS NOT NULL AND COALESCE(r.outcome, '') <> 'invalid'" : ""} AND (r.run_score IS NOT NULL OR r.stars IS NOT NULL)
             AND r.boss_id IS NOT NULL AND r.cycle IN (${cycles.map(() => "?").join(", ")})${server ? " AND r.server = ?" : ""}
             AND ${onBoards(unlinked, "r")}) s
     WHERE s.pick = 1`,
  ).bind(...narrow, ...cycles, ...(server ? [server] : [])).all();
  const { results } = await bests("'interlink_run', 'interlink_best'", proven);
  // each player's own best of each ladder's figure (withOwnBest)
  const ownBests = new Map();
  const figures = await env.DB.prepare(
    `SELECT r.who, r.cycle, r.boss_id AS bossId, r.submission_id AS runId, r.kind, ${RUN_SCORE("r")} AS score, r.stars, r.cleared,
       r.clear_time_s AS clear, r.team_dps AS teamDps, r.p_dps AS dps, r.p_break AS "break", r.p_heal AS heal,
       r.p_taken AS taken, r.outcome, json_extract(r.extra_json, '$.timeLimitS') AS sentLimit, r.created_at AS firstAt,
       COALESCE(r.played_at, r.created_at) AS playedAt, r.server,
       json_extract(r.extra_json, '$.starCap') AS sentCap,
       (r.evidence_key IS NOT NULL OR r.battle_evidence_key IS NOT NULL) AS hasProof, r.evidence_key IS NOT NULL AS hasResultPicture,
       ${COPY_GROUP("r")} AS runGroup, r.run_first AS runFirst,
       COALESCE(r.teammate_uid, CASE WHEN r.teammate IS NULL THEN r.game_uid END) AS memberUid
     FROM ${CREDITED_COPIES(oneBoard, "'interlink_run', 'interlink_best'")} r
     WHERE r.status = 'visible' AND r.kind IN ('interlink_run', 'interlink_best') AND COALESCE(r.outcome, '') <> 'invalid' AND r.boss_id IS NOT NULL
       AND r.cycle IN (${cycles.map(() => "?").join(", ")})${server ? " AND r.server = ?" : ""} AND ${onBoards(unlinked, "r")}
     ORDER BY r.run_first ASC, ${OWN_COPY_FIRST("r")}, r.created_at ASC, r.submission_id ASC`,
  ).bind(...narrow, ...cycles, ...(server ? [server] : [])).all();
  const copiesOf = new Map();         // "<who>|<runGroup>" -> the copies of that run crediting them (fillFromCopies)
  const members = new Map();          // who was on each run: runGroup -> Set of who
  const memberUids = new Map();       // and the UIDs those credits came with: runGroup -> Set of game UIDs
  for (const run of figures.results || []) {
    if (!members.has(run.runGroup)) { members.set(run.runGroup, new Set()); memberUids.set(run.runGroup, new Set()); }
    members.get(run.runGroup).add(run.who);
    if (run.memberUid) memberUids.get(run.runGroup).add(String(run.memberUid));
    if (proven && !run.hasResultPicture) continue;
    const key = `${run.who}|${run.cycle}|${run.bossId}`;
    const own = ownBests.get(key) || {};
    // a clear counts as the boards count one: finished, with that boss's stars for a clear that week
    const week = interlinkCycle(list, run.cycle);
    const slot = week ? week.bosses.findIndex((boss) => boss.id === String(run.bossId)) : -1;
    const rule = runStarRule(run.cycle, slot, Number.isInteger(run.sentCap) && run.sentCap >= 10 && run.sentCap <= 100 ? run.sentCap : null).clear;
    const cleared = run.cleared === 1 && (!rule || (Number(run.stars) || 0) >= rule) && run.outcome !== "ended-early" && killedByScore(run.cycle, slot, run.score) !== false;
    const atTheEnd = killedAtTheEnd(run.cycle, slot, run.score);
    if (run.kind === "interlink_run") {
      const mine = `${run.who}|${run.runGroup}`;
      copiesOf.set(mine, [...(copiesOf.get(mine) || []), boardRun(run, cleared, atTheEnd)]);
    }
    for (const ladderId of OWN_BEST_LADDERS) {
      if (ladderId !== "score" && run.kind !== "interlink_run") continue;   // a menu best has only its score
      if (ladderId === "clear" && !cleared) continue;
      const value = Number(run[ladderId]);
      if (run[ladderId] == null || !Number.isFinite(value)) continue;
      const best = own[ladderId];
      if (!best || (INTERLINK_LADDERS[ladderId].ascending ? value < best.value : value > best.value)) {
        own[ladderId] = { value, runId: run.runId, hasProof: Boolean(run.hasProof), group: run.runGroup, first: run.runFirst, server: run.server,
          run: run.kind === "interlink_run" ? boardRun(run, cleared, atTheEnd) : null, memberUid: run.memberUid };
      }
    }
    ownBests.set(key, own);
  }
  // a run by another of the account's characters than the row's shows that character
  const others = [];
  for (const row of results || []) {
    const own = ownBests.get(`${row.discordId}|${row.cycle}|${row.bossId}`) || {};
    Object.defineProperty(row, "ownBests", { value: own, enumerable: false });
    if (row.kind === "interlink_run") fillFromCopies(row, copiesOf.get(`${row.discordId}|${row.runGroup}`));
    for (const best of Object.values(own)) {
      if (best.run) fillFromCopies(best.run, copiesOf.get(`${row.discordId}|${best.group}`));
      if (best.run && best.memberUid && row.uid && String(best.memberUid) !== String(row.uid)) others.push({ who: row.discordId, best });
    }
  }
  if (others.length) {
    const named = new Map((await allIn(env, [...new Set(others.map(({ best }) => String(best.memberUid)))], (ids) =>
      `SELECT discord_id AS who, game_uid AS uid, character_name AS name FROM game_characters
       WHERE character_name IS NOT NULL AND game_uid IN (${ids})`)).map((row) => [`${row.who}|${row.uid}`, row.name]));
    for (const { who, best } of others) {
      const name = named.get(`${who}|${best.memberUid}`);
      if (name) Object.assign(best.run, { player: name, uid: String(best.memberUid) });
    }
  }
  // A best sent from the game's menu that matches a run's score goes onto that run: the run keeps the row, and its
  // pictures open with the menu's (menuProofId). Only a menu best higher than every run (or with no run at all) has
  // a row of its own (the owner, 7 Nov). Such a row's other figures and their pictures come from the player's best
  // run with pictures of that boss and week, so the DPS, clear, BREAK, damage and healing ladders show that run.
  if ((results || []).some((row) => row.kind === "interlink_run")) {
    const menus = new Map(((await bests("'interlink_best'", true)).results || [])
      .map((menu) => [`${menu.discordId}|${menu.cycle}|${menu.bossId}`, menu]));
    for (const row of results || []) {
      const menu = row.kind === "interlink_run" && menus.get(`${row.discordId}|${row.cycle}|${row.bossId}`);
      if (menu && menu.stars === row.stars && menu.score === row.score) row.menuProofId = menu.runId;
    }
  }
  if ((results || []).some((row) => row.kind === "interlink_best")) {
    const runs = new Map(((await bests("'interlink_run'", true)).results || [])
      .map((run) => [`${run.discordId}|${run.cycle}|${run.bossId}`, run]));
    for (const row of results || []) {
      const run = row.kind === "interlink_best" && runs.get(`${row.discordId}|${row.cycle}|${row.bossId}`);
      if (!run) continue;
      row.figureRuns = {};
      for (const [metric, figure] of Object.entries(ROW_FIGURES)) {
        if (metric === "score" || row[figure] != null || run[figure] == null) continue;
        row[figure] = run[figure];
        row.figureRuns[metric] = run.runId;
      }
      for (const field of ["teamDps", "outcome", "runTimeS", "sentLimit"]) row[field] ??= run[field];
    }
  }
  // a teammate's name nobody claimed yet: marked when it looks like a claimed one
  const identities = await nameIdentities(env, (results || []).filter((row) => String(row.discordId).startsWith("name:")).map((row) => row.player));
  for (const row of results || []) {
    row.unclaimed = String(row.discordId).startsWith("name:");
    row.lookalike = row.unclaimed && identities(row.player).lookalike;
    if (!row.discordName) delete row.discordName;          // only for players who picked their Discord name
    if (!row.seenUid) delete row.seenUid;
  }
  // A week the game data lists only counts its own three bosses: a misread boss name (the battle prep screen's name
  // sits over the boss art) can't add a fourth board or count a score twice.
  const out = (results || []).filter((row) => {
    const cycle = interlinkCycle(list, row.cycle);
    return !cycle || cycle.bosses.some((boss) => boss.id === String(row.bossId));
  }).map((row) => {
    // the SQL keeps runs with at least the old 15 stars; that week's rules may ask more for that boss slot
    const cycle = interlinkCycle(list, row.cycle);
    const slot = cycle ? cycle.bosses.findIndex((boss) => boss.id === String(row.bossId)) : -1;
    const clear = slot >= 0 ? runStarRule(row.cycle, slot, Number.isInteger(row.sentCap) && row.sentCap >= 10 && row.sentCap <= 100 ? row.sentCap : null).clear : null;
    if (clear && (Number(row.stars) || 0) < clear) row.clearTimeS = null;
    // the leader ended it: no clear (a run stored as a kill under any kill's score too)
    if (row.kind === "interlink_run" && row.outcome === "cleared" && killedByScore(row.cycle, slot, row.score) === false) row.outcome = "ended-early";
    if (row.outcome === "ended-early") row.clearTimeS = null;
    // stored before full stars at the clock's end counted as time-up (2 Nov): read as it is now
    if (row.outcome === "cleared" && row.runTimeS != null && !killedAtTheEnd(row.cycle, slot, row.score)
      && row.runTimeS >= timeLimitOf(row.sentLimit, row.runTimeS, row.cycle)) row.outcome = "time-up";
    delete row.sentCap; delete row.sentLimit;
    return row;
  });
  // who was on each run (a board's "also on this run"), beside the rows so every other caller reads them as before
  Object.defineProperty(out, "runMembers", { value: members, enumerable: false });
  Object.defineProperty(out, "runMemberUids", { value: memberUids, enumerable: false });
  return out;
}

// A boss board: most stars, then highest score, then fastest clear (no clear last), then the run that got there first
// (rankedTeams: one row per run).
function rankedBossRuns(rows) {
  const time = (row) => (row.clearTimeS == null ? Infinity : Number(row.clearTimeS));
  const figures = (a, b) => (Number(b.stars) || 0) - (Number(a.stars) || 0) || (Number(b.score) || 0) - (Number(a.score) || 0)
    || (time(a) === time(b) ? 0 : time(a) - time(b));
  return rankedTeams(rows, figures, true);
}

// Places with ties (the rule of the boss boards, rankedTeams): rows equal on everything the order compares share the
// place of the first of them, and the next place is skipped (1, 1, 3). figures(a, b): the order, never who arrived
// first; equal rows are listed by who got there first (firstAt). Each row gets rank.
function placed(rows, figures) {
  let lead = null; let place = 0;
  return rows.sort((a, b) => figures(a, b) || a.firstAt - b.firstAt).map((row, index) => {
    if (!lead || figures(lead, row) !== 0) { lead = row; place = index + 1; }
    return { rank: place, ...row };
  });
}
function ranked(rows, key) {
  return placed(rows, (a, b) => (Number(b[key]) || 0) - (Number(a[key]) || 0));
}
// The Season Ladder's orders (?sort=): combined score, or total stars then score. The profile's places use the same.
const SEASON_ORDERS = Object.freeze({
  total: (a, b) => b.total - a.total,
  stars: (a, b) => b.stars - a.stars || b.total - a.total,
});

function publicCycle(cycle) {
  return cycle ? { id: cycle.id, season: cycle.season, start: cycle.start, end: cycle.end, bosses: cycle.bosses } : null;
}

// One player's standing in an Interlink season (score, stars, weeks played, rank among everyone), for profiles.
// pre: { list, rows } already read (interlinkBests over every week: a season's are those of its weeks)
async function interlinkSeasonStanding(env, discordId, season = null, pre = null) {
  const list = pre?.list || await interlinkCycles(env);
  if (season == null) season = currentInterlinkCycle(list, undefined, { ahead: false }).season;   // a season ends with its last week played
  const cycles = list.filter((cycle) => cycle.season === season).map((cycle) => cycle.id);
  const totals = new Map();
  for (const row of pre?.rows ? pre.rows.filter((item) => cycles.includes(item.cycle)) : await interlinkBests(env, cycles, list)) {
    const player = totals.get(row.discordId) || { total: 0, stars: 0, weeks: new Set(), firstAt: row.firstAt };
    player.total += Number(row.score) || 0; player.stars += Number(row.stars) || 0; player.weeks.add(row.cycle);
    player.firstAt = Math.min(player.firstAt, row.firstAt);
    totals.set(row.discordId, player);
  }
  const mine = totals.get(discordId);
  if (!mine) return { season, total: 0, stars: 0, weeks: 0, rank: null, players: totals.size };
  // the place the Season Ladder gives (ties share it)
  const rank = placed([...totals].map(([id, p]) => ({ id, ...p })), SEASON_ORDERS.total).find((p) => p.id === discordId).rank;
  return { season, total: mine.total, stars: mine.stars, weeks: mine.weeks.size, rank, players: totals.size };
}

// A player's Interlink by season part, for the profile's Interlink card. A part is a split of a season (Season 1.0 is
// weeks 3000-3005, 1.1 started at the 4000 reset): its total only counts its own weeks (the owner, 7 Nov: 1.0's scores
// never count toward 1.1). The current part comes with its weeks, newest first, each with this player's best of each
// boss (as the boards count them); earlier parts with their totals only. Ranks are among every player on the boards.
// pre: { list, rows } already read (the weeks and interlinkBests over all of them), so the profile reads them once
function interlinkPartsOf(list) {
  const parts = new Map();
  for (const season of interlinkSeasons(list)) {
    season.splits.forEach((split, index) => {
      const label = season.season >= 1 ? `Season ${season.season}.${index}`
        : season.splits.length > 1 ? `${season.label} · ${split.label}` : season.label;
      parts.set(`${season.season}|${split.id}`, { season: season.season, split: split.id, label, start: split.start, end: split.end, cycles: [] });
    });
  }
  for (const cycle of list) parts.get(`${cycle.season}|${interlinkSplitOf(cycle.id)}`)?.cycles.push(cycle);
  return parts;
}
async function interlinkProfileParts(env, discordId, pre = null) {
  const list = pre?.list || await interlinkCycles(env);
  if (!list.length) return null;
  const now = Math.floor(Date.now() / 1000);
  const currentWeek = currentInterlinkCycle(list, now);
  const parts = interlinkPartsOf(list);
  const rows = pre?.rows || await interlinkBests(env, list.map((cycle) => cycle.id), list);
  const partOf = (cycleId) => {
    const cycle = interlinkCycle(list, cycleId);
    return cycle ? parts.get(`${cycle.season}|${interlinkSplitOf(cycle.id)}`) : null;
  };
  // every player's total in every part, for the ranks
  const totals = new Map();             // part -> Map(player -> { total, firstAt })
  for (const row of rows) {
    const part = partOf(row.cycle);
    if (!part) continue;
    const players = totals.get(part) || new Map();
    const player = players.get(row.discordId) || { total: 0, firstAt: row.firstAt };
    player.total += Number(row.score) || 0;
    player.firstAt = Math.min(player.firstAt, row.firstAt);
    players.set(row.discordId, player);
    totals.set(part, players);
  }
  const mine = rows.filter((row) => row.discordId === discordId);
  const summary = (part) => {
    const players = totals.get(part) || new Map();
    const own = mine.filter((row) => partOf(row.cycle) === part);
    const me = players.get(discordId);
    // the place the Season Ladder gives that part (ties share it)
    const rank = me ? placed([...players].map(([id, p]) => ({ id, ...p })), SEASON_ORDERS.total).find((p) => p.id === discordId).rank : null;
    return {
      season: part.season, split: part.split, label: part.label, start: part.start, end: part.end,
      total: own.reduce((sum, row) => sum + (Number(row.score) || 0), 0),
      stars: own.reduce((sum, row) => sum + (Number(row.stars) || 0), 0),
      weeksPlayed: new Set(own.map((row) => row.cycle)).size, rank, players: players.size,
    };
  };
  const current = partOf(currentWeek.id);
  const weeks = current ? current.cycles.filter((cycle) => cycle.start <= now || cycle.id === currentWeek.id).sort((a, b) => b.start - a.start).map((cycle) => {
    const bests = mine.filter((row) => row.cycle === cycle.id);
    const slot = (bossId) => (cycle.bosses || []).findIndex((boss) => String(boss.id) === String(bossId));
    return {
      cycle: cycle.id, start: cycle.start, end: cycle.end, current: cycle.id === currentWeek.id,
      total: bests.reduce((sum, row) => sum + (Number(row.score) || 0), 0),
      stars: bests.reduce((sum, row) => sum + (Number(row.stars) || 0), 0),
      maxStars: interlinkStarCaps(cycle.id).reduce((sum, cap) => sum + cap, 0),
      bosses: bests.sort((a, b) => slot(a.bossId) - slot(b.bossId)).map((row) => ({
        id: row.bossId, name: bossLabel(cycle, row), ...pairField([cycle], row.bossId, cycle.id),
        score: row.score, stars: row.stars, maxStars: interlinkStarCaps(cycle.id)[slot(row.bossId)] ?? null, outcome: row.outcome || null,
        clearTimeS: row.clearTimeS ?? null, runTimeS: row.runTimeS ?? null, runId: row.runId,
        ...(row.hasProof ? { proofId: row.runId } : {}), ...(row.menuProofId ? { menuProofId: row.menuProofId } : {}),
      })),
    };
  }).filter((week) => week.bosses.length) : [];
  return {
    current: current ? { ...summary(current), weeks } : null,
    previous: [...parts.values()].filter((part) => part !== current && part.start < (current?.start ?? Infinity))
      .sort((a, b) => b.start - a.start).map(summary).filter((part) => part.weeksPlayed),
  };
}
// a boss as the boards name it: a two-boss fight by both bosses
function bossLabel(cycle, row) {
  const boss = (cycle.bosses || []).find((item) => String(item.id) === String(row.bossId));
  return boss?.second?.name ? `${boss.name || row.bossName} + ${boss.second.name}` : row.bossName || boss?.name || null;
}

// ---------------------------------------------------------------- trophies
// A profile's trophies: the player's personal best of each measure a board ranks, with its place on that board's
// ladder ("#3 of 41", ranked as the board ranks it: each player's best) and the run behind it, whose pictures are its
// proof. Only figures the public boards already show, so a profile shows them with its leaderboard standing (the
// "standings" part). Interlink: every week and boss board, each ladder (INTERLINK_LADDERS, but stars: a cap many
// share), and the best week total; Holo-Battle Sim: the fastest clear of each trial at the hardest difficulty cleared;
// Egg Heist: the best season standing, best loot and fastest escape.
// - shot: the picture the figure is read from first. Battle Data ("battle") shows the whole party: the meter sends it
//   as one crop, with no rectangle per player, so the viewer opens the whole screen and says whose row it is (slice).
const INTERLINK_TROPHIES = Object.freeze([
  Object.freeze({ id: "interlink-score", ladder: "score", proof: "score", label: "Best Interlink score", unit: "score" }),
  Object.freeze({ id: "interlink-clear", ladder: "clear", proof: "clear", label: "Fastest Interlink clear", unit: "time" }),
  Object.freeze({ id: "interlink-dps", ladder: "dps", proof: "dps", label: "Best Avg DPS", unit: "number", shot: "battle" }),
  Object.freeze({ id: "interlink-team-dps", ladder: "teamDps", proof: "teamDps", label: "Best team DPS", unit: "number" }),
  Object.freeze({ id: "interlink-break", ladder: "break", proof: "break", label: "Best BREAK damage", unit: "number", shot: "battle" }),
  Object.freeze({ id: "interlink-heal", ladder: "heal", proof: "heal", label: "Best healing", unit: "number", shot: "battle" }),
]);
const LADDER_FIGURE_NAMES = Object.freeze({ dps: "Avg DPS", break: "BREAK", heal: "Healing" });

// a better trophy candidate: the better figure, then the better place, then the earlier
function betterTrophy(candidate, best, ascending) {
  if (!best) return true;
  if (candidate.value !== best.value) return ascending ? candidate.value < best.value : candidate.value > best.value;
  return candidate.position < best.position || (candidate.position === best.position && candidate.firstAt < best.firstAt);
}

// rows: interlinkBests over every week (every player's best of each week and boss, as the boards count them)
function interlinkTrophies(rows, list, discordId) {
  const mine = rows.filter((row) => row.discordId === discordId);
  if (!mine.length) return [];
  // the week by the days of the server the player was on that week (more than one: the whole window)
  const weekContext = (week) => {
    const servers = new Set(mine.filter((row) => String(row.cycle) === week.id && row.server).map((row) => row.server));
    return { cycle: week.id, ...serverWeekDays(week, servers.size === 1 ? [...servers][0] : null) };
  };
  const boards = new Map();
  for (const row of rows) {
    const key = `${row.cycle}|${row.bossId}`;
    if (!boards.has(key)) boards.set(key, []);
    boards.get(key).push(row);
  }
  const rankings = new Map();                       // "<week>|<boss>|<ladder>" -> that board ranked by that ladder
  const rankedBoard = (row, ladder) => {
    const key = `${row.cycle}|${row.bossId}|${ladder}`;
    if (!rankings.has(key)) rankings.set(key, rankedLadder(boards.get(`${row.cycle}|${row.bossId}`).map((entry) => withOwnBest(entry, ladder)), ladder));
    return rankings.get(key);
  };
  const trophies = [];
  for (const trophy of INTERLINK_TROPHIES) {
    const ladder = INTERLINK_LADDERS[trophy.ladder];
    let best = null;
    for (const row of mine) {
      const board = rankedBoard(row, trophy.ladder);
      const placed = board.find((entry) => entry.discordId === discordId);
      if (!placed) continue;
      // "of M" as the board counts it: its team rows on a team ladder (rankedTeams' team numbers), players on the others
      const teams = !ONE_PLAYER_LADDERS.includes(trophy.ladder);
      const candidate = { value: Number(placed[ladder.key]), position: placed.rank, players: teams ? (board.at(-1)?.team ?? 0) : board.length,
        counts: teams ? "teams" : "players", firstAt: row.firstAt, row: placed };
      if (betterTrophy(candidate, best, ladder.ascending)) best = candidate;
    }
    if (!(best?.value > 0)) continue;                 // a 0 is nobody's best: a player who never healed has no "Best healing"
    const { row } = best;
    const week = interlinkCycle(list, row.cycle);
    // the board's proof for this figure: the row's one run, or the run a menu best took the figure from
    const ownProof = row.figureRuns && trophy.proof in row.figureRuns;
    const proofId = ownProof ? row.figureRuns[trophy.proof] : (row.hasProof ? row.runId : null);
    trophies.push({
      id: trophy.id, mode: "interlink", label: trophy.label, unit: trophy.unit, value: best.value,
      ...(trophy.unit === "score" ? { stars: row.stars ?? null } : {}),
      context: { boss: { id: String(row.bossId), name: week ? bossLabel(week, row) : row.bossName || null },
        week: week ? weekContext(week) : { cycle: row.cycle } },
      character: row.player || null,
      submissionId: row.figureRuns?.[trophy.proof] || row.runId,
      placement: { position: best.position, players: best.players, counts: best.counts },
      board: { mode: "interlink", kind: "interlink_boss", week: String(row.cycle), boss: String(row.bossId), ladder: trophy.ladder },
      proof: proofId ? { id: proofId, shot: trophy.shot || "summary", ...(trophy.proof === "score" && row.menuProofId ? { menuId: row.menuProofId } : {}),
        ...(trophy.shot === "battle" ? { slice: { figure: LADDER_FIGURE_NAMES[trophy.ladder], player: row.player || null } } : {}) } : null,
    });
  }
  // the best week: its bosses' bests added up, ranked as the week's total board ranks it
  const weeks = new Map();
  for (const row of rows) {
    if (!weeks.has(row.cycle)) weeks.set(row.cycle, new Map());
    const players = weeks.get(row.cycle);
    const player = players.get(row.discordId) || { discordId: row.discordId, total: 0, stars: 0, firstAt: row.firstAt };
    player.total += Number(row.score) || 0;
    player.stars += Number(row.stars) || 0;
    player.firstAt = Math.min(player.firstAt, row.firstAt);
    players.set(row.discordId, player);
  }
  let bestWeek = null;
  for (const [cycle, players] of weeks) {
    if (!players.has(discordId)) continue;
    const board = ranked([...players.values()], "total");
    const placed = board.find((entry) => entry.discordId === discordId);
    const candidate = { value: placed.total, stars: placed.stars, position: placed.rank, players: board.length, firstAt: placed.firstAt, cycle };
    if (betterTrophy(candidate, bestWeek, false)) bestWeek = candidate;
  }
  if (bestWeek?.value > 0) {
    const week = interlinkCycle(list, bestWeek.cycle);
    trophies.push({
      id: "interlink-week", mode: "interlink", label: "Best Interlink week", unit: "score", value: bestWeek.value, stars: bestWeek.stars,
      context: { week: week ? weekContext(week) : { cycle: bestWeek.cycle } },
      submissionId: null,                     // three bosses' runs: each boss's proof is on the Interlink card and the board
      placement: { position: bestWeek.position, players: bestWeek.players, counts: "players" },
      board: { mode: "interlink", kind: "interlink_boss", week: String(bestWeek.cycle) },
      proof: null,
    });
  }
  return trophies;
}

// Holo-Battle Sim: each trial's fastest clear at the hardest difficulty this player cleared it on (one tile a trial)
function simTrophies(entries) {
  const byTrial = new Map();
  for (const entry of entries || []) {
    if (!entry.trial || entry.clearTimeS == null) continue;
    const season = simSeasonOf(entry.trial, null, entry.cycle);
    const hardness = season ? season.difficulties.indexOf(entry.difficulty) : -1;
    const key = `${entry.cycle}|${entry.trial}`;
    const held = byTrial.get(key);
    if (!held || hardness > held.hardness || (hardness === held.hardness && entry.clearTimeS < held.entry.clearTimeS)) byTrial.set(key, { entry, hardness });
  }
  return [...byTrial.values()].sort((a, b) => String(b.entry.cycle).localeCompare(String(a.entry.cycle)) || a.entry.trial.localeCompare(b.entry.trial))
    .map(({ entry }) => ({
      id: `sim-${entry.cycle}-${entry.trial}`.toLowerCase(), mode: "sim", label: `Fastest ${entry.trialName || entry.trial}`, unit: "time",
      value: entry.clearTimeS,
      context: { trial: entry.trial, trialName: entry.trialName || entry.trial, difficulty: entry.difficulty || null, season: entry.cycle, seasonLabel: simSeasonLabel(entry.cycle) },
      character: entry.character || null,
      submissionId: entry.submissionId,
      placement: { position: entry.position, players: entry.players },
      board: { mode: "sim", kind: "sim_run", cycle: String(entry.cycle), trial: entry.trial, ...(entry.difficulty ? { difficulty: entry.difficulty } : {}) },
      proof: { id: entry.submissionId, shot: "summary" },
    }));
}

// Egg Heist: the best season standing (highest rank, then Emperor stars, then rank points; the newer season on a tie),
// the best loot and the fastest escape in a match
function eggHeistTrophies(seasons, loot, escape) {
  const trophies = [];
  const tierOf = (entry) => [entry.seasonRank?.tier || 0, entry.stars || 0, entry.score || 0];
  const best = [...(seasons || [])].sort((a, b) => {
    const [x, y] = [tierOf(a), tierOf(b)];
    return y[0] - x[0] || y[1] - x[1] || y[2] - x[2] || String(b.cycle).localeCompare(String(a.cycle));
  })[0];
  if (best) {
    trophies.push({
      id: "eggheist-season", mode: "eggheist", label: "Best Egg Heist season", unit: "rank",
      value: best.seasonRank?.name || (best.seasonRank?.tier ? `Tier ${best.seasonRank.tier}` : "Unranked"),
      rank: best.seasonRank ? { tier: best.seasonRank.tier, name: best.seasonRank.name || null } : null,
      ...(best.seasonRank?.tier === 7 ? { stars: best.stars ?? null } : { points: best.score ?? null }),
      context: { season: best.cycle },
      character: best.character || null,
      submissionId: best.submissionId,
      placement: { position: best.position, players: best.players, counts: best.counts },
      board: { mode: "eggheist", kind: "eggheist_season", cycle: String(best.cycle) },
      proof: { id: best.submissionId, shot: "summary" },
    });
  }
  const match = (entry, id, label, unit, value, sort) => entry && value != null && trophies.push({
    id, mode: "eggheist", label, unit, value,
    context: { difficulty: entry.difficulty || null, season: entry.cycle || null },
    character: entry.character || null,
    submissionId: entry.submissionId,
    placement: { position: entry.position, players: entry.players },
    board: { mode: "eggheist", kind: "eggheist_match", cycle: "all", ...(sort ? { sort } : {}) },     // the place is over all seasons
    proof: { id: entry.submissionId, shot: "summary" },
  });
  match(loot?.[0], "eggheist-loot", "Best Egg Heist loot", "score", loot?.[0]?.score, null);
  match(escape?.[0], "eggheist-escape", "Fastest Egg Heist extraction", "time", escape?.[0]?.clearTimeS, "clear_time_s");
  return trophies;
}

// Every trophy of a player. pre: what the profile already read - the weeks (list), interlinkBests over all of them
// (rows) and boardStandings by kind (leaderboards). One query more for each extra Egg Heist ladder, and one for the
// proof pictures, the check badge and the date of the runs behind the trophies.
async function profileTrophies(env, discordId, { list, rows, leaderboards }) {
  const escape = await boardStandings(env, discordId, "eggheist_match", "clear_time_s");
  const trophies = [
    ...interlinkTrophies(rows, list, discordId),
    ...simTrophies(leaderboards.sim_run),
    ...eggHeistTrophies(leaderboards.eggheist_season, leaderboards.eggheist_match, escape),
  ];
  const ids = [...new Set(trophies.flatMap((trophy) => [trophy.submissionId, trophy.proof?.id]).filter(Boolean))];
  const runs = new Map();
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    const { results } = await env.DB.prepare(
      `SELECT submission_id AS id, COALESCE(played_at, created_at) AS at, verify_state AS state, ${CHECK_REVIEW("leaderboard_submissions")} AS review, proof_pruned_at AS prunedAt,
         evidence_key IS NOT NULL AS summary, battle_evidence_key IS NOT NULL AS battle,
         json_extract(extra_json, '$.proofParty') IS NOT NULL AS party, json_extract(extra_json, '$.proofGizmos') IS NOT NULL AS gizmos
       FROM leaderboard_submissions WHERE submission_id IN (${chunk.map(() => "?").join(", ")})`,
    ).bind(...chunk).all();
    for (const run of results || []) runs.set(run.id, run);
  }
  return trophies.map((trophy) => {
    const run = runs.get(trophy.submissionId);
    const shown = runs.get(trophy.proof?.id);
    let proof = null;
    if (trophy.proof && shown && !shown.prunedAt && [shown.summary, shown.battle, shown.party, shown.gizmos].some((has) => Number(has) === 1)) {
      // no Battle Data picture: the run's first one, and nothing to say about rows
      const battle = trophy.proof.shot === "battle" && Number(shown.battle) === 1;
      const { slice, ...rest } = trophy.proof;
      proof = { ...rest, shot: battle ? "battle" : "summary", check: runCheckBadge(shown.state, shown.review), ...(battle && slice ? { slice } : {}) };
    }
    return { ...trophy, playedAt: run ? Number(run.at) || null : null, proof };
  });
}

// The board standing a profile shows (leaderboards) and its trophies, read together: the Interlink weeks' bests once.
async function profileBoards(env, discordId) {
  const kinds = Object.keys(LEADERBOARD_KINDS);
  const standings = await Promise.all(kinds.map((kind) => boardStandings(env, discordId, kind)));
  const leaderboards = Object.fromEntries(kinds.map((kind, index) => [kind, standings[index]]));
  const list = await interlinkCycles(env);
  const rows = list.length ? await interlinkBests(env, list.map((cycle) => cycle.id), list) : [];
  // Interlink entries: their place on that week's boss board as the board ranks it (its Score ladder, team rows), not a
  // count of their own: the same function the board uses, so the two never disagree
  for (const kind of ["interlink_run", "interlink_best"]) {
    leaderboards[kind] = (leaderboards[kind] || []).map((entry) => {
      const board = rankedLadder(rows.filter((row) => row.cycle === entry.cycle && String(row.bossId) === String(entry.boss?.id))
        .map((row) => withOwnBest(row, "score")), "score");
      const mine = board.find((row) => row.discordId === discordId);
      const named = entry.boss ? { ...entry, boss: { ...entry.boss, ...pairField(list, entry.boss.id, entry.cycle) } } : entry;
      return mine ? { ...named, position: mine.rank, players: board.at(-1)?.team ?? 0, counts: "teams" } : named;
    });
  }
  leaderboards.interlinkSeason = list.length ? await interlinkSeasonStanding(env, discordId, null, { list, rows }) : await interlinkSeasonStanding(env, discordId);
  leaderboards.interlinkParts = await interlinkProfileParts(env, discordId, { list, rows });
  let trophies = [];
  try {
    trophies = await profileTrophies(env, discordId, { list, rows, leaderboards });
  } catch (error) {
    console.error("Could not gather the profile's trophies", error);    // the rest of the profile still shows
  }
  return { leaderboards, trophies };
}

// A board row's seat (1P-4P) on the run it shows: the seat of the row's card on that run (cardSeats), the card found by
// the row's UID, else by its name (folded), else by its skeleton, each only when one card fits. A run without cards:
// the Party screen's slot of the row's name (lineupSeats).
function seatOf(row, run) {
  if (!run) return null;
  const cards = (run.players || []).map((card, index) => ({ card, index })).filter(({ card }) => card && typeof card === "object");
  if (!cards.length) return run.seats?.get(seatKey(row.player)) || null;
  const one = (found) => (found.length === 1 ? found[0] : null);
  const name = seatKey(row.player);
  const skeleton = typeof row.player === "string" ? nameSkeleton(row.player) : "";
  const match = (row.uid ? one(cards.filter(({ card }) => card.uid && String(card.uid) === String(row.uid))) : null)
    || (name ? one(cards.filter(({ card }) => seatKey(card.name) === name)) : null)
    || (skeleton ? one(cards.filter(({ card }) => typeof card.name === "string" && nameSkeleton(card.name) === skeleton)) : null)
    // the run's own sender: the card their app marked as theirs, whatever name it read there (a misread own name)
    || (row.uid && run.senderUid && String(row.uid) === String(run.senderUid) ? one(cards.filter(({ card }) => card.self === true)) : null);
  return match ? run.cardSeats?.[match.index] || null : null;
}
// A player's own figures as a run stored them (players_json: Avg DPS, BREAK, healing), found by UID, else by the one
// stored player of their name; {} when none fits. For an "also" player: this run's figures, never their best run's.
function storedFigures(row, run) {
  const list = (run?.players || []).filter((player) => player && typeof player === "object");
  const byUid = row.uid ? list.filter((player) => player.uid === row.uid) : [];
  const byName = list.filter((player) => seatKey(player.name) && seatKey(player.name) === seatKey(row.player));
  const own = row.uid && run?.senderUid && String(row.uid) === String(run.senderUid) ? list.filter((player) => player.self === true) : [];
  const match = byUid.length === 1 ? byUid[0] : byName.length === 1 ? byName[0] : own.length === 1 ? own[0] : null;
  return match ? slotFigures(match) : {};
}
function slotFigures(slot) {
  const figures = {};
  for (const [from, to] of [["avgDps", "avgDps"], ["breakValue", "breakValue"], ["heal", "heal"]]) {
    if (Number.isFinite(slot[from])) figures[to] = slot[from];
  }
  return figures;
}
// The run's real players a team row shows nowhere else (the Teams view without Show unlinked: the owner, 22 Nov): every
// slot of the run that isn't a bot (the one bot rule), isn't one of the row's players or its "also" players (by UID, by
// name, or by seat), isn't a linked player credited with this run (the sender's own slot, or a teammate's recorded UID:
// those are ranked elsewhere or not on this ladder) and has a name. Each: { player, seat?, ...this run's figures }, as an
// "also" item carries them, never a rank, a profile, a UID or a Discord name. A slot whose name no copy agrees on
// (unsettled) is listed without it: { player: null, seat? }. By seat where known, else as stored.
// shown: the board rows on the team row and in its "also"; members/uids: runMembers/runMemberUids of the run.
function unlinkedOfRun(run, shown, members = new Set(), uids = new Set()) {
  if (!run || !Array.isArray(run.players)) return [];
  const names = new Set(shown.map((row) => seatKey(row.player)).filter(Boolean));
  const shownUids = new Set(shown.map((row) => row.uid).filter(Boolean).map(String));
  const seats = new Set(shown.map((row) => seatOf(row, run)).filter(Boolean));
  const senderLinked = run.sender != null && (members.has(run.sender) || shown.some((row) => row.discordId === run.sender));
  const found = [];
  run.players.forEach((slot, index) => {
    if (!slot || typeof slot !== "object" || slotIsBot(slot, run.lineup)) return;
    if (slot.self === true && senderLinked) return;                      // the sender's own slot, never counted twice
    if (slot.uid && (uids.has(String(slot.uid)) || shownUids.has(String(slot.uid)))) return;
    const key = seatKey(slot.name);
    const unsettled = slot.unsettled === true;
    if (!unsettled && (!key || names.has(key))) return;
    const seat = run.cardSeats?.[index] || null;                         // the card's own seat (cardSeats)
    if (seat && seats.has(seat)) return;
    found.push(unsettled ? { player: null, ...(seat ? { seat } : {}) }
      : { player: String(slot.name), ...(seat ? { seat } : {}), ...slotFigures(slot) });
  });
  return found.map((item, index) => ({ item, index }))
    .sort((a, b) => (a.item.seat ?? 9) - (b.item.seat ?? 9) || a.index - b.index).map(({ item }) => item);
}

// The main Aniimo of every player a boss board lists (entries, their "also" and "unlinked" players): main, the species'
// name, read as the Per Aniimo board reads it (interlinkMainRuns: every copy's Party screen, the picture's leads, the
// Battle Data cards' mains). The seat: the row's own, else the one with its Avg DPS. A nickname no picture settled, or a
// seat not found, gives none.
async function addBoardMains(env, bosses, runSeats, labelProof) {
  const shown = bosses.flatMap((boss) => boss.entries.map((entry) => ({ entry, id: entry.proofIds[labelProof] || entry.proofIds.score })))
    .filter(({ id }) => runSeats.has(id));
  if (!shown.length) return;
  try {
    const fold = (value) => String(value ?? "").trim().toLowerCase();
    const species = new Map(((await aniimoIndexOf(env))?.forms || []).map((form) => [fold(form.name), form.name]));
    const copiesOf = await sharedCopies(env, shown.map(({ id }) => runSeats.get(id).sharedRun));
    const lineups = new Map();
    for (const { entry, id } of shown) {
      if (!lineups.has(id)) {
        const { players, ...extra } = runSeats.get(id);
        lineups.set(id, (await runLineup(env, id, extra, JSON.stringify(players), { copiesOf })) || []);
      }
      const seats = lineups.get(id).filter((seat) => seat && !seat.ai);
      for (const player of [entry, ...(entry.also || []), ...(entry.unlinked || [])]) {
        const byDps = seats.filter((seat) => seat.avgDps != null && Number(seat.avgDps) === Number(player.avgDps));
        const seat = seats.find((one) => player.seat && one.slot === player.seat - 1) || (byDps.length === 1 ? byDps[0] : null);
        const main = seat && species.get(fold(seat.aniimo));
        if (main) player.main = main;
      }
    }
  } catch (error) {
    console.error("Could not read the boards' main Aniimo", error);      // the boards still show, without them
  }
}

// internal: the week's answer as an object, not a response (placement links read the board through it); null when the
// boards aren't open to everyone
// ---------------------------------------------------------------- Per Aniimo board (Interlink)
// Every credited Interlink run with its lineup and the player's seat on it (each card's Avg DPS, else its name): the
// runs the Per Aniimo board and the Rating (interlinkRating) rank. filters: { cycle, boss, party, server, unlinked }.
const foldName = (value) => String(value ?? "").trim().toLowerCase();
// folded name -> { name, icon, role, elements } (the basic form's art first). elements: every form's, as a lineup
// names the Aniimo but not its form
async function aniimoSpecies(env) {
  const index = await aniimoIndexOf(env);
  const species = new Map();
  for (const form of index?.forms || []) {
    const key = foldName(form.name);
    const elements = new Set([...(species.get(key)?.elements || []), ...(form.elements || []).map((element) => element.label)]);
    if (!species.has(key) || (form.basic && !species.get(key).basic)) species.set(key, { name: form.name, icon: form.icon, basic: form.basic, role: form.role });
    species.get(key).elements = [...elements];
  }
  return species;
}
async function interlinkMainRuns(env, list, { cycle = null, boss = null, party = null, server = null, unlinked = false } = {}) {
  const fold = foldName;
  const species = await aniimoSpecies(env);
  const binds = [];
  let where = `r.kind = 'interlink_run' AND r.status = 'visible' AND COALESCE(r.outcome, '') <> 'invalid'
    AND r.boss_id IS NOT NULL AND r.cycle IS NOT NULL AND typeof(r.p_dps) IN ('integer', 'real') AND r.p_dps > 0 AND ${onBoards(unlinked, "r")}`;
  if (cycle) { where += " AND r.cycle = ?"; binds.push(cycle); }
  if (boss) where += ` AND ${fightSql(fightsOf(list), boss, { boss: "r.boss_id", cycle: "r.cycle" }, cycle) || "0"}`;
  if (party) { where += " AND r.party_size = ?"; binds.push(party); }
  if (server) { where += " AND r.server = ?"; binds.push(server); }
  const { results } = await env.DB.prepare(
    `SELECT r.who AS discordId, r.teammate, r.submission_id AS runId, r.cycle, r.boss_id AS bossId, r.boss_name AS bossName,
       r.p_dps AS avgDps, r.p_break AS breakValue, r.p_heal AS heal, r.score, r.stars, r.party_size AS partySize, r.buffs_json AS buffsJson, r.team_dps AS teamDps,
       CASE WHEN r.cleared = 1 THEN r.clear_time_s END AS killTimeS, r.clear_time_s AS timeS, r.extra_json AS extraJson, r.players_json AS playersJson,
       r.evidence_key IS NOT NULL AS hasEvidence, r.created_at AS firstAt, COALESCE(r.played_at, r.created_at) AS playedAt, r.verify_state AS verifyState,
       CASE WHEN r.who LIKE 'name:%' THEN r.teammate ELSE COALESCE(
         (SELECT character_name FROM game_characters gc WHERE gc.discord_id = r.who AND gc.game_uid = COALESCE(r.teammate_uid, r.game_uid)),
         (SELECT character_name FROM game_characters gc WHERE gc.discord_id = r.who AND gc.character_name IS NOT NULL
          ORDER BY gc.last_seen_at DESC LIMIT 1)) END AS player,
       (SELECT CASE WHEN p.is_public = 1 THEN p.public_id END FROM profiles p WHERE p.discord_id = r.who) AS profileId
     FROM ${CREDITED_RUNS} r WHERE ${where}`,
  ).bind(...binds).all();
  const rows = (results || []).filter((row) => {
    // a week the game data lists counts only its own three bosses (a misread boss name adds no board)
    const week = interlinkCycle(list, row.cycle);
    return !week || week.bosses.some((one) => one.id === String(row.bossId));
  });
  const extras = new Map(rows.map((row) => [row.runId, parseJsonColumn(row.extraJson) || {}]));
  const copiesOf = await sharedCopies(env, [...extras.values()].map((extra) => extra.sharedRun));
  const lineups = new Map();                                   // runId -> the run's lineup with each seat's Avg DPS
  const lineupOf = (row) => {
    if (!lineups.has(row.runId)) {
      const extra = extras.get(row.runId);
      const copies = (copiesOf.get(extra.sharedRun) || []).filter((copy) => copy.id !== row.runId).map((copy) => copy.lineup);
      const players = parseJsonColumn(row.playersJson);
      const lineup = lineupWithMains(lineupWithLeads(seatedLineup(mergedLineup(publicLineup(extra.lineup), copies), players, true), extra.leads), players, extra.mains)
        ?? lineupFromMains(players, extra.mains);
      lineups.set(row.runId, Array.isArray(lineup) ? lineup.filter((seat) => seat && typeof seat === "object") : []);
    }
    return lineups.get(row.runId);
  };
  // the player's seat: the one with their Avg DPS (each card's own figure), else the one with their name
  const seatOf = (row) => {
    const lineup = lineupOf(row);
    const byDps = lineup.filter((seat) => !seat.ai && Number(seat.avgDps) === Number(row.avgDps));
    if (byDps.length === 1) return byDps[0];
    const name = row.teammate || row.player;
    const byName = name ? lineup.filter((seat) => !seat.ai && seat.name && nameSkeleton(seat.name) === nameSkeleton(name)) : [];
    return byName.length === 1 ? byName[0] : null;
  };
  return { species, rows, extras, copiesOf, lineupOf, seatOf, fold };
}

// The owner, 29 Nov: per-Aniimo Avg DPS boards for Interlink, with each row's boss, buffs and team comp. A player's run
// counts under their main Aniimo only (the lead on the Party screen; the picture's reading when a staff viewer stored
// one, lineupWithLeads), his choice: their Avg DPS is the game's Battle Data figure for their whole team, so the board
// is "the best players whose main was X", not X's own damage. One row per player: their best Avg DPS with that main
// (every run, every copy credited to them, as the Per Boss boards credit them), ties sharing a place. A main that isn't
// an Aniimo's name (a nickname the picture never settled) is on no board. Each row: the run's boss and week, the buffs
// the party picked, the week's fixed buffs on that boss (INTERLINK_WEEK_BUFFS), every player's main (seat order) and the
// player's own team. ?aniimo= (a species name; none: only the list of mains), ?cycle=, ?boss=, ?party=1-4, ?server=,
// ?unlinked=1. The list of mains (with how many players each) always comes back, for the board's picker.
const PER_ANIIMO_LIMIT = 200;
// The profile picture beside every player's name on the boards (the owner, 30 Dec): the Aniimo picked on the profile and
// the frame picked there, or else the one the main character wears, with the part of the profile that shows it. Public profiles only (nobody
// else has a profileId here); a player who picked none gets none, and the page shows their most used Aniimo. Every
// object of the answer that names a player with a profile gets them.
async function withPictures(env, answer) {
  const rows = [];
  const walk = (value) => {
    if (!value || typeof value !== "object") return;
    if (typeof value.profileId === "string") rows.push(value);
    for (const inner of Object.values(value)) walk(inner);
  };
  walk(answer);
  if (!rows.length) return answer;
  try {
    // the main character as mainCharacter() picks it
    const found = await allIn(env, [...new Set(rows.map((row) => row.profileId))], (list) => `SELECT p.public_id AS id, p.preferences_json AS prefs,
        (SELECT gc.stats_json FROM game_characters gc WHERE gc.discord_id = p.discord_id
         ORDER BY gc.game_uid IS (SELECT main.main_game_uid FROM profiles main WHERE main.discord_id = gc.discord_id) DESC,
           gc.verified_at IS NOT NULL DESC, gc.last_seen_at DESC LIMIT 1) AS stats
      FROM profiles p WHERE p.is_public = 1 AND p.public_id IN (${list})`);
    const looks = new Map(found.map(({ id, prefs, stats }) => {
      const { picture, frame: picked } = storedProfilePage(prefs)?.look || {};
      const frame = picked ? Number(picked) || null : profileVisibility(1, prefs).parts.includes("about") ? wornForProfile(parseJsonColumn(stats) || {})?.headFrame : null;
      return [id, { ...(picture ? { picture } : {}), ...(frame ? { frame } : {}) }];
    }));
    for (const row of rows) Object.assign(row, looks.get(row.profileId));
  } catch (error) {
    console.error("Could not read the players' pictures", error);      // the board still shows, with a letter instead
  }
  return answer;
}

async function interlinkAniimoBoard(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!leaderboardAllowed(account, env)) return gatedResponse(account);
  const params = new URL(request.url).searchParams;
  const list = await interlinkCycles(env);
  const fold = (value) => String(value ?? "").trim().toLowerCase();
  const asked = fold(params.get("aniimo")).slice(0, 40);
  const cycle = /^\d{1,12}$/u.test(params.get("cycle") || "") ? params.get("cycle") : null;
  const boss = /^\d{1,12}(?:-\d{1,12})?$/u.test(params.get("boss") || "") ? params.get("boss") : null;       // a fight (fightKey)
  const party = /^[1-4]$/u.test(params.get("party") || "") ? Number(params.get("party")) : null;
  const server = String(params.get("server") || "").trim().slice(0, 40) || null;
  const unlinked = params.get("unlinked") === "1";
  // ?rank=damage (the owner, 29 Nov, in place of kill time, which skewed the board): the player's total damage, their
  // Avg DPS x the fight's time on the result screen. Checked against the result screen's own "Total Damage Dealt" on
  // 133 real results: within 1% on 132 (fast clears read up to ~0.9% high: the screen shows whole seconds)
  // damageShare on every row (the owner, 29 Nov: a figure shown on every run, not a ranking): the player's share of
  // their team's damage, their Avg DPS / the team's (same fight, same time; the team's figure is the sum of the cards'
  // on 96 of 97 real runs)
  const rankBy = params.get("rank") === "damage" ? "damage" : "dps";
  // ?range= a split's or a season's weeks (without one, or a week: every week), ?side= one side's bosses
  const range = cycle ? null : interlinkRange(params.get("range"), list);
  if (!cycle && params.get("range") && !range) return json({ error: "Unknown season." }, 404);
  const inRange = range && new Set(range.weeks.map((week) => week.id));
  const side = interlinkSide(params.get("side"));
  const { species, rows: found, extras, copiesOf, lineupOf, seatOf } = await interlinkMainRuns(env, list, { cycle, boss, party, server, unlinked });
  const rows = found.filter((row) => (!inRange || inRange.has(String(row.cycle))) && (side === null || (cycle ? sideSlot(side) === interlinkSlotOf(list, row) : interlinkSideOf(list, row) === side)));
  for (const row of rows) {
    const time = Number(row.timeS);
    if (Number.isFinite(time) && time > 0) row.totalDamage = Math.round(Number(row.avgDps) * time);
    const team = Number(row.teamDps);
    // a share over 100% is a misread card: no share
    if (Number.isFinite(team) && team > 0 && Number(row.avgDps) <= team * 1.005) row.damageShare = Math.min(1, Number(row.avgDps) / team);
  }
  const metric = rankBy === "damage" ? (row) => row.totalDamage || 0 : (row) => Number(row.avgDps);
  // ties go to the higher Avg DPS
  const byDamageThenDps = (a, b) => metric(b) - metric(a) || Number(b.avgDps) - Number(a.avgDps);
  const better = (a, b) => byDamageThenDps(a, b) < 0;
  const same = (a, b) => byDamageThenDps(a, b) === 0;
  const mains = new Map();                                     // folded species -> Set of players
  const runsOf = new Map();                                    // folded species -> how many credited runs
  const topOf = new Map();                                     // folded species -> its best row (the overview)
  const best = new Map();                                      // who -> { row, seat } (the asked Aniimo only)
  for (const row of rows) {
    const seat = seatOf(row);
    const main = seat && species.get(fold(seat.aniimo));
    if (!main) continue;
    const key = fold(main.name);
    if (!mains.has(key)) mains.set(key, new Set());
    mains.get(key).add(row.discordId);
    runsOf.set(key, (runsOf.get(key) || 0) + 1);
    // ranked by kill time, only runs with one count; the overview's row and a player's row are their fastest kill
    if (rankBy !== "dps" && !metric(row)) continue;
    const top = topOf.get(key);
    if (!top || better(row, top) || (same(row, top) && row.firstAt < top.firstAt)) topOf.set(key, row);
    if (key !== asked) continue;
    const held = best.get(row.discordId);
    if (!held || better(row, held.row) || (same(row, held.row) && row.firstAt < held.row.firstAt)) best.set(row.discordId, { row, seat });
  }
  const partyOf = (seat) => (seat?.team || []).map((member) => species.get(fold(member.aniimo))?.name || member.aniimo).filter(Boolean).slice(0, 6);
  const identities = await nameIdentities(env, [...[...best.values()].map(({ row }) => row), ...topOf.values()]
    .filter((row) => String(row.discordId).startsWith("name:")).map((row) => row.player));
  const entries = placed([...best.values()].map(({ row, seat }) => ({ ...row, seat })),
    rankBy === "dps" ? (a, b) => Number(b.avgDps) - Number(a.avgDps) : byDamageThenDps)
    .slice(0, PER_ANIIMO_LIMIT).map((row) => {
      const week = interlinkCycle(list, row.cycle);
      const slot = week ? week.bosses.findIndex((one) => one.id === String(row.bossId)) : -1;
      const lineup = lineupOf(row).slice().sort((a, b) => (a.slot ?? 9) - (b.slot ?? 9));
      const unclaimed = String(row.discordId).startsWith("name:");
      return {
        rank: row.rank,
        player: row.player || "Pathfinder",
        ...(row.profileId ? { profileId: row.profileId } : {}),
        ...(unclaimed ? { unclaimed: true, ...(identities(row.player).lookalike ? { lookalike: true } : {}) } : {}),
        ...(account && row.discordId === account.discordId ? { own: true } : {}),
        avgDps: Number(row.avgDps),
        cycle: row.cycle,
        week: week ? { start: week.start, end: week.end, season: week.season } : null,
        boss: { id: String(row.bossId), name: interlinkBossName(list, row.bossId, row.bossName, row.cycle) },
        partySize: row.partySize,
        buffs: shownBuffs("interlink_run", row.runId, row.buffsJson, extras.get(row.runId)?.sharedRun, copiesOf).slice(0, 12).filter((buff) => buff?.name)
          .map((buff) => ({ name: interlinkBuffName(buff).slice(0, 60), ...(Number.isInteger(buff.level) ? { level: buff.level } : {}),
            ...interlinkBuffFacts(buff, row.cycle) })),
        weekBuffs: interlinkWeekBuffs(row.cycle, slot),
        // the kill time (a cleared run's time on the result screen) and the team's Avg DPS (Battle Data)
        killTimeS: Number.isFinite(row.killTimeS) ? row.killTimeS : null,
        totalDamage: row.totalDamage || null,
        damageShare: Number.isFinite(row.damageShare) ? Math.round(row.damageShare * 1000) / 1000 : null,
        teamDps: Number.isFinite(row.teamDps) && row.teamDps > 0 ? row.teamDps : null,
        // the game's words (the owner, 29 Nov): the team is the players, a player's party is their Aniimo. The player's
        // own party, then every player in seat order (the player marked) with their main and their party
        party: partyOf(row.seat),
        team: lineup.map((seat) => ({ name: seat.ai ? null : seat.name || null, ai: Boolean(seat.ai), main: species.get(fold(seat.aniimo))?.name || seat.aniimo || null,
          party: partyOf(seat), ...(seat === row.seat ? { self: true } : {}) })),
        submissionId: row.runId,
        hasEvidence: Boolean(row.hasEvidence),
        playedAt: row.playedAt,
      };
    });
  // the pictures of every Aniimo the rows name (their comps and teams)
  const icons = {};
  for (const entry of entries) {
    for (const name of [...entry.party, ...entry.team.flatMap((seat) => [seat.main, ...seat.party])]) {
      const known = name && species.get(fold(name));
      if (known?.icon) icons[known.name] = known.icon;
    }
  }
  return json(await withPictures(env, {
    aniimo: species.get(asked) ? { name: species.get(asked).name, icon: species.get(asked).icon || null } : null,
    total: best.size,
    rank: rankBy,
    sides: cycle ? INTERLINK_SIDES : interlinkSidesOf(startedWeeks(list).filter((week) => !inRange || inRange.has(week.id))),
    entries,
    icons,
    mains: [...mains].map(([key, players]) => ({ name: species.get(key).name, icon: species.get(key).icon || null, players: players.size }))
      .sort((a, b) => b.players - a.players || a.name.localeCompare(b.name)),
    // the overview (the owner, 29 Nov): every Aniimo ranked by the best Avg DPS of a run it was a main on, across every
    // week and boss the filters allow, with that run's player and how many players and runs it has
    overview: placed([...topOf].map(([key, row]) => ({ key, row, avgDps: Number(row.avgDps), killTimeS: row.killTimeS, totalDamage: row.totalDamage, damageShare: row.damageShare, firstAt: row.firstAt })),
      rankBy === "dps" ? (a, b) => b.avgDps - a.avgDps : byDamageThenDps)
      .map(({ rank, key, row }) => {
        const unclaimed = String(row.discordId).startsWith("name:");
        const week = interlinkCycle(list, row.cycle);
        return {
          rank,
          name: species.get(key).name,
          icon: species.get(key).icon || null,
          avgDps: Number(row.avgDps),
          player: row.player || "Pathfinder",
          ...(row.profileId ? { profileId: row.profileId } : {}),
          ...(unclaimed ? { unclaimed: true, ...(identities(row.player).lookalike ? { lookalike: true } : {}) } : {}),
          ...(account && row.discordId === account.discordId ? { own: true } : {}),
          boss: { id: String(row.bossId), name: interlinkBossName(list, row.bossId, row.bossName, row.cycle) },
          week: week ? { start: week.start, end: week.end, season: week.season } : null,
          killTimeS: Number.isFinite(row.killTimeS) ? row.killTimeS : null,
          totalDamage: row.totalDamage || null,
          damageShare: Number.isFinite(row.damageShare) ? Math.round(row.damageShare * 1000) / 1000 : null,
          players: mains.get(key).size,
          runs: runsOf.get(key),
        };
      }),
    updatedAt: Math.floor(Date.now() / 1000),
  }));
}

// Egg Heist per Aniimo (the owner, 30 Dec): every Aniimo by the matches a player got out of with it as their main (the
// lead on their Party screen), and one Aniimo's players by the same count. A match counts once its end screen says
// whether the player got out; only the sender's own seat counts, as on the Matches board. Ties go to the higher share
// of matches got out of. ?aniimo= (a species name), ?cycle= (S1, S2 ...), ?difficulty=, ?server=, ?unlinked=1.
async function eggAniimoBoard(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!leaderboardAllowed(account, env)) return gatedResponse(account);
  const params = new URL(request.url).searchParams;
  const asked = foldName(params.get("aniimo")).slice(0, 40);
  const binds = [];
  let where = `r.status = 'visible' AND r.cleared IS NOT NULL AND ${onBoards(params.get("unlinked") === "1", "r")}`;
  for (const name of ["cycle", "difficulty", "server"]) {
    const value = String(params.get(name) || "").trim().slice(0, 40);
    if (value) { where += ` AND r.${name} = ?`; binds.push(value); }
  }
  const [species, { results }] = await Promise.all([aniimoSpecies(env), env.DB.prepare(
    `SELECT r.who AS discordId, r.submission_id AS runId, r.score, r.cleared, r.created_at AS firstAt,
       json_extract(r.extra_json, '$.lineup') AS lineup, json_extract(r.extra_json, '$.leads') AS leads,
       COALESCE((SELECT character_name FROM game_characters gc WHERE gc.discord_id = r.who AND gc.game_uid = r.game_uid),
         (SELECT character_name FROM game_characters gc WHERE gc.discord_id = r.who AND gc.character_name IS NOT NULL
          ORDER BY gc.last_seen_at DESC LIMIT 1)) AS player,
       (SELECT CASE WHEN p.is_public = 1 THEN p.public_id END FROM profiles p WHERE p.discord_id = r.who) AS profileId
     FROM ${creditedRuns("'eggheist_match'")} r WHERE ${where}`,
  ).bind(...binds).all()]);
  const mains = new Map();                                     // folded species -> who -> their matches with it
  for (const row of results || []) {
    const seat = (lineupWithLeads(publicLineup(parseJsonColumn(row.lineup)), parseJsonColumn(row.leads)) || []).find((one) => one.self);
    const key = foldName(seat?.aniimo);
    if (!species.has(key)) continue;
    if (!mains.has(key)) mains.set(key, new Map());
    const players = mains.get(key);
    const held = players.get(row.discordId) || { discordId: row.discordId, player: row.player, profileId: row.profileId, matches: 0, extractions: 0, bestLoot: null, runId: null, firstAt: row.firstAt };
    held.matches += 1;
    held.firstAt = Math.min(held.firstAt, row.firstAt);
    if (row.cleared) {
      held.extractions += 1;
      if (held.runId === null || Number(row.score) > Number(held.bestLoot)) { held.bestLoot = row.score; held.runId = row.runId; }
    }
    players.set(row.discordId, held);
  }
  const byExtractions = (a, b) => b.extractions - a.extractions || b.extractions / b.matches - a.extractions / a.matches;
  const who = (row) => ({ player: row.player || "Pathfinder", ...(row.profileId ? { profileId: row.profileId } : {}), ...(account && row.discordId === account.discordId ? { own: true } : {}) });
  const boards = [...mains].map(([key, players]) => {
    const rows = placed([...players.values()], byExtractions);
    const sum = (field) => rows.reduce((total, row) => total + row[field], 0);
    return { key, rows, matches: sum("matches"), extractions: sum("extractions"), firstAt: Math.min(...rows.map((row) => row.firstAt)) };
  });
  const one = species.get(asked);
  const rows = boards.find((board) => board.key === asked)?.rows || [];
  const entries = rows.slice(0, PER_ANIIMO_LIMIT).map((row) => ({ rank: row.rank, ...who(row), extractions: row.extractions, matches: row.matches, bestLoot: row.bestLoot, submissionId: row.runId }));
  return json(await withPictures(env, {
    aniimo: one ? { name: one.name, icon: one.icon || null } : null,
    total: rows.length,
    entries,
    mains: boards.map(({ key, rows: players }) => ({ name: species.get(key).name, icon: species.get(key).icon || null, players: players.length }))
      .sort((a, b) => b.players - a.players || a.name.localeCompare(b.name)),
    overview: placed(boards, byExtractions).map((board) => ({ rank: board.rank, name: species.get(board.key).name, icon: species.get(board.key).icon || null,
      ...who(board.rows[0]), extractions: board.extractions, matches: board.matches, players: board.rows.length })),
    updatedAt: Math.floor(Date.now() / 1000),
  }));
}

// Interlink points and Parses (WIP, the owner, 2 Dec; src/interlink-rating.js). The runs both boards
// score: one season (and split), each with its week's boss slot (the middle fight counts double), leaving out runs the
// run checks put on the staff list or staff rejected (no points, no public mark) and fights staff left out
// (src/interlink-excluded-fights.js). filters: { season, split, party, server, unlinked }.
const UNSCORED_CHECKS = new Set(["mismatch", "rejected"]);
async function interlinkScoredRuns(env, list, { season, split = null, party = null, server = null, unlinked = false }) {
  const weeks = new Map(list.filter((cycle) => cycle.season === season && (split === null || interlinkSplitOf(cycle.id) === split))
    .map((cycle) => [cycle.id, cycle]));
  const excluded = new Set(EXCLUDED_FIGHTS.map((fight) => String(fight)));
  const gathered = await interlinkMainRuns(env, list, { party, server, unlinked });
  const runs = [];
  for (const row of gathered.rows) {
    const week = weeks.get(String(row.cycle));
    if (!week || UNSCORED_CHECKS.has(row.verifyState) || excluded.has(`${row.cycle}|${row.bossId}`)) continue;
    const slot = week.bosses.findIndex((one) => one.id === String(row.bossId));
    if (slot < 0) continue;
    runs.push({ who: row.discordId, cycle: String(row.cycle), bossId: String(row.bossId), slot, bracket: row.partySize ?? null, row, week });
  }
  return { ...gathered, runs };
}

function interlinkSeasonFilters(params, list) {
  const seasons = interlinkSeasons(list);
  const asked = params.get("season");
  const season = asked !== null && seasons.some((one) => String(one.season) === asked) ? Number(asked) : currentInterlinkCycle(list, undefined, { ahead: false })?.season ?? null;
  const splitParam = params.get("split");
  const split = /^\d{1,6}$/u.test(splitParam || "") ? Number(splitParam) : null;
  const party = /^[1-4]$/u.test(params.get("party") || "") ? Number(params.get("party")) : null;
  const server = String(params.get("server") || "").trim().slice(0, 40) || null;
  return { seasons, season, split, party, server, unlinked: params.get("unlinked") === "1" };
}

// One scored fight as the boards show it
function scoredFight(list, fight, extra = {}) {
  const { run } = fight;
  return {
    cycle: run.cycle, week: { start: run.week.start, end: run.week.end }, slot: fight.slot,
    boss: { id: run.bossId, name: interlinkBossName(list, run.bossId, run.row.bossName, run.cycle) },
    partySize: fight.bracket, parse: fight.parse, points: fight.points, players: fight.players,
    submissionId: run.row.runId, ...extra,
  };
}
const byWeekThenSlot = (a, b) => a.week.start - b.week.start || a.slot - b.slot;

// The Season Ladder's Points view and Per Aniimo's points: GET ?season= &split= &party= &server= &unlinked= &aniimo=.
// Without ?aniimo: every player's points (their part in each fight, and the team's kill), ranked, with their
// average Parse and their points with each Aniimo they used. With ?aniimo=: that Aniimo's own field.
// One ranking for every role (combinedPoints; the owner, 4 Dec): every run is compared on the damage it caused
// (damageCaused: BREAK counts as the damage it let the team do).
//   - the supports' share (the owner, 5 Dec; supportShareOf): a run whose sender's skill uses aLogs read gets the damage
//     their team damage boosts added to the teammates', and the teammates give it up.
//   - a run without skill uses (older aLogs): a support whose boosts reach the others may score on the whole team's damage
//     instead, as Battle Data counts a boost as the boosted player's damage. A support: all four of their Aniimo Support, Healer or Regen (the game's classes; a
//     damage player's team usually has three), or the result screen's Best Support title with a real count (the game shows
//     each player one title, Best Support only when they earned no other; a count of 1 or 2 may be anyone).
//     Most "whole team" boosts only reach the player's own Aniimo, so they're in their own DPS already; the ones that
//     reach the others or weaken the boss for everyone: REACHING_BOOSTS (traced in the game's skill files, 4 and 25 Dec).
//   - a support with a Healer in the team may score on Healing per second.
// Every run sets the mark for the support measures; only a support's own scores on them.
const SUPPORT_CLASSES = new Set(["SUPPORT", "HEALER", "REGEN"]);
const REACHING_BOOSTS = new Set(["leafy", "turbo", "eklue", "glameep", "rookey", "conchkid", "sparkelf"]);
const SUPPORT_TITLE = "Most Support Provided";
const SUPPORT_TITLE_MIN = 5;
const ROLE_MIN_TIME_S = 60;                                    // a run given up on sooner is only its opening burst
// The supports' share of each run (src/support-share.js): runId -> the DPS its seat gains through its team damage boosts
// or gives up to a teammate's, from every copy of the run that carries its sender's skill uses. Seats are told apart by
// their card's Avg DPS, the same in every copy.
function supportShareOf(rows, { extras, lineupOf, seatOf, species, fold }) {
  const copiesOf = new Map();
  for (const row of rows) {
    const shared = extras.get(row.runId)?.sharedRun || row.runId;
    if (!copiesOf.has(shared)) copiesOf.set(shared, []);
    copiesOf.get(shared).push(row);
  }
  const shares = new Map();
  for (const copies of copiesOf.values()) {
    const uses = new Map();
    for (const row of copies) {
      const skills = extras.get(row.runId)?.skillUses?.skills;
      const seat = seatOf(row);
      if (Array.isArray(skills) && Number(seat?.avgDps) > 0) uses.set(Number(seat.avgDps), skills);
    }
    if (!uses.size) continue;
    const seats = lineupOf(copies[0]).filter((seat) => Number(seat.avgDps) > 0).map((seat) => ({
      key: Number(seat.avgDps), avgDps: Number(seat.avgDps), elements: species.get(fold(seat.aniimo))?.elements || [] }));
    const delta = supportShares(seats, uses, copies.find((row) => Number(row.timeS) > 0)?.timeS);
    for (const row of copies) {
      const key = Number(seatOf(row)?.avgDps);
      if (delta.has(key)) shares.set(row.runId, delta.get(key));
    }
  }
  return shares;
}

function roleMeasures(row, { species, seatOf, fold, extras }, share = 0) {
  const time = Number(row.timeS);
  const worked = time > 0 && (Number.isFinite(row.killTimeS) || time >= ROLE_MIN_TIME_S);
  const perSecond = (value) => (worked ? Math.round(Number(value) / time) || 0 : 0);
  const team = seatOf(row)?.team || [];
  const classes = team.map((one) => String(species.get(fold(one?.aniimo))?.role || "").toUpperCase());
  const reaches = team.some((one) => REACHING_BOOSTS.has(fold(one?.aniimo)));
  const cards = parseJsonColumn(row.playersJson) || [];
  const own = cards.filter((card) => Number(card?.avgDps) === Number(row.avgDps));
  const titled = own.length === 1 && own[0].stat === SUPPORT_TITLE && Number(own[0].value) >= SUPPORT_TITLE_MIN;
  const support = titled || (classes.length === 4 && classes.every((one) => SUPPORT_CLASSES.has(one)));
  return [
    { measure: "caused", value: Math.max(0, damageCaused(Number(row.avgDps), row.breakValue, cards) + share) },
    { measure: "teamDps", value: worked ? Number(row.teamDps) : 0, scored: support && reaches && !extras?.get(row.runId)?.skillUses },
    { measure: "healPerS", value: perSecond(row.heal), scored: support && classes.includes("HEALER") },
  ];
}
const KILL_SCORE = 25000;
const TRUSTED_RUNS = 20;                                       // fewer runs than this say little about a player: marked provisional
async function interlinkPointsBoard(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!leaderboardAllowed(account, env)) return gatedResponse(account);
  const params = new URL(request.url).searchParams;
  const list = await interlinkCycles(env);
  const filters = interlinkSeasonFilters(params, list);
  const gathered = await interlinkScoredRuns(env, list, filters);
  const { runs, species, seatOf, fold } = gathered;
  const runsOf = new Map();                                    // who -> their runs this season (copies of one run count once)
  for (const run of runs) {
    const seat = seatOf(run.row);
    run.main = (seat && species.get(fold(seat.aniimo))?.name) || null;
    run.score = Number(run.row.score) || 1000 * (Number(run.row.stars) || 0);   // no score read: its stars' thousands
    // a kill always scores above 25,000 (the middle one double): a run marked as one with less isn't
    run.killTimeS = run.score >= KILL_SCORE * (run.slot === 1 ? 2 : 1) ? run.row.killTimeS : null;
    const shared = gathered.extras.get(run.row.runId)?.sharedRun || run.row.runId;
    if (!runsOf.has(run.who)) runsOf.set(run.who, new Set());
    runsOf.get(run.who).add(shared);
  }
  const shares = supportShareOf(runs.map((run) => run.row), gathered);
  for (const run of runs) run.measures = roleMeasures(run.row, gathered, shares.get(run.row.runId) || 0);
  // ?side=: that side's fights only; each fight's points stay as they are with all three
  const side = interlinkSide(params.get("side"));
  const scored = side === null ? runs : runs.filter((run) => sideOfSlot(run.week, run.slot) === side);
  const overall = combinedPoints(scored);
  const perAniimo = combinedPoints(scored.filter((run) => run.main), { key: (run) => run.main });
  const iconOf = (name) => species.get(fold(name))?.icon || null;
  const mainsOf = new Map();
  const playersOf = new Map();
  for (const entry of perAniimo.players) {
    if (!mainsOf.has(entry.who)) mainsOf.set(entry.who, []);
    mainsOf.get(entry.who).push({ name: entry.key, icon: iconOf(entry.key), points: entry.points, avgParse: entry.avgParse, played: entry.played });
    playersOf.set(entry.key, (playersOf.get(entry.key) || 0) + 1);
  }
  const askedAniimo = species.get(fold(params.get("aniimo")).slice(0, 40))?.name || null;
  const source = askedAniimo ? perAniimo.players.filter((entry) => entry.key === askedAniimo) : overall.players;
  const rows = source.map((entry) => {
    const any = entry.fights[0].run.row;
    return {
      discordId: entry.who, firstAt: Math.min(...entry.fights.map((fight) => fight.run.row.firstAt || 0)),
      player: any.player || "Pathfinder", ...(any.profileId ? { profileId: any.profileId } : {}),
      ...(String(entry.who).startsWith("name:") ? { unclaimed: true } : {}),
      points: entry.points, avgParse: entry.avgParse, played: entry.played,
      ...(runsOf.get(entry.who).size < TRUSTED_RUNS ? { provisional: runsOf.get(entry.who).size } : {}),
      ...(askedAniimo ? {} : { mains: (mainsOf.get(entry.who) || []).sort((a, b) => b.points - a.points) }),
      fights: entry.fights.map((fight) => scoredFight(list, fight, { avgDps: Number(fight.run.row.avgDps), measure: fight.run.measure, value: fight.value,
        killTimeS: fight.run.killTimeS ?? null, score: fight.run.score, main: fight.run.main })).sort(byWeekThenSlot),
    };
  });
  const standings = placed(rows, (a, b) => b.points - a.points).map(({ discordId, firstAt, ...row }) => ({
    ...row, ...(account && discordId === account.discordId ? { own: true } : {}),
  }));
  const fieldFights = askedAniimo ? new Set(source.flatMap((entry) => entry.fights.map((fight) => fight.fight))) : null;
  const fights = askedAniimo ? overall.fights.filter((fight) => fieldFights.has(fight.fight)) : overall.fights;
  return json(await withPictures(env, {
    wip: true, season: filters.season, split: filters.split, ...(side !== null ? { side } : {}), party: filters.party,
    sides: interlinkSidesOf(startedWeeks(list).filter((week) => week.season === filters.season && (filters.split === null || interlinkSplitOf(week.id) === filters.split))),
    seasons: filters.seasons.map(({ season, label, splits }) => ({ season, label, splits: splits.map(({ id, label: name, start, end }) => ({ id, label: name, start, end })) })),
    fights: fights.length, maxPoints: fights.reduce((sum, fight) => sum + fight.weight * BEST_POINTS, 0), middleWeight: MIDDLE_WEIGHT, trustedRuns: TRUSTED_RUNS,
    ...(askedAniimo ? { aniimo: { name: askedAniimo, icon: iconOf(askedAniimo) } } : {}),
    mains: [...playersOf].map(([name, players]) => ({ name, icon: iconOf(name), players })).sort((a, b) => b.players - a.players || a.name.localeCompare(b.name)),
    standings, updatedAt: Math.floor(Date.now() / 1000),
  }));
}

// Team boards (developer only until Aniimo has guilds; the owner, 2 Dec): the same players together as one team, Speed
// and Execution points. ?metric=speed (the kill time) or execution (the whole team's damage taken, Battle Data;
// Aniimo shows no deaths), cleared runs only. A team is the set of players on a run (bots aside).
async function interlinkTeamsBoard(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account?.developerModeAvailable) return json({ error: "Developer access required." }, 403);
  const params = new URL(request.url).searchParams;
  const list = await interlinkCycles(env);
  const filters = interlinkSeasonFilters(params, list);
  const metric = params.get("metric") === "execution" ? "execution" : "speed";
  const { runs, extras } = await interlinkScoredRuns(env, list, { ...filters, unlinked: true });
  const instances = new Map();
  for (const run of runs) {
    const extra = extras.get(run.row.runId) || {};
    const id = extra.instanceId || `run:${extra.sharedRun || run.row.runId}`;
    if (!instances.has(id)) instances.set(id, { members: new Map(), run });
    instances.get(id).members.set(run.who, run.row.player || "Pathfinder");
  }
  const teamRuns = [];
  for (const { members, run } of instances.values()) {
    if (!Number.isFinite(run.row.killTimeS)) continue;                     // cleared runs only
    const cards = parseJsonColumn(run.row.playersJson) || [];
    const taken = cards.reduce((sum, card) => sum + (Number(card?.damageTaken) || 0), 0);
    const value = metric === "speed" ? Number(run.row.killTimeS) : taken;
    if (!(value > 0)) continue;
    const who = [...members.keys()].sort().join("+");
    teamRuns.push({ who, cycle: run.cycle, bossId: run.bossId, slot: run.slot, bracket: run.bracket, value, members, row: run.row, week: run.week });
  }
  const scored = seasonPoints(teamRuns, { higherWins: false });
  const rows = scored.players.map((team) => {
    const members = team.fights[0].run.members;
    return {
      discordId: team.who, firstAt: Math.min(...team.fights.map((fight) => fight.run.row.firstAt || 0)),
      team: [...members.values()], points: team.points, avgParse: team.avgParse, played: team.played,
      ...(account && members.has(account.discordId) ? { own: true } : {}),
      fights: team.fights.map((fight) => scoredFight(list, fight, metric === "speed" ? { killTimeS: fight.value } : { damageTaken: fight.value })).sort(byWeekThenSlot),
    };
  });
  return json({
    dev: true, metric, season: filters.season, split: filters.split, party: filters.party,
    seasons: filters.seasons.map(({ season, label, splits }) => ({ season, label, splits: splits.map(({ id, label: name, start, end }) => ({ id, label: name, start, end })) })),
    fights: scored.fights.length, maxPoints: scored.maxPoints,
    standings: placed(rows, (a, b) => b.points - a.points).map(({ discordId, firstAt, ...row }) => row),
    updatedAt: Math.floor(Date.now() / 1000),
  });
}

async function interlinkBoards(request, env, internal = false) {
  const account = await leaderboardAccount(request, env);
  if (!leaderboardAllowed(account, env)) return internal ? null : gatedResponse(account);
  const params = new URL(request.url).searchParams;
  const own = (discordId) => Boolean(account && discordId === account.discordId);
  const list = await interlinkCycles(env);
  const server = String(params.get("server") || "").trim().slice(0, 40) || null;
  const servers = await gameServers(env, "interlink");
  const unlinked = params.get("unlinked") === "1";            // "Show unlinked": everyone's records, not only linked players
  // a boss that is half of a pair in some week and alone in another has a fight key of its own for the pair (?boss=)
  const fights = fightsOf(list);
  const weeks = list.map(publicCycle).map((week) => ({ ...week, bosses: week.bosses.map((boss) => {
    const fight = fightKey(fights, boss.id, week.id);
    return fight === String(boss.id) ? boss : { ...boss, fight };
  }) }));
  const seasonParam = params.get("season");
  if (seasonParam !== null) {
    // Season standings: every week of the season added up.
    // ?season=all is every season; ?side= counts one side's bosses only
    const everySeason = seasonParam === "all";
    const season = everySeason ? "all" : Number(seasonParam);
    const side = interlinkSide(params.get("side"));
    // ?split=<id> narrows the season to one split (stars reset between splits); without it, the whole season
    const splitParam = params.get("split");
    const split = everySeason || splitParam === null || splitParam === "" || splitParam === "all" ? null : Number(splitParam);
    const inSeason = list.filter((cycle) => everySeason || cycle.season === season);
    const cycles = inSeason.filter((cycle) => split === null || interlinkSplitOf(cycle.id) === split).map((cycle) => cycle.id);
    if (!inSeason.length) return json({ error: "Unknown season." }, 404);
    const players = new Map();
    for (const row of await interlinkBests(env, cycles, list, server, unlinked)) {
      if (side !== null && interlinkSideOf(list, row) !== side) continue;
      const player = players.get(row.discordId) || { discordId: row.discordId, player: row.player || "Pathfinder",
        ...(row.discordName ? { discordName: row.discordName } : {}),
        profileId: row.profileId || null, uid: row.uid || null, ...(row.seenUid ? { seenUid: row.seenUid } : {}), unclaimed: row.unclaimed, lookalike: row.lookalike || false,
        total: 0, stars: 0, weeks: new Set(), weekTotals: new Map(), bosses: 0, firstAt: row.firstAt, updatedAt: row.firstAt };
      player.total += Number(row.score) || 0; player.stars += Number(row.stars) || 0;
      player.weeks.add(row.cycle); player.bosses += 1;
      player.updatedAt = Math.max(player.updatedAt, row.firstAt);     // their newest best
      player.weekTotals.set(row.cycle, (player.weekTotals.get(row.cycle) || 0) + (Number(row.score) || 0));
      player.firstAt = Math.min(player.firstAt, row.firstAt);
      players.set(row.discordId, player);
    }
    // ranked by combined score; ?sort=stars ranks by total stars (then score)
    const order = params.get("sort") === "stars" ? "stars" : "total";
    // players equal on the order's figures share a place (1, 1, 3)
    const standings = placed([...players.values()], SEASON_ORDERS[order]).map(({ discordId, weeks: played, weekTotals, firstAt, ...row }) => ({
      ...row, weeks: played.size, bestWeek: Math.max(0, ...weekTotals.values()), own: own(discordId),
    }));
    return json(await withPictures(env, {
      season, split, ...(side !== null ? { side } : {}), sides: interlinkSidesOf(startedWeeks(list).filter((cycle) => cycles.includes(cycle.id))), sort: order === "stars" ? "stars" : "score",
      weeks: weeks.filter((week) => (everySeason || week.season === season) && (split === null || interlinkSplitOf(week.id) === split)),
      seasons: interlinkSeasons(list), updatedAt: await interlinkUpdatedAt(env, cycles),
      standings, server, servers,
    }));
  }
  // One week: the three boss boards and the week total. ?range= is the best of more weeks: the three boards are the
  // sides (their ids: interlinkSidesOf), each row a player's best there with its boss and week (bestPerSide). A run
  // without proof pictures (the page's red x) isn't listed over several weeks (the owner, 28 Dec).
  const rangeParam = internal ? null : params.get("range");
  const range = rangeParam ? interlinkRange(rangeParam, list) : null;
  if (rangeParam && !range) return json({ error: "Unknown season." }, 404);
  const cycle = interlinkCycle(list, params.get("cycle")) || currentInterlinkCycle(list);
  const askedParam = String(params.get("ladder") || "");
  const asked = range && !Object.hasOwn(INTERLINK_LADDERS, askedParam) ? "score" : askedParam;
  const cycleIds = range ? range.weeks.map((week) => week.id) : [cycle.id];
  const bests = await interlinkBests(env, cycleIds, list, server, unlinked, null, Boolean(range));
  const runMembers = bests.runMembers || new Map();
  const runMemberUids = bests.runMemberUids || new Map();
  const boardOf = (row) => (range ? row.side : String(row.bossId));
  const rows = range ? bestPerSide(bests.map((row) => withOwnBest(row, asked)), list, asked) : bests.map((row) => withOwnBest(row, asked));
  for (const row of rows) {                                  // the row's one run is the proof for every figure on it
    const { runId, hasProof, figureRuns = {} } = row; delete row.runId; delete row.hasProof; delete row.figureRuns; delete row.kind; delete row.playedAt; delete row.server;
    row.proofIds = Object.fromEntries(Object.entries(ROW_FIGURES).filter(([, figure]) => row[figure] != null)
      .map(([metric]) => [metric, metric in figureRuns ? figureRuns[metric] : (hasProof ? runId : null)]).filter(([, id]) => id));
    row.proofId = row.proofIds.score || null;
  }
  // each best's check badge (runCheckBadge), from the run behind it: { score: "verified", dps: { by: "staff", name }, ... }
  const proofRunIds = [...new Set(rows.flatMap((row) => Object.values(row.proofIds)))];
  const badges = new Map();
  const realPlayers = new Map();                             // Solo / Duo / Trio (realPlayersOf): the run had bots
  const runBots = new Map();                                 // those bots (botsOf): [{ name, seat? }], listed on a team row
  const runSeats = new Map();                                // the run's seats (1P-4P) by name, and its stored players
  try {
    for (let i = 0; i < proofRunIds.length; i += 90) {
      const chunk = proofRunIds.slice(i, i + 90);
      const { results } = await env.DB.prepare(
        `SELECT submission_id AS id, verify_state AS state, ${CHECK_REVIEW("leaderboard_submissions")} AS review, players_json AS playersJson, json_extract(extra_json, '$.lineup') AS lineupJson,
           json_extract(extra_json, '$.leads') AS leadsJson, json_extract(extra_json, '$.mains') AS mainsJson, json_extract(extra_json, '$.sharedRun') AS sharedRun,
           discord_id AS senderId, game_uid AS senderUid FROM leaderboard_submissions WHERE submission_id IN (${chunk.map(() => "?").join(", ")})`,
      ).bind(...chunk).all();
      for (const result of results || []) {
        badges.set(result.id, runCheckBadge(result.state, result.review));
        realPlayers.set(result.id, realPlayersOf(result.playersJson, result.lineupJson));
        runBots.set(result.id, botsOf(result.playersJson, result.lineupJson));
        const players = parseJsonColumn(result.playersJson) || [];
        runSeats.set(result.id, { seats: lineupSeats(result.lineupJson), players, cardSeats: cardSeats(players, result.lineupJson),
          lineup: parseJsonColumn(result.lineupJson), sender: result.senderId, senderUid: result.senderUid,
          leads: parseJsonColumn(result.leadsJson), mains: parseJsonColumn(result.mainsJson), sharedRun: result.sharedRun });
      }
    }
  } catch (error) {
    console.error("Run check badges need migration 0032", error);
  }
  // the run a row shows on the asked ladder (stars and the default order: the score's)
  const labelProof = ROW_FIGURES[asked] && asked !== "taken" ? asked : "score";
  for (const row of rows) {
    row.checks = Object.fromEntries(Object.entries(row.proofIds).map(([metric, id]) => [metric, badges.get(id) || null]).filter(([, badge]) => badge));
    const real = realPlayers.get(row.proofIds[labelProof] || row.proofIds.score);
    if (real) row.realPlayers = real;
    const bots = runBots.get(row.proofIds[labelProof] || row.proofIds.score);
    if (bots?.length) row.bots = bots;
    const seat = seatOf(row, runSeats.get(row.proofIds[labelProof] || row.proofIds.score));
    if (seat) row.seat = seat;
  }
  const sides = range ? interlinkSidesOf(range.weeks) : [];
  const bossIds = range ? sides : cycle.bosses.map((boss) => boss.id);
  for (const row of range ? [] : rows) {                     // a boss the table doesn't list (newer game data)
    if (!bossIds.includes(String(row.bossId))) { bossIds.push(String(row.bossId)); }
  }
  // ?ladder= ranks every board by that figure (default: the old order, most stars then score; the site asks for
  // score); ?limit=&offset= pages each board (total says how many there are); ?boss= keeps one board.
  const ladder = INTERLINK_LADDERS[asked] ? asked : null;
  const limitParam = Number(params.get("limit"));
  const limit = Number.isInteger(limitParam) && limitParam > 0 ? Math.min(limitParam, 100) : null;
  const offset = Math.max(0, Number.parseInt(params.get("offset") || "0", 10) || 0);
  const onlyBoss = params.get("boss") ? String(params.get("boss")) : null;
  // ?order=asc|desc against a ladder's own direction lists it the other way round (its column header clicked twice);
  // each row keeps its rank on the ladder
  const orderParam = params.get("order");
  const reversed = Boolean(ladder) && (orderParam === "asc" || orderParam === "desc")
    && orderParam !== (INTERLINK_LADDERS[ladder].ascending ? "asc" : "desc");
  // ?order=submitted (newest first) or submitted_asc lists the rows by when they reached the site (a team row: its
  // first copy's time), places still on the ladder; limit/offset page that order
  const bySubmitted = orderParam === "submitted" ? -1 : orderParam === "submitted_asc" ? 1 : 0;
  // ?rows=teams: limit/offset page by team rows (one per run, rankedTeams), each page every player of its team rows;
  // otherwise by players
  const byTeams = params.get("rows") === "teams";
  const pooled = !ONE_PLAYER_LADDERS.includes(ladder);
  // ?players=4|3|2|1 lists only runs with that many real players (1-3: Solo, Duo, Trio, the rest bots); every row
  // keeps its place on the whole ladder, and limit/offset page what's left
  const playersParam = Number(params.get("players"));
  const players = [1, 2, 3, 4].includes(playersParam) ? playersParam : null;
  const caps = interlinkStarCaps(cycle.id);
  const bosses = bossIds.filter((id) => !onlyBoss || id === onlyBoss).map((id) => {
    const listed = range ? null : cycle.bosses.find((boss) => boss.id === id);
    const slotIndex = range ? sideSlot(id) : cycle.bosses.findIndex((boss) => boss.id === id);
    const runs = rows.filter((row) => boardOf(row) === id).map((row) => ({ ...row }));
    const ranked = ladder ? rankedLadder(runs, ladder) : rankedBossRuns(runs);
    // Teams: a team row's players by their own Avg DPS in that run, highest first, so the team sees who carried; a
    // player without one after the others, ties as they were. The team rows keep their order and places.
    if (byTeams && pooled) {
      const dps = (row) => (row.avgDps == null || !Number.isFinite(Number(row.avgDps)) ? null : Number(row.avgDps));
      for (let start = 0; start < ranked.length;) {
        let end = start + 1;
        while (end < ranked.length && ranked[end].team === ranked[start].team) end += 1;
        const members = ranked.slice(start, end).sort((a, b) => (dps(a) === null ? (dps(b) === null ? 0 : 1) : dps(b) === null ? -1 : dps(b) - dps(a)));
        ranked.splice(start, members.length, ...members);
        start = end;
      }
    }
    // "also on this run": players on the run a team row shows who are ranked in another of this board's team rows
    // (their best is another run), on the row's first entry
    const also = new Map();
    // Teams without Show unlinked: the run's players shown nowhere else on the row (unlinkedOfRun), grey and unranked
    const unlinkedOn = new Map();
    if (pooled) {
      for (const lead of ranked) {
        if (also.has(lead.team)) continue;
        const group = lead.figureGroup ?? lead.runGroup;
        const on = runMembers.get(group);
        // each with their seat on this run, and their figures as this run stored them (never their other run's)
        const run = runSeats.get(lead.proofIds?.[labelProof] || lead.proofIds?.score);
        const alsoRows = on ? ranked.filter((row) => row.team !== lead.team && on.has(row.discordId)) : [];
        also.set(lead.team, alsoRows.map((row) => {
          const seat = seatOf(row, run);
          return { player: row.player || "Pathfinder", rank: row.rank, profileId: row.profileId || null,
            ...(row.seenUid ? { seenUid: row.seenUid } : {}), ...(row.discordName ? { discordName: row.discordName } : {}), ...(seat ? { seat } : {}), ...storedFigures(row, run) };
        }));
        if (byTeams && !unlinked) {
          const shown = [...ranked.filter((row) => row.team === lead.team), ...alsoRows];
          unlinkedOn.set(lead.team, unlinkedOfRun(run, shown, on, runMemberUids.get(group)));
        }
      }
    }
    const everyone = ranked.map(({ discordId, cycle: _c, bossId, bossName, firstAt, runGroup, runFirst, figureGroup, figureFirst, side: _side, ...row }, index) => {
      const first = index === 0 || ranked[index - 1].team !== row.team;
      return { ...row, player: row.player || "Pathfinder", updatedAt: firstAt, own: own(discordId),   // updatedAt: when this best run reached the site
        ...(first && also.get(row.team)?.length ? { also: also.get(row.team) } : {}),
        ...(first && unlinkedOn.get(row.team)?.length ? { unlinked: unlinkedOn.get(row.team) } : {}) };
    });
    const all = players ? everyone.filter((row) => (row.realPlayers || 4) === players) : everyone;
    const teams = players ? new Set(all.map((row) => row.team)).size : all.length ? all[all.length - 1].team : 0;
    const teamRows = [];                                     // the entries of each team row, in rank order
    for (const entry of all) {
      if (teamRows.length && teamRows[teamRows.length - 1][0].team === entry.team) teamRows[teamRows.length - 1].push(entry);
      else teamRows.push([entry]);
    }
    let entries;
    const submittedAt = (list) => Math.min(...list.map((entry) => Number(entry.updatedAt) || Infinity));
    if (byTeams) {
      if (reversed) teamRows.reverse();                      // a team row's players keep their order
      if (bySubmitted) teamRows.sort((a, b) => bySubmitted * (submittedAt(a) - submittedAt(b)) || 0);
      entries = (limit ? teamRows.slice(offset, offset + limit) : teamRows).flat();
    } else {
      if (reversed) all.reverse();
      if (bySubmitted) all.sort((a, b) => bySubmitted * (submittedAt([a]) - submittedAt([b])) || 0);
      entries = limit ? all.slice(offset, offset + limit) : all;
    }
    if (range) {
      // bosses: how many stood here in one run, on a side that is listed both ways; weeks: how many of the range's are
      // its; starCaps: the lowest and the highest number of stars to earn in them, only when they differ
      const two = id.endsWith("-2");
      const stars = range.weeks.filter((week) => sideOfSlot(week, slotIndex) === id).map((week) => interlinkStarCaps(week.id)[slotIndex]);
      const [low, high] = [Math.min(...stars), Math.max(...stars)];
      return { id, name: INTERLINK_RULES.slots[slotIndex], slot: INTERLINK_RULES.slots[slotIndex], slotIndex,
        ...(two || sides.includes(`${id}-2`) ? { bosses: two ? 2 : 1 } : {}), weeks: stars.length, ...(low < high ? { starCaps: [low, high] } : {}),
        total: all.length, teams, entries };
    }
    return {
      id, name: listed?.name || rows.find((row) => String(row.bossId) === id)?.bossName || id,
      // a two-boss fight (weeks 4003 on, the Center): its second boss, so the page names the board by both
      ...(listed?.second?.name ? { second: { id: String(listed.second.id), name: listed.second.name } } : {}),
      slot: slotIndex >= 0 ? INTERLINK_RULES.slots[slotIndex] || null : null,
      slotIndex: slotIndex >= 0 ? slotIndex : null,
      starCap: slotIndex >= 0 ? caps[slotIndex] ?? null : null,
      // the boss's effect and arena mechanic that week (the same for every run on this board)
      weekBuffs: interlinkWeekBuffs(cycle.id, slotIndex),
      level: listed?.level ?? cycle.level ?? null,
      total: all.length,
      teams,
      entries,
    };
  });
  if (!internal) await addBoardMains(env, bosses, runSeats, labelProof);
  const totals = new Map();
  for (const [index, row] of range ? [] : bests.entries()) {  // the week's own bests, never another ladder's runs
    const score = asked === "score" ? rows[index].score : row.score;
    const player = totals.get(row.discordId) || { discordId: row.discordId, player: row.player || "Pathfinder",
      ...(row.discordName ? { discordName: row.discordName } : {}),
      profileId: row.profileId || null, uid: row.uid || null, ...(row.seenUid ? { seenUid: row.seenUid } : {}), unclaimed: row.unclaimed, lookalike: row.lookalike || false,
      total: 0, stars: 0, scores: {}, bossStars: {}, firstAt: row.firstAt, updatedAt: row.firstAt };
    player.total += Number(score) || 0; player.stars += Number(row.stars) || 0; player.scores[row.bossId] = score;
    player.bossStars[row.bossId] = row.stars;
    player.firstAt = Math.min(player.firstAt, row.firstAt);
    player.updatedAt = Math.max(player.updatedAt, row.firstAt);
    totals.set(row.discordId, player);
  }
  const week = ranked([...totals.values()], "total").map(({ discordId, firstAt, ...row }) => ({ ...row, own: own(discordId) }));
  const payload = {
    cycle: range ? null : publicCycle(cycle), current: currentInterlinkCycle(list).id, weeks, bosses, week, server, servers,
    ladder: ladder || "stars", order: bySubmitted ? (bySubmitted < 0 ? "submitted" : "submitted_asc")
      : ladder ? (Boolean(INTERLINK_LADDERS[ladder].ascending) !== reversed ? "asc" : "desc") : null,
    offset, limit, rows: byTeams ? "teams" : "players", players, updatedAt: internal ? null : await interlinkUpdatedAt(env, cycleIds),
    seasons: interlinkSeasons(list),
    rules: { slots: INTERLINK_RULES.slots, slotsConfirmed: INTERLINK_RULES.slotsConfirmed, starCaps: caps,
      clearStars: interlinkStarRule(cycle.id).clear, ladders: Object.keys(INTERLINK_LADDERS) },
  };
  if (range) {
    payload.range = { id: range.id, weeks: range.weeks.length };
    payload.rules = { slots: INTERLINK_RULES.slots, ladders: Object.keys(INTERLINK_LADDERS) };
    return json(await withPictures(env, payload));
  }
  const advice = internal ? null : interlinkAdvice(list, cycle);
  if (advice) payload.advice = advice;
  return internal ? payload : json(await withPictures(env, payload));
}

async function leaderboardEntries(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!leaderboardAllowed(account, env)) return gatedResponse(account);
  const params = new URL(request.url).searchParams;
  const moderator = Boolean(account?.developerModeAvailable);
  const includeHidden = moderator && params.get("hidden") === "1";
  const { where, binds, kind } = leaderboardFilters(params, { includeHidden, weeks: params.get("boss") ? await interlinkCycles(env) : [] });
  // held runs: on the owner's "Show hidden" only
  if (includeHidden && !can(account, "runs.hold")) where.push(NOT_HELD("s.moderation_json"));
  if (params.get("mine") === "1" && account) {
    where.push("s.who = ?");
    binds.push(account.discordId);
  } else where.push(onBoards(params.get("unlinked") === "1"));   // your own list shows everything; the boards linked players
  const sortKey = Object.hasOwn(LEADERBOARD_SORTS, params.get("sort") || "")
    ? params.get("sort")
    : LEADERBOARD_DEFAULT_SORT[kind] || "score";
  const natural = LEADERBOARD_SORTS[sortKey];
  const order = params.get("order") === "asc" ? "ASC" : params.get("order") === "desc" ? "DESC" : natural;
  const limit = Math.min(Math.max(Number.parseInt(params.get("limit") || "50", 10) || 50, 1), 200);
  const offset = Math.min(Math.max(Number.parseInt(params.get("offset") || "0", 10) || 0, 0), 100000);
  // One row per player (their best on each boss) unless every submission is requested.
  const bestPerPlayer = params.get("best") !== "0";
  const { filtered, orderBy } = boardRowsSql(kind, sortKey, order, where, { bestPerPlayer,
    cycles: sortKey === "clear_time_s" && kind === "interlink_run" ? await interlinkCycles(env) : [] });
  // updatedAt: when the newest run on this board (as filtered) reached AniiLogs, for the "Updated" line over it
  const countRow = await env.DB.prepare(`SELECT COUNT(*) AS total, MAX(created_at) AS updatedAt FROM (${filtered})`).bind(...binds).first();
  const { results } = await env.DB.prepare(
    `SELECT * FROM (${filtered}) ORDER BY ${orderBy("")}, created_at ASC LIMIT ? OFFSET ?`,
  ).bind(...binds, limit, offset).all();
  return leaderboardEntriesAnswer(env, account, { kind, sortKey, order, bestPerPlayer, countRow, offset, limit, results });
}

// The rows a board lists and its order, for the board (leaderboardEntries) and the profile's places on it
// (boardStandings), so the two never disagree (issue 131). where: the board's filters (aliased s, a CREDITED_COPIES
// row); bestPerPlayer: one row per player (the run the board's main measure picks), else every run. Returns the SQL
// of the rows (its binds are the filters') and orderBy(prefix), the board's order; rows equal on it go by when they
// reached the site.
function boardRowsSql(kind, sortKey, order, filters, { bestPerPlayer = true, cycles = [] } = {}) {
  const where = [...filters];
  // Clear-time boards only rank finished runs; values the board sorts on must be present.
  // "standing" (Egg Heist season) orders by rank tier, then Emperor stars, then rank points.
  const sortBy = (key, direction) => (prefix) => {
    if (key === "standing") return ["rank_tier", "stars", "score"].map((column) => `COALESCE(${prefix}${column}, 0) ${direction}`).join(", ");
    // Egg Heist rank points: Egg Emperors have maxed them (MAX), so they come first, ordered by their stars
    if (key === "score" && kind === "eggheist_season") {
      return [`(COALESCE(${prefix}rank_tier, 0) = 7)`, `COALESCE(${prefix}stars, 0)`, `COALESCE(${prefix}score, 0)`]
        .map((column) => `${column} ${direction}`).join(", ");
    }
    if (key === "difficulty") return `${DIFFICULTY_RANK_SQL(prefix)} ${direction}, ${prefix}score DESC`;
    if (key === "played_at") return `COALESCE(${prefix}played_at, ${prefix}created_at) ${direction}`;
    if (key === "player") return `LOWER(COALESCE(${prefix}teammate, ${prefix}characterName, ${prefix}anyCharacter, '')) ${direction}`;
    if (key === "cycle") return `(${prefix}cycle IS NULL), CAST(${prefix}cycle AS INTEGER) ${direction}, ${prefix}cycle ${direction}`;
    if (key === "style") {
      // only the game's styles (the board shows nothing for any other), so rows sort as they read
      const raw = `json_extract(CASE WHEN json_valid(${prefix}extra_json) THEN ${prefix}extra_json END, '$.setup.style')`;
      const style = `(CASE WHEN ${raw} IN (${SIM_RULES.styles.map((name) => `'${name}'`).join(", ")}) THEN ${raw} END)`;
      return `(${style} IS NULL), ${style} ${direction}`;
    }
    if (key === "cleared" || key === "party_size") return `(${prefix}${key} IS NULL), ${prefix}${key} ${direction}`;
    return `${prefix}${key} ${direction}`;
  };
  const mainKey = LEADERBOARD_DEFAULT_SORT[kind] || "score";
  const orderBy = sortBy(sortKey, order);
  // which of a player's runs is their row: the sort itself, or for name/date/difficulty the board's main measure
  const pickBy = DISPLAY_SORTS.has(sortKey) ? sortBy(mainKey, LEADERBOARD_SORTS[mainKey]) : orderBy;
  if (sortKey === "standing" || (sortKey === "score" && kind === "eggheist_season")) where.push("(s.rank_tier IS NOT NULL OR s.score IS NOT NULL)");
  else if (sortKey === "difficulty") where.push("s.difficulty IS NOT NULL");
  else if (!DISPLAY_SORTS.has(sortKey)) where.push(`s.${sortKey} IS NOT NULL`);
  if (sortKey === "clear_time_s") where.push(clearedSql(kind, cycles));
  // one row per player: the sender, or a teammate credited with the run (see CREDITED_RUNS)
  const partition = kind === "interlink_run" || kind === "interlink_best" ? "s.who, s.boss_id"
    : kind === "eggheist_season" ? "s.who, s.cycle"
      : kind === "sim_run" ? "s.who, s.cycle, s.trial, s.difficulty" : "s.who";   // Sim: a best per season, trial and difficulty
  const base = `
    SELECT s.*, ${CHECK_REVIEW("s")} AS check_review, gc.character_name AS characterName,
      (SELECT character_name FROM game_characters WHERE discord_id = s.who AND character_name IS NOT NULL
       ORDER BY last_seen_at DESC LIMIT 1) AS anyCharacter,
      (SELECT game_uid FROM game_characters WHERE discord_id = s.who AND character_name IS NOT NULL
       ORDER BY last_seen_at DESC LIMIT 1) AS anyUid,
      CASE WHEN p.is_public = 1 THEN p.public_id END AS profileId,
      ${discordNameSql("s.who")} AS discordName,
      ROW_NUMBER() OVER (PARTITION BY ${partition} ORDER BY ${pickBy("s.")}, s.run_first ASC, ${OWN_COPY_FIRST("s")}, s.created_at ASC) AS playerRank
    FROM ${CREDITED_COPIES(false, /^[a-z_]+$/u.test(kind) ? `'${kind}'` : null)} s
    JOIN users u ON u.discord_id = s.discord_id
    LEFT JOIN profiles p ON p.discord_id = s.who
    LEFT JOIN game_characters gc ON gc.game_uid = s.game_uid AND gc.discord_id = s.discord_id AND s.teammate IS NULL
    WHERE ${where.join(" AND ")}`;
  return { filtered: bestPerPlayer ? `SELECT * FROM (${base}) WHERE playerRank = 1` : base, orderBy };
}

async function leaderboardEntriesAnswer(env, account, { kind, sortKey, order, bestPerPlayer, countRow, offset, limit, results }) {
  const profiles = await partyProfiles(env, results || []);
  // a shared run's lineup from every copy of it (mergedLineup), as the history and the proof viewer show it
  const copiesOf = await sharedCopies(env, (results || []).map((row) => parseJsonColumn(row.extra_json)?.sharedRun));
  // each lead as the run's Party picture showed it, when staff stored that reading (extra.leads)
  const lineupBase = (row, lineup) => lineupWithLeads(seatedLineup(mergedLineup(publicLineup(lineup), (copiesOf.get(parseJsonColumn(row.extra_json)?.sharedRun) || [])
    .filter((copy) => copy.id !== row.submission_id).map((copy) => copy.lineup)), parseJsonColumn(row.players_json)), parseJsonColumn(row.extra_json)?.leads);
  // every name in the lineups with the UID it is known by (lineupUids)
  const withUids = await lineupUids(env, (results || []).map((row) => publicLineup(parseJsonColumn(row.extra_json)?.lineup) || []));
  const lineupOf = (row, lineup) => withUids(lineupBase(row, lineup));
  const teammates = await nameIdentities(env, (results || []).filter((row) => row.teammate).map((row) => row.teammate));
  const weeks = kind === "interlink_run" || kind === "interlink_best" ? await interlinkCycles(env) : [];
  return json(await withPictures(env, {
    kind,
    sort: sortKey,
    order: order.toLowerCase(),
    bestPerPlayer,
    total: Number(countRow?.total || 0),
    updatedAt: countRow?.updatedAt == null ? null : Number(countRow.updatedAt),
    offset,
    limit,
    entries: (results || []).map((row, index) => ({
      rank: offset + index + 1,
      submissionId: row.submission_id,
      // the run's own linked character, else any the account linked; for a teammate's row, the name in the party.
      // Never a party slot for the sender: the sender isn't always 1P.
      player: row.teammate || row.characterName || row.anyCharacter || "Pathfinder",
      // the account's Discord name, only when its owner picked it (Show me by); the site shows it with the logo
      ...(row.discordName ? { discordName: row.discordName } : {}),
      character: row.teammate || row.characterName || null,
      uid: (row.teammate ? row.teammate_uid : (row.characterName ? row.game_uid : row.anyUid)) || null,
      teammate: Boolean(row.teammate),
      unclaimed: String(row.who).startsWith("name:"),
      ...(String(row.who).startsWith("name:") && row.seen_uid ? { seenUid: String(row.seen_uid) } : {}),
      lookalike: String(row.who).startsWith("name:") && teammates(row.teammate).lookalike,
      own: Boolean(account && row.who === account.discordId),
      kind: row.kind,
      mode: row.mode,
      cycle: row.cycle,
      boss: { id: row.boss_id, name: row.boss_name, level: row.boss_level, ...pairField(weeks, row.boss_id, row.cycle) },
      score: row.score,
      seasonRank: row.rank_tier == null ? null : { tier: row.rank_tier, subtier: row.rank_subtier, name: row.rank_name },
      stars: row.stars,
      clearTimeS: row.clear_time_s,
      cleared: row.cleared == null ? null : Boolean(row.cleared),
      outcome: interlinkOutcome(row, weeks),
      floors: row.floors,
      teamDps: row.team_dps,
      avgDps: row.p_dps ?? null,
      breakValue: row.p_break ?? null,
      damageTaken: row.p_taken ?? null,
      heal: row.p_heal ?? null,
      meterDps: row.meter_dps,
      meterDamage: row.meter_damage,
      partySize: row.party_size,
      difficulty: row.difficulty || null,
      trial: row.trial || null,
      trialName: row.trial ? simStageName(row.trial, row.difficulty, row.cycle) : null,
      trialGroup: row.trial ? simStage(row.difficulty, simSeasonOf(row.trial, null, row.cycle))?.label || null : null,
      defeats: row.defeats ?? null,
      server: row.server || null,
      profileId: row.profileId || null,
      players: withProfiles(parseJsonColumn(row.players_json), profiles, parseJsonColumn(row.extra_json)?.lineup),
      // an Interlink run's filled in from its other copies (mergedBuffs); null when no copy read any
      buffs: row.kind === "interlink_run"
        ? (((list) => (list.length ? list : parseJsonColumn(row.buffs_json)))(shownBuffs(row.kind, row.submission_id, row.buffs_json, parseJsonColumn(row.extra_json)?.sharedRun, copiesOf)))
        : parseJsonColumn(row.buffs_json),
      // the fight's pictures and log are staff only: none of their entries is shown here
      extra: (({ instanceId: _instance, proofFull, proofParty, proofGizmos, proofFight: _fight, fightShots: _fightShots, proofFightLog: _log, fightStats: _stats,
        fightLogNote: _note, proofFightLogs: _logs, fightStatsByLog: _statsByLog, fightLogNotes: _notes, fightLogs: _fightLogs, proofRecord: _record, leads: _leads, mains: _mains, alphaRead: _alphaRead, endingRead: _endingRead, gizmosRead: _gizmosRead, gizmosSent: _gizmosSent, sharedRun: _shared, lineup, setup, simForms, ...extra }) => ({ ...extra, ...(lineup ? { lineup: lineupOf(row, lineup) } : {}),
        ...(Array.isArray(proofGizmos) && proofGizmos.length ? { gizmoShots: proofGizmos.length } : {}),
        ...(publicSimSetup(setup, simForms) ? { setup: publicSimSetup(setup, simForms) } : {}),
        ...(proofParty ? { hasPartyScreen: true } : {}),
        ...(proofFull ? { hasFullScreens: Object.keys(proofFull) } : {}) }))(parseJsonColumn(row.extra_json) || {}),
      hasEvidence: Boolean(row.evidence_key),
      hasBattleEvidence: Boolean(row.battle_evidence_key),
      check: runCheckBadge(row.verify_state, row.check_review),
      status: row.status,
      // why staff hid it: for staff only
      ...(account?.developerModeAvailable && row.status === "hidden" && hiddenReason(row.moderation_json, account) ? { hiddenReason: hiddenReason(row.moderation_json, account) } : {}),
      playedAt: row.played_at,
      submittedAt: row.created_at,
    })),
  }));
}

// Distinct values present in the data, for the page's filter menus.
// The game servers records came from, most records first (records from older apps have none).
async function gameServers(env, mode) {
  const { results } = await env.DB.prepare(
    `SELECT server AS value, COUNT(*) AS count FROM leaderboard_submissions
     WHERE mode = ? AND status = 'visible' AND COALESCE(outcome, '') <> 'invalid' AND server IS NOT NULL GROUP BY server ORDER BY count DESC`,
  ).bind(mode).all();
  return results || [];
}

async function leaderboardFacets(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!leaderboardAllowed(account, env)) return gatedResponse(account);
  const params = new URL(request.url).searchParams;
  const mode = LEADERBOARD_MODES.includes(params.get("mode")) ? params.get("mode") : "interlink";
  const all = async (sql) => (await env.DB.prepare(sql).bind(mode).all()).results || [];
  const visible = "FROM leaderboard_submissions WHERE mode = ? AND status = 'visible' AND COALESCE(outcome, '') <> 'invalid'";
  const difficulties = await all(`SELECT difficulty AS value, COUNT(*) AS count ${visible} AND difficulty IS NOT NULL GROUP BY difficulty ORDER BY difficulty`);
  // Holo-Battle Sim: each season's trials with the difficulties they have runs on (a board each)
  const trials = mode === "sim" ? await all(`SELECT cycle AS season, trial, difficulty, COUNT(*) AS count ${visible} AND trial IS NOT NULL
    GROUP BY cycle, trial, difficulty ORDER BY cycle DESC, trial, difficulty`) : [];
  const [cycles, bosses, levels, parties, kinds, buffRows] = await Promise.all([
    all(`SELECT cycle AS value, COUNT(*) AS count ${visible} AND cycle IS NOT NULL GROUP BY cycle ORDER BY cycle DESC`),
    all(`SELECT boss_id AS id, MAX(boss_name) AS name, ${mode === "interlink" ? "cycle, " : ""}COUNT(*) AS count ${visible} AND boss_id IS NOT NULL
      GROUP BY boss_id${mode === "interlink" ? ", cycle" : ""} ORDER BY name`),
    all(`SELECT boss_level AS value, COUNT(*) AS count ${visible} AND boss_level IS NOT NULL GROUP BY boss_level ORDER BY boss_level DESC`),
    all(`SELECT party_size AS value, COUNT(*) AS count ${visible} AND party_size IS NOT NULL GROUP BY party_size ORDER BY party_size`),
    all(`SELECT kind AS value, COUNT(*) AS count ${visible} GROUP BY kind`),
    mode === "sim" ? all(`SELECT buffs_json AS buffs ${visible} AND buffs_json IS NOT NULL LIMIT 2000`) : Promise.resolve([]),
  ]);
  const styles = mode === "sim" ? await all(`SELECT json_extract(extra_json, '$.setup.style') AS value, COUNT(*) AS count ${visible}
    AND json_extract(extra_json, '$.setup.style') IS NOT NULL GROUP BY value ORDER BY count DESC`) : [];
  const buffCounts = new Map();
  for (const row of buffRows) {
    for (const buff of parseJsonColumn(row.buffs) || []) {
      if (buff?.name) buffCounts.set(buff.name, (buffCounts.get(buff.name) || 0) + 1);
    }
  }
  return json({
    mode,
    servers: await gameServers(env, mode),
    cycles,
    // a two-boss fight by both bosses (its runs are stored under the first), apart from its first boss alone
    bosses: mode === "interlink" ? fightMenu(await interlinkCycles(env), bosses) : bosses,
    levels,
    partySizes: parties,
    difficulties,
    trials: trials.map((row) => ({ ...row, name: simStageName(row.trial, row.difficulty, row.season),
      group: simStage(row.difficulty, simSeasonOf(row.trial, null, row.season))?.label || null })),
    simRules: mode === "sim" ? SIM_RULES : undefined,
    styles: mode === "sim" ? styles.filter((row) => SIM_RULES.styles.includes(row.value)) : undefined,
    kinds,
    buffs: [...buffCounts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    sorts: Object.keys(LEADERBOARD_SORTS),
  });
}

// Hiding a run (the owner, 3 Dec): staff (Developer Mode) hide a cheated or invalid run, which takes it off every board,
// ladder, profile and points total; nobody is banned or blocked, and only the owner deletes. The reason is kept in its
// own column (moderation_json), which a re-send never touches, and on every copy of the run (the team's other copies
// would show it again); a copy that arrives later takes it (inheritModeration). Showing it again clears it from all.
const HIDE_REASONS = new Set(["cheated", "invalid"]);
async function runCopyIds(env, submissionId) {
  const row = await env.DB.prepare("SELECT json_extract(extra_json, '$.sharedRun') AS sharedRun FROM leaderboard_submissions WHERE submission_id = ?")
    .bind(submissionId).first();
  if (!row) return [];
  const group = typeof row.sharedRun === "string" ? row.sharedRun : submissionId;
  const { results } = await env.DB.prepare(
    `SELECT submission_id AS id FROM leaderboard_submissions
     WHERE submission_id IN (?, ?) OR json_extract(extra_json, '$.sharedRun') = ? LIMIT 12`,
  ).bind(submissionId, group, group).all();
  return [...new Set([submissionId, ...(results || []).map((copy) => copy.id)])];
}
async function moderateSubmission(request, env, submissionId) {
  if (!browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await currentAccount(request, env);
  if (!account?.developerModeAvailable) return json({ error: "Developer access required." }, 403);
  let body;
  try {
    body = await readJsonBody(request, 512);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  if (body.status !== "visible" && body.status !== "hidden") return json({ error: "status must be visible or hidden." }, 400);
  const reason = body.reason === undefined ? "invalid" : body.reason;
  if (body.status === "hidden" && !HIDE_REASONS.has(reason)) return json({ error: "reason must be cheated or invalid." }, 400);
  // a held run is the owner's alone to show (nobody else sees it)
  const target = await env.DB.prepare("SELECT moderation_json AS moderation FROM leaderboard_submissions WHERE submission_id = ?").bind(submissionId).first();
  if (!target || (isHeldRun(target.moderation) && !can(account, "runs.hold"))) return json({ error: "Submission not found." }, 404);
  const ids = await runCopyIds(env, submissionId);
  if (!ids.length) return json({ error: "Submission not found." }, 404);
  const now = Math.floor(Date.now() / 1000);
  const marks = ids.map(() => "?").join(", ");
  // a held account's copy of the run keeps its own reason when staff act on a teammate's copy
  if (body.status === "hidden") {
    const moderation = JSON.stringify({ reason, at: now, by: account.discordId });
    await env.DB.prepare(`UPDATE leaderboard_submissions SET status = 'hidden', moderation_json = ?, updated_at = ?
      WHERE submission_id IN (${marks}) AND (submission_id = ? OR ${NOT_HELD("moderation_json")})`)
      .bind(moderation, now, ...ids, submissionId).run();
  } else {
    // the asked run is shown whatever hid it (as before); its copies only when staff hid them
    await env.DB.prepare(
      `UPDATE leaderboard_submissions SET status = 'visible', moderation_json = NULL, updated_at = ?,
         uid_check = CASE WHEN uid_check IN ('waiting', 'other', 'unread') THEN 'accepted' ELSE uid_check END
       WHERE submission_id IN (${marks}) AND (submission_id = ? OR (moderation_json IS NOT NULL AND ${NOT_HELD("moderation_json")}))`,
    ).bind(now, ...ids, submissionId).run();
  }
  return json({ ok: true, submissionId, status: body.status, ...(body.status === "hidden" ? { reason } : {}), copies: ids.length });
}
// A run that arrives (or is re-sent) as a copy of a run staff hid: hidden the same way. Answers whether it is hidden.
async function inheritModeration(env, submissionId) {
  const ids = await runCopyIds(env, submissionId);
  if (ids.length < 2) return false;
  const marks = ids.map(() => "?").join(", ");
  const hidden = await env.DB.prepare(
    `SELECT moderation_json AS moderation FROM leaderboard_submissions
     WHERE submission_id IN (${marks}) AND submission_id <> ? AND status = 'hidden' AND moderation_json IS NOT NULL
       AND ${NOT_HELD("moderation_json")} LIMIT 1`,
  ).bind(...ids, submissionId).first();
  if (!hidden) return false;
  await env.DB.prepare("UPDATE leaderboard_submissions SET status = 'hidden', moderation_json = ? WHERE submission_id = ? AND moderation_json IS NULL")
    .bind(hidden.moderation, submissionId).run();
  return true;
}
// The reason staff gave, for staff (a run's sender sees only that a moderator hid it); "held" for the owner alone.
function hiddenReason(moderationJson, account = null) {
  const reason = parseJsonColumn(moderationJson)?.reason;
  if (isHeldReason(reason)) return can(account, "runs.hold") ? "held" : null;
  return HIDE_REASONS.has(reason) ? reason : null;
}

// Held accounts (held_accounts, migration 0045; the owner, 13 Dec): an account the owner holds from its profile. Each
// run it sends from then on is hidden as it arrives, with the reason "held" in moderation_json (which a re-send never
// touches), so it is on no board, ladder, points total or notice. Only its own copy: a teammate's copy of the run stays
// the teammate's. Only the owner (runs.hold) sees these runs: the boards' "Show hidden", the staff lists and the proof
// viewer leave them out for everyone else. Runs sent before the hold, or after it is let go, are untouched.
// Any reason other than staff's own (HIDE_REASONS) counts as held, so a name the reason had before reads the same.
const HELD = "held";
function isHeldReason(reason) {
  return typeof reason === "string" && !HIDE_REASONS.has(reason);
}
function NOT_HELD(column) {
  return `COALESCE(json_extract(${column}, '$.reason'), 'cheated') IN ('cheated', 'invalid')`;
}
function isHeldRun(moderationJson) {
  return isHeldReason(parseJsonColumn(moderationJson)?.reason);
}
async function holdRun(env, submissionId, [holder, sender], now) {
  const held = await env.DB.prepare("SELECT 1 AS yes FROM held_accounts WHERE discord_id IN (?, ?)").bind(holder, sender).first();
  if (!held) return false;
  await env.DB.prepare("UPDATE leaderboard_submissions SET status = 'hidden', moderation_json = ? WHERE submission_id = ?")
    .bind(JSON.stringify({ reason: HELD, at: now }), submissionId).run();
  return true;
}
// GET /api/admin/held-account/<profile id> answers { held }, PUT holds the profile's account, DELETE lets it go
// off (the owner only, from the player's profile).
async function heldAccountMark(request, env, publicId) {
  if (request.method !== "GET" && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await currentAccount(request, env);
  if (!can(account, "runs.hold")) return json({ error: "Only the owner holds accounts." }, 403);
  const resolved = await resolveProfileId(env, publicId);
  const profile = resolved?.publicId
    ? await env.DB.prepare("SELECT discord_id AS discordId FROM profiles WHERE public_id = ?").bind(resolved.publicId).first() : null;
  if (!profile) return json({ error: "Profile not found." }, 404);
  if (request.method === "PUT") {
    await env.DB.prepare("INSERT OR IGNORE INTO held_accounts (discord_id, added_at) VALUES (?, ?)").bind(profile.discordId, Math.floor(Date.now() / 1000)).run();
  } else if (request.method === "DELETE") {
    await env.DB.prepare("DELETE FROM held_accounts WHERE discord_id = ?").bind(profile.discordId).run();
  }
  const row = await env.DB.prepare("SELECT added_at AS since FROM held_accounts WHERE discord_id = ?").bind(profile.discordId).first();
  const answer = json({ held: Boolean(row), ...(row ? { since: Number(row.since) } : {}) });
  answer.headers.set("cache-control", "private, no-store");
  return answer;
}

// Whose menu scores count (menu_trusted, MENU_COUNTS): the owner alone picks them, from a player's profile (the owner,
// 3 Dec). GET answers { trusted }, PUT adds the profile's account, DELETE takes it off.
async function menuTrust(request, env, publicId) {
  if (request.method !== "GET" && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await currentAccount(request, env);
  if (!can(account, "menu.trust")) return json({ error: "Only the owner chooses whose menu scores count." }, 403);
  // a profile's link can name it by its id or a character's UID (as /api/profiles/<id>)
  const resolved = await resolveProfileId(env, publicId);
  const profile = resolved?.publicId
    ? await env.DB.prepare("SELECT discord_id AS discordId FROM profiles WHERE public_id = ?").bind(resolved.publicId).first() : null;
  if (!profile) return json({ error: "Profile not found." }, 404);
  if (request.method === "PUT") {
    await env.DB.prepare("INSERT OR IGNORE INTO menu_trusted (discord_id, added_at) VALUES (?, ?)").bind(profile.discordId, Math.floor(Date.now() / 1000)).run();
  } else if (request.method === "DELETE") {
    await env.DB.prepare("DELETE FROM menu_trusted WHERE discord_id = ?").bind(profile.discordId).run();
  }
  const row = await env.DB.prepare("SELECT 1 AS yes FROM menu_trusted WHERE discord_id = ?").bind(profile.discordId).first();
  const answer = json({ trusted: Boolean(row) });
  answer.headers.set("cache-control", "private, no-store");
  return answer;
}

// Whether the asking account's menu scores count (the app asks before it sends one; it sends none when they don't).
async function menuScoresAllowed(request, env) {
  const account = await leaderboardAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  const row = await env.DB.prepare("SELECT 1 AS yes FROM menu_trusted WHERE discord_id = ?").bind(account.discordId).first();
  const answer = json({ menuScores: Boolean(row) });
  answer.headers.set("cache-control", "private, no-store");
  return answer;
}

// Every stored picture of a run: the crops and the whole screens.
function proofKeys(row) {
  const extra = parseJsonColumn(row?.extraJson) || {};
  const full = extra.proofFull || {};
  return [row?.evidenceKey, row?.battleKey, full.evidence, full.battle, extra.proofParty, ...(extra.proofGizmos || []),
    ...(Array.isArray(extra.proofFight) ? extra.proofFight : []), extra.proofFightLog,
    ...(Array.isArray(extra.proofFightLogs) ? extra.proofFightLogs : [])].filter((key) => typeof key === "string" && key);
}
// ... and its proof file, which outlives them (pruneProofs): gone only with the run
function runFileKeys(row) {
  const record = (parseJsonColumn(row?.extraJson) || {}).proofRecord;
  return [...proofKeys(row), ...(typeof record === "string" ? [record] : [])];
}

async function deleteSubmission(request, env, submissionId) {
  const account = await leaderboardAccount(request, env);
  if (!account) return json({ error: "Authentication required." }, 401);
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const row = await env.DB.prepare(
    "SELECT discord_id AS discordId, evidence_key AS evidenceKey, battle_evidence_key AS battleKey, extra_json AS extraJson, created_at AS createdAt FROM leaderboard_submissions WHERE submission_id = ?",
  ).bind(submissionId).first();
  if (!row) return json({ error: "Submission not found." }, 404);
  // the owner only (runs.delete), any run; players can't delete theirs (the owner, 13 Nov), and staff hide instead
  // (the owner, 3 Dec)
  if (!can(account, "runs.delete")) return json({ error: "Only the owner can delete runs." }, 403);
  await env.DB.prepare("DELETE FROM leaderboard_submissions WHERE submission_id = ?").bind(submissionId).run();
  await dropClips(env, "submission_id = ?", submissionId).catch((error) => console.error("Deleting a run's clips failed", error));
  for (const key of runFileKeys(row)) if (env.EVIDENCE) await env.EVIDENCE.delete(key);
  return json({ ok: true });
}

// Screenshot evidence: visible to the submitter and to developers only.
// A run's proof screenshot. Anyone may see the proof of an entry shown on the boards (the camera icon next to the
// name); a hidden entry's only its submitter and developers.
// A run's break counter: each boss's count (extra.bosses), else the fight's total (extra.breaks; the meter often keeps
// only that) -> [{ name, breaks }]
function runBreaks(extra) {
  const perBoss = (Array.isArray(extra.bosses) ? extra.bosses : []).slice(0, 2)
    .filter((boss) => boss && Number.isInteger(boss.breaks) && boss.breaks >= 0 && boss.breaks <= 999)
    .map((boss) => ({ name: typeof boss.name === "string" ? boss.name.slice(0, 40) : null, breaks: boss.breaks }));
  return perBoss.length ? perBoss
    : Number.isInteger(extra.breaks) && extra.breaks >= 0 && extra.breaks <= 999 ? [{ name: null, breaks: extra.breaks }] : [];
}
// A two-boss fight's bosses with how long each took and the damage it had, off the boss's HP bar (extra.bosses). Only a
// boss with its seconds: a first boss aLogs didn't see has none, and its damage was worked out, not read.
function runBossTimes(extra) {
  const bosses = Array.isArray(extra.bosses) ? extra.bosses.slice(0, 2) : [];
  if (bosses.length < 2) return [];
  return bosses.filter((boss) => typeof boss?.name === "string" && Number.isFinite(boss.seconds) && boss.seconds > 0 && Number.isInteger(boss.damage) && boss.damage > 0)
    .map((boss) => ({ name: boss.name.slice(0, 40), seconds: Math.round(boss.seconds), damage: boss.damage }));
}
// Whether an Interlink run was against two bosses: by its own list of them, else by its week.
async function twoBossRun(env, row, extra) {
  return (Array.isArray(extra.bosses) && extra.bosses.length > 1) || Boolean(interlinkSideOf(await interlinkCycles(env), row)?.endsWith("-2"));
}
// How often the run's sender used their support Aniimo's Core skills and their own Ultimate (extra.skillUses), only when
// the viewer's list says for sure who the sender is, and aLogs watched the whole fight: it looks about once a second
// (skillUses.looks), so a run it only came to halfway has far fewer looks than seconds, and its counts are too low.
function runSkillUses(extra, lineup, seconds) {
  const { looks } = extra.skillUses || {};
  if (!(Number(seconds) > 0) || !(looks >= seconds * (extra.trackedFromStart === false ? 0.8 : 0.5))) return null;
  const senders = (lineup || []).filter((entry) => entry?.self);
  const skills = (Array.isArray(extra.skillUses?.skills) ? extra.skillUses.skills : []).slice(0, 4)
    .filter((skill) => typeof skill?.aniimo === "string" && skill.aniimo && Number.isInteger(skill.uses) && skill.uses >= 0 && skill.uses <= 999)
    .map((skill) => ({ aniimo: skill.aniimo.slice(0, 40), uses: skill.uses }));
  return senders.length === 1 && senders[0].name && skills.length ? { player: senders[0].name, skills } : null;
}
async function submissionEvidence(request, env, submissionId) {
  const row = await env.DB.prepare(
    `SELECT discord_id AS discordId, evidence_key AS evidenceKey, battle_evidence_key AS battleKey, extra_json AS extraJson, status,
       moderation_json AS moderationJson, buffs_json AS buffsJson, kind, server, cycle, boss_id AS bossId, boss_name AS bossName, boss_level AS bossLevel, ${RUN_SCORE("s")} AS score,
       stars, clear_time_s AS clearTimeS, cleared, difficulty, trial, rank_name AS rankName, team_dps AS teamDps, players_json AS playersJson,
       outcome, client_version AS clientVersion, verify_state AS verifyState, ${CHECK_REVIEW("s")} AS review,
       CASE WHEN json_valid(verify_json) THEN json_extract(verify_json, '$.correction') END AS correction
     FROM leaderboard_submissions s WHERE submission_id = ?`,
  ).bind(submissionId).first();
  const shot = new URL(request.url).searchParams.get("shot");
  const extra = parseJsonColumn(row?.extraJson) || {};
  const full = extra.proofFull || {};
  const gizmos = Array.isArray(extra.proofGizmos) ? extra.proofGizmos : [];
  const gizmo = /^gizmo([1-9]\d?)$/u.exec(shot || "");
  // the fight's pictures (extra.proofFight) are for staff only (logs.read): anyone else, the run's sender too, gets the
  // answer a missing picture gets, so they aren't told the pictures exist
  const fights = Array.isArray(extra.proofFight) ? extra.proofFight : [];
  const fightShot = /^fight([1-9]\d?)$/u.exec(shot || "");
  // and so is the fight log (extra.proofFightLog, its figures extra.fightStats, extra.fightLogNote)
  const fightLog = typeof extra.proofFightLog === "string" ? extra.proofFightLog : null;
  const logNote = typeof extra.fightLogNote === "string" ? extra.fightLogNote : null;
  // and so are a Holo-Battle Sim run's fight logs (extra.proofFightLogs, "fightlog1"..., their figures
  // extra.fightStatsByLog, extra.fightLogNotes)
  const fightLogs = Array.isArray(extra.proofFightLogs) ? extra.proofFightLogs.filter((item) => typeof item === "string") : [];
  const statsByLog = objectList(extra.fightStatsByLog) || [];
  const logNotes = objectList(extra.fightLogNotes) || [];
  const logShot = /^fightlog([1-9]\d?)$/u.exec(shot || "");
  // and so is the proof file left when the whole screens and fight pictures went (extra.proofRecord, issue 129)
  const recordKey = typeof extra.proofRecord === "string" ? extra.proofRecord : null;
  // and so are the clips of its fight (run_clips)
  const clipShot = /^clip([1-9]|1\d|20)$/u.exec(shot || "");
  const clips = row && (shot === "list" || clipShot) ? await runClips(env, submissionId) : [];
  const staffOnly = clips.length > 0 || fights.length > 0 || fightLogs.length > 0 || statsByLog.length > 0 || logNotes.length > 0 || Boolean(fightLog || logNote || recordKey);
  let viewer;
  const viewerAccount = async () => (viewer === undefined ? (viewer = await leaderboardAccount(request, env)) : viewer);
  const staff = Boolean(row && staffOnly && (shot === "list" || fightShot || clipShot || shot === "fightlog" || logShot || shot === "record") && can(await viewerAccount(), "logs.read"));
  // a Sim fight log's own file, else (once it went with the crops) its copy in the proof file
  const simLogKey = logShot && staff ? fightLogs.find((item) => simFightLogNumber(item) === Number(logShot[1]))
    || (recordKey && statsByLog.some((item) => item.n === Number(logShot[1])) ? recordKey : null) : null;
  // ?shot=list: the run's pictures, in the order they were on screen (the viewer's tabs), with what each player went in
  // with (the Party screen's lineup: lead, level, CP, team) and the run's buffs - public on the boards already
  const shots = row ? [row.evidenceKey && "summary", row.battleKey && "battle", ...gizmos.map((_, i) => `gizmo${i + 1}`),
    extra.proofParty && "party", ...(staff ? fights.map((_, i) => `fight${i + 1}`) : [])].filter(Boolean) : [];
  // (the owner, 30 Nov) a run sent without pictures still has its details: an empty list of pictures, not a 404
  const key = shot === "list" ? (row ? "list" : null)
    : shot === "battle" ? row?.battleKey : shot === "full" ? full.evidence : shot === "battle_full" ? full.battle
    : shot === "party" ? extra.proofParty : gizmo ? gizmos[Number(gizmo[1]) - 1]
    : fightShot ? (staff ? fights[Number(fightShot[1]) - 1] : null) : shot === "fightlog" ? (staff ? fightLog || recordKey : null)
    : logShot ? simLogKey
    : clipShot ? (staff ? clips.find((clip) => clip.n === Number(clipShot[1]))?.key : null)
    : shot === "record" ? (staff ? recordKey : null) : row?.evidenceKey;
  if (!key || !env.EVIDENCE) return json({ error: "Evidence not found." }, 404);
  const visible = row.status === "visible";
  if (!visible) {
    const account = await viewerAccount();
    if (!account) return json({ error: "Authentication required." }, 401);
    // a held run: its sender and the owner only
    const staffMay = account.developerModeAvailable && (!isHeldRun(row.moderationJson) || can(account, "runs.hold"));
    if (row.discordId !== account.discordId && !staffMay) {
      return json({ error: "This entry is hidden: its proof is visible to its submitter and developers only." }, 403);
    }
  }
  if (shot === "list") {
    // the run's other copies (sharedCopies), read once for its lineup and its buffs
    const copiesOf = typeof extra.sharedRun === "string" ? await sharedCopies(env, [extra.sharedRun]) : new Map();
    const lineup = await runLineup(env, submissionId, extra, row.playersJson, { copiesOf, ...(row.kind === "interlink_run" ? { clientVersion: row.clientVersion || "?" } : {}) });
    const skillUses = row.kind === "interlink_run" ? runSkillUses(extra, lineup, row.clearTimeS) : null;
    let bossTimes = row.kind === "interlink_run" ? runBossTimes(extra) : [];
    const teamDps = Number.isInteger(row.teamDps) && row.teamDps > 0 ? row.teamDps : null;
    // the break counter (the owner, 29 Nov): how many times each boss the app saw was broken (extra.bosses, aLogs PR 230)
    let breaks = runBreaks(extra);
    // a copy without one shows another copy's (the owner, 30 Nov): every player in a run saw the same boss broken, and
    // only the copies sent with a count, or that their app added a past count to, have one
    // (and the same for a two-boss fight's times, from a copy the boards show; a fight against one boss has none, so
    // nothing is searched for it)
    if (row.kind === "interlink_run" && (!breaks.length
      || (bossTimes.length < 2 && typeof extra.sharedRun === "string" && await twoBossRun(env, row, extra)))) {
      const group = typeof extra.sharedRun === "string" ? extra.sharedRun : submissionId;
      const { results } = await env.DB.prepare(
        `SELECT extra_json AS extraJson, status FROM leaderboard_submissions WHERE kind = 'interlink_run' AND submission_id != ?
           AND (submission_id = ? OR json_extract(extra_json, '$.sharedRun') = ?) ORDER BY created_at LIMIT 8`,
      ).bind(submissionId, group, group).all();
      const extras = (results || []).map((copy) => parseJsonColumn(copy.extraJson) || {});
      const counts = extras.map(runBreaks).filter((list) => list.length);
      bossTimes = [bossTimes, ...extras.filter((_, i) => results[i].status === "visible").map(runBossTimes)].sort((a, b) => b.length - a.length)[0];
      if (!breaks.length) breaks = counts.find((list) => list.some((boss) => boss.name)) || counts[0] || [];
    }
    // a team run's buffs: what any copy read where this one read nothing (mergedBuffs)
    const buffs = shownBuffs(row.kind, submissionId, row.buffsJson, extra.sharedRun, copiesOf).slice(0, 12).filter((buff) => buff?.name)
      .map((buff) => {
        const name = row.kind === "interlink_run" ? interlinkBuffName(buff) : String(buff.name);
        return { name: name.slice(0, 60), ...(Number.isInteger(buff.level) ? { level: buff.level } : {}),
          ...(Number.isInteger(buff.floor) ? { floor: buff.floor } : {}),
          ...(row.kind === "interlink_run" ? interlinkBuffFacts(buff, row.cycle) : {}) };
      });
    // A best sent from the game's menu is proof of the score only: its picture is the menu, and the viewer shows it beside
    // the pictures of the player's best run of that boss and week (the owner, 7 Nov: the menu proof is added, it doesn't
    // replace the run's pictures). Runs a teammate's app sent count too, as on the boards, so the viewer shows the run the
    // board's other ladders show.
    const menu = row.kind === "interlink_best";
    const run = menu ? await env.DB.prepare(
      `SELECT r.submission_id AS id FROM ${CREDITED_COPIES()} r
       WHERE r.who = ? AND r.kind = 'interlink_run' AND r.cycle IS ? AND r.boss_id IS ? AND r.status = 'visible'
         AND COALESCE(r.outcome, '') <> 'invalid' AND r.evidence_key IS NOT NULL
       ORDER BY COALESCE(r.stars, -1) DESC, COALESCE(${RUN_SCORE("r")}, -1) DESC, r.run_first ASC, ${OWN_COPY_FIRST("r")}, r.created_at ASC LIMIT 1`,
    ).bind(row.discordId, row.cycle, row.bossId).first() : null;
    const fight = await proofFight(env, row);
    // staff: when each fight picture was taken (extra.fightShots, for the viewer's labels)
    const times = staff ? fightShots(extra.fightShots, row.kind) : null;
    const stats = extra.fightStats && typeof extra.fightStats === "object" && !Array.isArray(extra.fightStats) ? extra.fightStats : null;
    // staff: the proof file's summary once the pictures are gone (the file itself: ?shot=record)
    const record = staff && recordKey ? await storedProofRecord(env, extra) : null;
    const recordLog = Boolean(record?.fightLog?.gzipBase64);
    const log = staff && (fightLog || logNote || (record?.fightLog && stats))
      ? { stats: fightLog || record?.fightLog ? stats : null, ...(fightLog || recordLog ? {} : { download: false }), ...(logNote ? { note: logNote } : {}) } : null;
    const reading = record?.check?.reading && typeof record.check.reading === "object" ? record.check.reading : null;
    const summary = record ? { keptAt: record.keptAt ?? null, why: record.why || null, pictures: Array.isArray(record.pictures) ? record.pictures : [],
      check: record.check?.state || null,
      ...(reading ? { reading: { ...(reading.result ? { result: { score: readNumber(reading.result.score), stars: readNumber(reading.result.stars),
        time: typeof reading.result.time === "string" ? reading.result.time : null } } : {}), ...(reading.via ? { via: reading.via } : {}) } } : {}),
      ...(record.fightLog ? { fightLog: { bytes: record.fightLog.bytes ?? null, kept: recordLog } } : {}),
      ...(Array.isArray(record.fightLogs) && record.fightLogs.length ? { fightLogs: record.fightLogs.filter((item) => Number.isInteger(item?.n))
        .map((item) => ({ n: item.n, ...(Number.isInteger(item.fight) ? { fight: item.fight } : {}), bytes: item.bytes ?? null, kept: typeof item.gzipBase64 === "string" })) } : {}) } : null;
    // staff: a Holo-Battle Sim run's fight logs, in N order: each one's fight, figures, why it was left out, and whether
    // it can be downloaded (?shot=fightlogN: its own file, or its copy in the proof file)
    const simLogs = new Map();
    for (const { n, fight: of, ...figures } of staff ? statsByLog : []) {
      const kept = fightLogs.some((item) => simFightLogNumber(item) === n)
        || Boolean(record?.fightLogs?.some?.((item) => item?.n === n && typeof item.gzipBase64 === "string"));
      simLogs.set(n, { n, ...(Number.isInteger(of) ? { fight: of } : {}), stats: figures, ...(kept ? {} : { download: false }) });
    }
    for (const { n, fight: of, note } of staff ? logNotes : []) {
      simLogs.set(n, { ...(simLogs.get(n) || { n, ...(Number.isInteger(of) ? { fight: of } : {}), stats: null, download: false }),
        ...(typeof note === "string" ? { note } : {}) });
    }
    // staff: the run level by level, to put its fights' pictures under their levels
    const route = staff && row.kind === "sim_run" ? simRoute(extra.stages, SIM_BOSS_NAMES) : null;
    const simLogList = [...simLogs.values()].sort((a, b) => a.n - b.n);
    // a hidden run (only its sender and staff get this far): said so, and to staff why (the viewer's Unhide)
    const viewer = visible ? null : await viewerAccount();
    const hiddenBy = visible ? null : { hidden: true, ...(viewer?.developerModeAvailable && hiddenReason(row.moderationJson, viewer)
      ? { hiddenReason: hiddenReason(row.moderationJson, viewer) } : {}) };
    const tick = runCheckBadge(row.verifyState, row.review);
    // staff verify a run that has no tick of its own (reviewRunCheck), from the viewer
    const canVerify = visible && row.verifyState !== "match" && row.verifyState !== "confirmed" && row.outcome !== "invalid" && can(await viewerAccount(), "logs.read");
    const listed = json({ shots, ...(menu ? { menu: true } : {}), ...(tick ? { check: tick } : {}), ...(canVerify ? { canVerify } : {}),
      // what was wrong with a run Claude corrected (the note on its Comments tab)
      ...(correctedByClaude(row.review) && typeof row.correction === "string" ? { correction: row.correction } : {}), ...(run?.id ? { runProof: run.id } : {}), ...(hiddenBy || {}),
      ...(fight ? { fight } : {}), ...(lineup?.length ? { lineup } : {}), ...(teamDps ? { teamDps } : {}), ...(buffs.length ? { buffs } : {}), ...(breaks.length ? { breaks } : {}),
      ...(bossTimes.length ? { bossTimes } : {}), ...(skillUses ? { skillUses } : {}),
      ...(times ? { fightShots: times } : {}), ...(log ? { fightLog: log } : {}), ...(simLogList.length ? { fightLogs: simLogList } : {}),
      ...(route ? { simRoute: route } : {}),
      ...(staff && clips.length ? { clips: clips.map(({ n, at, t }) => ({ n, at, t })) } : {}),
      ...(summary ? { record: summary } : {}),
      // the leads are already stored from the Party picture (saveRunLeads): the viewer needn't send its reading
      ...(extra.leads ? { leadsRead: true } : {}) });
    // a list naming the fight's pictures is never cached; the list depends on who asks
    listed.headers.set("cache-control", visible && !staff ? "public, max-age=300" : "private, no-store");
    if (staffOnly) listed.headers.set("vary", "Authorization");
    return listed;
  }
  // the fight log, once its own file has gone with the crops: the copy in the proof file
  const logName = logShot ? `fight-${submissionId}-${logShot[1]}.csv.gz` : `fight-${submissionId}.csv.gz`;
  if ((shot === "fightlog" || logShot) && key === recordKey) {
    const saved = await storedProofRecord(env, extra);
    const copy = logShot ? (Array.isArray(saved?.fightLogs) ? saved.fightLogs.find((item) => item?.n === Number(logShot[1])) : null)?.gzipBase64
      : saved?.fightLog?.gzipBase64;
    if (typeof copy !== "string") return json({ error: "Evidence not found." }, 404);
    const bytes = Uint8Array.from(atob(copy), (ch) => ch.charCodeAt(0));
    return new Response(bytes, { status: 200, headers: securityHeaders(new Headers({ "content-type": "application/gzip",
      "cache-control": "private, no-store", "content-disposition": `attachment; filename="${logName}"` })) });
  }
  const object = await env.EVIDENCE.get(key);
  if (!object) return json({ error: "Evidence not found." }, 404);
  const headers = securityHeaders(new Headers());
  object.writeHttpMetadata?.(headers);
  headers.set("cache-control", visible && !fightShot && !clipShot && !logShot && shot !== "fightlog" && shot !== "record" ? "public, max-age=86400" : "private, no-store");
  if (shot === "record") {
    headers.set("content-type", "application/json");
    headers.set("content-disposition", `attachment; filename="proof-${submissionId}.json"`);
  }
  if (shot === "fightlog" || logShot) {
    headers.set("content-type", "application/gzip");
    headers.set("content-disposition", `attachment; filename="${logName}"`);
  }
  return new Response(object.body, { status: 200, headers });
}

// The seconds a cleared run had left: the clock aLogs read as the fight started (extra.timeLimitS, only a clock the game
// has) less its time.
function timeLeftOf(row, time) {
  if (row.kind !== "interlink_run" || row.outcome !== "cleared" || time === undefined) return undefined;
  const { durationS, overtimeS } = interlinkClock(row.cycle);
  const limit = (parseJsonColumn(row.extraJson) || {}).timeLimitS;
  return [durationS, durationS + overtimeS].includes(limit) && time < limit - 2 ? Math.round(limit - time) : undefined;
}
// Which fight a run's pictures are of, for the line over them in the proof viewer (the owner, 14 Nov: a picture is
// never shown without its context): the mode, the fight's name (the boss, the training, Egg Heist's difficulty or
// rank), and what the record has of the boss's level, the Interlink week, stars, score, rank points and time.
async function proofFight(env, row) {
  const mode = row ? LEADERBOARD_KINDS[row.kind] : null;
  const whole = (value) => (Number.isFinite(Number(value)) && value !== null ? Number(value) : undefined);
  const time = row?.clearTimeS != null && Number.isFinite(Number(row.clearTimeS)) ? Number(row.clearTimeS) : undefined;
  let fight = null;
  if (mode === "interlink") {
    const week = row.cycle ? interlinkCycle(await interlinkCycles(env), row.cycle) : null;
    // a two-boss fight by both bosses
    fight = { mode, kind: row.kind, title: week ? interlinkBossName([week], row.bossId, row.bossName || null, week.id) : row.bossName || null, level: whole(row.bossLevel),
      week: week ? serverWeekDays(week, row.server) : undefined, stars: whole(row.stars), score: whole(row.score),
      time: row.kind === "interlink_run" ? time : undefined, timeLeft: timeLeftOf(row, time),
      // the boss's effect and arena mechanic that week (the run viewer lists them with the run's buffs)
      weekBuffs: week ? interlinkWeekBuffs(week.id, week.bosses.findIndex((one) => one.id === String(row.bossId))) || undefined : undefined };
  } else if (mode === "sim") {
    fight = { mode, kind: row.kind, title: row.trial ? simStageName(row.trial, row.difficulty, row.cycle) : null,
      difficulty: row.difficulty || undefined, time, failed: row.outcome === "invalid" || undefined };
  } else if (mode === "eggheist") {
    fight = row.kind === "eggheist_season"
      ? { mode, kind: row.kind, title: row.rankName || null, season: row.cycle || undefined, points: whole(row.score) }
      : { mode, kind: row.kind, title: row.difficulty || null, score: whole(row.score), escaped: row.cleared == null ? undefined : Boolean(row.cleared), time };
  }
  return fight ? JSON.parse(JSON.stringify(fight)) : null;
}

// The figures on an Interlink board row, each proven by the row's one run (interlinkBests): metric -> the row's field.
const ROW_FIGURES = Object.freeze({ score: "score", clear: "clearTimeS", teamDps: "teamDps", dps: "avgDps", break: "breakValue", taken: "damageTaken", heal: "heal" });

// Log reports from the aLogs app's "Send logs" button: the meter's logs as a zip, the game UID that sent it, an optional
// note, the app version and up to 5 screenshots the player chose (PNG, JPEG or WebP). No account needed, so it's rate
// limited per UID and per address (a salted hash, kept only to count), capped in size and in how many are kept, and
// anything older than 30 days goes on the next report.
const LOG_REPORT_MAX_BYTES = 8 * 1024 * 1024;
const LOG_REPORT_SHOTS = Object.freeze({ count: 5, bytes: 4 * 1024 * 1024 });

// A screenshot's type from its first bytes (never from what the sender says): PNG, JPEG or WebP, else null.
function screenshotType(head) {
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return { type: "image/png", ext: "png" };
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return { type: "image/jpeg", ext: "jpg" };
  const text = String.fromCharCode(...head.slice(0, 4)) + String.fromCharCode(...head.slice(8, 12));
  if (text === "RIFFWEBP") return { type: "image/webp", ext: "webp" };
  return null;
}
const LOG_REPORT_KEEP_S = 30 * 86400;
const LOG_REPORT_LIMITS = Object.freeze({ perUidHour: 5, perIpHour: 10, kept: 1000 });

async function submitLogReport(request, env) {
  if (!env.DB || !env.EVIDENCE) return json({ error: "Log reports are unavailable." }, 503);
  if (!(request.headers.get("content-type") || "").toLowerCase().startsWith("multipart/form-data")) {
    return json({ error: "Send the logs as multipart/form-data." }, 400);
  }
  if (Number(request.headers.get("content-length") || 0) > LOG_REPORT_MAX_BYTES + LOG_REPORT_SHOTS.count * LOG_REPORT_SHOTS.bytes + 16384) {
    return json({ error: "The logs are too large." }, 413);
  }
  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "Could not read the report." }, 400);
  }
  const gameUid = String(form.get("uid") || "").trim();
  if (!/^\d{6,20}$/u.test(gameUid)) return json({ error: "A game UID is required." }, 400);
  const logs = form.get("logs");
  if (!logs || typeof logs === "string" || !logs.size) return json({ error: "The logs are required." }, 400);
  if (logs.size > LOG_REPORT_MAX_BYTES) return json({ error: "The logs are too large." }, 413);
  const head = new Uint8Array(await logs.slice(0, 4).arrayBuffer());
  if (head[0] !== 0x50 || head[1] !== 0x4b || head[2] !== 0x03 || head[3] !== 0x04) return json({ error: "The logs must be a zip." }, 400);
  const note = String(form.get("note") || "").trim().slice(0, 2000) || null;
  const appVersion = String(form.get("app_version") || "").trim().slice(0, 40) || null;
  const shotFiles = form.getAll("screenshot").filter((file) => file && typeof file !== "string" && file.size);
  if (shotFiles.length > LOG_REPORT_SHOTS.count) return json({ error: `At most ${LOG_REPORT_SHOTS.count} screenshots.` }, 400);
  const shots = [];
  for (const file of shotFiles) {
    if (file.size > LOG_REPORT_SHOTS.bytes) return json({ error: "A screenshot is too large (4 MB at most)." }, 413);
    const kind = screenshotType(new Uint8Array(await file.slice(0, 12).arrayBuffer()));
    if (!kind) return json({ error: "Screenshots must be PNG, JPEG or WebP pictures." }, 400);
    shots.push({ file, ...kind });
  }

  const now = Math.floor(Date.now() / 1000);
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const ipHash = await sha256(`${ip}|log-reports|${env.SESSION_SECRET || ""}`);
  const counts = await env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM log_reports WHERE game_uid = ? AND created_at > ?) AS uidHour,
       (SELECT COUNT(*) FROM log_reports WHERE ip_hash = ? AND created_at > ?) AS ipHour,
       (SELECT COUNT(*) FROM log_reports WHERE cleared_at IS NULL) AS kept`,
  ).bind(gameUid, now - 3600, ipHash, now - 3600).first();
  if (Number(counts?.uidHour) >= LOG_REPORT_LIMITS.perUidHour || Number(counts?.ipHour) >= LOG_REPORT_LIMITS.perIpHour) {
    return json({ error: "Too many reports in the last hour. Try again later." }, 429);
  }
  if (Number(counts?.kept) >= LOG_REPORT_LIMITS.kept) return json({ error: "Log reports are full right now. Try again later." }, 503);

  const reportId = randomToken(12);
  const logKey = `logs/${reportId}.zip`;
  await env.EVIDENCE.put(logKey, logs.stream(), {
    httpMetadata: { contentType: "application/zip" },
    customMetadata: { uid: gameUid },
  });
  const stored = [];
  for (const [index, shot] of shots.entries()) {
    const key = `logs/${reportId}-shot-${index + 1}.${shot.ext}`;
    await env.EVIDENCE.put(key, shot.file.stream(), { httpMetadata: { contentType: shot.type }, customMetadata: { uid: gameUid } });
    stored.push({ key, type: shot.type, size: shot.file.size });
  }
  await env.DB.prepare(
    `INSERT INTO log_reports (report_id, game_uid, note, app_version, size_bytes, log_key, ip_hash, created_at, screenshots_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(reportId, gameUid, note, appVersion, logs.size, logKey, ipHash, now, stored.length ? JSON.stringify(stored) : null).run();
  await expireLogReports(env, now);
  return json({ ok: true, reportId, createdAt: now, screenshots: stored.length }, 201);
}

function reportScreenshots(row) {
  try {
    const list = JSON.parse(row?.shotsJson || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

// A cleared report loses its logs (the zip and screenshots) but keeps its row and notes, so what was reported and done
// stays readable.
async function clearLogReportRows(env, rows, now) {
  for (const row of rows) {
    await env.EVIDENCE.delete(row.logKey);
    for (const shot of reportScreenshots(row)) await env.EVIDENCE.delete(shot.key);
    await env.DB.prepare("UPDATE log_reports SET cleared_at = ? WHERE report_id = ?").bind(now, row.id).run();
  }
}

async function expireLogReports(env, now) {
  const { results } = await env.DB.prepare(
    "SELECT report_id AS id, log_key AS logKey, screenshots_json AS shotsJson FROM log_reports WHERE cleared_at IS NULL AND created_at < ? LIMIT 50",
  ).bind(now - LOG_REPORT_KEEP_S).all();
  await clearLogReportRows(env, results || [], now);
}

// Administrators and the owner (logs.read; signed in on the website or in the aLogs app with its desktop token) read
// reports and leave notes on the ones they work on. Clearing is for the owner (logs.clear): they read the notes and
// clear a report once its fix is in. Testers and developers send reports but don't read them.
const LOG_REPORT_DENIED = "Access denied.";
async function logReportReader(request, env) {
  const account = await leaderboardAccount(request, env);
  return can(account, "logs.read") ? account : null;
}

// Newest first, without the address hash; ?all=1 includes cleared ones. Each with its notes, oldest first, and how many
// screenshots came with it (GET .../<id>/screenshots/<n>, from 1).
async function listLogReports(request, env) {
  if (!await logReportReader(request, env)) return json({ error: LOG_REPORT_DENIED }, 403);
  const all = new URL(request.url).searchParams.get("all") === "1";
  // Beta results and bug reports (migration 0027) add their kind, summary and content.
  const reportList = (beta) => env.DB.prepare(
    `SELECT report_id AS id, game_uid AS gameUid, note, app_version AS appVersion, size_bytes AS sizeBytes,
       created_at AS createdAt, cleared_at AS clearedAt, screenshots_json AS shotsJson${beta ? ", kind, summary, body_json AS bodyJson" : ""}
     FROM log_reports ${all ? "" : "WHERE cleared_at IS NULL"} ORDER BY created_at DESC LIMIT 500`,
  ).all();
  let results;
  try {
    ({ results } = await reportList(true));
  } catch (error) {
    if (!/no such column/iu.test(String(error?.message || error))) throw error;
    ({ results } = await reportList(false));
  }
  const reports = (results || []).map(({ shotsJson, bodyJson, ...report }) => {
    let body = null;
    try {
      body = bodyJson ? JSON.parse(bodyJson) : null;
    } catch {
      body = null;
    }
    return { ...report, ...(body ? { body } : {}), screenshots: report.clearedAt ? 0 : reportScreenshots({ shotsJson }).length };
  });
  if (reports.length) {
    const notes = (await allIn(env, reports.map((r) => r.id), (ids) =>
      `SELECT n.report_id AS reportId, n.note, n.created_at AS createdAt, n.note_id AS noteId, COALESCE(u.discord_global_name, u.discord_username, n.discord_id) AS author
       FROM log_report_notes n LEFT JOIN users u ON u.discord_id = n.discord_id
       WHERE n.report_id IN (${ids})`))
      .sort((a, b) => a.createdAt - b.createdAt || String(a.noteId).localeCompare(String(b.noteId), undefined, { numeric: true }))
      .map(({ noteId: _noteId, ...note }) => note);
    for (const report of reports) {
      report.notes = (notes || []).filter((n) => n.reportId === report.id).map(({ reportId, ...n }) => n);
    }
  }
  return json({ reports });
}

async function logReportZip(request, env, reportId) {
  if (!await logReportReader(request, env)) return json({ error: LOG_REPORT_DENIED }, 403);
  const row = await env.DB.prepare(
    "SELECT log_key AS logKey, game_uid AS gameUid, created_at AS createdAt, cleared_at AS clearedAt FROM log_reports WHERE report_id = ?",
  ).bind(reportId).first();
  if (row?.clearedAt) return json({ error: "This report was cleared: its logs are gone, its notes remain." }, 410);
  const object = row && await env.EVIDENCE.get(row.logKey);
  if (!object) return json({ error: "Report not found." }, 404);
  const headers = securityHeaders(new Headers());
  headers.set("content-type", "application/zip");
  headers.set("content-disposition", `attachment; filename="aLogs-logs-${row.gameUid}-${row.createdAt}.zip"`);
  headers.set("cache-control", "private, no-store");
  return new Response(object.body, { status: 200, headers });
}

async function logReportScreenshot(request, env, reportId, number) {
  if (!await logReportReader(request, env)) return json({ error: LOG_REPORT_DENIED }, 403);
  const row = await env.DB.prepare(
    "SELECT screenshots_json AS shotsJson, cleared_at AS clearedAt FROM log_reports WHERE report_id = ?",
  ).bind(reportId).first();
  if (row?.clearedAt) return json({ error: "This report was cleared: its screenshots are gone, its notes remain." }, 410);
  const shot = reportScreenshots(row)[number - 1];
  const object = shot && await env.EVIDENCE.get(shot.key);
  if (!object) return json({ error: "Screenshot not found." }, 404);
  const headers = securityHeaders(new Headers());
  headers.set("content-type", shot.type);
  headers.set("cache-control", "private, no-store");
  return new Response(object.body, { status: 200, headers });
}

// An administrator's note on a report they worked on: what they found, what they changed, the PR.
async function addLogReportNote(request, env, reportId) {
  // a bearer token can't be sent by another site on its own; a website session must come from the site
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await logReportReader(request, env);
  if (!account) return json({ error: LOG_REPORT_DENIED }, 403);
  let body;
  try {
    body = await readJsonBody(request, 16384);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const note = String(body.note || "").trim().slice(0, 4000);
  if (!note) return json({ error: "A note is required." }, 400);
  if (!await env.DB.prepare("SELECT 1 FROM log_reports WHERE report_id = ?").bind(reportId).first()) {
    return json({ error: "Report not found." }, 404);
  }
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare("INSERT INTO log_report_notes (report_id, discord_id, note, created_at) VALUES (?, ?, ?, ?)")
    .bind(reportId, account.discordId, note, now).run();
  return json({ ok: true, createdAt: now }, 201);
}

async function clearLogReports(request, env, reportId) {
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await logReportReader(request, env);
  if (!account) return json({ error: LOG_REPORT_DENIED }, 403);
  if (!can(account, "logs.clear")) return json({ error: "Only the owner clears reports: leave a note on it instead." }, 403);
  const { results } = reportId
    ? await env.DB.prepare("SELECT report_id AS id, log_key AS logKey, screenshots_json AS shotsJson FROM log_reports WHERE report_id = ? AND cleared_at IS NULL").bind(reportId).all()
    : await env.DB.prepare("SELECT report_id AS id, log_key AS logKey, screenshots_json AS shotsJson FROM log_reports WHERE cleared_at IS NULL").all();
  if (reportId && !results?.length) return json({ error: "Report not found." }, 404);
  await clearLogReportRows(env, results || [], Math.floor(Date.now() / 1000));
  return json({ ok: true, cleared: results?.length || 0 });
}

// The aLogs Beta Menu: the tester role and above (Developer Mode on or off) get a shared
// list of things to test in the current build, mark each Working or Not working, and send the results or bug reports
// with their logs. The owner (beta.manage) adds and rewords tests, retires them, and sees everyone's results.
const BETA_TEST_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u;
const BETA_REPORT_SHOTS = Object.freeze({ perBug: 3, total: 30, bytes: 4 * 1024 * 1024 });

// The Beta Menu: every account at tester or above, whether or not Developer Mode is on.
async function betaTester(account) {
  return BETA_ROLES.has(account?.role);
}

// A beta route's account: the app's token or a website session, with the tester role or above.
async function betaAccount(request, env) {
  const account = await leaderboardAccount(request, env);
  return account && await betaTester(account) ? account : null;
}

const betaText = (value, max) => String(value ?? "").trim().slice(0, max);

// A retired test is deleted, with its marks, 30 days after it was retired or last edited, whichever is later (bringing
// it back clears retired_at, so it survives). Pages has no scheduled runs, so a few go whenever the owner reads the list.
const BETA_RETIRED_KEEP_S = 30 * 86400;
const BETA_PURGE_MAX = 25;

async function purgeRetiredBetaTests(env, now) {
  const due = `SELECT test_id FROM beta_tests WHERE retired_at IS NOT NULL AND MAX(retired_at, updated_at) <= ? ORDER BY test_id LIMIT ${BETA_PURGE_MAX}`;
  const cutoff = now - BETA_RETIRED_KEEP_S;
  if (!await env.DB.prepare(due).bind(cutoff).first()) return;
  await env.DB.batch([
    env.DB.prepare(`INSERT OR REPLACE INTO beta_tests_deleted (test_id, title, how, details, deleted_at)
      SELECT test_id, title, how, details, ? FROM beta_tests WHERE test_id IN (${due})`).bind(now, cutoff),
    env.DB.prepare(`DELETE FROM beta_test_marks WHERE test_id IN (${due})`).bind(cutoff),
    env.DB.prepare(`DELETE FROM beta_tests WHERE test_id IN (${due})`).bind(cutoff),
  ]);
}

// What was deleted that way. Publishing the same wording again doesn't bring it back, and marks sent from an old list don't count.
async function deletedBetaTests(env) {
  try {
    const { results } = await env.DB.prepare("SELECT test_id AS id, title, how, details FROM beta_tests_deleted").all();
    return results || [];
  } catch (error) {
    if (/beta_tests_deleted/u.test(String(error?.message))) { console.error("The beta archive needs migration 0034", error); return []; }
    throw error;
  }
}

async function listBetaTests(request, env) {
  if (!env.DB) return json({ error: "The beta list is unavailable." }, 503);
  const account = await betaAccount(request, env);
  if (!account) return json({ error: "Beta access required." }, 403);
  const manager = can(account, "beta.manage");
  if (manager) {
    try {
      await purgeRetiredBetaTests(env, Math.floor(Date.now() / 1000));
    } catch (error) {
      console.error("Could not delete old retired beta tests", error);
    }
  }
  const { results } = await env.DB.prepare(
    `SELECT test_id AS id, build, title, how, details, retired_at AS retiredAt, updated_at AS updatedAt
     FROM beta_tests ${manager ? "" : "WHERE retired_at IS NULL"} ORDER BY sort, created_at, test_id`,
  ).all();
  const tests = results || [];
  const counts = new Map();
  if (manager && tests.length) {
    const { results: marks } = await env.DB.prepare(
      "SELECT test_id AS id, SUM(working = 1) AS working, SUM(working = 0) AS broken FROM beta_test_marks GROUP BY test_id",
    ).all();
    for (const row of marks || []) counts.set(row.id, { working: Number(row.working) || 0, broken: Number(row.broken) || 0 });
  }
  const { results: mine } = await env.DB.prepare(
    "SELECT test_id AS id, working, marked_at AS at FROM beta_test_marks WHERE discord_id = ?",
  ).bind(account.discordId).all();
  const latest = tests.reduce((best, row) => (!best || row.updatedAt > best.updatedAt ? row : best), null);
  return json({
    build: latest?.build ?? null,
    ...(manager ? { deleted: (await deletedBetaTests(env)).map((row) => row.id) } : {}),
    items: tests.map((row) => ({
      id: row.id,
      title: row.title,
      how: row.how,
      ...(row.details ? { details: storedBetaDetails(row.details) } : {}),
      ...(manager ? { retired: row.retiredAt != null, results: counts.get(row.id) || { working: 0, broken: 0 } } : {}),
      ...(manager && row.retiredAt != null ? { retiredAt: row.retiredAt, deletesAt: Math.max(row.retiredAt, row.updatedAt) + BETA_RETIRED_KEEP_S } : {}),
    })),
    mine: Object.fromEntries((mine || []).map((row) => [row.id, { working: row.working === 1, at: row.at }])),
  });
}

// A test's details are paragraphs: an array of strings (a single string counts as one), at most 4000 characters in all.
// Stored as a JSON array; returns null for none, or undefined when they're too long or not text.
function betaDetails(value) {
  if (value == null || value === "") return null;
  const list = typeof value === "string" ? [value] : value;
  if (!Array.isArray(list) || list.length > 20 || list.some((paragraph) => typeof paragraph !== "string")) return undefined;
  const paragraphs = list.map((paragraph) => paragraph.trim()).filter(Boolean);
  if (paragraphs.join("\n").length > 4000) return undefined;
  return paragraphs.length ? JSON.stringify(paragraphs) : null;
}

function storedBetaDetails(stored) {
  try {
    const list = JSON.parse(stored);
    if (Array.isArray(list)) return list;
  } catch {
    // stored before details were paragraphs
  }
  return [String(stored)];
}

// Add new tests and reword existing ones, in the order sent. Publishing is upsert-only: a test missing from the list
// is left as it is (never retired or deleted), and a retired test stays retired: publishing the wording it already has
// doesn't count as an edit, so it doesn't restart its 30 days. A test deleted after those 30 days stays deleted when the
// same wording is published again (listed in `skipped`); a new wording is a new test.
async function upsertBetaTests(request, env) {
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await betaAccount(request, env);
  if (!can(account, "beta.manage")) return json({ error: "Beta management access required." }, 403);
  let body;
  try {
    body = await readJsonBody(request, 256 * 1024);
  } catch (error) {
    return json({ error: error.message }, error instanceof RangeError ? 413 : 400);
  }
  const build = betaText(body?.build, 40);
  const items = Array.isArray(body?.items) ? body.items : null;
  if (!build || !items || items.length > 500) return json({ error: "A build and a list of up to 500 tests are required." }, 400);
  const tests = items.map((item, index) => ({
    id: String(item?.id ?? ""), title: betaText(item?.title, 200), how: betaText(item?.how, 2000),
    details: betaDetails(item?.details), sort: index,
  }));
  if (tests.some((test) => !BETA_TEST_ID.test(test.id) || !test.title || !test.how)) {
    return json({ error: "Every test needs an id (letters, digits, . _ -), a title and how to test it." }, 400);
  }
  if (tests.some((test) => test.details === undefined)) {
    return json({ error: "details must be a list of paragraphs, 4000 characters at most in all." }, 400);
  }
  if (new Set(tests.map((test) => test.id)).size !== tests.length) return json({ error: "Test ids must be unique." }, 400);
  const now = Math.floor(Date.now() / 1000);
  const deleted = new Map((await deletedBetaTests(env)).map((row) => [row.id, row]));
  const sameWording = (row, test) => row.title === test.title && row.how === test.how && (row.details ?? null) === test.details;
  let added = 0;
  let updated = 0;
  const skipped = [];
  for (const test of tests) {
    const existing = await env.DB.prepare("SELECT title, how, details, retired_at AS retiredAt, updated_at AS updatedAt FROM beta_tests WHERE test_id = ?")
      .bind(test.id).first();
    if (existing) {
      await env.DB.prepare("UPDATE beta_tests SET build = ?, title = ?, how = ?, details = ?, sort = ?, updated_at = ? WHERE test_id = ?")
        .bind(build, test.title, test.how, test.details, test.sort, existing.retiredAt != null && sameWording(existing, test) ? existing.updatedAt : now, test.id).run();
      updated += 1;
    } else if (deleted.has(test.id) && sameWording(deleted.get(test.id), test)) {
      skipped.push(test.id);
    } else {
      if (deleted.has(test.id)) await env.DB.prepare("DELETE FROM beta_tests_deleted WHERE test_id = ?").bind(test.id).run();
      await env.DB.prepare(
        "INSERT INTO beta_tests (test_id, build, title, how, details, sort, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      ).bind(test.id, build, test.title, test.how, test.details, test.sort, now, now).run();
      added += 1;
    }
  }
  return json({ added, updated, ...(skipped.length ? { skipped } : {}) });
}

// The Beta Menu's Formulas tab: the formula guide's "Needs verification" cards, tested in the game by many testers at
// once. The list is the guide's public guides/verification.json; this keeps each tester's answer and comment per check,
// and the owner's word that a check is settled. The tab asks every few seconds for what changed since it last looked
// (?since=), so everyone sees each other's answers and what's left almost as they happen.
const FORMULA_ANSWER = /^[a-z0-9-]{0,32}$/u;
const FORMULA_NOTE_MAX = 2000;

async function listFormulaChecks(request, env) {
  if (!env.DB) return json({ error: "The checks are unavailable." }, 503);
  const account = await betaAccount(request, env);
  if (!account) return json({ error: "Beta access required." }, 403);
  const url = new URL(request.url);
  const since = Math.max(0, Math.floor(Number(url.searchParams.get("since")) || 0));
  const now = Math.floor(Date.now() / 1000);
  // answers written in the same second as `now` come again next time, so none is missed between two asks
  const [{ results: answers }, { results: status }] = await Promise.all([
    env.DB.prepare(
      `SELECT a.check_id AS checkId, a.discord_id AS discordId, a.answer, a.note, a.build, a.updated_at AS at,
              COALESCE(p.display_name, u.discord_global_name, u.discord_username, 'Tester') AS name
       FROM formula_check_answers a
       LEFT JOIN profiles p ON p.discord_id = a.discord_id
       LEFT JOIN users u ON u.discord_id = a.discord_id
       WHERE a.updated_at >= ? ORDER BY a.updated_at`,
    ).bind(since).all(),
    env.DB.prepare(
      "SELECT check_id AS checkId, settled, note, updated_at AS at FROM formula_check_status WHERE updated_at >= ? ORDER BY updated_at",
    ).bind(since).all(),
  ]);
  // `tester`: the same short key for the same tester on every check, so a window can replace a tester's earlier answer;
  // not their Discord ID
  const testerKeys = new Map();
  for (const row of answers || []) {
    if (!testerKeys.has(row.discordId)) testerKeys.set(row.discordId, (await sha256(`formula-check-tester:${row.discordId}`)).slice(0, 12));
  }
  return json({
    now,
    manager: can(account, "beta.manage"),
    answers: (answers || []).map((row) => ({
      checkId: row.checkId, answer: row.answer, note: row.note, build: row.build || null, at: row.at,
      tester: testerKeys.get(row.discordId), by: String(row.name).slice(0, 80), mine: row.discordId === account.discordId,
    })),
    status: (status || []).map((row) => ({ checkId: row.checkId, settled: row.settled === 1, note: row.note, at: row.at })),
  }, 200, { "cache-control": "no-store" });
}

// A tester's answer and comment for one check; sending both empty clears it.
async function answerFormulaCheck(request, env, checkId) {
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  if (!env.DB) return json({ error: "The checks are unavailable." }, 503);
  const account = await betaAccount(request, env);
  if (!account) return json({ error: "Beta access required." }, 403);
  let body;
  try {
    body = await readJsonBody(request, 8192);
  } catch (error) {
    return json({ error: error.message }, 400);
  }
  const answer = typeof body?.answer === "string" ? body.answer.trim() : "";
  if (!FORMULA_ANSWER.test(answer)) return json({ error: "answer must be a short id." }, 400);
  if (body?.note != null && typeof body.note !== "string") return json({ error: "note must be text." }, 400);
  const note = betaText(body?.note, FORMULA_NOTE_MAX + 1);
  if (note.length > FORMULA_NOTE_MAX) return json({ error: `The comment is longer than ${FORMULA_NOTE_MAX} characters.` }, 400);
  const build = /^[0-9]{6,9}$/u.test(String(body?.build || "")) ? String(body.build) : null;
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    `INSERT INTO formula_check_answers (check_id, discord_id, answer, note, build, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (check_id, discord_id) DO UPDATE SET answer = excluded.answer, note = excluded.note, build = excluded.build,
       updated_at = excluded.updated_at`,
  ).bind(checkId, account.discordId, answer, note, build, now).run();
  return json({ ok: true, checkId, answer, note, at: now });
}

// The owner settles a check (or opens it again), with an optional note on what decided it.
async function settleFormulaCheck(request, env, checkId) {
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  if (!env.DB) return json({ error: "The checks are unavailable." }, 503);
  const account = await betaAccount(request, env);
  if (!can(account, "beta.manage")) return json({ error: "Beta management access required." }, 403);
  let body;
  try {
    body = await readJsonBody(request, 4096);
  } catch (error) {
    return json({ error: error.message }, 400);
  }
  if (typeof body?.settled !== "boolean") return json({ error: "settled must be true or false." }, 400);
  const note = betaText(body?.note, FORMULA_NOTE_MAX);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    `INSERT INTO formula_check_status (check_id, settled, note, by_discord_id, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (check_id) DO UPDATE SET settled = excluded.settled, note = excluded.note, by_discord_id = excluded.by_discord_id,
       updated_at = excluded.updated_at`,
  ).bind(checkId, body.settled ? 1 : 0, note, account.discordId, now).run();
  return json({ ok: true, checkId, settled: body.settled, at: now });
}

async function retireBetaTest(request, env, testId) {
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await betaAccount(request, env);
  if (!can(account, "beta.manage")) return json({ error: "Beta management access required." }, 403);
  let body;
  try {
    body = await readJsonBody(request, 256);
  } catch (error) {
    return json({ error: error.message }, 400);
  }
  if (typeof body?.retired !== "boolean") return json({ error: "retired must be true or false." }, 400);
  const now = Math.floor(Date.now() / 1000);
  const changed = await env.DB.prepare("UPDATE beta_tests SET retired_at = ?, updated_at = ? WHERE test_id = ?")
    .bind(body.retired ? now : null, now, testId).run();
  if (!Number(changed?.meta?.changes)) return json({ error: "Test not found." }, 404);
  return json({ ok: true, id: testId, retired: body.retired });
}

function betaJsonList(value, max) {
  try {
    const list = JSON.parse(String(value || ""));
    return Array.isArray(list) && list.length <= max ? list : null;
  } catch {
    return null;
  }
}

// From the aLogs app only (its desktop token): test results or bug reports, always with the logs zip, and up to 3
// screenshots per bug named bug-<bug>-<n>. Stored as a log report that administrators read, with a one-line summary.
async function submitBetaReport(request, env) {
  if (!env.DB || !env.EVIDENCE) return json({ error: "Beta reports are unavailable." }, 503);
  if (!bearerToken(request).startsWith(LEADERBOARD_TOKEN_PREFIX)) return json({ error: "Sign in to aLogs first." }, 401);
  const account = await betaAccount(request, env);
  if (!account) return json({ error: "Beta access required." }, 403);
  if (!(request.headers.get("content-type") || "").toLowerCase().startsWith("multipart/form-data")) {
    return json({ error: "Send the report as multipart/form-data." }, 400);
  }
  if (Number(request.headers.get("content-length") || 0) > LOG_REPORT_MAX_BYTES + BETA_REPORT_SHOTS.total * BETA_REPORT_SHOTS.bytes + 262144) {
    return json({ error: "The report is too large." }, 413);
  }
  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "Could not read the report." }, 400);
  }
  const kind = String(form.get("kind") || "");
  if (kind !== "beta-tests" && kind !== "beta-bugs") return json({ error: "kind must be beta-tests or beta-bugs." }, 400);
  const gameUid = String(form.get("uid") || "").trim();
  if (!/^\d{6,20}$/u.test(gameUid)) return json({ error: "A game UID is required." }, 400);
  const appVersion = betaText(form.get("app_version"), 40) || null;
  const build = betaText(form.get("build"), 40);
  if (!build) return json({ error: "The build is required." }, 400);
  const logs = form.get("logs");
  if (!logs || typeof logs === "string" || !logs.size) return json({ error: "The logs are required." }, 400);
  if (logs.size > LOG_REPORT_MAX_BYTES) return json({ error: "The logs are too large." }, 413);
  const head = new Uint8Array(await logs.slice(0, 4).arrayBuffer());
  if (head[0] !== 0x50 || head[1] !== 0x4b || head[2] !== 0x03 || head[3] !== 0x04) return json({ error: "The logs must be a zip." }, 400);

  let entries;
  let summary;
  if (kind === "beta-tests") {
    const tests = betaJsonList(form.get("tests"), 500);
    if (!tests || !tests.length) return json({ error: "The tests are required." }, 400);
    entries = tests.map((test) => ({
      id: String(test?.id ?? ""), title: betaText(test?.title, 200), tested: test?.tested === true,
      working: test?.working === true ? true : test?.working === false ? false : null, note: betaText(test?.note, 2000) || null,
    }));
    if (entries.some((test) => !BETA_TEST_ID.test(test.id))) return json({ error: "Every test needs its id." }, 400);
    const tested = entries.filter((test) => test.tested).length;
    const broken = entries.filter((test) => test.tested && test.working === false).length;
    summary = `${build}: ${tested} tested, ${broken} not working`;
  } else {
    const bugs = betaJsonList(form.get("bugs"), 50);
    if (!bugs || !bugs.length) return json({ error: "The bugs are required." }, 400);
    entries = bugs.map((bug) => ({
      title: betaText(bug?.title, 200), area: betaText(bug?.area, 80) || null, severity: betaText(bug?.severity, 20) || null,
      text: betaText(bug?.text, 4000), screenshots: Math.max(0, Math.min(BETA_REPORT_SHOTS.perBug, Number(bug?.screenshots) || 0)),
    }));
    if (entries.some((bug) => !bug.title)) return json({ error: "Every bug needs a title." }, 400);
    summary = `${build}: ${entries.length} bug${entries.length === 1 ? "" : "s"}`;
  }

  const shots = [];
  for (const [name, file] of form.entries()) {
    if (!/^bug-/u.test(name)) continue;
    const match = /^bug-(\d{1,2})-(\d)$/u.exec(name);
    if (kind !== "beta-bugs" || !match || typeof file === "string" || !file.size) return json({ error: `Unexpected file ${name}.` }, 400);
    const bug = Number(match[1]);
    const number = Number(match[2]);
    if (bug < 1 || bug > entries.length || number < 1 || number > BETA_REPORT_SHOTS.perBug) return json({ error: `Unexpected file ${name}.` }, 400);
    if (file.size > BETA_REPORT_SHOTS.bytes) return json({ error: "A screenshot is too large (4 MB at most)." }, 413);
    const type = screenshotType(new Uint8Array(await file.slice(0, 12).arrayBuffer()));
    if (!type) return json({ error: "Screenshots must be PNG, JPEG or WebP pictures." }, 400);
    shots.push({ file, bug, number, ...type });
  }
  if (shots.length > BETA_REPORT_SHOTS.total) return json({ error: `At most ${BETA_REPORT_SHOTS.total} screenshots.` }, 400);

  const now = Math.floor(Date.now() / 1000);
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const ipHash = await sha256(`${ip}|log-reports|${env.SESSION_SECRET || ""}`);
  const counts = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM log_reports WHERE game_uid = ? AND created_at > ?) AS uidHour,
            (SELECT COUNT(*) FROM log_reports WHERE cleared_at IS NULL) AS kept`,
  ).bind(gameUid, now - 3600).first();
  if (Number(counts?.uidHour) >= LOG_REPORT_LIMITS.perUidHour * 2) return json({ error: "Too many reports in the last hour. Try again later." }, 429);
  if (Number(counts?.kept) >= LOG_REPORT_LIMITS.kept) return json({ error: "Log reports are full right now. Try again later." }, 503);

  const reportId = randomToken(12);
  const logKey = `logs/${reportId}.zip`;
  await env.EVIDENCE.put(logKey, logs.stream(), { httpMetadata: { contentType: "application/zip" }, customMetadata: { uid: gameUid } });
  const stored = [];
  for (const shot of shots.sort((a, b) => a.bug - b.bug || a.number - b.number)) {
    const key = `logs/${reportId}-bug-${shot.bug}-${shot.number}.${shot.ext}`;
    await env.EVIDENCE.put(key, shot.file.stream(), { httpMetadata: { contentType: shot.type }, customMetadata: { uid: gameUid } });
    stored.push({ key, type: shot.type, size: shot.file.size, bug: shot.bug });
  }
  await env.DB.prepare(
    `INSERT INTO log_reports (report_id, game_uid, note, app_version, size_bytes, log_key, ip_hash, created_at, screenshots_json,
       kind, body_json, summary, discord_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(reportId, gameUid, summary, appVersion, logs.size, logKey, ipHash, now, stored.length ? JSON.stringify(stored) : null,
    kind, JSON.stringify({ build, [kind === "beta-tests" ? "tests" : "bugs"]: entries }), summary, account.discordId).run();
  if (kind === "beta-tests") {
    const deleted = new Set((await deletedBetaTests(env)).map((row) => row.id));
    for (const test of entries.filter((entry) => entry.tested && entry.working !== null && !deleted.has(entry.id))) {
      await env.DB.prepare(
        `INSERT INTO beta_test_marks (discord_id, test_id, working, report_id, marked_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(discord_id, test_id) DO UPDATE SET working = excluded.working, report_id = excluded.report_id, marked_at = excluded.marked_at`,
      ).bind(account.discordId, test.id, test.working ? 1 : 0, reportId, now).run();
    }
  }
  await expireLogReports(env, now);
  return json({ ok: true, reportId }, 201);
}

// Unreleased / unverified records for Developer Mode only. They live under releases/<release>/dev/ in R2,
// which the public content relay never serves; this route checks the developer role AND the
// server-acknowledged Developer Mode (stored progress preferences) on every read, with no caching.
const DEV_CONTENT_PREFIX = "/api/dev-content/";
// <module>/<name>.json overlays and <module>/assets/<file> images and videos (fetched by the site as blobs).
const DEV_CONTENT_PATH = /^[a-z0-9][a-z0-9-]{0,47}\/(?:[a-z0-9][a-z0-9-]{0,95}\.json|assets\/[A-Za-z0-9_-][\w.-]{0,159}\.(?:png|webp|jpe?g|mp4))$/u;
const DEV_CONTENT_TYPES = { json: "application/json; charset=utf-8", png: "image/png", webp: "image/webp",
  jpg: "image/jpeg", jpeg: "image/jpeg", mp4: "video/mp4" };

async function getDeveloperContent(request, env) {
  let relative;
  try {
    relative = decodeURIComponent(new URL(request.url).pathname.slice(DEV_CONTENT_PREFIX.length));
  } catch {
    return json({ error: "Not found" }, 404);
  }
  if (!DEV_CONTENT_PATH.test(relative)) return json({ error: "Not found" }, 404);
  if (!env.DB || !env.CONTENT) return json({ error: "Developer content is unavailable." }, 503);
  const account = await currentAccount(request, env);
  if (!account?.developerModeAvailable) return json({ error: "Developer access required." }, 403);
  const row = await env.DB.prepare(
    "SELECT revision, data_json AS dataJson, updated_at AS updatedAt FROM progress_snapshots WHERE discord_id = ?",
  ).bind(account.discordId).first();
  let progress = null;
  try {
    progress = row ? progressPayload(JSON.parse(row.dataJson)) : null;
  } catch {
    progress = null;
  }
  if (progress?.preferences?.developerMode !== true) return json({ error: "Developer mode must be enabled." }, 403);
  const object = await env.CONTENT.get(`releases/${CONTENT_RELEASE}/dev/${relative}`);
  if (!object) return json({ error: "Not found" }, 404);
  const headers = securityHeaders();
  headers.set("content-type", DEV_CONTENT_TYPES[relative.split(".").pop().toLowerCase()]);
  headers.set("cache-control", "private, no-store");
  headers.set("vary", "Authorization");
  return new Response(object.body, { status: 200, headers });
}

async function api(request, env) {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: securityHeaders() });
  if (url.pathname === '/api/dev-preview/source-model-uid/mode' || url.pathname === '/api/dev-preview/source-model-uid/authorize') return sourceUidApiV56306(request, env);
  if (url.pathname === "/api/dev-preview/ticket" && request.method === "POST") {
    return issueDeveloperPreviewTicket(request, env);
  }
  if (url.pathname === "/api/dev-preview/redeem" && request.method === "POST") {
    return redeemDeveloperPreviewTicket(request, env);
  }
  if (url.pathname.startsWith(CONTENT_PATH_PREFIX) && (request.method === "GET" || request.method === "HEAD")) {
    return getReleaseContent(request, env);
  }
  if (url.pathname.startsWith(PLUGIN_FILES_PREFIX)) return getPluginFile(request, env);
  if (url.pathname.startsWith(DEV_CONTENT_PREFIX) && request.method === "GET") {
    return getDeveloperContent(request, env);
  }
  if (url.pathname === "/api/health" && request.method === "GET") {
    return json({ ok: true, discordLoginConfigured: oauthConfigured(env) });
  }
  if (url.pathname === "/api/auth/discord/start" && request.method === "GET") {
    return startDiscordLogin(request, env);
  }
  if (url.pathname === "/api/auth/discord/callback" && request.method === "GET") {
    return completeDiscordLogin(request, env);
  }
  if (url.pathname === "/api/auth/exchange" && request.method === "POST") {
    return exchangeAuthHandoff(request, env);
  }
  if (url.pathname === "/api/auth/app/exchange" && request.method === "POST") return exchangeAppSignIn(request, env);
  if (url.pathname === "/api/auth/app/account" && request.method === "GET") return appAccount(request, env);
  if (url.pathname === "/api/auth/app/sign-out" && request.method === "POST") return appSignOut(request, env);
  if (url.pathname === "/api/auth/app/site-handoff" && request.method === "POST") return appSiteHandoff(request, env);
  if (url.pathname === "/api/auth/me" && request.method === "GET") {
    const account = await currentAccount(request, env);
    return account ? json({ authenticated: true, account }) : json({ authenticated: false });
  }
  if (url.pathname === "/api/auth/logout" && request.method === "POST") {
    return logout(request, env);
  }
  if (url.pathname === "/api/progress" && request.method === "GET") return getProgress(request, env);
  if (url.pathname === "/api/progress" && request.method === "PUT") return putProgress(request, env);
  if (url.pathname === "/api/progress/completed" && request.method === "GET") return getCompletion(request, env);
  if (url.pathname === "/api/progress/completed" && request.method === "PATCH") return patchCompletion(request, env);
  if (url.pathname === "/api/progress/journal" && request.method === "GET") return journalTicks(env);
  if (url.pathname === "/api/profile" && request.method === "GET") return ownProfile(request, env);
  if (url.pathname === "/api/profile" && request.method === "PATCH") return updateOwnProfile(request, env);
  if (url.pathname === "/api/profile/overview" && request.method === "GET") return ownProfileOverview(request, env);
  if (url.pathname === "/api/profile/main" && request.method === "PUT") return setMainCharacter(request, env);
  if (url.pathname === "/api/profiles/search" && request.method === "GET") return searchProfiles(request, env);
  if (url.pathname === "/api/profiles/directory" && request.method === "GET") return profilesDirectory(env);
  if (url.pathname === "/api/profile/layout" && request.method === "PUT") return saveProfileLayout(request, env);
  if (url.pathname === "/api/profile/page" && request.method === "PUT") return saveProfilePage(request, env);
  const profileReports = profileReportsApi(request, env, { currentAccount, json, readJsonBody, browserWriteAllowed, resolveProfileId, storedProfilePage, wordsOfPage, pageWithoutWords, keptPage, KEEP_PAGE, dropPhoto });
  if (profileReports) return profileReports;
  const playerLinks = playerLinksApi(request, env, { currentAccount, json, readJsonBody, browserWriteAllowed, nameSkeleton, corroborateRun });
  if (playerLinks) return playerLinks;
  if (url.pathname === "/api/profile/trophies" && request.method === "PUT") return saveHiddenTrophies(request, env);
  if (url.pathname === "/api/profile/history" && request.method === "GET") return ownBattleHistory(request, env);
  if (url.pathname === "/api/admin/run-outcomes" && request.method === "POST") return backfillRunOutcomes(request, env);
  if (url.pathname === "/api/admin/run-names" && request.method === "POST") return settleRunNames(request, env);
  if (url.pathname === "/api/admin/sim-levels" && request.method === "POST") return recomputeSimLevels(request, env);
  if (url.pathname === "/api/admin/run-seat" && (request.method === "POST" || request.method === "DELETE")) return adminRunSeat(request, env, request.method);
  if (url.pathname === "/api/admin/run-card-name" && request.method === "POST") return adminRunCardName(request, env);
  if (url.pathname === "/api/admin/played-times" && request.method === "POST") return correctPlayedTimes(request, env);
  // a profile id or a game UID (resolveProfileId)
  const historyMatch = url.pathname.match(/^\/api\/profiles\/([A-Za-z0-9]{8,24}|\d{1,24})\/history$/u);
  if (historyMatch && request.method === "GET") return publicBattleHistory(request, env, historyMatch[1]);
  if (url.pathname === "/api/sitemap/profiles.xml" && request.method === "GET") return profilesSitemap(env);
  if (url.pathname === "/api/sitemap/aniimo.xml" && request.method === "GET") return aniimoLinks.sitemap(request, env);
  const menuTrustMatch = url.pathname.match(/^\/api\/admin\/menu-trust\/([A-Za-z0-9]{8,24}|\d{1,24})$/u);
  if (menuTrustMatch && ["GET", "PUT", "DELETE"].includes(request.method)) return menuTrust(request, env, menuTrustMatch[1]);
  const heldAccountMatch = url.pathname.match(/^\/api\/admin\/held-account\/([A-Za-z0-9]{8,24}|\d{1,24})$/u);
  if (heldAccountMatch && ["GET", "PUT", "DELETE"].includes(request.method)) return heldAccountMark(request, env, heldAccountMatch[1]);
  const publicProfileMatch = url.pathname.match(/^\/api\/profiles\/([A-Za-z0-9]{8,24}|\d{1,24})$/u);
  if (publicProfileMatch && request.method === "GET") return publicProfile(request, env, publicProfileMatch[1]);
  if (url.pathname === "/api/account" && request.method === "DELETE") return deleteOwnAccount(request, env);
  if (url.pathname === "/api/admin/developers" && request.method === "GET") {
    return listDeveloperAccounts(request, env);
  }
  const developerRoleMatch = url.pathname.match(/^\/api\/admin\/developers\/(\d{15,22})$/u);
  if (developerRoleMatch && request.method === "PUT") {
    return updateDeveloperRole(request, env, developerRoleMatch[1], true);
  }
  if (developerRoleMatch && request.method === "DELETE") {
    return updateDeveloperRole(request, env, developerRoleMatch[1], false);
  }
  if (url.pathname === "/api/leaderboard/status" && request.method === "GET") return leaderboardStatus(request, env);
  if (url.pathname === "/api/leaderboard/menu-scores" && request.method === "GET") return menuScoresAllowed(request, env);
  if (url.pathname === "/api/leaderboard/entries" && request.method === "GET") return reusedBriefly(await leaderboardEntries(request, env), url);
  if (url.pathname === "/api/leaderboard/interlink" && request.method === "GET") return reusedBriefly(await interlinkBoards(request, env), url);
  if (url.pathname === "/api/leaderboard/interlink/aniimo" && request.method === "GET") return reusedBriefly(await interlinkAniimoBoard(request, env), url);
  if (url.pathname === "/api/leaderboard/eggheist/aniimo" && request.method === "GET") return reusedBriefly(await eggAniimoBoard(request, env), url);
  if (url.pathname === "/api/leaderboard/interlink/points" && request.method === "GET") return reusedBriefly(await interlinkPointsBoard(request, env), url);
  if (url.pathname === "/api/leaderboard/interlink/teams" && request.method === "GET") return await interlinkTeamsBoard(request, env);
  if (url.pathname === "/api/links" && request.method === "POST") return placementLinks.create(request, env);
  const glyphPackMatch = url.pathname.match(/^\/api\/admin\/card-glyphs\/([0-9a-f]{4})$/u);
  if (glyphPackMatch && request.method === "PUT") return putGlyphPack(request, env, glyphPackMatch[1]);
  const placementCard = url.pathname.match(PLACEMENT_CARD_PATH);
  if (placementCard && (request.method === "GET" || request.method === "HEAD")) return placementLinks.cardImage(request, env, placementCard[1]);
  // Aniimo links' cards, and map pin links (src/aniimo-links.js, src/map-links.js)
  const aniimoCard = url.pathname.match(ANIIMO_CARD_PATH);
  if (aniimoCard && (request.method === "GET" || request.method === "HEAD")) return aniimoLinks.cardImage(request, env, aniimoCard[1]);
  if (url.pathname === "/api/map-links" && request.method === "POST") return mapLinks.create(request, env);
  if (url.pathname === "/api/outings" && request.method === "POST") return outings.submit(request, env);
  if (url.pathname === "/api/outings.json" && request.method === "GET") return outings.feed(request, env, "json");
  if (url.pathname === "/api/outings.csv" && request.method === "GET") return outings.feed(request, env, "csv");
  if (url.pathname === "/api/admin/outings" && request.method === "GET") return outings.list(request, env);
  if (url.pathname === "/api/admin/outings/identify" && request.method === "POST") return outings.renameAll(request, env);
  const outingPicture = request.method === "GET" ? url.pathname.match(OUTINGS_PICTURE_PATH) : null;
  if (outingPicture) return outings.picture(request, env, outingPicture[1]);
  const mapLinkMatch = url.pathname.match(MAP_LINK_API_PATH);
  if (mapLinkMatch && (request.method === "GET" || request.method === "HEAD")) {
    return mapLinkMatch[2] ? mapLinks.cardImage(request, env, mapLinkMatch[1]) : mapLinks.read(request, env, mapLinkMatch[1]);
  }
  const simArtPut = url.pathname.match(SIM_ART_PUT_PATH);
  if (simArtPut && request.method === "PUT") return putSimArt(request, env, simArtPut[1], simArtPut[2]);
  const simArtGet = url.pathname.match(SIM_ART_GET_PATH);
  if (simArtGet && (request.method === "GET" || request.method === "HEAD")) return getSimArt(request, env, simArtGet[1], simArtGet[2], simArtGet[3]);
  if (url.pathname === "/api/aniimo/icons" && request.method === "GET") return reusedBriefly(await aniimoIcons(env), url);
  const mapBaseMatch = url.pathname.match(/^\/api\/admin\/map-card-bases\/([a-z0-9-]{1,80})$/u);
  if (mapBaseMatch && request.method === "PUT") return putMapCardBase(request, env, mapBaseMatch[1]);
  if (url.pathname === "/api/leaderboard/interlink/cycles" && request.method === "POST") return uploadInterlinkCycles(request, env);
  if (url.pathname === "/api/leaderboard/facets" && request.method === "GET") return reusedBriefly(await leaderboardFacets(request, env), url);
  if (url.pathname === "/api/leaderboard/submissions" && request.method === "POST") return submitLeaderboardRecord(request, env);
  if (url.pathname === "/api/leaderboard/submissions/breaks" && request.method === "POST") return saveRunBreaks(request, env);
  if (url.pathname === "/api/leaderboard/submissions/clips" && request.method === "POST") return saveRunClip(request, env);
  if (url.pathname === "/api/leaderboard/tokens" && request.method === "GET") return listLeaderboardTokens(request, env);
  if (url.pathname === "/api/leaderboard/tokens" && request.method === "POST") return createLeaderboardToken(request, env);
  const leaderboardTokenMatch = url.pathname.match(/^\/api\/leaderboard\/tokens\/([^/]+)$/u);
  if (leaderboardTokenMatch && request.method === "DELETE") return revokeLeaderboardToken(request, env, leaderboardTokenMatch[1]);
  const submissionMatch = url.pathname.match(/^\/api\/leaderboard\/submissions\/([A-Za-z0-9_-]{8,40})(\/evidence)?$/u);
  if (submissionMatch && !submissionMatch[2] && request.method === "PATCH") return moderateSubmission(request, env, submissionMatch[1]);
  if (submissionMatch && !submissionMatch[2] && request.method === "DELETE") return deleteSubmission(request, env, submissionMatch[1]);
  if (submissionMatch && submissionMatch[2] && request.method === "GET") return submissionEvidence(request, env, submissionMatch[1]);
  const leadsMatch = url.pathname.match(/^\/api\/leaderboard\/submissions\/([A-Za-z0-9_-]{8,40})\/leads$/u);
  if (leadsMatch && request.method === "POST") return saveRunLeads(request, env, leadsMatch[1]);
  const simFormsMatch = url.pathname.match(/^\/api\/leaderboard\/submissions\/([A-Za-z0-9_-]{8,40})\/sim-forms$/u);
  if (simFormsMatch && request.method === "POST") return saveSimForms(request, env, simFormsMatch[1]);
  if (url.pathname === "/api/admin/lead-reads" && request.method === "GET") return pendingLeadReads(request, env);
  if (url.pathname === "/api/leaderboard/characters" && request.method === "GET") return listCharacters(request, env);
  if (url.pathname === "/api/leaderboard/characters" && request.method === "POST") return linkCharacter(request, env);
  if (url.pathname === "/api/leaderboard/characters/disputes" && request.method === "POST") return disputeCharacter(request, env);
  if (url.pathname === "/api/leaderboard/characters/stats" && request.method === "POST") return saveCharacterStats(request, env);
  if (url.pathname === "/api/leaderboard/characters/presence" && request.method === "POST") return saveCharacterPresence(request, env);
  if (url.pathname === "/api/leaderboard/characters/sightings" && request.method === "POST") return saveSightings(request, env);
  if (url.pathname === "/api/leaderboard/characters/sim-teams" && request.method === "POST") return saveSimTeams(request, env);
  if (url.pathname === "/api/leaderboard/characters/sim-teams" && request.method === "GET") return ownSimTeams(request, env);
  if (url.pathname === "/api/leaderboard/characters/battle-parties" && request.method === "POST") return saveBattleParties(request, env);
  if (url.pathname === "/api/leaderboard/characters/battle-parties" && request.method === "GET") return ownBattleParties(request, env);
  if (url.pathname === "/api/leaderboard/characters/aniimo" && request.method === "POST") return saveOwnAniimo(request, env);
  if (url.pathname === "/api/leaderboard/characters/aniimo" && request.method === "GET") return readOwnAniimo(request, env);
  if (url.pathname === "/api/leaderboard/characters/run-teams" && request.method === "GET") return ownRunTeams(request, env);
  if (url.pathname === "/api/leaderboard/characters/runs" && request.method === "GET") return ownRuns(request, env);
  if (url.pathname === "/api/account/preferences" && ["GET", "POST", "PUT"].includes(request.method)) return accountPreferences(request, env);
  if (url.pathname === "/api/admin/character-disputes" && request.method === "GET") return listCharacterDisputes(request, env);
  const transferMatch = url.pathname.match(/^\/api\/admin\/character-disputes\/(\d{1,12})\/transfer$/u);
  if (transferMatch && request.method === "GET") return transferPreview(request, env, transferMatch[1]);
  const disputeMatch = url.pathname.match(/^\/api\/admin\/character-disputes\/(\d{1,12})(\/proof)?$/u);
  if (disputeMatch && disputeMatch[2] && request.method === "GET") return characterProofImage(request, env, "dispute", disputeMatch[1]);
  if (disputeMatch && !disputeMatch[2] && request.method === "PATCH") return resolveCharacterDispute(request, env, disputeMatch[1]);
  const holderProofMatch = url.pathname.match(/^\/api\/admin\/characters\/(\d{1,24})\/proof$/u);
  if (holderProofMatch && request.method === "GET") return characterProofImage(request, env, "holder", holderProofMatch[1]);
  const characterMatch = url.pathname.match(/^\/api\/leaderboard\/characters\/(\d{1,24})$/u);
  if (characterMatch && request.method === "DELETE") return unlinkCharacter(request, env, characterMatch[1]);
  const characterAdminMatch = url.pathname.match(/^\/api\/admin\/characters\/(\d{1,24})$/u);
  if (characterAdminMatch && request.method === "PUT") return reassignCharacter(request, env, characterAdminMatch[1]);
  if (url.pathname === "/api/profile/photos" && request.method === "POST") return uploadProfilePhoto(request, env);
  if (url.pathname === "/api/profile/photos" && request.method === "GET") return listOwnPhotos(request, env);
  const ownPhotoMatch = url.pathname.match(/^\/api\/profile\/photos\/([A-Za-z0-9_-]{8,40})$/u);
  if (ownPhotoMatch && request.method === "DELETE") return deleteProfilePhoto(request, env, ownPhotoMatch[1]);
  const photoMatch = url.pathname.match(/^\/api\/photos\/([A-Za-z0-9_-]{8,40})$/u);
  if (photoMatch && (request.method === "GET" || request.method === "HEAD")) return profilePhotoImage(request, env, photoMatch[1]);
  if (url.pathname === "/api/logs/reports" && request.method === "POST") return submitLogReport(request, env);
  if (url.pathname === "/api/logs/beta" && request.method === "POST") return submitBetaReport(request, env);
  if (url.pathname === "/api/beta/tests" && request.method === "GET") return listBetaTests(request, env);
  if (url.pathname === "/api/beta/tests" && request.method === "POST") return upsertBetaTests(request, env);
  const betaRetireMatch = url.pathname.match(/^\/api\/beta\/tests\/([A-Za-z0-9][A-Za-z0-9._-]{0,63})\/retire$/u);
  if (betaRetireMatch && request.method === "POST") return retireBetaTest(request, env, betaRetireMatch[1]);
  if (url.pathname === "/api/beta/formula-checks" && request.method === "GET") return listFormulaChecks(request, env);
  const formulaCheckMatch = url.pathname.match(/^\/api\/beta\/formula-checks\/([A-Za-z0-9][A-Za-z0-9._:-]{0,95})(\/settle)?$/u);
  if (formulaCheckMatch && request.method === "POST") {
    return formulaCheckMatch[2] ? settleFormulaCheck(request, env, formulaCheckMatch[1]) : answerFormulaCheck(request, env, formulaCheckMatch[1]);
  }
  if (url.pathname === "/api/admin/log-reports" && request.method === "GET") return listLogReports(request, env);
  if (url.pathname === "/api/discord/interactions" && request.method === "POST") {
    return reviewInteraction(request, env, { decide: (id, decision, record) => decideOnDiscord(env, id, decision, record), sync: () => syncReviews(env, RUN_PLAYER_NAME),
      isOwner: (id) => ownerAccountAllowed(id, env) });
  }
  // what people think of the mock-ups, in our bot's own threads on Discord (src/feedback-threads.js)
  if (url.pathname === "/api/admin/feedback/discord" || /^\/api\/admin\/feedback\/discord\/(?:threads|replies)$/u.test(url.pathname)) {
    return feedbackThreads(request, env, { json, readJsonBody, discord, config: reviewConfig(env), allowed: (asked) => logReportReader(asked, env),
      assets: env.ASSETS, wait: (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }) });
  }
  if (url.pathname === "/api/admin/run-checks" && request.method === "GET") return listRunChecks(request, env);
  if (url.pathname === "/api/admin/pictures/read" && request.method === "POST") return readPicturesNow(request, env);
  if (url.pathname === "/api/admin/run-checks/drain" && request.method === "POST") return drainRunChecksNow(request, env);
  if (url.pathname === "/api/admin/run-checks/staff" && request.method === "GET") return staffRunChecks(request, env);
  if (url.pathname === "/api/admin/run-checks/recheck" && request.method === "POST") return recheckRunChecks(request, env);
  if (url.pathname === "/api/admin/run-checks/limits" && request.method === "POST") return previewRunCheckLimits(request, env);
  const runReadMatch = url.pathname.match(/^\/api\/admin\/run-checks\/([A-Za-z0-9_-]{8,40})\/read$/u);
  if (runReadMatch && request.method === "POST") return readRunCheckNow(request, env, runReadMatch[1]);
  const runCheckMatch = url.pathname.match(/^\/api\/admin\/run-checks\/([A-Za-z0-9_-]{8,40})$/u);
  if (runCheckMatch && request.method === "POST") return reviewRunCheck(request, env, runCheckMatch[1]);
  if (url.pathname === "/api/admin/log-reports" && request.method === "DELETE") return clearLogReports(request, env, null);
  const logReportNotesMatch = url.pathname.match(/^\/api\/admin\/log-reports\/([A-Za-z0-9_-]{8,40})\/notes$/u);
  if (logReportNotesMatch && request.method === "POST") return addLogReportNote(request, env, logReportNotesMatch[1]);
  const logReportShotMatch = url.pathname.match(/^\/api\/admin\/log-reports\/([A-Za-z0-9_-]{8,40})\/screenshots\/([1-5])$/u);
  if (logReportShotMatch && request.method === "GET") return logReportScreenshot(request, env, logReportShotMatch[1], Number(logReportShotMatch[2]));
  const logReportMatch = url.pathname.match(/^\/api\/admin\/log-reports\/([A-Za-z0-9_-]{8,40})$/u);
  if (logReportMatch && request.method === "GET") return logReportZip(request, env, logReportMatch[1]);
  if (logReportMatch && request.method === "DELETE") return clearLogReports(request, env, logReportMatch[1]);
  // comments on runs and their notifications (src/comments.js)
  if (commentsPath(url.pathname)) {
    return commentsApi(request, env, {
      currentAccount, json, readJsonBody, browserWriteAllowed,
      roleOf: async (discordId, scopedEnv) => (await accountRoleFields(discordId, scopedEnv)).role,
      simTrialName: (trial, difficulty, cycle) => simStageName(trial, difficulty, cycle),
      interlinkBossNames: async (scopedEnv) => {
        const list = await interlinkCycles(scopedEnv);
        return (bossId, name, cycle) => interlinkBossName(list, bossId, name, cycle);
      },
    });
  }
  if (url.pathname === "/api/v1/shares" && request.method === "POST") return createMapShare(request, env);
  const shareMatch = url.pathname.match(/^\/api\/v1\/shares\/([^/]+)$/u);
  if (shareMatch && request.method === "GET") return getMapShare(shareMatch[1], env);
  return json({ error: "Not found" }, 404);
}

// PUT /api/admin/card-glyphs/<block>: an administrator stores one of the cards' letter packs (scripts/
// build-card-script-packs.mjs, tools/upload-card-glyphs.mjs) in R2. The body is the pack as built; it must read back as
// one, for that block, and be under 512 KB. Same permission as the other administrators' routes (logs.read).
const GLYPH_PACK_MAX_BYTES = 512 * 1024;
async function putGlyphPack(request, env, block) {
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await leaderboardAccount(request, env);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  if (!GLYPH_PACK_BLOCK.test(block)) return json({ error: "A pack is named by its first code point: 4 hex digits ending in 00." }, 400);
  if (Number(request.headers.get("content-length") || 0) > GLYPH_PACK_MAX_BYTES) return json({ error: "A pack is at most 512 KB." }, 413);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length || bytes.length > GLYPH_PACK_MAX_BYTES) return json({ error: "A pack is at most 512 KB." }, 413);
  const letters = await readGlyphPack(block, bytes).catch(() => null);
  if (!letters?.size) return json({ error: "That isn't a letter pack." }, 400);
  if (!env.EVIDENCE) return json({ error: "Storage is unavailable." }, 503);
  await env.EVIDENCE.put(glyphPackKey(block), bytes, { httpMetadata: { contentType: "application/octet-stream" } });
  return json({ ok: true, block, letters: letters.size, bytes: bytes.length });
}

// PUT /api/admin/map-card-bases/<map id>: an administrator stores one map's picture for the map link cards
// (scripts/build-map-card-bases.mjs, tools/upload-map-card-bases.mjs) in R2. It must be a palette PNG that fits the
// card's map room at the card's scale, for a map the site has, under 512 KB. Same permission as the letter packs.
const MAP_BASE_MAX_BYTES = 512 * 1024;
const mapCardBaseKey = (mapId) => `map-card-bases/${CONTENT_RELEASE}/${mapId}.png`;
async function putMapCardBase(request, env, mapId) {
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await leaderboardAccount(request, env);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  if (Number(request.headers.get("content-length") || 0) > MAP_BASE_MAX_BYTES) return json({ error: "A map picture is at most 512 KB." }, 413);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length || bytes.length > MAP_BASE_MAX_BYTES) return json({ error: "A map picture is at most 512 KB." }, 413);
  const picture = await decodePng(bytes).catch(() => null);
  if (!picture?.indices || picture.width * MAP_BASE_SCALE > MAP_CARD_BOX.width || picture.height * MAP_BASE_SCALE > MAP_CARD_BOX.height) {
    return json({ error: `A map picture is a palette PNG of at most ${Math.floor(MAP_CARD_BOX.width / MAP_BASE_SCALE)}x${Math.floor(MAP_CARD_BOX.height / MAP_BASE_SCALE)}.` }, 400);
  }
  const maps = await siteMaps(env);
  if (!maps?.has(mapId)) return json({ error: "That map isn't on the site." }, 400);
  if (!env.EVIDENCE) return json({ error: "Storage is unavailable." }, 503);
  await env.EVIDENCE.put(mapCardBaseKey(mapId), bytes, { httpMetadata: { contentType: "image/png" } });
  mapBasesOf(env).delete(mapId);
  return json({ ok: true, map: mapId, width: picture.width, height: picture.height, part: picture.part, bytes: bytes.length });
}

// The Holo-Battle Sim board's art (the owner, 2 Dec), made from the game's files on a developer's PC (a local export
// script, never in a repository) and stored in R2 under the content release, like the map bases:
//   boss/boss-<n>.webp      the difficulty screen's boss posters      backdrop/bg-<n>.webp   the trials' scenery
//   card/<key>.webp         each Aniimo's card portrait (the Victory screen's art, for the top three's MVPs)
//   head/<key>.webp         each form's head icon (the team column, by the card's form key)
//   index/cards.json        Aniimo name -> card key       index/trial-art.json   season -> element -> each difficulty's
//                           name, level, poster and backdrop (the game's rogue_difficulty_data)
// PUT /api/admin/sim-art/<kind>/<name> (tools/upload-sim-art.mjs; the map bases' permission), GET /api/sim-art/...
const SIM_ART_PUT_PATH = /^\/api\/admin\/sim-art\/(boss|backdrop|card|head|index)\/([A-Za-z0-9_-]{1,40})$/u;
const SIM_ART_GET_PATH = /^\/api\/sim-art\/(boss|backdrop|card|head|index)\/([A-Za-z0-9_-]{1,40})\.(webp|json)$/u;
const SIM_ART_MAX_BYTES = 400 * 1024;
const SIM_ART_INDEXES = new Set(["cards", "trial-art"]);
const simArtKey = (kind, name) => `sim-art/${CONTENT_RELEASE}/${kind}/${name}.${kind === "index" ? "json" : "webp"}`;
async function putSimArt(request, env, kind, name) {
  if (!bearerToken(request) && !browserWriteAllowed(request, env)) return json({ error: "Cross-origin request denied." }, 403);
  const account = await leaderboardAccount(request, env);
  if (!can(account, "logs.read")) return json({ error: "Access denied." }, 403);
  if (kind === "index" && !SIM_ART_INDEXES.has(name)) return json({ error: "Unknown index." }, 400);
  if (Number(request.headers.get("content-length") || 0) > SIM_ART_MAX_BYTES) return json({ error: "A picture is at most 400 KB." }, 413);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length || bytes.length > SIM_ART_MAX_BYTES) return json({ error: "A picture is at most 400 KB." }, 413);
  if (kind === "index") {
    let value = null;
    try { value = JSON.parse(new TextDecoder().decode(bytes)); } catch { value = null; }
    if (!value || typeof value !== "object" || Array.isArray(value)) return json({ error: "An index is a JSON object." }, 400);
  } else {
    // a WebP: "RIFF" .... "WEBP"
    const tag = (from, to) => String.fromCharCode(...bytes.slice(from, to));
    if (bytes.length < 16 || tag(0, 4) !== "RIFF" || tag(8, 12) !== "WEBP") return json({ error: "A picture is a WebP." }, 400);
  }
  if (!env.EVIDENCE) return json({ error: "Storage is unavailable." }, 503);
  await env.EVIDENCE.put(simArtKey(kind, name), bytes, { httpMetadata: { contentType: kind === "index" ? "application/json" : "image/webp" } });
  return json({ ok: true, kind, name, bytes: bytes.length });
}
async function getSimArt(request, env, kind, name, ext) {
  if ((kind === "index") !== (ext === "json") || (kind === "index" && !SIM_ART_INDEXES.has(name))) return json({ error: "Not found." }, 404);
  const object = env.EVIDENCE ? await env.EVIDENCE.get(simArtKey(kind, name)) : null;
  if (!object) return json({ error: "Not found." }, 404);
  const headers = securityHeaders(new Headers());
  headers.set("content-type", ext === "json" ? "application/json; charset=utf-8" : "image/webp");
  headers.set("cache-control", "public, max-age=86400");                  // a new content release changes the key
  headers.set("access-control-allow-origin", "*");
  return new Response(request.method === "HEAD" ? null : object.body, { headers });
}
// Every Aniimo's head icon by name (the Aniilog's, the basic form's first), for boards that only have names
// icons: each Aniimo's (its basic form's) head icon by name; forms: each form's by its Aniilog id (1067301), so a board
// can draw a form the Sim art doesn't have yet (a new Aniimo before anyone exports it) with its own icon.
async function aniimoIcons(env) {
  const index = await aniimoIndexOf(env);
  const icons = {};
  const forms = {};
  for (const form of index?.forms || []) {
    if (form.name && form.icon && (!icons[form.name] || form.basic)) icons[form.name] = form.icon;
    if (form.id && form.icon) forms[form.id] = form.icon;
  }
  return json({ icons, forms });
}

// A file of the content release, as its public route serves it (with the older release's files behind it)
async function releaseFile(env, relative) {
  const response = await getReleaseContent(new Request(`https://content.invalid${CONTENT_PATH_PREFIX}${relative}`), env);
  return response.ok ? response : null;
}

// A content file's version: its R2 etag (the release's copy, else the older release's behind it), "" when storage can't
// say. The indexes kept from those files are keyed by it, so new data uploaded under the same content release (a game
// update's Aniimo, 13 Dec 2026: the Season 2 Aniimo were on no per-Aniimo board) makes new ones. Asked at most every
// 5 minutes an isolate.
const RELEASE_FILE_RECHECK_MS = 5 * 60 * 1000;
const releaseFileTags = new WeakMap();                   // content binding -> Map(relative path -> { at, tag })
async function releaseFileTag(env, relative) {
  if (typeof env.CONTENT?.head !== "function") return "";
  if (!releaseFileTags.has(env.CONTENT)) releaseFileTags.set(env.CONTENT, new Map());
  const tags = releaseFileTags.get(env.CONTENT);
  const held = tags.get(relative);
  if (held && Date.now() - held.at < RELEASE_FILE_RECHECK_MS) return held.tag;
  let tag = held?.tag ?? "";
  try {
    const object = await env.CONTENT.head(`releases/${CONTENT_RELEASE}/${relative}`)
      || await env.CONTENT.head(`releases/${ASSET_FALLBACK_RELEASE}/${relative}`);
    tag = String(object?.etag || object?.httpEtag || "").replace(/[^A-Za-z0-9-]/gu, "").slice(0, 48);
  } catch (error) {
    console.error("Could not read a content file's version", error);
  }
  tags.set(relative, { at: Date.now(), tag });
  return tag;
}
// What an isolate makes from a content file (make: a promise of it, null when it couldn't), kept while the file's
// version stays the same: cache maps the content binding to { tag, value }.
async function keptForFileVersion(cache, env, relative, make) {
  const tag = await releaseFileTag(env, relative);
  const held = cache.get(env.CONTENT);
  if (held && held.tag === tag) return held.value;
  const next = { tag };
  next.value = Promise.resolve().then(make)
    .catch((error) => { console.error(`Could not read ${relative}`, error); return null; })
    .then((value) => { if (value == null && cache.get(env.CONTENT) === next) cache.delete(env.CONTENT); return value; });
  cache.set(env.CONTENT, next);
  return next.value;
}

// Aniimo links (src/aniimo-links.js). Their index is made from aniilog_data.json once a version of that file and kept
// in R2, so only the first look after new data reads that 3 MB file; the isolate keeps it after that.
const aniimoIndexKey = (tag) => `link-index/aniimo-v${ANIIMO_INDEX_VERSION}-${CONTENT_RELEASE}${tag ? `-${tag}` : ""}.json`;
const aniimoIndexes = new WeakMap();                     // content binding -> { tag, index: a promise }, per isolate
async function aniimoIndexOf(env) {
  if (!env.CONTENT) return null;
  const tag = await releaseFileTag(env, "data/aniilog_data.json");
  let held = aniimoIndexes.get(env.CONTENT);
  if (!held || held.tag !== tag) {
    const ANIIMO_INDEX_KEY = aniimoIndexKey(tag);
    held = { tag };
    held.index = (async () => {
      const kept = env.EVIDENCE ? await env.EVIDENCE.get(ANIIMO_INDEX_KEY) : null;
      if (kept) return JSON.parse(await new Response(kept.body).text());
      const data = await (await releaseFile(env, "data/aniilog_data.json"))?.json();
      if (!data) return null;
      const index = aniimoLinkIndex(data, CONTENT_RELEASE);
      if (env.EVIDENCE && index.forms.length) {
        const put = env.EVIDENCE.put(ANIIMO_INDEX_KEY, JSON.stringify(index), { httpMetadata: { contentType: "application/json" } });
        if (env.waitUntil) env.waitUntil(put.catch((error) => console.error("Could not keep the Aniimo link index", error)));
        else await put;
      }
      return index;
    })().catch((error) => { console.error("Could not read the Aniimo link index", error); return null; })
      .then((index) => { if (!index?.forms?.length && aniimoIndexes.get(env.CONTENT) === held) aniimoIndexes.delete(env.CONTENT); return index; });
    aniimoIndexes.set(env.CONTENT, held);
  }
  return held.index;
}
// Link cards in the reader's language (src/link-language.js): the cards' words from the site's own catalogues
// (public/i18n/<language>/<area>.json, read through the Pages assets), the game's names from its text for the content
// release (linkGameText). Both kept in the isolate.
const linkCatalogues = new WeakMap();                    // assets binding -> Map("<language>/<area>" -> a promise)
function linkCatalogue(env, language, area) {
  if (!env.ASSETS || !Object.hasOwn(LINK_LANGUAGES, language) || !/^[a-z]+$/u.test(area)) return Promise.resolve(null);
  if (!linkCatalogues.has(env.ASSETS)) linkCatalogues.set(env.ASSETS, new Map());
  const kept = linkCatalogues.get(env.ASSETS);
  const key = `${language}/${area}`;
  if (!kept.has(key)) {
    kept.set(key, (async () => {
      const response = await env.ASSETS.fetch(new Request(`https://assets.invalid/i18n/${key}.json`));
      const value = response.ok ? await response.json() : null;
      return value && typeof value === "object" && !Array.isArray(value) ? value : null;
    })().catch((error) => { console.error("Could not read a link card catalogue", error); return null; })
      .then((value) => { if (!value) kept.delete(key); return value; }));
  }
  return kept.get(key);
}
// The game's names for the link cards in one language: cut from the release's data/i18n/<language>.json (about 20 MB)
// once a release and kept in R2 as a small index (gameTextIndex), so only the first card in a language after a new
// release reads that file. Wanted: what the cards name (Aniimo, their forms, elements, roles and words; maps and
// worlds; the names catalogue's English; the modes).
const LINK_GAME_TEXT_VERSION = 1;
const LINK_GAME_WORDS = Object.freeze(["Holo-Battle Interlink", "Holo-Battle Sim", "Aniilog", "Normal", "Hard", "Nightmare", "Chaos"]);
// Kept per version of the language's text and of the Aniilog data (whose names it cuts out): new either, a new cut.
const linkGameTexts = new WeakMap();                    // content binding -> Map(language -> { tag, text: a promise })
async function linkGameText(env, language) {
  if (!env.CONTENT || language === "en" || !Object.hasOwn(LINK_LANGUAGES, language)) return null;
  if (!linkGameTexts.has(env.CONTENT)) linkGameTexts.set(env.CONTENT, new Map());
  const kept = linkGameTexts.get(env.CONTENT);
  const tags = (await Promise.all([releaseFileTag(env, `data/i18n/${language}.json`), releaseFileTag(env, "data/aniilog_data.json")]))
    .filter(Boolean);
  const tag = tags.join("-");
  if (kept.get(language)?.tag !== tag) {
    const key = `link-index/game-text-v${LINK_GAME_TEXT_VERSION}-${CONTENT_RELEASE}-${language}${tag ? `-${tag}` : ""}.json`;
    const held = { tag };
    held.text = (async () => {
      const stored = env.EVIDENCE ? await env.EVIDENCE.get(key) : null;
      if (stored) return JSON.parse(await new Response(stored.body).text());
      const file = await releaseFile(env, `data/i18n/${language}.json`);
      if (!file) return null;
      const [index, maps, names] = await Promise.all([aniimoIndexOf(env), siteMaps(env), linkCatalogue(env, "en", "names")]);
      const wanted = new Set([...LINK_GAME_WORDS, ...Object.values(names || {})]);
      for (const form of index?.forms || []) {
        for (const text of [form.name, form.form, form.role, form.world, form.description, ...form.elements.map((element) => element.label)]) if (text) wanted.add(text);
      }
      for (const map of maps?.values() || []) { wanted.add(map.label); if (map.world) wanted.add(map.world); }
      const text = gameTextIndex(new Uint8Array(await file.arrayBuffer()), wanted);
      if (env.EVIDENCE && Object.keys(text).length) {
        const put = env.EVIDENCE.put(key, JSON.stringify(text), { httpMetadata: { contentType: "application/json" } });
        if (env.waitUntil) env.waitUntil(put.catch((error) => console.error("Could not keep a link card text index", error)));
        else await put;
      }
      return text;
    })().catch((error) => { console.error("Could not read the game's text for link cards", error); return null; })
      .then((text) => { if (!text && kept.get(language) === held) kept.delete(language); return text; });
    kept.set(language, held);
  }
  return kept.get(language).text;
}
const linkTexts = createLinkTexts({ loadCatalogue: linkCatalogue, loadGameText: linkGameText });
// the cards' letter packs, shared by every kind of link card
const cardLetters = createCardLetters({ blocksFor: (texts, font) => packBlocksFor(texts, CARD_FONTS, font),
  outside: (texts, font) => lettersOutside(texts, CARD_FONTS, font), prepare: cardText });
const cardLetterSet = (extra = null, allFonts = false) => ({ atlas: CARD_ATLAS, atlasBytes: CARD_ATLAS_BYTES, fonts: CARD_FONTS, extra, allFonts });

const aniimoLinks = createAniimoLinks({
  json, siteOrigin: configuredPublicSiteOrigin, loadIndex: aniimoIndexOf, page: linkPage, isCrawler: isLinkCrawler, texts: linkTexts, cardLetters,
  linkOrigin: linkOriginOf, pngResponse: cardPngResponse, escapeHtml: escapeLinkHtml,
  // the search page's picture: the release's own icon, from this host's content route
  artUrl: (request, env, icon) => `${new URL(request.url).origin}${CONTENT_PATH_PREFIX}${icon}`,
  loadArt: async (env, icon) => {
    try {
      const file = await releaseFile(env, icon);
      return file ? await decodePng(new Uint8Array(await file.arrayBuffer())) : null;
    } catch (error) {
      console.error("Could not read an Aniimo's art", error);
      return null;
    }
  },
  drawCard: (card, art, extra, allFonts) => drawAniimoCard(card, cardLetterSet(extra, allFonts), art),
});

// Map pin links (src/map-links.js): the site's maps (map_site_data.json: name, world, shape), kept in the isolate, and
// each map's card picture from R2 (putMapCardBase)
const siteMapLists = new WeakMap();                      // content binding -> { tag, value: the maps }, per isolate
async function siteMaps(env) {
  if (!env.CONTENT) return null;
  return keptForFileVersion(siteMapLists, env, "data/map_site_data.json", async () => {
    const data = await (await releaseFile(env, "data/map_site_data.json"))?.json();
    if (!Array.isArray(data?.maps)) return null;
    return new Map(data.maps.filter((map) => typeof map?.id === "string").map((map) => [map.id, {
      label: String(map.label || map.id).slice(0, 120), world: String(map.world_label || "").slice(0, 60),
      aspect: Number(map.width) > 0 && Number(map.height) > 0 ? Number(map.width) / Number(map.height) : 0,
    }]));
  });
}
const mapBaseSets = new WeakMap();                       // storage binding -> Map(map id -> decoded picture), per isolate
const mapBasesOf = (env) => {
  if (!mapBaseSets.has(env.EVIDENCE)) mapBaseSets.set(env.EVIDENCE, new Map());
  return mapBaseSets.get(env.EVIDENCE);
};
async function mapCardBase(env, mapId, presenceOnly) {
  if (!env.EVIDENCE || !/^[a-z0-9-]{1,80}$/u.test(String(mapId))) return null;
  const mapBases = mapBasesOf(env);
  if (mapBases.has(mapId)) return mapBases.get(mapId);
  if (presenceOnly && typeof env.EVIDENCE.head === "function") return env.EVIDENCE.head(mapCardBaseKey(mapId));
  const object = await env.EVIDENCE.get(mapCardBaseKey(mapId));
  const picture = object ? await decodePng(new Uint8Array(await new Response(object.body).arrayBuffer())).catch(() => null) : null;
  if (!picture?.indices) return null;
  picture.etag = object.etag;
  mapBases.set(mapId, picture);
  return picture;
}
const mapLinks = createMapLinks({
  json, browserWriteAllowed, readJsonBody, validSelection: validShareSelection, siteOrigin: configuredPublicSiteOrigin,
  loadMaps: siteMaps, loadBase: mapCardBase, page: linkPage, isCrawler: isLinkCrawler, linkOrigin: linkOriginOf,
  pngResponse: cardPngResponse, escapeHtml: escapeLinkHtml, texts: linkTexts, cardLetters,
  drawCard: (card, base, extra, allFonts) => drawMapCard(card, cardLetterSet(extra, allFonts), base),
});

// Aniimo Outings (src/outings.js): the aLogs plug-in's Trip Rewards screens, kept for drop charts
const outings = createOutings({ json, leaderboardAccount, can, sha256, randomToken });

// Placement links (src/placement-links.js): the boards' own ranking, read as the boards page reads it
const placementLinks = createPlacementLinks({
  boardData: (env, params) => interlinkBoards(new Request(`https://placement.invalid/api/leaderboard/interlink?${params}`), env, true),
  copyGroupSql: COPY_GROUP, json, browserWriteAllowed, readJsonBody, siteOrigin: configuredPublicSiteOrigin,
  drawCard: (card, extra, allFonts) => drawPlacementCard(card, cardLetterSet(extra, allFonts)),
  cardLetters, texts: linkTexts,
  // a Sim run's board as the boards page lists it (fastest Victory first, a row per player), read until the run is found
  simBoard: async (env, run) => {
    const params = new URLSearchParams({ kind: "sim_run", trial: String(run.trial), sort: "clear_time_s", order: "asc", limit: "200" });
    if (run.cycle != null) params.set("cycle", String(run.cycle));
    if (run.difficulty) params.set("difficulty", String(run.difficulty));
    const entries = [];
    for (let offset = 0; offset < 1000; offset += 200) {
      params.set("offset", String(offset));
      const page = await (await leaderboardEntries(new Request(`https://placement.invalid/api/leaderboard/entries?${params}`), env)).json();
      entries.push(...(page.entries || []));
      if (entries.some((entry) => entry.submissionId === run.id) || (page.entries || []).length < 200) break;
    }
    return { entries };
  },
  // the run's players as its viewer lists them; null when the copy has no Party read (then the board row's players)
  runPlayers: async (env, submissionId) => {
    const row = await env.DB.prepare("SELECT extra_json AS extraJson, players_json AS playersJson FROM leaderboard_submissions WHERE submission_id = ?")
      .bind(submissionId).first();
    if (!row) return null;
    // a run with no Party read: its Battle Data cards alone
    return await runLineup(env, submissionId, parseJsonColumn(row.extraJson) || {}, row.playersJson)
      ?? seatedLineup([], parseJsonColumn(row.playersJson), true);
  },
});

async function handleRequest(request, env) {
  const url = new URL(request.url);
  // /lb/<name>: one of the boards on the site; /lb/<code>: the placement link (as /<code>); anything else under /lb:
  // the leaderboards
  const lb = url.pathname.match(LB_PATH);
  const lbName = lb ? String(lb[1] || "").toLowerCase() : null;
  if (lb && !PLACEMENT_CODE.test(lbName)) {
    const to = `${configuredPublicSiteOrigin(env) || "https://aniilogs.app"}${LB_BOARDS[Object.hasOwn(LB_BOARDS, lbName) ? lbName : ""]}`;
    return new Response(null, { status: 302, headers: { location: to, "cache-control": "no-store" } });
  }
  // /a/<slug>: an Aniimo's link; /m/<code>: a map pin link (both answer GET and HEAD only)
  const aniimo = url.pathname.match(ANIIMO_PATH);
  const mapLink = aniimo ? null : url.pathname.match(MAP_LINK_PATH);
  if (aniimo || mapLink) {
    if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "Not found" }, 404);
    return aniimo ? aniimoLinks.open(request, env, aniimo[1] || "") : mapLinks.open(request, env, mapLink[1] || "");
  }
  const placement = lb ? [url.pathname, lbName] : url.pathname.match(PLACEMENT_PATH);
  if (url.pathname.startsWith("/api/") || placement) {
    try { await fillRunOutcomes(env); } catch (error) { if (env.DB) OUTCOMES_FILLED.add(env.DB.raw || env.DB); console.error("Run outcomes need migration 0033", error); }
    // a short link at the root: https://aniilogs-api.pages.dev/<code> (_routes.json leaves no site file at such a path)
    if (placement) return request.method === "GET" || request.method === "HEAD" ? placementLinks.open(request, env, placement[1]) : json({ error: "Not found" }, 404);
    return corsResponse(request, env, await api(request, env));
  }
  const asset = await env.ASSETS.fetch(request);
  const headers = securityHeaders(new Headers(asset.headers), url.hostname === "127.0.0.1" || url.hostname === "localhost");
  headers.set("content-security-policy", SITE_CONTENT_SECURITY_POLICY);
  return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers });
}

export default {
  fetch(request, env, ctx) {
    const scoped = withReadCache(ctx?.waitUntil ? Object.assign(Object.create(env), { waitUntil: (promise) => ctx.waitUntil(promise) }) : env,
      { keep: request.method === "GET" || request.method === "HEAD" });
    recheckAfterDeploy(scoped);
    readPicturesAfterDeploy(scoped);
    readEndingsAfterDeploy(scoped);
    return handleRequest(request, scoped).catch((error) => {
      console.error("AniiLogs request failed", error);
      return json({ error: "Service temporarily unavailable" }, 503);
    });
  },
};
// UID authorization only; no inventory, asset catalog or renderer code.
const sourceUidApiV56306=(()=>{
// Generic UID-purpose authorization; existing preview/auth routes unchanged.
// Uses the ORIGINAL account/role/progress/body/origin implementations supplied
// by the API integration. No new table, public asset path, token or auth cache.
const sourceModelUidPurposeV56300 = 'aniilogs-dev-source-model-uid';
const sourceModelUidModePathV56300 = '/api/dev-preview/source-model-uid/mode';
const sourceModelUidAuthorizePathV56300 = '/api/dev-preview/source-model-uid/authorize';
const idPattern = /^\d{15,22}$/u;
const sameSecret = (a,b) => {
  if (a.length !== b.length) return false;
  let difference=0;
  for (let i=0;i<a.length;i++) difference|=a.charCodeAt(i)^b.charCodeAt(i);
  return difference===0;
};
function createSourceModelUidAuthApiV56300({
  currentAccount, developerAccountAllowed, progressPayload, readJsonBody,
  browserWriteAllowed, json,
}={}) {
  for (const fn of [currentAccount,developerAccountAllowed,progressPayload,
    readJsonBody,browserWriteAllowed,json]) {
    if (typeof fn!=='function') throw Error('Original API owner dependency required');
  }
  const denied=(status,message)=>json({authorized:false,
    purpose:sourceModelUidPurposeV56300,error:message},status);
  async function storedProgress(env,discordId) {
    return env.DB.prepare('SELECT revision, data_json AS dataJson, updated_at AS updatedAt FROM progress_snapshots WHERE discord_id = ?')
      .bind(discordId).first();
  }
  function decodeProgress(row) {
    if (!row) return null;
    const value=progressPayload(JSON.parse(row.dataJson));
    if (!value) throw Error('Invalid original progress row');
    return value;
  }
  async function authorizeIdentity(discordId,env) {
    if (!idPattern.test(discordId)) return denied(403,'Developer authorization required.');
    if (!env?.DB) return denied(503,'Source model authorization unavailable.');
    // No decision cache: query the live existing role authority on EVERY read.
    let developer=developerAccountAllowed(discordId,env);
    if (!developer) developer=Boolean(await env.DB.prepare(
      'SELECT discord_id AS discordId FROM developer_roles WHERE discord_id = ? LIMIT 1')
      .bind(discordId).first());
    if (!developer) return denied(403,'Developer authorization required.');
    const row=await storedProgress(env,discordId),progress=decodeProgress(row);
    // Missing, false, strings, numbers and unacknowledged local UI state deny.
    if (progress?.preferences?.developerMode!==true)
      return denied(403,'Developer mode must be enabled.');
    return json({authorized:true,purpose:sourceModelUidPurposeV56300,
      discordId,developerRole:true,devModeEnabled:true,
      serverDevModeRevision:Number(row.revision)});
  }
  async function authorize(request,env) {
    const secret=typeof env?.QA_BRIDGE_SECRET==='string'?env.QA_BRIDGE_SECRET:'';
    const header=request.headers.get('authorization')||'';
    if (secret.length<32) return denied(503,'Source model authorization unavailable.');
    if (!header.startsWith('Bearer ')||!sameSecret(header.slice(7),secret))
      return denied(403,'Service authorization required.');
    const body=await readJsonBody(request,256);
    if (!body||Object.keys(body).length!==1||typeof body.discordId!=='string')
      return denied(400,'Exact authenticated subject required.');
    return authorizeIdentity(body.discordId,env);
  }
  async function syncMode(request,env) {
    if (!browserWriteAllowed(request,env)) return denied(403,'Cross-origin request denied.');
    const account=await currentAccount(request,env);
    if (!account) return denied(401,'Authentication required.');
    const body=await readJsonBody(request,128);
    if (!body||Object.keys(body).length!==1||typeof body.enabled!=='boolean')
      return denied(400,'Exact developer mode boolean required.');
    // Revocation/off remains available to any authenticated owner. It cannot
    // grant access after a developer role is removed.
    if (body.enabled&&!account.developerModeAvailable)
      return denied(403,'Developer authorization required.');
    const discordId=account.discordId;
    if (!idPattern.test(discordId)) return denied(403,'Authenticated owner required.');
    const row=await storedProgress(env,discordId);
    const previous=decodeProgress(row)||{schemaVersion:1,tracking:[],completed:[],preferences:{}};
    const next={...previous,preferences:{...previous.preferences,developerMode:body.enabled}};
    const encoded=JSON.stringify(next),now=Math.floor(Date.now()/1000);
    if(new TextEncoder().encode(encoded).byteLength>MAX_PROGRESS_BYTES)
      return denied(413,'Original progress size limit exceeded.');
    let changed;
    if (row) {
      if (!Number.isSafeInteger(Number(row.revision))) return denied(503,'Stored progress is invalid.');
      changed=await env.DB.prepare('UPDATE progress_snapshots SET revision = revision + 1, data_json = ?, updated_at = ? WHERE discord_id = ? AND revision = ?')
        .bind(encoded,now,discordId,Number(row.revision)).run();
    } else {
      changed=await env.DB.prepare('INSERT OR IGNORE INTO progress_snapshots (discord_id, revision, data_json, created_at, updated_at) VALUES (?, 1, ?, ?, ?)')
        .bind(discordId,encoded,now,now).run();
    }
    if (Number(changed?.meta?.changes)!==1) return denied(409,'Progress changed; retry developer mode sync.');
    const confirmed=await storedProgress(env,discordId),progress=decodeProgress(confirmed);
    if (progress?.preferences?.developerMode!==body.enabled)
      return denied(409,'Developer mode acknowledgement changed.');
    return json({ok:true,purpose:sourceModelUidPurposeV56300,
      devModeEnabled:body.enabled,serverDevModeRevision:Number(confirmed.revision)});
  }
  return async function sourceModelUidAuthApiV56300(request,env) {
    const path=new URL(request.url).pathname;
    if (![sourceModelUidModePathV56300,sourceModelUidAuthorizePathV56300].includes(path))
      return denied(404,'Not found.');
    if (request.method!=='POST') return denied(405,'Method not allowed.');
    if (!request.headers.get('content-type')?.startsWith('application/json'))
      return denied(415,'Unsupported media type.');
    try {
      return path===sourceModelUidModePathV56300?await syncMode(request,env):await authorize(request,env);
    } catch (error) {
      return denied(error instanceof RangeError?413:error instanceof TypeError?400:503,
        'Source model authorization unavailable.');
    }
  };
}

return createSourceModelUidAuthApiV56300({currentAccount,developerAccountAllowed,progressPayload,readJsonBody,browserWriteAllowed,json});
})();
