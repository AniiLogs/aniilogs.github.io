// game-audit: unaudited Aniilog pages: stat growth, roles, research, maps and item log read from the game-derived release data
const SITE_CONFIG = window.ANIILOGS_CONFIG || window.ANIIPEDIA_CONFIG || {};
// View Model: live 3D viewer origin and the released forms/appearances it shows.
const VIEW_MODEL_ORIGIN = String(SITE_CONFIG.modelViewerOrigin || "").replace(/\/+$/u, "");
const VIEW_MODEL_CATALOG = window.ANIILOGS_VIEW_MODEL_CATALOG ?? null;
// Forms whose look is picked per slot (Irisalis): colour, wings, headwear and body, plus Sparkling.
const VIEW_MODEL_OUTFITS = window.ANIILOGS_VIEW_MODEL_OUTFITS ?? null;
const VIEW_MODEL_PATH = "/v/stage4/player-3846247/frame-player.html";
const CONTENT_AVAILABLE = SITE_CONFIG.contentAvailable !== false;
const CONTENT_BASE_URL = String(SITE_CONFIG.contentBaseUrl || ".").replace(/\/+$/u, "");
const CONTENT_REVISION = String(SITE_CONFIG.contentRevision || "");
const CONTENT_PACKAGE_VERSION = String(SITE_CONFIG.contentPackageVersion || "").trim();
function contentUrl(value) {
  const source = String(value || "");
  if (!source || /^(?:data:|blob:)/iu.test(source)) return source;
  const resolved = /^(?:https?:)/iu.test(source)
    ? source
    : `${CONTENT_BASE_URL}/${source.replace(/^\.\//u, "")}`;
  if (!CONTENT_REVISION) return resolved;
  const url = new URL(resolved, window.location.href);
  url.searchParams.set("v", CONTENT_REVISION);
  return url.toString();
}
const DATA_URL = contentUrl("./data/map_site_data.json");
const CHECKLIST_URL = contentUrl("./data/checklist_data.json");
const ITEMLOG_DATA_URL =
  SITE_CONFIG.itemDataUrl ||
  contentUrl("./data/itemlog_data.json");
const ITEM_PLACES_URL = contentUrl("./data/item_places.json");
const ANIILOG_DATA_URL = contentUrl("./data/aniilog_data.json");
const ANIILOG_MEDIA_URL = contentUrl("./data/aniilog_media.json");
const TEAM_BUILDER_DATA_URL = SITE_CONFIG.teamBuilderDataUrl || contentUrl("./data/team_builder_data.json");
// The UI order and rare flags are extracted from the current client and kept
// in the private R2 release alongside the media. The static table below keeps
// the viewer usable during a transient manifest failure; when available, this
// manifest is the authoritative source for labels/order.
const ANIILOG_RARITY_MANIFEST_URL = contentUrl("./data/rarity-manifest.remote.json");
const ANIILOG_ARTWORK_MANIFEST_URL = contentUrl("./data/petmanual-artwork-manifest.remote.json");
// A dedicated Pages origin is set only after its reviewed viewer deployment is live.
// The R2 content API intentionally cannot serve framed runtime HTML or scripts.
const LIVE_VIEWER_ORIGIN = (() => {
  const origin = String(SITE_CONFIG.liveViewerOrigin || "");
  if (!/^https:\/\/[a-z0-9-]+\.pages\.dev$/u.test(origin)) return "";
  return origin === new URL(CONTENT_BASE_URL, window.location.href).origin ? "" : origin;
})();
const LIVE_VIEWER_MANIFEST_URL = LIVE_VIEWER_ORIGIN && /^\d+$/u.test(CONTENT_PACKAGE_VERSION)
  ? `${LIVE_VIEWER_ORIGIN}/releases/${CONTENT_PACKAGE_VERSION}/live-viewer-manifest.json`
  : "";
async function loadOptionalLiveViewerManifest() {
  if (!LIVE_VIEWER_MANIFEST_URL) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetch(LIVE_VIEWER_MANIFEST_URL, {
      cache: "no-store",
      signal: controller.signal,
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
// The game build the content was refreshed from (display only); the R2 release keeps its own id.
const GAME_BUILD = String(SITE_CONFIG.gameBuild || CONTENT_PACKAGE_VERSION || "").trim();
const APP_VERSION = GAME_BUILD
  ? `Game build ${GAME_BUILD}`
  : "Game build unavailable";
const GITHUB_COMMITS_URL = "https://api.github.com/repos/AniiLogs/aniilogs.github.io/commits?sha=main&per_page=30";
const CHANGELOG_INTERNAL_MARKER_RE = /\[(?:skip changelog|internal)\]/i;
const CHANGELOG_PUBLIC_ENTRY_LIMIT = 12;
const ANIILOG_EXPANDED_GROUPS_STORAGE_KEY = "aniilogs:aniilog:expanded-groups:v1";

function approvedYawFrames(variant, entry, id) {
  const frames = variant?.turntable;
  const formId = String(entry?.form_id ?? "");
  const expectedBasePath = `./assets/aniimo-turntables/${formId}/${id}`;
  if (
    !/^\d+$/u.test(formId)
    || frames?.renderVerified !== true
    || frames?.transparentBackground !== true
    || frames?.basePath !== expectedBasePath
    || !Number.isInteger(frames?.frameCount)
    || frames.frameCount < 12
    || frames.frameCount > 120
    || !["webp", "png"].includes(frames?.format)
  ) return null;
  return {
    basePath: expectedBasePath,
    frameCount: frames.frameCount,
    format: frames.format,
  };
}

function approvedPetManualVariants(manifest, entry, packageVersion) {
  if (
    manifest?.schema !== "aniilogs.private.petmanual-artwork-manifest.v1"
    || manifest?.reviewStatus !== "approved"
    || !/^\d+$/u.test(String(packageVersion ?? ""))
    || String(manifest?.sourcePackage ?? "") !== String(packageVersion ?? "")
    || !manifest?.forms
  ) return [];
  const form = manifest.forms[String(entry?.form_id ?? "")];
  if (!form || String(form.formId ?? "") !== String(entry?.form_id ?? "")) return [];
  const variants = Array.isArray(form.variants) ? form.variants : [];
  const approvedIds = new Set();
  return variants.filter((variant) => {
    const id = String(variant?.id || "");
    const video = String(variant?.video || "");
    const style = variant?.style;
    const isCommon = id === "common" && (style === null || style === undefined);
    const isRarity = entry?.form_key === "rainbow"
      && /^sparkling-(?:0[1-9]|1[0-2])$/u.test(id)
      && Number.isInteger(style)
      && style >= 1
      && style <= 12;
    const expectedSource = isCommon ? "shipped-petmanual" : "client-authored-capture";
    const reviewedFrames = approvedYawFrames(variant, entry, id);
    const reviewedVideo = variant?.video_layout === "rgb-alpha-vertical"
      && variant?.renderSource === expectedSource
      && /^\.\/media\/aniimo\/petmanual\/[\w-]+\/[\w-]+\.mp4$/u.test(video)
      && !video.includes("..");
    const valid = variant?.renderVerified === true
      && (isCommon || isRarity)
      && /^[a-f0-9]{64}$/iu.test(String(variant?.representativeHash || ""))
      && (reviewedVideo || (reviewedFrames && variant?.renderSource === "client-authored-capture" && !video))
      && !approvedIds.has(id);
    if (valid) approvedIds.add(id);
    return valid;
  }).map((variant) => ({
    id: String(variant.id || ""),
    rarity_id: String(variant.style ?? variant.id ?? ""),
    label: String(variant.label || variant.id || "Appearance"),
    video: variant.video || "",
    video_layout: variant.video_layout || "",
    renderSource: variant.renderSource,
    renderVerified: true,
    turntable: approvedYawFrames(variant, entry, String(variant.id || "")),
  }));
}

function approvedLiveViewer(manifest, entry, showcaseMedia, packageVersion, requestedGender = "") {
  const sourcePackage = String(packageVersion ?? "");
  const formId = String(entry?.form_id ?? "");
  const appearanceId = String(showcaseMedia?.id ?? "");
  if (
    !LIVE_VIEWER_ORIGIN
    || !/^\d+$/u.test(sourcePackage)
    || sourcePackage !== CONTENT_PACKAGE_VERSION
    || !/^\d+$/u.test(formId)
    || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(appearanceId)
    || appearanceId.length > 64
    || showcaseMedia?.renderVerified !== true
    || manifest?.schema !== "aniilogs.public.live-viewer-manifest.v1"
    || manifest?.reviewStatus !== "approved"
    || String(manifest?.sourcePackage ?? "") !== sourcePackage
  ) return null;
  const form = manifest.forms?.[formId];
  if (String(form?.formId ?? "") !== formId) return null;
  const appearance = form.appearances?.[appearanceId];
  if (appearance?.renderVerified !== true || appearance?.transparentBackground !== true) return null;
  const genders = approvedLiveViewerGenders(appearance.genderVariants, formId, appearanceId);
  // Male is the viewer's initial presentation choice, not a claim about the
  // game's native default. It is used only after both outputs pass review.
  const gender = genders?.choices.find((choice) => choice.value === (requestedGender || "male")) || null;
  if (requestedGender && !gender) return null;
  const baseUrl = `${LIVE_VIEWER_ORIGIN}/releases/${sourcePackage}/forms/${formId}/${appearanceId}`;
  return {
    origin: LIVE_VIEWER_ORIGIN,
    url: gender
      ? `${LIVE_VIEWER_ORIGIN}/releases/${sourcePackage}/${gender.viewerPath.slice(2)}`
      : `${baseUrl}/index.html`,
    packageVersion: sourcePackage,
    formId,
    appearanceId,
    ...(gender ? { gender: gender.value, renderKey: gender.renderKey } : {}),
  };
}

// A source gender difference alone does not make a selectable viewer. The
// reviewed Pages manifest must describe two distinct, working render outputs.
function approvedLiveViewerGenders(genderVariants, formId, appearanceId) {
  const choices = genderVariants?.choices;
  if (!Array.isArray(choices) || choices.length !== 2) return null;
  const values = new Set(choices.map((choice) => choice?.value));
  const renderKeys = new Set(choices.map((choice) => choice?.renderKey));
  const viewerPaths = new Set(choices.map((choice) => choice?.viewerPath));
  if (
    !values.has("male") || !values.has("female") || values.size !== 2
    || genderVariants.default != null
    || renderKeys.size !== 2
    || viewerPaths.size !== 2
    || choices.some((choice) => choice?.renderVerified !== true
      || choice?.transparentBackground !== true
      || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(String(choice?.renderKey ?? ""))
      || choice.renderKey.length > 64
      || choice.viewerPath !== `./forms/${formId}/${appearanceId}/genders/${choice.renderKey}/index.html`)
  ) return null;
  return {
    choices: choices.map((choice) => ({
      value: choice.value,
      label: choice.value === "male" ? "Male" : "Female",
      renderKey: choice.renderKey,
      viewerPath: choice.viewerPath,
    })),
  };
}

function approvedLiveViewerGenderOptions(manifest, entry, showcaseMedia, packageVersion) {
  const formId = String(entry?.form_id ?? "");
  const appearanceId = String(showcaseMedia?.id ?? "");
  const genders = approvedLiveViewerGenders(
    manifest?.forms?.[formId]?.appearances?.[appearanceId]?.genderVariants,
    formId,
    appearanceId,
  );
  if (!genders) return null;
  const viewer = approvedLiveViewer(manifest, entry, showcaseMedia, packageVersion);
  return viewer?.gender ? genders : null;
}

function retainedLiveViewerGender(options, selection) {
  if (!options) return "";
  return options.choices.some((choice) => choice.value === selection) ? selection : "male";
}

const LEGACY_ANIILOG_EXPANDED_GROUPS_STORAGE_KEY = "minmax-aniilog-expanded-groups-v1";
const TRACKING_TICK_MS = 1000;
// Which game character's checklists this page shows: progress is kept per character (UID), so characters on
// different servers keep their own. Inside the AniiLogs Companion app the app says (?uid=, kept for the visit); in a
// browser it is the one picked in Settings > Linked characters; with none, the account's own progress (as before).
const ACTIVE_CHARACTER = (() => {
  try {
    const fromApp = new URLSearchParams(window.location.search).get("uid");
    if (fromApp && /^\d{1,24}$/u.test(fromApp)) {
      window.sessionStorage.setItem("aniilogs:embed-uid", fromApp);
      return fromApp;
    }
    return window.sessionStorage.getItem("aniilogs:embed-uid") || window.localStorage.getItem("aniilogs:active-character") || "";
  } catch {
    return "";
  }
})();
const ACTIVE_CHARACTER_FROM_APP = (() => {
  try { return Boolean(ACTIVE_CHARACTER) && window.sessionStorage.getItem("aniilogs:embed-uid") === ACTIVE_CHARACTER; } catch { return false; }
})();
// each character's checklists are also kept apart in this browser, so switching never mixes two characters' marks
const CHARACTER_STORAGE_SUFFIX = ACTIVE_CHARACTER ? `:uid:${ACTIVE_CHARACTER}` : "";
const progressPath = (path) => (ACTIVE_CHARACTER ? `${path}?uid=${encodeURIComponent(ACTIVE_CHARACTER)}` : path);
const LOCAL_TRACKING_STORAGE_KEY = "aniilogs:explorer:tracking:v1" + CHARACTER_STORAGE_SUFFIX;
const LOCAL_COMPLETION_STORAGE_KEY = "aniilogs:explorer:completed:v1" + CHARACTER_STORAGE_SUFFIX;
const LOCAL_COMPLETION_CHANGES_STORAGE_KEY = "aniilogs:explorer:completed-changes:v1" + CHARACTER_STORAGE_SUFFIX;
const LOCAL_PREFERENCES_STORAGE_KEY = "aniilogs:explorer:preferences:v1";
const LEGACY_LOCAL_TRACKING_STORAGE_KEY = "minmax-map:tracking:v1";
const LEGACY_LOCAL_COMPLETION_STORAGE_KEY = "minmax-map:completed:v1";
const LEGACY_LOCAL_PREFERENCES_STORAGE_KEY = "minmax-map:preferences:v1";
const PROGRESS_STORAGE_KEYS = Object.freeze({
  current: Object.freeze({
    tracking: LOCAL_TRACKING_STORAGE_KEY,
    completed: LOCAL_COMPLETION_STORAGE_KEY,
    preferences: LOCAL_PREFERENCES_STORAGE_KEY,
    completedChanges: LOCAL_COMPLETION_CHANGES_STORAGE_KEY,
  }),
  legacy: Object.freeze({
    tracking: LEGACY_LOCAL_TRACKING_STORAGE_KEY,
    completed: LEGACY_LOCAL_COMPLETION_STORAGE_KEY,
    preferences: LEGACY_LOCAL_PREFERENCES_STORAGE_KEY,
  }),
});
const MIN_SCALE = 0.03;
const MAX_SCALE = 16;
const MAP_EDGE_MARGIN = 48;
const MAP_TILE_DETAIL_SCALE = 0.55;
const PIN_CANVAS_THRESHOLD = 450;
// The label at a pin (styles.css, .pin-label): at most this wide, and it starts at most 22 px from the pin's centre;
// with a few pixels of air to the map's edge that is PIN_LABEL_REACH.
const PIN_LABEL_MAX_WIDTH = 180;
const PIN_LABEL_REACH = 26;
const INTERIOR_MAPS_ICON = "assets/map-runtime-3528012/UI_Icon_MarkPoint_Cave.png";
// A filter tab's column (styles.css, .layer-tabs) is at least this wide.
const LAYER_TAB_MIN_WIDTH = 88;
const CANVAS_HIT_CELL_SIZE = 128;
const SHARED_PINS_PARAM = "pins";
const SHARED_PINS_VERSION = 1;
const MAX_SHARED_PINS_PAYLOAD_LENGTH = 24000;
const SHORT_SHARE_PARAM = "s";
const TEAM_SHARE_PARAM = "team";
const SHORT_SHARE_CODE_PATTERN = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz]{8}$/;
// Map pin links, https://aniilogs.app/m/<code> (src/map-links.js): Share makes one; a link whose pins are too many for
// the ?pins= address opens the map as ?pinlink=<code>, read from the API. The older 3-hour ?s= links still load.
const PIN_LINK_PARAM = "pinlink";
const PIN_LINK_CODE_PATTERN = /^[23456789abcdefghjkmnpqrstuvwxyz]{5}$/;
const MAX_PIN_LINK_POINTS = 1500;
// The address short links are copied on (app-config.js linkOrigin: the API's own domain, with no "dev" for the game's
// chat to hide)
const LINK_ORIGIN = String(SITE_CONFIG.linkOrigin || "").replace(/\/+$/u, "");
const API_URL = String(
  SITE_CONFIG.apiUrl
  || SITE_CONFIG.shareApiUrl
  || `${window.location.origin}/api`,
).replace(/\/+$/, "");
const SHARE_API_URL = API_URL;
const CLOUD_SYNC_ENABLED = Boolean(API_URL);
const AUTH_SESSION_STORAGE_KEY = "aniilogs:auth:session:v1";
// Developer Mode overlays (see loadDeveloperOverlay). Declared here because start-up calls
// applyDeveloperVisibility() before the helpers further down are reached.
const DEVELOPER_OVERLAY_SCHEMA = "aniilogs.dev-overlay.v1";
const DEVELOPER_AVAILABILITY = Object.freeze({ unreleased: "Unreleased", unverified: "Unverified" });
const developerOverlays = new Map();
const developerAssetUrls = new Map();
let developerOverlayAccess = false;
const INITIAL_URL_PARAMS = new URLSearchParams(window.location.search);
let mainViewerResumeRequestV73604 = parseMainViewerResumeV73604(window.location.href);
if (mainViewerResumeRequestV73604.hadRequest) {
  INITIAL_URL_PARAMS.delete('resumeViewer'); INITIAL_URL_PARAMS.delete('gender');
  try { window.history.replaceState(window.history.state, '', mainViewerResumeRequestV73604.cleanUrl); }
  catch { mainViewerResumeRequestV73604 = Object.freeze({...mainViewerResumeRequestV73604, context:null}); }
}
// ?settings=1 opens Settings; ?settings=desktop opens it on the Desktop app tab (linked from the aLogs app)
const REQUESTED_SETTINGS_TAB = INITIAL_URL_PARAMS.get("settings") || "";
const REQUESTED_SETTINGS_OPEN = REQUESTED_SETTINGS_TAB === "1" || REQUESTED_SETTINGS_TAB === "desktop";
const ENABLED_WORKSPACE_VIEWS = new Set(["map", "tracking", "checklist", "itemlog", "team"]);
if (SITE_CONFIG.aniilogAvailable) ENABLED_WORKSPACE_VIEWS.add("aniilog");
const HIDDEN_MAP_IDS = new Set(["egg-heist", "egg-heist-team"]);
// Each Aniimo's own page is /explorer/?aniimo=<form id> (older links say ?view=aniilog&aniimo=<form id>); a name in
// its place (?aniimo=Emberpup, from pages that only know the name) is matched once the Aniilog data is in.
const REQUESTED_ANIIMO_KEY = String(INITIAL_URL_PARAMS.get("aniimo") || "").trim();
const REQUESTED_WORKSPACE_VIEW = ENABLED_WORKSPACE_VIEWS.has(INITIAL_URL_PARAMS.get("view"))
  ? INITIAL_URL_PARAMS.get("view")
  : (REQUESTED_ANIIMO_KEY && !INITIAL_URL_PARAMS.get("view") && ENABLED_WORKSPACE_VIEWS.has("aniilog") ? "aniilog" : "map");
const REQUESTED_ANIIMO_FORM_ID = /^\d+$/u.test(REQUESTED_ANIIMO_KEY) ? REQUESTED_ANIIMO_KEY : "";
const REQUESTED_ANIIMO_RARITY = INITIAL_URL_PARAMS.get("rarity") || "";
const REQUESTED_ANIIMO_GENDER = REQUESTED_ANIIMO_FORM_ID
  && ["male", "female"].includes(INITIAL_URL_PARAMS.get("gender"))
  ? INITIAL_URL_PARAMS.get("gender")
  : "";
const REQUESTED_ANIIMO_ARTWORK = INITIAL_URL_PARAMS.get("artwork") === "1";
// A View Model link (?aniimo=<id>&model=1&look=...&gender=...&motion=..., view-model-link.js) opens the 3D model on load.
const VIEW_MODEL_LINK = window.AniilogsViewModelLink ?? null;
const REQUESTED_VIEW_MODEL = REQUESTED_ANIIMO_FORM_ID && REQUESTED_WORKSPACE_VIEW === "aniilog" && VIEW_MODEL_LINK
  ? VIEW_MODEL_LINK.parse(INITIAL_URL_PARAMS)
  : null;
const REQUESTED_SHARED_PIN_SELECTION = parseSharedPinSelection(INITIAL_URL_PARAMS.get(SHARED_PINS_PARAM));
const REQUESTED_SHORT_SHARE_ID = SHORT_SHARE_CODE_PATTERN.test(INITIAL_URL_PARAMS.get(SHORT_SHARE_PARAM) || "")
  ? INITIAL_URL_PARAMS.get(SHORT_SHARE_PARAM)
  : "";
const REQUESTED_PIN_LINK_CODE = PIN_LINK_CODE_PATTERN.test(INITIAL_URL_PARAMS.get(PIN_LINK_PARAM) || "")
  ? INITIAL_URL_PARAMS.get(PIN_LINK_PARAM)
  : "";
const REQUESTED_TEAM_SHARE_ID = SHORT_SHARE_CODE_PATTERN.test(INITIAL_URL_PARAMS.get(TEAM_SHARE_PARAM) || "")
  ? INITIAL_URL_PARAMS.get(TEAM_SHARE_PARAM)
  : "";
const REQUESTED_MAP_ID = REQUESTED_SHARED_PIN_SELECTION?.mapId || INITIAL_URL_PARAMS.get("map");
const MOBILE_LAYOUT_QUERY = window.matchMedia(
  "(max-width: 820px), (max-height: 540px) and (pointer: coarse)",
);
const DESKTOP_SIDEBAR_QUERY = window.matchMedia("(min-width: 821px) and (pointer: fine)");
// Reserved for temporarily suppressing incomplete physical reward sources.
const TEMPORARILY_HIDDEN_ITEM_IDS = new Set();
// The game’s six Aniimo stats, in the order and with the labels of its stat card. The data still carries an old
// "Magic Attack" column; the game no longer uses it, so the site leaves it out.
const ANIILOG_STAT_CONFIG = Object.freeze([
  { sourceLabel: "HP", label: "HP", id: "hp", color: "#ef6a5b" },
  { sourceLabel: "Attack", label: "ATK", id: "attack", color: "#ffd166" },
  { sourceLabel: "Defense", label: "P.DEF", id: "defense", color: "#44c5d8" },
  { sourceLabel: "EP Regen", label: "REGEN", id: "regen", color: "#65d36e" },
  { sourceLabel: "Magic Defense", label: "M.DEF", id: "magic-defense", color: "#6fa8ff" },
  { sourceLabel: "Break", label: "BREAK", id: "break", color: "#b678f4" },
]);

function aniilogStatLabel(sourceLabel) {
  return ANIILOG_STAT_CONFIG.find((stat) => stat.sourceLabel === sourceLabel)?.label || sourceLabel;
}

// An entry’s stats as the game shows them: the six, in order, each with its game label.
function aniilogGameStats(entry) {
  const rows = Array.isArray(entry?.stats) ? entry.stats : [];
  return ANIILOG_STAT_CONFIG
    .map((config) => {
      const row = rows.find((stat) => stat.label === config.sourceLabel);
      return row ? { ...row, label: config.sourceLabel, display: config.label } : null;
    })
    .filter(Boolean);
}
const CATALOG_ROLE_META = Object.freeze({
  DPS: { slug: "dps", color: "#e76561" },
  REGEN: { slug: "regen", color: "#58b7d9" },
  BREAK: { slug: "break", color: "#ae7ee8" },
  HEALER: { slug: "healer", color: "#65c889" },
  SUPPORT: { slug: "support", color: "#e47fae" },
  DEFENSE: { slug: "defense", color: "#d2aa54" },
});
const CATALOG_ELEMENT_META = Object.freeze({
  fire: { slug: "fire", color: "#e03d3d" },
  grass: { slug: "grass", color: "#43a061" },
  water: { slug: "water", color: "#1e90ff" },
  rock: { slug: "rock", color: "#b8a278" },
  earth: { slug: "rock", color: "#b8a278" },
  electric: { slug: "electric", color: "#e2c10b" },
  electricity: { slug: "electric", color: "#e2c10b" },
  ice: { slug: "ice", color: "#58d0e8" },
  wind: { slug: "wind", color: "#58c7b1" },
  dark: { slug: "dark", color: "#7b4ca9" },
  shadow: { slug: "dark", color: "#7b4ca9" },
  holy: { slug: "holy", label: "Light", color: "#f6a93c" },
  light: { slug: "holy", label: "Light", color: "#f6a93c" },
  metal: { slug: "metal", color: "#708c9c" },
  poison: { slug: "poison", color: "#8d63b8" },
  psychic: { slug: "psychic", color: "#ef65b0" },
  psychokinesis: { slug: "psychic", color: "#ef65b0" },
  normal: { slug: "normal", color: "#9faaad" },
});
const CATALOG_HOMELAND_META = Object.freeze({
  1000: { ...CATALOG_ELEMENT_META.fire },
  1001: { ...CATALOG_ELEMENT_META.grass },
  1002: { ...CATALOG_ELEMENT_META.water },
  1003: { ...CATALOG_ELEMENT_META.rock },
  1004: { ...CATALOG_ELEMENT_META.electric },
  1005: { ...CATALOG_ELEMENT_META.ice },
  1006: { ...CATALOG_ELEMENT_META.wind },
  1007: { ...CATALOG_ELEMENT_META.dark },
  1008: { ...CATALOG_ELEMENT_META.holy },
  1100: { slug: "carry", color: "#6285cc" },
  1101: { slug: "artisanship", color: "#71b258" },
  1102: { slug: "leisure", color: "#e77894" },
  1103: { slug: "incense-making", color: "#b579dc" },
});
const HOMELAND_ELEMENT_IDS = new Set(["1000", "1001", "1002", "1003", "1004", "1005", "1006", "1007", "1008"]);
const ANIILOG_SPECIAL_FORM_FILTERS = Object.freeze([
  { id: "rainbow", label: "Prismana" },
]);
// the game's own four (PET_STAGE_TXT_1 to 4)
const ANIILOG_EVOLUTION_STAGES = Object.freeze([
  { id: "lumin", label: "Lumin Stage" },
  { id: "gamma", label: "Gamma Stage" },
  { id: "nova", label: "Nova Stage" },
  { id: "legendary", label: "Legendary" },
]);
const THEME_COLOR_FIELDS = Object.freeze([
  { id: "background", label: "Page background", description: "The deepest page and map-workspace color." },
  { id: "backgroundAlt", label: "Background glow", description: "The secondary tone used in page gradients." },
  { id: "surface", label: "Surface", description: "Sidebar, dialogs, and main panel backgrounds." },
  { id: "surfaceRaised", label: "Raised surface", description: "Cards, inputs, and elevated controls." },
  { id: "border", label: "Borders", description: "Dividers, outlines, and inactive control edges." },
  { id: "text", label: "Primary text", description: "Headings and important interface text." },
  { id: "muted", label: "Muted text", description: "Descriptions, metadata, and secondary labels." },
  { id: "primary", label: "Primary accent", description: "Active navigation, focus rings, and primary actions." },
  { id: "secondary", label: "Ignited accent", description: "Hover states and the strong end of gradients." },
  { id: "highlight", label: "Highlight", description: "Badges, sparks, version text, and small callouts." },
]);
const THEME_PRESETS = Object.freeze({
  default: Object.freeze({
    id: "default",
    label: "AniiLogs Night",
    description: "A deep forest-night interface with mint light and warm Aniimo sparks.",
    motif: "signal",
    icon: "",
    colors: Object.freeze({
      background: "#0b1215",
      backgroundAlt: "#10242a",
      surface: "#121d21",
      surfaceRaised: "#1a2a2f",
      border: "#315057",
      text: "#f4f4e9",
      muted: "#9bb5b2",
      primary: "#62d9b3",
      secondary: "#2d9d82",
      highlight: "#f4bd4f",
    }),
  }),
  meadow: Object.freeze({
    id: "meadow",
    label: "AniiLogs Meadow",
    description: "The cream, mint, teal, and gold daytime interface.",
    motif: "signal",
    icon: "",
    colors: Object.freeze({
      background: "#f8f2d7",
      backgroundAlt: "#ccebe4",
      surface: "#fffaf0",
      surfaceRaised: "#f3edd8",
      border: "#b7d2c7",
      text: "#24473f",
      muted: "#506a62",
      primary: "#4fcda5",
      secondary: "#258c76",
      highlight: "#f4bd4f",
    }),
  }),
  emberpup: Object.freeze({
    id: "emberpup",
    label: "Emberpup",
    description: "Coal-dark fur, glowing orange markings, and golden sparks.",
    motif: "paw",
    icon: "assets/icons/aniimo_10051_basic__10051_Emberpup_UI_PetHead_10051_Sprite_1694520572941008294.png",
    colors: Object.freeze({
      background: "#111218",
      backgroundAlt: "#2b1815",
      surface: "#1c1d27",
      surfaceRaised: "#292a36",
      border: "#4b4650",
      text: "#fff4e8",
      muted: "#bdb4b5",
      primary: "#ff742e",
      secondary: "#d9471d",
      highlight: "#ffc857",
    }),
  }),
  pawney: Object.freeze({
    id: "pawney",
    label: "Pawney",
    description: "Gunmetal armor, cobalt energy, and a sharp magenta glint.",
    motif: "armor",
    icon: "assets/icons/aniimo_10026_basic__10026_Helm_UI_PetHead_10026_Sprite_-7789980316388748766.png",
    colors: Object.freeze({
      background: "#0e1120",
      backgroundAlt: "#171b3a",
      surface: "#171b2d",
      surfaceRaised: "#232844",
      border: "#444d76",
      text: "#f5f4ff",
      muted: "#aeb3cf",
      primary: "#7a84f7",
      secondary: "#4d57bc",
      highlight: "#ee8bd4",
    }),
  }),
});
const DEFAULT_CUSTOM_THEME = Object.freeze({ ...THEME_PRESETS.emberpup.colors });
const DEFAULT_PREFERENCES = Object.freeze({
  showMagicAttack: false,
  // Collected pins show (dimmed) unless turned off. Version 2: it was off by default before, so a saved "off" from an
  // older visit is taken as that old default and turned on once.
  showCollected: true,
  showCollectedVersion: 2,
  developerMode: false,
  // Settings > Show beta items: the July playtest archive (runes, their slots and roll pools) in the Item-log.
  showBetaItems: false,
  // "" until somebody picks one: the page then follows the browser's language, like every other page
  language: "",
  theme: "default",
  mapSelectionPlacement: "floating",
  mapSelectionPopupVersion: 2,
  mapSelectionDefaultState: "expanded",
  mapSelectionFloatingPosition: null,
  customTheme: DEFAULT_CUSTOM_THEME,
});
const DESKTOP_SELECTION_PLACEMENTS = new Set([
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
  "floating",
  "sidebar",
]);
const SELECTION_DEFAULT_STATES = new Set(["expanded", "minimized"]);
const COLORS = [
  "#7fc6b2",
  "#e8bf63",
  "#e56f5f",
  "#8eb8f4",
  "#b48fe8",
  "#73c66b",
  "#f294b1",
  "#75c7d8",
  "#d0b071",
  "#a6c46f",
  "#dd8c6d",
  "#6fac9f",
];

const state = {
  data: null,
  bootstrap: null,
  legacyDataset: null,
  mapDataCache: new Map(),
  mapLoadToken: 0,
  // the Sanctum layout last looked at: what the map list's "Sanctums" choice opens again
  lastSanctumMapId: "",
  loadingMapId: null,
  mapLoadError: null,
  tileMapId: null,
  tileFrame: 0,
  viewportFitFrame: 0,
  layerTabFitTimer: 0,
  viewportWidth: 0,
  pinLabelMaxWidth: 0, // what --pin-label-max was last set to
  viewportHeight: 0,
  viewportResizeObserver: null,
  visibleEntries: [],
  canvasEntries: [],
  canvasHitGrid: new Map(),
  iconImages: new Map(),
  canvasMode: false,
  hoveredCanvasIndex: null,
  canvasPointerHit: null,
  canvasFrame: 0,
  canvasIconLoadTimer: 0,
  domPins: new Map(),
  enabled: new Set(),
  disabledSpawnIds: new Set(),
  expandedMapGroups: new Set(),
  collapsedMiscGroups: new Set(),
  renderedMapGroups: new Map(),
  renderedSpawnGroups: new Map(),
  activeMapId: REQUESTED_MAP_ID || "country-of-time",
  undergroundLayerVisible: false,
  undergroundForegroundPlans: new Map(),
  activeLayer: "items",
  search: [],
  scale: 1,
  panX: 0,
  panY: 0,
  dragging: false,
  dragStart: null,
  activePointers: new Map(),
  pinch: null,
  suppressPinClickUntil: 0,
  selectedPin: null,
  selectedSpawnIndex: null,
  locatedSpawnIndex: null,
  locatedPoint: null, // the place without a pin whose card is open
  mobileSelectionMinimized: true,
  desktopSelectionMinimized: false,
  desktopSelectionDrag: null,
  desktopSelectionAnchor: null,
  sidebarCollapsed: false,
  sidebarView: REQUESTED_WORKSPACE_VIEW,
  settingsOpen: false,
  settingsFocusReturn: null,
  settingsThemeDraft: null,
  settingsActiveTab: "general",
  changelogOpen: false,
  changelogFocusReturn: null,
  changelogLoadToken: 0,
  tracking: new Map(),
  completed: new Set(),
  completedChanges: {},
  cloudRefreshedAt: 0,
  checklistData: null,
  checklistLoadError: "",
  checklistCategory: "finds",          // or one of checklist_data.json's categories
  checklistSearch: [],
  itemlogData: null,
  itemlogLoadError: "",
  itemlogLoadPromise: null,
  aniilogData: null,
  aniilogRarityManifest: null,
  aniilogArtworkManifest: null,
  aniilogLiveViewerManifest: null,
  aniilogAppearanceSelection: REQUESTED_ANIIMO_FORM_ID && REQUESTED_ANIIMO_RARITY
    ? { [REQUESTED_ANIIMO_FORM_ID]: REQUESTED_ANIIMO_RARITY }
    : {},
  aniilogGenderSelection: REQUESTED_ANIIMO_GENDER,
  aniilogLoadError: "",
  aniilogLoadPromise: null,
  catalogSearch: {
    aniilog: "",
    itemlog: "",
  },
  catalogSort: {
    // The game's Aniilog lists by Aniilog number (PetResearchUtils._orderPetInfoRet), so the site does too.
    aniilog: "aniilog-number",
  },
  catalogIndexScroll: {
    aniilog: 0,
    itemlog: 0,
  },
  catalogStickyFrame: 0,
  // An Aniimo asked for by name in the address, matched when the Aniilog data arrives.
  pendingAniimoName: REQUESTED_ANIIMO_KEY && !REQUESTED_ANIIMO_FORM_ID ? REQUESTED_ANIIMO_KEY : "",
  catalogSelection: {
    aniilog: REQUESTED_ANIIMO_FORM_ID ? `aniimo:${REQUESTED_ANIIMO_FORM_ID}` : "aniimo:1005100",
    itemlog: "item:4010132",
    rarity: REQUESTED_ANIIMO_RARITY,
  },
  catalogCategory: {
    aniilog: "all",
    itemlog: "all",
  },
  itemlogFilters: {
    source: "all",
    park: "all",
    tier: "all",
  },
  aniilogFiltersOpen: false,
  aniilogArea: "all",
  aniilogStatView: "Base",
  aniilogFormTab: "Evolution",
  afpMatchupMode: "pve",
  aniilogSkillSelection: {},
  aniilogGrowth: { level: 70, potentials: {}, heldItem: null, starUp: null },
  aniilogSeason: "all",
  aniilogShowcaseMode: REQUESTED_ANIIMO_ARTWORK && REQUESTED_WORKSPACE_VIEW === "aniilog" && !REQUESTED_VIEW_MODEL?.open,
  aniilogModelMode: Boolean(REQUESTED_VIEW_MODEL?.open),
  aniilogModelAppearance: {},
  aniilogModelOutfit: {},
  // View Model: forms shown as their Umbral form (form_id -> true). Umbral is a form, not a rarity.
  aniilogModelUmbral: {},
  aniilogModelGender: "",
  aniilogModelMotion: "",
  aniilogFilterSectionsOpen: new Set(["classes"]),
  aniilogFilterScroll: 0,
  aniilogFilters: {
    classes: new Set(),
    elements: new Set(),
    homeland: new Set(),
    stages: new Set(),
    forms: new Set(),
    skillTags: new Set(),      // skill-tags.js ids, e.g. "control"
    skillTagMatch: "same",     // "same": one skill has every chosen tag; "any": they may be on different skills
    statRules: [],
    mobility: "any",
    exploration: "any",
    coreSkill: "any",
  },
  trackingTicker: 0,
  pendingTrackingIds: new Set(),
  pendingAniilogLocate: null,
  pendingItemlogLocate: null,
  pendingBossLocate: null,
  pendingSharedPinSelection: REQUESTED_SHARED_PIN_SELECTION,
  sharePinsBusy: false,
  sharePinsResetTimer: 0,
  pendingReset: false,
  localStorageError: "",
  localSnapshotPresent: false,
  cloudSyncAuthenticated: false,
  cloudSyncTooBig: false,
  developerModeAvailable: false,
  canGrantRoles: false,
  canGrantAdministrator: false,
  developerRoleStatus: "",
  developerAccounts: [],
  developerAccountsLoaded: false,
  developerAccountsLoading: false,
  developerAccountsRequestId: 0,
  developerAccountsOwnerId: "",
  developerAccountsError: "",
  developerAccountsTruncated: false,
  developerAccountSearch: "",
  developerRoleFilter: "all",          // the Roles list's chip: all, or one role
  developerAccountsShown: 25,          // how many rows the Roles list shows before "Show more"
  developerRoleBusyId: "",
  cloudSyncHydrating: false,
  cloudSyncTimer: 0,
  preferences: defaultPreferences(),
};
applyViewModelRequest(REQUESTED_ANIIMO_FORM_ID, REQUESTED_VIEW_MODEL);

const els = {
  appShell: document.querySelector("#appShell"),
  topNavMap: document.querySelector("#topNavMap"),
  topNavAniilog: document.querySelector("#topNavAniilog"),
  topNavItemlog: document.querySelector("#topNavItemlog"),
  topNavChecklist: document.querySelector("#topNavChecklist"),
  topNavTeam: document.querySelector("#topNavTeam"),
  topNavProfiles: document.querySelector("#topNavProfiles"),
  topbarContext: document.querySelector("#topbarContext"),
  sidebarTitle: document.querySelector("#sidebarTitle"),
  topbarAccountMenu: document.querySelector("#topbarAccountMenu"),
  topbarAccountLabel: document.querySelector("#topbarAccountLabel"),
  topbarProfileLink: document.querySelector("#topbarProfileLink"),
  topbarDeveloperButton: document.querySelector("#topbarDeveloperButton"),
  topNavLeaderboards: document.querySelector("#topNavLeaderboards"),
  topbarSignInLink: document.querySelector("#topbarSignInLink"),
  topbarLogoutButton: document.querySelector("#topbarLogoutButton"),
  sidebar: document.querySelector("#sidebar"),
  mapMeta: document.querySelector("#mapMeta"),
  cloudSyncLink: document.querySelector("#cloudSyncLink"),
  appVersion: document.querySelector("#appVersion"),
  workspaceTabs: document.querySelector("#workspaceTabs"),
  mapWorkspaceTab: document.querySelector("#mapWorkspaceTab"),
  trackingWorkspaceTab: document.querySelector("#trackingWorkspaceTab"),
  aniilogWorkspaceTab: document.querySelector("#aniilogWorkspaceTab"),
  itemlogWorkspaceTab: document.querySelector("#itemlogWorkspaceTab"),
  teamWorkspaceTab: document.querySelector("#teamWorkspaceTab"),
  settingsButton: document.querySelector("#settingsButton"),
  sidebarCollapseButton: document.querySelector("#sidebarCollapseButton"),
  sidebarRestoreButton: document.querySelector("#sidebarRestoreButton"),
  aniilogShowcaseRestoreButton: document.querySelector("#aniilogShowcaseRestoreButton"),
  settingsOverlay: document.querySelector("#settingsOverlay"),
  settingsCloseButton: document.querySelector("#settingsCloseButton"),
  changelogOverlay: document.querySelector("#changelogOverlay"),
  changelogCloseButton: document.querySelector("#changelogCloseButton"),
  changelogContent: document.querySelector("#changelogContent"),
  mapWorkspace: document.querySelector("#mapWorkspace"),
  trackingWorkspace: document.querySelector("#trackingWorkspace"),
  catalogWorkspace: document.querySelector("#catalogWorkspace"),
  catalogSidebarContent: document.querySelector("#catalogSidebarContent"),
  teamWorkspace: document.querySelector("#teamWorkspace"),
  teamSidebarContent: document.querySelector("#teamSidebarContent"),
  trackingCount: document.querySelector("#trackingCount"),
  trackingList: document.querySelector("#trackingList"),
  checklistCategoryTabs: document.querySelector("#checklistCategoryTabs"),
  checklistBar: document.querySelector("#checklistBar"),
  checklistHubStatus: document.querySelector("#checklistHubStatus"),
  checklistFilterInput: document.querySelector("#checklistFilterInput"),
  checklistList: document.querySelector("#checklistList"),
  checklistPanel: document.querySelector("#checklistPanel"),
  settingsContent: document.querySelector("#settingsContent"),
  mapTabs: document.querySelector("#mapTabs"),
  searchInput: document.querySelector("#searchInput"),
  filterCount: document.querySelector("#filterCount"),
  layerTabs: document.querySelector("#layerTabs"),
  itemList: document.querySelector("#itemList"),
  desktopSelectionPanel: document.querySelector("#desktopSelectionPanel"),
  selectionCatalogShortcut: document.querySelector("#selectionCatalogShortcut"),
  desktopSelectionToggle: document.querySelector("#desktopSelectionToggle"),
  selectionCloseButton: document.querySelector("#selectionCloseButton"),
  selectionDetail: document.querySelector("#selectionDetail"),
  mobileSelectionPanel: document.querySelector("#mobileSelectionPanel"),
  mobileSelectionCatalogShortcut: document.querySelector("#mobileSelectionCatalogShortcut"),
  mobileSelectionDetail: document.querySelector("#mobileSelectionDetail"),
  mobileSelectionToggle: document.querySelector("#mobileSelectionToggle"),
  mobileSelectionCloseButton: document.querySelector("#mobileSelectionCloseButton"),
  mapPanel: document.querySelector(".map-panel"),
  mapSurface: document.querySelector("#mapSurface"),
  mapOverlayHeader: document.querySelector("#mapOverlayHeader"),
  mapOverlayBackButton: document.querySelector("#mapOverlayBackButton"),
  mapOverlayTitle: document.querySelector("#mapOverlayTitle"),
  catalogPanel: document.querySelector("#catalogPanel"),
  teamPanel: document.querySelector("#teamPanel"),
  mapViewport: document.querySelector("#mapViewport"),
  contentUnavailable: document.querySelector("#contentUnavailable"),
  mapWorld: document.querySelector("#mapWorld"),
  mapTiles: document.querySelector("#mapTiles"),
  mapImage: document.querySelector("#mapImage"),
  mapUndergroundLayer: document.querySelector("#mapUndergroundLayer"),
  mapSectionLayer: document.querySelector("#mapSectionLayer"),
  mapSectionShortcutLayer: document.querySelector("#mapSectionShortcutLayer"),
  pinLayer: document.querySelector("#pinLayer"),
  pinCanvas: document.querySelector("#pinCanvas"),
  pinTooltip: document.querySelector("#pinTooltip"),
  coordinateReadout: document.querySelector("#coordinateReadout"),
  undergroundLayerToggle: document.querySelector("#undergroundLayerToggle"),
  undergroundLayerToggleIcon: document.querySelector("#undergroundLayerToggleIcon"),
  undergroundPlanToggle: document.querySelector("#undergroundPlanToggle"),
  undergroundPlanToggleLabel: document.querySelector("#undergroundPlanToggleLabel"),
  selectAllButton: document.querySelector("#selectAllButton"),
  selectNoneButton: document.querySelector("#selectNoneButton"),
  showCollectedInput: document.querySelector("#showCollectedInput"),
  showAreaBordersInput: document.querySelector("#showAreaBordersInput"),
  mapAreaBorderLayer: document.querySelector("#mapAreaBorderLayer"),
  mapRouteLayer: document.querySelector("#mapRouteLayer"),
  sharePinsButton: document.querySelector("#sharePinsButton"),
  sharePinsStatus: document.querySelector("#sharePinsStatus"),
  sharePinsNotice: document.querySelector("#sharePinsNotice"),
  zoomInButton: document.querySelector("#zoomInButton"),
  zoomOutButton: document.querySelector("#zoomOutButton"),
  fitButton: document.querySelector("#fitButton"),
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function decodeBase64Url(value) {
  const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = window.atob(padded);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function normalizeSharedPinPayload(payload) {
  if (!payload || typeof payload !== "object" || !String(payload.m || "") || !Array.isArray(payload.g)) {
    return null;
  }
  const groups = payload.g.slice(0, 5000).flatMap((group) => {
    if (!Array.isArray(group) || !String(group[0] ?? "")) return [];
    const mode = group[1] === "s" || group[1] === "x" ? group[1] : "a";
    const spawnIds = mode === "a" || !Array.isArray(group[2])
      ? []
      : group[2].slice(0, 20000).map(String).filter(Boolean);
    return [{ itemId: String(group[0]), mode, spawnIds }];
  });
  if (groups.length !== payload.g.length) return null;
  return {
    mapId: String(payload.m),
    groups,
  };
}

function parseSharedPinSelection(value) {
  if (!value || typeof value !== "string" || value.length > MAX_SHARED_PINS_PAYLOAD_LENGTH) return null;
  const match = value.match(/^v(\d+)\.([A-Za-z0-9_-]+)$/);
  if (!match || Number(match[1]) !== SHARED_PINS_VERSION) return null;
  try {
    return normalizeSharedPinPayload(JSON.parse(decodeBase64Url(match[2])));
  } catch {
    return null;
  }
}

function formatNumber(value, digits = 1) {
  return Number(value).toLocaleString(window.AniipediaI18n?.intlLocale, {
    maximumFractionDigits: digits,
  });
}

function formatCoordinate(value) {
  const number = Number(value);
  return Number.isFinite(number) ? String(Math.round(number)) : "";
}

function positiveInteger(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

function formatCountdown(seconds) {
  const total = Math.max(0, Math.ceil(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;
  return [hours, minutes, remainder]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

function formatRespawnDuration(seconds) {
  const total = positiveInteger(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;
  return [[hours, "hour"], [minutes, "minute"], [remainder, "second"]].filter(([value]) => value)
    .map(([value, unit]) => new Intl.NumberFormat(window.AniipediaI18n?.intlLocale || "en", { style: "unit", unit, unitDisplay: "long" }).format(value))
    .join(" ") || "Unknown";
}

function formatLocalReadyTime(timestamp) {
  const readyAt = new Date(timestamp);
  if (Number.isNaN(readyAt.getTime())) return "Unknown";
  return new Intl.DateTimeFormat(window.AniipediaI18n?.intlLocale, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(readyAt);
}

function trackingIdForSpawn(spawn) {
  const x = Number(spawn?.x);
  const y = Number(spawn?.y);
  return [
    spawn?.map_id,
    spawn?.scene_id,
    spawn?.item_id,
    Number.isFinite(x) ? x.toFixed(2) : "",
    Number.isFinite(y) ? y.toFixed(2) : "",
  ].join(":");
}

function respawnSecondsForSpawn(spawn, item) {
  return positiveInteger(spawn?.respawn_seconds) || positiveInteger(item?.respawn_seconds);
}

function respawnLabelForSpawn(spawn, item) {
  return String(spawn?.respawn_label || item?.respawn_label || "").trim()
    || formatRespawnDuration(respawnSecondsForSpawn(spawn, item));
}

function respawnSourceForSpawn(spawn) {
  return String(spawn?.respawn_source || "").trim();
}

function respawnEvidenceLabel(value) {
  const source = typeof value === "string" ? value : String(value?.respawn_source || "").trim();
  if (source === "live_observation_matches_static_config") return "Live-confirmed";
  if (source === "live_observation") return "Live-observed";
  return "Configured";
}

function respawnEvidenceTitle(value) {
  const source = typeof value === "string" ? value : String(value?.respawn_source || "").trim();
  if (source === "live_observation_matches_static_config") {
    return "A live coordinate-specific observation matched the current scene configuration.";
  }
  if (source === "live_observation") {
    return "A live coordinate-specific observation supplied this timer.";
  }
  return "This timer comes from the current scene spawner configuration. The live server controls the active respawn timestamp.";
}

function isTrackableOverworldItem(spawn, item) {
  return Boolean(spawn && item && spawn.marker_type === "collect_item");
}

function timestampFor(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (!value) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function normalizeTrackingEntry(value) {
  if (!value || typeof value !== "object") return null;
  const id = String(value.marker_id || value.id || "").trim();
  const itemId = String(value.item_id || "").trim();
  const mapId = String(value.map_id || "").trim();
  const respawnSeconds = positiveInteger(value.respawn_seconds);
  if (!id || !itemId || !mapId) return null;

  const startedAt = timestampFor(value.started_at);
  return {
    id,
    map_id: mapId,
    map_label: String(value.map_label || mapId).trim(),
    scene_id: String(value.scene_id || "").trim(),
    item_id: itemId,
    display_name: String(value.display_name || itemId).trim(),
    icon: String(value.icon || "").trim(),
    coordinate_key: String(value.coordinate_key || "").trim(),
    x: Number(value.x),
    y: Number(value.y),
    area_name: String(value.area_name || "").trim(),
    respawn_seconds: respawnSeconds,
    respawn_label: String(value.respawn_label || "").trim(),
    respawn_source: String(value.respawn_source || "").trim(),
    respawn_confidence: String(value.respawn_confidence || "").trim(),
    started_at: respawnSeconds && startedAt && startedAt > 0 ? new Date(startedAt).toISOString() : null,
  };
}

function colorForIndex(index) {
  return COLORS[index % COLORS.length];
}

function layerColor(layerId, index = 0) {
  if (layerId === "eggs") return "#d66af0";
  if (layerId === "aniimo") return "#6fc7e8";
  if (layerId === "teleports") return "#7bd5ff";
  if (layerId === "ambers") return "#f0b84f";
  if (layerId === "misc") return "#e8bf63";
  return colorForIndex(index);
}

const ITEM_TIER_COLORS = Object.freeze({
  grey: "#bcc5cc",
  blue: "#6bb8ff",
  purple: "#c18cff",
  gold: "#f0c765",
});

function itemTier(item) {
  if (!item || item.layer_id !== "items" || item.is_physical_reward_source) return "";

  switch (String(item.quality_label || "").trim().toLowerCase()) {
    case "common":
    case "gray":
    case "grey":
      return "grey";
    case "rare":
    case "blue":
      return "blue";
    case "epic":
    case "purple":
      return "purple";
    case "legendary":
    case "gold":
      return "gold";
    default:
      // Standard gatherables have no quality label in the source data and are the grey tier.
      return "grey";
  }
}

function itemColor(item, index = 0) {
  return ITEM_TIER_COLORS[itemTier(item)] || layerColor(item.layer_id, index);
}

function markerTypeLabel(type) {
  if (type === "elite_egg") return "Elite Egg";
  if (type === "alpha_egg") return "Alpha Egg";
  if (type === "aniimo_spawn") return "Aniimo";
  if (type === "teleport_bloom") return "Bloom";
  if (type === "teleport_sanctum") return "Sanctum";
  if (type === "teleport_branch") return "Branch";
  if (type === "teleport_outpost") return "Outpost";
  if (type === "teleport_nurture") return "Nurture";
  if (type === "teleport_vein_abundance") return "Vein Abundance";
  if (type === "lumin_amber") return "Lumin Amber";
  if (type === "lumin_marking") return "Lumin Marking";
  if (type === "quest_lumen_seed") return "Boss Clear";
  if (type === "lumin_event") return "Event Ember";
  if (type === "underground_entrance") return "Underground Entrance";
  if (type === "morphling_memory") return "Morphling Memory";
  if (type === "document_pickup") return "Document Pickup";
  if (type === "lighthouse_book") return "Book";
  if (type === "research_note") return "Research Note";
  if (type === "astra_transit") return "Astra Transit";
  if (type === "astra_district") return "Astra District";
  if (type === "astra_shop") return "Shop";
  if (type === "pathfinder_challenger") return "Pathfinder Challenge";
  if (type === "elite_pathfinder_challenger") return "Elite Pathfinder Challenge";
  if (type === "physical_reward_source") return "Overworld Reward";
  return "Collectable";
}

function isEggItem(item) {
  return Boolean(item?.is_elite_egg || item?.is_alpha_egg || item?.egg_kind);
}

function isEggMarker(spawn) {
  return spawn?.marker_type === "elite_egg" || spawn?.marker_type === "alpha_egg";
}

function eggKindForItem(item) {
  if (!item || !isEggItem(item)) return "";
  if (item.egg_kind === "elite" || item.is_elite_egg) return "elite";
  if (item.egg_kind === "alpha" || item.is_alpha_egg) return "alpha";
  return "";
}

function stripFormSuffix(value) {
  return String(value || "").replace(/\s+\([^()]+\)\s*$/, "");
}

function aniimoListName(item) {
  if (!item?.is_aniimo) return item?.display_name || "";
  if (item.special_type) return item.display_name || item.species_name || "";
  return item.species_name || stripFormSuffix(item.display_name);
}

function aniilogLabel(item) {
  if (item?.aniilog_number_label) return item.aniilog_number_label;
  const raw = item?.official_no || item?.aniilog_number;
  const number = Number.parseInt(String(raw || "").replace(/\D/g, ""), 10);
  return Number.isFinite(number) ? `#${String(number).padStart(3, "0")}` : "";
}

function aniimoListMeta(item) {
  return [aniilogLabel(item), item.form_label].filter(Boolean).join(" \u2022 ");
}

function numericSortValue(value) {
  const number = Number.parseInt(String(value ?? "").replace(/\D/g, ""), 10);
  return Number.isFinite(number) ? number : Number.MAX_SAFE_INTEGER;
}

function compareText(a, b) {
  return String(a || "").localeCompare(String(b || ""), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

function aniimoSpeciesSortName(item) {
  return item.species_name || stripFormSuffix(item.display_name);
}

function aniimoFormSortRank(item) {
  // The form key stays "basic" when the game renames the label (e.g. "Basic" -> "Basic Form").
  if (!item.special_type && aniilogFormKey(item.form_key) === "basic") return 0;
  if (item.special_type) return 2;
  return 1;
}

function compareItems(a, b) {
  if (a.is_aniimo && b.is_aniimo) {
    const numberCompare = numericSortValue(a.aniilog_sort_number ?? a.aniilog_number ?? a.official_no ?? a.aniimo_id)
      - numericSortValue(b.aniilog_sort_number ?? b.aniilog_number ?? b.official_no ?? b.aniimo_id);
    if (numberCompare !== 0) return numberCompare;

    const nameCompare = compareText(aniimoSpeciesSortName(a), aniimoSpeciesSortName(b));
    if (nameCompare !== 0) return nameCompare;

    const formRankCompare = aniimoFormSortRank(a) - aniimoFormSortRank(b);
    if (formRankCompare !== 0) return formRankCompare;

    const formCompare = compareText(a.form_label, b.form_label);
    if (formCompare !== 0) return formCompare;
  }

  const explicitOrderA = Number.isFinite(Number(a.filter_sort_order)) ? Number(a.filter_sort_order) : Infinity;
  const explicitOrderB = Number.isFinite(Number(b.filter_sort_order)) ? Number(b.filter_sort_order) : Infinity;
  if (explicitOrderA !== explicitOrderB) return explicitOrderA - explicitOrderB;

  const nameCompare = compareText(a.display_name, b.display_name);
  if (nameCompare !== 0) return nameCompare;
  return compareText(a.item_id, b.item_id);
}

const MISC_GROUP_ORDER = [
  "Collectibles",
  "Chests",
  "Challenges",
  "Activities",
  "Entrances",
  "Locations & Services",
  "Other",
];

function miscGroupForItem(item) {
  if (item?.misc_group) return item.misc_group;
  const type = String(item?.display_type_label || "").toLowerCase();
  if (String(item?.item_id || "").startsWith("misc:document_pickups:") || item?.item_id === "misc:morphling_memory") {
    return "Collectibles";
  }
  if (type === "chest") return "Chests";
  if (type.includes("challenge")) return "Challenges";
  if (type.includes("entrance")) return "Entrances";
  if (String(item?.item_id || "").startsWith("misc:astra:") || item?.region_name === "Astra") {
    return "Locations & Services";
  }
  return "Other";
}

function compareLayerItems(a, b, layerId) {
  if (layerId === "misc") {
    const groupA = miscGroupForItem(a);
    const groupB = miscGroupForItem(b);
    const rankA = MISC_GROUP_ORDER.indexOf(groupA);
    const rankB = MISC_GROUP_ORDER.indexOf(groupB);
    const safeRankA = rankA === -1 ? MISC_GROUP_ORDER.length : rankA;
    const safeRankB = rankB === -1 ? MISC_GROUP_ORDER.length : rankB;
    if (safeRankA !== safeRankB) return safeRankA - safeRankB;
    const groupCompare = compareText(groupA, groupB);
    if (groupCompare !== 0) return groupCompare;
  }
  return compareItems(a, b);
}

// Area borders: large-area outlines published in each map shard ("areas", normalized map coordinates), drawn as an
// SVG layer inside the map world so they pan and zoom with the map. Per-device setting, like a remembered filter.
// Astra has no outlines: the game only writes the names of its places on the map, so those are always there.
const AREA_BORDERS_STORAGE_KEY = "aniilogs:explorer:area-borders:v1";
const SVG_NS = "http://www.w3.org/2000/svg";

function areaBordersEnabled() {
  try {
    return window.localStorage.getItem(AREA_BORDERS_STORAGE_KEY) === "1";
  } catch {
    return Boolean(els.showAreaBordersInput?.checked);
  }
}

// Hide Artwork / Show Artwork: one button turns the moving Aniimo behind an Aniilog entry off and on. Per device.
const ARTWORK_HIDDEN_STORAGE_KEY = "aniilogs:explorer:artwork-hidden:v1";

function artworkHidden() {
  try {
    return window.localStorage.getItem(ARTWORK_HIDDEN_STORAGE_KEY) === "1";
  } catch {
    return document.body.classList.contains("aniilog-artwork-hidden");
  }
}

function setArtworkHidden(hidden) {
  try {
    if (hidden) window.localStorage.setItem(ARTWORK_HIDDEN_STORAGE_KEY, "1");
    else window.localStorage.removeItem(ARTWORK_HIDDEN_STORAGE_KEY);
  } catch {
    // not remembered; still applied below
  }
  applyArtworkHidden(hidden);
}

function applyArtworkHidden(hidden = artworkHidden()) {
  document.body.classList.toggle("aniilog-artwork-hidden", hidden);
  document.querySelectorAll(".catalog-hide-artwork-button").forEach((button) => {
    button.textContent = hidden ? "Show Artwork" : "Hide Artwork";
    button.setAttribute("aria-pressed", String(hidden));
  });
  // Nothing plays while it's hidden (View Model still plays its own).
  const paused = hidden && !state.aniilogShowcaseMode && !state.aniilogModelMode;
  els.catalogPanel?.querySelectorAll(".catalog-aniimo-video-source").forEach((video) => {
    if (paused) video.pause();
    else video.play?.().catch(() => {});
  });
}

function renderAreaBorders() {
  const layer = els.mapAreaBorderLayer;
  if (!layer) return;
  const map = currentMap();
  const outlined = Boolean(els.showAreaBordersInput?.checked);
  const areas = (state.mapAreas || []).filter((area) => outlined || !area.points?.length);
  const show = areas.length > 0 && map?.width && map?.height;
  layer.toggleAttribute("hidden", !show); // SVG elements have no .hidden property
  areaLabels = [];
  areaLabelsMeasured = false;
  areaLabelScale = 0;
  if (!show) {
    layer.replaceChildren();
    return;
  }
  layer.setAttribute("viewBox", `0 0 ${map.width} ${map.height}`);
  const labels = [];
  const shapes = areas.map((area) => {
    const group = document.createElementNS(SVG_NS, "g");
    const outline = document.createElementNS(SVG_NS, "polygon");
    outline.setAttribute("class", "map-area-border");
    outline.setAttribute("points", (area.points || []).map(([x, y]) => `${x * map.width},${y * map.height}`).join(" "));
    const [lx, ly] = area.label_at || [0, 0];
    const label = document.createElementNS(SVG_NS, "text");
    label.setAttribute("class", "map-area-label");
    label.setAttribute("x", String(lx * map.width));
    label.setAttribute("y", String(ly * map.height));
    const name = document.createElementNS(SVG_NS, "tspan");
    name.textContent = window.AniipediaI18n.translateUid(area.name_uid, area.name || "");
    const level = document.createElementNS(SVG_NS, "tspan");
    level.setAttribute("class", "map-area-level");
    level.setAttribute("x", String(lx * map.width));
    level.setAttribute("dy", "1.25em");
    level.textContent = area.level_label || "";
    label.append(name, level);
    group.append(outline, label);
    labels.push({ label, name, level, x: lx * map.width, y: ly * map.height, size: polygonSize(area.points || []) });
    return group;
  });
  layer.replaceChildren(...shapes);
  areaLabels = labels.sort((a, b) => b.size - a.size);
  // (once their names are in the page's language)
  window.setTimeout(renewAreaLabels, 0);
}

// The names of the areas on the map, the largest area's first, whether their widths are known, and the zoom they were
// last laid out for.
let areaLabels = [];
let areaLabelsMeasured = false;
let areaLabelScale = 0;

function polygonSize(points) {
  return Math.abs(points.reduce((sum, [x, y], index) => {
    const [nextX, nextY] = points[(index + 1) % points.length];
    return sum + x * nextY - nextX * y;
  }, 0)) / 2;
}

// How wide each area's name is on screen, the same at every zoom (styles.css keeps the letters' size). Measured once
// after the names are made, so zooming and moving the map measure nothing. While another page (Item Log, Aniilog) is
// shown instead of the map nothing on it has a width: then they are measured when the map appears (scheduleMapViewportFit).
function measureAreaLabels() {
  const scale = state.scale || 1;
  areaLabels.forEach((area) => {
    area.nameWidth = area.name.getComputedTextLength() * scale;
    area.levelWidth = area.level.getComputedTextLength() * scale;
  });
  areaLabelsMeasured = areaLabels.some((area) => area.nameWidth > 0);
}

// New names, or the same in another language: measured and placed again.
function renewAreaLabels() {
  areaLabelsMeasured = false;
  areaLabelScale = 0;
  placeAreaLabels();
}

// Where the areas' names stand on a map picture of this size on screen. A name stands at the middle of its area, and
//   where the picture's edge would cut it, it moves in just as far as it needs. (On a phone "Die Silberne Meerenge" and
//   "Zephyr-Landbrücke" lost letters there.)
//   where it would stand on a larger area's name, it moves up or down by one line at most, or else a little aside
//   ("Rừng Sương Mù"); with no room there either it is left out until the map is zoomed in. Its level is left out where
//   another name stands.
// All of it follows from the zoom alone, never from what part of the map is in view: dragging the map moves no name on it.
function layoutAreaLabels(areas, width, height) {
  const meets = (a, b) => a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3];
  const steps = [[0, 0], [0, -7], [0, 7], [0, -13], [0, 13]];
  [8, 16, 24].forEach((dx) => [0, 7, 13, 20].forEach((dy) => steps.push([-dx, -dy], [dx, -dy], [-dx, dy], [dx, dy])));
  const names = [];
  const placed = areas.map(({ x, y, nameWidth, levelWidth }) => {
    const half = Math.max(nameWidth, levelWidth) / 2 + 4;
    const inside = (middle) => (half * 2 <= width ? Math.min(Math.max(middle, half), width - half) : middle);
    for (const [dx, dy] of steps) {
      const middle = inside(inside(x) + dx);
      const box = [middle - nameWidth / 2, middle + nameWidth / 2, y + dy - 10, y + dy + 3];
      if (box[2] < 0 || box[3] > height || names.some((other) => meets(other, box))) continue;
      names.push(box);
      return { x: middle, y: y + dy, shown: true, level: true };
    }
    return { x: inside(x), y, shown: false, level: false };
  });
  const taken = [...names];
  placed.forEach((place, index) => {
    if (!place.shown) return;
    const half = areas[index].levelWidth / 2;
    const box = [place.x - half, place.x + half, place.y + 5, place.y + 16];
    place.level = box[3] <= height && !taken.some((other) => meets(other, box));
    if (place.level) taken.push(box);
  });
  return placed;
}

function placeAreaLabels() {
  const map = currentMap();
  const scale = state.scale || 1;
  if (!areaLabels.length || !map || scale === areaLabelScale) return;
  if (!areaLabelsMeasured) measureAreaLabels();
  if (!areaLabelsMeasured) return;
  areaLabelScale = scale;
  const onScreen = areaLabels.map((area) => ({ ...area, x: area.x * scale, y: area.y * scale }));
  layoutAreaLabels(onScreen, map.width * scale, map.height * scale).forEach((place, index) => {
    const { label, level } = areaLabels[index];
    const x = String(place.x / scale);
    label.setAttribute("x", x);
    level.setAttribute("x", x);
    label.setAttribute("y", String(place.y / scale));
    label.setAttribute("visibility", place.shown ? "visible" : "hidden");
    level.setAttribute("visibility", place.level ? "visible" : "hidden");
  });
}

// A Lumin puzzle's way through (lumin-routes.js): a dotted line from its start, through each collectible or along the
// Runaway Amber's flight, to the Amber; for a Lumin Marking, from the marking to where its Amber appears (the spot to
// look at it from). Drawn while its pin (or its Amber's) is selected, in the same map-world layer as the area borders.
const LUMIN_ROUTES = { ...(window.ANIILOGS_BLESSED_ROUTES || {}), ...(window.ANIILOGS_LUMIN_ROUTES || {}) };
// The links of lumin-routes.js, then those the map data carries (map_site_data.json's lumin_links: puzzle id -> its
// Amber ids, added by addLuminLinks when the data loads), so a game update's new pairs need no code change.
const LUMIN_LINKS = Object.fromEntries(Object.entries(window.ANIILOGS_LUMIN_LINKS || {}).map(([id, linked]) => [id, [...linked]]));
const LUMIN_GATES = window.ANIILOGS_LUMIN_GATES || {};
const LUMIN_GATE_LABELS = Object.freeze({
  time: "Time of day",
  weather: "Weather",
  tide: "Tide",
  quest: "Questline",
  hidden: "Hidden trigger",
});

// What a Lumin Amber waits for (time of day, weather, tide, a questline, a hidden trigger), as selection rows.
function luminGateRows(spawn) {
  return (LUMIN_GATES[spawn?.coordinate_key] || []).map(([type, text]) => [LUMIN_GATE_LABELS[type] || "Unlock", text]);
}

// Marking a Lumin puzzle (collection, Runaway Amber, Marking) or its Amber collected marks the other one too: finishing
// the puzzle is how that Amber is found, and the Amber is the puzzle's reward.
function setLinkedCompletion(id, completed) {
  setCompletion(id, completed);
  (LUMIN_LINKS[id] || []).forEach((linkedId) => setCompletion(linkedId, completed));
}
const mapPositionFits = new Map();

function luminRouteFor(spawn) {
  return spawn ? LUMIN_ROUTES[spawn.coordinate_key] || null : null;
}

// Map x/y to the map image's 0-1 position: a straight-line fit of this map's own pins (each pin has both).
function mapPositionFit() {
  const mapId = state.activeMapId;
  if (mapPositionFits.has(mapId)) return mapPositionFits.get(mapId);
  const fit = (pairs) => {
    const n = pairs.length;
    if (n < 2) return null;
    const mx = pairs.reduce((sum, [a]) => sum + a, 0) / n;
    const my = pairs.reduce((sum, [, b]) => sum + b, 0) / n;
    const sxx = pairs.reduce((sum, [a]) => sum + (a - mx) ** 2, 0);
    if (!sxx) return null;
    const slope = pairs.reduce((sum, [a, b]) => sum + (a - mx) * (b - my), 0) / sxx;
    return [slope, my - slope * mx];
  };
  const spawns = (state.data?.spawns || []).filter((spawn) => (
    spawn.map_id === mapId && Number.isFinite(spawn.x) && Number.isFinite(spawn.y) && spawn.normalized
  ));
  const fx = fit(spawns.map((spawn) => [spawn.x, spawn.normalized.x]));
  const fy = fit(spawns.map((spawn) => [spawn.y, spawn.normalized.y]));
  const result = fx && fy ? { fx, fy } : null;
  if (result) mapPositionFits.set(mapId, result);
  return result;
}

function renderLuminRoute() {
  const layer = els.mapRouteLayer;
  if (!layer) return;
  const map = currentMap();
  const spawn = state.selectedSpawnIndex == null ? null : state.data?.spawns[state.selectedSpawnIndex];
  const route = luminRouteFor(spawn);
  const fit = route && map?.width && map?.height ? mapPositionFit() : null;
  layer.toggleAttribute("hidden", !fit);
  if (!fit) {
    layer.replaceChildren();
    return;
  }
  layer.setAttribute("viewBox", `0 0 ${map.width} ${map.height}`);
  const points = route.points.map(([x, y]) => [
    (fit.fx[0] * x + fit.fx[1]) * map.width,
    (fit.fy[0] * y + fit.fy[1]) * map.height,
  ]);
  const line = document.createElementNS(SVG_NS, "polyline");
  line.setAttribute("class", `map-route-line map-route-${route.kind}`);
  line.setAttribute("points", points.map(([x, y]) => `${x},${y}`).join(" "));
  const stops = points.map(([x, y], index) => {
    const dot = document.createElementNS(SVG_NS, "circle");
    const end = index === points.length - 1;
    dot.setAttribute("class", index === 0 ? "map-route-start" : end ? "map-route-end" : "map-route-stop");
    dot.setAttribute("cx", String(x));
    dot.setAttribute("cy", String(y));
    dot.setAttribute("r", index === 0 || end ? "7" : "4");
    return dot;
  });
  // A Runaway Amber's path is its flight, not stops to collect: only its start and landing get a dot.
  const shown = route.kind === "runaway" ? [stops[0], stops[stops.length - 1]] : stops;
  layer.replaceChildren(line, ...shown);
}

function luminRouteSummary(route) {
  if (!route) return "";
  if (route.kind === "marking") return "Dotted line: from the marking to where its Amber appears (look at the marking from there)";
  if (route.kind === "blessing") return `Dotted line: from where ${route.aniimo || "the Blessed Aniimo"} appears to its Amber`;
  if (route.kind === "runaway") return `Dotted line: the Amber's flight from its start to where it lands${route.seconds ? ` (${route.seconds} s)` : ""}`;
  const count = route.count || Math.max(0, route.points.length - 2);
  return `Dotted line: start, then ${count} collectibles in order${route.seconds ? ` within ${route.seconds} s` : ""}, then the Amber`;
}

function currentMap() {
  if (!state.data) return null;
  return state.data.mapsById.get(state.activeMapId) || state.data.maps[0] || state.data.map;
}

function mapLabelForSpawn(spawn) {
  if (!state.data || !spawn) return "";
  return state.data.mapsById.get(spawn.map_id)?.label || "";
}

function cleanGeographicName(value, formLabel = "") {
  const formKey = String(formLabel || "").trim().toLocaleLowerCase();
  const seen = new Set();
  return String(value || "")
    .split(/\s*\/\s*/)
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => !formKey || part.toLocaleLowerCase() !== formKey)
    .filter((part) => {
      const key = part.toLocaleLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join(" / ");
}

function mapRegionForSpawn(spawn) {
  if (!state.data || !spawn) return "";
  const map = state.data.mapsById.get(spawn.map_id);
  return map?.region_label || map?.label || "";
}

function regionDetailValue(spawn) {
  if (!state.data || !spawn) return "";
  const map = state.data.mapsById.get(spawn.map_id);
  return spawn.region_name || map?.region_label || "";
}

function spawnOnActiveMap(spawn) {
  return Boolean(spawn) && spawn.map_id === state.activeMapId;
}

function activeMapItems() {
  if (!state.data) return [];
  const itemIds = state.data.itemIdsByMap.get(state.activeMapId) || new Set();
  return state.data.items.filter((item) => itemIds.has(item.item_id));
}

function activeMapSpawnEntries(itemId) {
  return (state.data.spawnsByItemId.get(itemId) || []).filter(({ spawn }) => spawnOnActiveMap(spawn));
}

function aniilogFormKey(value) {
  return String(value || "basic").trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function aniilogItemMatches(item, entry) {
  return Boolean(
    item?.is_aniimo
    && entry
    && String(item.aniimo_id || "") === String(entry.base_id || "")
    && aniilogFormKey(item.form_key) === aniilogFormKey(entry.form_key),
  );
}

// A species' Alpha and Omega are map items of their own (form_key "alpha" / "omega"). They have no Aniilog form: their
// place counts as the Basic Form's, and for some species it is the only one. The form's own pins come first.
function aniilogLocateItems(mapItems, entry) {
  const own = mapItems.filter((item) => aniilogItemMatches(item, entry));
  if (aniilogFormKey(entry?.form_key) !== "basic") return own;
  return [...own, ...["alpha", "omega"].flatMap((tier) => (
    mapItems.filter((item) => aniilogItemMatches(item, { ...entry, form_key: tier }))
  ))];
}

function applyAniilogLocate(entry, finalAttempt = false) {
  const matches = aniilogLocateItems(activeMapItems(), entry);
  if (!matches.length) {
    if (finalAttempt) {
      state.pendingAniilogLocate = null;
      clearSelectionDetails("No confirmed spawn for this form is available on the selected map.");
    }
    return false;
  }

  showLocatedPoints([]);
  activeMapItems().filter((item) => item.is_aniimo).forEach((item) => state.enabled.delete(item.item_id));
  matches.forEach((item) => state.enabled.add(item.item_id));
  state.activeLayer = "aniimo";
  state.search = [];
  els.searchInput.value = "";
  renderItems();
  refreshVisibility();

  const firstMatch = matches[0];
  const spawnEntry = activeMapSpawnEntries(firstMatch.item_id).find(({ spawn }) => spawnMatches(spawn))
    || activeMapSpawnEntries(firstMatch.item_id)[0];
  if (spawnEntry) {
    state.locatedSpawnIndex = spawnEntry.index;
    selectSpawn(spawnEntry.index);
    focusSpawn(spawnEntry.spawn);
  }
  state.pendingAniilogLocate = null;
  return true;
}

function applyPendingAniilogLocate(finalAttempt = false) {
  if (!state.pendingAniilogLocate) return false;
  return applyAniilogLocate(state.pendingAniilogLocate, finalAttempt);
}

function locateAniilogEntry(entry) {
  if (!entry || !Array.isArray(entry.map_ids) || !entry.map_ids.length) return;
  state.pendingAniilogLocate = entry;
  const mapId = entry.map_ids.includes(state.activeMapId)
    ? state.activeMapId
    : entry.map_ids.find((candidate) => state.data?.mapsById.has(candidate));
  if (!mapId) {
    state.pendingAniilogLocate = null;
    return;
  }
  setSidebarView("map");
  if (mapId !== state.activeMapId) {
    switchMap(mapId);
  }
  if (datasetForMap(mapId)) applyPendingAniilogLocate(true);
}

function itemlogTargetForMap(entry, mapId) {
  const targets = Array.isArray(entry?.map_targets) ? entry.map_targets : [];
  return targets.find((target) => target?.map_id === mapId) || null;
}

function applyItemlogLocate(entry, finalAttempt = false) {
  const target = itemlogTargetForMap(entry, state.activeMapId);
  const item = target
    ? activeMapItems().find((candidate) => candidate.item_id === target.map_item_id)
    : null;
  if (!target || !item) {
    if (finalAttempt) {
      state.pendingItemlogLocate = null;
      clearSelectionDetails("No confirmed fixed pickup is available on the selected map.");
    }
    return false;
  }

  showLocatedPoints([]);
  activeMapItems()
    .filter((candidate) => candidate.layer_id === target.layer_id)
    .forEach((candidate) => setItemSelection(candidate.item_id, false));
  setItemSelection(item.item_id, true);
  state.activeLayer = target.layer_id || item.layer_id || "items";
  state.search = [];
  els.searchInput.value = "";
  renderItems();
  refreshVisibility();

  const spawnEntries = activeMapSpawnEntries(item.item_id);
  const spawnEntry = spawnEntries.find(({ spawn }) => (
    target.coordinate_key && spawn.coordinate_key === target.coordinate_key
  )) || spawnEntries.find(({ spawn }) => spawnMatches(spawn)) || spawnEntries[0];
  if (spawnEntry) {
    state.locatedSpawnIndex = spawnEntry.index;
    selectSpawn(spawnEntry.index);
    focusSpawn(spawnEntry.spawn);
  }
  state.pendingItemlogLocate = null;
  return true;
}

function applyPendingItemlogLocate(finalAttempt = false) {
  if (!state.pendingItemlogLocate) return false;
  if (state.pendingItemlogLocate.places) return applyItemPlacesLocate(state.pendingItemlogLocate.places);
  return applyItemlogLocate(state.pendingItemlogLocate, finalAttempt);
}

function locateItemlogEntry(entry, chosenTarget = null) {
  // A chosen target narrows the pending locate to that one marker.
  if (chosenTarget) entry = { ...entry, map_targets: [chosenTarget] };
  const targets = Array.isArray(entry?.map_targets) ? entry.map_targets : [];
  if (!targets.length) return;
  state.pendingItemlogLocate = entry;
  const target = itemlogTargetForMap(entry, state.activeMapId)
    || targets.find((candidate) => state.data?.mapsById.has(candidate?.map_id));
  if (!target?.map_id) {
    state.pendingItemlogLocate = null;
    return;
  }
  setSidebarView("map");
  if (target.map_id !== state.activeMapId) {
    switchMap(target.map_id);
  }
  if (datasetForMap(target.map_id)) applyPendingItemlogLocate(true);
}

function applyBossLocate(boss, finalAttempt = false) {
  // (An Omega of the Whisperwake Isles has no Aniimo pin, only the pin of its first-clear reward.)
  const item = activeMapItems().find((candidate) => candidate.item_id === boss?.item_id);
  if (!item) {
    if (finalAttempt) {
      state.pendingBossLocate = null;
      clearSelectionDetails("No confirmed map marker is available for this boss encounter.");
    }
    return false;
  }

  showLocatedPoints([]);
  activeMapItems().filter((candidate) => candidate.is_aniimo).forEach((candidate) => {
    state.enabled.delete(candidate.item_id);
  });
  setItemSelection(item.item_id, true);
  state.activeLayer = item.is_aniimo ? "aniimo" : item.layer_id;
  state.search = [];
  els.searchInput.value = "";
  renderItems();
  refreshVisibility();

  const spawnEntries = activeMapSpawnEntries(item.item_id);
  const spawnEntry = spawnEntries.find(({ spawn }) => (
    boss.coordinate_key && spawn.coordinate_key === boss.coordinate_key
  )) || spawnEntries.find(({ spawn }) => (
    Number.isFinite(Number(boss.x))
    && Number.isFinite(Number(boss.y))
    && Math.abs(Number(spawn.x) - Number(boss.x)) < 1
    && Math.abs(Number(spawn.y) - Number(boss.y)) < 1
  )) || spawnEntries[0];

  if (spawnEntry) {
    state.locatedSpawnIndex = spawnEntry.index;
    selectSpawn(spawnEntry.index);
    focusSpawn(spawnEntry.spawn);
  }
  state.pendingBossLocate = null;
  return true;
}

function applyPendingBossLocate(finalAttempt = false) {
  if (!state.pendingBossLocate) return false;
  return applyBossLocate(state.pendingBossLocate, finalAttempt);
}

// A spot with no marker of its own (e.g. a research objective's tracking point) is shown by
// centring the map on its normalized position.
// Dots for places that are no pins. They go when other places are shown, the filter is reset or the map is changed.
function showLocatedPoints(points) {
  els.mapSectionShortcutLayer.querySelectorAll(".map-located-point").forEach((dot) => dot.remove());
  if (!points.length) return;
  els.mapSectionShortcutLayer.hidden = false;
  els.mapSectionShortcutLayer.append(...points.map((point) => {
    const dot = document.createElement("span");
    dot.className = `map-located-point${points.length > 1 ? " is-one-of-many" : ""}`;
    dot.dataset.normalizedX = String(point.normalized.x);
    dot.dataset.normalizedY = String(point.normalized.y);
    dot.title = point.label || "Location";
    dot.locatedPoint = point;
    return dot;
  }));
}

// A tap on the map opens the card of the dot under it. The map itself takes every touch (to drag and pinch), so the
// dots get none of their own.
function tapLocatedPoint(clientX, clientY) {
  let nearest = null;
  let best = pinHitSize() / 2;
  els.mapSectionShortcutLayer.querySelectorAll(".map-located-point").forEach((dot) => {
    const box = dot.getBoundingClientRect();
    const distance = Math.hypot(box.left + box.width / 2 - clientX, box.top + box.height / 2 - clientY);
    if (distance < best) [nearest, best] = [dot.locatedPoint, distance];
  });
  if (nearest) showPointCard(nearest);
}

// The card of a place that is no pin: its name and coordinates.
function showPointCard(point) {
  dismissSelection();
  state.locatedPoint = point;
  [els.selectionDetail, els.mobileSelectionDetail].forEach((detail) => renderPointSelectionDetail(detail, point));
  setDesktopSelectionVisible(true);
  updateMobileSelectionPanel();
}

function applyPendingPointLocate() {
  const point = state.pendingPointLocate;
  if (!point || point.map_id !== state.activeMapId || !point.normalized) return false;
  showLocatedPoints([point]);
  focusSpawn({ normalized: point.normalized });
  showPointCard(point);
  state.pendingPointLocate = null;
  return true;
}

function locateMapPoint(point) {
  if (!point?.map_id || !point.normalized) return;
  state.pendingPointLocate = point;
  setSidebarView("map");
  if (point.map_id !== state.activeMapId) {
    switchMap(point.map_id);
  }
  if (datasetForMap(point.map_id)) applyPendingPointLocate();
}

function locateBossVariant(boss) {
  if (!boss?.map_id || !boss?.item_id) return;
  state.pendingBossLocate = boss;
  setSidebarView("map");
  if (boss.map_id !== state.activeMapId) {
    switchMap(boss.map_id);
  }
  if (datasetForMap(boss.map_id)) applyPendingBossLocate(true);
}

function areaDetailValue(spawn) {
  return cleanGeographicName(
    spawn.large_area_name || spawn.level_area_name || spawn.area_name || "",
    spawn.form_label,
  );
}

// The area's name in the page's language, by the text id the game gives the area (its English alone can be another
// text's too). areaDetailValue stays the English name: saved tracking entries and comparisons use it.
function areaShownName(spawn) {
  const name = areaDetailValue(spawn);
  return name && name === spawn.large_area_name ? window.AniipediaI18n.translateUid(spawn.large_area_name_uid, name) : name;
}

function trackingEntryForSpawn(spawn, item) {
  if (!isTrackableOverworldItem(spawn, item) || !item) return null;
  const map = state.data?.mapsById.get(spawn.map_id);
  return {
    id: trackingIdForSpawn(spawn),
    map_id: spawn.map_id,
    map_label: map?.label || spawn.map_id,
    scene_id: String(spawn.scene_id || ""),
    item_id: spawn.item_id,
    display_name: spawn.display_name || item.display_name || spawn.item_id,
    icon: item.icon || "",
    coordinate_key: spawn.coordinate_key || "",
    x: Number(spawn.x),
    y: Number(spawn.y),
    area_name: areaDetailValue(spawn),
    respawn_seconds: respawnSecondsForSpawn(spawn, item),
    respawn_label: respawnLabelForSpawn(spawn, item),
    respawn_source: respawnSourceForSpawn(spawn),
    respawn_confidence: String(spawn.respawn_confidence || "").trim(),
    started_at: null,
  };
}

function trackingReadyAt(entry) {
  const startedAt = timestampFor(entry?.started_at);
  return startedAt && startedAt > 0
    ? startedAt + positiveInteger(entry.respawn_seconds) * 1000
    : null;
}

function renderSyncCallout(title, message, action) {
  const callout = document.createElement("div");
  callout.className = "sync-callout";
  if (action?.danger) callout.classList.add("sync-error");

  const heading = document.createElement("strong");
  heading.textContent = title;
  const description = document.createElement("p");
  description.textContent = message;
  callout.append(heading, description);

  if (action?.label && typeof action.onClick === "function") {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = action.label;
    button.disabled = Boolean(action.disabled);
    button.addEventListener("click", action.onClick);
    callout.append(button);
  }
  return callout;
}

function refreshAccountViews() {
  renderTracking();
  renderChecklist();
  renderSettings();
  if (state.data && state.selectedSpawnIndex !== null) {
    selectSpawn(state.selectedSpawnIndex);
  }
}

function updateLocalStorageError(error) {
  state.localStorageError = error instanceof Error
    ? error.message
    : String(error || "Browser storage is unavailable.");
}

function normalizeThemeId(value, { allowCustom = true } = {}) {
  const id = String(value || "").trim().toLowerCase();
  if (Object.hasOwn(THEME_PRESETS, id)) return id;
  if (allowCustom && id === "custom") return id;
  return "default";
}

function normalizeHexColor(value, fallback) {
  const source = String(value || "").trim();
  const expanded = source.match(/^#([0-9a-f]{3})$/i)
    ? `#${source.slice(1).split("").map((part) => part + part).join("")}`
    : source;
  return /^#[0-9a-f]{6}$/i.test(expanded) ? expanded.toLowerCase() : fallback;
}

function normalizeThemeColors(value, fallback = DEFAULT_CUSTOM_THEME) {
  const source = value && typeof value === "object" ? value : {};
  return Object.fromEntries(THEME_COLOR_FIELDS.map((field) => [
    field.id,
    normalizeHexColor(source[field.id], fallback[field.id]),
  ]));
}

function showCollectedPreference(preferences) {
  return Number(preferences?.showCollectedVersion) >= 2 ? Boolean(preferences.showCollected) : true;
}

function pickedLanguage(preferences) {
  return preferences?.language ? window.AniipediaI18n.normalizeLocale(preferences.language) : "";
}

// saved since this page loaded, perhaps: picked in the header, or brought from the account (theme-shell.js, which then
// reloads the page). It wins over what this page read at its start and over the progress on the account.
function savedLanguage() {
  try {
    return pickedLanguage(JSON.parse(window.localStorage.getItem(PROGRESS_STORAGE_KEYS.current.preferences) || "{}"));
  } catch {
    return "";
  }
}

// English in an older saved progress was no pick: every first visit used to save it
function progressLanguage(progress) {
  const language = pickedLanguage(progress?.preferences);
  return language === "en" ? "" : language;
}

function shownLanguage() {
  return state.preferences.language || window.AniipediaI18n.readPreferredLocale();
}

function defaultPreferences() {
  return {
    ...DEFAULT_PREFERENCES,
    customTheme: normalizeThemeColors(DEFAULT_CUSTOM_THEME),
  };
}

function normalizeDesktopSelectionPlacement(value) {
  const placement = String(value || "").trim().toLowerCase();
  return DESKTOP_SELECTION_PLACEMENTS.has(placement) ? placement : "top-right";
}

function normalizeSelectionDefaultState(value) {
  const selectionState = String(value || "").trim().toLowerCase();
  return SELECTION_DEFAULT_STATES.has(selectionState) ? selectionState : "expanded";
}

function normalizeSelectionFloatingPosition(value) {
  if (!value || typeof value !== "object") return null;
  const x = Number(value.x);
  const y = Number(value.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return {
    x: Math.min(1, Math.max(0, x)),
    y: Math.min(1, Math.max(0, y)),
  };
}

function normalizedSelectionPlacementPreference(preferences) {
  const placement = normalizeDesktopSelectionPlacement(preferences?.mapSelectionPlacement);
  const popupVersion = Number(preferences?.mapSelectionPopupVersion) || 0;
  // Top right was the old implicit default. Move untouched/default profiles
  // to the click-anchored popup while preserving other chosen placements.
  if (popupVersion < 2 && placement === "top-right") return "floating";
  return placement;
}

function hexColorRgb(value) {
  const normalized = normalizeHexColor(value, "#000000");
  return [1, 3, 5].map((offset) => Number.parseInt(normalized.slice(offset, offset + 2), 16));
}

function themeColorsFor(id, customColors = state.preferences.customTheme) {
  const themeId = normalizeThemeId(id);
  if (themeId === "custom") return normalizeThemeColors(customColors);
  return normalizeThemeColors(THEME_PRESETS[themeId].colors, THEME_PRESETS.default.colors);
}

function setThemeVariables(element, colors) {
  const normalized = normalizeThemeColors(colors, THEME_PRESETS.default.colors);
  const [backgroundR, backgroundG, backgroundB] = hexColorRgb(normalized.background);
  const [panelR, panelG, panelB] = hexColorRgb(normalized.surface);
  const [primaryR, primaryG, primaryB] = hexColorRgb(normalized.primary);
  const [highlightR, highlightG, highlightB] = hexColorRgb(normalized.highlight);
  const properties = {
    "--background": normalized.background,
    "--background-2": normalized.backgroundAlt,
    "--background-rgb": `${backgroundR}, ${backgroundG}, ${backgroundB}`,
    "--panel": normalized.surface,
    "--panel-2": normalized.surfaceRaised,
    "--line": normalized.border,
    "--text": normalized.text,
    "--muted": normalized.muted,
    "--accent": normalized.primary,
    "--accent-strong": normalized.secondary,
    "--accent-2": normalized.highlight,
    "--panel-rgb": `${panelR}, ${panelG}, ${panelB}`,
    "--accent-rgb": `${primaryR}, ${primaryG}, ${primaryB}`,
    "--accent-2-rgb": `${highlightR}, ${highlightG}, ${highlightB}`,
  };
  Object.entries(properties).forEach(([property, value]) => element.style.setProperty(property, value));
  return normalized;
}

function applyThemePreference() {
  const id = normalizeThemeId(state.preferences.theme);
  const colors = themeColorsFor(id, state.preferences.customTheme);
  state.preferences.theme = id;
  state.preferences.customTheme = normalizeThemeColors(state.preferences.customTheme);
  document.documentElement.dataset.theme = id;
  document.documentElement.dataset.themeMotif = id === "custom" ? "custom" : THEME_PRESETS[id].motif;
  const [red, green, blue] = hexColorRgb(colors.background);
  document.documentElement.style.colorScheme = ((red * 299 + green * 587 + blue * 114) / 1000) >= 150
    ? "light"
    : "dark";
  setThemeVariables(document.documentElement, colors);
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.content = colors.surface;
  window.AniiLogsTheme?.syncControls(id);
}

window.addEventListener("aniilogs:themechange", (event) => {
  if (!event.detail?.theme || !state?.preferences) return;
  state.preferences.theme = normalizeThemeId(event.detail.theme);
  if (state.preferences.theme === "custom") {
    state.preferences.customTheme = normalizeThemeColors(event.detail.colors);
  }
  applyThemePreference();
  persistLocalTracking();
});

function loadLocalTracking() {
  state.localStorageError = "";
  try {
    const snapshot = window.AniiLogsProgressStorage.readLocalSnapshot(
      window.localStorage,
      PROGRESS_STORAGE_KEYS,
    );
    state.localSnapshotPresent = snapshot.present;
    const trackingEntries = snapshot.tracking;
    const completedEntries = snapshot.completed;
    const preferences = snapshot.preferences;
    const normalizedTracking = Array.isArray(trackingEntries)
      ? trackingEntries.map(normalizeTrackingEntry).filter(Boolean)
      : [];
    state.tracking = new Map(normalizedTracking.map((entry) => [entry.id, entry]));
    state.completed = new Set(Array.isArray(completedEntries)
      ? completedEntries.map((entry) => String(entry || "").trim()).filter(Boolean)
      : []);
    state.completedChanges = window.AniiLogsProgressStorage.completionChanges(snapshot.completedChanges);
    state.preferences = {
      ...defaultPreferences(),
      showMagicAttack: Boolean(preferences?.showMagicAttack),
      showCollected: showCollectedPreference(preferences),
      showCollectedVersion: 2,
      developerMode: Boolean(preferences?.developerMode),
      showBetaItems: Boolean(preferences?.showBetaItems),
      language: pickedLanguage(preferences),
      theme: normalizeThemeId(preferences?.theme),
      mapSelectionPlacement: normalizedSelectionPlacementPreference(preferences),
      mapSelectionPopupVersion: 2,
      mapSelectionDefaultState: normalizeSelectionDefaultState(preferences?.mapSelectionDefaultState),
      mapSelectionFloatingPosition: normalizeSelectionFloatingPosition(preferences?.mapSelectionFloatingPosition),
      customTheme: normalizeThemeColors(preferences?.customTheme),
    };
    if (snapshot.shouldMigrate || Number(preferences?.mapSelectionPopupVersion) < 2 || !(Number(preferences?.showCollectedVersion) >= 2)) {
      persistLocalTracking({ sync: false });
    }
  } catch (error) {
    state.tracking = new Map();
    state.completed = new Set();
    state.completedChanges = {};
    state.preferences = defaultPreferences();
    updateLocalStorageError(error);
  }
}

function persistLocalTracking({ sync = true } = {}) {
  state.preferences.language = savedLanguage() || state.preferences.language;
  try {
    window.AniiLogsProgressStorage.writeLocalSnapshot(
      window.localStorage,
      PROGRESS_STORAGE_KEYS,
      {
        tracking: [...state.tracking.values()],
        completed: [...state.completed],
        completedChanges: state.completedChanges,
        preferences: state.preferences,
      },
    );
    state.localStorageError = "";
    state.localSnapshotPresent = true;
    if (sync) scheduleCloudProgressUpload();
    return true;
  } catch (error) {
    updateLocalStorageError(error);
    if (sync) scheduleCloudProgressUpload();
    return false;
  }
}

// Each save writes all of this tab's progress, so a tab has to know what another one saved, or it would undo it.
function followOtherTabs(event) {
  const { tracking, completed, completedChanges } = PROGRESS_STORAGE_KEYS.current;
  if (![tracking, completed, completedChanges].includes(event.key)) return;
  // (only a reset takes a list away; kept here, the next save would bring it back)
  const reset = event.newValue === null;
  if (event.key === completed && !reset) return;
  try {
    if (reset && event.key !== tracking) {
      state.completed = new Set();
      state.completedChanges = {};
      forgetChecklistTicks();
      refreshLuminCompletionViews();
      if (state.data) refreshVisibility();
      return;
    }
    const saved = window.AniiLogsProgressStorage.readLocalSnapshot(window.localStorage, PROGRESS_STORAGE_KEYS);
    if (event.key === tracking) {
      state.tracking = new Map(saved.tracking.map(normalizeTrackingEntry).filter(Boolean).map((entry) => [entry.id, entry]));
      renderTracking();
      updateRespawnBell();
      return;
    }
    // (written last, after the ticks themselves)
    const merged = window.AniiLogsProgressStorage.mergeCompletion(
      { completed: [...state.completed], completedChanges: state.completedChanges }, saved);
    state.completed = new Set(merged.completed);
    state.completedChanges = merged.completedChanges;
    if (carryOldCompletionTicks()) persistLocalTracking();
    refreshLuminCompletionViews();
    if (state.data) refreshVisibility();
  } catch (error) {
    console.error("Could not follow another tab's progress", error);
  }
}

// The ids an entry or a map pin had before (legacy_completion_ids), by its current one. Filled as the checklist and each
// map load.
const OLD_COMPLETION_IDS = new Map();

function rememberOldCompletionIds(id, oldIds) {
  const currentId = String(id || "").trim();
  const old = (Array.isArray(oldIds) ? oldIds : []).map((oldId) => String(oldId || "").trim()).filter((oldId) => oldId && oldId !== currentId);
  // (a pin on a cave floor and its pin above name the same ones)
  if (currentId && old.length) OLD_COMPLETION_IDS.set(currentId, [...new Set([...(OLD_COMPLETION_IDS.get(currentId) || []), ...old])]);
}

// Ticks kept under an old id move to the current one. Says whether anything changed; the caller saves.
function carryOldCompletionTicks() {
  let changed = false;
  OLD_COMPLETION_IDS.forEach((oldIds, currentId) => {
    if (state.completed.has(currentId)) return;
    const tickedOldIds = oldIds.filter((oldId) => state.completed.has(oldId));
    if (!tickedOldIds.length) return;
    // The old id keeps its tick, so an untick of the new one since then has to win, or it would come back here at
    // every load. The old id is cleared with it, at that untick's time: the desktop app sees the ids without times.
    // The tick carried over keeps the old one's time.
    const tickedAt = Math.max(...tickedOldIds.map((oldId) => state.completedChanges[oldId]?.[1] || 0));
    const lastChange = state.completedChanges[currentId];
    if (lastChange?.[0] === 0 && lastChange[1] >= tickedAt) {
      tickedOldIds.forEach((oldId) => {
        state.completed.delete(oldId);
        state.completedChanges[oldId] = [0, lastChange[1]];
      });
    } else {
      state.completed.add(currentId);
      if (tickedAt) state.completedChanges[currentId] = [1, tickedAt];
    }
    changed = true;
  });
  return changed;
}

function migrateChecklistCompletionIds(checklistData) {
  [
    ...(Array.isArray(checklistData?.entries) ? checklistData.entries : []),
    ...(Array.isArray(checklistData?.special_entries) ? checklistData.special_entries : []),
    ...(window.ANIILOGS_SANCTUM_LUMIN || []),
    ...(window.ANIILOGS_MORPHLING_LUMIN || []),
  ].forEach((entry) => (entry?.completion_states || []).forEach((completionState) => (
    rememberOldCompletionIds(completionState?.id, completionState?.legacy_completion_ids)
  )));
  if (carryOldCompletionTicks()) persistLocalTracking();
}

function migratePinCompletionIds(spawns) {
  const pins = (Array.isArray(spawns) ? spawns : []).filter((spawn) => spawn?.legacy_completion_ids?.length);
  if (!pins.length) return;
  pins.forEach((spawn) => rememberOldCompletionIds(spawnCompletionId(spawn), spawn.legacy_completion_ids));
  if (carryOldCompletionTicks()) persistLocalTracking();
}

function cloudProgressPayload() {
  return {
    schemaVersion: 1,
    tracking: [...state.tracking.values()],
    completed: [...state.completed],
    completedChanges: state.completedChanges,
    preferences: state.preferences,
  };
}

// Sets or clears one completion flag and logs when, so the newest change wins when devices and the desktop app merge.
// Clearing one clears the entry's old ids too: whoever reads those as well would still take it as done.
function setCompletion(id, completed) {
  const completionId = String(id || "").trim();
  if (!completionId) return;
  const now = Date.now();
  if (completed) {
    state.completed.add(completionId);
    state.completedChanges[completionId] = [1, now];
    return;
  }
  [completionId, ...(OLD_COMPLETION_IDS.get(completionId) || [])].forEach((clearedId) => {
    state.completed.delete(clearedId);
    state.completedChanges[clearedId] = [0, now];
  });
}

function authSessionToken() {
  try {
    return String(window.localStorage.getItem(AUTH_SESSION_STORAGE_KEY) || "");
  } catch {
    return "";
  }
}

function clearAuthSession() {
  developerAccountWrites.invalidate();
  try {
    window.localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
  } catch {
    // Storage denial already leaves this page signed out.
  }
  state.cloudSyncAuthenticated = false;
  state.developerModeAvailable = false;
  state.canGrantRoles = false;
  state.canGrantAdministrator = false;
  state.developerAccounts = [];
  state.developerAccountsLoaded = false;
  state.developerAccountsLoading = false;
  state.developerAccountsRequestId += 1;
  state.developerAccountsOwnerId = "";
  state.developerAccountsError = "";
  state.developerAccountsTruncated = false;
  state.developerAccountSearch = "";
  state.developerRoleBusyId = "";
  applyDeveloperVisibility();
}

async function apiFetch(path, options = {}) {
  if (!API_URL) throw new Error("AniiLogs account API is not configured.");
  const headers = new Headers(options.headers || {});
  const token = authSessionToken();
  if (token) headers.set("authorization", `Bearer ${token}`);
  return fetch(`${API_URL}${path}`, { ...options, credentials: "omit", headers });
}

// Developer Mode overlays: unreleased / unverified records that never ship in public files. The API serves
// them from /api/dev-content/<module>/... only to a developer account with server-acknowledged Developer
// Mode. With Developer Mode off nothing is fetched and every module renders its public data unchanged.

function developerContentAllowed() {
  return developerModeEnabled() && state.cloudSyncAuthenticated && Boolean(authSessionToken());
}

function validDeveloperOverlay(data, module) {
  return data?.schema === DEVELOPER_OVERLAY_SCHEMA && data.module === module && Array.isArray(data.records)
    && data.records.every((record) => record && typeof record === "object"
      && Object.hasOwn(DEVELOPER_AVAILABILITY, record.availability)
      && (record.op === "append" || record.op === "patch") && typeof record.target === "string");
}

// Resolves to the module's overlay ({schema, module, source_build, records}) or null.
function loadDeveloperOverlay(module, file = "overlay.json") {
  if (!developerContentAllowed()) return Promise.resolve(null);
  const key = `${module}/${file}`;
  if (!developerOverlays.has(key)) {
    developerOverlays.set(key, apiFetch(`/dev-content/${key}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => (validDeveloperOverlay(data, module) ? data : null))
      .catch(() => null));
  }
  return developerOverlays.get(key);
}

// <img>/<video> cannot send the session header, so dev-only assets are fetched here and shown via blob: URLs.
function developerAssetUrl(path) {
  if (!developerContentAllowed() || !/^[a-z0-9-]+\/assets\/[\w.-]+\.(?:png|webp|jpe?g|mp4)$/u.test(path)) {
    return Promise.resolve(null);
  }
  if (!developerAssetUrls.has(path)) {
    developerAssetUrls.set(path, apiFetch(`/dev-content/${path}`)
      .then((response) => (response.ok ? response.blob() : null))
      .then((blob) => (blob ? URL.createObjectURL(blob) : null))
      .catch(() => null));
  }
  return developerAssetUrls.get(path);
}

function resetDeveloperOverlays() {
  developerOverlays.clear();
  for (const pending of developerAssetUrls.values()) {
    void pending.then((url) => url && URL.revokeObjectURL(url));
  }
  developerAssetUrls.clear();
}

// Applies overlay records to a collection: "append" adds whole entries; "patch" finds one entry by every
// key in `match` and appends to its array fields (e.g. detail_rows). Added data carries its availability.
function applyDeveloperOverlay(collection, records) {
  const out = [...collection];
  for (const record of records) {
    const tag = { availability: record.availability, availability_note: record.availability_note || "" };
    if (record.op === "append" && record.value && typeof record.value === "object") {
      out.push({ ...record.value, ...tag });
    } else if (record.op === "patch" && record.match && record.append) {
      const index = out.findIndex((entry) => Object.entries(record.match).every(([k, v]) => entry?.[k] === v));
      if (index < 0) continue;
      const entry = { ...out[index] };
      for (const [field, values] of Object.entries(record.append)) {
        if (!Array.isArray(values)) continue;
        entry[field] = [...(Array.isArray(entry[field]) ? entry[field] : []),
          ...values.map((value) => (value && typeof value === "object" ? { ...value, ...tag } : value))];
      }
      out[index] = entry;
    }
  }
  return out;
}

function developerAvailabilityBadge(availability, note = "") {
  const label = DEVELOPER_AVAILABILITY[availability];
  if (!label) return null;
  const badge = document.createElement("span");
  badge.className = `availability-badge is-${availability}`;
  badge.textContent = label;
  if (note) badge.title = note;
  return badge;
}

// Aniilog and checklist overlays: whole extra entries (Unreleased / Unverified) kept apart from the public
// data, so public totals never change. Their own art comes from dev/<module>/assets/ as blob: URLs.
const developerEntries = { aniilog: [], checklist: [] };

async function resolveDeveloperAssets(value) {
  if (typeof value === "string") {
    return /^[a-z0-9-]+\/assets\//u.test(value) ? (await developerAssetUrl(value)) || "" : value;
  }
  if (Array.isArray(value)) return Promise.all(value.map(resolveDeveloperAssets));
  if (value && typeof value === "object") {
    return Object.fromEntries(await Promise.all(Object.entries(value)
      .map(async ([key, item]) => [key, await resolveDeveloperAssets(item)])));
  }
  return value;
}

async function loadModuleDeveloperEntries(module) {
  const overlay = await loadDeveloperOverlay(module);
  if (!overlay) return [];
  const records = overlay.records.filter((record) => record.target === "entries" && record.op === "append");
  return Promise.all(applyDeveloperOverlay([], records).map(resolveDeveloperAssets));
}

// Runs whenever Developer Mode access changes: loads the overlays, or drops them so only public data shows.
async function refreshModuleDeveloperEntries() {
  if (developerContentAllowed()) {
    const [aniilog, checklist] = await Promise.all(["aniilog", "checklist"].map(loadModuleDeveloperEntries));
    if (!developerContentAllowed()) return;
    developerEntries.aniilog = aniilog.map((entry) => (entry.video && !entry.showcase_variants ? {
      ...entry,
      showcase_variants: [{
        id: "common", rarity_id: "0", label: "Common", video: entry.video, video_layout: entry.video_layout,
        renderSource: "shipped-petmanual", renderVerified: true,
      }],
    } : entry));
    developerEntries.checklist = checklist;
  } else {
    developerEntries.aniilog = [];
    developerEntries.checklist = [];
  }
  if (isCatalogView()) renderCatalogPreview();
  if (state.checklistData) renderChecklist();
}

// Overlay entries (availability "unreleased" / "unverified") are shown but never counted. Item-log's public
// entries have an availability object of their own ({ status }), which does not make them overlay entries.
function isDeveloperOverlayEntry(entry) {
  return typeof entry?.availability === "string" && Object.hasOwn(DEVELOPER_AVAILABILITY, entry.availability);
}

function countedEntries(entries) {
  return entries.filter((entry) => !isDeveloperOverlayEntry(entry)).length;
}

// Serialize same-account progress writes with a fresh, same-value Dev Mode ACK.
// This is client sequencing only; the API and private gateway remain authorities.
function createDeveloperModeAccountWrites({ getContext, requestMode, writeProgress }) {
  let tail = Promise.resolve(), ownerVersion = 0, modeVersion = 0;
  const capture = () => ({ ...getContext(), ownerVersion, modeVersion });
  const sameOwner = context => {
    const now = getContext();
    return context.authenticated === true && now.authenticated === true && context.ownerId
      && context.token && context.ownerVersion === ownerVersion
      && context.ownerId === now.ownerId && context.token === now.token;
  };
  const current = (context, enabled) => sameOwner(context) && context.modeVersion === modeVersion
    && getContext().selectedMode === enabled && (!enabled || getContext().available === true);
  const enqueue = task => {
    const job = tail.catch(() => {}).then(task);
    tail = job.catch(() => {});
    return job;
  };
  async function withMode(enabled, afterAck = async value => value) {
    if (typeof enabled !== "boolean") throw Error("An explicit Developer mode selection is required.");
    const context = capture();
    const check = () => {
      if (!current(context, enabled)) {
        const error = Error("Developer account or mode changed. Reopen the preview from your current account.");
        error.superseded = true;
        throw error;
      }
    };
    return enqueue(async () => {
      try {
        check();
        for (let attempt = 0; attempt < 3; attempt++) {
          const response = await requestMode(enabled);
          check();
          if (response.status === 409 && attempt < 2) continue;
          if (!response.ok) throw Error("Server Developer mode could not be acknowledged. Please sign in again or retry.");
          const result = await response.json();
          check();
          if (result.ok !== true || result.purpose !== "aniilogs-dev-source-model-uid"
            || result.devModeEnabled !== enabled || !Number.isSafeInteger(result.serverDevModeRevision)
            || result.serverDevModeRevision < 1) throw Error("Server Developer mode acknowledgement was invalid.");
          // Hold the account-write lease through ticket creation and handoff.
          return await afterAck(result, check);
        }
      } catch (error) {
        check(); // A late response must not affect a different account/selection.
        throw error;
      }
    });
  }
  return Object.freeze({
    withMode,
    setMode: enabled => withMode(enabled),
    modeChanged() { modeVersion++; },
    invalidate() { ownerVersion++; modeVersion++; },
    uploadProgress() {
      const context = capture();
      return enqueue(async () => {
        if (!sameOwner(context)) return;
        // Capture the LATEST snapshot only after older writes and ACKs settle.
        return writeProgress(() => sameOwner(context));
      });
    },
  });
}

const developerAccountWrites = createDeveloperModeAccountWrites({
  getContext: () => ({ ownerId: state.developerAccountsOwnerId, token: authSessionToken(),
    authenticated: state.cloudSyncAuthenticated, available: state.developerModeAvailable,
    selectedMode: Boolean(state.preferences.developerMode) }),
  requestMode: enabled => apiFetch("/dev-preview/source-model-uid/mode", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ enabled }),
  }),
  writeProgress: async current => {
    if (state.cloudSyncHydrating || !current()) return;
    const response = await apiFetch(progressPath("/progress"), { method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ progress: cloudProgressPayload() }) });
    if (!current()) return;
    if (response.status === 401) clearAuthSession();
    else noteCloudSyncTooBig(response.status === 413);
    if (response.status !== 401 && !response.ok) throw Error(`Cloud progress returned ${response.status}`);
  },
});

function rawViewerSelectionFieldsV73604(context){
 const fail=()=>{throw Error('Selected Aniimo appearance is unsupported by the developer preview.');};
 if(!context||typeof context!=='object'||Array.isArray(context)||Object.keys(context).length!==2||
   !Object.hasOwn(context,'choice')||!Object.hasOwn(context,'gender')||typeof context.choice!=='string'||
   !/^[0-9]{7,9}:(?:common|style-(?:0[0-9]|1[0-2]))$/u.test(context.choice)||!['male','female'].includes(context.gender))fail();
 // The existing redeem endpoint still checks the original 577-key/female catalog.
 return Object.freeze({choice:context.choice,mode:'lit',gender:context.gender});
}
function parseMainViewerResumeV73604(href){
 const url=new URL(href),params=url.searchParams,hadRequest=params.has('resumeViewer');
 if(!hadRequest)return Object.freeze({hadRequest:false,context:null,cleanUrl:url.href});
 const choices=params.getAll('resumeViewer'),genders=params.getAll('gender');let context=null;
 if(choices.length===1&&genders.length===1&&choices[0].length<=32&&genders[0].length<=6){
  try{const fields=rawViewerSelectionFieldsV73604({choice:choices[0],gender:genders[0]});context=Object.freeze({choice:fields.choice,gender:fields.gender});}catch{}
 }
 params.delete('resumeViewer');params.delete('gender');
 return Object.freeze({hadRequest:true,context,cleanUrl:url.href});
}
function createMainViewerResumeV73604({parsed,doc,authorized,openPreview}={}){
 let attempted=false,node=null,button=null;
 const status=message=>{
  if(!parsed.hadRequest)return;
  if(!node){node=doc.createElement('section');node.id='developer-viewer-resume-status-v73604';node.setAttribute('role','status');doc.body.prepend(node);}
  node.textContent=message;
 };
 return Object.freeze({
  noteSignedOut(){if(parsed.hadRequest)status('Sign in using the account menu to reopen the requested private viewer.');},
  attachToSignInReturn(url){if(parsed.context&&!attempted){url.searchParams.set('resumeViewer',parsed.context.choice);url.searchParams.set('gender',parsed.context.gender);}return url;},
  async afterFreshAccount(){
   if(!parsed.hadRequest||attempted)return false;
   if(!parsed.context){status('The requested private viewer selection was invalid. Open the viewer from Developer Mode.');return false;}
   if(!authorized()){status('Enable Developer Mode with an authorized account to reopen the requested private viewer.');return false;}
   attempted=true;status('Reopening the requested private viewer through your authorized account…');
   button=doc.createElement('button');button.type='button';button.textContent='Reopen requested viewer';
   button.addEventListener('click',()=>{if(authorized())void openPreview(button,parsed.context);});node.append(button);
   await openPreview(button,parsed.context);return true;
  },
 });
}
const mainViewerResumeV73604 = createMainViewerResumeV73604({
  parsed:mainViewerResumeRequestV73604, doc:document,
  authorized:()=>developerModeEnabled() && state.cloudSyncAuthenticated && Boolean(authSessionToken()),
  openPreview:(button,context)=>openDeveloperModelPreview(button,context),
});
function developerSelectionFieldsV11040(context = null) {
  if (context === null) return Object.freeze({});
  const fail = () => { throw Error('Selected Aniimo appearance is unsupported by the developer preview.'); };
  if (!context || typeof context !== 'object' || Array.isArray(context)) fail();
  if (Object.hasOwn(context, 'choice')) return rawViewerSelectionFieldsV73604(context);
  const {formId, formKey} = context;
  // Requested WIP appearance is independent of public approved-video coverage.
  // Missing media defaults to Common only when no explicit request exists.
  const hasExplicitAppearance = context.requestedAppearance !== undefined &&
    context.requestedAppearance !== null && context.requestedAppearance !== '';
  const appearanceId = hasExplicitAppearance ? context.requestedAppearance : context.appearanceId ?? 'common';
  const gender = context.gender === undefined || context.gender === '' ? 'male' : context.gender;
  if (typeof formId !== 'string' || !/^[0-9]{7,9}$/u.test(formId) ||
      !['male', 'female'].includes(gender)) fail();
  let appearance;
  if (appearanceId === 'common') appearance = 'common';
  else if (formKey === 'rainbow' && /^sparkling-(?:0[1-9]|1[0-2])$/u.test(appearanceId ?? ''))
    appearance = 'style-' + appearanceId.slice(-2);
  else fail();
  return Object.freeze({choice: formId + ':' + appearance, mode: 'lit', gender});
}

function submitDeveloperPreviewHandoff({ ticket, launchUrl }, selectedFields = {}) {
  const destination = new URL(String(launchUrl || ""));
  if (!/^[A-Za-z0-9_-]{32,128}\.[A-Za-z0-9_-]{43}$/u.test(String(ticket || ""))
    || destination.protocol !== "https:"
    || !/^aniilogs-renderer-qa-\d+\.pages\.dev$/u.test(destination.hostname)
    || !/^\/qa\/current\d+\/redeem$/u.test(destination.pathname)
    || destination.port || destination.username || destination.password
    || destination.search || destination.hash) {
    throw new Error("Developer preview handoff was invalid.");
  }
  // The one-use ticket travels in a POST body, never a URL or website asset.
  const form = document.createElement("form");
  form.method = "POST";
  form.action = destination.href;
  form.hidden = true;
  const input = document.createElement("input");
  input.type = "hidden";
  input.name = "ticket";
  input.value = ticket;
  form.append(input);
  for (const name of ['choice', 'mode', 'gender']) {
    if (!Object.hasOwn(selectedFields, name)) continue;
    const field = document.createElement('input');
    field.type = 'hidden';
    field.name = name;
    field.value = selectedFields[name];
    form.append(field);
  }
  document.body.append(form);
  form.submit();
  form.remove();
}

async function openDeveloperModelPreview(button, selectionContext = null) {
  if (!developerModeEnabled() || !state.cloudSyncAuthenticated) return;
  button.disabled = true;
  const originalLabel = button.textContent;
  button.textContent = "Opening preview…";
  try {
    const selectedFields = developerSelectionFieldsV11040(selectionContext);
    await developerAccountWrites.withMode(true, async (_ack, current) => {
      current();
      const response = await apiFetch("/dev-preview/ticket", { method: "POST" });
      current();
      if (!response.ok) throw new Error("Developer preview is unavailable right now.");
      const handoff = await response.json();
      current();
      if (!developerModeEnabled() || !state.cloudSyncAuthenticated || !authSessionToken()) return;
      submitDeveloperPreviewHandoff(handoff, selectedFields);
    });
  } catch (error) {
    if (!error?.superseded) window.alert(error?.message || "Developer preview could not be opened.");
  } finally {
    button.disabled = false;
    button.textContent = originalLabel;
  }
}

function signInReturnUrl() {
  const returnUrl = new URL(window.location.href);
  returnUrl.hash = "";
  if (mainViewerResumeRequestV73604.hadRequest) mainViewerResumeV73604.attachToSignInReturn(returnUrl);
  return returnUrl.toString();
}

function configureTopbarAccount(account = null) {
  const authenticated = Boolean(account && state.cloudSyncAuthenticated);
  const name = authenticated
    ? String(account.displayName || account.globalName || account.username || "Discord account")
    : "";
  els.topbarAccountMenu.hidden = !authenticated;
  els.topbarAccountLabel.hidden = !authenticated;
  els.topbarAccountLabel.textContent = name;
  els.topbarProfileLink.hidden = !authenticated;
  els.topbarDeveloperButton.hidden = !(authenticated && state.developerModeAvailable);
  els.topbarSignInLink.hidden = authenticated;
  els.topbarLogoutButton.hidden = !authenticated;
  configureAccountMenuExtras(authenticated ? account : null);
  const actions = document.querySelector(".app-topbar-actions");
  const popover = els.topbarAccountMenu.querySelector(".account-menu-popover");
  // inside aLogs the account menu is hidden (the app shows the account), so Settings stays in the bar
  if (authenticated && document.documentElement.dataset.embed !== "app") popover.insertBefore(els.settingsButton, els.topbarLogoutButton);
  else actions.insertBefore(els.settingsButton, els.topbarSignInLink);
  els.topbarAccountMenu.querySelector("summary").setAttribute(
    "aria-label",
    authenticated ? `Signed in as ${name}; open account menu` : "Sign in with Discord",
  );
  if (CLOUD_SYNC_ENABLED) {
    els.topbarSignInLink.href = `${API_URL}/auth/discord/start?return_to=${encodeURIComponent(signInReturnUrl())}`;
    els.topbarSignInLink.removeAttribute("aria-disabled");
  } else {
    els.topbarSignInLink.href = "/#profiles";
    els.topbarSignInLink.setAttribute("aria-disabled", "true");
    els.topbarSignInLink.textContent = "Discord sign-in unavailable";
  }
}

// The account menu also says which role the account has, which character's progress (Checklists, Completed,
// respawns) the site shows, and lets the account pick another of its linked characters. The Roles card in Settings
// is one click away for administrators and the owner.
const ACCOUNT_ROLE_LABELS = Object.freeze({ owner: "Owner", administrator: "Administrator", developer: "Tester", player: "" });

function configureAccountMenuExtras(account) {
  const popover = els.topbarAccountMenu.querySelector(".account-menu-popover");
  let extras = popover.querySelector(".account-menu-extras");
  if (!account) {
    extras?.remove();
    return;
  }
  if (!extras) {
    extras = document.createElement("div");
    extras.className = "account-menu-extras";
    popover.prepend(extras);
    els.topbarAccountMenu.addEventListener("toggle", () => {
      if (els.topbarAccountMenu.open) void loadAccountMenuCharacters();
    });
  }
  extras.replaceChildren();
  const role = ACCOUNT_ROLE_LABELS[account.role] || "";
  if (role) {
    const badge = document.createElement("span");
    badge.className = `account-role-badge is-${account.role}`;
    badge.textContent = role;
    extras.append(badge);
  }
  const characters = document.createElement("div");
  characters.className = "account-menu-characters";
  characters.dataset.accountCharacters = "";
  const heading = document.createElement("strong");
  heading.textContent = "Character";
  const current = document.createElement("small");
  current.textContent = ACTIVE_CHARACTER
    ? `Progress for UID ${ACTIVE_CHARACTER}${ACTIVE_CHARACTER_FROM_APP ? " (from the aLogs app)" : ""}`
    : "Progress for your account";
  characters.append(heading, current);
  extras.append(characters);
  els.topbarDeveloperButton.textContent = state.canGrantRoles ? "Developer · Roles" : "Developer";
}

async function loadAccountMenuCharacters() {
  const box = els.topbarAccountMenu.querySelector("[data-account-characters]");
  if (!box || box.dataset.loaded === "true" || ACTIVE_CHARACTER_FROM_APP) return;
  box.dataset.loaded = "true";
  try {
    const response = await apiFetch("/leaderboard/characters");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { characters } = await response.json();
    if (!Array.isArray(characters) || characters.length < 2) return;
    const list = document.createElement("div");
    list.className = "account-menu-character-list";
    characters.forEach((character) => {
      const button = document.createElement("button");
      button.type = "button";
      const active = character.gameUid === ACTIVE_CHARACTER || (!ACTIVE_CHARACTER && character.main);
      button.setAttribute("aria-pressed", String(active));
      button.textContent = `${active ? "● " : "○ "}${character.name || "Unnamed"} · ${character.gameUid}`;
      button.disabled = character.gameUid === ACTIVE_CHARACTER;
      button.addEventListener("click", () => {
        try {
          window.localStorage.setItem("aniilogs:active-character", character.gameUid);
        } catch {
          return;
        }
        window.location.reload();
      });
      list.append(button);
    });
    box.append(list);
  } catch (error) {
    console.error("Could not load linked characters", error);
    box.dataset.loaded = "";
  }
}

function configureCloudSyncLink() {
  configureTopbarAccount();
  if (!els.cloudSyncLink || !CLOUD_SYNC_ENABLED) return;
  els.cloudSyncLink.textContent = "Sign in for cloud sync";
  els.cloudSyncLink.href = `${API_URL}/auth/discord/start?return_to=${encodeURIComponent(signInReturnUrl())}`;
  applyDeveloperVisibility();
}

function developerModeEnabled() {
  return Boolean(state.developerModeAvailable && state.preferences.developerMode);
}

function applyDeveloperVisibility() {
  const enabled = developerModeEnabled();
  if (els.mapMeta) els.mapMeta.hidden = true;           // the audit line lives in Settings → Developer
  if (els.cloudSyncLink) els.cloudSyncLink.hidden = !enabled;
  // Developer overlays follow Developer Mode and the signed-in account: drop them (and reload the active map
  // from its public data) whenever that access changes.
  const access = developerContentAllowed();
  if (access === developerOverlayAccess) return;
  developerOverlayAccess = access;
  resetDeveloperOverlays();
  void refreshModuleDeveloperEntries();
  state.itemlogOverlay = undefined;
  if (state.sidebarView === "itemlog" && state.itemlogData) renderCatalogPreview();
  if (state.activeMapId && state.mapDataCache?.has(state.activeMapId)) {
    useMapDataset(state.activeMapId, state.mapDataCache.get(state.activeMapId));
  }
}

async function logoutCloudAccount() {
  try {
    const response = await apiFetch("/auth/logout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    if (!response.ok) throw new Error(`Account logout returned ${response.status}`);
    clearAuthSession();
    configureCloudSyncLink();
    els.topbarAccountMenu.open = false;
    renderSettings();
  } catch (error) {
    console.error("Could not sign out of AniiLogs", error);
    window.alert("Could not sign out. Please try again.");
  }
}

async function deleteCloudAccount() {
  const confirmation = window.prompt(
    "Delete your AniiLogs account, cloud progress, private profile, sessions, and active map shares? Local browser progress will remain. Type DELETE to confirm.",
  );
  if (confirmation !== "DELETE") return;
  try {
    const response = await apiFetch("/account", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirmation }),
    });
    if (!response.ok) throw new Error(`Account deletion returned ${response.status}`);
    clearAuthSession();
    configureCloudSyncLink();
    els.topbarAccountMenu.open = false;
    renderSettings();
    window.alert("Your cloud account was deleted. Local browser progress was kept.");
  } catch (error) {
    console.error("Could not delete AniiLogs account", error);
    window.alert("Could not delete your account. Nothing was changed; please try again.");
  }
}

async function consumeAuthHandoff() {
  const fragment = new URLSearchParams(window.location.hash.replace(/^#/u, ""));
  const handoff = fragment.get("aniilogs_auth") || "";
  if (!handoff) return;
  fragment.delete("aniilogs_auth");
  const cleanUrl = new URL(window.location.href);
  cleanUrl.hash = fragment.toString();
  window.history.replaceState(null, "", cleanUrl);
  if (!CLOUD_SYNC_ENABLED) return;
  const response = await apiFetch("/auth/exchange", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ handoff }),
  });
  if (!response.ok) throw new Error(`Discord sign-in handoff returned ${response.status}`);
  const result = await response.json();
  if (!/^[A-Za-z0-9_-]{32,256}$/u.test(String(result.token || ""))) {
    throw new Error("Discord sign-in handoff did not return a valid session.");
  }
  window.localStorage.setItem(AUTH_SESSION_STORAGE_KEY, result.token);
}

// An account takes only so much progress. A save it refuses for that says so wherever the page says where progress is kept.
function cloudSyncStatus() {
  return state.cloudSyncTooBig ? "Too much progress for your account to sync. New ticks stay in this browser." : "Synced with your account";
}

function noteCloudSyncTooBig(tooBig) {
  if (state.cloudSyncTooBig === tooBig) return;
  state.cloudSyncTooBig = tooBig;
  renderSettings();
  renderChecklistHubStatus();
}

async function uploadCloudProgress() {
  if (!CLOUD_SYNC_ENABLED || !state.cloudSyncAuthenticated || state.cloudSyncHydrating) return;
  try {
    await developerAccountWrites.uploadProgress();
  } catch (error) {
    console.error("Could not sync AniiLogs progress", error);
  }
}

function scheduleCloudProgressUpload() {
  if (!CLOUD_SYNC_ENABLED || !state.cloudSyncAuthenticated || state.cloudSyncHydrating) return;
  window.clearTimeout(state.cloudSyncTimer);
  state.cloudSyncTimer = window.setTimeout(() => void uploadCloudProgress(), 750);
}

function applyCloudProgress(progress, mergeLocal) {
  const merged = window.AniiLogsProgressStorage.mergeSnapshots(
    progress,
    {
      tracking: [...state.tracking.values()],
      completed: [...state.completed],
      completedChanges: state.completedChanges,
      preferences: state.preferences,
    },
    { mergeLocal, normalizeTrackingEntry },
  );
  state.completedChanges = merged.completedChanges;
  const preferredPreferences = merged.preferences;
  state.tracking = new Map(merged.tracking.map((entry) => [entry.id, entry]));
  state.completed = new Set(merged.completed);
  const betaItemsWereShown = Boolean(state.preferences?.showBetaItems);
  state.preferences = {
    ...defaultPreferences(),
    showMagicAttack: Boolean(preferredPreferences.showMagicAttack),
    showCollected: showCollectedPreference(preferredPreferences),
    showCollectedVersion: 2,
    developerMode: Boolean(preferredPreferences.developerMode),
    showBetaItems: Boolean(preferredPreferences.showBetaItems),
    language: savedLanguage() || progressLanguage(progress) || state.preferences.language,
    theme: normalizeThemeId(preferredPreferences.theme),
    mapSelectionPlacement: normalizedSelectionPlacementPreference(preferredPreferences),
    mapSelectionPopupVersion: 2,
    mapSelectionDefaultState: normalizeSelectionDefaultState(preferredPreferences.mapSelectionDefaultState),
    mapSelectionFloatingPosition: normalizeSelectionFloatingPosition(preferredPreferences.mapSelectionFloatingPosition),
    customTheme: normalizeThemeColors(preferredPreferences.customTheme),
  };
  // A synced Developer Mode (e.g. first sign-in on this device) must load or drop developer overlays too.
  applyDeveloperVisibility();
  // A synced "Show beta items" changes what the open Item-log lists.
  if (betaItemsWereShown !== state.preferences.showBetaItems) applyBetaItemsVisibility();
}

async function hydrateCloudProgress() {
  configureTopbarAccount();
  if (!CLOUD_SYNC_ENABLED) return;
  configureCloudSyncLink();
  state.cloudSyncHydrating = true;
  try {
    await consumeAuthHandoff();
    const accountResponse = await apiFetch("/auth/me");
    if (!accountResponse.ok) return;
    const account = await accountResponse.json();
    if (!account.authenticated) {
      clearAuthSession();
      mainViewerResumeV73604.noteSignedOut();
      return;
    }
    state.cloudSyncAuthenticated = true;
    const accountIdentity = account.account || account;
    if (state.developerAccountsOwnerId !== String(accountIdentity.discordId || "")) {
      developerAccountWrites.invalidate();
      state.developerAccounts = [];
      state.developerAccountsLoaded = false;
      state.developerAccountsLoading = false;
      state.developerAccountsRequestId += 1;
      state.developerAccountsError = "";
      state.developerAccountsTruncated = false;
      state.developerAccountsOwnerId = String(accountIdentity.discordId || "");
    }
    state.developerModeAvailable = Boolean(accountIdentity.developerModeAvailable);
    // The role card follows the server's permissions, not Developer Mode: administrators manage the developer
    // role, and only the owner also manages administrators.
    const permissions = Array.isArray(accountIdentity.permissions) ? accountIdentity.permissions : [];
    state.canGrantRoles = permissions.includes("roles.grant.developer");
    state.canGrantAdministrator = permissions.includes("roles.grant.administrator");
    state.canTransferAccounts = permissions.includes("accounts.transfer");
    configureTopbarAccount(accountIdentity);
    applyDeveloperVisibility();
    if (mainViewerResumeRequestV73604.hadRequest) await mainViewerResumeV73604.afterFreshAccount();
    if (els.cloudSyncLink) {
      els.cloudSyncLink.textContent = "Cloud sync active";
      els.cloudSyncLink.removeAttribute("href");
      applyDeveloperVisibility();
    }
    const progressResponse = await apiFetch(progressPath("/progress"));
    if (!progressResponse.ok) throw new Error(`Cloud progress returned ${progressResponse.status}`);
    const remote = await progressResponse.json();
    if (remote.progress) applyCloudProgress(remote.progress, state.localSnapshotPresent);
    persistLocalTracking({ sync: false });
  } catch (error) {
    console.error("Could not load AniiLogs cloud progress", error);
  } finally {
    state.cloudSyncHydrating = false;
  }
  if (state.cloudSyncAuthenticated) scheduleCloudProgressUpload();
}

async function refreshCloudProgress() {
  if (!CLOUD_SYNC_ENABLED || !state.cloudSyncAuthenticated || state.cloudSyncHydrating) return;
  if (Date.now() - state.cloudRefreshedAt < 15000) return;
  state.cloudRefreshedAt = Date.now();
  try {
    const response = await apiFetch(progressPath("/progress"));
    if (!response.ok) return;
    const remote = await response.json();
    if (!remote.progress) return;
    const before = [...state.completed].sort().join("\n");
    applyCloudProgress(remote.progress, true);
    // (a tick an older desktop app set under an old id: the account gets the current one too)
    persistLocalTracking({ sync: carryOldCompletionTicks() });
    if ([...state.completed].sort().join("\n") === before) return;
    refreshLuminCompletionViews();
    if (state.data) refreshVisibility();
  } catch (error) {
    console.error("Could not refresh AniiLogs cloud progress", error);
  }
}

function clearLocalTracking() {
  try {
    window.localStorage.removeItem(LOCAL_TRACKING_STORAGE_KEY);
    window.localStorage.removeItem(LOCAL_COMPLETION_STORAGE_KEY);
    window.localStorage.removeItem(LOCAL_PREFERENCES_STORAGE_KEY);
    window.localStorage.removeItem(LOCAL_COMPLETION_CHANGES_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_LOCAL_TRACKING_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_LOCAL_COMPLETION_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_LOCAL_PREFERENCES_STORAGE_KEY);
    state.localStorageError = "";
    state.localSnapshotPresent = false;
    scheduleCloudProgressUpload();
    return true;
  } catch (error) {
    updateLocalStorageError(error);
    return false;
  }
}

function initializeLocalTracking() {
  loadLocalTracking();
  refreshAccountViews();
}

async function saveTrackingEntry(entry) {
  if (!entry) return;
  state.pendingTrackingIds.add(entry.id);
  renderTracking();
  try {
    const saved = normalizeTrackingEntry(entry);
    if (saved) state.tracking.set(saved.id, saved);
    persistLocalTracking();
  } finally {
    state.pendingTrackingIds.delete(entry.id);
    refreshAccountViews();
  }
}

async function addTrackingForSpawn(spawn, item) {
  const entry = trackingEntryForSpawn(spawn, item);
  if (!entry) return;
  const existing = state.tracking.get(entry.id);
  if (existing) entry.started_at = existing.started_at;
  await saveTrackingEntry(entry);
}

async function updateTrackingStarted(id, startedAt) {
  const entry = state.tracking.get(id);
  if (!entry) return;
  await saveTrackingEntry({ ...entry, started_at: startedAt });
}

async function removeTracking(id) {
  if (!state.tracking.has(id)) return;
  state.pendingTrackingIds.add(id);
  renderTracking();
  try {
    state.tracking.delete(id);
    persistLocalTracking();
  } finally {
    state.pendingTrackingIds.delete(id);
    refreshAccountViews();
  }
}

function resetLocalData() {
  if (state.pendingReset) return;
  const confirmText = state.cloudSyncAuthenticated
    ? "Reset timers and checklist progress saved in this browser? Progress saved to your account stays and syncs back."
    : "Reset all browser-saved timers and checklist progress on this device?";
  if (!window.confirm(confirmText)) return;
  state.pendingReset = true;
  renderSettings();
  try {
    state.tracking = new Map();
    state.completed = new Set();
    state.completedChanges = {};
    forgetChecklistTicks();
    state.preferences = defaultPreferences();
    applyThemePreference();
    state.settingsThemeDraft = themeDraftFromPreferences();
    clearLocalTracking();
  } finally {
    state.pendingReset = false;
    refreshAccountViews();
  }
}

function compareTrackingEntries(a, b) {
  const aReadyAt = trackingReadyAt(a);
  const bReadyAt = trackingReadyAt(b);
  if (Boolean(aReadyAt) !== Boolean(bReadyAt)) return aReadyAt ? -1 : 1;
  if (aReadyAt && bReadyAt && aReadyAt !== bReadyAt) return aReadyAt - bReadyAt;
  const nameCompare = compareText(a.display_name, b.display_name);
  if (nameCompare !== 0) return nameCompare;
  return compareText(a.id, b.id);
}

function updateTrackingCountdowns() {
  if (state.sidebarView !== "tracking") return;
  const now = Date.now();
  els.trackingList.querySelectorAll("[data-tracking-id]").forEach((card) => {
    const entry = state.tracking.get(card.dataset.trackingId);
    const countdown = card.querySelector("[data-tracking-countdown]");
    if (!entry || !countdown || !entry.started_at) return;
    const remaining = Math.max(0, trackingReadyAt(entry) - now);
    card.classList.toggle("is-ready", remaining === 0);
    countdown.textContent = remaining ? `Respawns in ${formatCountdown(remaining / 1000)}` : "Ready now";
  });
}

function stopTrackingTicker() {
  if (!state.trackingTicker) return;
  window.clearInterval(state.trackingTicker);
  state.trackingTicker = 0;
}

function startTrackingTicker() {
  stopTrackingTicker();
  if (state.sidebarView !== "tracking") return;
  state.trackingTicker = window.setInterval(updateTrackingCountdowns, TRACKING_TICK_MS);
}

function renderTracking() {
  window.queueMicrotask(renderRespawnPanel);
  const entries = [...state.tracking.values()].sort(compareTrackingEntries);
  els.trackingCount.textContent = `${entries.length} tracked`;
  els.trackingList.textContent = "";

  if (state.localStorageError) {
    els.trackingList.append(state.cloudSyncAuthenticated
      ? renderSyncCallout(
        "Offline cache is unavailable",
        "Tracking changes will still be sent to your signed-in cloud account while this page remains open.",
      )
      : renderSyncCallout(
        "Browser storage is unavailable",
        "Tracking changes will remain open only until this page is closed.",
        { label: "Retry browser storage", onClick: () => { loadLocalTracking(); refreshAccountViews(); }, danger: true },
      ));
  }
  if (!entries.length) {
    const empty = document.createElement("div");
    empty.className = "tracking-empty";
    const emptyLabel = document.createElement("span");
    emptyLabel.textContent = "No items tracked";
    const add = document.createElement("button");
    add.type = "button";
    add.textContent = "Choose an item on the map";
    add.addEventListener("click", () => setSidebarView("map"));
    empty.append(emptyLabel, add);
    els.trackingList.append(empty);
    return;
  }

  const now = Date.now();
  const fragment = document.createDocumentFragment();
  entries.forEach((entry) => {
    const card = document.createElement("article");
    card.className = "tracking-card";
    card.dataset.trackingId = entry.id;
    const pending = state.pendingTrackingIds.has(entry.id);

    const header = document.createElement("div");
    header.className = "tracking-card-header";
    header.append(makeIcon("tracking-icon", entry.icon));

    const title = document.createElement("div");
    title.className = "tracking-card-title";
    const name = document.createElement("strong");
    name.textContent = entry.display_name;
    name.title = entry.display_name;
    const location = document.createElement("small");
    location.textContent = [
      entry.map_label,
      entry.area_name,
      `X ${formatCoordinate(entry.x)}, Y ${formatCoordinate(entry.y)}`,
    ].filter(Boolean).join(" - ");
    location.title = location.textContent;
    const trackedLink = mapItemAniimoLink(state.data?.itemsById?.get(entry.item_id), entry.display_name);
    if (trackedLink) name.append(trackedLink);
    title.append(name, location);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "tracking-remove";
    remove.textContent = "Remove";
    remove.title = "Remove from tracking";
    remove.disabled = pending;
    remove.addEventListener("click", () => removeTracking(entry.id));
    header.append(title, remove);

    const status = document.createElement("div");
    status.className = "tracking-status";
    const statusLabel = document.createElement("span");
    statusLabel.className = "tracking-status-label";
    const countdown = document.createElement("strong");
    countdown.className = "tracking-countdown";
    countdown.dataset.trackingCountdown = "";
    const readyAt = trackingReadyAt(entry);
    if (readyAt) {
      const readyDate = new Date(readyAt);
      const remaining = Math.max(0, readyAt - now);
      card.classList.toggle("is-ready", remaining === 0);
      statusLabel.textContent = `${respawnEvidenceLabel(entry)}: ready at ${formatLocalReadyTime(readyAt)}`;
      statusLabel.title = `${respawnEvidenceTitle(entry)} ${readyDate.toLocaleString(window.AniipediaI18n?.intlLocale)}`;
      countdown.textContent = remaining ? `Respawns in ${formatCountdown(remaining / 1000)}` : "Ready now";
    } else if (entry.respawn_seconds) {
      statusLabel.textContent = `${respawnEvidenceLabel(entry)} respawn: ${entry.respawn_label || formatRespawnDuration(entry.respawn_seconds)}`;
      statusLabel.title = respawnEvidenceTitle(entry);
      countdown.textContent = "Not tracking";
    } else {
      statusLabel.textContent = "Saved collectable location";
      statusLabel.title = "This location can sync across your devices, but the current game data does not provide a verified respawn duration.";
      countdown.textContent = "Respawn timing unavailable";
    }
    status.append(statusLabel, countdown);

    const actions = document.createElement("div");
    actions.className = "tracking-actions";
    if (entry.respawn_seconds) {
      const action = document.createElement("button");
      action.type = "button";
      action.textContent = readyAt ? "Reset" : "Start Tracking";
      action.disabled = pending;
      action.addEventListener("click", () => {
        updateTrackingStarted(entry.id, readyAt ? null : new Date().toISOString());
      });
      actions.append(action);
    }

    card.append(header, status, actions);
    fragment.append(card);
  });
  els.trackingList.append(fragment);
  updateTrackingCountdowns();
}

function themeDraftFromPreferences() {
  return {
    id: normalizeThemeId(state.preferences.theme),
    customColors: normalizeThemeColors(state.preferences.customTheme),
  };
}

function themeDraftMatchesPreferences(draft) {
  if (!draft || normalizeThemeId(draft.id) !== normalizeThemeId(state.preferences.theme)) return false;
  return THEME_COLOR_FIELDS.every((field) => (
    normalizeThemeColors(draft.customColors)[field.id] === normalizeThemeColors(state.preferences.customTheme)[field.id]
  ));
}

function themeDraftColors(draft) {
  return themeColorsFor(draft?.id, draft?.customColors);
}

function updateThemePreview(preview, draft) {
  if (!preview || !draft) return;
  const colors = setThemeVariables(preview, themeDraftColors(draft));
  const preset = draft.id === "custom" ? null : THEME_PRESETS[normalizeThemeId(draft.id)];
  preview.dataset.themePreview = draft.id;
  preview.dataset.themeMotif = preset?.motif || "custom";
  const name = preview.querySelector("[data-theme-preview-name]");
  if (name) name.textContent = preset?.label || "Custom";
  preview.querySelectorAll("[data-theme-preview-swatch]").forEach((swatch) => {
    const color = colors[swatch.dataset.themePreviewSwatch];
    if (color) swatch.style.background = color;
  });
}

function renderThemePreview(draft) {
  const preview = document.createElement("div");
  preview.className = "theme-preview";
  preview.setAttribute("aria-label", "Live theme preview");

  const header = document.createElement("div");
  header.className = "theme-preview-header";
  const heading = document.createElement("div");
  const eyebrow = document.createElement("small");
  eyebrow.textContent = "Live preview";
  const title = document.createElement("strong");
  title.dataset.themePreviewName = "";
  heading.append(eyebrow, title);
  const unchangedAssets = document.createElement("div");
  unchangedAssets.className = "theme-preview-assets";
  [THEME_PRESETS.emberpup, THEME_PRESETS.pawney].forEach((preset) => {
    const image = document.createElement("img");
    image.src = contentUrl(preset.icon);
    image.alt = `${preset.label} game asset (unchanged)`;
    image.title = "Game assets keep their original colors";
    unchangedAssets.append(image);
  });
  header.append(heading, unchangedAssets);

  const nav = document.createElement("div");
  nav.className = "theme-preview-nav";
  const motif = document.createElement("span");
  motif.className = "theme-preview-motif";
  motif.setAttribute("aria-hidden", "true");
  const navLabel = document.createElement("strong");
  navLabel.textContent = "Aniimo index";
  const active = document.createElement("span");
  active.className = "theme-preview-active";
  active.textContent = "Active";
  nav.append(motif, navLabel, active);

  const card = document.createElement("div");
  card.className = "theme-preview-card";
  const badge = document.createElement("span");
  badge.className = "theme-preview-badge";
  badge.textContent = "Highlight";
  const cardTitle = document.createElement("strong");
  cardTitle.textContent = "Raised card and border";
  const copy = document.createElement("p");
  copy.textContent = "Primary and muted text remain readable across every surface.";
  const divider = document.createElement("div");
  divider.className = "theme-preview-divider";
  const actions = document.createElement("div");
  actions.className = "theme-preview-actions";
  const primary = document.createElement("button");
  primary.type = "button";
  primary.textContent = "Primary action";
  primary.tabIndex = -1;
  const hovered = document.createElement("button");
  hovered.type = "button";
  hovered.className = "theme-preview-hover";
  hovered.textContent = "Hover state";
  hovered.tabIndex = -1;
  actions.append(primary, hovered);
  card.append(badge, cardTitle, copy, divider, actions);

  const swatches = document.createElement("div");
  swatches.className = "theme-preview-swatches";
  THEME_COLOR_FIELDS.forEach((field) => {
    const swatch = document.createElement("span");
    swatch.dataset.themePreviewSwatch = field.id;
    swatch.title = field.label;
    swatches.append(swatch);
  });
  const rarity = document.createElement("div");
  rarity.className = "theme-preview-rarity";
  const rarityLabel = document.createElement("small");
  rarityLabel.textContent = "Rarity glows stay unchanged";
  const rarityTiers = document.createElement("div");
  ["Grey", "Blue", "Purple", "Gold"].forEach((tier) => {
    const chip = document.createElement("span");
    chip.className = `theme-preview-rarity-chip theme-preview-rarity-chip--${tier.toLowerCase()}`;
    chip.textContent = tier;
    rarityTiers.append(chip);
  });
  rarity.append(rarityLabel, rarityTiers);
  preview.append(header, nav, card, swatches, rarity);
  updateThemePreview(preview, draft);
  return preview;
}

function renderThemeSettingsCard() {
  if (!state.settingsThemeDraft) state.settingsThemeDraft = themeDraftFromPreferences();
  const draft = state.settingsThemeDraft;
  const section = document.createElement("section");
  section.className = "settings-card settings-theme-card";

  const copy = document.createElement("div");
  copy.className = "settings-account";
  const title = document.createElement("strong");
  title.textContent = "Website theme";
  const detail = document.createElement("small");
  detail.textContent = "Preview UI colors and motifs here. Game artwork and rarity glows always keep their original colors.";
  copy.append(title, detail);

  const choices = document.createElement("div");
  choices.className = "theme-preset-grid";
  [...Object.values(THEME_PRESETS), { id: "custom", label: "Custom", description: "Build and save your own palette.", icon: "" }]
    .forEach((preset) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "theme-preset";
      button.dataset.themeChoice = preset.id;
      button.setAttribute("aria-pressed", String(draft.id === preset.id));
      if (preset.icon) {
        const image = document.createElement("img");
        image.src = contentUrl(preset.icon);
        image.alt = "";
        button.append(image);
      } else {
        const glyph = document.createElement("span");
        glyph.className = `theme-preset-glyph theme-preset-glyph--${preset.id}`;
        glyph.setAttribute("aria-hidden", "true");
        button.append(glyph);
      }
      const text = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = preset.label;
      const description = document.createElement("small");
      description.textContent = preset.description;
      text.append(name, description);
      button.append(text);
      button.addEventListener("click", () => {
        draft.id = preset.id;
        renderSettings();
      });
      choices.append(button);
    });

  const preview = renderThemePreview(draft);
  section.append(copy, choices, preview);

  if (draft.id === "custom") {
    const customHeader = document.createElement("div");
    customHeader.className = "theme-custom-heading";
    const customTitle = document.createElement("strong");
    customTitle.textContent = "Custom colors";
    const customHint = document.createElement("small");
    customHint.textContent = "Changes update the example above immediately and remain a draft until Apply theme.";
    customHeader.append(customTitle, customHint);

    const starters = document.createElement("div");
    starters.className = "theme-starter-actions";
    Object.values(THEME_PRESETS).forEach((preset) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = `Start from ${preset.label}`;
      button.addEventListener("click", () => {
        draft.customColors = normalizeThemeColors(preset.colors);
        renderSettings();
      });
      starters.append(button);
    });

    const editor = document.createElement("div");
    editor.className = "theme-color-editor";
    THEME_COLOR_FIELDS.forEach((field) => {
      const row = document.createElement("label");
      row.className = "theme-color-field";
      const rowCopy = document.createElement("span");
      const fieldName = document.createElement("strong");
      fieldName.textContent = field.label;
      const fieldDescription = document.createElement("small");
      fieldDescription.textContent = field.description;
      rowCopy.append(fieldName, fieldDescription);
      const controls = document.createElement("span");
      controls.className = "theme-color-controls";
      const picker = document.createElement("input");
      picker.type = "color";
      picker.value = normalizeThemeColors(draft.customColors)[field.id];
      picker.setAttribute("aria-label", field.label);
      const value = document.createElement("input");
      value.type = "text";
      value.value = picker.value;
      value.maxLength = 7;
      value.spellcheck = false;
      value.dataset.i18nSkip = "";
      value.setAttribute("aria-label", `${field.label} hex color`);
      const update = (nextValue) => {
        const valid = /^#[0-9a-f]{6}$/i.test(nextValue);
        value.setAttribute("aria-invalid", String(!valid));
        if (!valid) return;
        const color = nextValue.toLowerCase();
        draft.customColors[field.id] = color;
        picker.value = color;
        value.value = color;
        updateThemePreview(preview, draft);
      };
      picker.addEventListener("input", () => update(picker.value));
      value.addEventListener("input", () => update(value.value.trim()));
      controls.append(picker, value);
      row.append(rowCopy, controls);
      editor.append(row);
    });
    section.append(customHeader, starters, editor);
  }

  const actions = document.createElement("div");
  actions.className = "theme-apply-actions";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.textContent = "Reset preview";
  cancel.disabled = themeDraftMatchesPreferences(draft);
  cancel.addEventListener("click", () => {
    state.settingsThemeDraft = themeDraftFromPreferences();
    renderSettings();
  });
  const apply = document.createElement("button");
  apply.type = "button";
  apply.className = "theme-apply-button";
  apply.textContent = themeDraftMatchesPreferences(draft) ? "Theme applied" : "Apply theme";
  apply.disabled = themeDraftMatchesPreferences(draft);
  apply.addEventListener("click", () => {
    state.preferences.theme = normalizeThemeId(draft.id);
    state.preferences.customTheme = normalizeThemeColors(draft.customColors);
    persistLocalTracking();
    applyThemePreference();
    window.AniiLogsTheme?.share?.(state.preferences.theme, state.preferences.customTheme);   // signed in: the account too
    state.settingsThemeDraft = themeDraftFromPreferences();
    renderSettings();
  });
  actions.append(cancel, apply);
  section.append(actions);
  return section;
}

function renderSettingsTabs() {
  const tabs = document.createElement("div");
  tabs.className = "settings-tabs";
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Settings sections");
  const options = [
    { id: "general", label: "General Settings" },
  ];
  if (authSessionToken()) options.push({ id: "desktop", label: "Desktop app" });
  if (state.developerModeAvailable) options.push({ id: "developer", label: "Developer" });
  options.forEach((option, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.id = `settingsTab-${option.id}`;
    button.className = "settings-tab";
    button.dataset.settingsTab = option.id;
    button.setAttribute("role", "tab");
    button.setAttribute("aria-selected", String(state.settingsActiveTab === option.id));
    button.setAttribute("aria-controls", "settingsTabPanel");
    button.tabIndex = state.settingsActiveTab === option.id ? 0 : -1;
    button.textContent = option.label;
    button.addEventListener("click", () => {
      state.settingsActiveTab = option.id;
      renderSettings();
      els.settingsContent.closest(".settings-dialog")?.scrollTo({ top: 0 });
      els.settingsContent.querySelector(`[data-settings-tab="${option.id}"]`)?.focus();
    });
    button.addEventListener("keydown", (event) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      const direction = event.key === "ArrowRight" ? 1 : -1;
      const next = options[(index + direction + options.length) % options.length];
      state.settingsActiveTab = next.id;
      renderSettings();
      els.settingsContent.querySelector(`[data-settings-tab="${next.id}"]`)?.focus();
    });
    tabs.append(button);
  });
  return tabs;
}

function appendSettingsStorageError(container) {
  if (!state.localStorageError) return;
  container.append(renderSyncCallout(
    "Browser storage is unavailable",
    "The browser did not allow the map to save tracking data.",
    { label: "Retry browser storage", onClick: () => { loadLocalTracking(); refreshAccountViews(); }, danger: true },
  ));
}

async function loadDeveloperAccounts({ force = false } = {}) {
  if (!state.canGrantRoles || state.developerAccountsLoading || (state.developerAccountsLoaded && !force)) return;
  state.developerAccountsLoading = true;
  state.developerAccountsError = "";
  const requestId = ++state.developerAccountsRequestId;
  renderSettings();
  try {
    const response = await apiFetch("/admin/developers");
    if (!response.ok) throw new Error(`Developer account list returned ${response.status}`);
    const payload = await response.json();
    if (!Array.isArray(payload.accounts)) throw new Error("Developer account list is invalid");
    if (requestId !== state.developerAccountsRequestId || !state.canGrantRoles) return;
    state.developerAccounts = payload.accounts
      .filter((account) => /^\d{15,22}$/u.test(String(account?.discordId || "")))
      .map((account) => ({
        discordId: String(account.discordId),
        discordUsername: String(account.discordUsername || ""),
        discordGlobalName: String(account.discordGlobalName || ""),
        role: DEVELOPER_ROLE_RANK[account.role] === undefined ? "player" : String(account.role),
      }))
      .sort((left, right) => DEVELOPER_ROLE_RANK[right.role] - DEVELOPER_ROLE_RANK[left.role]
        || String(left.discordGlobalName || left.discordUsername || left.discordId).localeCompare(
          String(right.discordGlobalName || right.discordUsername || right.discordId),
        ));
    state.developerAccountsTruncated = Boolean(payload.truncated);
  } catch (error) {
    if (requestId !== state.developerAccountsRequestId || !state.canGrantRoles) return;
    console.error("Could not load developer accounts", error);
    state.developerAccountsError = "Could not load signed-in Discord accounts. Try refreshing the list.";
  } finally {
    if (requestId !== state.developerAccountsRequestId || !state.canGrantRoles) return;
    state.developerAccountsLoaded = true;
    state.developerAccountsLoading = false;
    renderSettings();
  }
}

// Roles, lowest to highest. The server enforces who may change what; this only orders and labels the list.
const DEVELOPER_ROLE_RANK = Object.freeze({ player: 0, tester: 1, developer: 2, administrator: 3, owner: 4 });
const DEVELOPER_ROLE_LABELS = Object.freeze({
  owner: "Owner",
  administrator: "Administrator",
  developer: "Developer",
  tester: "Tester",
  player: "Player",
});
// What each role gets, for the role menu and the list's help line.
const DEVELOPER_ROLE_DETAILS = Object.freeze({
  player: "No extra access",
  tester: "Beta Menu only",
  developer: "Developer Mode and the Beta Menu",
  administrator: "Developer Mode, the Beta Menu, log reports and managing roles",
  owner: "Everything; can't be changed here",
});
const DEVELOPER_MODE_ROLES = new Set(["developer", "administrator", "owner"]);
// Chips above the list, highest role first ("all" first).
const DEVELOPER_ROLE_FILTERS = Object.freeze(["all", "owner", "administrator", "developer", "tester", "player"]);

// role: "tester", "developer" or "administrator" to grant, or null to remove the account's role.
const ROLE_NAMES = Object.freeze({ tester: "a tester", developer: "a developer", administrator: "an administrator" });
async function updateDeveloperAccess(account, role) {
  if (!state.canGrantRoles || account.role === "owner" || state.developerRoleBusyId) return;
  if ((role === "administrator" || account.role === "administrator") && !state.canGrantAdministrator) return;
  const discordId = account.discordId;
  const name = account.discordGlobalName || account.discordUsername || discordId;
  state.developerRoleBusyId = discordId;
  state.developerRoleStatus = role ? `Making ${name} ${ROLE_NAMES[role]}...` : `Removing ${name}'s role...`;
  renderSettings();
  try {
    const response = await apiFetch(`/admin/developers/${encodeURIComponent(discordId)}`, {
      method: role ? "PUT" : "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(role ? { role } : {}),
    });
    if (!response.ok) throw new Error(`Developer role update returned ${response.status}`);
    state.developerRoleStatus = role
      ? `${name} is now ${ROLE_NAMES[role]}.`
      : `${name} is now a player.`;
    await loadDeveloperAccounts({ force: true });
  } catch (error) {
    console.error("Could not update developer access", error);
    state.developerRoleStatus = "Developer access was not changed. Please try again.";
  } finally {
    state.developerRoleBusyId = "";
    renderSettings();
  }
}

// The roles an account can be given from this list: administrators only by the owner; the owner never.
function developerRoleChoices(account) {
  if (account.role === "owner") return [];
  if (account.role === "administrator" && !state.canGrantAdministrator) return [];
  return ["player", "tester", "developer", ...(state.canGrantAdministrator ? ["administrator"] : [])];
}

function changeDeveloperRole(account, nextRole, select) {
  if (nextRole === account.role) return;
  const name = account.discordGlobalName || account.discordUsername || account.discordId;
  // Taking Developer Mode away (a developer or administrator made a tester or player) is easy to do by mistake.
  if (DEVELOPER_MODE_ROLES.has(account.role) && !DEVELOPER_MODE_ROLES.has(nextRole)
    && !window.confirm(`${name} will lose Developer Mode${nextRole === "tester" ? " and keep only the Beta Menu" : ""}. Continue?`)) {
    select.value = account.role;
    return;
  }
  void updateDeveloperAccess(account, nextRole === "player" ? null : nextRole);
}

function renderDeveloperAccountRows(container) {
  container.textContent = "";
  if (state.developerAccountsLoading) {
    const loading = document.createElement("p");
    loading.className = "settings-language-note";
    loading.textContent = "Loading signed-in Discord accounts...";
    container.append(loading);
    return;
  }
  if (state.developerAccountsError) {
    const error = document.createElement("p");
    error.className = "settings-language-note";
    error.textContent = state.developerAccountsError;
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "Retry account list";
    retry.addEventListener("click", () => void loadDeveloperAccounts({ force: true }));
    container.append(error, retry);
    return;
  }
  const searches = AniilogsSearch.parts(state.developerAccountSearch.toLocaleLowerCase());
  const matches = state.developerAccounts.filter((account) => (state.developerRoleFilter === "all" || account.role === state.developerRoleFilter)
    && AniilogsSearch.any(searches, (search) => [account.discordGlobalName, account.discordUsername, account.discordId].some((value) => value.toLocaleLowerCase().includes(search))));
  if (!matches.length) {
    const empty = document.createElement("p");
    empty.className = "settings-language-note";
    empty.textContent = searches.length || state.developerRoleFilter !== "all"
      ? "No signed-in accounts match." : "No Discord accounts have signed in yet.";
    container.append(empty);
    return;
  }
  for (const account of matches.slice(0, state.developerAccountsShown)) {
    const row = document.createElement("div");
    row.className = "developer-account-row";
    row.dataset.role = account.role;
    const identity = document.createElement("div");
    identity.className = "developer-account-identity";
    const name = document.createElement("strong");
    name.textContent = account.discordGlobalName || account.discordUsername || `Discord user ${account.discordId}`;
    const detail = document.createElement("small");
    detail.textContent = `${account.discordUsername ? `@${account.discordUsername} · ` : ""}${account.discordId}`;
    identity.append(name, detail);
    row.append(identity);
    const choices = developerRoleChoices(account);
    if (choices.length) {
      const select = document.createElement("select");
      select.className = "developer-account-select";
      select.setAttribute("aria-label", `Role for ${name.textContent}`);
      select.disabled = Boolean(state.developerRoleBusyId);
      for (const role of choices) {
        const option = document.createElement("option");
        option.value = role;
        option.textContent = DEVELOPER_ROLE_LABELS[role];
        option.title = DEVELOPER_ROLE_DETAILS[role];
        select.append(option);
      }
      select.value = account.role;
      select.addEventListener("change", () => changeDeveloperRole(account, select.value, select));
      row.append(select);
    } else {
      // no menu (the owner, or an administrator for anyone but the owner): the role as a badge, with why it's fixed
      const badge = document.createElement("span");
      badge.className = "developer-account-role";
      badge.textContent = DEVELOPER_ROLE_LABELS[account.role] || DEVELOPER_ROLE_LABELS.player;
      badge.title = account.role === "owner" ? "Protected" : "Only the owner changes administrators";
      row.append(badge);
    }
    container.append(row);
  }
  if (matches.length > state.developerAccountsShown) {
    const more = document.createElement("button");
    more.type = "button";
    more.className = "developer-account-more";
    more.textContent = `Show more (${matches.length - state.developerAccountsShown} more)`;
    more.addEventListener("click", () => {
      state.developerAccountsShown += 50;
      renderDeveloperAccountRows(container);
    });
    container.append(more);
  }
}

// Role chips with how many accounts have each role; picking one narrows the list.
function renderDeveloperRoleFilters(container, rows) {
  container.textContent = "";
  const counts = { all: state.developerAccounts.length };
  for (const account of state.developerAccounts) counts[account.role] = (counts[account.role] || 0) + 1;
  for (const role of DEVELOPER_ROLE_FILTERS) {
    if (role !== "all" && !counts[role]) continue;
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "developer-role-chip";
    chip.dataset.role = role;
    chip.setAttribute("aria-pressed", String(state.developerRoleFilter === role));
    chip.textContent = `${role === "all" ? "All" : `${DEVELOPER_ROLE_LABELS[role]}s`.replace("Owners", "Owner")} ${counts[role] || 0}`;
    chip.addEventListener("click", () => {
      state.developerRoleFilter = role;
      state.developerAccountsShown = 25;
      renderDeveloperRoleFilters(container, rows);
      renderDeveloperAccountRows(rows);
    });
    container.append(chip);
  }
}

function renderDeveloperSettings(container) {
  const visibilityCard = document.createElement("section");
  visibilityCard.className = "settings-card settings-display-card";
  const visibilityCopy = document.createElement("div");
  visibilityCopy.className = "settings-account";
  const visibilityTitle = document.createElement("strong");
  visibilityTitle.textContent = "Developer tools";
  const visibilityDetail = document.createElement("small");
  visibilityDetail.textContent = "This section is provided only when the server authorizes your Discord account.";
  visibilityCopy.append(visibilityTitle, visibilityDetail);
  const toggle = document.createElement("label");
  toggle.className = "settings-toggle";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = Boolean(state.preferences.developerMode);
  let modeStatusRequest = 0;
  input.addEventListener("change", () => {
    state.preferences.developerMode = input.checked;
    developerAccountWrites.modeChanged();
    persistLocalTracking();
    applyDeveloperVisibility();
    previewButton.hidden = !developerModeEnabled();
    if (state.sidebarView === "itemlog" || state.sidebarView === "aniilog") renderCatalogPreview();
    const selected = input.checked, token = authSessionToken(), request = ++modeStatusRequest;
    modeStatus.textContent = "Acknowledging server Developer mode…";
    void developerAccountWrites.setMode(selected).then(() => {
      if (request === modeStatusRequest && token === authSessionToken() && selected === state.preferences.developerMode)
        modeStatus.textContent = selected ? "Server Developer mode is on." : "Server Developer mode is off.";
    }, () => {
      if (request === modeStatusRequest && token === authSessionToken() && selected === state.preferences.developerMode)
        modeStatus.textContent = "Server Developer mode was not acknowledged. Retry the selection or opening the preview.";
    });
  });
  const toggleCopy = document.createElement("span");
  const toggleTitle = document.createElement("strong");
  toggleTitle.textContent = "Developer mode";
  const toggleDetail = document.createElement("small");
  toggleDetail.textContent = "Show build audit status and developer-only diagnostics.";
  toggleCopy.append(toggleTitle, toggleDetail);
  toggle.append(input, toggleCopy);
  visibilityCard.append(visibilityCopy, toggle);
  const modeStatus = document.createElement("p");
  modeStatus.className = "database-meta";
  modeStatus.setAttribute("role", "status");
  visibilityCard.append(modeStatus);
  const audit = document.createElement("p");
  audit.className = "database-meta developer-audit-summary";
  audit.textContent = els.mapMeta.textContent;
  visibilityCard.append(audit);
  const previewButton = document.createElement("button");
  previewButton.type = "button";
  previewButton.className = "catalog-showcase-button developer-preview-button";
  previewButton.textContent = "Open in-progress Aniimo viewer";
  previewButton.hidden = !developerModeEnabled();
  previewButton.addEventListener("click", () => void openDeveloperModelPreview(previewButton));
  visibilityCard.append(previewButton);
  container.append(visibilityCard);

  if (!state.canGrantRoles) return;
  const accessCard = document.createElement("section");
  accessCard.className = "settings-card settings-display-card";
  const accessCopy = document.createElement("div");
  accessCopy.className = "settings-account";
  const accessTitle = document.createElement("strong");
  accessTitle.textContent = "Roles";
  const accessDetail = document.createElement("small");
  accessDetail.textContent = state.canGrantAdministrator
    ? "Every Discord account that has signed in to AniiLogs. Testers get the Beta Menu only; developers get Developer Mode and the Beta Menu; administrators also read log reports and manage roles."
    : "Every Discord account that has signed in to AniiLogs. Testers get the Beta Menu only; developers get Developer Mode and the Beta Menu. Only the owner changes administrators.";
  accessCopy.append(accessTitle, accessDetail);
  const field = document.createElement("label");
  field.className = "developer-account-search";
  const fieldLabel = document.createElement("span");
  fieldLabel.textContent = "Search signed-in accounts";
  const search = document.createElement("input");
  search.type = "search";
  search.autocomplete = "off";
  search.placeholder = "Name, username, or Discord ID";
  search.value = state.developerAccountSearch;
  const accountRows = document.createElement("div");
  accountRows.className = "developer-account-list";
  search.addEventListener("input", () => {
    state.developerAccountSearch = search.value;
    state.developerAccountsShown = 25;
    renderDeveloperAccountRows(accountRows);
  });
  field.append(fieldLabel, search);
  const filters = document.createElement("div");
  filters.className = "developer-role-filters";
  filters.setAttribute("role", "group");
  filters.setAttribute("aria-label", "Show accounts with role");
  accessCard.append(accessCopy, filters, field, accountRows);
  renderDeveloperRoleFilters(filters, accountRows);
  renderDeveloperAccountRows(accountRows);
  if (state.developerAccountsTruncated) {
    const truncated = document.createElement("p");
    truncated.className = "settings-language-note";
    truncated.textContent = "Only the 2,000 most recent signed-in accounts are listed; search finds them by name, username or ID.";
    accessCard.append(truncated);
  }
  if (state.developerRoleStatus) {
    const status = document.createElement("p");
    status.className = "settings-language-note";
    status.setAttribute("role", "status");
    status.textContent = state.developerRoleStatus;
    accessCard.append(status);
  }
  container.append(accessCard);
  if (!state.developerAccountsLoaded && !state.developerAccountsLoading) void loadDeveloperAccounts();
}

// Desktop app tab: the tokens the aLogs desktop app uses to send records to the leaderboards, and the in-game
// characters linked to this account. Shown to signed-in users.
function settingsCard(title, detail) {
  const card = document.createElement("section");
  card.className = "settings-card desktop-settings-card";
  const heading = document.createElement("div");
  heading.className = "settings-account";
  const strong = document.createElement("strong");
  strong.textContent = title;
  const small = document.createElement("small");
  small.textContent = detail;
  heading.append(strong, small);
  card.append(heading);
  return card;
}

// Developers: "that character is mine" requests players sent from the desktop app. Each shows the player's proof next
// to the proof of the account holding the UID now; granting moves the UID, rejecting leaves it. Nothing is automatic.
function characterDisputesCard() {
  const card = settingsCard("Character disputes",
    "Sent by players whose game-menu proof was refused because another account proved that UID first. Compare the two proofs before deciding.");
  const list = document.createElement("div");
  list.className = "dispute-list";
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  card.append(list, status);
  const proofImage = async (path) => {
    const image = document.createElement("img");
    image.className = "dispute-proof";
    image.alt = "Game menu proof";
    try {
      const response = await apiFetch(path);
      if (response.ok) image.src = URL.createObjectURL(await response.blob());
      else image.alt = "No proof on file";
    } catch {
      image.alt = "Proof could not be loaded";
    }
    return image;
  };
  async function load() {
    try {
      const response = await apiFetch("/admin/character-disputes");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const { disputes } = await response.json();
      list.replaceChildren(...await Promise.all(disputes.map(async (dispute) => {
        const item = document.createElement("article");
        item.className = `dispute${dispute.status === "open" ? "" : " is-closed"}`;
        const head = document.createElement("p");
        head.textContent = `UID ${dispute.gameUid}: ${dispute.claimant} says "${dispute.name}" is theirs. `
          + `Held by ${dispute.holder || "nobody"}${dispute.holderName ? ` as "${dispute.holderName}"` : ""}`
          + `${dispute.holderVerifiedAt ? " (proven)" : ""}. ${settingsDate(dispute.createdAt)}`
          + `${dispute.status === "open" ? "" : ` - ${dispute.status}`}`;
        item.append(head);
        if (dispute.note) item.append(Object.assign(document.createElement("blockquote"), { textContent: dispute.note }));
        const proofs = document.createElement("div");
        proofs.className = "dispute-proofs";
        proofs.append(await proofImage(`/admin/character-disputes/${dispute.id}/proof`), await proofImage(`/admin/characters/${dispute.gameUid}/proof`));
        item.append(proofs);
        if (dispute.status === "open") {
          const row = document.createElement("div");
          row.className = "desktop-settings-row";
          for (const [action, label] of [["grant", `Give the UID to ${dispute.claimant}`], ["reject", "Reject"]]) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = label;
            button.addEventListener("click", async () => {
              const result = await apiFetch(`/admin/character-disputes/${dispute.id}`, {
                method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }),
              });
              status.textContent = result.ok ? (action === "grant" ? "UID moved." : "Dispute rejected.") : "Could not update the dispute.";
              void load();
            });
            row.append(button);
          }
          // administrators and the owner: the whole AniiLogs account moves (transferPanel)
          if (state.canTransferAccounts) {
            const transfer = document.createElement("button");
            transfer.type = "button";
            transfer.className = "dispute-transfer";
            transfer.textContent = `Transfer everything to ${dispute.claimant}…`;
            transfer.addEventListener("click", () => void transferPanel(item, dispute, status, load));
            row.insertBefore(transfer, row.lastChild);
          }
          item.append(row);
          if (state.canTransferAccounts) item.append(Object.assign(document.createElement("p"), {
            className: "dispute-hint",
            textContent: "Give the UID: only the character moves. Transfer everything: the whole AniiLogs account moves.",
          }));
        }
        return item;
      })));
      status.textContent = disputes.length ? "" : "No disputes.";
    } catch {
      status.textContent = "Disputes could not be loaded.";
    }
  }
  void load();
  return card;
}

// "Transfer everything" on a dispute: what moves (counted by the server), then TRANSFER typed to confirm. Every
// character stays with the claimant but must be proven again from the game menu, and the holder's aLogs sign-ins end.
async function transferPanel(item, dispute, status, reload) {
  item.querySelector(".dispute-confirm")?.remove();
  const panel = document.createElement("div");
  panel.className = "dispute-confirm";
  item.append(panel);
  let counts;
  try {
    const response = await apiFetch(`/admin/character-disputes/${dispute.id}/transfer`);
    counts = await response.json();
    if (!response.ok) throw new Error(window.AniipediaI18n?.serverMessage(counts, `HTTP ${response.status}`) || counts.error || `HTTP ${response.status}`);
  } catch (error) {
    panel.textContent = `Couldn't count what would move: ${error.message}`;
    return;
  }
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const title = Object.assign(document.createElement("strong"), { textContent: `Move everything from ${counts.from} to ${counts.to}?` });
  const list = document.createElement("ul");
  for (const text of [
    `${plural(counts.characters, "character")} - each must be proven again from the game menu`,
    `${plural(counts.runs, "run")} and menu bests, with their pictures`,
    `${plural(counts.photos, "photo")}, game progress and cloud map progress${counts.mapShares ? `, ${plural(counts.mapShares, "map share")}` : ""}`,
    `${plural(counts.appSignIns, "aLogs sign-in")} of ${counts.from} signed out - sign aLogs in again as ${counts.to}`,
  ]) list.append(Object.assign(document.createElement("li"), { textContent: text }));
  const note = Object.assign(document.createElement("p"), {
    textContent: `${counts.from} keeps only an empty profile. Runs ${counts.to} already has stay as they are. The dispute is marked granted. This can't be undone from here.`,
  });
  const row = document.createElement("div");
  row.className = "desktop-settings-row";
  const input = Object.assign(document.createElement("input"), { type: "text", autocomplete: "off", spellcheck: false });
  input.setAttribute("aria-label", "Type TRANSFER to confirm");
  const go = Object.assign(document.createElement("button"), { type: "button", className: "dispute-transfer-go", textContent: "Transfer everything", disabled: true });
  const cancel = Object.assign(document.createElement("button"), { type: "button", textContent: "Cancel" });
  input.addEventListener("input", () => { go.disabled = input.value.trim() !== "TRANSFER"; });
  cancel.addEventListener("click", () => panel.remove());
  go.addEventListener("click", async () => {
    go.disabled = true;
    const result = await apiFetch(`/admin/character-disputes/${dispute.id}`, {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "transfer", confirm: "TRANSFER" }),
    });
    const reply = await result.json().catch(() => ({}));
    status.textContent = result.ok
      ? `Moved to ${counts.to}: ${plural(reply.transferred?.runs ?? 0, "run")}, ${plural(reply.transferred?.characters ?? 0, "character")}. They prove each character again from the game menu.`
      : `Could not transfer: ${window.AniipediaI18n?.serverMessage(reply, `HTTP ${result.status}`) || reply.error || `HTTP ${result.status}`}`;
    void reload();
  });
  row.append(Object.assign(document.createElement("span"), { textContent: "Type TRANSFER:" }), input, go, cancel);
  panel.replaceChildren(title, list, note, row);
  input.focus();
}

function settingsDate(unix) {
  return unix ? new Date(unix * 1000).toLocaleDateString(window.AniipediaI18n?.intlLocale, { year: "numeric", month: "short", day: "numeric" }) : "never";
}

function renderDesktopSettings(container) {
  const tokensCard = settingsCard(
    "Desktop app tokens",
    "The aLogs desktop app uses a token to send your records to the leaderboards. Create one, paste it into the app (Leaderboards & account), and keep it private - it is shown only once.",
  );
  const createRow = document.createElement("div");
  createRow.className = "desktop-settings-row";
  const label = document.createElement("input");
  label.type = "text";
  label.maxLength = 60;
  label.placeholder = "Label (e.g. Gaming PC)";
  const create = document.createElement("button");
  create.type = "button";
  create.textContent = "Create token";
  createRow.append(label, create);
  const fresh = document.createElement("div");
  fresh.className = "desktop-settings-row desktop-settings-token";
  fresh.hidden = true;
  const freshValue = document.createElement("code");
  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = "Copy";
  fresh.append(freshValue, copy);
  const tokenList = document.createElement("ul");
  tokenList.className = "desktop-settings-list";
  const tokenStatus = document.createElement("p");
  tokenStatus.setAttribute("role", "status");
  tokensCard.append(createRow, fresh, tokenStatus, tokenList);

  const charactersCard = settingsCard(
    "Linked characters",
    "Your in-game characters, so your records show under your character name. Only the desktop app links them: it reads your name from the game menu (Esc or Start), right above your UID, and sends that as proof. A UID belongs to one account.",
  );
  const characterList = document.createElement("ul");
  characterList.className = "desktop-settings-list";
  const characterStatus = document.createElement("p");
  characterStatus.setAttribute("role", "status");
  charactersCard.append(characterList, characterStatus);
  container.append(tokensCard, charactersCard);
  if (state.developerModeAvailable) container.append(characterDisputesCard());

  function listItem(text, actionLabel, action) {
    const item = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = text;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = actionLabel;
    button.addEventListener("click", action);
    item.append(span, button);
    return item;
  }

  async function loadTokens() {
    try {
      const response = await apiFetch("/leaderboard/tokens");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const { tokens } = await response.json();
      tokenList.replaceChildren(...tokens.map((token) => listItem(
        `${token.label} - created ${settingsDate(token.createdAt)}, last used ${settingsDate(token.lastUsedAt)}`,
        "Revoke",
        async () => {
          if (!window.confirm(`Revoke "${token.label}"? The desktop app using it will stop sending records.`)) return;
          await apiFetch(`/leaderboard/tokens/${token.tokenId}`, { method: "DELETE" });
          void loadTokens();
        },
      )));
      if (!fresh.hidden) return;
      tokenStatus.textContent = tokens.length ? "" : "No tokens yet.";
    } catch {
      tokenStatus.textContent = "Tokens could not be loaded.";
    }
  }

  async function loadCharacters() {
    try {
      const response = await apiFetch("/leaderboard/characters");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const { characters } = await response.json();
      const useFor = (uid) => {
        // whose map, Aniilog and Item-log progress this browser shows (the companion app always uses the game's own)
        try {
          if (uid) window.localStorage.setItem("aniilogs:active-character", uid);
          else window.localStorage.removeItem("aniilogs:active-character");
        } catch {
          return;
        }
        window.location.reload();
      };
      characterList.replaceChildren(...characters.map((character) => {
        const item = listItem(
          `${character.name || "Unnamed"} - UID ${character.gameUid} (${character.verified ? "proven in the game menu" : "not proven yet: open the game menu with the app running"})`,
          "Unlink",
          async () => {
            if (!window.confirm(`Unlink ${character.name || character.gameUid} from your account?`)) return;
            await apiFetch(`/leaderboard/characters/${character.gameUid}`, { method: "DELETE" });
            void loadCharacters();
          },
        );
        const active = character.gameUid === ACTIVE_CHARACTER;
        const pick = document.createElement("button");
        pick.type = "button";
        pick.textContent = active ? "Checklists shown" : "Show its checklists";
        pick.disabled = active || ACTIVE_CHARACTER_FROM_APP;
        pick.title = ACTIVE_CHARACTER_FROM_APP ? "Inside the companion app, the character you're playing is used." : "";
        pick.addEventListener("click", () => useFor(character.gameUid));
        item.insertBefore(pick, item.lastElementChild);
        const main = document.createElement("button");
        main.type = "button";
        main.textContent = character.main ? "Main" : "Make main";
        main.disabled = Boolean(character.main);
        main.title = "Your profile's collection progress and name follow your main character.";
        main.addEventListener("click", async () => {
          const response = await apiFetch("/profile/main", { method: "PUT", headers: { "content-type": "application/json" },
            body: JSON.stringify({ gameUid: character.gameUid }) });
          characterStatus.textContent = response.ok ? `${character.name || character.gameUid} is now your main character.` : "Could not change your main character.";
          void loadCharacters();
        });
        item.insertBefore(main, pick);
        return item;
      }));
      if (characters.length && ACTIVE_CHARACTER && !ACTIVE_CHARACTER_FROM_APP) {
        const back = listItem("Your account's own progress (from before characters had their own)", "Show it", () => useFor(""));
        characterList.append(back);
      }
      characterStatus.textContent = characters.length ? "" : "No characters linked yet.";
    } catch {
      characterStatus.textContent = "Characters could not be loaded.";
    }
  }

  create.addEventListener("click", async () => {
    create.disabled = true;
    try {
      const response = await apiFetch("/leaderboard/tokens", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label: label.value.trim() || "Desktop app" }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const { token } = await response.json();
      freshValue.textContent = token;
      fresh.hidden = false;
      label.value = "";
      tokenStatus.textContent = "Copy this token now - it will not be shown again.";
      void loadTokens();
    } catch {
      tokenStatus.textContent = "Could not create a token. Try again.";
    } finally {
      create.disabled = false;
    }
  });
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(freshValue.textContent);
      copy.textContent = "Copied";
    } catch {
      copy.textContent = "Select and copy it";
    }
  });
  void loadTokens();
  void loadCharacters();
}

function renderSettings() {
  els.settingsContent.textContent = "";
  const availableTabs = new Set([
    "general",
    ...(authSessionToken() ? ["desktop"] : []),
    ...(state.developerModeAvailable ? ["developer"] : []),
  ]);
  if (!availableTabs.has(state.settingsActiveTab)) state.settingsActiveTab = "general";
  const tabs = renderSettingsTabs();
  const settingsPanel = document.createElement("div");
  settingsPanel.id = "settingsTabPanel";
  settingsPanel.className = "settings-tab-panel";
  settingsPanel.setAttribute("role", "tabpanel");
  settingsPanel.setAttribute("aria-labelledby", `settingsTab-${state.settingsActiveTab}`);
  els.settingsContent.append(tabs, settingsPanel);
  if (state.settingsActiveTab === "developer") {
    renderDeveloperSettings(settingsPanel);
    return;
  }
  if (state.settingsActiveTab === "desktop") {
    renderDesktopSettings(settingsPanel);
    return;
  }

  const languageCard = document.createElement("section");
  languageCard.className = "settings-card settings-language-card";
  const languageCopy = document.createElement("div");
  languageCopy.className = "settings-account";
  const languageTitle = document.createElement("strong");
  languageTitle.textContent = "Language";
  const languageDetail = document.createElement("small");
  languageDetail.textContent = "Game data and website interface";
  languageCopy.append(languageTitle, languageDetail);
  const languageLabel = document.createElement("label");
  languageLabel.className = "settings-language-field";
  const languageLabelText = document.createElement("span");
  languageLabelText.textContent = "Display language";
  const languageSelect = document.createElement("select");
  languageSelect.dataset.siteLanguageSelect = "";
  Object.entries(window.AniipediaI18n.languages).forEach(([locale, metadata]) => {
    const option = document.createElement("option");
    option.value = locale;
    option.textContent = metadata.label;
    option.dataset.i18nSkip = "";
    languageSelect.append(option);
  });
  languageSelect.value = shownLanguage();
  languageSelect.addEventListener("change", () => {
    state.preferences.language = window.AniipediaI18n.setPreferredLocale(languageSelect.value, { reload: false });
    persistLocalTracking();
    window.location.reload();
  });
  languageLabel.append(languageLabelText, languageSelect);
  const languageNote = document.createElement("small");
  languageNote.className = "settings-language-note";
  languageNote.textContent = "Language changes apply after the page reloads.";
  languageCard.append(languageCopy, languageLabel, languageNote);
  settingsPanel.append(languageCard);

  // Show beta items: the July playtest archive (runes) in the Item-log; off by default.
  const betaCard = document.createElement("section");
  betaCard.className = "settings-card settings-display-card settings-beta-items-card";
  const betaToggle = document.createElement("label");
  betaToggle.className = "settings-toggle";
  const betaInput = document.createElement("input");
  betaInput.type = "checkbox";
  betaInput.checked = betaItemsShown();
  betaInput.addEventListener("change", () => {
    state.preferences.showBetaItems = betaInput.checked;
    persistLocalTracking();
    applyBetaItemsVisibility();
  });
  const betaCopy = document.createElement("span");
  const betaTitle = document.createElement("strong");
  betaTitle.textContent = "Show beta items";
  const betaDetail = document.createElement("small");
  betaDetail.textContent = "Items and systems from the July playtest that aren't in the live game, like runes";
  betaCopy.append(betaTitle, betaDetail);
  betaToggle.append(betaInput, betaCopy);
  betaCard.append(betaToggle);
  settingsPanel.append(betaCard);

  const selectionPlacementCard = document.createElement("section");
  selectionPlacementCard.className = "settings-card settings-selection-placement-card";
  const selectionPlacementCopy = document.createElement("div");
  selectionPlacementCopy.className = "settings-account";
  const selectionPlacementTitle = document.createElement("strong");
  selectionPlacementTitle.textContent = "Map selection details";
  const selectionPlacementDetail = document.createElement("small");
  selectionPlacementDetail.textContent = "Keep selected marker details out of the filter list on desktop. Placement updates immediately.";
  selectionPlacementCopy.append(selectionPlacementTitle, selectionPlacementDetail);
  const selectionPlacementLabel = document.createElement("label");
  selectionPlacementLabel.className = "settings-selection-placement-field";
  const selectionPlacementLabelText = document.createElement("span");
  selectionPlacementLabelText.textContent = "Desktop position";
  const selectionPlacementSelect = document.createElement("select");
  [
    { value: "top-left", label: "Top left" },
    { value: "top-right", label: "Top right" },
    { value: "bottom-left", label: "Bottom left" },
    { value: "bottom-right", label: "Bottom right" },
    { value: "floating", label: "At selected marker (draggable, recommended)" },
    { value: "sidebar", label: "Sidebar" },
  ].forEach(({ value, label }) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    selectionPlacementSelect.append(option);
  });
  selectionPlacementSelect.value = normalizeDesktopSelectionPlacement(state.preferences.mapSelectionPlacement);
  selectionPlacementSelect.addEventListener("change", () => {
    state.preferences.mapSelectionPlacement = normalizeDesktopSelectionPlacement(selectionPlacementSelect.value);
    state.preferences.mapSelectionPopupVersion = 2;
    persistLocalTracking();
    syncDesktopSelectionPlacement();
  });
  selectionPlacementLabel.append(selectionPlacementLabelText, selectionPlacementSelect);
  const selectionDefaultLabel = document.createElement("label");
  selectionDefaultLabel.className = "settings-selection-placement-field";
  const selectionDefaultLabelText = document.createElement("span");
  selectionDefaultLabelText.textContent = "Desktop default state";
  const selectionDefaultSelect = document.createElement("select");
  [
    { value: "expanded", label: "Expanded" },
    { value: "minimized", label: "Minimized" },
  ].forEach(({ value, label }) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    selectionDefaultSelect.append(option);
  });
  selectionDefaultSelect.value = normalizeSelectionDefaultState(state.preferences.mapSelectionDefaultState);
  selectionDefaultSelect.addEventListener("change", () => {
    state.preferences.mapSelectionDefaultState = normalizeSelectionDefaultState(selectionDefaultSelect.value);
    persistLocalTracking();
    setDesktopSelectionMinimized(state.preferences.mapSelectionDefaultState === "minimized");
  });
  selectionDefaultLabel.append(selectionDefaultLabelText, selectionDefaultSelect);
  const selectionPlacementNote = document.createElement("small");
  selectionPlacementNote.className = "settings-language-note";
  selectionPlacementNote.textContent = "The floating panel opens beside the marker you select and can be dragged by its heading. Mobile uses a compact touch bar that expands into a bottom sheet.";
  selectionPlacementCard.append(
    selectionPlacementCopy,
    selectionPlacementLabel,
    selectionDefaultLabel,
    selectionPlacementNote,
  );
  settingsPanel.append(selectionPlacementCard);

  const stats = document.createElement("div");
  stats.className = "settings-stats";
  const timerStat = document.createElement("div");
  timerStat.className = "settings-stat";
  const timerValue = document.createElement("strong");
  timerValue.textContent = String(state.tracking.size);
  const timerLabel = document.createElement("span");
  timerLabel.textContent = "Tracked items";
  timerStat.append(timerValue, timerLabel);
  const completeStat = document.createElement("div");
  completeStat.className = "settings-stat";
  const completeValue = document.createElement("strong");
  completeValue.textContent = String(totalChecklistCompletions());
  const completeLabel = document.createElement("span");
  completeLabel.textContent = "Checklist entries";
  completeStat.append(completeValue, completeLabel);
  stats.append(timerStat, completeStat);

  if (!state.cloudSyncAuthenticated) {
    const account = document.createElement("div");
    account.className = "settings-card";
    const identity = document.createElement("div");
    identity.className = "settings-account";
    const name = document.createElement("strong");
    name.textContent = "This browser";
    const detail = document.createElement("small");
    detail.textContent = "Local tracking and checklist data";
    identity.append(name, detail);
    const actions = document.createElement("div");
    actions.className = "settings-actions";
    const reset = document.createElement("button");
    reset.type = "button";
    reset.className = "settings-danger";
    reset.textContent = state.pendingReset ? "Resetting..." : "Reset browser data";
    reset.disabled = state.pendingReset;
    reset.addEventListener("click", resetLocalData);
    actions.append(reset);
    account.append(identity, stats, actions);
    settingsPanel.append(account);
  }

  const cloudAccount = document.createElement("div");
  cloudAccount.className = "settings-card";
  const cloudIdentity = document.createElement("div");
  cloudIdentity.className = "settings-account";
  const cloudTitle = document.createElement("strong");
  cloudTitle.textContent = "Cloud account";
  const cloudDetail = document.createElement("small");
  if (state.cloudSyncTooBig) cloudDetail.classList.add("sync-too-big");
  cloudDetail.textContent = state.cloudSyncTooBig ? cloudSyncStatus() : state.cloudSyncAuthenticated
    ? "Signed in with Discord · tracking and checklist progress sync across devices"
    : CLOUD_SYNC_ENABLED
      ? "Not signed in · browser progress remains local"
      : "Account sync is not configured in this preview";
  cloudIdentity.append(cloudTitle, cloudDetail);
  if (state.cloudSyncAuthenticated) cloudAccount.append(cloudIdentity, stats);
  const cloudActions = document.createElement("div");
  cloudActions.className = "settings-actions";
  const privacyLink = document.createElement("a");
  privacyLink.className = "settings-link";
  privacyLink.href = "/privacy.html";
  privacyLink.textContent = "Privacy";
  cloudActions.append(privacyLink);
  if (state.cloudSyncAuthenticated) {
    const logout = document.createElement("button");
    logout.type = "button";
    logout.textContent = "Log out";
    logout.addEventListener("click", () => void logoutCloudAccount());
    const deleteAccount = document.createElement("button");
    deleteAccount.type = "button";
    deleteAccount.className = "settings-danger";
    deleteAccount.textContent = "Delete account";
    deleteAccount.addEventListener("click", () => void deleteCloudAccount());
    cloudActions.append(logout, deleteAccount);
  } else if (CLOUD_SYNC_ENABLED) {
    const signIn = document.createElement("a");
    signIn.className = "settings-link";
    signIn.href = `${API_URL}/auth/discord/start?return_to=${encodeURIComponent(signInReturnUrl())}`;
    signIn.textContent = "Sign in with Discord";
    cloudActions.append(signIn);
  }
  if (!state.cloudSyncAuthenticated) cloudAccount.append(cloudIdentity);
  cloudAccount.append(cloudActions);
  settingsPanel.append(cloudAccount);

  // (Magic Attack is no longer a game stat, so the old "Show Magic Attack" display setting is gone.)
  if (!state.cloudSyncAuthenticated) appendSettingsStorageError(settingsPanel);
}

function openSettings() {
  if (state.settingsOpen) return;
  state.settingsOpen = true;
  state.settingsFocusReturn = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  state.settingsThemeDraft = themeDraftFromPreferences();
  renderSettings();
  els.settingsOverlay.hidden = false;
  els.settingsButton.setAttribute("aria-expanded", "true");
  window.requestAnimationFrame(() => els.settingsCloseButton.focus());
}

function closeSettings() {
  if (!state.settingsOpen) return;
  if (!themeDraftMatchesPreferences(state.settingsThemeDraft)) {
    const message = window.AniipediaI18n.translate(
      "You have unapplied theme changes. Close Settings and discard this draft?",
    );
    if (!window.confirm(message)) return;
  }
  state.settingsOpen = false;
  state.settingsThemeDraft = null;
  els.settingsOverlay.hidden = true;
  els.settingsButton.setAttribute("aria-expanded", "false");
  const focusTarget = state.settingsFocusReturn || els.settingsButton;
  state.settingsFocusReturn = null;
  focusTarget.focus();
}

function renderGitHubChangelog(commits) {
  const fragment = document.createDocumentFragment();
  const publicCommits = commits
    .filter((entry) => !CHANGELOG_INTERNAL_MARKER_RE.test(String(entry?.commit?.message || "")))
    .slice(0, CHANGELOG_PUBLIC_ENTRY_LIMIT);
  publicCommits.forEach((entry) => {
    const commit = entry?.commit || {};
    const subject = String(commit.message || "GitHub update").split(/\r?\n/, 1)[0];
    const sha = String(entry?.sha || "").slice(0, 7);
    const url = String(entry?.html_url || "");
    const dateValue = commit?.committer?.date || commit?.author?.date || "";
    const date = dateValue ? new Date(dateValue) : null;
    const article = document.createElement("article");
    article.className = "changelog-release";
    const header = document.createElement("header");
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noreferrer";
    link.textContent = subject;
    link.title = "View this commit diff on GitHub";
    const time = document.createElement("time");
    if (date && !Number.isNaN(date.getTime())) {
      time.dateTime = date.toISOString();
      time.textContent = new Intl.DateTimeFormat(window.AniipediaI18n?.intlLocale, { dateStyle: "medium" }).format(date);
    }
    header.append(link, time);
    const metadata = document.createElement("p");
    metadata.className = "changelog-commit-sha";
    metadata.textContent = sha ? `Commit ${sha}` : "GitHub commit";
    article.append(header, metadata);
    fragment.append(article);
  });
  if (!publicCommits.length) {
    const empty = document.createElement("p");
    empty.textContent = "No published changes are available.";
    fragment.append(empty);
  }
  els.changelogContent.replaceChildren(fragment);
}

async function loadGitHubChangelog() {
  const token = ++state.changelogLoadToken;
  els.changelogContent.textContent = "Loading GitHub changes...";
  try {
    const response = await fetch(GITHUB_COMMITS_URL, {
      cache: "no-store",
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!response.ok) throw new Error(`GitHub returned ${response.status}`);
    const commits = await response.json();
    if (token !== state.changelogLoadToken) return;
    if (!Array.isArray(commits) || !commits.length) throw new Error("No commits were returned");
    renderGitHubChangelog(commits);
  } catch (error) {
    if (token !== state.changelogLoadToken) return;
    els.changelogContent.textContent = "The changelog is unavailable right now. You can still view all changes on GitHub.";
    els.changelogContent.classList.add("changelog-error");
  }
}

function openChangelog() {
  if (state.changelogOpen) return;
  state.changelogOpen = true;
  state.changelogFocusReturn = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  els.changelogOverlay.hidden = false;
  els.appVersion.setAttribute("aria-expanded", "true");
  els.changelogContent.classList.remove("changelog-error");
  void loadGitHubChangelog();
  window.requestAnimationFrame(() => els.changelogCloseButton.focus());
}

function closeChangelog() {
  if (!state.changelogOpen) return;
  state.changelogOpen = false;
  state.changelogLoadToken += 1;
  els.changelogOverlay.hidden = true;
  els.appVersion.setAttribute("aria-expanded", "false");
  const focusTarget = state.changelogFocusReturn || els.appVersion;
  state.changelogFocusReturn = null;
  focusTarget.focus();
}

function isCatalogView(view = state.sidebarView) {
  return view === "aniilog" || view === "itemlog";
}

function isFullPanelView(view = state.sidebarView) {
  return isCatalogView(view) || view === "team" || view === "checklist";
}

const ANIILOG_CLASS_ORDER = Object.freeze(["DPS", "REGEN", "BREAK", "HEALER", "SUPPORT"]);

function ensureAniilogData() {
  if (state.aniilogData) return Promise.resolve(state.aniilogData);
  if (state.aniilogLoadPromise) return state.aniilogLoadPromise;

  state.aniilogLoadPromise = Promise.all([
    fetch(ANIILOG_DATA_URL),
    fetch(ANIILOG_MEDIA_URL),
    fetch(ANIILOG_RARITY_MANIFEST_URL),
    fetch(ANIILOG_ARTWORK_MANIFEST_URL),
    loadOptionalLiveViewerManifest(),
  ])
    .then(async ([dataResponse, mediaResponse, rarityResponse, artworkResponse, liveViewerCandidate]) => {
      if (!dataResponse.ok) throw new Error(`Could not load ${ANIILOG_DATA_URL}`);
      if (!mediaResponse.ok) throw new Error(`Could not load ${ANIILOG_MEDIA_URL}`);
      const payload = await dataResponse.json();
      const media = await mediaResponse.json();
      const rarityManifest = rarityResponse.ok ? await rarityResponse.json() : null;
      const artworkCandidate = artworkResponse.ok
        ? await artworkResponse.json().catch(() => null)
        : null;
      if (!Array.isArray(payload?.entries) || !payload?.totals) {
        throw new Error("Aniilog data has an invalid format");
      }
      if (!Array.isArray(media?.entries) || media.package_version !== payload.package_version) {
        throw new Error("Aniilog media has an invalid package identity");
      }
      const rarityRows = rarityManifest?.rarity_ui_order;
      if (rarityManifest && (
        rarityManifest.source_release !== payload.package_version
        || !Array.isArray(rarityRows)
        || rarityRows.length < 1
        || rarityRows.length > 64
        || rarityRows.some((row) => !/^[a-z0-9-]{1,64}$/u.test(String(row?.id || ""))
          || typeof row?.label !== "string" || !row.label.trim() || row.label.length > 120)
        || new Set(rarityRows.map((row) => row.id)).size !== rarityRows.length
      )) {
        throw new Error("Aniilog rarity manifest has an invalid source package");
      }
      const mediaByForm = new Map(media.entries.map((entry) => [String(entry.form_id || ""), entry]));
      if (mediaByForm.size !== payload.entries.length) {
        throw new Error("Aniilog media does not exactly cover the visible forms");
      }
      for (const entry of payload.entries) {
        const mediaEntry = mediaByForm.get(String(entry.form_id || ""));
        // A form whose showcase video is not made yet has a media row with no video.
        if (!mediaEntry) throw new Error(`Aniilog media is missing form ${entry.form_id}`);
        entry.video = mediaEntry.video;
        entry.video_layout = mediaEntry.video_layout;
        entry.model = mediaEntry.model || "";
        entry.model_label = mediaEntry.model_label || "";
        const videoVariants = approvedPetManualVariants(artworkCandidate, entry, payload.package_version);
        const reviewedCommon = videoVariants.find((variant) => variant.id === "common");
        const shippedCommon = reviewedCommon ? {
          ...reviewedCommon,
          video: reviewedCommon.video || mediaEntry.video,
          video_layout: reviewedCommon.video_layout || mediaEntry.video_layout,
        } : {
          id: "common",
          rarity_id: "0",
          label: "Common",
          video: mediaEntry.video,
          video_layout: mediaEntry.video_layout,
          renderSource: "shipped-petmanual",
          renderVerified: true,
        };
        entry.showcase_variants = [
          shippedCommon,
          ...videoVariants.filter((variant) => variant.id !== "common"),
        ];
      }
      window.AniipediaI18n.registerDisplay(payload.localizations);
      await window.AniilogsSkillTags.ready;
      (payload.entries || []).forEach((entry) => window.AniilogsSkillTags.addSupportTags(window.AniilogsSkillTags.abilities(entry)));
      state.aniilogData = payload;
      state.aniilogRarityManifest = rarityManifest;
      state.aniilogArtworkManifest = artworkCandidate?.schema === "aniilogs.private.petmanual-artwork-manifest.v1"
        && artworkCandidate?.reviewStatus === "approved"
        && String(artworkCandidate?.sourcePackage ?? "") === String(payload.package_version ?? "")
        ? artworkCandidate
        : null;
      state.aniilogLiveViewerManifest = liveViewerCandidate?.schema === "aniilogs.public.live-viewer-manifest.v1"
        && liveViewerCandidate?.reviewStatus === "approved"
        && String(liveViewerCandidate?.sourcePackage ?? "") === String(payload.package_version ?? "")
        ? liveViewerCandidate
        : null;
      state.aniilogLoadError = "";
      return payload;
    })
    .catch((error) => {
      state.aniilogData = null;
      state.aniilogLoadError = error instanceof Error ? error.message : String(error);
      return null;
    })
    .finally(() => {
      state.aniilogLoadPromise = null;
      if (state.sidebarView === "aniilog") renderCatalogPreview();
    });

  return state.aniilogLoadPromise;
}

function preloadAniilogData() {
  void ensureAniilogData().catch(() => {});
}

const DEVELOPER_ONLY_ITEM_NAME_PATTERNS = Object.freeze([
  /^Test Furniture No\.\s*\d+$/iu,
  /^Avatar Frame Test$/iu,
  /^Test Held Item\s*#?\s*\d+$/iu,
  /^Test Invitation Letter$/iu,
  /^View All Items$/iu,
]);

// Unreleased, test and placeholder items live in the Developer Mode overlay (dev/itemlog/overlay.json),
// not in the public file; the name patterns only guard against a test row slipping into public data.
function isTestNamedItemlogEntry(entry) {
  const name = String(entry?.name || "").trim();
  return DEVELOPER_ONLY_ITEM_NAME_PATTERNS.some((pattern) => pattern.test(name));
}

let itemlogOverlayMerge = { overlay: null, entries: null, merged: null };
function itemlogEntriesWithDeveloperOverlay(entries) {
  if (!developerContentAllowed()) return entries.filter((entry) => !isTestNamedItemlogEntry(entry));
  const overlay = state.itemlogOverlay;
  if (!overlay) {
    if (state.itemlogOverlay === undefined) {
      state.itemlogOverlay = null;
      void loadDeveloperOverlay("itemlog").then((loaded) => {
        if (!loaded || !developerContentAllowed()) return;
        state.itemlogOverlay = loaded;
        if (state.sidebarView === "itemlog") renderCatalogPreview();
      });
    }
    return entries;
  }
  if (itemlogOverlayMerge.overlay !== overlay || itemlogOverlayMerge.entries !== entries) {
    itemlogOverlayMerge = { overlay, entries,
      merged: applyDeveloperOverlay(entries, overlay.records.filter((record) => record.target === "entries")) };
  }
  return itemlogOverlayMerge.merged;
}

// Overlay entries keep their icons in dev/itemlog/assets/ (dev_icon); those load through the session.
function itemlogIcon(className, entry) {
  const icon = makeIcon(className, entry.dev_icon ? "" : entry.icon);
  if (entry.dev_icon) {
    void developerAssetUrl(entry.dev_icon).then((url) => {
      if (!url) return;
      icon.src = url;
      icon.classList.remove("icon-missing");
    });
  }
  return icon;
}

function ensureItemlogData() {
  if (state.itemlogData) return Promise.resolve(state.itemlogData);
  if (state.itemlogLoadPromise) return state.itemlogLoadPromise;

  state.itemlogLoadPromise = fetch(ITEMLOG_DATA_URL)
    .then(async (response) => {
      if (!response.ok) throw new Error(`Could not load ${ITEMLOG_DATA_URL}`);
      const payload = await response.json();
      if (!Array.isArray(payload?.entries) || !Array.isArray(payload?.categories) || !payload?.totals) {
        throw new Error("Item-log data has an invalid format");
      }
      state.itemlogData = payload;
      state.itemlogLoadError = "";
      return payload;
    })
    .catch((error) => {
      state.itemlogData = null;
      state.itemlogLoadError = error instanceof Error ? error.message : String(error);
      return null;
    })
    .finally(() => {
      state.itemlogLoadPromise = null;
      if (state.itemlogData && state.data) updateMapMeta();
      if (state.sidebarView === "itemlog") renderCatalogPreview();
    });

  return state.itemlogLoadPromise;
}

function allCatalogEntriesForView(view = state.sidebarView) {
  if (view === "aniilog") {
    const entries = Array.isArray(state.aniilogData?.entries) ? state.aniilogData.entries : [];
    return entries.length && developerEntries.aniilog.length && developerContentAllowed()
      ? [...entries, ...developerEntries.aniilog]
      : entries;
  }
  if (view === "itemlog") {
    const entries = visibleItemlogEntries();
    return itemlogEntriesWithDeveloperOverlay(entries);
  }
  return [];
}

// Beta items: the July playtest archive (runes, their roll pools and the held items' rune slots). The live game has
// none of it: runes left at launch (3509129) and held items unlock their advanced effects by held-item level.
// itemlog_data.json keeps the archive under beta_items, shown only while Settings > Show beta items is on. Older data
// kept the July runes among the entries, so those are told apart by their category and 554xxx ids too.
const BETA_ITEMLOG_CATEGORIES = new Set(["Carried Item - Rune"]);
const BETA_ITEM_LABEL = "Beta (July playtest)";

function betaItemsShown() {
  return Boolean(state.preferences?.showBetaItems);
}

function itemlogBetaArchive(data = state.itemlogData) {
  const archive = data?.beta_items;
  return archive && typeof archive === "object" ? archive : null;
}

function isBetaItemlogEntry(entry) {
  return Boolean(entry?.beta)
    || BETA_ITEMLOG_CATEGORIES.has(String(entry?.catalog_category || entry?.type || "").trim())
    || /^554\d{3}$/u.test(String(entry?.item_id || ""));
}

let itemlogVisibleEntries = { data: null, shown: false, entries: [] };
// The item log's public entries, with the beta archive added or every beta entry left out (one array per data and
// setting, so the Developer overlay merge keeps its cache).
function visibleItemlogEntries() {
  const data = state.itemlogData;
  const shown = betaItemsShown();
  if (itemlogVisibleEntries.data !== data || itemlogVisibleEntries.shown !== shown) {
    const entries = Array.isArray(data?.entries) ? data.entries : [];
    const archived = Array.isArray(itemlogBetaArchive(data)?.entries) ? itemlogBetaArchive(data).entries : [];
    itemlogVisibleEntries = {
      data,
      shown,
      entries: shown ? [...entries, ...archived] : entries.filter((entry) => !isBetaItemlogEntry(entry)),
    };
  }
  return itemlogVisibleEntries.entries;
}

// The rune slots a held item had in the July playtest (beta archive), or null.
function betaRuneSocketLayout(entry) {
  if (!betaItemsShown()) return null;
  return itemlogBetaArchive()?.rune_socket_layouts?.[String(entry?.item_id || "")] || entry?.rune_socket_layout || null;
}

function betaRuneReference() {
  return itemlogBetaArchive()?.rune_reference || state.itemlogData?.rune_reference || null;
}

function makeBetaItemBadge(text = BETA_ITEM_LABEL) {
  const badge = document.createElement("span");
  badge.className = "catalog-beta-badge";
  badge.textContent = text;
  return badge;
}

// Settings > Show beta items changed: leave a beta category or entry that is no longer listed, then redraw.
function applyBetaItemsVisibility() {
  if (!betaItemsShown()) {
    const category = state.catalogCategory.itemlog || "all";
    if (BETA_ITEMLOG_CATEGORIES.has(category) || ITEMLOG_CATEGORY_COLLECTIONS.some((collection) => collection.beta && collection.id === category)) {
      state.catalogCategory.itemlog = "all";
    }
  }
  if (state.sidebarView === "itemlog" && state.itemlogData) {
    const visible = catalogEntriesForView("itemlog");
    if (!visible.some((entry) => entry.id === state.catalogSelection.itemlog)) {
      state.catalogSelection.itemlog = visible[0]?.id || "";
    }
    renderCatalogPreview();
  }
}

function catalogLoadErrorForView(view = state.sidebarView) {
  return view === "aniilog" ? state.aniilogLoadError : state.itemlogLoadError;
}

function catalogSearchForView(view = state.sidebarView) {
  return String(state.catalogSearch[view] || "");
}

function catalogCategoryForEntry(entry, view = state.sidebarView) {
  if (view === "aniilog") {
    return String(entry?.role || "Other").trim() || "Other";
  }
  return String(entry?.catalog_category || entry?.type || "Other").trim() || "Other";
}

function catalogCategoriesForView(view = state.sidebarView) {
  if (!isCatalogView(view)) return [];
  if (view === "itemlog" && Array.isArray(state.itemlogData?.categories)) {
    const archived = betaItemsShown() && Array.isArray(itemlogBetaArchive()?.categories) ? itemlogBetaArchive().categories : [];
    const ids = [...state.itemlogData.categories, ...archived].map((category) => category?.id).filter(Boolean)
      .filter((id) => betaItemsShown() || !BETA_ITEMLOG_CATEGORIES.has(id));
    return ["all", ...new Set(ids)];
  }
  const entries = allCatalogEntriesForView(view);
  const categories = [...new Set(entries.map((entry) => catalogCategoryForEntry(entry, view)))].sort(compareText);
  if (view === "aniilog") {
    const configuredClasses = ANIILOG_CLASS_ORDER.filter((role) => categories.includes(role));
    const remainingClasses = categories.filter((role) => !configuredClasses.includes(role));
    return ["all", ...configuredClasses, ...remainingClasses];
  }
  return ["all", ...categories];
}

function itemlogExpeditionSources(entry) {
  return Array.isArray(entry?.rv_expedition_sources) ? entry.rv_expedition_sources : [];
}

// beta: listed only while Settings > Show beta items is on.
const ITEMLOG_CATEGORY_COLLECTIONS = [
  {
    id: "collection:carried-items-and-runes",
    label: "Held Items & Runes",
    categories: ["Held Item", "Carried Item", "Carried Item - Rune"],
    beta: true,
  },
];

function itemlogCategoryCollections() {
  return ITEMLOG_CATEGORY_COLLECTIONS.filter((collection) => !collection.beta || betaItemsShown());
}
const ITEMLOG_SOURCE_METHOD_PREFIX = "method:";

function itemlogObtainMethods(entry) {
  return Array.isArray(entry?.obtain_methods) ? entry.obtain_methods : [];
}

function itemlogCategoryCollection(category) {
  return itemlogCategoryCollections().find((collection) => collection.id === category) || null;
}

function itemlogEntryMatchesCategory(entry, category) {
  if (category === "all") return true;
  const collection = itemlogCategoryCollection(category);
  const entryCategory = catalogCategoryForEntry(entry, "itemlog");
  return collection
    ? collection.categories.includes(entryCategory)
    : entryCategory === category;
}

function itemlogCategoryCount(category, entries = allCatalogEntriesForView("itemlog")) {
  return countedEntries(entries.filter((entry) => itemlogEntryMatchesCategory(entry, category)));
}

// Rarity tiers from lowest to highest; an item without a tier sorts below Common, and the top tier
// (Prismatic, also called Mythic) sorts above Legendary.
const ITEMLOG_QUALITY_RANK = new Map([
  ["common", 1], ["uncommon", 2], ["rare", 3], ["epic", 4], ["legendary", 5],
  ["prismatic", 6], ["mythic", 6], ["mythical", 6],
]);

function itemlogQualityRank(quality) {
  return ITEMLOG_QUALITY_RANK.get(String(quality || "").trim().toLowerCase()) || 0;
}

// The game's own word for a rarity, by the text id its quality table has. By the English word alone "Uncommon" came out
// as the word for Rare in most languages.
function itemlogQualityName(quality) {
  const uid = state.itemlogData?.quality_uids?.[quality];
  return uid ? window.AniipediaI18n.translateUid(uid, quality) : window.AniipediaI18n?.translate(quality) || quality;
}

function compareItemlogVariants(left, right) {
  return compareText(left?.name, right?.name)
    || itemlogQualityRank(left?.quality) - itemlogQualityRank(right?.quality)
    || compareText(left?.variant_label, right?.variant_label)
    || compareText(left?.id, right?.id);
}

function itemlogMethodSourceId(label) {
  return `${ITEMLOG_SOURCE_METHOD_PREFIX}${String(label || "").trim()}`;
}

function itemlogMethodLabelFromSourceId(sourceId) {
  const value = String(sourceId || "");
  return value.startsWith(ITEMLOG_SOURCE_METHOD_PREFIX)
    ? value.slice(ITEMLOG_SOURCE_METHOD_PREFIX.length)
    : "";
}

function itemlogMethodSourceOptions(entries = allCatalogEntriesForView("itemlog")) {
  const methods = new Map();
  // Filter counts follow the public totals: Developer Mode overlay entries are not counted.
  entries = entries.filter((entry) => !isDeveloperOverlayEntry(entry));
  entries.forEach((entry) => {
    const entryMethods = new Map();
    itemlogObtainMethods(entry).forEach((method) => {
      const label = String(method?.label || "").trim();
      const key = label.toLowerCase();
      if (!label || key === "rv park expedition" || key === "rv park expeditions") return;
      if (!entryMethods.has(key)) entryMethods.set(key, label);
    });
    entryMethods.forEach((label, key) => {
      const existing = methods.get(key);
      if (existing) existing.count += 1;
      else methods.set(key, { id: itemlogMethodSourceId(label), label, count: 1 });
    });
  });
  const options = [];
  const heldStatsCount = entries.filter((entry) => entry?.held_item_details?.base_attributes?.length).length;
  if (heldStatsCount) options.push({ id: "has-held-stats", label: "Equippable Held Items", count: heldStatsCount });
  const rvDetailsCount = entries.filter((entry) => entry?.rv_details).length;
  if (rvDetailsCount) options.push({ id: "has-rv-details", label: "Has RV requirements", count: rvDetailsCount });
  const qualityCounts = new Map();
  entries.forEach((entry) => {
    const quality = String(entry?.quality || "").trim();
    if (quality) qualityCounts.set(quality, (qualityCounts.get(quality) || 0) + 1);
  });
  // Rarity filters follow the tier order (lowest to highest) after the alphabetical source filters.
  const qualityOptions = [...qualityCounts]
    .sort(([left], [right]) => itemlogQualityRank(left) - itemlogQualityRank(right))
    .map(([quality, count]) => ({ id: `quality:${quality}`, label: itemlogQualityName(quality), count }));
  return [...[...options, ...methods.values()].sort((left, right) => compareText(left.label, right.label)), ...qualityOptions];
}

// Only the newest build's marks count as "new": an older mark left in the data never joins the filter.
const itemlogNewestBuildCache = new WeakMap();
function itemlogNewestBuild() {
  const data = state.itemlogData;
  if (!data) return 0;
  if (itemlogNewestBuildCache.has(data)) return itemlogNewestBuildCache.get(data);
  let newest = 0;
  for (const entry of Array.isArray(data.entries) ? data.entries : []) {
    const build = Number(entry?.added_in_build) || 0;
    if (build > newest) newest = build;
  }
  itemlogNewestBuildCache.set(data, newest);
  return newest;
}

function isNewestBuildEntry(entry) {
  const build = Number(entry?.added_in_build) || 0;
  return build > 0 && build === itemlogNewestBuild();
}

function itemlogEntryMatchesFilter(entry, selectedSource, park = "all", tier = "all") {
  if (selectedSource === "all") return true;
  if (selectedSource === "has-held-stats") return Boolean(entry?.held_item_details?.base_attributes?.length);
  if (selectedSource === "has-rv-details") return Boolean(entry?.rv_details);
  if (selectedSource === "new-in-build") return isNewestBuildEntry(entry);
  if (selectedSource.startsWith("quality:")) {
    return String(entry?.quality || "") === selectedSource.slice("quality:".length);
  }
  if (selectedSource === "rv-expedition") {
    return itemlogExpeditionSources(entry).some((source) => (
      (park === "all" || source?.park === park)
      && (tier === "all" || String(source?.duration_hours) === tier)
    ));
  }
  const selectedMethod = itemlogMethodLabelFromSourceId(selectedSource).toLowerCase();
  if (!selectedMethod) return false;
  return itemlogObtainMethods(entry).some((method) => (
    String(method?.label || "").trim().toLowerCase() === selectedMethod
  ));
}

function itemlogEntryMatchesFilters(entry) {
  return itemlogEntryMatchesFilter(
    entry,
    state.itemlogFilters.source,
    state.itemlogFilters.park,
    state.itemlogFilters.tier,
  );
}

function itemlogEntriesForCategory(category, entries = allCatalogEntriesForView("itemlog")) {
  return entries.filter((entry) => itemlogEntryMatchesCategory(entry, category));
}

function normalizeItemlogFilterForEntries(entries) {
  const selectedSource = state.itemlogFilters.source;
  const sourceAvailable = selectedSource === "all"
    || entries.some((entry) => itemlogEntryMatchesFilter(entry, selectedSource));
  if (!sourceAvailable) {
    state.itemlogFilters.source = "all";
    state.itemlogFilters.park = "all";
    state.itemlogFilters.tier = "all";
    return;
  }
  if (selectedSource !== "rv-expedition") return;
  const expeditionSources = entries.flatMap(itemlogExpeditionSources);
  if (state.itemlogFilters.park !== "all"
      && !expeditionSources.some((source) => source?.park === state.itemlogFilters.park)) {
    state.itemlogFilters.park = "all";
  }
  if (state.itemlogFilters.tier !== "all"
      && !expeditionSources.some((source) => String(source?.duration_hours) === state.itemlogFilters.tier)) {
    state.itemlogFilters.tier = "all";
  }
}

function catalogEntriesForView(view = state.sidebarView) {
  let entries = allCatalogEntriesForView(view);
  if (view === "aniilog") {
    entries = entries.filter(aniilogEntryMatchesArea).filter(aniilogEntryMatchesFilters);
  } else if (isCatalogView(view)) {
    const category = state.catalogCategory[view] || "all";
    entries = view === "itemlog"
      ? entries.filter((entry) => itemlogEntryMatchesCategory(entry, category))
      : entries.filter((entry) => category === "all" || catalogCategoryForEntry(entry, view) === category);
    if (view === "itemlog") entries = entries.filter(itemlogEntryMatchesFilters);
  }
  const searches = AniilogsSearch.parts(catalogSearchForView(view).toLowerCase()).map((query) => {
    // Searching just an element name ("fire") lists every Aniimo of that element, not only text mentions of it.
    const elementQuery = view === "aniilog" ? aniilogElementSearch(query) : "";
    if (elementQuery) return (entry) => (entry?.elements || []).some((element) => catalogElementMeta(element).slug === elementQuery);
    const terms = query.split(/\s+/).filter(Boolean);
    return (entry, text) => terms.every((term) => text().includes(term));
  });
  if (searches.length) {
    entries = entries.filter((entry) => {
      let searchable = null;
      const text = () => (searchable ??= catalogEntrySearchText(entry));
      return searches.some((matches) => matches(entry, text));
    });
  }
  if (view === "aniilog") return sortAniilogEntries(entries);
  if (view === "itemlog") {
    return [...entries].sort(compareItemlogVariants);
  }
  return entries;
}

// The element a search names on its own, matched against the element names and their display labels.
function aniilogElementSearch(query) {
  const wanted = query.replace(/\s+/gu, " ").trim();
  for (const entry of state.aniilogData?.entries || []) {
    for (const element of entry?.elements || []) {
      const names = [element?.name, catalogElementLabel(element)].map((name) => String(name || "").toLowerCase());
      if (names.includes(wanted)) return catalogElementMeta(element).slug;
    }
  }
  return "";
}

// The default: by UID, the game's form id (1001100, 1001200, ...), low to high.
const ANIILOG_UID_SORT_OPTION = Object.freeze({ id: "uid", label: "UID (low to high)" });
// The default: the species' Aniilog number (pet_research_content_data of the base form, `number`), then the form,
// as the game's own Aniilog list orders it (PetResearchUtils._orderPetInfoRet).
const ANIILOG_NUMBER_SORT_OPTION = Object.freeze({ id: "aniilog-number", label: "Aniilog number" });

function aniilogSortOptions() {
  return [
    ANIILOG_NUMBER_SORT_OPTION,
    ANIILOG_UID_SORT_OPTION,
    {
      ...ANIILOG_BASE_STAT_TOTAL_OPTION,
      label: `${ANIILOG_BASE_STAT_TOTAL_OPTION.label} (high to low)`,
    },
    ...visibleAniilogStatConfig().map((stat) => ({
      id: stat.id,
      label: `${stat.label} (high to low)`,
      sourceLabel: stat.sourceLabel,
    })),
  ];
}

function aniilogSortOption() {
  const activeId = state.catalogSort.aniilog || ANIILOG_NUMBER_SORT_OPTION.id;
  return aniilogSortOptions().find((option) => option.id === activeId) || ANIILOG_NUMBER_SORT_OPTION;
}

function aniilogStatValue(entry, sourceLabel) {
  const value = (entry?.stats || []).find((stat) => stat.label === sourceLabel)?.value;
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : null;
}

function aniilogSortValue(entry, sort) {
  if (sort?.id === ANIILOG_BASE_STAT_TOTAL_OPTION.id) return aniilogBaseStatTotal(entry);
  return sort?.sourceLabel ? aniilogStatValue(entry, sort.sourceLabel) : null;
}

// Each region's Aniilog numbers start at 1, so entries are grouped by region first: Breezy Plains
// (with the legendary starters), then Whisperwake Isles, then the Collection.
const ANIILOG_SURFACE_RANK = { whisperwake: 1, collection: 2, unreleased: 3, unverified: 4 };

// Since game 1.2 every species has one running Aniilog number across the regions (Emberpup is Breezy Plains #001,
// Reefish is Whisperwake Isles #083); Seasonal Keepsakes are numbered per season (S1, S2, …). The legendary starters
// are in Breezy Plains.
const ANIILOG_AREA_LABELS = Object.freeze({ idyll: "Breezy Plains", special: "Breezy Plains", whisperwake: "Whisperwake Isles" });

function aniilogArea(entry) {
  if (entry?.surface_id === "collection") {
    const season = Number(/^S(\d+)$/u.exec(String(entry.aniilog_number || ""))?.[1]) || null;
    return { id: "seasonal", label: "Seasonal Keepsakes", season };
  }
  const label = ANIILOG_AREA_LABELS[entry?.surface_id]
    || DEVELOPER_AVAILABILITY[entry?.availability]
    || entry?.surface_label
    || "Other";
  return { id: label.toLowerCase().replace(/[^a-z0-9]+/gu, "-"), label, season: null };
}

function aniilogEntryMatchesArea(entry) {
  const selected = state.aniilogArea || "all";
  if (selected === "all") return true;
  const area = aniilogArea(entry);
  if (area.id !== selected) return false;
  return selected !== "seasonal" || state.aniilogSeason === "all" || String(area.season) === state.aniilogSeason;
}

// With every area listed, a number needs its area: Breezy Plains #001 and Whisperwake Isles #001 differ.
function aniilogNumberLabel(entry, withArea = (state.aniilogArea || "all") === "all") {
  const number = entry?.aniilog_number || DEVELOPER_AVAILABILITY[entry?.availability] || "Special";
  if (!withArea || !entry?.aniilog_number) return number;
  const area = aniilogArea(entry);
  // the area's name in the site's language: "Breezy Plains #005" as a whole matches nothing in the catalogues
  const label = area.id === "seasonal" ? "Seasonal Keepsakes" : area.label;
  return `${window.AniipediaI18n?.translate(label) || label} ${number}`;
}

function compareAniilogEntries(left, right) {
  const surfaceDifference = (ANIILOG_SURFACE_RANK[left?.surface_id] ?? 0)
    - (ANIILOG_SURFACE_RANK[right?.surface_id] ?? 0);
  if (surfaceDifference !== 0) return surfaceDifference;
  const seasonDifference = (aniilogArea(left).season ?? 0) - (aniilogArea(right).season ?? 0);
  if (seasonDifference !== 0) return seasonDifference;
  const numberDifference = Number(left?.research_number) - Number(right?.research_number);
  if (numberDifference !== 0) return numberDifference;
  const formDifference = Number(left?.form_id) - Number(right?.form_id);
  if (numberDifference === 0 && Number.isFinite(formDifference) && formDifference !== 0) return formDifference;
  const nameDifference = compareText(left?.name, right?.name);
  if (nameDifference !== 0) return nameDifference;
  return compareText(left?.form_label, right?.form_label);
}

function sortAniilogEntries(entries) {
  const sort = aniilogSortOption();
  const sorted = [...entries];
  if (sort.id === ANIILOG_NUMBER_SORT_OPTION.id) return sorted.sort(compareAniilogEntries);
  if (sort.id === ANIILOG_UID_SORT_OPTION.id) {
    // An entry without a numeric form id goes last, in Aniilog order.
    const uid = (entry) => (/^\d+$/u.test(String(entry?.form_id ?? "")) ? Number(entry.form_id) : Infinity);
    return sorted.sort((left, right) => (uid(left) - uid(right)) || compareAniilogEntries(left, right));
  }

  return sorted.sort((left, right) => {
    const leftValue = aniilogSortValue(left, sort);
    const rightValue = aniilogSortValue(right, sort);
    if (leftValue === null && rightValue !== null) return 1;
    if (rightValue === null && leftValue !== null) return -1;
    if (leftValue !== null && rightValue !== null && rightValue !== leftValue) {
      return rightValue - leftValue;
    }
    return compareAniilogEntries(left, right);
  });
}

// a text for searchText with the game's id of it, so it is found by the words the page shows
function gameTextPart(row, field) {
  const uid = row?.localization_uids?.[field];
  return uid ? { text: row[field], uid } : row?.[field];
}

function catalogAbilitySearchTerms(abilities) {
  if (!Array.isArray(abilities)) return [];
  return abilities.flatMap((ability) => {
    const combat = ability?.combat && typeof ability.combat === "object" ? ability.combat : {};
    return [
      gameTextPart(ability, "name"),
      ability?.description,
      ability?.clue_title,
      ability?.objective,
      ability?.group,
      ability?.power,
      ability?.consume,
      combat.category,
      ...(Array.isArray(combat.types) ? combat.types : []),
      combat.element,
      catalogElementLabel(combat.element),
      combat.might,
      combat.ep_cost,
      combat.sp_cost,
      combat.break_power,
      combat.cooldown,
    ];
  });
}

function catalogEntrySearchText(entry) {
  return searchText([
    gameTextPart(entry, "name"),
    entry?.aniilog_number,
    entry?.surface_label,
    entry?.research_id ? aniilogArea(entry).label : "",
    entry?.form_label,
    entry?.classification,
    entry?.role,
    entry?.type,
    entry?.inventory,
    entry?.source,
    entry?.catalog_category,
    entry?.quality,
    entry?.description,
    entry?.variant_label,
    entry?.hatch_outcomes,
    entry?.detail_facts?.flatMap((fact) => [fact?.label, fact?.value]),
    entry?.obtain_methods?.flatMap((method) => [method?.label, method?.detail]),
    entry?.rv_expedition_sources?.flatMap((source) => [
      source?.park,
      source?.mode,
      source?.reward_kind,
      source?.duration_hours ? `${source.duration_hours}h` : "",
    ]),
    entry?.carried_effects?.base_attributes,
    entry?.carried_effects?.core_effects,
    entry?.carried_effects?.advanced_effects?.flatMap((effect) => effect?.effects),
    entry?.elements?.flatMap((element) => [element?.name, catalogElementLabel(element)]),
    entry?.stats?.flatMap((stat) => [stat?.label, stat?.value]),
    catalogAbilitySearchTerms(entry?.skills),
    catalogAbilitySearchTerms(entry?.ultimates),
    catalogAbilitySearchTerms(entry?.traits),
    catalogAbilitySearchTerms(entry?.aniilog_research),
    catalogAbilitySearchTerms(afpExploreAbilities(entry || {})),
    entry?.exploration?.flatMap((ability) => [ability?.name, ability?.description, ability?.level]),
    entry?.homeland?.flatMap((ability) => [
      gameTextPart(ability, "name"),
      catalogElementLabel(ability?.name),
      ability?.description,
      ability?.level,
    ]),
    aniilogEvolutionStage(entry)?.label,
    entry?.locations?.flatMap((location) => [location?.map_label, location?.areas]),
    entry?.spawn_requirements,
  ]);
}

function normalizeFilterKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function aniilogFilterSet(name) {
  const filters = state.aniilogFilters || {};
  if (!(filters[name] instanceof Set)) {
    filters[name] = new Set(Array.isArray(filters[name]) ? filters[name] : []);
  }
  return filters[name];
}

function aniilogFilterSectionSet() {
  if (!(state.aniilogFilterSectionsOpen instanceof Set)) {
    state.aniilogFilterSectionsOpen = new Set(Array.isArray(state.aniilogFilterSectionsOpen)
      ? state.aniilogFilterSectionsOpen
      : ["classes"]);
  }
  return state.aniilogFilterSectionsOpen;
}

function aniilogStatRules() {
  const filters = state.aniilogFilters || {};
  if (!Array.isArray(filters.statRules)) filters.statRules = [];
  return filters.statRules;
}

function hasActiveAniilogFilters() {
  const filters = state.aniilogFilters || {};
  return ["classes", "elements", "homeland", "stages", "forms", "skillTags"].some((name) => aniilogFilterSet(name).size)
    || aniilogStatRules().length > 0
    || (filters.mobility && filters.mobility !== "any")
    || (filters.exploration && filters.exploration !== "any")
    || (filters.coreSkill && filters.coreSkill !== "any");
}

function resetAniilogFilters() {
  ["classes", "elements", "homeland", "stages", "forms", "skillTags"].forEach((name) => aniilogFilterSet(name).clear());
  state.aniilogFilters.statRules = [];
  state.aniilogFilters.mobility = "any";
  state.aniilogFilters.exploration = "any";
  state.aniilogFilters.coreSkill = "any";
  updateAniilogFilterResults();
}

function toggleAniilogFilter(name, id) {
  const set = aniilogFilterSet(name);
  if (set.has(id)) {
    set.delete(id);
  } else {
    set.add(id);
  }
  updateAniilogFilterResults();
}

function addAniilogFilter(name, id) {
  if (!id) return;
  const set = aniilogFilterSet(name);
  if (set.has(id)) return;
  set.add(id);
  updateAniilogFilterResults();
}

function addAniilogTierFilter(name, id) {
  if (!id) return;
  const set = aniilogFilterSet(name);
  const separator = id.lastIndexOf(":");
  const baseId = separator === -1 ? id : id.slice(0, separator);
  const tier = separator === -1 ? "any" : id.slice(separator + 1);
  [...set].forEach((activeId) => {
    if (activeId === `${baseId}:any` || (tier === "any" && activeId.startsWith(`${baseId}:`))) {
      set.delete(activeId);
    }
  });
  if (!set.has(id)) set.add(id);
  updateAniilogFilterResults();
}

function setAniilogScalarFilter(name, value) {
  state.aniilogFilters[name] = value;
  updateAniilogFilterResults();
}

function addAniilogStatRule(statId, comparator, rawValue) {
  const value = Number(rawValue);
  if (!statId || rawValue === "" || !Number.isFinite(value)) return;
  const normalizedComparator = new Set([">", "=", "<"]).has(comparator) ? comparator : ">";
  const rules = aniilogStatRules();
  if (rules.some((rule) => (
    rule.statId === statId
    && rule.comparator === normalizedComparator
    && Number(rule.value) === value
  ))) return;
  rules.push({ statId, comparator: normalizedComparator, value });
  updateAniilogFilterResults();
}

function removeAniilogStatRule(index) {
  const rules = aniilogStatRules();
  if (index < 0 || index >= rules.length) return;
  rules.splice(index, 1);
  updateAniilogFilterResults();
}

function toggleAniilogFilterSection(id) {
  const openSections = aniilogFilterSectionSet();
  if (openSections.has(id)) {
    openSections.delete(id);
  } else {
    openSections.add(id);
  }
  renderCatalogPreview();
}

function updateAniilogFilterResults() {
  state.catalogIndexScroll.aniilog = 0;
  const visibleEntries = catalogEntriesForView("aniilog");
  if (!visibleEntries.some((entry) => entry.id === state.catalogSelection.aniilog)) {
    state.catalogSelection.aniilog = visibleEntries[0]?.id || "";
  }
  renderCatalogPreview();
}

function aniilogEvolutionStage(entry) {
  const existing = entry?.evolution_stage;
  if (existing?.id || existing?.label) {
    const label = existing.label || existing.id;
    return { id: normalizeFilterKey(existing.id || label), label, uid: existing.label_uid };
  }
  // data from before evolution_stage: from the links, so a form without any has no stage
  const evolution = entry?.evolution && typeof entry.evolution === "object" ? entry.evolution : {};
  const hasFrom = Array.isArray(evolution.from) && evolution.from.length > 0;
  const hasTo = Array.isArray(evolution.to) && evolution.to.length > 0;
  if (!hasFrom && hasTo) return ANIILOG_EVOLUTION_STAGES[0];
  if (hasFrom && hasTo) return ANIILOG_EVOLUTION_STAGES[1];
  if (hasFrom && !hasTo) return ANIILOG_EVOLUTION_STAGES[2];
  return null;
}

function aniilogElementOption(element) {
  const meta = catalogElementMeta(element);
  const label = catalogElementLabel(element);
  const level = Number(element?.level) || 0;
  return {
    id: `${meta.slug}:${level}`,
    label: level ? `${label} ${level}` : label,
    meta,
    level,
  };
}

function isElementalHomelandAbility(ability) {
  return HOMELAND_ELEMENT_IDS.has(String(ability?.id || ""));
}

function aniilogHomelandOption(ability) {
  const meta = catalogHomelandMeta(ability);
  const label = ability?.name || meta.label || meta.slug || "Home ability";
  const level = Number(ability?.level) || 0;
  return {
    id: `${normalizeFilterKey(label)}:${level}`,
    label: level ? `${label} ${level}` : label,
    meta,
    level,
  };
}

function aniilogSkillFilterId(skill) {
  return `skill:${normalizeFilterKey(skill?.name)}`;
}

function aniilogSkillFilterOption(skill) {
  return {
    id: aniilogSkillFilterId(skill),
    label: skill?.name || "Unknown skill",
  };
}

function sortedOptionValues(map) {
  return [...map.values()].sort((left, right) => compareText(left.label, right.label));
}

function groupedAniilogTierOptions(options) {
  const groups = new Map();
  options.forEach((option) => {
    const separator = option.id.lastIndexOf(":");
    const id = separator === -1 ? option.id : option.id.slice(0, separator);
    if (!groups.has(id)) {
      groups.set(id, {
        id,
        label: option.level ? option.label.replace(/\s+\d+$/, "") : option.label,
        meta: option.meta,
        levels: [],
      });
    }
    if (option.level && !groups.get(id).levels.includes(option.level)) {
      groups.get(id).levels.push(option.level);
    }
  });
  return [...groups.values()]
    .map((group) => ({ ...group, levels: group.levels.sort((left, right) => left - right) }))
    .sort((left, right) => compareText(left.label, right.label));
}

function aniilogTierFilterMatches(filters, option) {
  const separator = option.id.lastIndexOf(":");
  const baseId = separator === -1 ? option.id : option.id.slice(0, separator);
  return filters.has(option.id) || filters.has(`${baseId}:any`);
}

function collectAniilogFilterOptions(entries) {
  const classes = new Map();
  const elements = new Map();
  const homeland = new Map();
  const mobility = new Map();
  const exploration = new Map();
  const stages = new Map(ANIILOG_EVOLUTION_STAGES.map((stage) => [stage.id, stage]));

  entries.forEach((entry) => {
    const role = String(entry?.role || "").trim();
    if (role) {
      const id = normalizeFilterKey(role);
      classes.set(id, { id, label: role, meta: catalogRoleMeta(role), role });
    }
    (entry?.elements || []).forEach((element) => {
      const option = aniilogElementOption(element);
      elements.set(option.id, option);
    });
    (entry?.homeland || []).filter((ability) => !isElementalHomelandAbility(ability)).forEach((ability) => {
      const option = aniilogHomelandOption(ability);
      homeland.set(option.id, option);
    });
    afpExploreAbilities(entry).forEach((skill) => {
      const option = aniilogSkillFilterOption(skill);
      if (option.id !== "skill:") mobility.set(option.id, option);
    });
    (entry?.exploration || []).forEach((skill) => {
      const option = aniilogSkillFilterOption(skill);
      if (option.id !== "skill:") exploration.set(option.id, option);
    });
  });

  const classOptions = [...classes.values()].sort((left, right) => {
    const leftIndex = ANIILOG_CLASS_ORDER.indexOf(left.role);
    const rightIndex = ANIILOG_CLASS_ORDER.indexOf(right.role);
    if (leftIndex !== -1 || rightIndex !== -1) {
      return (leftIndex === -1 ? 999 : leftIndex) - (rightIndex === -1 ? 999 : rightIndex);
    }
    return compareText(left.label, right.label);
  });

  return {
    classes: classOptions,
    elements: sortedOptionValues(elements),
    homeland: sortedOptionValues(homeland),
    mobility: sortedOptionValues(mobility),
    exploration: sortedOptionValues(exploration),
    stages: ANIILOG_EVOLUTION_STAGES.filter((stage) => stages.has(stage.id)),
  };
}

function aniilogSkillFilterMatches(skills, filterValue) {
  const skillsList = Array.isArray(skills) ? skills : [];
  if (!filterValue || filterValue === "any") return true;
  if (filterValue === "has") return skillsList.length > 0;
  if (filterValue === "none") return skillsList.length === 0;
  if (filterValue.startsWith("skill:")) {
    return skillsList.some((skill) => aniilogSkillFilterId(skill) === filterValue);
  }
  return true;
}

const ANIILOG_BASE_STAT_TOTAL_OPTION = {
  sourceLabel: null,
  label: "Base stat total",
  id: "base-stat-total",
};

const ANIILOG_BASE_STAT_IDS = new Set([
  "hp",
  "attack",
  "break",
  "defense",
  "magic-defense",
  "regen",
]);

function aniilogBaseStatTotal(entry) {
  return visibleAniilogStatConfig()
    .filter((stat) => ANIILOG_BASE_STAT_IDS.has(stat.id))
    .reduce((total, stat) => total + (aniilogStatValue(entry, stat.sourceLabel) ?? 0), 0);
}

function aniilogEntryMatchesFilters(entry) {
  const filters = state.aniilogFilters || {};
  const classFilters = aniilogFilterSet("classes");
  if (classFilters.size && !classFilters.has(normalizeFilterKey(entry?.role))) return false;

  const elementFilters = aniilogFilterSet("elements");
  if (elementFilters.size && !(entry?.elements || []).some((element) => aniilogTierFilterMatches(elementFilters, aniilogElementOption(element)))) {
    return false;
  }

  const homelandFilters = aniilogFilterSet("homeland");
  if (homelandFilters.size && !(entry?.homeland || [])
    .filter((ability) => !isElementalHomelandAbility(ability))
    .some((ability) => aniilogTierFilterMatches(homelandFilters, aniilogHomelandOption(ability)))) {
    return false;
  }

  const stageFilters = aniilogFilterSet("stages");
  if (stageFilters.size) {
    const stage = aniilogEvolutionStage(entry);
    if (!stage || !stageFilters.has(stage.id)) return false;
  }

  const formFilters = aniilogFilterSet("forms");
  const formKey = normalizeFilterKey(entry?.form_key || entry?.form_label);
  if (formFilters.size && !formFilters.has(formKey)) return false;

  if (!window.AniilogsSkillTags.matches(entry, aniilogFilterSet("skillTags"), filters.skillTagMatch)) return false;

  for (const rule of aniilogStatRules()) {
    const stat = rule.statId === ANIILOG_BASE_STAT_TOTAL_OPTION.id
      ? ANIILOG_BASE_STAT_TOTAL_OPTION
      : ANIILOG_STAT_CONFIG.find((option) => option.id === rule.statId);
    const threshold = Number(rule.value);
    if (!stat || !Number.isFinite(threshold)) continue;
    const value = stat.id === ANIILOG_BASE_STAT_TOTAL_OPTION.id
      ? aniilogBaseStatTotal(entry)
      : aniilogStatValue(entry, stat.sourceLabel);
    if (value === null) return false;
    if (rule.comparator === "<" && !(value < threshold)) return false;
    if (rule.comparator === "=" && value !== threshold) return false;
    if (rule.comparator !== "<" && rule.comparator !== "=" && !(value > threshold)) return false;
  }

  if (!aniilogSkillFilterMatches(afpExploreAbilities(entry || {}), filters.mobility)) return false;
  if (!aniilogSkillFilterMatches(entry?.exploration, filters.exploration)) return false;

  const hasCoreSkill = (entry?.skills || []).some((skill) => Boolean(skill?.core));
  if (filters.coreSkill === "has" && !hasCoreSkill) return false;
  if (filters.coreSkill === "none" && hasCoreSkill) return false;

  return true;
}

function appendCatalogFact(grid, label, value, translated = false) {
  if (value === null || value === undefined || value === "") return;
  const fact = document.createElement("div");
  fact.className = "catalog-fact";
  const term = document.createElement("dt");
  term.textContent = label;
  const description = document.createElement("dd");
  if (translated) setTranslatedText(description, String(value));
  else description.textContent = String(value);
  fact.append(term, description);
  grid.append(fact);
}

function visibleAniilogStatConfig() {
  return ANIILOG_STAT_CONFIG.filter((stat) => !stat.preference || state.preferences[stat.preference]);
}

function aniilogStatRanges(entries) {
  const ranges = new Map();
  ANIILOG_STAT_CONFIG.forEach((stat) => {
    const values = entries
      .map((entry) => (entry.stats || []).find((candidate) => candidate.label === stat.sourceLabel)?.value)
      .map(Number)
      .filter(Number.isFinite);
    if (!values.length) return;
    ranges.set(stat.sourceLabel, {
      min: Math.min(...values),
      max: Math.max(...values),
    });
  });
  return ranges;
}

function normalizedAniilogStatFill(value, range) {
  if (!Number.isFinite(value) || !range) return 0;
  if (range.max <= range.min) return 100;
  const normalized = clamp((value - range.min) / (range.max - range.min), 0, 1);
  return 12 + normalized * 88;
}

function renderAniilogStatComparison(entry) {
  const stats = document.createElement("div");
  stats.className = "catalog-stat-comparison";
  const values = new Map((entry.stats || []).map((stat) => [stat.label, Number(stat.value)]));
  const ranges = aniilogStatRanges(state.aniilogData?.entries || [entry]);

  visibleAniilogStatConfig().forEach((stat) => {
    const value = values.get(stat.sourceLabel);
    const range = ranges.get(stat.sourceLabel);
    const card = document.createElement("section");
    card.className = `catalog-stat-card catalog-stat-card--${stat.id}`;
    card.style.setProperty("--catalog-stat-color", stat.color);

    const label = document.createElement("h4");
    label.className = "catalog-stat-heading";
    if (stat.icon) {
      const icon = document.createElement("img");
      icon.className = "catalog-stat-icon";
      icon.src = contentUrl(stat.icon);
      icon.alt = "";
      icon.setAttribute("aria-hidden", "true");
      label.append(icon);
    }
    const labelText = document.createElement("span");
    labelText.textContent = stat.label;
    label.append(labelText);
    const numericValue = document.createElement("strong");
    numericValue.className = "catalog-stat-value";
    numericValue.textContent = Number.isFinite(value) ? formatNumber(value, 0) : "-";
    const track = document.createElement("div");
    track.className = "catalog-stat-bar";
    track.setAttribute("role", "img");
    const fill = document.createElement("span");
    const fillPercent = normalizedAniilogStatFill(value, range);
    fill.style.width = `${fillPercent}%`;
    track.setAttribute(
      "aria-label",
      range && Number.isFinite(value)
        ? `${stat.label}: ${formatNumber(value, 0)}. Dataset range ${formatNumber(range.min, 0)} to ${formatNumber(range.max, 0)}.`
        : `${stat.label}: no data.`,
    );
    track.append(fill);
    const scale = document.createElement("small");
    scale.className = "catalog-stat-range";
    scale.textContent = range
      ? `${formatNumber(range.min, 0)} - ${formatNumber(range.max, 0)}`
      : "No dataset range";
    card.append(label, numericValue, track, scale);
    stats.append(card);
  });

  return stats;
}

function createCatalogSection(title) {
  const section = document.createElement("section");
  section.className = "catalog-section";
  const heading = document.createElement("h3");
  heading.textContent = title;
  section.append(heading);
  return section;
}

function addCatalogSectionInfo(section, label, paragraphs) {
  const heading = section.querySelector(":scope > h3");
  if (!heading) return;

  const header = document.createElement("div");
  header.className = "catalog-section-heading";

  const details = document.createElement("details");
  details.className = "catalog-section-info";
  const summary = document.createElement("summary");
  summary.className = "catalog-section-info-button";
  summary.textContent = "i";
  summary.setAttribute("aria-label", label);
  summary.title = label;

  const tooltip = document.createElement("div");
  tooltip.className = "catalog-section-info-tooltip";
  paragraphs.forEach((text) => {
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    tooltip.append(paragraph);
  });

  heading.replaceWith(header);
  details.append(summary, tooltip);
  header.append(heading, details);
}

const CATALOG_INDEX_ROW_HEIGHT = 72;
const CATALOG_INDEX_OVERSCAN = 6;

function createCatalogIndexRow(entry, selectedId, view, virtualIndex) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "catalog-index-row";
  const isVirtual = Number.isInteger(virtualIndex);
  if (isVirtual) button.classList.add("catalog-index-row--virtual");
  if (view === "itemlog") {
    button.classList.add(
      "catalog-index-row--tiered",
      `catalog-index-row--tier-${catalogItemTier(entry.quality)}`,
    );
  }
  const selected = entry.id === selectedId;
  button.setAttribute("aria-pressed", String(selected));
  button.dataset.catalogEntryId = entry.id;
  if (isVirtual) button.style.transform = `translateY(${virtualIndex * CATALOG_INDEX_ROW_HEIGHT}px)`;

  const icon = view === "itemlog" ? itemlogIcon("catalog-index-icon", entry) : makeIcon("catalog-index-icon", entry.icon);
  if (view === "aniilog") {
    icon.classList.add("catalog-aniimo-portrait");
    if (String(entry.icon || "").toLowerCase().includes("ui_pethead_")) {
      icon.classList.add("catalog-aniimo-portrait--full-body");
    }
  }
  const copy = document.createElement("span");
  copy.className = "catalog-index-copy";
  const name = document.createElement("strong");
  if (view === "itemlog") name.append(translatedSpan(itemlogName(entry)));
  else gameTextNode(name, entry.name, entry.localization_uids?.name);
  // Item-log rows add their own badge.
  const listBadge = view === "aniilog" ? developerAvailabilityBadge(entry.availability, entry.availability_note) : null;
  if (listBadge) name.append(" ", listBadge);
  const meta = document.createElement("small");
  if (view === "aniilog") {
    const sort = aniilogSortOption();
    const statValue = aniilogSortValue(entry, sort);
    // With skill tags chosen, the row names the skill that has them ("Tail Slam +1" when more than one does).
    const tagged = window.AniilogsSkillTags.matchingSkills(entry, aniilogFilterSet("skillTags"), state.aniilogFilters.skillTagMatch);
    meta.textContent = [
      `${aniilogNumberLabel(entry)} - ${entry.form_label || "Basic Form"}`,
      statValue === null ? "" : `${sort.label.replace(" (high to low)", "")} ${formatNumber(statValue, 0)}`,
      tagged.length ? `${tagged[0].name || "Skill"}${tagged.length > 1 ? ` +${tagged.length - 1}` : ""}` : "",
    ].filter(Boolean).join(" - ");
    if (tagged.length) {
      meta.title = tagged.map((ability) => ability.name).filter(Boolean).join(", ");
      // Opening the Aniimo shows that skill first.
      const first = tagged.find((ability) => ability.skill_id);
      if (first) button.dataset.taggedSkillId = first.skill_id;
    }
  } else {
    const defaultSubtitle = entry.list_subtitle
      || [entry.type || "Item", entry.quality].filter(Boolean).join(" - ");
    const variant = window.AniilogsItemSources.variantLabel(entry, window.AniipediaI18n);
    if (variant) {
      setTranslatedText(meta, variant);
      if (defaultSubtitle) meta.title = `${window.AniipediaI18n?.translate(defaultSubtitle) || defaultSubtitle} - ${variant}`;
    } else {
      meta.textContent = defaultSubtitle;
    }
  }
  copy.append(name, meta);
  const availabilityBadge = view === "itemlog" ? developerAvailabilityBadge(entry.availability, entry.availability_note) : null;
  if (availabilityBadge) name.append(" ", availabilityBadge);
  if (view === "itemlog" && isBetaItemlogEntry(entry)) name.append(" ", makeBetaItemBadge("Beta"));
  button.append(icon, copy);
  button.addEventListener("click", () => {
    // An Aniimo is its own page (one Back step); an item just changes the selection.
    if (view === "aniilog" && button.dataset.taggedSkillId) {
      state.aniilogSkillSelection = { ...(state.aniilogSkillSelection || {}), [entry.id]: button.dataset.taggedSkillId };
    }
    if (view === "aniilog") openAniimoPage(entry.id, { scrollIndex: false });
    else {
      state.catalogSelection[view] = entry.id;
      renderCatalogPreview();
    }
    // On phones the details sit below the list, so take the reader there (the search shortcut brings them back).
    if (window.matchMedia(PHONE_CATALOG_QUERY).matches) {
      window.requestAnimationFrame(() => els.catalogPanel.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  });
  return button;
}

function renderCatalogIndex(entries, selectedId, view, title) {
  const index = document.createElement("nav");
  index.className = "catalog-index";
  index.setAttribute("aria-label", `${title} entries`);

  const virtualList = document.createElement("div");
  virtualList.className = "catalog-index-virtual";
  virtualList.style.height = `${Math.max(entries.length * CATALOG_INDEX_ROW_HEIGHT, CATALOG_INDEX_ROW_HEIGHT)}px`;
  index.append(virtualList);

  let animationFrame = 0;
  const refreshVisibleRows = () => {
    animationFrame = 0;
    const viewportHeight = index.clientHeight || 400;
    const start = Math.max(0, Math.floor(index.scrollTop / CATALOG_INDEX_ROW_HEIGHT) - CATALOG_INDEX_OVERSCAN);
    const end = Math.min(
      entries.length,
      Math.ceil((index.scrollTop + viewportHeight) / CATALOG_INDEX_ROW_HEIGHT) + CATALOG_INDEX_OVERSCAN,
    );
    const fragment = document.createDocumentFragment();
    for (let rowIndex = start; rowIndex < end; rowIndex += 1) {
      fragment.append(createCatalogIndexRow(entries[rowIndex], selectedId, view, rowIndex));
    }
    virtualList.replaceChildren(fragment);
  };

  index.refreshVirtualRows = refreshVisibleRows;
  index.addEventListener("scroll", () => {
    if (!animationFrame) animationFrame = window.requestAnimationFrame(refreshVisibleRows);
  }, { passive: true });
  window.requestAnimationFrame(refreshVisibleRows);

  return index;
}

function renderCatalogSearch(view, existingLabel = null) {
  const existingInput = existingLabel?.querySelector(".catalog-search");
  if (existingInput && existingLabel.dataset.catalogView === view) {
    existingInput.value = catalogSearchForView(view);
    return existingLabel;
  }

  const label = document.createElement("label");
  label.className = "catalog-search-label";
  label.dataset.catalogView = view;
  label.textContent = "Search";
  const input = document.createElement("input");
  input.className = "catalog-search";
  input.type = "search";
  input.autocomplete = "off";
  input.value = catalogSearchForView(view);
  input.placeholder = view === "aniilog" ? "Aniimo, element, form, skill, or effect" : "Item, type, or source";
  input.addEventListener("input", () => {
    const selectionStart = input.selectionStart;
    const selectionEnd = input.selectionEnd;
    state.catalogSearch[view] = input.value;
    state.catalogIndexScroll[view] = 0;
    renderCatalogPreview({ preserveSearchInput: true });
    const nextInput = els.catalogSidebarContent.querySelector(`.catalog-search-label[data-catalog-view="${view}"] .catalog-search`);
    if (!nextInput) return;
    nextInput.focus({ preventScroll: true });
    if (selectionStart !== null && selectionEnd !== null) {
      nextInput.setSelectionRange(selectionStart, selectionEnd);
    }
  });
  label.append(input);
  return label;
}

// Area picker: every area, one research area, or Seasonal Keepsakes with a season picker under it.
function renderAniilogAreaControl(allEntries) {
  const areas = new Map();
  // Areas in Aniilog order: Breezy Plains, Whisperwake Isles, …, then Seasonal Keepsakes.
  for (const entry of [...allEntries].sort(compareAniilogEntries)) {
    if (isDeveloperOverlayEntry(entry)) continue;
    const area = aniilogArea(entry);
    const row = areas.get(area.id) || { label: area.label, count: 0, seasons: new Map() };
    row.count += 1;
    if (area.season) row.seasons.set(area.season, (row.seasons.get(area.season) || 0) + 1);
    areas.set(area.id, row);
  }
  if (state.aniilogArea !== "all" && !areas.has(state.aniilogArea)) state.aniilogArea = "all";
  const seasons = areas.get("seasonal")?.seasons || new Map();
  if (state.aniilogSeason !== "all" && !seasons.has(Number(state.aniilogSeason))) state.aniilogSeason = "all";
  const refresh = () => {
    state.catalogIndexScroll.aniilog = 0;
    const visibleEntries = catalogEntriesForView("aniilog");
    if (!visibleEntries.some((entry) => entry.id === state.catalogSelection.aniilog)) {
      state.catalogSelection.aniilog = visibleEntries[0]?.id || "";
    }
    renderCatalogPreview();
  };
  const picker = (text, ariaLabel, options, value, onChange) => {
    const label = document.createElement("label");
    label.className = "catalog-sort-label";
    label.textContent = text;
    const select = document.createElement("select");
    select.className = "catalog-sort-select";
    select.setAttribute("aria-label", ariaLabel);
    for (const [optionValue, optionText] of options) {
      const option = document.createElement("option");
      option.value = optionValue;
      option.textContent = optionText;
      option.selected = optionValue === value;
      select.append(option);
    }
    select.addEventListener("change", () => onChange(select.value));
    label.append(select);
    return label;
  };
  const fragment = document.createDocumentFragment();
  fragment.append(picker("Area", "Aniilog area", [
    ["all", `All areas (${formatNumber(countedEntries(allEntries))})`],
    ...[...areas].map(([id, row]) => [id, `${row.label} (${formatNumber(row.count)})`]),
  ], state.aniilogArea, (value) => {
    state.aniilogArea = value;
    state.aniilogSeason = "all";
    refresh();
  }));
  if (state.aniilogArea === "seasonal" && seasons.size) {
    fragment.append(picker("Season", "Seasonal Keepsakes season", [
      ["all", `All seasons (${formatNumber(areas.get("seasonal").count)})`],
      ...[...seasons].sort(([a], [b]) => a - b).map(([season, count]) => [String(season), `Season ${season} (${formatNumber(count)})`]),
    ], state.aniilogSeason, (value) => {
      state.aniilogSeason = value;
      refresh();
    }));
  }
  return fragment;
}

function renderAniilogSortControl() {
  const label = document.createElement("label");
  label.className = "catalog-sort-label";
  label.textContent = "Sort";
  const select = document.createElement("select");
  select.className = "catalog-sort-select";
  select.setAttribute("aria-label", "Sort Aniimo results");
  const options = aniilogSortOptions();
  const activeSort = aniilogSortOption().id;
  options.forEach((option) => {
    const element = document.createElement("option");
    element.value = option.id;
    element.textContent = option.label;
    element.selected = option.id === activeSort;
    select.append(element);
  });
  select.addEventListener("change", () => {
    state.catalogSort.aniilog = select.value;
    state.catalogIndexScroll.aniilog = 0;
    const visibleEntries = catalogEntriesForView("aniilog");
    if (!visibleEntries.some((entry) => entry.id === state.catalogSelection.aniilog)) {
      state.catalogSelection.aniilog = visibleEntries[0]?.id || "";
    }
    renderCatalogPreview();
  });
  label.append(select);
  return label;
}

function renderAniilogActiveRule(group, option) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "aniilog-filter-rule";
  button.setAttribute("aria-label", `Remove ${option.label} filter`);
  if (option.meta?.color) button.style.setProperty("--aniilog-filter-color", option.meta.color);
  if (option.meta?.icon) {
    const icon = document.createElement("img");
    icon.className = "aniilog-filter-rule-icon";
    icon.src = contentUrl(option.meta.icon);
    icon.alt = "";
    icon.setAttribute("aria-hidden", "true");
    button.append(icon);
  }
  const text = document.createElement("span");
  text.textContent = option.label;
  const remove = document.createElement("span");
  remove.className = "aniilog-filter-rule-remove";
  remove.textContent = "x";
  remove.setAttribute("aria-hidden", "true");
  button.append(text, remove);
  button.addEventListener("click", () => toggleAniilogFilter(group, option.id));
  return button;
}

function renderAniilogFilterSection(id, title, children, activeCount = 0) {
  const section = document.createElement("section");
  section.className = "aniilog-filter-section";
  const open = aniilogFilterSectionSet().has(id);
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "aniilog-filter-section-toggle";
  toggle.setAttribute("aria-expanded", String(open));
  toggle.addEventListener("click", () => toggleAniilogFilterSection(id));

  const label = document.createElement("span");
  label.className = "aniilog-filter-section-title";
  label.textContent = title;
  const count = document.createElement("span");
  count.className = "aniilog-filter-section-count";
  count.textContent = activeCount ? String(activeCount) : "";
  const symbol = document.createElement("span");
  symbol.className = "aniilog-filter-section-symbol";
  symbol.classList.toggle("is-open", open);
  symbol.setAttribute("aria-hidden", "true");
  toggle.append(label, count, symbol);
  section.append(toggle);

  if (open) {
    const body = document.createElement("div");
    body.className = "aniilog-filter-section-body";
    body.append(...children);
    section.append(body);
  }
  return section;
}

function renderAniilogActiveRules(group, options) {
  const active = aniilogFilterSet(group);
  const optionMap = new Map(options.map((option) => [option.id, option]));
  const container = document.createElement("div");
  container.className = "aniilog-filter-active-rules";
  [...active].forEach((id) => {
    const option = optionMap.get(id);
    if (option) container.append(renderAniilogActiveRule(group, option));
  });
  return container;
}

function renderAniilogSimpleRuleBuilder(group, options, placeholder) {
  const wrapper = document.createElement("div");
  wrapper.className = "aniilog-filter-builder";
  const row = document.createElement("div");
  row.className = "aniilog-filter-add-row aniilog-filter-add-row--simple";
  const select = document.createElement("select");
  select.className = "aniilog-filter-select";
  select.setAttribute("aria-label", placeholder);
  const placeholderOption = document.createElement("option");
  placeholderOption.value = "";
  placeholderOption.textContent = placeholder;
  select.append(placeholderOption);
  options.forEach((option) => {
    const item = document.createElement("option");
    item.value = option.id;
    item.textContent = option.label;
    select.append(item);
  });
  const add = document.createElement("button");
  add.type = "button";
  add.className = "aniilog-filter-add";
  add.textContent = "Add";
  add.disabled = true;
  select.addEventListener("change", () => { add.disabled = !select.value; });
  add.addEventListener("click", () => addAniilogFilter(group, select.value));
  row.append(select, add);
  wrapper.append(row, renderAniilogActiveRules(group, options));
  return wrapper;
}

function aniilogTierRuleOptions(groups) {
  const options = [];
  groups.forEach((group) => {
    options.push({ id: `${group.id}:any`, label: `${group.label} - any tier`, meta: group.meta });
    group.levels.forEach((level) => {
      options.push({ id: `${group.id}:${level}`, label: `${group.label} - tier ${level}`, meta: group.meta });
    });
  });
  return options;
}

function renderAniilogTierRuleBuilder(group, options, placeholder) {
  const groups = groupedAniilogTierOptions(options);
  const wrapper = document.createElement("div");
  wrapper.className = "aniilog-filter-builder";
  const row = document.createElement("div");
  row.className = "aniilog-filter-add-row";
  const typeSelect = document.createElement("select");
  typeSelect.className = "aniilog-filter-select";
  typeSelect.setAttribute("aria-label", placeholder);
  const typePlaceholder = document.createElement("option");
  typePlaceholder.value = "";
  typePlaceholder.textContent = placeholder;
  typeSelect.append(typePlaceholder);
  groups.forEach((groupOption) => {
    const item = document.createElement("option");
    item.value = groupOption.id;
    item.textContent = groupOption.label;
    typeSelect.append(item);
  });

  const tierSelect = document.createElement("select");
  tierSelect.className = "aniilog-filter-select";
  tierSelect.setAttribute("aria-label", "Tier");
  tierSelect.disabled = true;
  const add = document.createElement("button");
  add.type = "button";
  add.className = "aniilog-filter-add";
  add.textContent = "Add";
  add.disabled = true;

  const populateTiers = () => {
    tierSelect.replaceChildren();
    const selectedGroup = groups.find((groupOption) => groupOption.id === typeSelect.value);
    if (!selectedGroup) {
      tierSelect.disabled = true;
      add.disabled = true;
      return;
    }
    const anyTier = document.createElement("option");
    anyTier.value = "any";
    anyTier.textContent = "Any tier";
    tierSelect.append(anyTier);
    selectedGroup.levels.forEach((level) => {
      const item = document.createElement("option");
      item.value = String(level);
      item.textContent = `Tier ${level}`;
      tierSelect.append(item);
    });
    tierSelect.disabled = false;
    add.disabled = false;
  };
  typeSelect.addEventListener("change", populateTiers);
  add.addEventListener("click", () => {
    if (typeSelect.value) addAniilogTierFilter(group, `${typeSelect.value}:${tierSelect.value || "any"}`);
  });
  row.append(typeSelect, tierSelect, add);
  // Elements is the long list here: it gets the site's type-to-filter box (aniimo-picker.js); the select stays the
  // source of truth and still fires "change". The short lists (classes, stages, skills, area) stay plain.
  if (group === "elements") window.AniilogsPicker?.makeCombobox(typeSelect, { placeholder: "Element", emptyText: "No matches" });
  wrapper.append(row, renderAniilogActiveRules(group, aniilogTierRuleOptions(groups)));
  return wrapper;
}

function renderAniilogSkillSelect(name, labelText, options, labels = {}) {
  const label = document.createElement("label");
  label.className = "catalog-sort-label";
  label.textContent = labelText;
  const select = document.createElement("select");
  select.className = "aniilog-filter-select";
  select.value = state.aniilogFilters[name] || "any";
  [
    { id: "any", label: "Any" },
    { id: "has", label: labels.has || "Has any" },
    { id: "none", label: labels.none || "None" },
    ...options,
  ].forEach((option) => {
    const item = document.createElement("option");
    item.value = option.id;
    item.textContent = option.label;
    item.selected = item.value === select.value;
    select.append(item);
  });
  select.addEventListener("change", () => setAniilogScalarFilter(name, select.value));
  label.append(select);
  return label;
}

function renderAniilogStatFilter() {
  const wrapper = document.createElement("div");
  wrapper.className = "aniilog-filter-builder";
  const row = document.createElement("div");
  row.className = "aniilog-filter-add-row aniilog-stat-filter-add-row";

  const statSelect = document.createElement("select");
  statSelect.className = "aniilog-filter-select";
  statSelect.setAttribute("aria-label", "Base stat");
  const anyOption = document.createElement("option");
  anyOption.value = "";
  anyOption.textContent = "Choose a base stat";
  statSelect.append(anyOption);
  [ANIILOG_BASE_STAT_TOTAL_OPTION, ...visibleAniilogStatConfig()].forEach((stat) => {
    const option = document.createElement("option");
    option.value = stat.id;
    option.textContent = stat.label;
    statSelect.append(option);
  });

  const comparator = document.createElement("select");
  comparator.className = "aniilog-filter-select";
  comparator.setAttribute("aria-label", "Stat comparison");
  [
    { value: ">", label: ">" },
    { value: "=", label: "=" },
    { value: "<", label: "<" },
  ].forEach(({ value: comparatorValue, label }) => {
    const option = document.createElement("option");
    option.value = comparatorValue;
    option.textContent = label;
    comparator.append(option);
  });

  const value = document.createElement("input");
  value.className = "aniilog-filter-input";
  value.type = "number";
  value.inputMode = "numeric";
  value.placeholder = "Value";
  value.setAttribute("aria-label", "Stat value");

  const add = document.createElement("button");
  add.type = "button";
  add.className = "aniilog-filter-add";
  add.textContent = "Add";
  add.setAttribute("aria-label", "Add base stat rule");
  add.disabled = true;

  const refreshAddState = () => {
    add.disabled = !statSelect.value || value.value === "" || !Number.isFinite(Number(value.value));
  };
  const submit = () => {
    if (add.disabled) return;
    addAniilogStatRule(statSelect.value, comparator.value, value.value);
  };
  statSelect.addEventListener("change", refreshAddState);
  value.addEventListener("input", refreshAddState);
  value.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    submit();
  });
  add.addEventListener("click", submit);

  const activeRules = document.createElement("div");
  activeRules.className = "aniilog-filter-active-rules";
  aniilogStatRules().forEach((rule, index) => {
    const stat = rule.statId === ANIILOG_BASE_STAT_TOTAL_OPTION.id
      ? ANIILOG_BASE_STAT_TOTAL_OPTION
      : ANIILOG_STAT_CONFIG.find((option) => option.id === rule.statId);
    const label = `${stat?.label || rule.statId} ${rule.comparator || ">"} ${formatNumber(Number(rule.value), 0)}`;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "aniilog-filter-rule";
    button.setAttribute("aria-label", `Remove ${label} filter`);
    const text = document.createElement("span");
    text.textContent = label;
    const remove = document.createElement("span");
    remove.className = "aniilog-filter-rule-remove";
    remove.textContent = "x";
    remove.setAttribute("aria-hidden", "true");
    button.append(text, remove);
    button.addEventListener("click", () => removeAniilogStatRule(index));
    activeRules.append(button);
  });

  row.append(statSelect, comparator, value, add);
  wrapper.append(row, activeRules);
  return wrapper;
}

// From a skill's tag on an Aniimo page: the Aniilog list, filtered to that one tag, with the tag section open.
function showAniimoWithSkillTag(label) {
  const id = window.AniilogsSkillTags.key(label);
  if (!id) return;
  const tags = aniilogFilterSet("skillTags");
  tags.clear();
  tags.add(id);
  state.aniilogFiltersOpen = true;
  aniilogFilterSectionSet().add("skillTags");
  updateAniilogFilterResults();
  window.requestAnimationFrame(() => {
    document.querySelector(".aniilog-skill-tag-chips")?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
}

// Skill tags: every tag the game puts on a skill, as a chip to switch on or off, with how many Aniimo have it.
function renderAniilogSkillTagFilter(entries) {
  const active = aniilogFilterSet("skillTags");
  const wrapper = document.createElement("div");
  wrapper.className = "aniilog-filter-builder aniilog-skill-tags";
  const chips = document.createElement("div");
  chips.className = "aniilog-skill-tag-chips";
  window.AniilogsSkillTags.options(entries).forEach((option) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "aniilog-skill-tag";
    chip.setAttribute("aria-pressed", String(active.has(option.id)));
    const label = document.createElement("span");
    label.textContent = option.label;
    const count = document.createElement("small");
    count.textContent = String(option.count);
    chip.title = `${option.count} Aniimo have a ${option.label} skill`;
    chip.append(label, count);
    chip.addEventListener("click", () => toggleAniilogFilter("skillTags", option.id));
    chips.append(chip);
  });
  wrapper.append(chips);
  if (active.size > 1) {
    const mode = state.aniilogFilters.skillTagMatch === "any" ? "any" : "same";
    const match = document.createElement("div");
    match.className = "aniilog-skill-tag-match";
    match.setAttribute("role", "group");
    match.setAttribute("aria-label", "How the chosen tags must match");
    [["same", "On one skill"], ["any", "Across its skills"]].forEach(([value, text]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = text;
      button.setAttribute("aria-pressed", String(mode === value));
      button.addEventListener("click", () => setAniilogScalarFilter("skillTagMatch", value));
      match.append(button);
    });
    wrapper.append(match);
  }
  return wrapper;
}

function renderAniilogFilters(allEntries) {
  if (!state.aniilogFiltersOpen) return null;
  const options = collectAniilogFilterOptions(allEntries);
  const panel = document.createElement("div");
  panel.className = "aniilog-filter-panel";

  if (options.classes.length) {
    panel.append(renderAniilogFilterSection("classes", "Classes", [
      renderAniilogSimpleRuleBuilder("classes", options.classes, "Choose a class"),
    ], aniilogFilterSet("classes").size));
  }
  if (options.elements.length) {
    panel.append(renderAniilogFilterSection("elements", "Elements", [
      renderAniilogTierRuleBuilder("elements", options.elements, "Choose an element"),
    ], aniilogFilterSet("elements").size));
  }
  if (options.homeland.length) {
    panel.append(renderAniilogFilterSection("homeland", "Homeland abilities", [
      renderAniilogTierRuleBuilder("homeland", options.homeland, "Choose an ability"),
    ], aniilogFilterSet("homeland").size));
  }
  panel.append(renderAniilogFilterSection("stages", "Evolution stage", [
    renderAniilogSimpleRuleBuilder("stages", options.stages, "Choose a stage"),
  ], aniilogFilterSet("stages").size));
  panel.append(renderAniilogFilterSection("forms", "Special forms", [
    renderAniilogSimpleRuleBuilder("forms", ANIILOG_SPECIAL_FORM_FILTERS, "Choose a form"),
  ], aniilogFilterSet("forms").size));
  panel.append(renderAniilogFilterSection("stats", "Base stat", [renderAniilogStatFilter()],
    aniilogStatRules().length));
  const skillFilterCount = ["mobility", "exploration", "coreSkill"]
    .filter((name) => state.aniilogFilters[name] && state.aniilogFilters[name] !== "any").length;
  panel.append(renderAniilogFilterSection("skills", "Skills", [
    renderAniilogSkillSelect("mobility", "Mobility skill", options.mobility),
    renderAniilogSkillSelect("exploration", "Exploration skill", options.exploration),
    renderAniilogSkillSelect("coreSkill", "Core skill", [], {
      has: "Has a core skill",
      none: "No core skill",
    }),
  ], skillFilterCount));
  panel.append(renderAniilogFilterSection("skillTags", "Skill tags", [renderAniilogSkillTagFilter(allEntries)],
    aniilogFilterSet("skillTags").size));

  if (hasActiveAniilogFilters()) {
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "aniilog-filter-clear";
    clear.textContent = "Clear filters";
    clear.addEventListener("click", resetAniilogFilters);
    panel.append(clear);
  }

  panel.addEventListener("scroll", () => {
    state.aniilogFilterScroll = panel.scrollTop;
  }, { passive: true });
  requestAnimationFrame(() => {
    panel.scrollTop = Number(state.aniilogFilterScroll) || 0;
  });

  return panel;
}

function renderCatalogCategoryToolbar(view) {
  if (!isCatalogView(view)) return null;
  if (view === "aniilog") return renderAniilogFilters(allCatalogEntriesForView(view));
  const group = document.createElement("section");
  group.className = "catalog-category-group";
  const label = document.createElement("p");
  label.className = "catalog-category-label";
  label.textContent = view === "aniilog" ? "Class" : "Category";
  const activeCategory = state.catalogCategory[view] || "all";
  const categories = catalogCategoriesForView(view);

  if (view === "itemlog") {
    // The long lists type-to-filter (aniimo-picker.js); the select stays the source of truth.
    const searchable = (select) => window.AniilogsPicker?.makeCombobox(select, { placeholder: "Type to filter", emptyText: "No matches" })?.wrap || select;
    const refreshItemlogFilters = () => {
      state.catalogIndexScroll[view] = 0;
      const visibleEntries = catalogEntriesForView(view);
      if (!visibleEntries.some((entry) => entry.id === state.catalogSelection[view])) {
        state.catalogSelection[view] = visibleEntries[0]?.id || "";
      }
      renderCatalogPreview();
    };
    const select = document.createElement("select");
    select.className = "catalog-category-select";
    select.setAttribute("aria-label", "Item categories");
    const allEntries = allCatalogEntriesForView(view);
    const categoryEntries = itemlogEntriesForCategory(activeCategory, allEntries);
    normalizeItemlogFilterForEntries(categoryEntries);
    const appendCategoryOption = (parent, category, optionLabel = category) => {
      const rawCount = category === "all"
        ? countedEntries(allEntries)
        : itemlogCategoryCount(category, allEntries);
      const count = Number(rawCount);
      if (category !== "all" && (!Number.isFinite(count) || count <= 0)) return false;
      const option = document.createElement("option");
      option.value = category;
      option.selected = category === activeCategory;
      option.textContent = category === "all"
        ? `All categories (${formatNumber(count)})`
        : `${optionLabel} (${formatNumber(count)})`;
      parent.append(option);
      return true;
    };
    appendCategoryOption(select, "all");

    const quickCategories = document.createElement("optgroup");
    quickCategories.label = "Quick collections";
    itemlogCategoryCollections().forEach((collection) => {
      appendCategoryOption(quickCategories, collection.id, collection.beta ? `${collection.label} · ${BETA_ITEM_LABEL}` : collection.label);
    });
    appendCategoryOption(quickCategories, "Carried Item", "Carried Items");
    if (betaItemsShown()) appendCategoryOption(quickCategories, "Carried Item - Rune", `Runes · ${BETA_ITEM_LABEL}`);
    appendCategoryOption(quickCategories, "Holo-Battle Gizmo", "Holo-Battle Gizmos");
    if (quickCategories.children.length) select.append(quickCategories);

    const allCategories = document.createElement("optgroup");
    allCategories.label = "All categories";
    categories
      .filter((category) => !["all", "Carried Item", "Carried Item - Rune", "Holo-Battle Gizmo"].includes(category))
      .forEach((category) => appendCategoryOption(allCategories, category));
    select.append(allCategories);
    select.addEventListener("change", () => {
      state.catalogCategory[view] = select.value;
      normalizeItemlogFilterForEntries(itemlogEntriesForCategory(select.value, allEntries));
      refreshItemlogFilters();
    });
    group.append(label, searchable(select));

    const sourceLabel = document.createElement("p");
    sourceLabel.className = "catalog-category-label catalog-category-label--source";
    sourceLabel.textContent = "Filter";
    const sourceSelect = document.createElement("select");
    sourceSelect.className = "catalog-category-select";
    sourceSelect.setAttribute("aria-label", "Item filter");
    const appendSourceOption = (parent, source) => {
      const option = document.createElement("option");
      option.value = source.id;
      option.textContent = `${source.label} (${formatNumber(source.count)})`;
      option.selected = state.itemlogFilters.source === source.id;
      parent.append(option);
    };
    appendSourceOption(sourceSelect, { id: "all", label: "All filters", count: countedEntries(categoryEntries) });

    const expeditionCount = categoryEntries.filter((entry) => !isDeveloperOverlayEntry(entry) && itemlogExpeditionSources(entry).length > 0).length;
    // Items first added to the Item-log by the latest game update carry the build that added them.
    const newEntries = categoryEntries.filter((entry) => isNewestBuildEntry(entry) && !isDeveloperOverlayEntry(entry));
    const featuredSources = document.createElement("optgroup");
    featuredSources.label = "Featured filters";
    if (newEntries.length) {
      appendSourceOption(featuredSources, {
        id: "new-in-build",
        label: `New in game build ${newEntries[0].added_in_build}`,
        count: newEntries.length,
      });
    }
    if (expeditionCount) {
      appendSourceOption(featuredSources, {
        id: "rv-expedition",
        label: "RV Park Expeditions",
        count: expeditionCount,
      });
    }
    if (featuredSources.children.length) sourceSelect.append(featuredSources);

    const methodSources = itemlogMethodSourceOptions(categoryEntries);
    const acquisitionSources = document.createElement("optgroup");
    acquisitionSources.label = "Item filters";
    methodSources.forEach((source) => appendSourceOption(acquisitionSources, source));
    if (methodSources.length) sourceSelect.append(acquisitionSources);
    sourceSelect.addEventListener("change", () => {
      state.itemlogFilters.source = sourceSelect.value;
      if (sourceSelect.value !== "rv-expedition") {
        state.itemlogFilters.park = "all";
        state.itemlogFilters.tier = "all";
      }
      refreshItemlogFilters();
    });
    group.append(sourceLabel, searchable(sourceSelect));

    if (state.itemlogFilters.source === "rv-expedition") {
      const expeditionSources = categoryEntries.flatMap(itemlogExpeditionSources);
      const availableParks = [...new Set(expeditionSources.map((source) => source?.park).filter(Boolean))]
        .sort(compareText);
      const availableTiers = [...new Set(expeditionSources
        .map((source) => Number(source?.duration_hours))
        .filter(Number.isFinite))]
        .sort((left, right) => left - right);
      const tierLabels = new Map((state.itemlogData?.rv_expedition_filters?.tiers || [])
        .map((tier) => [Number(tier?.duration_hours), tier?.mode]));
      const parkLabel = document.createElement("p");
      parkLabel.className = "catalog-category-label";
      parkLabel.textContent = "RV Park";
      const parkSelect = document.createElement("select");
      parkSelect.className = "catalog-category-select";
      parkSelect.setAttribute("aria-label", "RV Park");
      ["all", ...availableParks].forEach((park) => {
        const option = document.createElement("option");
        option.value = park;
        option.textContent = park === "all" ? "All RV Parks" : park;
        option.selected = state.itemlogFilters.park === park;
        parkSelect.append(option);
      });
      parkSelect.addEventListener("change", () => {
        state.itemlogFilters.park = parkSelect.value;
        refreshItemlogFilters();
      });

      const tierLabel = document.createElement("p");
      tierLabel.className = "catalog-category-label";
      tierLabel.textContent = "Expedition tier";
      const tierSelect = document.createElement("select");
      tierSelect.className = "catalog-category-select";
      tierSelect.setAttribute("aria-label", "Expedition tier");
      const tierOptions = [
        { duration_hours: "all", mode: "All tiers" },
        ...availableTiers.map((durationHours) => ({
          duration_hours: durationHours,
          mode: tierLabels.get(durationHours) || "Expedition",
        })),
      ];
      tierOptions.forEach((tier) => {
        const value = String(tier.duration_hours);
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value === "all" ? tier.mode : `${value}h ${tier.mode}`;
        option.selected = state.itemlogFilters.tier === value;
        tierSelect.append(option);
      });
      tierSelect.addEventListener("change", () => {
        state.itemlogFilters.tier = tierSelect.value;
        refreshItemlogFilters();
      });
      group.append(parkLabel, searchable(parkSelect), tierLabel, tierSelect);
    }
    return group;
  }

  const toolbar = document.createElement("nav");
  toolbar.className = "catalog-category-toolbar";
  toolbar.setAttribute("aria-label", "Aniimo classes");

  categories.forEach((category) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "catalog-category-button";
    if (category === "all") {
      button.textContent = "All";
    } else {
      const roleMeta = catalogRoleMeta(category);
      const icon = document.createElement("img");
      icon.className = "catalog-category-button-icon";
      icon.src = contentUrl(roleMeta.icon);
      icon.alt = "";
      icon.setAttribute("aria-hidden", "true");
      button.style.setProperty("--catalog-role-color", roleMeta.color);
      button.append(icon, document.createTextNode(category));
    }
    button.setAttribute("aria-pressed", String(category === activeCategory));
    button.addEventListener("click", () => {
      state.catalogCategory[view] = category;
      state.catalogIndexScroll[view] = 0;
      const visibleEntries = catalogEntriesForView(view);
      if (!visibleEntries.some((entry) => entry.id === state.catalogSelection[view])) {
        state.catalogSelection[view] = visibleEntries[0]?.id || "";
      }
      renderCatalogPreview();
    });
    toolbar.append(button);
  });

  group.append(label, toolbar);
  return group;
}

function elementClassName(element) {
  return catalogElementMeta(element).slug;
}

function catalogElementMeta(element) {
  const name = typeof element === "string" ? element : element?.name;
  const key = String(name || "unknown").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return CATALOG_ELEMENT_META[key] || { slug: key || "unknown", icon: "", color: "#9faaad" };
}

function catalogElementLabel(element) {
  const name = typeof element === "string" ? element : element?.name;
  return state.aniilogData?.element_labels?.[name] || catalogElementMeta(element).label || name || "Unknown";
}

function catalogRoleMeta(role) {
  const key = String(role || "").trim().toUpperCase();
  return CATALOG_ROLE_META[key] || { slug: key.toLowerCase() || "unknown", icon: "", color: "#7fc6b2" };
}

function catalogHomelandMeta(entry) {
  return CATALOG_HOMELAND_META[String(entry?.id || "")] || catalogElementMeta(entry?.name);
}

function createCatalogTag(text, className = "", meta = null) {
  const tag = document.createElement("span");
  tag.className = `catalog-tag ${className}`.trim();
  if (meta?.color) tag.style.setProperty("--catalog-tag-color", meta.color);
  if (meta?.icon) {
    const icon = document.createElement("img");
    icon.className = "catalog-tag-icon";
    icon.src = contentUrl(meta.icon);
    icon.alt = "";
    icon.setAttribute("aria-hidden", "true");
    tag.append(icon);
  }
  const label = document.createElement("span");
  label.textContent = text;
  tag.append(label);
  return tag;
}

function renderCatalogLevels(title, entries, emptyText = "No ability data available.", options = {}) {
  const section = createCatalogSection(title);
  if (options.compact) section.classList.add("catalog-section--compact");
  if (!Array.isArray(entries) || !entries.length) {
    const empty = document.createElement("p");
    empty.className = "catalog-empty-detail";
    empty.textContent = emptyText;
    section.append(empty);
    return section;
  }
  const levels = document.createElement("div");
  levels.className = `catalog-level-grid${options.compact ? " catalog-level-grid--compact" : ""}`;
  entries.forEach((entry) => {
    const card = document.createElement("div");
    card.className = "catalog-level-card";
    const name = document.createElement("strong");
    gameTextNode(name, entry.name, entry.localization_uids?.name);
    const level = document.createElement("span");
    level.textContent = entry.level ? `Level ${entry.level}` : "Available";
    card.append(name, level);
    levels.append(card);
  });
  section.append(levels);
  return section;
}

function renderCatalogHomelandLevels(entries) {
  const section = createCatalogSection("Homeland abilities");
  section.classList.add("catalog-section--compact", "catalog-homeland-section");
  addCatalogSectionInfo(section, "About Homeland abilities", [
    "Homeland abilities are fixed by Aniimo form. Each facility task requires an ability type and level.",
    "Personality Home bonuses are separate from combat bonuses. Each Aniimo has one personality from each opposing pair: E or I, S or N, T or F, and J or P.",
    "E · Clingy — Bouncy Brew Keg: +20% work efficiency.",
    "I · Instinctive — Phonolfactory Table: +20% work efficiency.",
    "S · Practical — Claw Game Cooker: +20% work efficiency.",
    "N · Perspicacious — Jukebox Dryer: +20% work efficiency.",
    "T · Aloof — Carousel Mill: +20% work efficiency.",
    "F · Faithful — Joy Wheel Loom: +20% work efficiency.",
    "J · Obedient — Crafting Table: +20% work efficiency.",
    "P · Spontaneous — Mineral Pile: +20% work efficiency.",
    "Homeland personality fit is separate from combat personality bonuses. It depends on the individual Aniimo's personality and the selected facility.",
    "A matching personality applies a 1.2x modifier to the facility workload calculation. Two Aniimo of the same form can therefore perform differently.",
    "Combat bonuses such as ATK, HP, or Damage Amp do not determine Homeland personality fit.",
  ]);
  if (!Array.isArray(entries) || !entries.length) {
    const empty = document.createElement("p");
    empty.className = "catalog-empty-detail";
    empty.textContent = "No Homeland ability is listed for this form.";
    section.append(empty);
    return section;
  }

  const levels = document.createElement("div");
  levels.className = "catalog-level-grid catalog-level-grid--compact catalog-homeland-grid";
  entries.forEach((entry) => {
    const meta = catalogHomelandMeta(entry);
    const card = document.createElement("div");
    card.className = `catalog-level-card catalog-homeland-card homeland-${meta.slug}`;
    card.style.setProperty("--catalog-homeland-color", meta.color);
    if (entry.description) card.title = entry.description;

    const iconShell = document.createElement("span");
    iconShell.className = "catalog-homeland-icon-shell";
    if (meta.icon) {
      const icon = document.createElement("img");
      icon.className = "catalog-homeland-icon";
      icon.src = contentUrl(meta.icon);
      icon.alt = "";
      icon.setAttribute("aria-hidden", "true");
      iconShell.append(icon);
    }

    const name = document.createElement("strong");
    name.textContent = catalogElementLabel(entry.name);
    const level = document.createElement("span");
    level.className = "catalog-homeland-level";
    level.textContent = entry.level ? `Level ${entry.level}` : "Available";
    card.append(iconShell, name, level);
    levels.append(card);
  });
  section.append(levels);
  return section;
}

// A text of the game in an element: English inside, as everywhere, and which text it is by the game's own id, so another
// one with the same English can't be shown in its place (localization.js, gameTextById).
function gameTextNode(element, text, uid) {
  element.textContent = text;
  if (uid && text) element.dataset.textId = String(uid);
  return element;
}

// A number the game's skill card writes in its own way ("40/s", "84/105/126", "12/Segment"), its units in the language.
const ABILITY_NUMBER_UNITS = Object.freeze({ SECOND: ["team.unit_second", "s"], PETSKILL_POWER_UNIT: ["team.unit_segment", "Segment"] });
function abilityNumberText(text) {
  return String(text).replace(/\{(SECOND|PETSKILL_POWER_UNIT)\}/gu, (_, key) => {
    const [id, english] = ABILITY_NUMBER_UNITS[key];
    const said = window.AniipediaI18n.locale === "en" ? id : window.AniipediaI18n.t(id);
    return said === id ? english : said;
  });
}

function appendCatalogAbilityFact(container, label, value, suffix = "", modifier = "", text = "") {
  const numericValue = Number(value);
  if (!text && !Number.isFinite(numericValue)) return;
  const fact = document.createElement("div");
  fact.className = `catalog-ability-fact${modifier ? ` catalog-ability-fact--${modifier}` : ""}`;
  const term = document.createElement("span");
  term.textContent = label;
  const detail = document.createElement("strong");
  detail.textContent = text ? abilityNumberText(text) : `${formatNumber(numericValue, 2)}${suffix}`;
  if (text) detail.dataset.i18nSkip = "";
  fact.append(term, detail);
  container.append(fact);
}

function renderCatalogAbilityBehavior(ability) {
  const behavior = ability?.behavior;
  if (!behavior || typeof behavior !== "object") return null;

  const details = document.createElement("details");
  details.className = "catalog-skill-analysis";
  const summary = document.createElement("summary");
  const summaryLabel = document.createElement("span");
  summaryLabel.className = "catalog-skill-analysis-title";
  summaryLabel.textContent = "How this skill works";
  const role = document.createElement("span");
  role.className = `catalog-skill-scope catalog-skill-scope--${String(behavior.main_dps_support || "unknown").replaceAll("_", "-")}`;
  role.textContent = behavior.team_role || "Scope unresolved";
  summary.append(summaryLabel, role);
  details.append(summary);

  const body = document.createElement("div");
  body.className = "catalog-skill-analysis-body";
  const facts = document.createElement("dl");
  facts.className = "catalog-skill-analysis-facts";
  const appendFact = (label, value) => {
    if (!value) return;
    const item = document.createElement("div");
    const term = document.createElement("dt");
    term.textContent = label;
    const detail = document.createElement("dd");
    detail.textContent = value;
    item.append(term, detail);
    facts.append(item);
  };
  appendFact("Activation", behavior.activation);
  appendFact("Affects", Array.isArray(behavior.target_scope) ? behavior.target_scope.join(" + ") : "");
  appendFact("Team use", behavior.team_role);
  appendFact("Evidence", behavior.verification_label);
  body.append(facts);

  if (behavior.main_dps_note) {
    const note = document.createElement("p");
    note.className = "catalog-skill-main-dps-note";
    note.textContent = behavior.main_dps_note;
    body.append(note);
  }

  const appendList = (label, values, valueText = (value) => value) => {
    if (!Array.isArray(values) || !values.length) return;
    const group = document.createElement("section");
    group.className = "catalog-skill-analysis-group";
    const heading = document.createElement("strong");
    heading.textContent = label;
    const list = document.createElement("ul");
    values.forEach((value) => {
      const text = valueText(value);
      if (!text) return;
      const item = document.createElement("li");
      item.textContent = text;
      list.append(item);
    });
    if (!list.childElementCount) return;
    group.append(heading, list);
    body.append(group);
  };
  appendList("Resolved effects", behavior.effects, (effect) => (
    effect?.text ? `${effect.type || "Effect"}: ${effect.text}` : ""
  ));
  appendList("Conditions", behavior.conditions);
  appendList("Timing and stacks", behavior.timing);
  appendList("Runtime mechanics", behavior.mechanics);
  details.append(body);
  return details;
}

// The Try-Hard Guide's note for a skill or trait of the Aniimo being shown, when the game text leaves something out.
function abilityExplanation(kind, id) {
  if (!id || !window.AniilogsGuide?.explanationFor) return null;
  const entry = (state.aniilogData?.entries || []).find((row) => row.id === state.catalogSelection.aniilog);
  return window.AniilogsGuide.explanationFor(kind, id, entry?.form_id);
}

// The words of a card's text that the game explains when they are tapped, each with its explanation.
function renderExplainedWords(ids) {
  const words = (ids || []).map((id) => state.aniilogData?.explained_words?.[id]).filter(Boolean);
  if (!words.length) return null;
  const list = document.createElement("div");
  list.className = "catalog-explained-words";
  words.forEach((word) => {
    const details = document.createElement("details");
    const text = document.createElement("p");
    appendGameRichText(text, word.text);
    if (!text.childElementCount && word.text_uid) text.dataset.textId = word.text_uid;
    details.append(gameTextNode(document.createElement("summary"), word.word, word.word_uid), text);
    list.append(details);
  });
  return list;
}

function renderCatalogAbilitySection(title, abilities, emptyText = "No data available.") {
  const section = createCatalogSection(title);
  const compact = title === "Ultimate" || title === "Traits" || title === "Aniilog Research";
  if (compact) section.classList.add("catalog-section--compact");
  if (!Array.isArray(abilities) || !abilities.length) {
    const empty = document.createElement("p");
    empty.className = "catalog-empty-detail";
    empty.textContent = emptyText;
    section.append(empty);
    return section;
  }
  const grid = document.createElement("div");
  grid.className = `catalog-ability-grid${compact ? " catalog-ability-grid--compact" : ""}`;
  const orderedAbilities = title === "Combat skills"
    ? abilities
      .map((ability, index) => ({ ability, index }))
      .sort((left, right) => Number(Boolean(right.ability?.core)) - Number(Boolean(left.ability?.core))
        || left.index - right.index)
      .map(({ ability }) => ability)
    : abilities;
  orderedAbilities.forEach((ability) => {
    const card = document.createElement("article");
    card.className = "catalog-ability-card";
    const icon = makeIcon("catalog-ability-icon", ability.icon);
    icon.alt = `${ability.name} icon`;
    const copy = document.createElement("div");
    copy.className = "catalog-ability-copy";
    copy.setAttribute("aria-live", "polite");
    card.append(copy);
    let showUpgrade = false;
    let swapping = false;

    const swapVariant = async () => {
      if (swapping || !ability.upgrade) return;
      swapping = true;
      const animate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches
        && typeof copy.animate === "function";
      let outgoing;
      if (animate) {
        outgoing = copy.animate([
          { opacity: 1, transform: "translateY(0) scale(1)" },
          { opacity: 0, transform: "translateY(-8px) scale(.985)" },
        ], { duration: 130, easing: "ease-in", fill: "forwards" });
        await outgoing.finished.catch(() => {});
      }
      showUpgrade = !showUpgrade;
      renderVariant();
      outgoing?.cancel();
      if (animate) {
        copy.animate([
          { opacity: 0, transform: "translateY(9px) scale(.985)" },
          { opacity: 1, transform: "translateY(0) scale(1)" },
        ], { duration: 230, easing: "cubic-bezier(.2,.8,.2,1)" });
      }
      copy.querySelector(".catalog-skill-level-button")?.focus({ preventScroll: true });
      swapping = false;
    };

    const renderVariant = () => {
      const displayed = showUpgrade && ability.upgrade
        ? { ...ability, ...ability.upgrade, core: ability.core }
        : ability;
      card.classList.toggle("catalog-ability-card--upgradeable", Boolean(ability.upgrade));
      card.classList.toggle("catalog-ability-card--upgraded", Boolean(showUpgrade && ability.upgrade));
      copy.replaceChildren();
      const iconSource = displayed.icon || ability.icon || "";
      if (iconSource) {
        icon.src = contentUrl(iconSource);
      } else {
        icon.removeAttribute("src");
      }
      icon.alt = `${displayed.name || ability.name || "Ability"} icon`;

      const header = document.createElement("div");
      header.className = "catalog-ability-header";
      const headerCopy = document.createElement("div");
      headerCopy.className = "catalog-ability-header-copy";
      if (iconSource) header.append(icon);
      else if (title === "Traits") {
        const fallback = document.createElement("span");
        fallback.className = "catalog-ability-icon catalog-trait-icon-fallback";
        fallback.textContent = "✦";
        fallback.title = "Trait icon not yet verified";
        fallback.setAttribute("aria-hidden", "true");
        header.append(fallback);
      }
      header.append(headerCopy);
      copy.append(header);

      const heading = document.createElement("div");
      heading.className = "catalog-ability-heading";
      const name = document.createElement("strong");
      gameTextNode(name, displayed.name || "Ability", displayed.localization_uids?.name);
      heading.append(name);
      // What the game text leaves out (damage-guide.js "i" notes, matched to this form).
      const note = abilityExplanation(title === "Traits" ? "trait" : "skill", displayed.trait_id || displayed.skill_id || ability.trait_id || ability.skill_id || ability.ultimate_id);
      if (note?.text) heading.append(afpInfo(note.text));
      if (displayed.core) {
        const coreBadge = document.createElement("span");
        coreBadge.className = "catalog-core-skill-badge";
        coreBadge.title = "S Core Skill";
        const coreLabel = document.createElement("span");
        coreLabel.textContent = "Core";
        coreBadge.append(coreLabel);
        heading.append(coreBadge);
      }
      if (displayed.rare) {
        const rare = document.createElement("span");
        rare.className = "catalog-rare-trait-badge";
        rare.textContent = "Rare trait";
        heading.append(rare);
      }
      headerCopy.append(heading);

      if (ability.upgrade) {
        const levelButton = document.createElement("button");
        levelButton.type = "button";
        levelButton.className = "catalog-skill-level-button";
        levelButton.textContent = showUpgrade ? "Lv. 2 ↔" : "Lv. 1 ↔";
        levelButton.title = showUpgrade ? "Show original core skill" : "Show upgraded core skill";
        levelButton.setAttribute(
          "aria-label",
          `${ability.name || "Core skill"}: show ${showUpgrade ? "Level 1" : "Level 2"}`,
        );
        levelButton.setAttribute("aria-pressed", String(showUpgrade));
        levelButton.addEventListener("click", swapVariant);
        header.append(levelButton);
      }

      const combat = displayed.combat && typeof displayed.combat === "object" ? displayed.combat : null;
      if (combat) {
        const badges = document.createElement("div");
        badges.className = "catalog-ability-badges";
        const addBadge = (label, type, color = "", iconSrc = "") => {
          if (!label) return;
          // A skill tag is a button: it lists every Aniimo with a skill that has the same tag (Aniilog filter).
          const badge = document.createElement(type === "type" ? "button" : "span");
          badge.className = `catalog-ability-badge catalog-ability-badge--${type}`;
          if (type === "type") {
            badge.type = "button";
            badge.title = afpTranslated([window.AniilogsSkillTags.note(label), `Show every Aniimo with a ${label} skill`], " ");
            badge.addEventListener("click", () => showAniimoWithSkillTag(label));
          }
          if (color) badge.style.setProperty("--catalog-ability-element-color", color);
          if (iconSrc) {
            const badgeIcon = document.createElement("img");
            badgeIcon.className = "catalog-ability-badge-icon";
            badgeIcon.src = contentUrl(iconSrc);
            badgeIcon.alt = "";
            badgeIcon.setAttribute("aria-hidden", "true");
            badge.append(badgeIcon);
          }
          const text = document.createElement("span");
          text.textContent = label;
          badge.append(text);
          badges.append(badge);
        };
        const categoryKey = String(combat.category || "").trim().toLowerCase();
        const categoryLabel = categoryKey === "magic" ? "Magical" : combat.category;
        const categoryType = categoryKey === "magic" ? "category-magical" : `category-${categoryKey || "other"}`;
        addBadge(categoryLabel, categoryType);
        (Array.isArray(combat.types) ? combat.types : []).forEach((type) => addBadge(type, "type"));
        const elementMeta = catalogElementMeta(combat.element);
        addBadge(catalogElementLabel(combat.element), "element", combat.element_color || elementMeta.color, elementMeta.icon);
        if (badges.childElementCount) headerCopy.append(badges);

        const facts = document.createElement("div");
        facts.className = "catalog-ability-facts";
        appendCatalogAbilityFact(facts, "Might", combat.might, "", "", combat.might_text);
        appendCatalogAbilityFact(facts, "EP Cost", combat.ep_cost, "", "", combat.cost_text);
        // Ultimates cost Ultimate energy: the game's skill panel shows spCost as "Ultimate Cost" (UISkillUtils)
        appendCatalogAbilityFact(facts, "Ultimate Cost", combat.sp_cost);
        appendCatalogAbilityFact(facts, "BREAK", Number(combat.break_power) * 100, "%");
        appendCatalogAbilityFact(facts, "Cooldown", combat.cooldown, "s", "cooldown");
        if (facts.childElementCount) copy.append(facts);
      }
      if (displayed.description) {
        const description = document.createElement("p");
        appendGameRichText(description, displayed.description);
        if (!description.childElementCount && displayed.localization_uids?.description) description.dataset.textId = displayed.localization_uids.description;
        copy.append(description);
      }
      const words = renderExplainedWords((showUpgrade && ability.upgrade ? ability.upgrade : ability).words);
      if (words) copy.append(words);
      // Stat-scaled values show as a range; the game's formula tooltip explains it.
      const scaling = showUpgrade && ability.upgrade ? ability.upgrade.scaling : ability.scaling;
      if (Array.isArray(scaling) && scaling.length) {
        const note = document.createElement("div");
        note.className = "catalog-ability-scaling";
        const label = document.createElement("strong");
        label.textContent = "Scales with stats";
        note.append(label);
        scaling.forEach((line) => {
          const text = document.createElement("span");
          text.textContent = line;
          text.dataset.scalingNote = line;           // its number at the Growth panel's stats (afpRefreshScalingNotes)
          note.append(text);
        });
        copy.append(note);
      }
      if (ability.upgrade) {
        const difference = document.createElement("div");
        difference.className = "catalog-skill-variant-note";
        const label = document.createElement("strong");
        label.textContent = showUpgrade ? "Upgraded core skill" : "Original core skill";
        difference.append(label);
        if (showUpgrade) {
          const changes = document.createElement("span");
          const baseCombat = ability.combat || {};
          const upgradedCombat = ability.upgrade.combat || {};
          const factChanges = [
            ["Might", "might", "", "might_text"],
            ["EP Cost", "ep_cost", "", "cost_text"],
            ["Ultimate Cost", "sp_cost", ""],
            ["BREAK", "break_power", "%"],
            ["Cooldown", "cooldown", "s"],
          ].filter(([, key, , text]) => Number.isFinite(Number(baseCombat[key]))
            && Number.isFinite(Number(upgradedCombat[key]))
            && (Number(baseCombat[key]) !== Number(upgradedCombat[key]) || (baseCombat[text] || "") !== (upgradedCombat[text] || "")))
            .map(([name, key, suffix, text]) => {
              const factor = key === "break_power" ? 100 : 1;
              const said = (combatOf) => (combatOf[text] ? abilityNumberText(combatOf[text]) : `${formatNumber(Number(combatOf[key]) * factor, 2)}${suffix}`);
              return `${name} ${said(baseCombat)} → ${said(upgradedCombat)}`;
            });
          if (ability.description !== ability.upgrade.description && ability.upgrade.description) {
            factChanges.push("Effect changed");
          }
          changes.textContent = factChanges.join(" · ") || "Upgraded version";
          difference.append(changes);
        } else {
          const hint = document.createElement("span");
          hint.textContent = "Select Lv. 1 ↔ to compare the upgrade.";
          difference.append(hint);
        }
        copy.append(difference);
        if (ability.upgrade.cost) {
          const cost = document.createElement("div");
          cost.className = "catalog-skill-upgrade-cost";
          cost.append(gameTextNode(document.createElement("strong"), "Upgrade Cost", "1714855486"), renderItemlogReference(ability.upgrade.cost));
          copy.append(cost);
        }
      }
      if (displayed.objective) {
        const objective = document.createElement("div");
        objective.className = "catalog-quest-objective";
        const label = document.createElement("strong");
        gameTextNode(label, displayed.clue_title || "Objective", displayed.localization_uids?.clue_title);
        const text = document.createElement("p");
        gameTextNode(text, displayed.objective, displayed.localization_uids?.objective);
        objective.append(label, text);
        if (Number.isFinite(Number(displayed.reward)) && Number(displayed.reward) > 0) {
          const reward = document.createElement("small");
          reward.textContent = `Reward: ${displayed.reward}`;
          objective.append(reward);
        }
        const guide = renderResearchGuide(displayed);
        if (guide) objective.append(guide);
        copy.append(objective);
      }
      const behavior = renderCatalogAbilityBehavior(displayed);
      if (behavior) copy.append(behavior);
      if (Array.isArray(displayed.unlock_forms) && displayed.unlock_forms.length) {
        const requirement = document.createElement("div");
        requirement.className = "catalog-skill-unlock";
        const unlockIcons = document.createElement("span");
        unlockIcons.className = "catalog-skill-unlock-icons";
        displayed.unlock_forms.forEach((form) => {
          const formIcon = makeIcon("catalog-skill-unlock-icon", form.icon);
          formIcon.alt = "";
          formIcon.setAttribute("aria-hidden", "true");
          unlockIcons.append(formIcon);
        });
        const requirementText = document.createElement("span");
        // one of the forms is enough (Utils.isPetSkillUnlock: lume.any)
        requirementText.append(displayed.unlock_forms.length > 1 ? "Catch any one of these to unlock" : "Unlock by obtaining", ": ");
        displayed.unlock_forms.forEach((form, index) => requirementText.append(...(index ? [" ", "or", " "] : []), form.name, " (", form.form_label, ")"));
        requirement.append(unlockIcons, requirementText);
        copy.append(requirement);
      }
      if (displayed.unlock_quest) {
        const requirement = document.createElement("div");
        requirement.className = "catalog-skill-unlock";
        const text = document.createElement("span");
        text.append("Unlock with the quest", ": ", gameTextNode(document.createElement("span"), displayed.unlock_quest.name, displayed.unlock_quest.uid));
        requirement.append(text);
        copy.append(requirement);
      }
      if (!combat) {
        const meta = [];
        if (displayed.group && displayed.group !== "Ultimate") meta.push(displayed.group);
        if (displayed.power) meta.push(`Might ${displayed.power}`);
        if (displayed.consume) meta.push(`EP Cost ${displayed.consume}`);
        if (meta.length) {
          const detail = document.createElement("small");
          detail.textContent = meta.join(" - ");
          copy.append(detail);
        }
      }
    };
    renderVariant();
    grid.append(card);
  });
  section.append(grid);
  return section;
}

function renderCatalogLocations(entry) {
  const section = createCatalogSection("Known locations");
  section.classList.add("catalog-location-section");
  const unpinned = document.createElement("p");
  unpinned.className = "catalog-empty-detail";
  unpinned.append("Also lives here, without a pin on the map", ": ", afpPieces((entry.areas_without_pin || [])
    .map((area) => [gameTextNode(document.createElement("span"), area.name, area.uid)])));
  if (!Array.isArray(entry.locations) || !entry.locations.length) {
    const empty = document.createElement("p");
    empty.className = "catalog-empty-detail";
    empty.textContent = "No overworld location is currently confirmed for this form.";
    section.append(empty);
    if (entry.areas_without_pin) section.append(unpinned);
    return section;
  }
  const list = document.createElement("div");
  list.className = "catalog-location-list";
  entry.locations.forEach((location) => {
    const areaNames = [...new Set((location.areas || []).filter(Boolean))];
    const locationEntry = document.createElement(areaNames.length ? "details" : "article");
    locationEntry.className = "catalog-location-entry";
    const summary = document.createElement(areaNames.length ? "summary" : "div");
    summary.className = "catalog-location-summary";
    const name = document.createElement("strong");
    name.className = "catalog-location-name";
    name.textContent = location.map_label;
    name.title = location.map_label;
    const meta = document.createElement("span");
    meta.className = "catalog-location-meta";
    const habitatText = areaNames.length
      ? ` \u00b7 ${formatNumber(areaNames.length)} habitat${areaNames.length === 1 ? "" : "s"}`
      : "";
    meta.textContent = `${formatNumber(location.count)} spawn${location.count === 1 ? "" : "s"}${habitatText}`;
    summary.append(name, meta);
    locationEntry.append(summary);

    if (areaNames.length) {
      const areas = document.createElement("ul");
      areas.className = "catalog-location-chip-list";
      areas.setAttribute("aria-label", `${location.map_label} habitat areas`);
      areaNames.forEach((areaName) => {
        const chip = document.createElement("li");
        chip.className = "catalog-location-chip";
        chip.textContent = areaName;
        chip.title = areaName;
        areas.append(chip);
      });
      locationEntry.append(areas);
    }
    list.append(locationEntry);
  });
  section.append(list);
  if (entry.areas_without_pin) section.append(unpinned);
  return section;
}

// Where to go, what is nearby, photo distance and other Aniimo involved in a research objective.
function renderResearchGuide(research) {
  const guide = research?.guide;
  if (!guide || typeof guide !== "object") return null;
  const block = document.createElement("div");
  block.className = "catalog-research-guide";
  const where = guide.where;
  if (where?.map_id) {
    const row = document.createElement("p");
    row.append(afpPieces([
      [where.place || where.marker?.label || ""],
      [where.region || ""],
      [where.map_label || where.map_id, ` X ${where.x}, Y ${where.y}`],
    ].filter(([name]) => name)));
    const locate = document.createElement("button");
    locate.type = "button";
    locate.className = "catalog-locate-button";
    locate.textContent = "Locate on Map";
    locate.addEventListener("click", () => (where.marker
      ? locateItemlogEntry({ map_targets: [where.marker] })
      : locateMapPoint({ ...where, label: research.name })));
    block.append(row, locate);
    if (where.hint && where.hint !== research.objective) {
      const hint = document.createElement("small");
      hint.textContent = `In game: ${where.hint}`;
      block.append(hint);
    }
    if (where.nearby) {
      const nearby = document.createElement("small");
      nearby.textContent = `Near ${where.nearby.label} (${formatNumber(where.nearby.distance_m, 0)} m)`;
      block.append(nearby);
    }
  }
  if (guide.photo?.max_distance_m) {
    const photo = document.createElement("small");
    photo.textContent = `Photo task · take the photo within ${formatNumber(guide.photo.max_distance_m, 0)} m`;
    block.append(photo);
  }
  const involves = Array.isArray(guide.involves) ? guide.involves.filter((aniimo) => aniimo?.id) : [];
  if (involves.length) {
    const list = document.createElement("div");
    list.className = "catalog-item-reference-grid";
    const label = document.createElement("small");
    label.textContent = "Involves";
    list.append(label);
    involves.forEach((aniimo) => {
      const open = document.createElement("button");
      open.type = "button";
      open.className = "catalog-item-reference is-linked";
      open.textContent = aniimo.name;
      open.title = `Open ${aniimo.name} in the Aniilog`;
      open.addEventListener("click", () => openAniilogRecord(aniimo.id));
      list.append(aniimoLinkPair(open, aniimo.id, aniimo.name));
    });
    block.append(list);
  }
  return block.childElementCount ? block : null;
}

function openAniilogRecord(entryId) {
  openAniimoPage(entryId);
}

function createEvolutionNode(node, label, isCurrent = false) {
  const card = document.createElement("article");
  card.className = `catalog-evolution-node${isCurrent ? " is-current" : ""}`;
  const labelNode = document.createElement("p");
  labelNode.className = "catalog-evolution-label";
  labelNode.textContent = label;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "catalog-evolution-link";
  const icon = makeIcon("catalog-evolution-icon", node.icon);
  if (node.icon) icon.alt = `${node.name} icon`;
  const copy = document.createElement("span");
  const name = document.createElement("strong");
  name.textContent = node.name;
  const form = document.createElement("small");
  form.textContent = node.form_label || "Basic Form";
  copy.append(name, form);
  button.append(icon, copy);
  button.addEventListener("click", () => openAniilogRecord(node.id));
  if (!isCurrent) {
    const link = window.AniilogsAniimoLink?.create(String(node.id || "").replace(/^aniimo(?:-special)?:/u, ""), node.name);
    if (link) labelNode.append(link);
  }
  card.append(labelNode, button);
  if (Array.isArray(node.requirements) && node.requirements.length) {
    const requirements = document.createElement("ul");
    requirements.className = "catalog-evolution-requirements";
    node.requirements.forEach((requirement) => {
      const row = document.createElement("li");
      if (requirement.alternative) row.append(requirement.text, " ", "or", " ", requirement.alternative);
      else gameTextNode(row, requirement, node.text_uids?.[requirement]);
      requirements.append(row);
    });
    card.append(requirements);
  }
  return card;
}

function renderCatalogEvolution(entry) {
  const parents = entry.evolution?.from || [];
  const targets = entry.evolution?.to || [];
  if (!parents.length && !targets.length) return null;
  const section = createCatalogSection("Evolution");
  section.classList.add("catalog-evolution-section");
  const flow = document.createElement("div");
  flow.className = "catalog-evolution-flow";
  parents.forEach((parent) => flow.append(createEvolutionNode(parent, "Evolved from")));
  if (parents.length) {
    const arrow = document.createElement("span");
    arrow.className = "catalog-evolution-arrow";
    arrow.textContent = "\u2192";
    flow.append(arrow);
  }
  flow.append(createEvolutionNode(entry, "Current form", true));
  if (targets.length) {
    const arrow = document.createElement("span");
    arrow.className = "catalog-evolution-arrow";
    arrow.textContent = "\u2192";
    flow.append(arrow);
  }
  targets.forEach((target) => flow.append(createEvolutionNode(target, "Can evolve to")));
  section.append(flow);
  return section;
}

function createProgressionMaterialChip(material, quantity, qualifier = "") {
  const chip = document.createElement("span");
  chip.className = "catalog-progression-material-chip";
  const icon = makeIcon("catalog-progression-material-icon", material?.icon);
  // without a picture there is nothing to describe: a browser would draw its broken-picture sign for the text
  if (material?.icon) icon.alt = material.name ? `${material.name} icon` : "Progression material icon";
  const copy = document.createElement("span");
  const name = document.createElement("strong");
  name.textContent = material?.name || "Unknown material";
  const amount = document.createElement("small");
  amount.textContent = `${qualifier}${qualifier ? " " : ""}x${quantity ?? 1}`;
  copy.append(name, amount);
  chip.append(icon, copy);
  return chip;
}

function renderProgressionCosts(costs, materials) {
  const list = document.createElement("div");
  list.className = "catalog-progression-costs";
  (Array.isArray(costs) ? costs : []).forEach((cost) => {
    const material = cost.item || materials?.[cost.slot];
    if (!material) return;
    const group = document.createElement("span");
    group.className = "catalog-progression-cost-group";
    group.append(createProgressionMaterialChip(material, cost.quantity));
    list.append(group);
  });
  return list;
}

function renderAniimoProgression(entry, progression) {
  const stages = Array.isArray(progression?.stages) ? progression.stages : [];
  const materials = entry.progression_materials;
  if (!stages.length || !materials?.stage || !materials?.training) return null;

  const section = createCatalogSection("Aniimo Progression");
  section.classList.add("catalog-progression-section");
  const intro = document.createElement("div");
  intro.className = "catalog-progression-intro";
  const system = document.createElement("strong");
  system.textContent = progression.system || "Resonance Training";
  const summary = document.createElement("span");
  summary.textContent = `${progression.max_stage || stages.length} stages with level gates, stage bonuses, and per-level training costs.`;
  intro.append(system, summary);

  const legend = document.createElement("div");
  legend.className = "catalog-progression-materials";
  const materialRoles = [
    ["Stage material", materials.stage],
    ["Training material", materials.training],
    ["Stage material", materials.family],
    ["Stage substitute", materials.stage_alternative],
    ...(materials.training_alternatives || []).map((material) => ["Training substitute", material]),
  ];
  materialRoles.forEach(([label, material]) => {
    if (!material) return;
    const card = document.createElement("article");
    card.className = "catalog-progression-material";
    const icon = makeIcon("catalog-progression-material-icon", material.icon);
    if (material.icon) icon.alt = `${material.name} icon`;
    const copy = document.createElement("div");
    const role = document.createElement("small");
    role.textContent = label;
    const name = document.createElement("strong");
    name.textContent = material.name;
    copy.append(role, name);
    card.append(icon, copy);
    legend.append(card);
  });

  const stageList = document.createElement("div");
  stageList.className = "catalog-progression-stages";
  stages.forEach((stage) => {
    const details = document.createElement("details");
    details.className = "catalog-progression-stage";
    if (stage.stage === 1) details.open = true;
    const stageSummary = document.createElement("summary");
    const number = document.createElement("span");
    number.className = "catalog-progression-stage-number";
    number.textContent = String(stage.stage);
    const copy = document.createElement("span");
    copy.className = "catalog-progression-stage-copy";
    const title = document.createElement("strong");
    title.textContent = `Tier ${stage.stage}`;
    const condition = document.createElement("small");
    condition.textContent = stage.condition || (stage.stage === 1 ? "Starting tier" : "No level gate");
    copy.append(title, condition);
    stageSummary.append(number, copy);
    if (stage.stage_bonus) {
      const bonus = document.createElement("span");
      bonus.className = "catalog-progression-stage-bonus";
      bonus.textContent = stage.stage_bonus;
      stageSummary.append(bonus);
    }
    details.append(stageSummary);

    const body = document.createElement("div");
    body.className = "catalog-progression-stage-body";
    if (Array.isArray(stage.advance_costs) && stage.advance_costs.length) {
      const advance = document.createElement("div");
      advance.className = "catalog-progression-advance";
      const label = document.createElement("h5");
      label.textContent = `Advance to Tier ${stage.stage}`;
      advance.append(label, renderProgressionCosts(stage.advance_costs, materials));
      body.append(advance);
    }

    const trainingSteps = Array.isArray(stage.training_steps) ? stage.training_steps : [];
    if (trainingSteps.length) {
      const training = document.createElement("div");
      training.className = "catalog-progression-training";
      const label = document.createElement("h5");
      label.textContent = "Training levels";
      const rows = document.createElement("div");
      rows.className = "catalog-progression-training-rows";
      trainingSteps.forEach((step) => {
        const row = document.createElement("article");
        row.className = "catalog-progression-training-row";
        const level = document.createElement("strong");
        level.textContent = `Level ${step.level}`;
        const gains = document.createElement("span");
        const statGains = Array.isArray(step.stat_gains) ? step.stat_gains : [];
        // the stats by the names of the Stats panel (the data says "Attack", the game's card ATK)
        gains.append(statGains.length
          ? afpPieces(statGains.map((gain) => [aniilogStatLabel(gain.label), ` +${gain.value}`]))
          : "Configured stat gain");
        row.append(level, gains, renderProgressionCosts(step.costs, materials));
        rows.append(row);
      });
      training.append(label, rows);
      body.append(training);
    } else {
      const maximum = document.createElement("p");
      maximum.className = "catalog-progression-maximum";
      maximum.textContent = "Maximum resonance tier.";
      body.append(maximum);
    }
    details.append(body);
    stageList.append(details);
  });

  section.append(intro, legend, stageList);
  return section;
}

function makeResearchTopicIcon(kind) {
  const icon = document.createElement("span");
  icon.className = `catalog-research-topic-icon is-${kind || "research"}`;
  icon.setAttribute("aria-hidden", "true");
  const paths = {
    combat: '<path d="M5 4l6 6m8-6l-6 6M4 20l5-5m11 5l-5-5"/><path d="M4 3l4 1 9 9-4 4-9-9zM20 3l-4 1-4 4"/>',
    catch: '<path d="M12 3l8 5v8l-8 5-8-5V8z"/><circle cx="12" cy="12" r="3"/>',
    evolve: '<path d="M5 19V9m0 0l-3 3m3-3l3 3M12 19V5m0 0L9 8m3-3l3 3M19 19v-7m0 0l-3 3m3-3l3 3"/>',
    cultivate: '<path d="M12 21v-9m0 2c-5 0-8-3-8-7 5 0 8 3 8 7zm0 3c5 0 8-3 8-7-5 0-8 3-8 7z"/>',
    research: '<circle cx="10" cy="10" r="6"/><path d="M14.5 14.5L21 21"/>',
  };
  icon.innerHTML = `<svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">${paths[kind] || paths.research}</svg>`;
  return icon;
}

function renderAniimoResearch(entry, researchData) {
  const researchId = String(entry.research_id || entry.form_id || "");
  const definition = researchData?.definitions?.[researchId];
  const topics = Array.isArray(definition?.topics) ? definition.topics : [];
  if (!topics.length) return null;

  const section = createCatalogSection("Aniimo Research");
  section.classList.add("catalog-research-section");
  const intro = document.createElement("div");
  intro.className = "catalog-research-intro";
  const summary = document.createElement("span");
  summary.textContent = `${topics.length} research topics`;
  const points = document.createElement("strong");
  points.textContent = `${definition.total_research_points || 0} total research points`;
  intro.append(summary, points);

  const topicList = document.createElement("div");
  topicList.className = "catalog-research-topics";
  topics.forEach((topic) => {
    const card = document.createElement("article");
    card.className = "catalog-research-topic";
    const icon = makeResearchTopicIcon(topic.icon_kind);
    const content = document.createElement("div");
    content.className = "catalog-research-topic-content";
    const heading = document.createElement("strong");
    heading.className = "catalog-research-topic-title";
    gameTextNode(heading, topic.label || "Research topic", topic.label_uid);
    const milestones = document.createElement("div");
    milestones.className = "catalog-research-milestones";
    (topic.milestones || []).forEach((milestone) => {
      const chip = document.createElement("span");
      chip.className = "catalog-research-milestone";
      const threshold = document.createElement("b");
      threshold.textContent = String(milestone.required ?? "-");
      const rewardPoints = document.createElement("span");
      rewardPoints.textContent = `+${milestone.research_points ?? 0}`;
      chip.append(threshold, rewardPoints);
      milestones.append(chip);

      if (milestone.bonus?.item) {
        const bonus = document.createElement("span");
        bonus.className = "catalog-research-bonus";
        const bonusIcon = makeIcon("catalog-research-bonus-icon", milestone.bonus.item.icon);
        if (milestone.bonus.item.icon) bonusIcon.alt = `${milestone.bonus.item.name} icon`;
        const bonusName = document.createElement("span");
        bonusName.textContent = `${milestone.bonus.item.name} x${milestone.bonus.quantity ?? 1}`;
        bonus.append(bonusIcon, bonusName);
        milestones.append(bonus);
      }
    });
    content.append(heading, milestones);
    card.append(icon, content);
    topicList.append(card);
  });

  section.append(intro, topicList);
  const levelRewards = Array.isArray(definition.level_rewards) ? definition.level_rewards : [];
  if (levelRewards.length) {
    const rewards = document.createElement("div");
    rewards.className = "catalog-research-level-rewards";
    const label = document.createElement("strong");
    label.textContent = "Research level rewards";
    const rewardList = document.createElement("div");
    levelRewards.forEach((reward) => {
      const chip = document.createElement("span");
      chip.textContent = `Lv. ${reward.level} · ${reward.label} +${reward.quantity ?? 1}`;
      rewardList.append(chip);
    });
    rewards.append(label, rewardList);
    section.append(rewards);
  }
  return section;
}

function renderBossRewardTier(tier) {
  const grid = document.createElement("div");
  grid.className = "catalog-boss-drop-grid";
  (tier?.drops || []).forEach(([id, amount, chance]) => {
    const item = state.aniilogData?.boss_items?.[id] || {};
    const reward = document.createElement("article");
    reward.className = "catalog-boss-drop";
    const icon = makeIcon("catalog-boss-drop-icon", item.icon);
    icon.alt = "";
    const copy = document.createElement("div");
    const kind = document.createElement("small");
    kind.className = `is-${normalizeFilterKey(item.quality)}`;
    kind.append(item.quality || "", ...(chance ? [" · ", gameTextNode(document.createElement("span"), "Chance", "1618771704")] : []));
    copy.append(renderItemlogReference({ item_id: id, name: item.name, amount }, "catalog-boss-drop-name"), kind);
    reward.append(icon, copy);
    grid.append(reward);
  });
  return grid;
}

function renderAniilogBossVariants(bossVariants) {
  if (!Array.isArray(bossVariants) || !bossVariants.length) return null;

  const section = createCatalogSection("Boss variants");
  const note = document.createElement("p");
  note.className = "catalog-boss-section-note";
  note.textContent = "What you can claim after a win, for the title you hold. First-clear rewards are not listed.";
  const grid = document.createElement("div");
  grid.className = "catalog-boss-grid";

  bossVariants.forEach((boss) => {
    const card = document.createElement("article");
    card.className = "catalog-boss-variant";
    const header = document.createElement("header");
    header.className = "catalog-boss-header";
    const icon = makeIcon("catalog-boss-icon", boss.icon);
    icon.alt = `${boss.name || boss.tier || "Boss"} icon`;
    const copy = document.createElement("div");
    const eyebrow = document.createElement("p");
    eyebrow.className = "catalog-boss-eyebrow";
    eyebrow.textContent = `${boss.tier || "Boss"} encounter`;
    const name = document.createElement("h4");
    name.textContent = boss.name || "Boss variant";
    const meta = document.createElement("div");
    meta.className = "catalog-boss-meta";
    const location = document.createElement("span");
    location.append(boss.map_label, ...(boss.area_name ? [" · ", gameTextNode(document.createElement("span"), boss.area_name, boss.area_uid)] : []));
    meta.append(location);
    if (boss.cost) {
      const cost = document.createElement("span");
      cost.append(gameTextNode(document.createElement("span"), "Cost", "1445282064"), ": ", renderItemlogReference(boss.cost, "catalog-boss-drop-name"));
      meta.append(cost);
    }
    copy.append(eyebrow, name, meta);
    const locate = document.createElement("button");
    locate.type = "button";
    locate.className = "catalog-locate-button catalog-boss-locate-button";
    locate.textContent = "Locate on Map";
    locate.disabled = !boss.map_id || !boss.item_id;
    locate.addEventListener("click", () => locateBossVariant(boss));
    header.append(icon, copy, locate);
    card.append(header);

    // The reward grows with the player's title; the chosen title counts for every boss of the visit.
    const tiers = boss.reward_tiers || [];
    if (tiers.length) {
      const chosen = () => tiers.find((tier) => tier.title === state.aniilogBossTitle) || tiers[0];
      const rewards = document.createElement("div");
      rewards.className = "catalog-boss-rewards";
      const label = document.createElement("label");
      label.className = "catalog-sort-label";
      label.append("Your title");
      const select = document.createElement("select");
      select.className = "aniilog-filter-select";
      tiers.forEach((tier) => {
        const option = document.createElement("option");
        option.value = tier.title;
        option.textContent = tier.title;
        option.selected = tier === chosen();
        select.append(option);
      });
      label.append(select);
      let drops = renderBossRewardTier(chosen());
      select.addEventListener("change", () => {
        state.aniilogBossTitle = select.value;
        const next = renderBossRewardTier(chosen());
        drops.replaceWith(next);
        drops = next;
      });
      rewards.append(...(tiers.length > 1 ? [label] : []), drops);
      card.append(rewards);
    }

    grid.append(card);
  });

  section.append(note, grid);
  return section;
}

function attachYawFrameViewer(record, entry, showcaseMedia) {
  const turntable = showcaseMedia.turntable;
  if (!turntable) return false;

  const viewer = document.createElement("div");
  viewer.className = "catalog-aniimo-turntable";
  viewer.setAttribute("role", "slider");
  viewer.setAttribute("aria-orientation", "horizontal");
  viewer.setAttribute("aria-label", `Rotate ${entry.name} ${entry.form_label || ""} artwork. Drag or use the left and right arrow keys.`);
  viewer.setAttribute("aria-valuemin", "0");
  viewer.setAttribute("aria-valuemax", String(turntable.frameCount - 1));
  viewer.setAttribute("aria-hidden", "true");
  viewer.tabIndex = -1;

  const image = document.createElement("img");
  image.className = "catalog-aniimo-turntable-frame";
  image.alt = "";
  image.draggable = false;
  image.setAttribute("aria-hidden", "true");
  const hint = document.createElement("span");
  hint.className = "catalog-aniimo-turntable-hint";
  hint.textContent = "Drag to rotate · ← → keys";
  viewer.append(image, hint);
  record.append(viewer);

  const pendingFrames = new Map();
  const readyFrames = new Set();
  const prefetchQueue = [];
  let activePrefetches = 0;
  let selectedIndex = 0;
  let requestNumber = 0;
  let failed = false;
  let activePointer = null;
  let lastX = 0;
  let pixelsPerFrame = 10;
  let dragDistance = 0;
  let dragDirection = 0;
  let started = false;
  let dragLoadTimer = null;

  const loadFrame = (index) => {
    if (!pendingFrames.has(index)) {
      const url = contentUrl(`${turntable.basePath}/frame-${String(index).padStart(3, "0")}.${turntable.format}`);
      pendingFrames.set(index, new Promise((resolve, reject) => {
        const frame = new Image();
        frame.decoding = "async";
        frame.onload = () => {
          Promise.resolve().then(() => frame.decode?.()).catch(() => {}).then(() => {
            readyFrames.add(index);
            resolve(url);
          });
        };
        frame.onerror = () => reject(new Error("A reviewed artwork frame could not load."));
        frame.src = url;
      }));
    }
    return pendingFrames.get(index);
  };

  const pumpPrefetch = () => {
    if (failed || !viewer.isConnected) {
      prefetchQueue.length = 0;
      return;
    }
    while (activePrefetches < 2 && prefetchQueue.length) {
      const index = prefetchQueue.shift();
      if (pendingFrames.has(index)) continue;
      activePrefetches += 1;
      void loadFrame(index).catch(() => {}).finally(() => {
        activePrefetches -= 1;
        pumpPrefetch();
      });
    }
  };

  const prefetchNearby = (index) => {
    const offsets = activePointer === null || dragDirection === 0
      ? [1, -1, 2, -2]
      : [dragDirection, -dragDirection, dragDirection * 2, dragDirection * 3];
    prefetchQueue.length = 0;
    for (const offset of offsets) {
      const neighbor = (index + offset + turntable.frameCount) % turntable.frameCount;
      if (!pendingFrames.has(neighbor)) prefetchQueue.push(neighbor);
    }
    pumpPrefetch();
  };

  const fallBackToVideo = () => {
    if (failed || !viewer.isConnected) return;
    failed = true;
    if (showcaseMedia.video) {
      viewer.remove();
      attachPackedAniimoBackdrop(record, {
        ...entry,
        showcase_media: { ...showcaseMedia, turntable: null },
      });
    } else {
      viewer.classList.add("is-unavailable");
      viewer.setAttribute("role", "status");
      hint.textContent = "This appearance could not load. Choose another rarity or form.";
    }
  };

  const loadSelectedFrame = () => {
    if (failed || !viewer.isConnected) return;
    const index = selectedIndex;
    const currentRequest = requestNumber;
    loadFrame(index).then((url) => {
      if (failed || currentRequest !== requestNumber || !viewer.isConnected) return;
      image.src = url;
      prefetchNearby(index);
    }).catch(() => {
      if (currentRequest === requestNumber) fallBackToVideo();
    });
  };

  const showFrame = (index, duringDrag = false) => {
    if (failed) return;
    selectedIndex = ((index % turntable.frameCount) + turntable.frameCount) % turntable.frameCount;
    viewer.setAttribute("aria-valuenow", String(selectedIndex));
    viewer.setAttribute("aria-valuetext", `${Math.round(selectedIndex * 360 / turntable.frameCount)} degrees`);
    requestNumber += 1;
    if (duringDrag && readyFrames.size) prefetchNearby(selectedIndex);
    if (duringDrag && !readyFrames.has(selectedIndex)) {
      if (dragLoadTimer === null) dragLoadTimer = setTimeout(() => {
        dragLoadTimer = null;
        loadSelectedFrame();
      }, 40);
    } else {
      if (dragLoadTimer !== null) clearTimeout(dragLoadTimer);
      dragLoadTimer = null;
      loadSelectedFrame();
    }
  };

  viewer.addEventListener("pointerdown", (event) => {
    if (failed || !record.classList.contains("is-showcase") || (event.pointerType === "mouse" && event.button !== 0)) return;
    activePointer = event.pointerId;
    lastX = event.clientX;
    pixelsPerFrame = Math.max(4, Math.min(14, viewer.clientWidth / turntable.frameCount));
    dragDistance = 0;
    dragDirection = 0;
    viewer.classList.add("is-rotating");
    viewer.setPointerCapture(event.pointerId);
    viewer.focus({ preventScroll: true });
    event.preventDefault();
  });
  viewer.addEventListener("pointermove", (event) => {
    if (event.pointerId !== activePointer) return;
    dragDistance += event.clientX - lastX;
    lastX = event.clientX;
    const steps = Math.trunc(dragDistance / pixelsPerFrame);
    if (!steps) return;
    dragDistance -= steps * pixelsPerFrame;
    dragDirection = Math.sign(steps);
    showFrame(selectedIndex + steps, true);
  });
  const stopDragging = (event) => {
    if (event.pointerId !== activePointer) return;
    activePointer = null;
    dragDirection = 0;
    viewer.classList.remove("is-rotating");
    if (viewer.hasPointerCapture(event.pointerId)) viewer.releasePointerCapture(event.pointerId);
    showFrame(selectedIndex);
  };
  viewer.addEventListener("pointerup", stopDragging);
  viewer.addEventListener("pointercancel", stopDragging);
  viewer.addEventListener("keydown", (event) => {
    if (failed || !record.classList.contains("is-showcase")) return;
    const next = {
      ArrowLeft: selectedIndex - 1,
      ArrowRight: selectedIndex + 1,
      Home: 0,
      End: turntable.frameCount - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    showFrame(next);
  });

  viewer.start = () => {
    if (started) return;
    started = true;
    showFrame(0);
  };
  return true;
}

function attachLiveAniimoViewer(record, entry, showcaseMedia, requestedGender = "") {
  const viewer = approvedLiveViewer(
    state.aniilogLiveViewerManifest,
    entry,
    showcaseMedia,
    state.aniilogData?.package_version,
    requestedGender,
  );
  if (!viewer) return false;
  const genderLabel = viewer.gender === "male" ? "Male" : viewer.gender === "female" ? "Female" : "";
  const fallback = () => record.querySelector(".catalog-aniimo-turntable");
  const hasStandardArtwork = Boolean(fallback() || record.querySelector(".catalog-aniimo-video-backdrop"));
  const genderStatusText = (failed) => `${genderLabel} artwork ${failed ? "could not load" : "is loading"}.${hasStandardArtwork ? " Showing standard artwork." : ""}`;

  const host = document.createElement("div");
  host.className = "catalog-aniimo-live-viewer";
  host.setAttribute("role", "group");
  host.setAttribute("aria-label", `${entry.name} ${entry.form_label || ""} ${genderLabel} live artwork`.replace(/\s+/gu, " ").trim());
  host.setAttribute("aria-hidden", "true");
  record.append(host);
  const genderStatus = viewer.gender ? document.createElement("p") : null;
  if (genderStatus) {
    host.classList.add("is-gender-selected");
    genderStatus.className = "catalog-aniimo-live-status";
    genderStatus.setAttribute("role", "status");
    genderStatus.textContent = genderStatusText(false);
    host.append(genderStatus);
  }

  let frame = null;
  let timeout = null;
  let started = false;
  let nonce = "";
  const stop = () => {
    if (timeout !== null) clearTimeout(timeout);
    timeout = null;
    window.removeEventListener("message", onMessage);
    const focusWasInFrame = frame && document.activeElement === frame;
    frame?.remove();
    frame = null;
    started = false;
    host.classList.remove("is-ready");
    const showGenderError = Boolean(genderStatus && record.isConnected && record.classList.contains("is-showcase"));
    if (genderStatus) {
      genderStatus.hidden = !showGenderError;
      if (showGenderError) genderStatus.textContent = genderStatusText(true);
    }
    host.setAttribute("aria-hidden", String(!showGenderError));
    record.classList.remove("is-live-ready");
    const turntable = fallback();
    if (turntable) {
      const visible = record.classList.contains("is-showcase");
      turntable.tabIndex = visible ? 0 : -1;
      turntable.setAttribute("aria-hidden", String(!visible));
      if (focusWasInFrame && visible) turntable.focus({ preventScroll: true });
    }
  };
  // The Pages runtime echoes these public IDs and the URL nonce only after its
  // first usable transparent frame; it may send the same envelope with an error.
  const onMessage = (event) => {
    if (!started || !frame || !record.isConnected || !record.classList.contains("is-showcase")) {
      stop();
      return;
    }
    const message = event.data;
    if (
      event.origin !== viewer.origin
      || event.source !== frame.contentWindow
      || message?.nonce !== nonce
      || String(message?.packageVersion ?? "") !== viewer.packageVersion
      || String(message?.formId ?? "") !== viewer.formId
      || message?.appearanceId !== viewer.appearanceId
      || (viewer.gender && (message?.gender !== viewer.gender || message?.renderKey !== viewer.renderKey))
    ) return;
    if (message.type === "aniilogs.live-viewer.error.v1") {
      stop();
    } else if (message.type === "aniilogs.live-viewer.ready.v1") {
      if (timeout !== null) clearTimeout(timeout);
      timeout = null;
      host.classList.add("is-ready");
      host.setAttribute("aria-hidden", "false");
      if (genderStatus) genderStatus.hidden = true;
      frame.tabIndex = 0;
      record.classList.add("is-live-ready");
      const turntable = fallback();
      if (turntable) {
        const transferFocus = document.activeElement === turntable;
        turntable.tabIndex = -1;
        turntable.setAttribute("aria-hidden", "true");
        if (transferFocus) frame.focus({ preventScroll: true });
      }
    }
  };
  host.start = () => {
    if (started || !record.isConnected || !record.classList.contains("is-showcase")) return;
    nonce = window.crypto?.randomUUID?.() || "";
    if (!nonce) return;
    if (genderStatus) {
      genderStatus.textContent = genderStatusText(false);
      genderStatus.hidden = false;
      host.setAttribute("aria-hidden", "false");
    }
    const url = new URL(viewer.url);
    url.searchParams.set("nonce", nonce);
    frame = document.createElement("iframe");
    frame.className = "catalog-aniimo-live-frame";
    frame.title = `Rotate and animate ${entry.name} ${entry.form_label || ""} ${genderLabel} ${showcaseMedia.label || ""} artwork`.replace(/\s+/gu, " ").trim();
    // The dedicated cross-origin host needs its real origin for module assets
    // and the checked postMessage handshake. No form, popup, or top navigation.
    frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
    frame.setAttribute("allow", "webgpu");
    frame.referrerPolicy = "no-referrer";
    frame.tabIndex = -1;
    frame.addEventListener("error", stop, { once: true });
    started = true;
    window.addEventListener("message", onMessage);
    timeout = setTimeout(stop, 12000);
    host.append(frame);
    frame.src = url.toString();
  };
  host.stop = stop;
  return true;
}

function attachPackedAniimoBackdrop(record, entry) {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const showcaseMedia = entry.showcase_media?.renderVerified === true
    ? entry.showcase_media
    : entry;
  if (showcaseMedia.turntable && attachYawFrameViewer(record, entry, showcaseMedia)) return;
  // The shipped game-authored packed video remains the artwork fallback.
  if (!showcaseMedia.video || reduceMotion.matches) return;

  const video = document.createElement("video");
  video.className = "catalog-aniimo-video-source";
  video.crossOrigin = "anonymous";
  video.src = contentUrl(showcaseMedia.video);
  video.muted = true;
  video.loop = true;
  video.autoplay = true;
  video.playsInline = true;
  video.preload = "metadata";
  video.tabIndex = -1;
  video.setAttribute("aria-hidden", "true");

  const canvas = document.createElement("canvas");
  canvas.className = "catalog-aniimo-video-backdrop";
  canvas.width = 600;
  canvas.height = 600;
  canvas.tabIndex = -1;
  canvas.setAttribute("aria-hidden", "true");

  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    depth: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
  });
  if (!gl) return;

  const compileShader = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  };
  const vertexShader = compileShader(gl.VERTEX_SHADER, `
    attribute vec2 a_position;
    varying vec2 v_uv;
    void main() {
      v_uv = (a_position + 1.0) * 0.5;
      gl_Position = vec4(a_position, 0.0, 1.0);
    }
  `);
  const fragmentShader = compileShader(gl.FRAGMENT_SHADER, `
    precision mediump float;
    uniform sampler2D u_video;
    varying vec2 v_uv;
    void main() {
      vec3 color = texture2D(u_video, vec2(v_uv.x, 0.5 + v_uv.y * 0.5)).rgb;
      vec3 mask = texture2D(u_video, vec2(v_uv.x, v_uv.y * 0.5)).rgb;
      float alpha = clamp(dot(mask, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);
      gl_FragColor = vec4(color * alpha, alpha);
    }
  `);
  if (!vertexShader || !fragmentShader) return;

  const program = gl.createProgram();
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  );
  const position = gl.getAttribLocation(program, "a_position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.useProgram(program);
  gl.uniform1i(gl.getUniformLocation(program, "u_video"), 0);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0, 0, 0, 0);

  let stopped = false;
  const startedAt = performance.now();
  const draw = () => {
    if (!canvas.isConnected || reduceMotion.matches) {
      stopped = true;
      video.pause();
      return;
    }
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      gl.uniform1f(gl.getUniformLocation(program, "u_time"), (performance.now() - startedAt) / 1000);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    if (typeof video.requestVideoFrameCallback === "function") {
      video.requestVideoFrameCallback(draw);
    } else {
      window.requestAnimationFrame(draw);
    }
  };
  video.addEventListener("playing", () => {
    if (!stopped) draw();
  }, { once: true });
  video.addEventListener("error", () => {
    stopped = true;
    canvas.remove();
    video.remove();
  }, { once: true });
  record.append(canvas, video);
  video.play().catch(() => {});
}

// ---- The Aniimo form page: one fixed grid (header, Stats, Skills, Ultimate/Trait/Field abilities, Profile and a
// tabbed panel) in the same place for every form. It fits a 16:9 screen without the page scrolling; long content
// scrolls inside its own panel. Narrower spaces (tablets, phones, the aLogs app panel) stack the same panels.

const AFP_ROLE_KEYS = Object.freeze({ DPS: "DPS", BREAK: "BREAK", SUPPORT: "SUP", HEALER: "HEAL", REGEN: "ENERGY" });
const AFP_STAT_KEYS = Object.freeze({
  HP: "hp_max_cur", Attack: "atk_cur", "Magic Attack": "atk_cur", Defense: "def_cur",
  "Magic Defense": "def_mag_cur", "EP Regen": "ep_regen_force_cur", Break: "bp_atk_cur",
});
const AFP_TABS = Object.freeze(["Evolution", "Research", "Habitat", "Resonance", "Build", "Matchups", "Rewards"]);
const AFP_KEY_LEVELS = Object.freeze([1, 20, 40, 60, 70]);
const AFP_SKILL_SLOTS = 7;

function afpRoleExplanation(entry) {
  return state.aniilogData?.role_explanations?.[AFP_ROLE_KEYS[String(entry.role || "").toUpperCase()]] || null;
}

// A tooltip made of several texts: each is translated before they are joined (a new language loads the page again).
function afpTranslated(texts, separator = "") {
  return texts.filter(Boolean).map((text) => window.AniipediaI18n?.translate(text) || text).join(separator);
}

// A role's name: the game's own for the site's language, when the data carries it.
function afpRoleName(entry) {
  const role = afpRoleExplanation(entry);
  return role?.labels?.[window.AniipediaI18n?.locale] || role?.label || entry.role;
}

function afpPanel(className, title, aside = null) {
  const section = document.createElement("section");
  section.className = `afp-panel ${className}`;
  section.dataset.afpSection = className.replace(/^afp-/u, "");
  const header = document.createElement("header");
  const heading = document.createElement("h3");
  heading.textContent = title;
  header.append(heading);
  if (aside) {
    const extra = document.createElement("div");
    extra.className = "afp-aside";
    extra.append(aside);
    header.append(extra);
  }
  const body = document.createElement("div");
  body.className = "afp-body";
  section.append(header, body);
  return { section, body, header };
}

function afpNone(text) {
  const empty = document.createElement("p");
  empty.className = "afp-none";
  empty.textContent = text;
  return empty;
}

// An "i" that explains something. Tapping or clicking it shows the text in a small bubble (hover-only tooltips
// never show on phones); a second tap, a tap elsewhere or Escape closes it.
function afpInfo(text) {
  const info = document.createElement("button");
  info.type = "button";
  info.className = "afp-info";
  info.textContent = "i";
  info.setAttribute("aria-label", text);
  info.setAttribute("aria-expanded", "false");
  info.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleAfpInfoTip(info, text);
  });
  return info;
}

function closeAfpInfoTip() {
  const tip = document.getElementById("afpInfoTip");
  if (!tip || tip.hidden) return;
  tip.hidden = true;
  document.querySelectorAll(".afp-info[aria-expanded=\"true\"]").forEach((node) => node.setAttribute("aria-expanded", "false"));
}

function toggleAfpInfoTip(anchor, text) {
  let tip = document.getElementById("afpInfoTip");
  if (!tip) {
    tip = document.createElement("div");
    tip.id = "afpInfoTip";
    tip.className = "afp-info-tip";
    tip.setAttribute("role", "tooltip");
    tip.hidden = true;
    document.body.append(tip);
    document.addEventListener("click", (event) => {
      if (!tip.contains(event.target)) closeAfpInfoTip();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeAfpInfoTip();
    });
    // Scrolling away closes it; a small nudge while tapping does not.
    document.addEventListener("scroll", () => {
      const open = document.querySelector(".afp-info[aria-expanded=\"true\"]");
      if (open && Math.abs(open.getBoundingClientRect().top - Number(tip.dataset.anchorTop)) > 40) closeAfpInfoTip();
    }, { capture: true, passive: true });
  }
  const wasOpen = !tip.hidden && anchor.getAttribute("aria-expanded") === "true";
  closeAfpInfoTip();
  if (wasOpen) return;
  tip.textContent = text;
  tip.hidden = false;
  anchor.setAttribute("aria-expanded", "true");
  const rect = anchor.getBoundingClientRect();
  tip.dataset.anchorTop = String(rect.top);
  const width = Math.min(280, window.innerWidth - 24);
  tip.style.width = `${width}px`;
  tip.style.left = `${Math.min(Math.max(12, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 12)}px`;
  const below = rect.bottom + 8;
  const height = tip.offsetHeight;
  tip.style.top = `${below + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - 8) : below}px`;
}

function afpSegmented(options, value, onChange, label) {
  const group = document.createElement("div");
  group.className = "afp-segmented";
  group.setAttribute("role", "tablist");
  group.setAttribute("aria-label", label);
  options.forEach((option) => {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("role", "tab");
    button.textContent = option;
    button.setAttribute("aria-selected", String(option === value));
    button.addEventListener("click", () => onChange(option));
    group.append(button);
  });
  return group;
}

function afpRerender() {
  const panel = els.catalogPanel;
  const scrollers = [...panel.querySelectorAll(".afp-body, .afp-skill-detail")].map((node) => [node.closest("[data-afp-section]")?.dataset.afpSection, node.className, node.scrollTop]);
  renderCatalogPreview();
  for (const [section, className, top] of scrollers) {
    const node = panel.querySelector(`[data-afp-section="${section}"] .${className.split(" ")[0]}`);
    if (node) node.scrollTop = top;
  }
}

// ---- Stats: base values with the game's stat explanations; Growth computes every level (and potentials) with the
// game's own formulas (stat_growth in aniilog_data.json, decoded from the game scripts).

function afpLevelValue(growth, level, withExtra) {
  const lv = growth.level_value;
  const steps = Math.min(Math.max(level - lv.extra_from_level, 0), lv.extra_levels);
  const extra = withExtra ? lv.extra_weight * (steps * (20 + 3 * steps) / 50) : 0;
  return lv.per_level * level + lv.base + extra;
}

// One stat at a level with `points` potential levels: the formula's +0.8% per level, then the +4% every 4 levels.
function afpGrownStat(growth, label, base, level, points = 0) {
  const formula = growth?.stats?.[label];
  if (!formula) return null;
  const value = afpLevelValue(growth, level, formula.extra);
  const total = Math.floor((base + formula.offset) * (1 + growth.attribute_point_bonus * points) / formula.divisor * value * formula.scale);
  const step = growth.potentials?.percent_steps?.[label];
  const percent = step ? Math.floor(points / step.every) * step.percent : 0;
  return Math.floor(total * (1 + percent));
}

// The stats the Aniilog tab's Growth panel is set to (level, your potential, Star-Up, held item), worked out by the
// Team Builder's model; null without the data yet.
function afpCurrentStats(entry) {
  const model = window.AniilogsDamage;
  const data = state.afpTeamData;
  if (!entry || !model?.statTotals || !data?.forms?.[String(entry.form_id)] || !state.aniilogData?.stat_growth) return null;
  const settings = afpGrowthState();
  const stats = aniilogGameStats(entry);
  return model.statTotals(data, state.aniilogData, String(entry.form_id), {
    level: settings.level,
    potential: Object.fromEntries(stats.map((stat) => [stat.display, Number(settings.potentials[stat.label]) || 0])),
    heldItems: settings.heldItem ? [settings.heldItem] : [],
    starUp: settings.starUp || undefined,
  })?.total || null;
}

// Each skill scaling note on the page gets its number at those stats ("At your 460 REGEN: 40.6%.").
function afpRefreshScalingNotes(entry) {
  const stats = afpCurrentStats(entry);
  const read = window.AniilogsDamage?.scalingNote;
  document.querySelectorAll("[data-scaling-note]").forEach((node) => {
    const line = node.dataset.scalingNote;
    const result = stats && read ? read(line, stats) : null;
    if (!result) { node.textContent = line; return; }
    const shown = result.value.toFixed(Math.max(result.decimals, result.percent ? 1 : 2));
    node.textContent = `${line} At your ${Math.round(result.statValue).toLocaleString(window.AniipediaI18n?.intlLocale)} ${result.stat} (Stats › Growth): ${shown}${result.percent ? "%" : ""}.`;
  });
}

function afpGrowthState() {
  state.aniilogGrowth ||= { level: 70, potentials: {}, heldItem: null, starUp: null };
  return state.aniilogGrowth;
}

// Extra potential attribute per stat (attribute_group_data 110-116), for potential above your own cap.
const AFP_EXTRA_POTENTIAL_KEYS = Object.freeze({
  HP: "pet_individual_point_hp", ATK: "pet_individual_point_atk", "P.DEF": "pet_individual_point_def",
  "M.DEF": "pet_individual_point_def_mag", REGEN: "pet_individual_point_ep_regen_force", BREAK: "pet_individual_point_bp_atk",
});

// What Star-Up and the chosen held item add to each stat at one level: the Team Builder's stat model (damage-model.js
// statTotals) with and without them, so their flat and percent stats, the item's per-level conversion and the extra
// potential they give count exactly as on the Team Builder. { label: { gain, star, item } } (star/item: the extra
// potential each adds), or null with neither chosen or without the data.
function afpBonusGains(entry, stats, own, level, heldItem, starUp) {
  const model = window.AniilogsDamage;
  const data = state.afpTeamData;
  const formId = String(entry.form_id);
  if ((!heldItem && !starUp) || !model?.statTotals || !data?.forms?.[formId]) return null;
  const potential = Object.fromEntries(stats.map((stat) => [stat.display, own[stat.label] || 0]));
  const options = { level, potential };
  const without = model.statTotals(data, state.aniilogData, formId, options);
  const withBonus = model.statTotals(data, state.aniilogData, formId,
    { ...options, heldItems: heldItem ? [heldItem] : [], starUp: starUp || undefined });
  if (!without || !withBonus) return null;
  return Object.fromEntries(stats.map((stat) => [stat.label, {
    gain: (withBonus.total[stat.display] ?? 0) - (without.total[stat.display] ?? 0),
    star: withBonus.potential?.[stat.display]?.star_up || 0,
    item: withBonus.potential?.[stat.display]?.held_items || 0,
  }]));
}

function renderAfpStats(entry) {
  const view = state.aniilogStatView || "Base";
  const growth = state.aniilogData?.stat_growth;
  const views = growth ? ["Base", "Growth"] : ["Base"];
  const { section, body } = afpPanel("afp-stats", "Stats", afpSegmented(views, view, (next) => {
    state.aniilogStatView = next;
    afpRerender();
  }, "Stat view"));
  const stats = aniilogGameStats(entry);
  const explanations = state.aniilogData?.stat_explanations || {};
  // These are the species’ base stats; the game’s stat card also adds personality, held items, resonance and
  // collection bonuses, which the site doesn’t calculate yet.
  const baseNote = document.createElement("p");
  baseNote.className = "afp-growth-note afp-base-note";
  baseNote.textContent = "Base stats, before personality, held items and other bonuses.";
  if (!stats.length) {
    body.append(afpNone("No stats are listed for this form."));
    return section;
  }
  if (view === "Base" || !growth) {
    const max = Math.max(140, ...stats.map((stat) => Number(stat.value) || 0));
    stats.forEach((stat) => {
      const row = document.createElement("div");
      row.className = "afp-stat-row";
      const label = document.createElement("span");
      label.className = "afp-stat-label";
      label.textContent = stat.display;
      const explanation = explanations[AFP_STAT_KEYS[stat.label]];
      if (explanation?.text) label.append(" ", afpInfo(afpTranslated([stat.display, ": ", explanation.text])));
      const bar = document.createElement("span");
      bar.className = "afp-stat-bar";
      const fill = document.createElement("i");
      fill.style.width = `${Math.min(100, (Number(stat.value) / max) * 100)}%`;
      bar.append(fill);
      const value = document.createElement("b");
      value.textContent = formatNumber(stat.value, 0);
      row.append(label, bar, value);
      body.append(row);
    });
    const total = document.createElement("div");
    total.className = "afp-stat-total";
    const totalLabel = document.createElement("span");
    totalLabel.textContent = "Base stat total";
    const totalValue = document.createElement("b");
    totalValue.textContent = formatNumber(aniilogBaseStatTotal(entry), 0);
    total.append(totalLabel, totalValue);
    body.append(total, baseNote);
    const role = afpRoleExplanation(entry);
    if (role?.text) {
      const line = document.createElement("p");
      line.className = "afp-role-line";
      const name = document.createElement("strong");
      name.textContent = afpRoleName(entry);
      name.dataset.i18nSkip = "";
      const text = document.createElement("span");
      text.textContent = role.text;
      line.append(name, " · ", text);
      body.append(line);
    }
    return section;
  }

  // Growth: a level slider and a potential level per stat; the table shows key levels and the chosen one.
  const settings = afpGrowthState();
  const cap = growth.level_cap || 70;
  // Potential per stat: your own (rolled + Capability Awakening) up to max_level (pet_prop_level_max, 20), plus
  // extra potential. The game allows up to extra_max_level extra (pet_config_data.newPropExtraMaxLv, 10), but the
  // game files only give +4 from Star-Up stage 7 (pet_resonance_property_data, group 110: +1/+2/+4 at stages
  // 5/6/7, not added together) and +2 from one Epic or Legendary held item at item level 10 (core_carry_data
  // energyEffects). So every stat stops at 24, and the stats the chosen held item boosts reach 24 + its potential.
  // The box is your own potential (0-20); Star-Up (the stage chosen below) and the held item add theirs on top (+N).
  const ownMax = growth.potentials?.max_level || 20;
  const controls = document.createElement("div");
  controls.className = "afp-growth-controls";
  const levelLabel = document.createElement("label");
  levelLabel.className = "afp-growth-level";
  const levelText = document.createElement("span");
  levelText.textContent = `Level ${settings.level}`;
  const slider = document.createElement("input");
  slider.type = "range";
  slider.min = "1";
  slider.max = String(cap);
  slider.value = String(Math.min(settings.level, cap));
  slider.setAttribute("aria-label", "Aniimo level");
  slider.addEventListener("input", () => {
    settings.level = Number(slider.value);
    levelText.textContent = `Level ${settings.level}`;
    renderTable();
  });
  levelLabel.append(levelText, slider);
  const presets = document.createElement("div");
  presets.className = "afp-growth-presets";
  const presetLabel = document.createElement("span");
  presetLabel.textContent = "All potentials";
  presets.append(presetLabel);
  [0, 10, ownMax].forEach((points) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = String(points);
    button.addEventListener("click", () => {
      stats.forEach((stat) => { settings.potentials[stat.label] = points; });
      renderTable();
    });
    presets.append(button);
  });
  const earned = growth.potentials?.points_by_level?.[settings.level - 1];
  const earnedNote = document.createElement("p");
  earnedNote.className = "afp-growth-note";
  controls.append(levelLabel, presets);
  // Star-Up stage and level: the Team Builder's (pet_resonance_property_data, team_builder_data.json star_up).
  if (!state.afpTeamData) loadAfpTeamData();
  const starTable = state.afpTeamData?.star_up;
  if (starTable && Object.keys(starTable).length) {
    const starField = document.createElement("div");
    starField.className = "afp-growth-star-up";
    const stages = Object.keys(starTable).map(Number).sort((a, b) => a - b);
    const makeSelect = (label, options, value, onChange) => {
      const wrap = document.createElement("label");
      const text = document.createElement("span");
      text.textContent = label;
      const select = document.createElement("select");
      select.setAttribute("aria-label", label);
      options.forEach(([optionValue, optionLabel]) => select.append(new Option(optionLabel, String(optionValue))));
      select.value = String(value);
      select.addEventListener("change", () => onChange(Number(select.value)));
      wrap.append(text, select);
      return wrap;
    };
    const renderStar = () => {
      const stage = Number(settings.starUp?.stage) || 0;
      const levels = stage ? Object.keys(starTable[stage] || {}).map(Number).sort((a, b) => a - b) : [];
      if (stage && !levels.includes(Number(settings.starUp.level))) settings.starUp = { stage, level: levels[0] ?? 0 };
      starField.replaceChildren(makeSelect("Star-Up", [[0, "None"], ...stages.map((value) => [value, `Stage ${value}`])], stage, (value) => {
        settings.starUp = value ? { stage: value, level: 0 } : null;
        renderStar();
        renderTable();
      }));
      if (stage && levels.length > 1) {
        starField.append(makeSelect("Star-Up level", levels.map((value) => [value, `Level ${value}`]), settings.starUp.level, (value) => {
          settings.starUp = { stage, level: value };
          renderTable();
        }));
      }
    };
    renderStar();
    controls.append(starField);
  }
  // Held item: the Team Builder's picker (held-item-picker.js), once the Team Builder data is in.
  if (state.afpTeamData?.held_item_catalog && window.AniilogsHeldItems) {
    settings.heldItem = window.AniilogsHeldItems.normalize(state.afpTeamData, settings.heldItem);
    const heldItemField = window.AniilogsHeldItems.render({
      data: state.afpTeamData, formId: String(entry.form_id), itemId: settings.heldItem?.itemId || "", level: settings.heldItem?.level,
      onChange: (heldItem) => { settings.heldItem = heldItem; renderTable(); },
    });
    heldItemField.classList.add("afp-growth-held-item");
    controls.append(heldItemField);
  }
  controls.append(earnedNote);
  const table = document.createElement("table");
  table.className = "afp-growth-table";
  body.append(controls, table);

  // Each stat: its potential level, a curve from level 1 to the cap with a dot at the chosen level, and the value there.
  function renderTable() {
    const level = settings.level;
    table.replaceChildren();
    const head = document.createElement("tr");
    ["Stat", "Potential", `Lv 1–${cap}`, `Lv ${level}`].forEach((text, index) => {
      const cell = document.createElement("th");
      cell.textContent = text;
      if (index === 3) cell.className = "is-current";
      head.append(cell);
    });
    table.append(head);
    // The saved potential is your own (0-20); Star-Up and the held item add their extra potential and stats on top.
    stats.forEach((stat) => {
      settings.potentials[stat.label] = Math.max(0, Math.min(ownMax, Math.round(Number(settings.potentials[stat.label]) || 0)));
    });
    const capped = Object.fromEntries(stats.map((stat) => [stat.label, settings.potentials[stat.label]]));
    const gainsByLevel = settings.heldItem || settings.starUp
      ? Array.from({ length: cap }, (_, index) => afpBonusGains(entry, stats, capped, index + 1, settings.heldItem, settings.starUp))
      : [];
    // Each level's values from the Team Builder's stat model (damage-model.js statTotals): it rounds the card's stat up
    // as the game does, so a maxed Aniimo shows the game's numbers and the Team Builder's. (This panel's own formula
    // rounded down and showed 1 less with any potential.) Without the Team Builder data yet, that formula stands in.
    const model = window.AniilogsDamage;
    const teamData = state.afpTeamData;
    const totalsByLevel = model?.statTotals && teamData?.forms?.[String(entry.form_id)]
      ? Array.from({ length: cap }, (_, index) => model.statTotals(teamData, state.aniilogData, String(entry.form_id), {
        level: index + 1,
        potential: Object.fromEntries(stats.map((stat) => [stat.display, capped[stat.label] || 0])),
        heldItems: settings.heldItem ? [settings.heldItem] : [],
        starUp: settings.starUp || undefined,
      })?.total || null)
      : [];
    stats.forEach((stat) => {
      const points = capped[stat.label];
      const base = Number(stat.value) || 0;
      const values = Array.from({ length: cap }, (_, index) => totalsByLevel[index]?.[stat.display]
        ?? (afpGrownStat(growth, stat.label, base, index + 1, points) ?? 0) + (gainsByLevel[index]?.[stat.label]?.gain || 0));
      const item = gainsByLevel[level - 1]?.[stat.label];
      const row = document.createElement("tr");
      const name = document.createElement("th");
      name.scope = "row";
      name.textContent = stat.display;
      const potentialCell = document.createElement("td");
      // The box is your own potential; Star-Up's and the held item's extra potential shows beside it (+N).
      const fromStar = item?.star || 0;
      const fromItem = item?.item || 0;
      const input = document.createElement("input");
      input.type = "number";
      input.min = "0";
      input.max = String(ownMax);
      input.value = String(points);
      input.setAttribute("aria-label", `${stat.display} potential level (your own)`);
      input.addEventListener("change", () => {
        settings.potentials[stat.label] = Math.max(0, Math.min(ownMax, Math.round(Number(input.value) || 0)));
        renderTable();
      });
      potentialCell.append(input);
      if (fromStar + fromItem) {
        const extra = document.createElement("span");
        extra.className = "afp-item-gain";
        extra.textContent = `+${fromStar + fromItem}`;
        extra.title = [fromStar ? `${fromStar} from Star-Up` : "", fromItem ? `${fromItem} from the held item` : ""]
          .filter(Boolean).join(", ") + `: ${points + fromStar + fromItem} in all`;
        potentialCell.append(extra);
      }
      const curveCell = document.createElement("td");
      curveCell.className = "afp-growth-curve";
      const top = Math.max(...values, 1);
      const pointsList = values.map((value, index) => `${(index / (cap - 1)) * 100},${30 - (value / top) * 28}`).join(" ");
      const [x, y] = pointsList.split(" ")[level - 1].split(",");
      curveCell.innerHTML = `<svg viewBox="-2 0 104 32" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pointsList}"/><circle cx="${x}" cy="${y}" r="2.6"/></svg>`;
      curveCell.title = afpTranslated(AFP_KEY_LEVELS.filter((value) => value <= cap)
        .map((value) => `Lv ${value}: ${formatNumber(values[value - 1], 0)}`), " · ");
      const valueCell = document.createElement("td");
      valueCell.className = "is-current";
      valueCell.textContent = formatNumber(values[level - 1], 0);
      if (item?.gain) {
        const gain = document.createElement("span");
        gain.className = "afp-item-gain";
        gain.textContent = `+${formatNumber(item.gain, 0)}`;
        gain.title = `From ${[settings.starUp ? "Star-Up" : "", settings.heldItem ? "the held item" : ""].filter(Boolean).join(" and ")}`;
        valueCell.append(" ", gain);
      }
      row.append(name, potentialCell, curveCell, valueCell);
      table.append(row);
    });
    const earnedPoints = growth.potentials?.points_by_level?.[level - 1];
    earnedNote.textContent = Number.isFinite(earnedPoints) ? `${formatNumber(earnedPoints, 0)} potential points earned by level ${level}.` : "";
    window.setTimeout(() => afpRefreshScalingNotes(entry), 0);   // the skills' stat-scaled numbers follow these stats
    earnedNote.append(" ", afpInfo(`Each potential level adds 0.8% to the stat, and every 4 levels add 4% more. Your own potential goes up to ${ownMax} per stat. Star-Up adds stats at every stage and extra potential from stage 5 (+1, +2 at stage 6, +4 at stage 7); an Epic or Legendary held item (at item level 10) adds 2 more to the stat it boosts (Giant Tortoise Shell boosts both P.DEF and M.DEF). What they add shows beside the box and the value (+N), worked out as on the Team Builder. Values are before personality, talents and buffs. Formulas from the game scripts.`));
  }
  renderTable();
  void earned;
  return section;
}

// ---- Skills: up to seven fixed slots (Basic, the Core switch-skill, Active skills) and one shared detail area.

function afpOrderedSkills(entry) {
  return (Array.isArray(entry.skills) ? entry.skills : [])
    .map((skill, index) => ({ skill, index }))
    .sort((left, right) => Number(right.skill?.group === "Normal") - Number(left.skill?.group === "Normal")
      || Number(Boolean(right.skill?.core)) - Number(Boolean(left.skill?.core))
      || left.index - right.index)
    .map(({ skill }) => skill);
}

function renderAfpSkills(entry) {
  const skills = afpOrderedSkills(entry);
  const count = document.createElement("span");
  count.textContent = `${skills.length} skill${skills.length === 1 ? "" : "s"} · select one for details`;
  const { section, body } = afpPanel("afp-skills", "Skills", count);
  const selectedKey = state.aniilogSkillSelection?.[entry.id];
  const selected = Math.max(0, skills.findIndex((skill) => skill.skill_id === selectedKey));
  const list = document.createElement("div");
  list.className = "afp-skill-slots";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Skills");
  const emptySlots = Math.max(0, AFP_SKILL_SLOTS - skills.length);
  for (let slot = 0; slot < skills.length; slot += 1) {
    const skill = skills[slot];
    const button = document.createElement("button");
    button.type = "button";
    button.className = "afp-skill-slot";
    button.setAttribute("role", "option");
    button.setAttribute("aria-selected", String(slot === selected));
    const icon = makeIcon("afp-skill-icon", skill.icon);
    icon.alt = "";
    const copy = document.createElement("span");
    copy.className = "afp-skill-copy";
    const name = document.createElement("strong");
    gameTextNode(name, skill.name || "Skill", skill.localization_uids?.name);
    const kind = document.createElement("span");
    kind.className = `afp-skill-kind${skill.core ? " is-core" : ""}`;
    kind.textContent = skill.group === "Normal" ? "Basic" : skill.core ? "Core" : "Active";
    const tags = document.createElement("span");
    tags.className = "afp-skill-tags";
    const combat = skill.combat || {};
    [combat.category === "Magic" ? "Magical" : combat.category, ...(combat.types || [])].filter(Boolean).forEach((text) => {
      const tag = document.createElement("span");
      tag.textContent = text;
      tags.append(tag);
    });
    if (combat.element) {
      const element = document.createElement("span");
      element.className = "is-element";
      element.style.setProperty("--afp-element", combat.element_color || catalogElementMeta(combat.element).color);
      element.textContent = catalogElementLabel(combat.element);
      tags.append(element);
    }
    const heading = document.createElement("span");
    heading.className = "afp-skill-heading";
    heading.append(name, kind);
    if (skill.upgrade) {
      const upgrade = document.createElement("span");
      upgrade.className = "afp-skill-kind";
      upgrade.textContent = "Lv 1 ↔ 2";
      heading.append(upgrade);
    }
    copy.append(heading, tags);
    const numbers = document.createElement("span");
    numbers.className = "afp-skill-numbers";
    [["Might", combat.might, "", combat.might_text], Number.isFinite(Number(combat.sp_cost)) && combat.sp_cost !== null ? ["Ultimate Cost", combat.sp_cost, ""] : ["EP", combat.ep_cost, "", combat.cost_text], ["BREAK", Number.isFinite(Number(combat.break_power)) ? Number(combat.break_power) * 100 : null, "%"], ["CD", combat.cooldown, "s"]]
      .forEach(([label, value, suffix, text]) => {
        const cell = document.createElement("span");
        const number = document.createElement("b");
        number.textContent = text ? abilityNumberText(text) : value === null || value === undefined ? "–" : `${formatNumber(value, 2)}${suffix}`;
        if (text) {
          number.dataset.i18nSkip = "";
          number.className = "is-text";
        }
        const small = document.createElement("small");
        small.textContent = label;
        cell.append(number, small);
        numbers.append(cell);
      });
    button.append(icon, copy, numbers);
    button.addEventListener("click", () => {
      state.aniilogSkillSelection = { ...(state.aniilogSkillSelection || {}), [entry.id]: skill.skill_id };
      afpRerender();
    });
    list.append(button);
  }
  // the slots a form leaves unused: one quiet line for all of them
  if (emptySlots) {
    const empty = document.createElement("div");
    empty.className = "afp-skill-slot is-empty";
    empty.textContent = `${emptySlots} empty skill slot${emptySlots === 1 ? "" : "s"}`;
    list.append(empty);
  }
  const detail = document.createElement("div");
  detail.className = "afp-skill-detail";
  if (skills[selected]) {
    // The site's full skill card: badges, numbers, Lv 1 <-> 2 core upgrade, stat scaling, "How this skill works"
    // and unlock forms.
    const card = renderCatalogAbilitySection("Combat skills", [skills[selected]]).querySelector(".catalog-ability-card");
    if (card) detail.append(card);
  } else {
    detail.append(afpNone("No combat skill data is currently available."));
  }
  body.append(list, detail);
  return section;
}

// ---- Ultimate, trait and field abilities.

// `explore_abilities` lists all of them when a form has more than one (Jeburst); the rest carry `explore_ability` only.
function afpExploreAbilities(entry) {
  const all = Array.isArray(entry.explore_abilities) && entry.explore_abilities.length
    ? entry.explore_abilities : [entry.explore_ability];
  return all.filter((ability) => ability?.name);
}

function renderAfpKit(entry) {
  const { section, body } = afpPanel("afp-kit", "Ultimate · Trait · Field abilities");
  const ultimate = renderCatalogAbilitySection("Ultimate", entry.ultimates, "No Ultimate for this form.");
  ultimate.classList.add("afp-ultimate");
  const traits = renderCatalogAbilitySection("Traits", entry.traits, "No trait is listed for this form.");
  traits.classList.add("afp-traits");
  body.append(ultimate, traits);
  const exploration = renderCatalogLevels("Exploration", entry.exploration, "None", { compact: true });
  const exploreAbilities = afpExploreAbilities(entry).map((exploreAbility) => {
    const ability = document.createElement("div");
    ability.className = "catalog-level-card afp-explore-ability";
    const name = document.createElement("strong");
    gameTextNode(name, exploreAbility.name, exploreAbility.localization_uids?.name);
    const label = document.createElement("span");
    gameTextNode(label, "Mobility Skill", "1273945648");
    ability.append(name, label);
    if (exploreAbility.description) {
      ability.append(gameTextNode(document.createElement("p"), exploreAbility.description, exploreAbility.localization_uids?.description));
    }
    return ability;
  });
  if (exploreAbilities.length) {
    const grid = exploration.querySelector(".catalog-level-grid");
    exploration.querySelector(".catalog-empty-detail")?.remove();
    if (grid) grid.prepend(...exploreAbilities);
    else {
      const wrap = document.createElement("div");
      wrap.className = "catalog-level-grid catalog-level-grid--compact";
      wrap.append(...exploreAbilities);
      exploration.append(wrap);
    }
  }
  const extraTraversal = developerModeEnabled() ? afpDeveloperDetails(entry)?.fields?.extra_traversal || [] : [];
  if (extraTraversal.length) {
    const row = document.createElement("div");
    row.className = "afp-dev-chips";
    extraTraversal.forEach((flag) => {
      const chip = document.createElement("span");
      chip.className = "afp-dev-chip";
      chip.textContent = flag.label;
      const badge = developerAvailabilityBadge("unverified", "A movement flag in the game tables; not confirmed as a live mechanic.");
      if (badge) chip.append(" ", badge);
      row.append(chip);
    });
    exploration.append(row);
  }
  body.append(exploration, renderCatalogHomelandLevels(entry.homeland));
  return section;
}

// ---- Profile.

function afpDeveloperDetails(entry) {
  const details = Array.isArray(entry.developer_details) ? entry.developer_details[0] : null;
  return details && typeof details === "object" ? details : null;
}

function afpFact(list, label, value, extra = null) {
  if (value === null || value === undefined || value === "") return;
  const row = document.createElement("div");
  const term = document.createElement("dt");
  term.textContent = label;
  if (extra) term.append(" ", extra);
  const detail = document.createElement("dd");
  if (value instanceof Node) detail.append(value);
  else detail.textContent = value;
  row.append(term, detail);
  list.append(row);
  return row;
}

// Each text is a piece of its own, apart from the quote marks, numbers and separators around it: the translator matches
// whole pieces, so "“…”" or "Cheerful 50% · Gentle 30%" in one piece would stay English.
function afpQuoted(text) {
  const quote = document.createDocumentFragment();
  quote.append("“", text, "”");
  return quote;
}

function afpPieces(rows) {
  const line = document.createDocumentFragment();
  rows.forEach((pieces, index) => line.append(...(index ? [" · "] : []), ...pieces));
  return line;
}

function renderAfpProfile(entry) {
  const profile = entry.profile || {};
  const cry = profile.cries?.happy || null;
  const said = (text) => gameTextNode(document.createElement("span"), text, entry.text_uids?.[text]);
  const { section, body } = afpPanel("afp-profile", "Profile", cry ? afpQuoted(said(cry)) : null);
  if (profile.tagline) {
    const quote = document.createElement("p");
    quote.className = "afp-quote";
    quote.append(afpQuoted(said(profile.tagline)));
    body.append(quote);
  }
  if (entry.description) {
    const description = document.createElement("p");
    description.className = "afp-description";
    appendGameRichText(description, entry.description);
    if (!description.childElementCount && entry.text_uids?.[entry.description]) description.dataset.textId = entry.text_uids[entry.description];
    body.append(description);
  }
  const facts = document.createElement("dl");
  facts.className = "afp-facts";
  afpFact(facts, "Height", Number.isFinite(profile.height_m) ? `${formatNumber(profile.height_m, 2)} m` : null);
  afpFact(facts, "Weight", Number.isFinite(profile.weight_kg) ? `${formatNumber(profile.weight_kg, 2)} kg` : null);
  if (profile.gender) {
    if (profile.gender.genderless) afpFact(facts, "Gender", "Genderless");
    else {
      const gender = document.createElement("span");
      gender.className = "afp-gender";
      const bar = document.createElement("span");
      bar.className = "afp-gender-bar";
      const male = document.createElement("i");
      male.style.width = `${profile.gender.male_percent}%`;
      const female = document.createElement("i");
      female.style.width = `${profile.gender.female_percent}%`;
      bar.append(male, female);
      gender.append(bar, `♂ ${formatNumber(profile.gender.male_percent, 1)}% · ♀ ${formatNumber(profile.gender.female_percent, 1)}%`);
      afpFact(facts, "Gender", gender);
    }
  }
  if (Array.isArray(profile.natures) && profile.natures.length) {
    afpFact(facts, "Natures", afpPieces(profile.natures.map((nature) => [nature.name, ` ${formatNumber(nature.percent, 1)}%`])));
  }
  const stage = aniilogEvolutionStage(entry);
  if (stage) afpFact(facts, "Evolution stage", gameTextNode(document.createElement("span"), stage.label, stage.uid));
  if (profile.shiny) {
    // (no rate: Irisalis and Tempestra, whose Sparkling look is a Transmog set)
    afpFact(facts, "Base Sparkling odds", profile.shiny.one_in ? `1 in ${formatNumber(profile.shiny.one_in, 0)} (base rate)` : "Only through Aniimo Transmog",
      afpInfo(profile.shiny.note || "Base rate from the game tables; server-side bonuses may apply."));
  }
  if (profile.umbral) {
    const tips = window.AniipediaI18n.translateUid("1127261776", "Affected by concentrated Vein energy, Innate Potential is always Perfect. After evolution or transformation, the Umbral appearance disappears.");
    const fact = afpFact(facts, "Umbral", `1 in ${formatNumber(profile.umbral.one_in, 0)} (base rate)`,
      afpInfo(afpTranslated([tips, "Base rate from the game tables; server-side bonuses may apply."], " ")));
    fact.firstElementChild.firstChild.replaceWith(gameTextNode(document.createElement("span"), "Umbral", "1936122399"));
  }
  if (profile.cries) {
    const cries = [["Happy", profile.cries.happy], ["Alert", profile.cries.alert], ["Angry", profile.cries.angry]].filter(([, text]) => text);
    if (cries.length) afpFact(facts, "Cries", afpPieces(cries.map(([mood, text]) => [mood, ": ", said(text)])));
  }
  const details = developerModeEnabled() ? afpDeveloperDetails(entry) : null;
  if (details) {
    const fields = details.fields || {};
    const badge = () => developerAvailabilityBadge("unverified", "Read from the game tables; what it means in game is not confirmed yet.");
    const devFact = (label, value) => {
      const row = afpFact(facts, label, value, badge());
      row?.classList.add("is-developer");
    };
    devFact("Active time", fields.sleep_day_time === 1 ? "Sleeps by day (value 1)" : fields.sleep_day_time === 2 ? "Sleeps at night (value 2)" : null);
    devFact("Temperament", fields.aggressiveness ?? null);
    devFact("Weather", fields.weather ? fields.weather.name || fields.weather.text || `#${fields.weather.hash}` : null);
    devFact("Size class", fields.size_class ?? null);
    devFact("Quality tier", fields.quality_tier ?? null);
  }
  if (!facts.childElementCount && !body.childElementCount) body.append(afpNone("No profile details are listed for this form."));
  body.append(facts);
  return section;
}

// ---- The tabbed panel: Evolution, Research, Habitat, Resonance, Build, Rewards (and Developer in Developer Mode).

function afpRequirementLines(requirement) {
  if (!requirement) return [];
  return [
    requirement.level ? `Level ${requirement.level}` : "",
    ...(requirement.items || []).map((item) => (item.alternative
      ? { text: `${item.name} ×${item.amount ?? 1}`, alternative: `${item.alternative.name} ×${item.alternative.amount ?? 1}` }
      : `${item.name} ×${item.amount ?? 1}`)),
    ...(requirement.conditions || []).filter((text) => !/^aniimo level \d+$/iu.test(text) && !/level/iu.test(text.split(" ")[0] || "")),
  ].filter(Boolean);
}

function renderAfpEvolutionTab(entry) {
  const box = document.createElement("div");
  box.className = "afp-tab-stack";
  const requirements = new Map((entry.evolution_requirements || []).map((row) => [row.target?.id, row]));
  const reached = (entry.evolves_from || [])[0];
  const evolution = {
    ...entry,
    requirements: afpRequirementLines(reached),
    text_uids: reached?.text_uids,
    evolution: {
      from: entry.evolution?.from || [],
      to: (entry.evolution?.to || []).map((target) => ({
        ...target, requirements: afpRequirementLines(requirements.get(target.id)), text_uids: requirements.get(target.id)?.text_uids,
      })),
    },
  };
  const section = renderCatalogEvolution(evolution);
  if (section) box.append(section);
  else box.append(afpNone("This form doesn't evolve and isn't evolved into."));
  const flavours = [reached, ...requirements.values()].filter((row) => row?.flavour);
  flavours.forEach((row) => {
    const line = document.createElement("p");
    line.className = "afp-quote";
    line.append(afpQuoted(gameTextNode(document.createElement("span"), row.flavour, row.text_uids?.[row.flavour])));
    box.append(line);
  });
  if (entry.form_change_cost) {
    const row = document.createElement("div");
    row.className = "afp-inline-row";
    const label = document.createElement("span");
    label.textContent = "Change into this form:";
    row.append(label, renderItemlogReference(entry.form_change_cost));
    box.append(row);
  }
  return box;
}

function renderAfpResearchTab(entry) {
  const box = document.createElement("div");
  box.className = "afp-tab-stack";
  const research = renderAniimoResearch(entry, state.aniilogData?.aniimo_research);
  if (research) box.append(research);
  const percents = (list) => afpPieces(list.map((bonus) => [bonus.label, ` +${formatNumber(bonus.percent, 2)}%`]));
  const catching = entry.catch_points;
  if (catching?.all_forms) {
    const row = document.createElement("p");
    row.className = "afp-inline-row";
    row.append("Research points for the first catch", ": ", afpPieces([
      [entry.form_label, ` ${formatNumber(catching.form, 0)}`],
      ...(catching.sparkling ? [["Sparkling", ` ${formatNumber(catching.sparkling, 0)}`]] : []),
      ...(catching.forms > 1 ? [["All forms together", ` ${formatNumber(catching.all_forms + catching.all_sparklings, 0)}`]] : []),
    ]));
    box.append(row);
  }
  if (entry.research_bonus_all) {
    const row = document.createElement("p");
    row.className = "afp-inline-row";
    const own = entry.research_bonus ? [[entry.form_label, " ", percents([entry.research_bonus])]] : [];
    const line = document.createElement("span"); // one piece: the row is a flex box
    line.append(gameTextNode(document.createElement("span"), "Form Research Bonus", "1366856432"), ": ",
      afpPieces([...own, ["All forms together", " ", percents(entry.research_bonus_all)]]));
    row.append(line);
    box.append(row);
  }
  const points = entry.research_points;
  if (points?.per_level?.length) {
    const row = document.createElement("p");
    row.className = "afp-inline-row";
    row.append("Research points per level", ": ", afpPieces(points.per_level.map((value, index) => [`Lv ${index + 1}`, ` ${formatNumber(value, 0)}`])));
    box.append(row);
    if (points.completion_reward) {
      const reward = document.createElement("div");
      reward.className = "afp-inline-row";
      const label = document.createElement("span");
      label.textContent = "Completion reward:";
      reward.append(label, renderItemlogReference(points.completion_reward));
      box.append(reward);
    }
  }
  box.append(renderCatalogAbilitySection("Aniilog Research", entry.aniilog_research, "No Aniilog Research entry is currently listed for this form."));
  return box;
}

// The game's own headings of the spawn lines, with their text ids.
const SPAWN_LINE_KINDS = { condition: ["Requirements", "1660492992"], clue: ["Clue", "1175752658"], rules: ["Spawn Rules", "1523917937"] };

function renderAfpHabitatTab(entry) {
  const box = document.createElement("div");
  box.className = "afp-tab-stack";
  if (Array.isArray(entry.map_ids) && entry.map_ids.length) {
    const locate = document.createElement("button");
    locate.type = "button";
    locate.className = "catalog-locate-button";
    locate.textContent = "Locate on Map";
    locate.addEventListener("click", () => locateAniilogEntry(entry));
    box.append(locate);
  }
  box.append(renderCatalogLocations(entry));
  if (entry.spawn_requirements?.length) {
    const requirements = createCatalogSection("Spawn requirements");
    const list = document.createElement("ul");
    list.className = "catalog-requirement-list";
    entry.spawn_requirements.forEach((requirement) => {
      const row = document.createElement("li");
      const kind = SPAWN_LINE_KINDS[entry.spawn_kinds?.[requirement]];
      if (kind) row.append(gameTextNode(document.createElement("strong"), ...kind), ": ");
      row.append(gameTextNode(document.createElement("span"), requirement, entry.text_uids?.[requirement]));
      list.append(row);
    });
    requirements.append(list);
    box.append(requirements);
  }
  const bosses = renderAniilogBossVariants(state.aniilogData?.boss_variants?.[entry.base_id]);
  if (bosses) box.append(bosses);
  return box;
}

// Recommended held items: each item once, with what every rarity of it gives. The bonuses come from the Team
// Builder data, loaded the first time a Build tab opens; until then the items show by name.
function loadAfpTeamData() {
  if (state.afpTeamData || state.afpTeamDataLoading) return;
  state.afpTeamDataLoading = fetch(TEAM_BUILDER_DATA_URL)
    .then((response) => (response.ok ? response.json() : null))
    .then((payload) => {
      state.afpTeamData = payload?.forms ? payload : { forms: {} };
      if (state.sidebarView === "aniilog") afpRerender();
    })
    .catch(() => {
      state.afpTeamData = { forms: {} };
    });
}

function renderAfpHeldItems(entry) {
  const recommended = entry.recommended || {};
  const detailed = state.afpTeamData?.forms?.[String(entry.form_id)]?.recommended?.held_items;
  if (!state.afpTeamData) loadAfpTeamData();
  const items = [];
  if (Array.isArray(detailed) && detailed.length) {
    detailed.forEach((item) => items.push(item));
  } else {
    for (const item of recommended.equipment || []) {
      let row = items.find((existing) => existing.name === item.name);
      if (!row) items.push(row = { name: item.name, tiers: [] });
      row.tiers.push({ item_id: item.item_id });
    }
  }
  if (!items.length) return null;
  const section = createCatalogSection("Recommended held items");
  const list = document.createElement("div");
  list.className = "afp-held-items";
  items.forEach((item) => {
    const card = document.createElement("article");
    card.className = "afp-held-item";
    card.append(makeIcon("afp-held-item-icon", item.icon || ""));
    const copy = document.createElement("div");
    const best = item.tiers?.[item.tiers.length - 1];
    copy.append(renderItemlogReference({ item_id: best?.item_id, name: item.name, amount: 1 }, "afp-held-item-name"));
    const tiers = document.createElement("ul");
    tiers.className = "afp-held-item-tiers";
    (item.tiers || []).forEach((tier) => {
      if (!tier.quality_label) return;
      const row = document.createElement("li");
      row.className = `is-quality-${tier.quality || 0}`;
      const label = document.createElement("strong");
      label.textContent = tier.quality_label;
      const stats = (tier.stats || []).map((stat) => {
        const value = Number(stat.value);
        const amount = Number.isFinite(value) && Math.abs(value) < 1 ? `+${Math.round(value * 1000) / 10}%` : `+${stat.value}`;
        return [stat.label, ` ${amount}`];
      });
      row.append(label, " ", afpPieces(stats));
      tiers.append(row);
    });
    if (tiers.childElementCount) copy.append(tiers);
    card.append(copy);
    list.append(card);
  });
  section.append(list);
  return section;
}

function renderAfpBuildTab(entry) {
  const box = document.createElement("div");
  box.className = "afp-tab-stack";
  const recommended = entry.recommended || {};
  const partners = (recommended.partners || []).filter((partner) => partner?.name);
  if (partners.length) {
    const section = createCatalogSection("Recommended partners");
    const list = document.createElement("div");
    list.className = "catalog-item-reference-grid";
    partners.forEach((partner) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "catalog-item-reference is-linked";
      button.textContent = `${partner.name}${partner.form_label && partner.form_label !== "Basic Form" ? ` (${partner.form_label})` : ""}`;
      button.title = `Open ${partner.name} in the Aniilog`;
      button.disabled = !partner.published;
      button.addEventListener("click", () => openAniilogRecord(partner.id));
      list.append(partner.published ? aniimoLinkPair(button, partner.id, partner.name) : button);
    });
    section.append(list);
    box.append(section);
  }
  const heldItems = renderAfpHeldItems(entry);
  if (heldItems) box.append(heldItems);
  if (recommended.attributes?.length) {
    const section = createCatalogSection("Recommended Attributes");
    gameTextNode(section.querySelector("h3"), "Recommended Attributes", "1085538532");
    const line = document.createElement("p");
    line.append(afpPieces(recommended.attributes.map((name) => [name])));
    section.append(line);
    box.append(section);
  }
  if (!box.childElementCount) box.append(afpNone("No recommended build is listed for this form."));
  return box;
}

function renderAfpRewardsTab(entry) {
  const box = document.createElement("div");
  box.className = "afp-tab-stack";
  [["Release rewards", entry.rewards?.release], ["Report rewards", entry.rewards?.report],
    ["Research completion", entry.research_points?.completion_reward ? [entry.research_points.completion_reward] : []]]
    .forEach(([title, items]) => {
      if (!items?.length) return;
      const section = createCatalogSection(title);
      const list = document.createElement("div");
      list.className = "catalog-item-reference-grid";
      items.forEach((item) => list.append(renderItemlogReference(item)));
      section.append(list);
      box.append(section);
    });
  if (!box.childElementCount) box.append(afpNone("No rewards are listed for this form."));
  return box;
}

function renderAfpDeveloperTab(entry) {
  const box = document.createElement("div");
  box.className = "afp-tab-stack";
  const statSection = createCatalogSection(`Base stats compared · Total ${aniilogBaseStatTotal(entry)}`);
  statSection.append(renderAniilogStatComparison(entry));
  box.append(statSection);
  const details = afpDeveloperDetails(entry);
  if (!details) {
    box.append(afpNone("No developer details are loaded for this form."));
    return box;
  }
  const fields = details.fields || {};
  const facts = document.createElement("dl");
  facts.className = "afp-facts";
  const home = fields.home || {};
  afpFact(facts, "Home comfort", home.comfort ?? null);
  afpFact(facts, "Home voucher rate", home.voucher_rate ?? null);
  afpFact(facts, "Home food cost speed", home.food_cost_speed ?? null);
  afpFact(facts, "PvP skill ids", (fields.pvp_skills || []).join(", ") || null);
  afpFact(facts, "Colour variants (Chinese-only)", (fields.colour_variants || []).map((row) => `${row.name} ${row.colour1}`).join(" · ") || null);
  afpFact(facts, "Per-nature lines", (fields.nature_lines || []).map((row) => `${row.nature}: ${row.text}`).join(" · ") || null);
  Object.entries(details.internal || {}).forEach(([key, value]) => afpFact(facts, `${key} (internal)`, typeof value === "object" ? JSON.stringify(value) : String(value)));
  const section = createCatalogSection("Table values");
  const note = document.createElement("p");
  note.className = "catalog-description";
  note.textContent = details.availability_note || "Read from the game tables; unverified or internal.";
  section.append(note, facts);
  box.append(section);
  return box;
}

// Tab "Matchups": what this form takes from each attacking element (type-matchups.js) as a radar around its head
// picture, then every form of the Aniimo in one grid. PvE or PvP values.
function afpMatchupElements(entry) {
  const table = state.afpTeamData?.elements || {};
  const listed = state.afpTeamData?.forms?.[String(entry.form_id)]?.elements;
  if (Array.isArray(listed) && listed.length) return listed.map(String).filter((id) => table[id]);
  return (entry.elements || []).map((element) => {
    const name = String(typeof element === "string" ? element : element?.name || "").toLowerCase();
    return Object.keys(table).find((id) => [table[id].name, table[id].key].some((value) => String(value || "").toLowerCase() === name));
  }).filter(Boolean);
}

function renderAfpMatchupsTab(entry) {
  const box = document.createElement("div");
  box.className = "afp-tab-stack afp-matchups";
  const matchups = window.AniilogsMatchups;
  if (!state.afpTeamData) {
    loadAfpTeamData();
    box.append(afpNone("Loading matchups…"));
    return box;
  }
  const table = state.afpTeamData.elements;
  const defending = table ? afpMatchupElements(entry) : [];
  if (!matchups || !defending.length) {
    box.append(afpNone("No matchup data is listed for this form."));
    return box;
  }
  const mode = state.afpMatchupMode === "pvp" ? "pvp" : "pve";
  const row = matchups.row(table, defending, mode);
  const top = document.createElement("div");
  top.className = "afp-matchups-top";
  const summary = document.createElement("p");
  summary.className = "afp-matchups-summary";
  summary.textContent = matchups.sentence(row);
  top.append(summary, afpSegmented(matchups.MODES.map((item) => item.label), matchups.MODES.find((item) => item.id === mode).label, (label) => {
    state.afpMatchupMode = matchups.MODES.find((item) => item.label === label)?.id || "pve";
    afpRerender();
  }, "Matchup values"));
  box.append(top, matchups.renderRadar(row, { mode, color: table[defending[0]]?.color, image: makeIcon("afp-form-icon", entry.icon) }));
  const family = String(entry.base_id || entry.research_id || entry.name || "");
  const forms = allCatalogEntriesForView("aniilog").filter((candidate) => String(candidate?.base_id || candidate?.research_id || candidate?.name || "") === family);
  if (forms.length > 1) {
    box.append(matchups.renderGrid(table, forms.map((form) => {
      const head = document.createElement("button");
      head.type = "button";
      head.className = "matchup-form";
      head.append(makeIcon("afp-form-icon", form.icon), String(form.form_label || "Form").replace(/ Form$/u, ""));
      head.setAttribute("aria-pressed", String(form.id === entry.id));
      head.addEventListener("click", () => openAniimoPage(form.id, { scrollIndex: false }));
      return { head, defending: afpMatchupElements(form), current: form.id === entry.id };
    }).filter((line) => line.defending.length), { mode }));
  }
  const note = document.createElement("p");
  note.className = "afp-matchups-note";
  note.textContent = matchups.note(mode);
  box.append(matchups.renderLegend(), note);
  return box;
}

function renderAfpTabs(entry) {
  const tabs = [...AFP_TABS, ...(developerModeEnabled() ? ["Developer"] : [])];
  const current = tabs.includes(state.aniilogFormTab) ? state.aniilogFormTab : "Evolution";
  const section = document.createElement("section");
  section.className = "afp-panel afp-tabs";
  section.dataset.afpSection = "tabs";
  const bar = afpSegmented(tabs, current, (next) => {
    state.aniilogFormTab = next;
    afpRerender();
  }, "Form details");
  bar.classList.add("afp-tabbar");
  const body = document.createElement("div");
  body.className = "afp-body";
  const renderers = {
    Evolution: renderAfpEvolutionTab, Research: renderAfpResearchTab, Habitat: renderAfpHabitatTab,
    Resonance: (value) => renderAniimoProgression(value, state.aniilogData?.aniimo_progression) || afpNone("No Resonance data is listed for this form."),
    Build: renderAfpBuildTab, Matchups: renderAfpMatchupsTab, Rewards: renderAfpRewardsTab, Developer: renderAfpDeveloperTab,
  };
  body.append(renderers[current](entry));
  section.append(bar, body);
  return section;
}

// The section jump bar used when the panels stack (phones, tablets, the aLogs app panel).
function renderAfpJumpBar() {
  const nav = document.createElement("nav");
  nav.className = "afp-jump";
  nav.setAttribute("aria-label", "Jump to section");
  [["stats", "Stats"], ["skills", "Skills"], ["kit", "Kit"], ["profile", "Profile"], ["tabs", "Details"]].forEach(([id, label]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", () => {
      els.catalogPanel.querySelector(`[data-afp-section="${id}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    nav.append(button);
  });
  return nav;
}

function renderAniilogFormGrid(entry) {
  const grid = document.createElement("div");
  grid.className = "afp";
  grid.append(renderAfpJumpBar(), renderAfpStats(entry), renderAfpSkills(entry), renderAfpKit(entry), renderAfpProfile(entry), renderAfpTabs(entry));
  // The skills' stat-scaled numbers, at the Growth panel's stats (whichever stat view is showing), once it's on the page.
  window.setTimeout(() => afpRefreshScalingNotes(entry), 0);
  return grid;
}

// The family's forms as pills in the header (the same choice as the artwork "Form" menu).
function renderAfpFormPills(entry) {
  const family = String(entry.base_id || entry.research_id || entry.name || "");
  const forms = allCatalogEntriesForView("aniilog").filter((candidate) => String(candidate?.base_id || candidate?.research_id || candidate?.name || "") === family);
  if (forms.length < 2) return null;
  const row = document.createElement("div");
  row.className = "afp-forms";
  row.setAttribute("aria-label", "Forms");
  forms.forEach((form) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "afp-form";
    button.setAttribute("aria-pressed", String(form.id === entry.id));
    const icon = makeIcon("afp-form-icon", form.icon);
    icon.alt = "";
    button.append(icon, String(form.form_label || "Form").replace(/ Form$/u, ""));
    const badge = developerAvailabilityBadge(form.availability, form.availability_note);
    if (badge) button.append(" ", badge);
    button.addEventListener("click", () => openAniimoPage(form.id, { scrollIndex: false }));
    row.append(form.id === entry.id ? button : aniimoLinkPair(button, form.id, `${form.name} (${form.form_label || "Form"})`));
  });
  return row;
}

function renderAniilogCatalogRecord(entry) {
  const record = document.createElement("article");
  record.className = "catalog-record catalog-aniilog-record";
  attachPackedAniimoBackdrop(record, entry);
  attachLiveAniimoViewer(record, entry, entry.showcase_media, state.aniilogGenderSelection);

  const identity = document.createElement("header");
  identity.className = "catalog-identity";
  identity.dataset.catalogEntryId = entry.id;
  const icon = makeIcon("catalog-hero-icon", entry.icon);
  icon.classList.add("catalog-aniimo-portrait", "catalog-aniimo-portrait--hero");
  if (String(entry.icon || "").toLowerCase().includes("ui_pethead_")) {
    icon.classList.add("catalog-aniimo-portrait--full-body");
  }
  icon.alt = `${entry.name} ${entry.form_label} form icon`;
  const copy = document.createElement("div");
  const stickyIndicator = document.createElement("span");
  stickyIndicator.className = "catalog-sticky-indicator";
  stickyIndicator.textContent = "Selected Aniimo";
  stickyIndicator.setAttribute("aria-hidden", "true");
  const number = document.createElement("p");
  number.className = "catalog-eyebrow";
  number.textContent = `${aniilogNumberLabel(entry, true)} - ${entry.form_label || "Basic Form"}`;
  const name = gameTextNode(document.createElement("h2"), entry.name, entry.localization_uids?.name);
  const availabilityBadge = developerAvailabilityBadge(entry.availability, entry.availability_note);
  if (availabilityBadge) name.append(" ", availabilityBadge);
  const tags = document.createElement("div");
  tags.className = "catalog-tags";
  if (entry.role) {
    const roleMeta = catalogRoleMeta(entry.role);
    const role = afpRoleExplanation(entry);
    // the name is the game's already: not translated a second time ("Support" is a word of the site too)
    const roleName = afpRoleName(entry);
    const i18n = window.AniipediaI18n;   // English texts aren't loaded, so t() is for the other languages
    const roleText = i18n && i18n.locale !== "en" ? i18n.t("explorer.class_role", { role: roleName }) : `Class: ${roleName}`;
    const roleTag = createCatalogTag(roleText, `catalog-role-tag role-${roleMeta.slug}`, roleMeta);
    roleTag.dataset.i18nSkip = "";
    if (role?.text) roleTag.title = `${roleName}: ${afpTranslated([role.text])}`;
    tags.append(roleTag);
  }
  (entry.elements || []).forEach((element) => {
    const elementMeta = catalogElementMeta(element);
    tags.append(createCatalogTag(`Type: ${catalogElementLabel(element)} ${element.level}`, `catalog-element-tag element-${elementClassName(element)}`, elementMeta));
  });
  copy.append(stickyIndicator, number, name, tags);
  const formPills = renderAfpFormPills(entry);
  if (formPills) copy.append(formPills);
  identity.append(icon, copy);
  const actions = document.createElement("div");
  actions.className = "catalog-identity-actions";
  if (Array.isArray(entry.map_ids) && entry.map_ids.length) {
    const locate = document.createElement("button");
    locate.type = "button";
    locate.className = "catalog-locate-button";
    locate.textContent = "Locate on Map";
    locate.addEventListener("click", () => locateAniilogEntry(entry));
    actions.append(locate);
  }
  if (actions.childElementCount) identity.append(actions);
  record.append(identity);
  record.append(renderAniilogFormGrid(entry));
  return record;
}

function qualityClassName(quality) {
  return String(quality || "normal").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-") || "normal";
}

function catalogItemTier(quality) {
  switch (qualityClassName(quality)) {
    case "legendary":
    case "gold":
      return "gold";
    case "epic":
    case "purple":
      return "purple";
    case "rare":
    case "blue":
      return "blue";
    case "uncommon":
      return "green";
    case "prismatic":
      return "prismatic";
    default:
      return "grey";
  }
}

function renderItemLogRequirements(requirements) {
  const usableRequirements = Array.isArray(requirements)
    ? requirements.filter((requirement) => requirement && (requirement.label || requirement.detail))
    : [];
  if (!usableRequirements.length) return null;

  const section = createCatalogSection("Requirements");
  const list = document.createElement("div");
  list.className = "catalog-requirements-list";
  usableRequirements.forEach((requirement) => {
    const row = document.createElement("div");
    row.className = "catalog-requirement-row";
    const label = document.createElement("strong");
    label.textContent = requirement?.label || "Requirement";
    row.append(label);
    if (requirement?.detail) {
      const detail = document.createElement("p");
      detail.textContent = requirement.detail;
      row.append(detail);
    }
    list.append(row);
  });
  section.append(list);
  return section;
}

// A currency that the game turns into this season's own while the season runs: { from, to } in seconds.
function itemlogSwapNotice(entry) {
  const other = entry?.converted_to || entry?.converted_from;
  if (!other || other.to * 1000 < Date.now()) return null;
  const i18n = window.AniipediaI18n;
  const name = (itemId, fallback) => {
    const linked = itemlogEntryForItemId(itemId);
    return linked ? itemlogName(linked) : i18n.translate(fallback);
  };
  const names = [name(entry.item_id, entry.name), name(other.item_id, other.name)];
  const [before, after] = entry.converted_to ? names : names.reverse();
  const day = (seconds) => new Date(seconds * 1000).toLocaleDateString(i18n.intlLocale, { dateStyle: "medium" });
  const note = document.createElement("div");
  note.className = "catalog-swap-notice";
  const text = document.createElement("p");
  setTranslatedText(text, i18n.format("From {from} to {to}, everything that gives {old} gives {new} instead.", { from: day(other.from), to: day(other.to), old: before, new: after }));
  note.append(text, renderItemlogReference({ item_id: other.item_id, name: other.name, icon: other.icon }));
  return note;
}

function renderItemLogObtainMethods(methods, entry) {
  // a line that holds only while a currency is swapped goes with the season
  const usableMethods = Array.isArray(methods)
    ? methods.filter((method) => method && (method.label || method.detail)
      && !(method.while_converted && method.while_converted * 1000 < Date.now()))
    : [];
  if (!usableMethods.length) return null;

  const section = createCatalogSection("How to obtain");
  const swap = itemlogSwapNotice(entry);
  if (swap) section.append(swap);
  const list = document.createElement("div");
  list.className = "catalog-obtain-list";
  // Methods of one kind (e.g. several chests) share a single row under that kind's label.
  const rowsByLabel = new Map();
  usableMethods.forEach((method) => {
    const labelText = method?.label || "Source method";
    let row = rowsByLabel.get(labelText);
    if (!row) {
      row = document.createElement("div");
      row.className = "catalog-obtain-row";
      const label = document.createElement("strong");
      if (method.label_uid) setTranslatedText(label, window.AniipediaI18n.translateUid(method.label_uid, labelText));
      else label.textContent = labelText;
      // The game-table join behind this kind of source, for auditing.
      const chain = state.itemlogData?.obtain_source_chains?.[labelText];
      if (chain) label.title = `Source tables: ${chain}`;
      row.append(label);
      rowsByLabel.set(labelText, row);
      list.append(row);
    }
    if (method?.detail) {
      const detail = document.createElement("p");
      setTranslatedText(detail, window.AniilogsItemSources.text(labelText, method.detail, window.AniipediaI18n, method.detail_uid, method.name_uids)
        + window.AniilogsItemSources.possible(method.possible_results, window.AniipediaI18n));
      row.append(detail);
    }
    appendSourceProof(row, method?.chain);
  });
  section.append(list);
  return section;
}

// Each source row's game-table chain, gathered into one collapsed "Game-file proof" per row box.
function appendSourceProof(row, chain) {
  const chains = Array.isArray(chain) ? chain.filter(Boolean) : [];
  if (!chains.length) return;
  let proof = row.querySelector(":scope > .catalog-source-proof");
  if (!proof) {
    proof = document.createElement("details");
    proof.className = "catalog-source-proof";
    const summary = document.createElement("summary");
    summary.textContent = "Game-file proof";
    proof.append(summary);
    row.append(proof);
  }
  chains.forEach((link) => {
    const line = document.createElement("code");
    line.textContent = link;
    proof.append(line);
  });
  row.append(proof);
}

function renderItemLogAvailability(availability) {
  if (!availability?.note || availability.status === "sourced") return null;
  const section = createCatalogSection("Availability");
  const note = document.createElement("p");
  note.className = "catalog-description";
  note.textContent = availability.note;
  section.append(note);
  return section;
}

function itemlogEntryForItemId(itemId) {
  const normalized = String(itemId || "");
  if (!normalized) return null;
  return visibleItemlogEntries().find((entry) => String(entry?.item_id || "") === normalized) || null;
}

function openItemlogReference(itemId) {
  const entry = itemlogEntryForItemId(itemId);
  if (!entry) return;
  state.catalogCategory.itemlog = entry.catalog_category || "all";
  state.catalogSearch.itemlog = "";
  state.itemlogFilters.source = "all";
  state.itemlogFilters.park = "all";
  state.itemlogFilters.tier = "all";
  state.catalogSelection.itemlog = entry.id;
  state.catalogIndexScroll.itemlog = 0;
  renderCatalogPreview();
}

function renderItemlogReference(item, className = "catalog-item-reference") {
  // The amount shows only when the data has one: a pack row the game stores with amount 0, or none, shows the name alone.
  const amount = Number(item?.amount);
  const linkedEntry = itemlogEntryForItemId(item?.item_id);
  const labels = [];
  if (amount > 0) {
    const amountLabel = document.createElement("span");
    amountLabel.className = "catalog-item-reference-amount";
    setTranslatedText(amountLabel, `${amount.toLocaleString(window.AniipediaI18n?.intlLocale)}x`); // "15x" alone is a text of the game: 15倍
    labels.push(amountLabel);
  }
  const nameLabel = document.createElement("span");
  nameLabel.className = "catalog-item-reference-name";
  if (linkedEntry && linkedEntry.name === item.name) setTranslatedText(nameLabel, itemlogName(linkedEntry));
  else nameLabel.textContent = item?.name || "Unknown item";
  labels.push(nameLabel);
  if (!linkedEntry) {
    const text = document.createElement("span");
    text.className = className;
    text.append(...labels);
    return text;
  }
  const button = document.createElement("button");
  button.type = "button";
  button.className = `${className} is-linked`;
  button.append(...labels);
  button.title = `Open ${linkedEntry.name} in the Item-log`;
  button.addEventListener("click", () => openItemlogReference(item.item_id));
  return button;
}

function renderItemLogPackContents(packContents) {
  if (!packContents || typeof packContents !== "object") return null;
  const entries = Array.isArray(packContents.entries) ? packContents.entries.filter(Boolean) : [];
  const choices = Array.isArray(packContents.choices) ? packContents.choices.filter(Array.isArray) : [];
  const qualityRates = Array.isArray(packContents.quality_rates) ? packContents.quality_rates.filter(Boolean) : [];
  if (!entries.length && !choices.length && !qualityRates.length) return null;

  const modeLabels = {
    fixed_set: "Contains all listed items",
    choice_one: "Choose one listed item",
    choice_bundle: "Choose one bundle",
    random_one: "Randomly grants one result",
    listed_outcomes: "Listed possible contents",
  };
  const section = createCatalogSection("Pack contents");
  const mode = document.createElement("p");
  mode.className = "catalog-enrichment-note";
  mode.textContent = modeLabels[packContents.mode] || "Known contents";
  section.append(mode);

  if (entries.length) {
    const list = document.createElement("div");
    list.className = "catalog-item-reference-grid";
    entries.forEach((item) => list.append(renderItemlogReference(item)));
    section.append(list);
  }

  if (choices.length) {
    const choiceGrid = document.createElement("div");
    choiceGrid.className = "catalog-choice-grid";
    choices.forEach((choice, index) => {
      const card = document.createElement("article");
      card.className = "catalog-choice-card";
      const heading = document.createElement("strong");
      heading.textContent = `Choice ${index + 1}`;
      card.append(heading);
      choice.filter(Boolean).forEach((item) => card.append(renderItemlogReference(item)));
      choiceGrid.append(card);
    });
    section.append(choiceGrid);
  }

  if (qualityRates.length) {
    const rates = document.createElement("div");
    rates.className = "catalog-quality-rate-grid";
    qualityRates.forEach((rate) => {
      const row = document.createElement("div");
      row.className = `catalog-quality-rate catalog-quality-rate--${qualityClassName(rate?.quality)}`;
      const label = document.createElement("strong");
      if (rate?.quality) setTranslatedText(label, itemlogQualityName(rate.quality));
      else label.textContent = "Unknown quality";
      const chance = document.createElement("span");
      chance.textContent = `${formatNumber(Number(rate?.chance_percent) || 0)}%`;
      row.append(label, chance);
      rates.append(row);
    });
    section.append(rates);
  }
  return section;
}

function renderItemLogShopListings(shopListings, uids) {
  const listings = Array.isArray(shopListings) ? shopListings.filter(Boolean) : [];
  if (!listings.length) return null;
  const section = createCatalogSection("Shop listings");
  const list = document.createElement("div");
  list.className = "catalog-shop-grid";
  listings.forEach((listing) => {
    const card = document.createElement("article");
    card.className = "catalog-shop-card";
    const heading = document.createElement("strong");
    if (listing?.shop) setTranslatedText(heading, window.AniilogsItemSources.shopName(listing.shop, window.AniipediaI18n, uids));
    else heading.textContent = "Item Shop";
    const output = document.createElement("p");
    const quantity = Math.max(1, Number(listing?.item_quantity) || 1);
    output.textContent = `Receives ${quantity.toLocaleString(window.AniipediaI18n?.intlLocale)} item${quantity === 1 ? "" : "s"}`;
    const costs = document.createElement("div");
    costs.className = "catalog-item-reference-grid catalog-item-reference-grid--costs";
    (listing?.costs || []).filter(Boolean).forEach((cost) => costs.append(renderItemlogReference(cost)));
    card.append(heading, output, costs);
    if (Number(listing?.purchase_limit) > 0) {
      const limit = document.createElement("small");
      const text = window.AniilogsItemUses.limitText(Number(listing.purchase_limit), listing.limit_period, window.AniipediaI18n);
      if (text) setTranslatedText(limit, text);
      else limit.textContent = `Configured purchase limit: ${formatNumber(Number(listing.purchase_limit))}`;
      card.append(limit);
    }
    if (listing?.condition?.text) {
      const needed = document.createElement("small");
      const { uid, text } = listing.condition;
      setTranslatedText(needed, window.AniipediaI18n.format("Unlock: {condition}", {
        condition: window.AniilogsItemSources.sentence(window.AniipediaI18n.translateUid(uid, text), text).replace(/[.。]$/u, ""),
      }));
      card.append(needed);
    }
    list.append(card);
  });
  section.append(list);
  return section;
}

function renderRecipeCard(recipe) {
  const card = document.createElement("article");
  card.className = "catalog-recipe-card";
  const heading = document.createElement("strong");
  heading.textContent = recipe?.kind || "Recipe";
  const output = document.createElement("div");
  output.className = "catalog-recipe-output";
  const outputLabel = document.createElement("span");
  outputLabel.textContent = "Produces";
  output.append(outputLabel, renderItemlogReference(recipe?.output || {}));
  const ingredients = document.createElement("div");
  ingredients.className = "catalog-recipe-ingredients";
  const ingredientLabel = document.createElement("span");
  ingredientLabel.textContent = "Requires";
  ingredients.append(ingredientLabel);
  (recipe?.ingredients || []).filter(Boolean).forEach((item) => ingredients.append(renderItemlogReference(item)));
  card.append(heading, output, ingredients);
  const metadata = [];
  if (Number(recipe?.seconds) > 0) metadata.push(formatRespawnDuration(recipe.seconds));
  if (recipe?.high_speed) metadata.push("High-speed formula");
  if (metadata.length) {
    const note = document.createElement("small");
    note.textContent = metadata.join(" · ");
    card.append(note);
  }
  return card;
}

function renderItemLogCrafting(craftedFrom, usedIn) {
  const recipes = Array.isArray(craftedFrom) ? craftedFrom.filter(Boolean) : [];
  const uses = Array.isArray(usedIn) ? usedIn.filter(Boolean) : [];
  if (!recipes.length && !uses.length) return null;
  const section = createCatalogSection("Crafting & production");
  if (recipes.length) {
    const grid = document.createElement("div");
    grid.className = "catalog-recipe-grid";
    recipes.forEach((recipe) => grid.append(renderRecipeCard(recipe)));
    section.append(grid);
  }
  if (uses.length) {
    const details = document.createElement("details");
    details.className = "catalog-used-in";
    const summary = document.createElement("summary");
    summary.textContent = `Used in ${formatNumber(uses.length)} recipe${uses.length === 1 ? "" : "s"}`;
    const list = document.createElement("div");
    list.className = "catalog-used-in-grid";
    uses.forEach((use) => {
      const row = document.createElement("article");
      row.className = "catalog-used-in-row";
      const kind = document.createElement("strong");
      kind.textContent = use?.kind || "Recipe";
      row.append(kind, renderItemlogReference({
        item_id: use?.item_id,
        name: use?.name,
        amount: use?.output_amount || 1,
      }));
      const cost = document.createElement("small");
      const i18n = window.AniipediaI18n;
      setTranslatedText(cost, [
        i18n.format("Uses {n} of this item", { n: formatNumber(Number(use?.amount) || 1) }),
        Number(use?.seconds) > 0 && formatRespawnDuration(use.seconds),
        use?.high_speed && i18n.translate("High-speed formula"),
      ].filter(Boolean).join(" · "));
      row.append(cost);
      list.append(row);
    });
    details.append(summary, list);
    section.append(details);
  }
  return section;
}

// What an item buys: the shop listings of the other items that cost it, worked out once for each item file.
let itemlogBuys = { data: null, byCost: new Map() };
function itemlogBoughtWith(itemId) {
  if (itemlogBuys.data !== state.itemlogData) {
    const byCost = new Map();
    (state.itemlogData?.entries || []).forEach((entry) => (entry.shop_listings || []).forEach((listing) => (listing?.costs || []).forEach((cost) => {
      const id = String(cost?.item_id || "");
      if (!id || !(Number(cost.amount) > 0)) return;
      if (!byCost.has(id)) byCost.set(id, []);
      byCost.get(id).push({ entry, listing, amount: Number(cost.amount) });
    })));
    itemlogBuys = { data: state.itemlogData, byCost };
  }
  return itemlogBuys.byCost.get(String(itemId)) || [];
}

// A text that is already in the reader's language. The page translates whatever English it finds, and would do that to
// this one again: "Preço: 800 deste item" became "Item Preço: 800 deste".
function setTranslatedText(element, text) {
  element.textContent = text;
  element.setAttribute("data-i18n-skip", "");
}

// The same as a piece of its own, where the element around it has a title or a badge the page still has to translate.
function translatedSpan(text) {
  const span = document.createElement("span");
  setTranslatedText(span, text);
  return span;
}

const ITEMLOG_BUYS_SHOWN = 60;

function renderItemLogBuys(entry) {
  const buys = itemlogBoughtWith(entry.item_id);
  if (!buys.length) return null;
  const i18n = window.AniipediaI18n;
  const section = createCatalogSection("What it buys");
  const details = document.createElement("details");
  details.className = "catalog-used-in";
  const summary = document.createElement("summary");
  setTranslatedText(summary, i18n.format("Shop offers: {count}", { count: formatNumber(buys.length) }));
  details.append(summary);
  // Home Coins buy over a thousand things: the rows are made when the list is opened, and only the first ones.
  const fill = () => {
    if (details.childElementCount > 1) return;
    const list = document.createElement("div");
    list.className = "catalog-used-in-grid";
    buys.slice(0, ITEMLOG_BUYS_SHOWN).forEach(({ entry: bought, listing, amount }) => {
      const row = document.createElement("article");
      row.className = "catalog-used-in-row";
      const shop = document.createElement("strong");
      const uids = bought.obtain_methods?.find((method) => method?.label === "Shop")?.name_uids;
      if (listing.shop) setTranslatedText(shop, window.AniilogsItemSources.shopName(listing.shop, i18n, uids));
      else shop.textContent = "Item Shop";
      const cost = document.createElement("small");
      setTranslatedText(cost, i18n.format("Price: {count} of this item", { count: formatNumber(amount) }));
      row.append(shop, renderItemlogReference({ item_id: bought.item_id, name: bought.name, amount: Number(listing.item_quantity) || 1 }), cost);
      list.append(row);
    });
    details.append(list);
    if (buys.length > ITEMLOG_BUYS_SHOWN) {
      const more = document.createElement("p");
      more.className = "catalog-description";
      setTranslatedText(more, i18n.format("…and {count} more", { count: formatNumber(buys.length - ITEMLOG_BUYS_SHOWN) }));
      details.append(more);
    }
  };
  details.addEventListener("toggle", fill);
  if (buys.length <= 12) {
    details.open = true;
    fill();
  }
  section.append(details);
  return section;
}

function renderItemLogProgressionUses(progressionUses) {
  const uses = Array.isArray(progressionUses) ? progressionUses.filter(Boolean) : [];
  if (!uses.length) return null;
  const i18n = window.AniipediaI18n;
  const section = createCatalogSection("Progression uses");
  const grid = document.createElement("div");
  grid.className = "catalog-progression-use-grid";
  uses.forEach((use) => {
    const card = document.createElement("article");
    card.className = "catalog-progression-use-card";
    const heading = document.createElement("strong");
    if (use?.role === "Star Up") setTranslatedText(heading, i18n.translateUid("1115907054", "Star Up"));
    else heading.textContent = use?.role || "Aniimo progression";
    const names = Array.isArray(use?.aniimo_names) ? use.aniimo_names.filter(Boolean) : [];
    const count = Number(use?.aniimo_count) || names.length;
    const summary = document.createElement("span");
    if (use?.element) {
      setTranslatedText(summary, i18n.format("Every {element} Aniimo ({count} forms)", { element: i18n.translateUid(use.element_uid, use.element), count: formatNumber(count) }));
    } else summary.textContent = `${formatNumber(count)} Aniimo`;
    card.append(heading, summary);
    // what each step asks for: "Level 60 → 61: 5x", "Stage 2: 2x"
    (Array.isArray(use?.steps) ? use.steps : []).forEach((step) => {
      const line = document.createElement("p");
      setTranslatedText(line, step.stage
        ? i18n.format("Stage {stage}: {count}x", { stage: step.stage, count: formatNumber(step.amount) })
        : i18n.format("Level {from} → {to}: {count}x", { from: step.from_level, to: step.to_level, count: formatNumber(step.amount) }));
      card.append(line);
    });
    if (names.length) {
      const details = document.createElement("details");
      const detailsSummary = document.createElement("summary");
      detailsSummary.textContent = "Show Aniimo";
      const list = document.createElement("p");
      // "Bolty (Beach Form) → Hoptail (Beach Form)": each Aniimo by itself
      setTranslatedText(list, names.map((name) => name.split(" → ").map((form) => window.AniipediaI18n.translate(form)).join(" → ")).join(", "));
      details.append(detailsSummary, list);
      card.append(details);
    }
    grid.append(card);
  });
  section.append(grid);
  return section;
}

// Where items are found (itemlog-places.js draws it). Loaded once, beside the Item-log; without the file, or for an item
// it doesn't hold, the entry's own map targets are shown as before.
function itemPlacesData() {
  if (state.itemPlaces === undefined) {
    state.itemPlaces = null;
    void fetch(ITEM_PLACES_URL)
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null)
      .then((data) => {
        if (!window.AniilogsItemPlaces.valid(data)) return;
        state.itemPlaces = data;
        if (state.sidebarView === "itemlog") renderCatalogPreview();
      });
  }
  return state.itemPlaces;
}

// The site keeps some maps back (mapIsListed: Egg Heist): a button there would do nothing. Before the maps are loaded
// every place counts as reachable.
function mapCanBeOpened(mapId) {
  return !state.data?.mapsById || state.data.mapsById.has(mapId);
}

function renderItemLogPlaces(entry) {
  const data = itemPlacesData();
  const section = data && window.AniilogsItemPlaces.render({
    itemId: entry.item_id,
    data,
    i18n: window.AniipediaI18n,
    icon: makeIcon,
    collected: (id) => state.completed.has(id),
    ownIcon: entry.icon,
    canLocate: mapCanBeOpened,
    onLocate: locateItemPlaces,
    onLocateTarget: (target) => locateItemlogEntry({ map_targets: [target] }),
  });
  return section || renderItemLogMapTargets(entry);
}

// All of an item's places in one world, for the button beside its name: the open map's, else the first world's.
function itemPlacesWorld(entry) {
  const data = itemPlacesData();
  const rows = (data && window.AniilogsItemPlaces.rowsFor(data, entry.item_id) || []).filter((row) => row.areas || row.spots);
  if (!rows.length) return null;
  const mapId = rows.some((row) => row.map === state.activeMapId) ? state.activeMapId : rows[0].map;
  const mine = rows.filter((row) => row.map === mapId);
  return {
    mapId,
    pins: mine.flatMap((row) => window.AniilogsItemPlaces.pinKeys(data, row)),
    spots: mine.flatMap((row) => window.AniilogsItemPlaces.spotsOf(data, row)),
  };
}

// Shows exactly these pins ("item_id@coordinate_key") and spots ({ x, y, normalized, label }) on their map, everything else off.
function locateItemPlaces({ mapId, pins, spots = [] }) {
  if (!state.data?.mapsById.has(mapId) || !(pins.length + spots.length)) return;
  if (!pins.length && spots.length === 1) {
    locateMapPoint({ map_id: mapId, ...spots[0] });
    return;
  }
  state.pendingItemlogLocate = { places: { mapId, pins: new Set(pins), spots } };
  setSidebarView("map");
  if (mapId !== state.activeMapId) switchMap(mapId);
  if (datasetForMap(mapId)) applyPendingItemlogLocate(true);
}

function applyItemPlacesLocate({ mapId, pins, spots = [] }) {
  if (mapId !== state.activeMapId) return false;
  const chosen = activeMapItems().map((item) => ({
    item,
    entries: activeMapSpawnEntries(item.item_id).filter(({ spawn }) => pins.has(`${spawn.item_id}@${spawn.coordinate_key}`)),
  })).filter(({ entries }) => entries.length);
  state.pendingItemlogLocate = null;
  if (!chosen.length && !spots.length) {
    clearSelectionDetails("These places are not on the map right now.");
    return false;
  }
  activeMapItems().forEach((item) => setItemSelection(item.item_id, false));
  chosen.forEach(({ item, entries }) => setSpawnEntriesSelection(item.item_id, entries, true));
  if (chosen.length) state.activeLayer = chosen.reduce((most, one) => (one.entries.length > most.entries.length ? one : most)).item.layer_id || "items";
  state.search = [];
  els.searchInput.value = "";
  renderItems();
  refreshVisibility();
  const entries = chosen.flatMap((one) => one.entries);
  showLocatedPoints(spots);
  if (entries.length === 1 && !spots.length) {
    state.locatedSpawnIndex = entries[0].index;
    selectSpawn(entries[0].index);
    focusSpawn(entries[0].spawn);
  } else {
    dismissSelection();
    fitMapToSpawns([...entries.map(({ spawn }) => spawn), ...spots]);
  }
  return true;
}

function renderItemLogMapTargets(entry) {
  const targets = Array.isArray(entry.map_targets) ? entry.map_targets.filter((target) => target?.map_id) : [];
  if (!targets.length) return null;
  const section = createCatalogSection("Where to find it");
  const list = document.createElement("div");
  list.className = "catalog-obtain-list";
  targets.forEach((target) => {
    const row = document.createElement("div");
    row.className = "catalog-obtain-row";
    const label = document.createElement("strong");
    label.textContent = target.label || entry.name;
    const detail = document.createElement("p");
    const count = Number(target.location_count) || 0;
    detail.textContent = [
      target.map_label || target.map_id,
      count ? `${formatNumber(count)} location${count === 1 ? "" : "s"}` : "",
    ].filter(Boolean).join(" · ");
    const locate = document.createElement("button");
    locate.type = "button";
    locate.className = "catalog-locate-button";
    locate.textContent = "Locate on Map";
    locate.addEventListener("click", () => locateItemlogEntry(entry, target));
    row.append(label, detail);
    if (mapCanBeOpened(target.map_id)) row.append(locate);
    appendSourceProof(row, target.chain);
    list.append(row);
  });
  section.append(list);
  return section;
}

function renderItemLogVariants(entry) {
  const key = String(entry.name || "").trim().toLocaleLowerCase("en");
  const siblings = allCatalogEntriesForView("itemlog").filter((candidate) => (
    candidate.id !== entry.id && String(candidate.name || "").trim().toLocaleLowerCase("en") === key
  )).sort(compareItemlogVariants);
  if (!siblings.length) return null;
  const section = createCatalogSection("Same-name variants");
  const facts = (Array.isArray(entry.variant_facts) ? entry.variant_facts : [])
    .map((fact) => window.AniilogsItemSources.factText(fact, window.AniipediaI18n, entry));
  if (facts.length) {
    const note = document.createElement("p");
    note.className = "catalog-description";
    setTranslatedText(note, window.AniipediaI18n.format("This one · {value}", { value: facts.join(" · ") }));
    section.append(note);
  }
  const list = document.createElement("div");
  list.className = "catalog-obtain-list";
  siblings.forEach((sibling) => {
    const row = document.createElement("div");
    row.className = "catalog-obtain-row";
    const open = document.createElement("button");
    open.type = "button";
    open.className = "catalog-item-reference is-linked";
    open.append(translatedSpan(window.AniilogsItemSources.variantLabel(sibling, window.AniipediaI18n) || `#${sibling.item_id}`));
    open.title = `Open ${sibling.name} #${sibling.item_id} in the Item-log`;
    open.addEventListener("click", () => openItemlogReference(sibling.item_id));
    row.append(open);
    (Array.isArray(sibling.variant_facts) ? sibling.variant_facts : []).forEach((fact) => {
      const detail = document.createElement("p");
      setTranslatedText(detail, window.AniilogsItemSources.factText(fact, window.AniipediaI18n, sibling));
      row.append(detail);
    });
    list.append(row);
  });
  section.append(list);
  return section;
}

function renderItemLogClientReferences(entry) {
  const sources = Array.isArray(entry.source_references) ? entry.source_references : [];
  const unlocks = Array.isArray(entry.unlock_references) ? entry.unlock_references : [];
  // Developer Mode overlay entries say why they are not public (their availability note).
  const showDeveloperRow = Boolean(DEVELOPER_AVAILABILITY[entry.availability]);
  const developerNotes = (Array.isArray(entry.developer_notes) ? entry.developer_notes : [])
    .filter((note) => DEVELOPER_AVAILABILITY[note?.availability] && note.label && note.value);
  // "How to obtain" already answers the question when the client has no direct reference.
  if (!sources.length && !unlocks.length && !showDeveloperRow && !developerNotes.length && itemlogObtainMethods(entry).length) return null;
  const section = createCatalogSection("Client references");
  const note = document.createElement("p");
  note.className = "catalog-description";
  note.textContent = sources.length || unlocks.length
    ? "References in the current client files; a listed route does not confirm that it is currently obtainable."
    : "No direct source or unlock reference was found in the inspected client tables. This does not prove the item is unobtainable.";
  section.append(note);
  const list = document.createElement("div");
  list.className = "catalog-requirements-list";
  if (showDeveloperRow) {
    const row = document.createElement("div");
    row.className = "catalog-requirement-row";
    const label = document.createElement("strong");
    label.textContent = `${DEVELOPER_AVAILABILITY[entry.availability]} item`;
    const detail = document.createElement("p");
    detail.textContent = entry.availability_note || entry.client_visibility?.evidence || "";
    row.append(label, detail);
    list.append(row);
  }
  // Developer Mode overlay patches, e.g. the game's own placeholder description.
  for (const note of developerNotes) {
    const row = document.createElement("div");
    row.className = "catalog-requirement-row";
    const label = document.createElement("strong");
    label.textContent = note.label;
    const badge = developerAvailabilityBadge(note.availability, note.availability_note);
    if (badge) label.append(" ", badge);
    const detail = document.createElement("p");
    detail.textContent = note.value;
    row.append(label, detail);
    list.append(row);
  }
  for (const source of sources) {
    const row = document.createElement("div");
    row.className = "catalog-requirement-row";
    const label = document.createElement("strong");
    const referenceKind = source.source_table === "item_shop_data" ? "shop" : "source";
    if (source.label_uid) label.append(translatedSpan(window.AniipediaI18n.translateUid(source.label_uid, source.label)));
    else label.textContent = source.label || "Source";
    label.title = `${referenceKind} #${source.source_id}`;
    row.append(label);
    // What the in-game link opens (screen, guide page, shop, place), when it adds to the label.
    if (source.target && source.target !== source.label) {
      const target = document.createElement("p");
      setTranslatedText(target, source.target_uid
        ? window.AniipediaI18n.translateUid(source.target_uid, source.target)
        : window.AniilogsItemSources.path(source.target, window.AniipediaI18n));
      row.append(target);
    }
    if (source.hint) {
      const hint = document.createElement("p");
      appendGameRichText(hint, source.hint_uid ? window.AniipediaI18n.translateUid(source.hint_uid, source.hint) : source.hint);
      if (source.hint_uid) hint.setAttribute("data-i18n-skip", "");
      row.append(hint);
    }
    if (source.map_target?.map_id) {
      const locate = document.createElement("button");
      locate.type = "button";
      locate.className = "catalog-locate-button";
      locate.textContent = "Locate on Map";
      locate.addEventListener("click", () => locateItemlogEntry({ map_targets: [source.map_target] }));
      row.append(locate);
    }
    appendSourceProof(row, source.chain);
    list.append(row);
  }
  for (const unlock of unlocks) {
    const row = document.createElement("div");
    row.className = "catalog-requirement-row";
    const label = document.createElement("strong");
    if (unlock.text_uids?.length) setTranslatedText(label, `${window.AniipediaI18n.translate("Unlock")} · ${itemlogUnlockText(unlock)}`);
    else label.textContent = `Unlock · ${unlock.label || unlock.detail}`;
    row.append(label);
    if (unlock.source_id) appendSourceProof(row, [`${unlock.source_table} #${unlock.source_id}`]);
    list.append(row);
  }
  if (list.childElementCount) section.append(list);
  return section;
}

// Where a recipe is made and what unlocks it, "Simmering Pot (Level 6) · Reach RV Level 18": sentences of the game's own.
function itemlogUnlockText(unlock) {
  const english = String(unlock.text || unlock.label || "").split(" · ");
  return unlock.text_uids.map((uid, index) => window.AniipediaI18n.translateUid(uid, english[index]).replace(/[.。]$/u, "")).join(" · ");
}

function renderRvProgression(details) {
  if (!details || typeof details !== "object") return null;
  const unlock = details.unlock_requirement;
  const productionUnlocks = Array.isArray(details.production_unlocks) ? details.production_unlocks : [];
  const component = details.component;
  if (!unlock && !productionUnlocks.length && !component) return null;

  const section = createCatalogSection("RV progression");
  section.classList.add("catalog-rv-section");
  const summary = document.createElement("dl");
  summary.className = "catalog-facts catalog-rv-summary";
  if (unlock?.text) appendCatalogFact(summary, "Item unlock", unlock.text);
  if (component?.available_at_rv_level) {
    appendCatalogFact(summary, "Component available", `RV Level ${component.available_at_rv_level}`);
  }
  if (component?.floor) appendCatalogFact(summary, "RV floor", formatNumber(component.floor));
  if (summary.childElementCount) section.append(summary);

  if (productionUnlocks.length) {
    const production = document.createElement("div");
    production.className = "catalog-rv-unlocks";
    const title = document.createElement("strong");
    title.textContent = "Production unlocks";
    production.append(title);
    productionUnlocks.forEach((entry) => {
      const card = document.createElement("article");
      card.className = "catalog-rv-production-card";
      const row = document.createElement("strong");
      if (entry?.text_uids?.length) setTranslatedText(row, itemlogUnlockText(entry));
      else row.textContent = entry?.text || "Configured production unlock";
      card.append(row);
      if (entry?.note) {
        const needed = document.createElement("small");
        needed.textContent = "Recipe note needed";
        card.append(needed, renderItemlogReference(entry.note));
      }
      const productionFacts = document.createElement("small");
      const productionFactParts = [];
      if (Number(entry?.output_amount) > 0) {
        productionFactParts.push(`Output ${formatNumber(entry.output_amount)}`);
      }
      if (Number(entry?.workload) > 0) {
        productionFactParts.push(`Workload ${formatNumber(entry.workload)}`);
      }
      if (productionFactParts.length) {
        productionFacts.textContent = productionFactParts.join(" · ");
        card.append(productionFacts);
      }
      const ingredients = Array.isArray(entry?.ingredients) ? entry.ingredients.filter(Boolean) : [];
      if (ingredients.length) {
        const label = document.createElement("small");
        label.textContent = "Required materials";
        const list = document.createElement("div");
        list.className = "catalog-item-reference-grid catalog-rv-production-costs";
        ingredients.forEach((ingredient) => list.append(renderItemlogReference(ingredient)));
        card.append(label, list);
      }
      production.append(card);
    });
    section.append(production);
  }

  const upgrades = Array.isArray(component?.upgrades) ? component.upgrades : [];
  if (upgrades.length) {
    const detailsElement = document.createElement("details");
    detailsElement.className = "catalog-rv-upgrades";
    detailsElement.open = true;
    const detailsSummary = document.createElement("summary");
    detailsSummary.textContent = `${component.name || "RV component"} upgrade levels (${upgrades.length})`;
    const grid = document.createElement("div");
    grid.className = "catalog-rv-upgrade-grid";
    upgrades.forEach((upgrade) => {
      const card = document.createElement("article");
      card.className = "catalog-rv-upgrade-card";
      const header = document.createElement("header");
      const level = document.createElement("strong");
      level.textContent = `Level ${formatNumber(upgrade?.level || 0)}`;
      header.append(level);
      const rvRequirement = (upgrade?.requirements || []).find((value) => /RV\s+(?:Lv\.?|Level|level)/u.test(value));
      if (rvRequirement) {
        const badge = document.createElement("span");
        badge.textContent = rvRequirement.replace(/\.$/u, "").replace("RV level", "RV Level");
        header.append(badge);
      }
      card.append(header);
      if (upgrade?.description) {
        const description = document.createElement("p");
        appendGameRichText(description, upgrade.description);
        card.append(description);
      }
      if (upgrade?.effect) {
        const effect = document.createElement("p");
        effect.className = "catalog-rv-upgrade-effect";
        appendGameRichText(effect, upgrade.effect_uid ? window.AniipediaI18n.translateUid(upgrade.effect_uid, upgrade.effect) : upgrade.effect);
        if (upgrade.effect_uid) effect.setAttribute("data-i18n-skip", "");
        card.append(effect);
      }
      const remainingRequirements = (upgrade?.requirements || []).filter((value) => value !== rvRequirement);
      if (remainingRequirements.length) {
        const requirements = document.createElement("small");
        requirements.textContent = remainingRequirements.join(" · ");
        card.append(requirements);
      }
      const costs = Array.isArray(upgrade?.costs) ? upgrade.costs.filter(Boolean) : [];
      if (costs.length) {
        const costList = document.createElement("div");
        costList.className = "catalog-item-reference-grid catalog-rv-upgrade-costs";
        costs.forEach((cost) => costList.append(renderItemlogReference(cost)));
        card.append(costList);
      }
      grid.append(card);
    });
    detailsElement.append(detailsSummary, grid);
    section.append(detailsElement);
  }
  return section;
}

function renderHeldItemDetails(details) {
  if (!details || typeof details !== "object") return null;
  const attributes = Array.isArray(details.base_attributes) ? details.base_attributes : [];
  const coreEffects = Array.isArray(details.core_effects) ? details.core_effects : [];
  const advancedEffects = Array.isArray(details.advanced_effects) ? details.advanced_effects : [];
  if (!attributes.length && !coreEffects.length && !advancedEffects.length) return null;

  const section = createCatalogSection("Held Item stats & effects");
  section.classList.add("catalog-held-item-section");
  if (attributes.length) {
    const facts = document.createElement("dl");
    facts.className = "catalog-facts catalog-held-item-attributes";
    attributes.forEach((attribute) => appendCatalogFact(
      facts,
      "Base attribute",
      `${attribute?.name ? window.AniipediaI18n.translateUid(attribute.name_uid, attribute.name) : "Attribute"} +${attribute?.display_value || formatNumber(attribute?.amount || 0)}`,
      Boolean(attribute?.name),
    ));
    section.append(facts);
  }
  if (details.enhancement?.maximum_level) {
    const progression = document.createElement("dl");
    progression.className = "catalog-facts catalog-held-item-enhancement";
    appendCatalogFact(progression, "Maximum enhancement", `Level ${formatNumber(details.enhancement.maximum_level)}`);
    appendCatalogFact(progression, "Base attributes at maximum", `+${details.enhancement.display_bonus}`);
    section.append(progression);
  }

  const effects = document.createElement("div");
  effects.className = "catalog-held-item-effects";
  coreEffects.forEach((effect) => {
    const card = document.createElement("article");
    card.className = "catalog-held-item-effect-card";
    const title = document.createElement("strong");
    title.textContent = "Core effect";
    const description = document.createElement("p");
    appendGameRichText(description, effect?.description || "");
    card.append(title, description);
    effects.append(card);
  });
  advancedEffects.forEach((tier) => {
    tier.effects.forEach((effect) => {
      const card = document.createElement("article");
      card.className = "catalog-held-item-effect-card catalog-held-item-effect-card--advanced";
      const header = document.createElement("header");
      const title = document.createElement("strong");
      title.textContent = `Advanced effect · Tier ${formatNumber(tier.tier)}`;
      header.append(title);
      // The game unlocks advanced effects by the held item's level (core_carry_data.energyEffects[n][3]; no energy
      // need since launch). Data before 8 Dec 2026 kept that level under the July name rune_energy_required.
      const unlockLevel = Number(tier.unlock_level ?? tier.rune_energy_required) || 0;
      if (unlockLevel) {
        const badge = document.createElement("span");
        const badgeLabel = document.createElement("span");
        badgeLabel.textContent = "Held item level";
        badge.append(badgeLabel, ` ${formatNumber(unlockLevel)}`);
        header.append(badge);
      }
      const description = document.createElement("p");
      appendGameRichText(description, effect?.description || "");
      card.append(header, description);
      effects.append(card);
    });
  });
  if (effects.childElementCount) section.append(effects);
  return section;
}

function visibleRvExpeditionSources(entry) {
  const sources = itemlogExpeditionSources(entry);
  if (state.itemlogFilters.source !== "rv-expedition") return sources;
  return sources.filter((source) => (
    (state.itemlogFilters.park === "all" || source?.park === state.itemlogFilters.park)
    && (state.itemlogFilters.tier === "all" || String(source?.duration_hours) === state.itemlogFilters.tier)
  ));
}

// The game has these words more than once ("camping" as what one does and as what is going on): the park's own.
const RV_EXPEDITION_MODE_UIDS = { Hiking: "1743633950", Adventure: "1779738144", Camping: "1891095129" };

function renderRvExpeditionSources(entry) {
  const sources = visibleRvExpeditionSources(entry);
  if (!sources.length) return null;

  const section = createCatalogSection("RV Park expeditions");
  const list = document.createElement("div");
  list.className = "catalog-expedition-list";
  sources.forEach((source) => {
    const row = document.createElement("div");
    row.className = "catalog-expedition-row";

    const park = document.createElement("strong");
    park.textContent = source.park;
    const trip = document.createElement("span");
    trip.className = "catalog-expedition-trip";
    setTranslatedText(trip, `${source.duration_hours}h ${window.AniipediaI18n.translateUid(RV_EXPEDITION_MODE_UIDS[source.mode], source.mode)}`);
    const kind = document.createElement("span");
    kind.className = "catalog-expedition-kind";
    kind.textContent = source.reward_component || source.reward_kind;
    const confidenceLabels = {
      "client-confirmed": "Client data",
      "in-game-observed": "Observed in game",
      "tier-rule-inferred": "Tier-rule inference",
    };
    const confidenceLabel = confidenceLabels[source.confidence];
    if (confidenceLabel) {
      const confidence = document.createElement("small");
      confidence.className = `catalog-expedition-confidence is-${source.confidence}`;
      confidence.textContent = confidenceLabel;
      kind.append(confidence);
    }
    const quantity = document.createElement("span");
    quantity.className = "catalog-expedition-quantity";
    quantity.textContent = Number.isFinite(Number(source.quantity_min))
      && Number.isFinite(Number(source.quantity_max))
      ? `x${formatNumber(source.quantity_min)}–${formatNumber(source.quantity_max)}`
      : "Possible reward";
    row.append(park, trip, kind, quantity);
    if (Array.isArray(source.chain) && source.chain.length) row.title = `Game-file proof: ${source.chain.join("; ")}`;
    list.append(row);
  });
  section.append(list);
  return section;
}

function appendCarriedEffectRow(list, label, effects, unlockLevel = 0) {
  const values = Array.isArray(effects) ? effects.filter(Boolean) : [];
  if (!values.length) return false;

  const row = document.createElement("div");
  row.className = "catalog-carried-effect";
  const heading = document.createElement("div");
  heading.className = "catalog-carried-effect-heading";
  const title = document.createElement("strong");
  title.textContent = label;
  heading.append(title);
  if (unlockLevel) {
    const unlock = document.createElement("span");
    unlock.textContent = `Enhance +${unlockLevel}`;
    heading.append(unlock);
  }
  row.append(heading);
  const text = document.createElement("p");
  text.textContent = values.join(" ");
  row.append(text);
  list.append(row);
  return true;
}

function renderCarriedItemEffects(carriedEffects) {
  if (!carriedEffects) return null;
  const section = createCatalogSection("Carried item effects");
  const list = document.createElement("div");
  list.className = "catalog-carried-effects";
  appendCarriedEffectRow(list, "Base attributes", carriedEffects.base_attributes);
  appendCarriedEffectRow(list, "Core effect", carriedEffects.core_effects);
  const advancedEffects = Array.isArray(carriedEffects.advanced_effects) ? carriedEffects.advanced_effects : [];
  advancedEffects.forEach((advanced, effectIndex) => {
    appendCarriedEffectRow(
      list,
      `Advanced effect ${effectIndex === 0 ? "I" : "II"}`,
      advanced?.effects,
      Number(advanced?.unlock_level) || 0,
    );
  });
  if (!list.childElementCount) return null;
  section.append(list);
  return section;
}

function makeRuneShapeMark(shape, extraClass = "") {
  const mark = document.createElement("span");
  const shapeId = String(shape?.id || "unknown");
  mark.className = `catalog-rune-shape catalog-rune-shape--${shapeId}${extraClass ? ` ${extraClass}` : ""}`;
  mark.setAttribute("aria-hidden", "true");
  return mark;
}

function runeCountLabel(count) {
  const minimum = Number(count?.minimum) || 0;
  const maximum = Number(count?.maximum) || 0;
  return minimum === maximum ? String(minimum) : `${minimum}–${maximum}`;
}

function appendRuneRollPool(container, shape, title = "Possible secondary rolls") {
  if (!shape || !Array.isArray(shape.secondary_rolls) || !shape.secondary_rolls.length) return;
  const card = document.createElement("article");
  card.className = `catalog-rune-pool catalog-rune-pool--${shape.id}`;
  const heading = document.createElement("header");
  const identity = document.createElement("div");
  identity.className = "catalog-rune-pool-identity";
  identity.append(makeRuneShapeMark(shape));
  const headingCopy = document.createElement("div");
  const name = document.createElement("strong");
  name.textContent = `${shape.label} · ${shape.role}`;
  const main = document.createElement("small");
  const mainStats = (shape.main_stats || []).filter(Boolean);
  main.textContent = mainStats.length ? `Main: ${mainStats.join(" / ")}` : "";
  headingCopy.append(name);
  if (main.textContent) headingCopy.append(main);
  identity.append(headingCopy);
  const label = document.createElement("span");
  label.textContent = title;
  heading.append(identity, label);

  const rolls = document.createElement("div");
  rolls.className = "catalog-rune-rolls";
  shape.secondary_rolls.forEach((roll) => {
    const chip = document.createElement("span");
    const rollClass = roll.roll_class === "rare" ? "rare" : "standard";
    chip.classList.add(`is-${rollClass}`);
    const availableNames = Array.isArray(roll.available_on?.rune_names)
      ? roll.available_on.rune_names.filter(Boolean)
      : [];
    const titleParts = [roll.description || ""];
    if (availableNames.length) titleParts.push(`Available on: ${availableNames.join(", ")}`);
    if (titleParts.some(Boolean)) chip.title = titleParts.filter(Boolean).join("\n");
    if (rollClass === "rare") {
      const rarity = document.createElement("small");
      rarity.className = "catalog-rune-roll-rarity";
      rarity.textContent = "Rare";
      chip.append(rarity);
    }
    const rollName = document.createElement("strong");
    rollName.textContent = roll.label;
    const range = document.createElement("span");
    range.textContent = roll.range_label;
    chip.append(rollName, range);
    if (availableNames.length) {
      const availability = document.createElement("small");
      availability.className = "catalog-rune-roll-availability";
      const runeCount = Number(roll.available_on?.rune_count) || availableNames.length;
      availability.textContent = `${formatNumber(runeCount)} Rune${runeCount === 1 ? "" : "s"}`;
      chip.append(availability);
    }
    rolls.append(chip);
  });
  card.append(heading, rolls);
  container.append(card);
}

function renderCarriedItemRuneLayout(layout, runeReference) {
  if (!layout || !Array.isArray(layout.slots) || !layout.slots.length) return null;
  const section = createCatalogSection("Rune slots");
  section.classList.add("catalog-rune-section");
  // Beta archive: the July playtest's slots, and the Rune Energy its advanced effects needed then.
  const betaNote = document.createElement("div");
  betaNote.className = "catalog-beta-note";
  betaNote.append(makeBetaItemBadge());
  const julyEnergy = Array.isArray(layout.advanced_effect_energy)
    ? layout.advanced_effect_energy.filter((tier) => Number(tier?.rune_energy_required) > 0)
    : [];
  if (julyEnergy.length) {
    const energyFacts = document.createElement("dl");
    energyFacts.className = "catalog-facts";
    julyEnergy.forEach((tier) => appendCatalogFact(
      energyFacts,
      `Advanced effect · Tier ${formatNumber(tier.tier)}`,
      `${formatNumber(tier.rune_energy_required)} Rune Energy`,
    ));
    betaNote.append(energyFacts);
  }
  section.append(betaNote);

  const intro = document.createElement("div");
  intro.className = "catalog-rune-layout-intro";
  const summary = document.createElement("strong");
  summary.textContent = `${formatNumber(layout.available_socket_count || 0)} sockets at max +${formatNumber(layout.max_enhancement || 0)}`;
  const explanation = document.createElement("span");
  explanation.textContent = "Fixed slots are tied to this item. Any-shape slots roll separately on each copy.";
  intro.append(summary, explanation);

  const slots = document.createElement("div");
  slots.className = "catalog-rune-slots";
  layout.slots.forEach((slot) => {
    const card = document.createElement("article");
    card.className = `catalog-rune-slot is-${slot.kind || "unknown"}${slot.available_at_this_rarity ? "" : " is-unavailable"}`;
    const slotNumber = document.createElement("span");
    slotNumber.className = "catalog-rune-slot-number";
    slotNumber.textContent = `Slot ${slot.position}`;

    const marks = document.createElement("div");
    marks.className = "catalog-rune-slot-marks";
    const options = Array.isArray(slot.options) ? slot.options : [];
    options.forEach((shape) => marks.append(makeRuneShapeMark(shape, "is-small")));
    if (!marks.childElementCount) {
      const unavailableMark = document.createElement("span");
      unavailableMark.className = "catalog-rune-slot-lock";
      unavailableMark.textContent = "×";
      marks.append(unavailableMark);
    }

    const shapeLabel = document.createElement("strong");
    shapeLabel.textContent = slot.kind === "random"
      ? "Any shape"
      : (options[0]?.label || "Unavailable");
    const unlock = document.createElement("small");
    unlock.textContent = slot.available_at_this_rarity
      ? `Unlock +${slot.unlock_level}`
      : "Not available at this rarity";
    card.append(slotNumber, marks, shapeLabel, unlock);
    slots.append(card);
  });

  const countList = document.createElement("div");
  countList.className = "catalog-rune-counts";
  Object.values(layout.possible_shape_counts || {}).forEach((count) => {
    const chip = document.createElement("span");
    const shape = (runeReference?.shapes || []).find((candidate) => candidate?.label === count?.label);
    if (shape) chip.append(makeRuneShapeMark(shape, "is-tiny"));
    const label = document.createElement("span");
    label.textContent = `${count.label} ${runeCountLabel(count)}`;
    chip.append(label);
    countList.append(chip);
  });

  const details = document.createElement("details");
  details.className = "catalog-rune-reference";
  const detailsSummary = document.createElement("summary");
  detailsSummary.textContent = "Compatible Rune rolls";
  const poolGrid = document.createElement("div");
  poolGrid.className = "catalog-rune-pools";
  const usedShapeIds = new Set(
    layout.slots
      .filter((slot) => slot?.available_at_this_rarity)
      .flatMap((slot) => (slot.options || []).map((shape) => shape.id)),
  );
  (runeReference?.shapes || []).forEach((shape) => {
    if (usedShapeIds.has(shape.id)) appendRuneRollPool(poolGrid, shape);
  });
  const note = document.createElement("p");
  note.className = "catalog-rune-note";
  note.textContent = "This is the union of rolls available across compatible Runes. Values can differ by Rune type and tier; hover a roll for its Rune list, or open a Rune entry for its exact pool.";
  details.append(detailsSummary, poolGrid, note);

  section.append(intro, slots, countList, details);
  return section;
}

function renderRuneDetails(runeDetails, runeReference) {
  if (!runeDetails) return null;
  const section = createCatalogSection("Rune roll data");
  section.classList.add("catalog-rune-section");
  const facts = document.createElement("dl");
  facts.className = "catalog-facts catalog-rune-facts";
  appendCatalogFact(facts, "Shape", `${runeDetails.shape?.label || ""} · ${runeDetails.shape?.role || ""}`);
  appendCatalogFact(
    facts,
    "Main stat",
    (runeDetails.main_stats || []).map((stat) => `${stat.label} +${stat.value_label}`).join(", "),
  );
  appendCatalogFact(facts, "Rune Energy", formatNumber(runeDetails.energy || 0));
  appendCatalogFact(facts, "Secondary attributes", formatNumber(runeDetails.secondary_lines || 0));
  appendCatalogFact(facts, "Base CP", formatNumber(runeDetails.cp || 0));
  appendCatalogFact(facts, "Possible rolls", formatNumber((runeDetails.secondary_rolls || []).length));

  const poolGrid = document.createElement("div");
  poolGrid.className = "catalog-rune-pools";
  const shape = (runeReference?.shapes || []).find((candidate) => candidate?.id === runeDetails.shape?.id);
  const exactRolls = Array.isArray(runeDetails.secondary_rolls) ? runeDetails.secondary_rolls : [];
  if (shape && exactRolls.length) {
    appendRuneRollPool(
      poolGrid,
      { ...shape, main_stats: [], secondary_rolls: exactRolls },
      "Exact possible rolls",
    );
  }
  const note = document.createElement("p");
  note.className = "catalog-rune-note";
  note.textContent = runeDetails.roll_rule_summary
    ? `Configured range: ${runeDetails.roll_rule_summary}. The number of secondary lines is shown above.`
    : "Only rolls tied to this Rune are listed here; fixed rare lines are marked.";
  section.append(facts, poolGrid, note);
  return section;
}

function renderHoloBattleGizmoProgression(gizmo) {
  const stages = Array.isArray(gizmo?.stages) ? gizmo.stages : [];
  const alphaProgression = gizmo?.alpha_progression;
  if (stages.length < 2 && !alphaProgression) return null;

  const section = createCatalogSection("Holo-Battle progression");
  section.classList.add("catalog-gizmo-section");

  const intro = document.createElement("div");
  intro.className = "catalog-gizmo-intro";
  const classification = document.createElement("strong");
  const i18n = window.AniipediaI18n;
  setTranslatedText(classification, [gizmo?.series_name && i18n.translateUid(gizmo.series_uid, gizmo.series_name), i18n.translate(gizmo?.classification || "Core Gizmo")]
    .filter(Boolean)
    .join(" · "));
  const note = document.createElement("span");
  note.textContent = stages.length > 1
    ? "Duplicate pickups upgrade the active Gizmo one layer at a time."
    : "This Gizmo has one active layer.";
  intro.append(classification, note);

  const stageList = document.createElement("div");
  stageList.className = "catalog-gizmo-stages";
  stages.forEach((stage, index) => {
    const stageCard = document.createElement("article");
    stageCard.className = "catalog-gizmo-stage";
    if (index === stages.length - 1) stageCard.classList.add("is-final");

    const header = document.createElement("header");
    const layer = document.createElement("span");
    layer.className = "catalog-gizmo-layer";
    layer.textContent = String(index + 1);
    const title = document.createElement("h4");
    if (stage?.name_uid) setTranslatedText(title, i18n.translateUid(stage.name_uid, stage.name));
    else title.textContent = stage?.name || `Layer ${index + 1}`;
    header.append(layer, title);
    if (stage?.text) {
      // the game's own sentence in the reader's language, with this level's values
      const text = document.createElement("p");
      text.setAttribute("data-i18n-skip", "");
      appendGameRichText(text, window.AniilogsItemUses.filled(i18n.translateUid(stage.text_uid, stage.text), stage.values));
      stageCard.append(header, text);
      stageList.append(stageCard);
      return;
    }

    const effects = document.createElement("ul");
    (Array.isArray(stage?.effects) ? stage.effects : []).forEach((effect) => {
      if (!effect) return;
      const item = document.createElement("li");
      item.textContent = effect;
      effects.append(item);
    });
    stageCard.append(header, effects);
    stageList.append(stageCard);
  });

  section.append(intro, stageList);

  if (alphaProgression) {
    const alpha = document.createElement("section");
    alpha.className = "catalog-gizmo-alpha";

    const alphaHeader = document.createElement("header");
    const alphaTitle = document.createElement("h4");
    alphaTitle.textContent = "Series Rogue Skill";
    const alphaSubtitle = document.createElement("span");
    alphaSubtitle.textContent = `${gizmo?.series_name || "Series"} progression · ${alphaProgression.alpha_aniimo || "Alpha transformation"}`;
    alphaHeader.append(alphaTitle, alphaSubtitle);

    const levels = document.createElement("div");
    levels.className = "catalog-gizmo-alpha-levels";
    (Array.isArray(alphaProgression.levels) ? alphaProgression.levels : []).forEach((level) => {
      const card = document.createElement("article");
      card.className = "catalog-gizmo-alpha-level";
      const point = document.createElement("strong");
      point.textContent = `${formatNumber(level?.points || 0)} points`;
      const unlock = document.createElement("span");
      unlock.textContent = level?.unlock || "Series reward";
      card.append(point, unlock);
      levels.append(card);
    });

    const modifierHeader = document.createElement("div");
    modifierHeader.className = "catalog-gizmo-modifier-header";
    const modifierTitle = document.createElement("strong");
    modifierTitle.textContent = "Series modifier pool";
    const modifierNote = document.createElement("span");
    modifierNote.textContent = alphaProgression.modifier_order || "Modifier order may vary.";
    modifierHeader.append(modifierTitle, modifierNote);

    const modifiers = document.createElement("div");
    modifiers.className = "catalog-gizmo-modifiers";
    (Array.isArray(alphaProgression.modifiers) ? alphaProgression.modifiers : []).forEach((modifier) => {
      const card = document.createElement("article");
      card.className = "catalog-gizmo-modifier";
      const title = document.createElement("h5");
      title.textContent = modifier?.name || "Series modifier";
      const description = document.createElement("p");
      description.textContent = modifier?.description || "";
      card.append(title, description);
      modifiers.append(card);
    });

    alpha.append(alphaHeader, levels, modifierHeader, modifiers);
    section.append(alpha);
  }
  return section;
}

// The entry's text in the site's language, by the game's own text id where the data has it: a text with inline tags
// can't be found by its English (the page translates it piece by piece), and two items can share an English text that
// other languages word differently.
function itemlogGameText(entry, field) {
  const uid = entry.localization_uids?.[field];
  return window.AniilogsItemSources.sentence(uid ? window.AniipediaI18n.translateUid(uid, entry[field]) : entry[field], entry[field]);
}

// The item's name: by its text id where English writes two items' names the same, else found as a whole.
function itemlogName(entry) {
  return window.AniipediaI18n.translateUid(entry.localization_uids?.name, entry.name);
}

// A fact whose value is written here in the reader's language: whom clothes fit, a length of time, a date.
function itemlogFactText(fact) {
  const i18n = window.AniipediaI18n;
  if (fact?.label === "Body") return window.AniilogsItemSources.body(fact.value, i18n);
  if (fact?.value_uid) return i18n.translateUid(fact.value_uid, fact.value);
  if (fact?.seconds) return formatRespawnDuration(fact.seconds);
  if (fact?.until) return i18n.format("Expires {date}", { date: new Date(fact.until * 1000).toLocaleString(i18n.intlLocale, { dateStyle: "medium", timeStyle: "short" }) });
  return "";
}

function renderItemLogCatalogRecord(entry) {
  const record = document.createElement("article");
  record.className = `catalog-record catalog-itemlog-record catalog-itemlog-record--tier-${catalogItemTier(entry.quality)}`;

  // The hero card: icon, name, quality and the game's own description, then quick links to each section below.
  const hero = document.createElement("div");
  hero.className = "catalog-itemlog-hero";
  const identity = document.createElement("header");
  identity.className = "catalog-identity";
  identity.dataset.catalogEntryId = entry.id;
  const icon = itemlogIcon("catalog-hero-icon", entry);
  icon.alt = `${entry.name} icon`;
  const copy = document.createElement("div");
  const stickyIndicator = document.createElement("span");
  stickyIndicator.className = "catalog-sticky-indicator";
  stickyIndicator.textContent = "Selected item";
  stickyIndicator.setAttribute("aria-hidden", "true");
  const eyebrow = document.createElement("p");
  eyebrow.className = "catalog-eyebrow";
  eyebrow.textContent = entry.catalog_category || entry.type || "Item";
  const name = document.createElement("h2");
  name.append(translatedSpan(itemlogName(entry)));
  const availabilityBadge = developerAvailabilityBadge(entry.availability, entry.availability_note);
  if (availabilityBadge) name.append(" ", availabilityBadge);
  if (isBetaItemlogEntry(entry)) name.append(" ", makeBetaItemBadge());
  // Same-name variants carry the facets that tell them apart, on a line of their own: "Alpha Egg", "Nimbus Fields".
  const variantLabel = entry.variant_facts ? window.AniilogsItemSources.variantLabel(entry, window.AniipediaI18n) : "";
  if (variantLabel) {
    const variant = document.createElement("small");
    variant.className = "catalog-variant-name";
    setTranslatedText(variant, variantLabel);
    name.append(" ", variant);
  }
  const subtitle = document.createElement("p");
  subtitle.className = "catalog-subtitle";
  // Inventory often repeats the category ("Home materials" / "Home Materials"); show it only when it adds something.
  const category = String(entry.catalog_category || entry.type || "");
  if (entry.inventory && entry.inventory.toLowerCase() !== category.toLowerCase()) {
    subtitle.textContent = `Inventory: ${entry.inventory}`;
  }
  copy.append(stickyIndicator, eyebrow, name);
  if (subtitle.textContent) copy.append(subtitle);
  identity.append(icon, copy);
  const actions = document.createElement("div");
  actions.className = "catalog-identity-actions";
  // The quality tag sits on the category line ("HELD ITEM  Legendary"), next to what it describes, not out at the
  // card's far edge; the mobile sticky header shows it the same way.
  if (entry.quality) {
    const quality = document.createElement("span");
    quality.className = `catalog-quality catalog-quality--${qualityClassName(entry.quality)}`;
    setTranslatedText(quality, itemlogQualityName(entry.quality_display || entry.quality));
    eyebrow.append(quality);
  }
  const placesWorld = itemPlacesWorld(entry);
  if (placesWorld || (entry.map_targets || []).some((target) => mapCanBeOpened(target?.map_id))) {
    const locate = document.createElement("button");
    locate.type = "button";
    locate.className = "catalog-locate-button";
    locate.textContent = "Locate on Map";
    locate.addEventListener("click", () => (placesWorld ? locateItemPlaces(placesWorld) : locateItemlogEntry(entry)));
    actions.append(locate);
  }
  if (actions.childElementCount) identity.append(actions);
  hero.append(identity);
  record.append(hero);

  if (entry.description) {
    const description = document.createElement("p");
    description.className = "catalog-description";
    appendGameRichText(description, itemlogGameText(entry, "description"));
    if (itemlogGameText(entry, "description") !== entry.description) description.setAttribute("data-i18n-skip", "");
    hero.append(description);
  }
  // The game's "use" text, shown under the description (it carries the same rich-text tags).
  if (entry.use_text) {
    const use = document.createElement("p");
    use.className = "catalog-description catalog-use-text";
    const label = document.createElement("strong");
    label.textContent = "Use: ";
    const useText = document.createElement("span");
    appendGameRichText(useText, itemlogGameText(entry, "use_text"));
    if (itemlogGameText(entry, "use_text") !== entry.use_text) useText.setAttribute("data-i18n-skip", "");
    use.append(label, useText);
    hero.append(use);
  }

  const details = createCatalogSection("Item details");
  const facts = document.createElement("dl");
  facts.className = "catalog-facts";
  const detailFacts = Array.isArray(entry.detail_facts) && entry.detail_facts.length
    ? [...entry.detail_facts]
    : [
      { label: "Category", value: entry.catalog_category || entry.type },
      { label: "Inventory", value: entry.inventory },
      { label: "Quality", value: entry.quality },
      { label: "Overworld nodes", value: entry.overworld_spawn_count ? formatNumber(entry.overworld_spawn_count) : "" },
      { label: "Known maps", value: Array.isArray(entry.spawn_maps) ? entry.spawn_maps.join(", ") : "" },
    ];
  if (entry.evidence_label && !detailFacts.some((fact) => fact?.label === "Current-build evidence")) {
    detailFacts.push({ label: "Current-build evidence", value: entry.evidence_label });
  }
  if (Number(entry.duplicate_name_count) > 1) {
    detailFacts.push({ label: "Item ID", value: entry.item_id });
    detailFacts.push({ label: "Same-name definitions", value: String(entry.duplicate_name_count) });
  }
  // Category and quality already sit in the hero card.
  const heroValues = new Set([category, entry.inventory, entry.quality, entry.quality_display]
    .filter(Boolean).map((value) => String(value).toLowerCase()));
  detailFacts
    .filter((fact) => !(["Category", "Inventory", "Quality"].includes(fact?.label)
      && heroValues.has(String(fact?.value || "").toLowerCase())))
    .forEach((fact) => {
      const own = itemlogFactText(fact);
      appendCatalogFact(facts, fact?.label, own || fact?.value, Boolean(own));
    });
  if (facts.childElementCount) {
    details.append(facts);
    record.append(details);
  }
  // "nothing leads to it" would contradict a place shown above it
  const availability = itemPlacesWorld(entry) ? null : renderItemLogAvailability(entry.availability);
  if (availability) record.append(availability);
  const places = renderItemLogPlaces(entry);
  if (places) record.append(places);
  const variants = renderItemLogVariants(entry);
  if (variants) record.append(variants);

  const gizmoProgression = renderHoloBattleGizmoProgression(entry.holo_battle_gizmo);
  if (gizmoProgression) record.append(gizmoProgression);
  const packContents = renderItemLogPackContents(entry.pack_contents);
  if (packContents) record.append(packContents);
  const shopListings = renderItemLogShopListings(entry.shop_listings, entry.obtain_methods?.find((method) => method?.label === "Shop")?.name_uids);
  if (shopListings) record.append(shopListings);
  const crafting = renderItemLogCrafting(entry.crafted_from, entry.used_in);
  if (crafting) record.append(crafting);
  const useOptions = { i18n: window.AniipediaI18n, section: createCatalogSection, reference: renderItemlogReference, own: setTranslatedText };
  const related = window.AniilogsItemUses.renderRelated(entry, useOptions);
  if (related) record.append(related);
  const crop = window.AniilogsItemUses.renderCrop(entry, useOptions);
  if (crop) record.append(crop);
  const buys = renderItemLogBuys(entry);
  if (buys) record.append(buys);
  const otherUses = window.AniilogsItemUses.render(entry, useOptions);
  if (otherUses) record.append(otherUses);
  const progressionUses = renderItemLogProgressionUses(entry.progression_uses);
  if (progressionUses) record.append(progressionUses);
  const rvProgression = renderRvProgression(entry.rv_details);
  if (rvProgression) record.append(rvProgression);
  const heldItemDetails = renderHeldItemDetails(entry.held_item_details);
  if (heldItemDetails) record.append(heldItemDetails);
  // Beta archive (Settings > Show beta items): the July playtest rune slots, under the current unlock info.
  const runeSocketLayout = renderCarriedItemRuneLayout(betaRuneSocketLayout(entry), betaRuneReference());
  if (runeSocketLayout) record.append(runeSocketLayout);
  const requirements = renderItemLogRequirements(entry.requirements);
  if (requirements) record.append(requirements);
  const clientReferences = renderItemLogClientReferences(entry);
  if (clientReferences) record.append(clientReferences);
  const expeditionSources = renderRvExpeditionSources(entry);
  if (expeditionSources) record.append(expeditionSources);
  const obtainMethods = renderItemLogObtainMethods(
    Array.isArray(entry.obtain_methods)
      ? entry.obtain_methods.filter((method) => method?.label !== "RV Park Expedition")
      : [],
    entry,
  );
  if (obtainMethods) record.append(obtainMethods);
  const carriedEffects = renderCarriedItemEffects(entry.carried_effects);
  if (carriedEffects) record.append(carriedEffects);
  const runeDetails = betaItemsShown() ? renderRuneDetails(entry.rune_details, betaRuneReference()) : null;
  if (runeDetails) record.append(runeDetails);

  const jumpLinks = renderItemlogJumpLinks(record);
  if (jumpLinks) hero.append(jumpLinks);
  return record;
}

// "Jump to" chips in the hero card, one per section, so a long record (gizmos, runes) is one click away.
function renderItemlogJumpLinks(record) {
  const targets = [...record.children]
    .filter((node) => node.matches(".catalog-section"))
    .map((section) => ({ section, heading: section.querySelector(":scope > h3, :scope > .catalog-section-heading h3") }))
    .filter(({ heading }) => heading?.textContent?.trim());
  if (targets.length < 2) return null;
  const nav = document.createElement("nav");
  nav.className = "catalog-itemlog-jump";
  nav.setAttribute("aria-label", "Sections on this item");
  const label = document.createElement("span");
  label.textContent = "Jump to";
  nav.append(label);
  targets.forEach(({ section, heading }, index) => {
    section.id = `itemlog-section-${index + 1}`;
    const link = document.createElement("a");
    link.href = `#${section.id}`;
    link.textContent = heading.textContent.trim();
    link.addEventListener("click", (event) => {
      event.preventDefault();
      section.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    nav.append(link);
  });
  return nav;
}

// Quick category chips above the record; they set the same category as the sidebar's Category menu.
// Categories with a chip even when they aren't among the biggest (exact category names).
const ITEMLOG_PINNED_CATEGORIES = ["Held Item"];
function renderItemlogCategoryChips(allEntries) {
  const strip = document.createElement("nav");
  strip.className = "catalog-itemlog-chips";
  strip.setAttribute("aria-label", "Item categories");
  const active = state.catalogCategory.itemlog || "all";
  const counted = catalogCategoriesForView("itemlog")
    .filter((category) => category !== "all")
    .map((category) => ({ id: category, label: category, count: Number(itemlogCategoryCount(category, allEntries)) || 0 }))
    .filter((category) => category.count > 0)
    .sort((left, right) => right.count - left.count);
  // The biggest categories, plus the ones players look up most, which are always there however few they hold.
  const biggest = counted.slice(0, 8);
  const pinned = counted.filter((category) => ITEMLOG_PINNED_CATEGORIES.includes(category.id)
    && !biggest.some((chip) => chip.id === category.id));
  const chips = [
    { id: "all", label: "All", count: Number(countedEntries(allEntries)) || 0 },
    ...itemlogCategoryCollections().map((collection) => ({
      id: collection.id, label: collection.label, count: Number(itemlogCategoryCount(collection.id, allEntries)) || 0,
    })).filter((collection) => collection.count > 0),
    ...biggest,
    ...pinned,
  ];
  // Keep the chosen category visible even when it isn't one of the biggest.
  if (!chips.some((chip) => chip.id === active)) {
    const chosen = counted.find((category) => category.id === active);
    if (chosen) chips.push(chosen);
  }
  chips.forEach((chip) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "catalog-itemlog-chip";
    button.setAttribute("aria-pressed", String(chip.id === active));
    const label = document.createElement("span");
    label.textContent = chip.label;
    const count = document.createElement("small");
    count.textContent = formatNumber(chip.count);
    button.append(label, count);
    button.addEventListener("click", () => {
      state.catalogCategory.itemlog = chip.id;
      normalizeItemlogFilterForEntries(itemlogEntriesForCategory(chip.id, allEntries));
      state.catalogIndexScroll.itemlog = 0;
      const visibleEntries = catalogEntriesForView("itemlog");
      if (!visibleEntries.some((entry) => entry.id === state.catalogSelection.itemlog)) {
        state.catalogSelection.itemlog = visibleEntries[0]?.id || "";
      }
      renderCatalogPreview();
    });
    strip.append(button);
  });
  return strip;
}

function getAniilogExpandedGroups() {
  if (state.aniilogExpandedGroups instanceof Set) return state.aniilogExpandedGroups;

  let saved = [];
  try {
    const current = localStorage.getItem(ANIILOG_EXPANDED_GROUPS_STORAGE_KEY);
    const raw = current ?? localStorage.getItem(LEGACY_ANIILOG_EXPANDED_GROUPS_STORAGE_KEY);
    saved = JSON.parse(raw || "[]");
    if (current === null && raw !== null) {
      localStorage.setItem(ANIILOG_EXPANDED_GROUPS_STORAGE_KEY, JSON.stringify(saved));
    }
  } catch {
    saved = [];
  }

  state.aniilogExpandedGroups = new Set(
    Array.isArray(saved) ? saved.filter((value) => typeof value === "string") : []
  );
  return state.aniilogExpandedGroups;
}

function persistAniilogExpandedGroups(expandedGroups) {
  try {
    localStorage.setItem(
      ANIILOG_EXPANDED_GROUPS_STORAGE_KEY,
      JSON.stringify([...expandedGroups])
    );
  } catch {
    // Local storage can be unavailable in private browsing modes.
  }
}

function getAniilogEntryName(entry) {
  return String(entry?.name || entry?.displayName || entry?.title || "").trim();
}

function getAniilogEntryForm(entry) {
  const direct = String(entry?.form || entry?.formName || entry?.variant || "").trim();
  if (direct) return direct;

  return String(entry?.subtitle || "")
    .replace(/^#\d+\s*[-\u2022]\s*/u, "")
    .trim();
}

function getAniilogEntryNumber(entry) {
  const direct = String(
    entry?.aniilogNumber
      || entry?.aniilogNo
      || entry?.aniilog_number
      || entry?.number
      || ""
  ).trim();
  if (direct) return direct.replace(/^#/, "");
  return String(entry?.subtitle || "").match(/#?(\d{1,3})/)?.[1] || "";
}

function getAniilogGroupKey(entry) {
  const familyId = String(entry?.family_id || "").trim().toLowerCase();
  if (familyId) return `family::${familyId}`;
  const number = getAniilogEntryNumber(entry).toLowerCase();
  const fullName = getAniilogEntryName(entry).trim();
  // "Unnamed (Jellyfish)": there the brackets hold the only name it has, not a form, so they stay.
  const name = (/^unnamed\b/iu.test(fullName) ? fullName : fullName.replace(/\s+\([^)]+\)$/u, "")).trim().toLowerCase();
  return `${number || "unknown"}::${name || String(entry?.id || "")}`;
}

function isAniilogBasicForm(entry) {
  const form = getAniilogEntryForm(entry);
  return /^(basic|basic form)$/i.test(form)
    || /\((?:basic|basic form)\)$/i.test(getAniilogEntryName(entry));
}

function renderAniilogGroupedIndex(entries, selectedId) {
  const index = document.createElement("div");
  index.className = "catalog-index catalog-grouped-index";
  const groups = new Map();

  entries.forEach((entry) => {
    const key = getAniilogGroupKey(entry);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  });

  const expandedGroups = getAniilogExpandedGroups();
  groups.forEach((groupEntries, groupKey) => {
    const baseEntry = groupEntries.find(isAniilogBasicForm) || groupEntries[0];
    const childEntries = groupEntries.filter((entry) => entry !== baseEntry);
    const group = document.createElement("section");
    group.className = "catalog-form-group";
    group.dataset.aniilogGroup = groupKey;

    const base = document.createElement("div");
    base.className = "catalog-form-base";
    const baseRow = createCatalogIndexRow(baseEntry, selectedId, "aniilog", null);
    base.append(baseRow);
    group.append(base);

    if (childEntries.length) {
      const expanded = expandedGroups.has(groupKey);
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "catalog-form-toggle";
      toggle.setAttribute(
        "aria-label",
        `${expanded ? "Collapse" : "Expand"} ${getAniilogEntryName(baseEntry)} forms`
      );
      toggle.setAttribute("aria-expanded", String(expanded));
      toggle.textContent = expanded ? "-" : "+";
      toggle.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (expandedGroups.has(groupKey)) expandedGroups.delete(groupKey);
        else expandedGroups.add(groupKey);
        persistAniilogExpandedGroups(expandedGroups);
        renderCatalogPreview();
      });
      base.append(toggle);

      if (expanded) {
        const children = document.createElement("div");
        children.className = "catalog-form-children";
        childEntries.forEach((childEntry) => {
          const child = createCatalogIndexRow(childEntry, selectedId, "aniilog", null);
          child.classList.add("catalog-form-child");
          children.append(child);
        });
        group.append(children);
      }
    }

    index.append(group);
  });

  return index;
}

function renderCatalogSidebar(view, title, allEntries, entries, selectedId, statusMessage = "", allowControls = true, options = {}) {
  const fragment = document.createDocumentFragment();
  let index = null;
  const savedScrollTop = Number(state.catalogIndexScroll[view]) || 0;
  const existingSearchLabel = options.preserveSearchInput
    ? els.catalogSidebarContent.querySelector(`.catalog-search-label[data-catalog-view="${view}"]`)
    : null;
  const existingSearchInput = existingSearchLabel?.querySelector(".catalog-search");
  const shouldRestoreSearchFocus = document.activeElement === existingSearchInput;
  const heading = document.createElement("div");
  heading.className = "panel-heading catalog-sidebar-heading";
  const name = document.createElement("h2");
  name.textContent = title;
  const count = document.createElement("span");
  count.className = "filter-count";
  count.textContent = allowControls
    ? `${countedEntries(entries)} / ${countedEntries(allEntries)}`
    : (statusMessage.startsWith("Loading") ? "Loading" : "Unavailable");
  const headingActions = document.createElement("div");
  headingActions.className = "catalog-heading-actions";
  headingActions.append(count);
  if (view === "aniilog" && allowControls) {
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "catalog-filter-toggle";
    const toggleSymbol = document.createElement("span");
    toggleSymbol.className = "catalog-filter-toggle-symbol";
    toggleSymbol.classList.toggle("is-open", state.aniilogFiltersOpen);
    toggleSymbol.setAttribute("aria-hidden", "true");
    toggle.append(toggleSymbol);
    toggle.setAttribute("aria-label", state.aniilogFiltersOpen ? "Collapse filters" : "Expand filters");
    toggle.setAttribute("aria-expanded", String(state.aniilogFiltersOpen));
    toggle.addEventListener("click", () => {
      state.aniilogFiltersOpen = !state.aniilogFiltersOpen;
      renderCatalogPreview();
    });
    headingActions.append(toggle);
  }
  heading.append(name, headingActions);
  fragment.append(heading);

  if (allowControls) {
    const categoryToolbar = renderCatalogCategoryToolbar(view);
    if (categoryToolbar) fragment.append(categoryToolbar);
    if (view === "aniilog") fragment.append(renderAniilogAreaControl(allEntries), renderAniilogSortControl());
    fragment.append(renderCatalogSearch(view, existingSearchLabel));
  }

  if (entries.length) {
    const hasAniilogSearch = Boolean(
      view === "aniilog" && AniilogsSearch.parts(state.catalogSearch?.aniilog).length
    );
    const shouldGroupAniilog = view === "aniilog"
      && !hasAniilogSearch
      && entries.length === allEntries.filter(aniilogEntryMatchesArea).length;
    index = shouldGroupAniilog
      ? renderAniilogGroupedIndex(entries, selectedId)
      : renderCatalogIndex(entries, selectedId, view, title);
    index.dataset.catalogView = view;
    index.addEventListener("scroll", () => {
      state.catalogIndexScroll[view] = index.scrollTop;
    }, { passive: true });
    fragment.append(index);
  } else {
    const empty = document.createElement("p");
    empty.className = "catalog-empty catalog-sidebar-empty";
    empty.textContent = statusMessage || "No catalogue entries are available.";
    fragment.append(empty);
  }

  els.catalogSidebarContent.replaceChildren(fragment);
  if (shouldRestoreSearchFocus && existingSearchInput?.isConnected) {
    existingSearchInput.focus({ preventScroll: true });
  }
  if (index && savedScrollTop) {
    window.requestAnimationFrame(() => {
      if (!index.isConnected) return;
      index.scrollTop = savedScrollTop;
      index.refreshVirtualRows?.();
    });
  }
}

function renderCatalogPreview(options = {}) {
  if (!isCatalogView()) return;
  const view = state.sidebarView;
  const title = view === "aniilog" ? "Aniilog" : "Item-log";
  const sidebarTitle = view === "aniilog" ? "Filters" : "Items";
  const currentIndex = els.catalogSidebarContent.querySelector(".catalog-index");
  if (currentIndex?.dataset.catalogView === view) state.catalogIndexScroll[view] = currentIndex.scrollTop;
  els.catalogPanel.querySelector(".catalog-aniimo-live-viewer")?.stop();
  els.catalogPanel.textContent = "";
  els.catalogPanel.classList.remove("is-aniilog-form");
  els.catalogPanel.setAttribute("aria-label", `${title} catalogue`);

  const heading = document.createElement("header");
  heading.className = "catalog-heading";
  const headingCopy = document.createElement("div");
  const name = document.createElement("h1");
  name.textContent = title;
  const subtitle = document.createElement("p");
  subtitle.textContent = view === "aniilog" ? "Loading form data" : "Loading item data";
  headingCopy.append(name, subtitle);
  heading.append(headingCopy);
  els.catalogPanel.append(heading);

  if (view === "aniilog" && state.aniilogData?.review_notice) {
    const notice = document.createElement("p");
    notice.className = "catalog-review-notice";
    notice.textContent = state.aniilogData.review_notice;
    els.catalogPanel.append(notice);
  }

  const loadError = catalogLoadErrorForView(view);
  if (loadError) {
    renderCatalogSidebar(view, sidebarTitle, [], [], "", "Catalogue data could not be loaded.", false);
    const message = document.createElement("p");
    message.className = "catalog-empty";
    message.textContent = view === "aniilog"
      ? "Aniilog data could not be loaded."
      : "Item-log data could not be loaded.";
    els.catalogPanel.append(message);
    return;
  }

  if (view === "aniilog" && !state.aniilogData) {
    renderCatalogSidebar(view, sidebarTitle, [], [], "", "Loading source-backed Aniimo data.", false);
    const message = document.createElement("p");
    message.className = "catalog-empty";
    message.textContent = "Loading Aniilog forms and source-backed abilities.";
    els.catalogPanel.append(message);
    void ensureAniilogData();
    return;
  }

  if (view === "itemlog" && !state.itemlogData) {
    renderCatalogSidebar(view, sidebarTitle, [], [], "", "Loading source-backed Item-log data.", false);
    const message = document.createElement("p");
    message.className = "catalog-empty";
    message.textContent = "Loading packaged item definitions and current-build evidence.";
    els.catalogPanel.append(message);
    void ensureItemlogData();
    return;
  }

  if (view === "aniilog" && state.pendingAniimoName) resolvePendingAniimoName();
  if (view === "aniilog") state.catalogSelection.aniilog = aniilogEntryIdForForm(state.catalogSelection.aniilog);
  const allEntries = allCatalogEntriesForView(view);
  const entries = catalogEntriesForView(view);
  if (view === "aniilog" && state.aniilogData?.totals && developerModeEnabled()) {
    const totals = state.aniilogData.totals;
    const specialSummary = Number(totals.starter_special_forms) > 0
      ? ` · ${formatNumber(totals.starter_special_families)} Legendary starter families / ${formatNumber(totals.starter_special_forms)} forms`
      : "";
    const whisperwakeSummary = Number(totals.whisperwake_forms) > 0
      ? ` · ${formatNumber(totals.whisperwake_species)} Whisperwake Isles species / ${formatNumber(totals.whisperwake_forms)} forms`
      : "";
    subtitle.textContent = `${formatNumber(totals.idyll_species)} Breezy Plains species / ${formatNumber(totals.idyll_forms)} forms${whisperwakeSummary} · ${formatNumber(totals.collection_species)} Seasonal Keepsakes species / ${formatNumber(totals.collection_forms)} forms${specialSummary} · ${formatNumber(totals.entries)} visible forms total`;
  } else if (view === "aniilog") {
    subtitle.textContent = "Current-build Aniimo records";
  } else if (view === "itemlog" && allEntries.length) {
    subtitle.textContent = `Showing ${formatNumber(countedEntries(entries))} of ${formatNumber(countedEntries(allEntries))} items`;
    headingCopy.append(renderItemlogCategoryChips(allEntries));
  }
  if (!entries.length) {
    const entryLabel = view === "aniilog" ? "Aniimo" : "Item";
    const noResultsFromFilters = view === "aniilog" && hasActiveAniilogFilters();
    const noResultsMessage = noResultsFromFilters
      ? "Those filters are too specific. Try fewer filters or a different combination."
      : (catalogSearchForView(view) ? `No ${entryLabel} entries match that search.` : "No catalogue records are available.");
    renderCatalogSidebar(
      view,
      sidebarTitle,
      allEntries,
      entries,
      "",
      noResultsMessage,
      true,
      options,
    );
    const message = document.createElement("p");
    message.className = "catalog-empty";
    message.textContent = noResultsMessage;
    els.catalogPanel.append(message);
    return;
  }

  const selected = entries.find((entry) => entry.id === state.catalogSelection[view]) || entries[0];
  state.catalogSelection[view] = selected.id;
  if (view === "aniilog") syncAniimoAddress(selected);
  let approvedGenders = null;
  if (view === "aniilog") {
    const approvedVariants = Array.isArray(selected.showcase_variants)
      ? selected.showcase_variants.filter((variant) => variant?.renderVerified === true)
      : [];
    const requestedAppearance = state.aniilogAppearanceSelection[String(selected.form_id || "")];
    selected.showcase_media = approvedVariants.find((variant) => variant.id === requestedAppearance)
      || approvedVariants.find((variant) => variant.id === "common")
      || null;
    approvedGenders = approvedLiveViewerGenderOptions(
      state.aniilogLiveViewerManifest,
      selected,
      selected.showcase_media,
      state.aniilogData?.package_version,
    );
    state.aniilogGenderSelection = retainedLiveViewerGender(approvedGenders, state.aniilogGenderSelection);
  }
  renderCatalogSidebar(view, sidebarTitle, allEntries, entries, selected.id, "", true, options);
  els.catalogPanel.append(view === "aniilog" ? renderAniilogCatalogRecord(selected) : renderItemLogCatalogRecord(selected));
  els.catalogPanel.classList.toggle("is-aniilog-form", view === "aniilog");
  if (view === "aniilog") {
    // One row: View Model, Hide/Show Artwork (the background Aniimo), Locate on Map.
    const headingActions = document.createElement("div");
    headingActions.className = "catalog-heading-actions";
    const hideArtworkButton = document.createElement("button");
    hideArtworkButton.type = "button";
    hideArtworkButton.className = "catalog-hide-artwork-button";
    hideArtworkButton.addEventListener("click", () => setArtworkHidden(!artworkHidden()));
    headingActions.append(hideArtworkButton);
    const modelAppearances = viewModelAppearances(selected);
    if (modelAppearances.length) {
      const modelButton = document.createElement("button");
      modelButton.type = "button";
      modelButton.className = "catalog-model-button";
      modelButton.textContent = state.aniilogModelMode ? "Back to Aniilog UI" : "View Model";
      modelButton.setAttribute("aria-pressed", String(state.aniilogModelMode));
      modelButton.addEventListener("click", () => setAniilogModelMode(!state.aniilogModelMode));
      headingActions.prepend(modelButton);
      attachViewModel(els.catalogPanel.querySelector(".catalog-aniilog-record"), selected, modelAppearances);
    }
    // View Model and Hide/Show Artwork sit in the form header beside Locate on Map (the page header row is then empty,
    // which gives the fixed grid more height).
    const identity = els.catalogPanel.querySelector(".catalog-aniilog-record > .catalog-identity");
    let identityActions = identity?.querySelector(".catalog-identity-actions");
    if (identity && !identityActions) {
      identityActions = document.createElement("div");
      identityActions.className = "catalog-identity-actions";
      identity.append(identityActions);
    }
    if (identityActions) identityActions.prepend(...headingActions.childNodes);
    else els.catalogPanel.querySelector(".catalog-heading")?.append(headingActions);
    const selectedFamily = String(selected.base_id || selected.research_id || selected.name || "");
    const variants = allCatalogEntriesForView("aniilog")
      .filter((candidate) => String(candidate?.base_id || candidate?.research_id || candidate?.name || "") === selectedFamily)
      .sort((a, b) => String(a.form_label || a.form_name || "").localeCompare(String(b.form_label || b.form_name || "")));
    const artworkControls = document.createElement("div");
    artworkControls.className = "catalog-artwork-controls";
    artworkControls.setAttribute("aria-label", "Artwork form, rarity, and gender controls");
    const addArtworkMenu = (labelText, select) => {
      const field = document.createElement("label");
      field.className = "catalog-artwork-menu";
      const label = document.createElement("span");
      label.textContent = labelText;
      field.append(label, select);
      artworkControls.append(field);
    };
    const createArtworkSelect = ({ label, options, value, onChange, disabled = false }) => {
      const wrapper = document.createElement("div");
      wrapper.className = "catalog-artwork-select catalog-showcase-variant-select";
      wrapper.setAttribute("role", "combobox");
      wrapper.setAttribute("aria-label", label);
      wrapper.setAttribute("aria-expanded", "false");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "catalog-artwork-select-button";
      button.disabled = disabled;
      const menu = document.createElement("div");
      menu.className = "catalog-artwork-select-menu";
      menu.setAttribute("role", "listbox");
      menu.hidden = true;
      const close = () => {
        menu.hidden = true;
        wrapper.setAttribute("aria-expanded", "false");
      };
      // an option with an icon (the Form menus: each form's head) shows it beside its name, in the list and once chosen
      const fill = (target, option, closed = false) => {
        target.replaceChildren();
        if (option.icon) {
          const head = makeIcon("catalog-artwork-select-icon", option.icon);
          head.alt = "";
          target.append(head);
        }
        // the name in its own box, so a narrow menu shortens it with "…" instead of running into the arrow
        const name = document.createElement("span");
        name.className = "catalog-artwork-select-label";
        name.textContent = option.label;
        target.append(name);
        // An option's suffix (an Umbral form's " · Umbral") never shortens on the closed button: only the part
        // before it gets the "…". The open list shows the whole label as one name.
        if (closed && option.suffix && option.label.endsWith(option.suffix)) {
          name.textContent = option.label.slice(0, -option.suffix.length);
          const suffix = document.createElement("span");
          suffix.className = "catalog-artwork-select-suffix";
          suffix.textContent = option.suffix;
          target.append(suffix);
        }
      };
      const choose = (option) => {
        fill(button, option, true);
        close();
        onChange(option.value);
      };
      options.forEach((option) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "catalog-artwork-select-option";
        item.setAttribute("role", "option");
        fill(item, option);
        item.disabled = Boolean(option.disabled);
        item.setAttribute("aria-selected", String(String(option.value) === String(value)));
        item.addEventListener("click", () => choose(option));
        menu.append(item);
        if (String(option.value) === String(value)) fill(button, option, true);
      });
      button.addEventListener("click", () => {
        if (disabled) return;
        const next = menu.hidden;
        menu.hidden = !next;
        // a menu near the window's right edge opens its list towards the left
        menu.classList.remove("opens-left");
        if (next && menu.getBoundingClientRect().right > window.innerWidth) menu.classList.add("opens-left");
        wrapper.setAttribute("aria-expanded", String(next));
      });
      wrapper.append(button, menu);
      return wrapper;
    };
    if (variants.length > 1) {
      addArtworkMenu("Form", createArtworkSelect({
        label: "Choose Aniimo variant",
        value: selected.id,
        options: variants.map((candidate) => ({ value: candidate.id, label: candidate.form_label || candidate.form_name || "Variant", icon: candidate.icon })),
        onChange: (value) => { state.catalogSelection.aniilog = value; renderCatalogPreview(); },
      }));
    } else {
      addArtworkMenu("Form", createArtworkSelect({
        label: "Choose Aniimo form",
        value: selected.id,
        disabled: true,
        options: [{ value: selected.id, label: selected.form_label || selected.form_name || "Current form", icon: selected.icon }],
        onChange: () => {},
      }));
    }
    const approvedAppearances = Array.isArray(selected.showcase_variants)
      ? selected.showcase_variants.filter((variant) => variant?.renderVerified === true)
      : [];
    if (approvedAppearances.length > 1) {
      const activeAppearance = selected.showcase_media?.id || approvedAppearances[0].id;
      addArtworkMenu("Rarity / appearance", createArtworkSelect({
        label: "Choose game-authored rarity appearance",
        value: activeAppearance,
        options: approvedAppearances.map((appearance) => ({
          value: appearance.id,
          label: appearance.label,
        })),
        onChange: (value) => {
          state.aniilogAppearanceSelection[String(selected.form_id || "")] = value;
          renderCatalogPreview();
        },
      }));
    }
    if (approvedGenders) {
      addArtworkMenu("Gender", createArtworkSelect({
        label: "Choose Aniimo gender appearance",
        value: state.aniilogGenderSelection,
        options: approvedGenders.choices,
        onChange: (value) => {
          state.aniilogGenderSelection = value;
          renderCatalogPreview();
        },
      }));
    }
    artworkControls.classList.toggle("has-three-menus", artworkControls.children.length === 3);
    if (artworkControls.children.length) {
      els.catalogPanel.querySelector(".catalog-heading")?.append(artworkControls);
    }
    if (modelAppearances.length) {
      // View Model menus: form and appearance reload the model; gender and
      // animation are filled in by the viewer once the model is ready and are
      // applied inside it without a reload.
      const modelControls = document.createElement("div");
      modelControls.className = "catalog-artwork-controls catalog-model-controls";
      modelControls.setAttribute("aria-label", "3D model form, appearance, gender, and animation controls");
      const addModelMenu = (labelText, select, slot = "") => {
        const field = document.createElement("label");
        field.className = "catalog-artwork-menu";
        if (slot) field.dataset.modelSlot = slot;
        const label = document.createElement("span");
        label.textContent = labelText;
        field.append(label, select);
        modelControls.append(field);
        return field;
      };
      const modelVariants = variants.filter((candidate) => viewModelAppearances(candidate).length);
      // Umbral counts as a form, not a rarity: a form with -umbral looks gets its own "<name> · <form> · Umbral"
      // entry right after it (the name and form as the page shows them), whose Rarity / appearance menu holds only
      // those looks (and the form's own entry only the others).
      const formOptions = modelVariants.flatMap((candidate) => {
        const label = candidate.form_label || candidate.form_name || "Variant";
        const option = { value: candidate.id, label, icon: candidate.icon };
        const umbralLabel = [candidate.name, label, "Umbral"].filter(Boolean).join(" · ");
        return viewModelHasUmbral(viewModelAppearances(candidate))
          ? [option, { value: `${candidate.id}${VIEW_MODEL_UMBRAL_OPTION}`, label: umbralLabel, suffix: " · Umbral", icon: candidate.icon }]
          : [option];
      });
      addModelMenu("Form", createArtworkSelect({
        label: "Choose Aniimo form for the 3D model",
        value: `${selected.id}${viewModelIsUmbral(selected, modelAppearances) ? VIEW_MODEL_UMBRAL_OPTION : ""}`,
        disabled: formOptions.length < 2,
        options: formOptions,
        onChange: (value) => {
          const umbral = value.endsWith(VIEW_MODEL_UMBRAL_OPTION);
          const id = umbral ? value.slice(0, -VIEW_MODEL_UMBRAL_OPTION.length) : value;
          const formKey = String(modelVariants.find((candidate) => candidate.id === id)?.form_id ?? "");
          if (formKey) {
            state.aniilogModelUmbral[formKey] = umbral;
            // The Umbral form opens on its plain Umbral look.
            if (umbral) state.aniilogModelAppearance[formKey] = "common-umbral";
          }
          state.catalogSelection.aniilog = id;
          renderCatalogPreview();
        },
      }));
      const modelOutfits = viewModelOutfits(selected);
      if (modelOutfits) {
        modelControls.classList.add("has-outfit-menus");
        // Picked per slot, like the game's outfit screen; a set fills all four slots. Each change reloads the model.
        const formKey = String(selected.form_id || "");
        const outfit = viewModelOutfitFor(selected, modelOutfits);
        const pick = (change) => {
          state.aniilogModelOutfit[formKey] = { ...outfit, ...change };
          renderCatalogPreview();
        };
        const slots = VIEW_MODEL_OUTFIT_SLOTS.map((slot) => outfit[slot]);
        const sets = modelOutfits.sets || [];
        const defaults = VIEW_MODEL_OUTFIT_SLOTS.map((slot) => modelOutfits[slot][0][0]);
        const allSets = [["Default", defaults], ...sets];
        const currentSet = allSets.findIndex(([, ids]) => ids.every((id, i) => id === slots[i]));
        // "Custom" is only what the slots show once they no longer match a set; picking it changes nothing.
        addModelMenu("Set", createArtworkSelect({
          label: "Choose an outfit set for the 3D model",
          value: currentSet < 0 ? "custom" : String(currentSet),
          options: [...allSets.map(([name], i) => ({ value: String(i), label: name })), { value: "custom", label: "Custom" }],
          onChange: (value) => {
            const set = allSets[Number(value)];
            if (value !== "custom" && set) pick(Object.fromEntries(VIEW_MODEL_OUTFIT_SLOTS.map((slot, i) => [slot, set[1][i]])));
          },
        }), "outfit-set");
        // A form may name its slots as the game does (Tempestra: Shell, Equipment).
        for (const [slot, fallback] of [["colour", "Colour"], ["wings", "Wings"], ["headwear", "Headwear"], ["body", "Body"]]) {
          const labelText = modelOutfits.labels?.[slot] || fallback;
          addModelMenu(labelText, createArtworkSelect({
            label: `Choose the 3D model's ${labelText.toLowerCase()}`,
            value: String(outfit[slot]),
            options: modelOutfits[slot].map(([id, name]) => ({ value: String(id), label: name })),
            onChange: (value) => pick({ [slot]: Number(value) }),
          }), `outfit-${slot}`);
        }
        if (modelOutfits.sparkling) {
          addModelMenu("Sparkling", createArtworkSelect({
            label: "Choose whether the 3D model is Sparkling",
            value: outfit.sparkling ? "on" : "off",
            options: [{ value: "off", label: "Off" }, { value: "on", label: modelOutfits.sparkling }],
            onChange: (value) => pick({ sparkling: value === "on" }),
          }), "outfit-sparkling");
        }
      } else addModelMenu("Rarity / appearance", createArtworkSelect({
        label: "Choose the 3D model's appearance",
        value: viewModelAppearanceFor(selected, modelAppearances),
        disabled: viewModelFormLooks(selected, modelAppearances).length < 2,
        options: viewModelFormLooks(selected, modelAppearances).map(([value, label]) => ({ value, label: viewModelLookLabel(value, label) })),
        onChange: (value) => {
          state.aniilogModelAppearance[String(selected.form_id || "")] = value;
          renderCatalogPreview();
        },
      }));
      const renderModelOptionMenu = (slot, labelText, values, current, onChange) => {
        modelControls.querySelector(`[data-model-slot="${slot}"]`)?.remove();
        if (!values?.length) return;
        addModelMenu(labelText, createArtworkSelect({
          label: `Choose the 3D model's ${labelText.toLowerCase()}`,
          value: current,
          disabled: values.length < 2,
          options: values,
          onChange,
        }), slot);
      };
      modelControls.updateViewerOptions = (options) => {
        renderModelOptionMenu("gender", "Gender", (options.genders || []).map((g) => ({ value: g.value, label: g.value === "female" ? "Female" : g.value === "male" ? "Male" : g.label })), options.gender, (value) => {
          state.aniilogModelGender = value;
          els.catalogPanel.querySelector(".catalog-model-viewer")?.control({ gender: value });
        });
        renderModelOptionMenu("motion", "Animation", (options.motions || []).map((m) => ({ value: m.value, label: m.value ? m.label : "Idle" })), options.motion, (value) => {
          state.aniilogModelMotion = value;
          els.catalogPanel.querySelector(".catalog-model-viewer")?.control({ motion: value });
        });
      };
      const heading = els.catalogPanel.querySelector(".catalog-heading");
      heading?.append(modelControls);
      // The form header (with its View Model button) is hidden while the model is shown, so the top bar carries
      // the way back at its left end, then the Aniimo's name (in the bar's own row, so neither can sit on the
      // menus); CSS shows both only in View Model mode.
      const modelExit = document.createElement("button");
      modelExit.type = "button";
      modelExit.className = "catalog-model-exit-button";
      modelExit.textContent = "Back to Aniilog UI";
      modelExit.addEventListener("click", () => setAniilogModelMode(false));
      const modelTitle = document.createElement("span");
      modelTitle.className = "catalog-model-title";
      modelTitle.textContent = selected.name || "";
      heading?.prepend(modelExit, modelTitle);
      // Copy link: this page opening straight into the model as it is now (not for a Developer Mode model).
      if (VIEW_MODEL_LINK && !devViewModel(selected)) {
        const modelCopy = document.createElement("button");
        modelCopy.type = "button";
        modelCopy.className = "catalog-model-copy-link-button";
        modelCopy.textContent = "Copy link";
        modelCopy.title = "Copy a link that opens this 3D model as it is now";
        modelCopy.addEventListener("click", () => copyViewModelLink(modelCopy));
        modelExit.after(modelCopy);
      }
    }
    setAniilogShowcaseMode(state.aniilogShowcaseMode);
    setAniilogModelMode(state.aniilogModelMode);
    applyArtworkHidden();
  }
  scheduleMobileCatalogStickyIdentity();
}

function setAniilogShowcaseMode(enabled) {
  if (enabled && state.aniilogModelMode) setAniilogModelMode(false);
  state.aniilogShowcaseMode = Boolean(enabled) && state.sidebarView === "aniilog";
  document.body.classList.toggle("aniilog-artwork-mode", state.aniilogShowcaseMode);
  const record = els.catalogPanel.querySelector(".catalog-aniilog-record");
  record?.classList.toggle("is-showcase", state.aniilogShowcaseMode);
  const turntable = record?.querySelector(".catalog-aniimo-turntable");
  if (turntable) {
    turntable.tabIndex = state.aniilogShowcaseMode ? 0 : -1;
    turntable.setAttribute("aria-hidden", String(!state.aniilogShowcaseMode));
    if (state.aniilogShowcaseMode) turntable.start();
  }
  const liveViewer = record?.querySelector(".catalog-aniimo-live-viewer");
  if (state.aniilogShowcaseMode) liveViewer?.start();
  else liveViewer?.stop();
  els.catalogPanel.classList.toggle("is-aniilog-showcase", state.aniilogShowcaseMode);
  const showcaseButton = els.catalogPanel.querySelector(".catalog-showcase-button");
  if (showcaseButton) showcaseButton.textContent = state.aniilogShowcaseMode ? "Back to Aniilog UI" : "Show Artwork";
  els.catalogPanel.querySelectorAll(".catalog-artwork-controls:not(.catalog-model-controls) .catalog-showcase-variant-select").forEach((select) => {
    select.hidden = !state.aniilogShowcaseMode;
  });
  els.catalogPanel.querySelector(".catalog-artwork-controls:not(.catalog-model-controls)")?.classList.toggle("is-visible", state.aniilogShowcaseMode);
  document.querySelector(".catalog-mobile-sticky-identity")?.classList.toggle("is-showcase", state.aniilogShowcaseMode);
  if (record) record.setAttribute("aria-label", state.aniilogShowcaseMode ? "Aniimo artwork showcase" : "Aniilog entry");
  applyArtworkHidden();
  artworkExitBar().hidden = !state.aniilogShowcaseMode;
}

// Artwork mode hides the page's own header (and the button that opened it), so it carries its own way out: a Back
// button in the corner, and Esc.
let artworkExit = null;
function artworkExitBar() {
  if (artworkExit) return artworkExit;
  artworkExit = document.createElement("div");
  artworkExit.className = "catalog-artwork-exit";
  artworkExit.hidden = true;
  const back = document.createElement("button");
  back.type = "button";
  back.className = "catalog-artwork-exit-button";
  back.textContent = "← Back";
  back.title = "Back to the Aniilog entry (Esc)";
  back.addEventListener("click", () => setAniilogShowcaseMode(false));
  artworkExit.append(back);
  document.body.append(artworkExit);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.aniilogShowcaseMode && !event.defaultPrevented) setAniilogShowcaseMode(false);
  });
  return artworkExit;
}

// ---- View Model: the released Aniimo's live 3D model in place of the page UI.
// The model loads only after the button is pressed (the page never waits on
// it); leaving the mode removes the frame and keeps the same Aniimo selected.

// Developer Mode only: unreleased models from the viewer's signed-in pages (/dev/stage4/). Their Aniilog entry
// comes from the Developer Mode overlay and carries view_model {appearances}, so nothing
// about them ships in public files. The frame is signed in with a one-use ticket posted into it
// (redeem-embed); that sign-in lasts 15 minutes, after which the frame is signed in again.
const DEV_VIEW_MODEL_PATH = "/dev/stage4/player-3846247/frame-player.html";
const DEV_VIEW_MODEL_REDEEM_PATH = "/qa/current3634150/redeem-embed";
const DEV_VIEW_MODEL_SESSION_MS = 14 * 60 * 1000;
let devViewModelSignedInAt = 0;

function devViewModel(entry) {
  const model = entry?.view_model;
  if (!isDeveloperOverlayEntry(entry) || !developerContentAllowed() || !model || typeof model !== "object") return null;
  return Array.isArray(model.appearances) ? model : null;
}

function devViewModelUrl(entry, appearance) {
  const url = new URL(`${VIEW_MODEL_ORIGIN}${DEV_VIEW_MODEL_PATH}`);
  url.searchParams.set("choice", `${entry.form_id}:${appearance}`);
  url.searchParams.set("embed", "1");
  return url.href;
}

// Posts a fresh one-use ticket into the frame; resolves once the frame has loaded the signed-in page.
async function signInDevViewModelFrame(frame) {
  const response = await apiFetch("/dev-preview/ticket", { method: "POST" });
  if (!response.ok) throw new Error("Developer preview ticket unavailable");
  const { ticket } = await response.json();
  if (!/^[A-Za-z0-9_-]{32,128}\.[A-Za-z0-9_-]{43}$/u.test(String(ticket || ""))) throw new Error("Developer preview ticket invalid");
  if (!frame.isConnected) return false;
  const loaded = new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
  const form = document.createElement("form");
  form.method = "POST";
  form.action = `${VIEW_MODEL_ORIGIN}${DEV_VIEW_MODEL_REDEEM_PATH}`;
  form.target = frame.name;
  form.hidden = true;
  const input = document.createElement("input");
  input.type = "hidden";
  input.name = "ticket";
  input.value = ticket;
  form.append(input);
  document.body.append(form);
  form.submit();
  form.remove();
  await loaded;
  devViewModelSignedInAt = Date.now();
  return frame.isConnected;
}

function viewModelAppearances(entry) {
  if (!VIEW_MODEL_ORIGIN) return [];
  const dev = devViewModel(entry);
  if (dev) return dev.appearances.filter((item) => Array.isArray(item) && typeof item[0] === "string" && typeof item[1] === "string");
  if (!VIEW_MODEL_CATALOG?.forms) return [];
  const list = VIEW_MODEL_CATALOG.forms[String(entry?.form_id ?? "")];
  return Array.isArray(list) ? list : [];
}

// Umbral looks (common-umbral, style-NN-umbral) belong to the form's Umbral form, which the Form menu lists on its own.
const VIEW_MODEL_UMBRAL_OPTION = "~umbral";
const isUmbralLook = (value) => /(?:^|-)umbral$/u.test(String(value));
const viewModelHasUmbral = (appearances) => appearances.some(([value]) => isUmbralLook(value));

function viewModelIsUmbral(entry, appearances = viewModelAppearances(entry)) {
  return Boolean(state.aniilogModelUmbral[String(entry?.form_id ?? "")]) && viewModelHasUmbral(appearances);
}

// The looks the Rarity / appearance menu offers for the form as picked: its Umbral looks or all the others.
function viewModelFormLooks(entry, appearances = viewModelAppearances(entry)) {
  const umbral = viewModelIsUmbral(entry, appearances);
  return appearances.filter(([value]) => isUmbralLook(value) === umbral);
}

// Inside the Umbral form the menu drops the "Umbral · " prefix (the form already says it): Common, Sparkling Prototype, ...
function viewModelLookLabel(value, label) {
  if (!isUmbralLook(value)) return label;
  return value === "common-umbral" ? "Common" : String(label).replace(/^Umbral · /u, "");
}

const VIEW_MODEL_OUTFIT_SLOTS = ["colour", "wings", "headwear", "body"];

// The outfit menus of a form whose look is picked per slot, or null (always null for a Developer Mode model).
function viewModelOutfits(entry) {
  if (!VIEW_MODEL_ORIGIN || devViewModel(entry)) return null;
  const outfits = VIEW_MODEL_OUTFITS?.forms?.[String(entry?.form_id ?? "")];
  return outfits && VIEW_MODEL_OUTFIT_SLOTS.every((slot) => outfits[slot]?.length) ? outfits : null;
}

// The outfit picked for a form: each slot's id (the first, the default, until one is picked) and Sparkling on or off.
function viewModelOutfitFor(entry, outfits = viewModelOutfits(entry)) {
  const picked = state.aniilogModelOutfit[String(entry?.form_id ?? "")] || {};
  const outfit = { sparkling: Boolean(picked.sparkling && outfits?.sparkling) };
  for (const slot of VIEW_MODEL_OUTFIT_SLOTS) {
    const ids = outfits[slot].map(([id]) => id);
    outfit[slot] = ids.includes(picked[slot]) ? picked[slot] : ids[0];
  }
  return outfit;
}

function viewModelAppearanceFor(entry, appearances = viewModelAppearances(entry)) {
  const formId = String(entry?.form_id ?? "");
  const outfits = viewModelOutfits(entry);
  if (outfits) {
    // The viewer's outfit choice o<colour>-<wings>-<headwear>-<body>[-f]; all defaults is the common look.
    const outfit = viewModelOutfitFor(entry, outfits);
    const ids = VIEW_MODEL_OUTFIT_SLOTS.map((slot) => outfit[slot]);
    if (!outfit.sparkling && VIEW_MODEL_OUTFIT_SLOTS.every((slot, i) => ids[i] === outfits[slot][0][0])) return "common";
    return `o${ids.join("-")}${outfit.sparkling ? "-f" : ""}`;
  }
  const looks = viewModelFormLooks(entry, appearances);
  const wanted = state.aniilogModelAppearance[formId];
  if (looks.some(([value]) => value === wanted)) return wanted;
  if (viewModelIsUmbral(entry, appearances)) return looks.some(([value]) => value === "common-umbral") ? "common-umbral" : looks[0][0];
  // Start from the appearance the artwork shows when the model has it.
  const artwork = /^sparkling-(\d\d)$/u.exec(String(state.aniilogAppearanceSelection[formId] ?? entry?.showcase_media?.id ?? ""));
  const fromArtwork = artwork ? `style-${artwork[1]}` : "common";
  return looks.some(([value]) => value === fromArtwork) ? fromArtwork : looks[0]?.[0] ?? "common";
}

// The 3D viewer's loading stages, in order, with the percentage each one ends at, for a viewer that
// reports {type: "progress", stage, pct, bytes}. The stage 4 viewer sends none, so the loader just loops
// from "loading" until "shown".
const VIEW_MODEL_STAGES = [
  ["Downloading model data", 70],
  ["Compiling shaders", 75],
  ["Preparing the scene", 88],
  ["Rendering first frames", 100],
];

// One View Model frame for the whole visit (released models; Developer Mode keeps a frame per model). The page re-renders
// on every Aniimo, look or outfit change, which used to throw the frame away and start the viewer cold each time
// (~8 s: most of it is the browser compiling the model's shaders). The dock lives outside the re-rendered panel:
// a new model is a {type: "show"} message to the open viewer, which keeps what it already compiled and downloaded.
// While no model is shown it is paused (opacity 0, no frames drawn). On desktop it starts loading an Aniimo's model
// once its page has been open a moment, so View Model shows it at once. On a phone no model is loaded ahead (a model
// is several MB of mobile data); there the viewer only gets the model's shaders ready (viewModelDockPrepare).
const VIEW_MODEL_PRELOAD_MS = 1500;
const viewModelDock = { el: null, frame: null, ready: false, choice: "", state: "", host: null, switched: false, preloadTimer: 0 };

// The part of the page an open model is seen in: right of the list, below the top bar (its menus take more rows on some
// forms and in small windows), above the phone tabs. The dock and the page's own host both take it from these variables
// (styles.css). A model loaded ahead has no bar to measure yet: it takes the height the last one had, a form with the
// outfit menus that of the last such form.
const viewModelPlace = { bars: [80, 80], watch: null };

function placeViewModel() {
  const root = document.documentElement;
  const set = (name, px) => root.style.setProperty(name, `${Math.max(0, Math.round(px))}px`);
  set("--model-left", els.mapPanel.getBoundingClientRect().left);
  set("--model-bottom", document.getElementById("bottomTabs")?.offsetHeight || 0);
  const bar = els.catalogPanel.querySelector(".catalog-heading");
  const kind = bar?.querySelector(".has-outfit-menus") ? 1 : 0;
  if (state.aniilogModelMode && bar?.offsetHeight) viewModelPlace.bars[kind] = bar.offsetHeight;
  // (the bar's panel is zoomed on big screens; offsetHeight is without the zoom in every browser)
  set("--model-top", viewModelPlace.bars[kind] * (Number(getComputedStyle(root).getPropertyValue("--ui-scale")) || 1));
}

// While a model is open: the bar wraps, the list folds away, the window turns.
function watchViewModelPlace(on) {
  viewModelPlace.watch?.disconnect();
  if (!on) return;
  placeViewModel();
  if (!("ResizeObserver" in window)) return;
  viewModelPlace.watch ||= new ResizeObserver(() => { if (state.aniilogModelMode) placeViewModel(); });
  for (const node of [els.mapPanel, els.catalogPanel.querySelector(".catalog-heading"), document.getElementById("bottomTabs")]) {
    if (node) viewModelPlace.watch.observe(node);
  }
}

function viewModelSend(message) {
  viewModelDock.frame?.contentWindow?.postMessage({ source: "aniilogs-site", ...message }, VIEW_MODEL_ORIGIN);
}

function viewModelDockMessage(event) {
  const dock = viewModelDock;
  const message = event.data;
  if (!dock.frame || event.origin !== VIEW_MODEL_ORIGIN || event.source !== dock.frame.contentWindow || message?.source !== "aniilogs-viewer") return;
  if (message.type === "state") {
    if (message.state === "ready") {
      dock.ready = true;
      if (!dock.host) viewModelSend({ type: "pause" });
      return;
    }
    // (the viewer has got an Aniimo's shaders ready, viewModelDockPrepare: no look, nothing to show)
    if (message.state === "prepared") return;
    // (a frame that failed while it only prepared is not asked for a look: View Model opens a frame of its own)
    if (message.state === "failed" && !dock.choice) { dock.ready = false; return; }
    // a look the open viewer can't switch to: it keeps the old one and says so; start it fresh in a new frame once
    if (message.state === "failed" && dock.switched && message.choice === dock.choice) {
      dock.switched = false;
      viewModelDockLoad(dock.choice);
      return;
    }
    if (message.choice && message.choice !== dock.choice) return;   // (a look switched away from)
    dock.state = message.state;
  } else if (message.choice && message.choice !== dock.choice) return;
  // (the menus the shown look offers: kept for a page that attaches after a preload)
  if (message.type === "options") dock.options = message;
  dock.host?.onViewerMessage(message);
}

// prepare: the frame opens without a look (viewModelDockPrepare); its first look then comes by {type: "show"}.
function viewModelDockLoad(choice, { prepare = false } = {}) {
  const dock = viewModelDock;
  if (!dock.el) {
    dock.el = document.createElement("div");
    dock.el.className = "catalog-model-dock";
    document.body.prepend(dock.el);
    window.addEventListener("message", viewModelDockMessage);
  }
  dock.frame?.remove();
  const url = new URL(`${VIEW_MODEL_ORIGIN}${VIEW_MODEL_PATH}`);
  url.searchParams.set(prepare ? "prepare" : "choice", choice);
  url.searchParams.set("embed", "1");
  const frame = document.createElement("iframe");
  frame.className = "catalog-model-frame";
  frame.title = "Aniimo 3D model";
  frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
  frame.setAttribute("allow", "webgpu");
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.src = url.href;
  dock.el.append(frame);
  Object.assign(dock, { frame, ready: false, choice: prepare ? "" : choice, state: prepare ? "" : "loading", switched: false, options: null });
}

// Phones: View Model's wait is mostly the browser compiling shaders. Once an Aniimo's page has been open a moment the
// viewer gets them ready without loading the model: it starts, and compiles the shaders of the scene every model stands
// in (about 1.3 MB, once a visit) and of this Aniimo's own model (from a short list of them: 20-190 KB an Aniimo), where a
// model is 3-15 MB. The first Aniimo's page opens the frame with ?prepare=<choice> in place of ?choice; the frame stays
// for the visit, and every later page asks it with {type: "prepare", choice} (not for the look it holds already). A
// viewer that does not know the address answers Not found and never says "ready" - View Model then opens a frame of its
// own, as before - and one that does not know the message ignores it.
function viewModelDockPrepare(choice) {
  const dock = viewModelDock;
  if (!dock.frame) viewModelDockLoad(choice, { prepare: true });
  else if (dock.ready && dock.choice !== choice) viewModelSend({ type: "prepare", choice });
}

// Not when the visitor asked to save data or is on a very slow connection, and not without WebGPU (the viewer then shows a
// still picture: nothing to compile).
function viewModelPrepareAllowed() {
  const connection = navigator.connection;
  return "gpu" in navigator && !connection?.saveData && !/(^|-)2g$/u.test(connection?.effectiveType || "");
}

// The dock shows `choice`: the look already there, a switch inside the open viewer, or a new frame (none yet, or the
// viewer has not said "ready").
function viewModelDockShow(choice) {
  const dock = viewModelDock;
  if (dock.frame && dock.choice === choice) return;
  if (dock.frame && dock.ready) {
    Object.assign(dock, { choice, state: "loading", switched: true, options: null });
    viewModelSend({ type: "show", choice });
    return;
  }
  viewModelDockLoad(choice);
}

// The dock's model leaves the screen and stops drawing; its frame stays open for the next View Model.
function releaseViewModelDock() {
  const dock = viewModelDock;
  dock.host = null;
  if (dock.el) delete dock.el.dataset.on;
  viewModelSend({ type: "pause" });
}

// Desktop only (a model is ~20-40 MB; phones load it on View Model), and not when the visitor asked to save data.
function viewModelPreloadAllowed() {
  return window.matchMedia?.("(pointer: fine) and (min-width: 900px)")?.matches && !navigator.connection?.saveData;
}

function attachViewModel(record, entry, appearances) {
  if (!record || !appearances.length) return;
  const formId = String(entry.form_id ?? "");
  const host = document.createElement("div");
  host.className = "catalog-model-viewer";
  host.setAttribute("role", "group");
  host.setAttribute("aria-label", `${entry.name} ${entry.form_label || ""} 3D model`.replace(/\s+/gu, " ").trim());
  const status = document.createElement("p");
  status.className = "catalog-model-status";
  status.setAttribute("role", "status");
  status.hidden = true;
  // The aLogs loader, shown while the model loads (data-state="loading"). Each of the viewer's
  // loading stages is one section: the HP arc follows its percentage, the break bar the stage.
  const loading = document.createElement("div");
  loading.className = "catalog-model-loading";
  const loaderArt = document.createElement("div");
  loaderArt.className = "catalog-model-loader";
  const loadingText = document.createElement("p");
  loadingText.className = "catalog-model-loading-text";
  loadingText.setAttribute("aria-live", "polite");
  loading.append(loaderArt, loadingText);
  const loader = window.AlogsLoader?.create(loaderArt, { sections: VIEW_MODEL_STAGES.length });
  host.append(status, loading);
  record.append(host);
  let frame = null;
  let carryPending = false;
  const devModel = devViewModel(entry);
  let devRetried = false;
  const setStatus = (text) => { status.textContent = text; status.hidden = !text; };
  let lastProgress = null;
  const resetLoading = () => { lastProgress = null; loader?.loop(); loadingText.textContent = "Loading model"; };
  const showProgress = (message) => {
    const pct = Math.min(100, Math.max(0, Number(message.pct) || 0));
    const index = Math.max(0, VIEW_MODEL_STAGES.findIndex(([label]) => label === message.stage));
    const start = index ? VIEW_MODEL_STAGES[index - 1][1] : 0;
    const end = VIEW_MODEL_STAGES[index][1];
    // The viewer's percentage also creeps on a timer, so while downloading only new bytes
    // count as movement; a stalled download leaves the loader still.
    const active = !lastProgress || message.stage !== lastProgress.stage
      || (index === 0 ? Number(message.bytes) !== lastProgress.bytes : pct !== lastProgress.pct);
    lastProgress = { stage: message.stage, bytes: Number(message.bytes), pct };
    loader?.set({ done: index, section: (pct - start) / (end - start), total: pct / 100, active });
    const mb = Number(message.bytes) > 0 ? ` · ${(Number(message.bytes) / 1048576).toFixed(1)} MB` : "";
    loadingText.textContent = `${message.stage || "Loading model"} ${Math.round(pct)}%${mb}`;
  };
  // the viewer's messages: from the dock (released models, viewModelDockMessage) or this host's own Developer Mode frame
  const onViewerMessage = (message) => {
    if (message.type === "state") {
      // The viewer says "ready" once, before its first model; the page is already showing the loader then.
      if (message.state === "ready") return;
      // A Developer Mode frame whose 15-minute sign-in ran out: sign in again once.
      if (message.state === "failed" && devModel && !devRetried) {
        devRetried = true;
        devViewModelSignedInAt = 0;
        host.stop();
        host.start({ keepRetry: true });
        return;
      }
      if (message.state === "loading" && host.dataset.state !== "loading") resetLoading();
      // "poster": the viewer shows the look's exact first frame as a still while the live model gets ready (it takes
      // over in place); the loader comes down now instead of at "shown"
      host.dataset.state = message.state;
      if (!devModel && viewModelDock.el) viewModelDock.el.dataset.state = message.state;
      // still: a browser without WebGPU gets the model's picture instead of the 3D view; that is not a failure.
      setStatus(message.state === "failed" ? "This model could not be loaded right now."
        : message.state === "shown" && message.still ? "A still picture: the 3D view needs a browser with WebGPU (recent Chrome, Edge, or Safari)." : "");
    } else if (message.type === "progress") {
      showProgress(message);
    } else if (message.type === "options") {
      els.catalogPanel.querySelector(".catalog-model-controls")?.updateViewerOptions?.(message);
      // The address (and a copied link) follows the gender and animation the viewer says it shows.
      host.shown = { gender: String(message.gender ?? ""), motion: String(message.motion ?? "") };
      syncViewModelAddress();
      // The gender and animation picked earlier carry over to the next model when it has them: once per
      // model, on its first options (a motion change sends options again, first with the motion reset).
      if (!carryPending) return;
      carryPending = false;
      const wantGender = state.aniilogModelGender;
      if (wantGender && wantGender !== message.gender && (message.genders || []).some((g) => g.value === wantGender)) host.control({ gender: wantGender });
      const wantMotion = state.aniilogModelMotion;
      if (wantMotion && wantMotion !== message.motion && (message.motions || []).some((m) => m.value === wantMotion)) host.control({ motion: wantMotion });
    }
  };
  const onMessage = (event) => {
    const message = event.data;
    if (!frame || event.origin !== VIEW_MODEL_ORIGIN || event.source !== frame.contentWindow || message?.source !== "aniilogs-viewer") return;
    onViewerMessage(message);
  };
  host.onViewerMessage = onViewerMessage;
  host.entry = entry;
  host.shown = null;
  host.start = ({ keepRetry = false } = {}) => {
    if (frame || !record.isConnected) return;
    if (!keepRetry) devRetried = false;
    host.shown = null;
    carryPending = true;
    const appearance = viewModelAppearanceFor(entry, appearances);
    if (!devModel) {
      // released models: the dock's one frame (see viewModelDock)
      const dock = viewModelDock;
      clearTimeout(dock.preloadTimer);
      dock.host = host;
      frame = true;   // (started: stop() undoes it)
      viewModelDockShow(`${formId}:${appearance}`);
      dock.el.dataset.on = "1";
      viewModelSend({ type: "resume" });
      const now = dock.state === "poster" || dock.state === "shown" ? dock.state : "loading";
      resetLoading();
      host.dataset.state = now;
      dock.el.dataset.state = now;
      if (dock.options) onViewerMessage(dock.options);
      return;
    }
    // A Developer Mode model has a frame of its own in this page. The dock may still show the released model that
    // was open before it (the page of that Aniimo is replaced, its host never stopped): without this both models
    // were on screen at once, the new one over the old.
    releaseViewModelDock();
    // The stage 4 viewer (released looks only, no sign-in); it picks desktop or phone lighting itself.
    const url = new URL(`${VIEW_MODEL_ORIGIN}${VIEW_MODEL_PATH}`);
    url.searchParams.set("choice", `${formId}:${appearance}`);
    url.searchParams.set("embed", "1");
    frame = document.createElement("iframe");
    frame.className = "catalog-model-frame";
    frame.title = `${entry.name} ${entry.form_label || ""} 3D model`.replace(/\s+/gu, " ").trim();
    frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
    frame.setAttribute("allow", "webgpu");
    frame.setAttribute("referrerpolicy", "no-referrer");
    resetLoading();
    host.dataset.state = "loading";
    window.addEventListener("message", onMessage);
    if (!devModel) {
      frame.src = url.href;
      host.prepend(frame);
      return;
    }
    const devFrame = frame;
    devFrame.name = `aniilogs-dev-model-${Math.random().toString(36).slice(2)}`;
    host.prepend(devFrame);
    const target = devViewModelUrl(entry, appearance);
    const fresh = Date.now() - devViewModelSignedInAt < DEV_VIEW_MODEL_SESSION_MS;
    (fresh ? Promise.resolve(true) : signInDevViewModelFrame(devFrame))
      .then((ok) => { if (ok && frame === devFrame) devFrame.src = target; })
      .catch(() => {
        if (frame !== devFrame) return;
        host.dataset.state = "failed";
        setStatus("This model could not be loaded right now.");
      });
  };
  host.stop = () => {
    if (!devModel) {
      // the dock's frame stays open (paused) for the next View Model
      if (viewModelDock.host === host) releaseViewModelDock();
      frame = null;
      host.shown = null;
      delete host.dataset.state;
      setStatus("");
      return;
    }
    window.removeEventListener("message", onMessage);
    frame?.remove();
    frame = null;
    host.shown = null;
    delete host.dataset.state;
    setStatus("");
  };
  host.control = (change) => {
    if (!devModel) { if (viewModelDock.host === host) viewModelSend({ type: "control", ...change }); return; }
    if (frame?.contentWindow) frame.contentWindow.postMessage({ source: "aniilogs-site", type: "control", ...change }, VIEW_MODEL_ORIGIN);
  };
  // Desktop: this Aniimo's model starts loading in the hidden dock once its page has been open a moment (not while
  // another model is on screen: that one keeps the dock)
  if (!devModel && !state.aniilogModelMode && viewModelPreloadAllowed()) {
    clearTimeout(viewModelDock.preloadTimer);
    viewModelDock.preloadTimer = setTimeout(() => {
      if (!record.isConnected || viewModelDock.host || state.aniilogModelMode) return;
      placeViewModel();
      viewModelDockShow(`${formId}:${viewModelAppearanceFor(entry, appearances)}`);
      if (viewModelDock.ready) viewModelSend({ type: "pause" });
    }, VIEW_MODEL_PRELOAD_MS);
  } else if (!devModel && !state.aniilogModelMode && viewModelPrepareAllowed()) {
    // Phones and small windows: only this Aniimo's shaders are got ready, no model is loaded (viewModelDockPrepare)
    clearTimeout(viewModelDock.preloadTimer);
    viewModelDock.preloadTimer = setTimeout(() => {
      if (!record.isConnected || viewModelDock.host || state.aniilogModelMode) return;
      placeViewModel();
      viewModelDockPrepare(`${formId}:${viewModelAppearanceFor(entry, appearances)}`);
    }, VIEW_MODEL_PRELOAD_MS);
  }
}

// ---- View Model links (view-model-link.js): ?aniimo=<id>&model=1&look=...&gender=...&motion=...
// A link's settings, put where the View Model menus keep theirs (the model reads them as it loads).
function applyViewModelRequest(formId, request) {
  const id = String(formId || "");
  if (!id || !request?.open || !VIEW_MODEL_LINK) return;
  if (request.look) {
    const outfit = VIEW_MODEL_LINK.outfit(request.look);
    if (outfit) state.aniilogModelOutfit[id] = outfit;
    else {
      // "common" on a form with outfits is its default outfit.
      if (request.look === "common") delete state.aniilogModelOutfit[id];
      state.aniilogModelAppearance[id] = request.look;
      state.aniilogModelUmbral[id] = VIEW_MODEL_LINK.isUmbral(request.look);
    }
  }
  if (request.gender) state.aniilogModelGender = request.gender;
  if (request.motion) state.aniilogModelMotion = request.motion;
}

// What the shown model is: its look as the site asked for it, and the gender and animation the viewer reports
// (until it has reported them, the ones picked or asked for).
function viewModelLinkSettings(viewer) {
  return {
    look: viewModelAppearanceFor(viewer.entry),
    gender: viewer.shown?.gender ?? state.aniilogModelGender,
    motion: viewer.shown?.motion ?? state.aniilogModelMotion,
  };
}

// The address matches what's shown (replaceState: opening, closing or changing the model isn't a new page).
function syncViewModelAddress() {
  if (!VIEW_MODEL_LINK || state.sidebarView !== "aniilog") return;
  const viewer = els.catalogPanel.querySelector(".catalog-model-viewer");
  const open = state.aniilogModelMode && viewer?.entry && !devViewModel(viewer.entry);
  const url = VIEW_MODEL_LINK.apply(new URL(window.location.href), open ? { open: true, ...viewModelLinkSettings(viewer) } : { open: false });
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
}

async function copyViewModelLink(button) {
  const viewer = els.catalogPanel.querySelector(".catalog-model-viewer");
  if (!viewer?.entry) return;
  // On the site's own domain (linkOrigin), like the site's other share links; this page's origin without one.
  const origin = String(SITE_CONFIG.linkOrigin || window.location.origin).replace(/\/+$/u, "");
  const link = VIEW_MODEL_LINK.build(origin, viewer.entry.form_id, viewModelLinkSettings(viewer));
  if (!link) return;
  try {
    await navigator.clipboard.writeText(link);
  } catch {
    window.prompt("Copy this link:", link);
    return;
  }
  button.textContent = "Link copied";
  button.dataset.state = "copied";
  window.clearTimeout(button.resetTimer);
  button.resetTimer = window.setTimeout(() => {
    button.textContent = "Copy link";
    delete button.dataset.state;
  }, 2000);
}

function setAniilogModelMode(enabled) {
  const on = Boolean(enabled) && state.sidebarView === "aniilog"
    && Boolean(els.catalogPanel.querySelector(".catalog-model-viewer"));
  if (on && state.aniilogShowcaseMode) setAniilogShowcaseMode(false);
  state.aniilogModelMode = on;
  const record = els.catalogPanel.querySelector(".catalog-aniilog-record");
  const showcase = state.aniilogShowcaseMode;
  document.body.classList.toggle("aniilog-artwork-mode", on || showcase);
  document.body.classList.toggle("aniilog-model-mode", on);
  record?.classList.toggle("is-showcase", on || showcase);
  record?.classList.toggle("is-model-view", on);
  els.catalogPanel.classList.toggle("is-aniilog-showcase", on || showcase);
  const modelButton = els.catalogPanel.querySelector(".catalog-model-button");
  if (modelButton) {
    modelButton.textContent = on ? "Back to Aniilog UI" : "View Model";
    modelButton.setAttribute("aria-pressed", String(on));
  }
  const modelControls = els.catalogPanel.querySelector(".catalog-model-controls");
  modelControls?.classList.toggle("is-visible", on);
  modelControls?.querySelectorAll(".catalog-showcase-variant-select").forEach((select) => {
    select.hidden = !on;
  });
  if (on) els.catalogPanel.querySelector(".catalog-artwork-controls:not(.catalog-model-controls)")?.classList.remove("is-visible");
  // (after the bar has its menus: the model starts at the size of the space they leave)
  watchViewModelPlace(on);
  const viewer = record?.querySelector(".catalog-model-viewer");
  if (on) viewer?.start();
  else viewer?.stop();
  document.querySelector(".catalog-mobile-sticky-identity")?.classList.toggle("is-showcase", on || showcase);
  if (record && on) record.setAttribute("aria-label", "Aniimo 3D model");
  syncViewModelAddress();
  applyArtworkHidden();
  // The form header is hidden in View Model and shown again on exit: the phones' pinned copy of it follows.
  scheduleMobileCatalogStickyIdentity();
}

function removeMobileCatalogStickyIdentity() {
  document.querySelector(".catalog-mobile-sticky-identity")?.remove();
  document.querySelectorAll(".catalog-identity.is-under-sticky").forEach((node) => node.classList.remove("is-under-sticky"));
}

function syncMobileCatalogStickyIdentity() {
  const view = state.sidebarView;
  const recordSelector = view === "aniilog" ? ".catalog-aniilog-record" : ".catalog-itemlog-record";
  const identity = els.catalogPanel.querySelector(
    `${recordSelector} > .catalog-identity, ${recordSelector} > .catalog-itemlog-hero > .catalog-identity`,
  );
  const stickyEnabled = (view === "aniilog" || view === "itemlog")
    && !els.catalogPanel.hidden;
  if (!identity || !stickyEnabled) {
    removeMobileCatalogStickyIdentity();
    return;
  }
  const identityRect = identity.getBoundingClientRect();
  const recordRect = identity.closest(recordSelector)?.getBoundingClientRect();
  // A header that isn't drawn (View Model hides it; its name sits in the top bar) has a 0x0 box at the top, which
  // is not "scrolled past": a copy made then would keep View Model's buttons and show up over the page on exit.
  const isStuck = (identityRect.width > 0 || identityRect.height > 0)
    && identityRect.top <= 0
    && Boolean(recordRect && recordRect.bottom > identityRect.height + 1);
  if (!isStuck) {
    removeMobileCatalogStickyIdentity();
    return;
  }
  let stickyIdentity = document.querySelector(".catalog-mobile-sticky-identity");
  if (stickyIdentity && stickyIdentity.dataset.catalogEntryId !== identity.dataset.catalogEntryId) {
    stickyIdentity.remove();
    stickyIdentity = null;
  }
  if (!stickyIdentity) {
    stickyIdentity = identity.cloneNode(true);
    stickyIdentity.classList.remove("is-under-sticky");
    stickyIdentity.querySelectorAll("img").forEach((image) => { image.loading = "eager"; });
    stickyIdentity.classList.add("catalog-mobile-sticky-identity", `catalog-mobile-sticky-${view}`, "is-stuck");
    const stickyEyebrow = stickyIdentity.querySelector(".catalog-eyebrow");
    const stickyName = stickyIdentity.querySelector("h2");
    const stickyActions = stickyIdentity.querySelector(".catalog-identity-actions");
    // The Item-log's tag is already on the category line; the sticky header puts it first either way.
    const stickyQuality = stickyActions?.querySelector(".catalog-quality") || stickyEyebrow?.querySelector(".catalog-quality");
    if (stickyEyebrow && stickyQuality) stickyEyebrow.prepend(stickyQuality);
    if (stickyName && stickyEyebrow) stickyName.after(stickyEyebrow);
    if (stickyActions && !stickyActions.childElementCount) stickyActions.remove();
    const stickyLabel = stickyIdentity.querySelector(".catalog-sticky-indicator")?.textContent?.trim();
    if (stickyLabel) stickyIdentity.setAttribute("aria-label", stickyLabel);
    const stickyLocate = stickyIdentity.querySelector(".catalog-locate-button");
    const sourceLocate = identity.querySelector(".catalog-locate-button");
    if (stickyLocate && sourceLocate) {
      stickyLocate.addEventListener("click", () => sourceLocate.click());
    }
    // The cloned View Model / Hide-Show Artwork buttons press the real ones.
    stickyIdentity.querySelectorAll(".catalog-model-button, .catalog-hide-artwork-button").forEach((button) => {
      button.addEventListener("click", () => identity.querySelector(`.${button.classList[0]}`)?.click());
    });
    // So do its form chips (same order as the header's).
    const sourceForms = identity.querySelectorAll(".afp-form");
    stickyIdentity.querySelectorAll(".afp-form").forEach((button, index) => {
      button.addEventListener("click", () => sourceForms[index]?.click());
    });
    document.body.append(stickyIdentity);
  }
  stickyIdentity.classList.toggle("is-showcase", view === "aniilog" && state.aniilogShowcaseMode);
  // The real header scrolls on under the pinned copy; hide it so its buttons don’t peek out below.
  identity.classList.add("is-under-sticky");
  stickyIdentity.style.setProperty("--catalog-sticky-left", `${Math.max(0, identityRect.left)}px`);
  stickyIdentity.style.setProperty("--catalog-sticky-width", `${Math.max(0, identityRect.width)}px`);
}

function scheduleMobileCatalogStickyIdentity() {
  if (state.catalogStickyFrame) return;
  state.catalogStickyFrame = window.requestAnimationFrame(() => {
    state.catalogStickyFrame = 0;
    syncMobileCatalogStickyIdentity();
  });
}

function updateWorkspaceTabs() {
  const workspaces = {
    map: { tab: els.mapWorkspaceTab, panel: els.mapWorkspace },
    tracking: { tab: els.trackingWorkspaceTab, panel: els.trackingWorkspace },
    aniilog: { tab: els.aniilogWorkspaceTab },
    itemlog: { tab: els.itemlogWorkspaceTab },
    team: { tab: els.teamWorkspaceTab, panel: els.teamWorkspace },
  };
  Object.entries(workspaces).forEach(([view, workspace]) => {
    const selected = state.sidebarView === view;
    workspace.tab?.setAttribute("aria-selected", String(selected));
    if (workspace.tab) workspace.tab.tabIndex = selected ? 0 : -1;
    if (workspace.panel) workspace.panel.hidden = !selected;
  });

  const catalogView = isCatalogView();
  els.workspaceTabs.hidden = isFullPanelView();
  els.catalogWorkspace.hidden = !catalogView;
  if (catalogView) {
    els.catalogWorkspace.setAttribute(
      "aria-labelledby",
      state.sidebarView === "aniilog" ? "topNavAniilog" : "topNavItemlog",
    );
  }
  const fullPanelView = isFullPanelView();
  els.mapSurface.hidden = fullPanelView;
  els.catalogPanel.hidden = !catalogView;
  els.teamPanel.hidden = state.sidebarView !== "team";
  els.checklistPanel.hidden = state.sidebarView !== "checklist";
  els.mapPanel.classList.toggle("catalog-active", fullPanelView);
  document.body.classList.toggle("catalog-view-active", fullPanelView);
  els.topNavMap?.removeAttribute("aria-current");
  els.topNavAniilog?.removeAttribute("aria-current");
  els.topNavItemlog?.removeAttribute("aria-current");
  els.topNavChecklist?.removeAttribute("aria-current");
  els.topNavTeam?.removeAttribute("aria-current");
  if (state.sidebarView === "aniilog") els.topNavAniilog?.setAttribute("aria-current", "page");
  else if (state.sidebarView === "itemlog") els.topNavItemlog?.setAttribute("aria-current", "page");
  else if (state.sidebarView === "checklist") els.topNavChecklist?.setAttribute("aria-current", "page");
  else if (state.sidebarView === "team") els.topNavTeam?.setAttribute("aria-current", "page");
  else els.topNavMap?.setAttribute("aria-current", "page");
  syncBottomTabs();
  els.topNavProfiles?.removeAttribute("aria-current");
  if (els.topbarContext) {
    els.topbarContext.textContent = {
      map: "Map",
      tracking: "Map · Tracking",
      checklist: "Checklists",
      aniilog: "Aniilog",
      itemlog: "Item-log",
      team: "Team",
    }[state.sidebarView] || "Map";
  }
  if (els.sidebarTitle) {
    els.sidebarTitle.textContent = { aniilog: "AniiLogs", itemlog: "Item-Logs", team: "Team Builder" }[state.sidebarView] || "Interactive Map";
  }
  if (catalogView) {
    renderCatalogPreview();
  } else if (state.sidebarView === "team") {
    renderTeamBuilder();
    removeMobileCatalogStickyIdentity();
  } else {
    removeMobileCatalogStickyIdentity();
  }
}

function setSidebarView(view) {
  const previousView = state.sidebarView;
  const nextView = ENABLED_WORKSPACE_VIEWS.has(view) ? view : "map";
  state.sidebarView = nextView;
  if (nextView !== "aniilog" && state.aniilogShowcaseMode) setAniilogShowcaseMode(false);
  if (nextView === "aniilog") void ensureAniilogData();
  updateWorkspaceTabs();
  refreshSelectionDetails();
  updateMobileSelectionPanel();
  if (nextView === "tracking") {
    renderTracking();
    startTrackingTicker();
  } else {
    stopTrackingTicker();
    if (nextView === "checklist") renderChecklist();
  }
  if (isFullPanelView(nextView)) return;
  stabilizeViewport();
  if (isFullPanelView(previousView)) {
    window.requestAnimationFrame(() => {
      if (!isCatalogView()) refitMapView();
    });
  }
}

function setDesktopSidebarCollapsed(collapsed) {
  const nextCollapsed = Boolean(collapsed) && DESKTOP_SIDEBAR_QUERY.matches;
  state.sidebarCollapsed = nextCollapsed;
  els.appShell.classList.toggle("is-sidebar-collapsed", nextCollapsed);
  els.sidebarCollapseButton.setAttribute("aria-expanded", String(!nextCollapsed));
  els.sidebarRestoreButton.setAttribute("aria-expanded", String(!nextCollapsed));
  els.sidebarRestoreButton.hidden = !nextCollapsed;
  if (!nextCollapsed) els.sidebar.removeAttribute("aria-hidden");
  else els.sidebar.setAttribute("aria-hidden", "true");
  window.requestAnimationFrame(() => {
    stabilizeViewport();
    scheduleMapViewportFit();
  });
}

function fallbackCopyText(text) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  textarea.style.top = "0";
  document.body.append(textarea);
  textarea.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  textarea.remove();
  return copied;
}

function resetDocumentScroll() {
  if (MOBILE_LAYOUT_QUERY.matches) return;
  const scrollingElement = document.scrollingElement || document.documentElement;
  if (window.scrollX || window.scrollY) {
    window.scrollTo(0, 0);
  }
  [scrollingElement, document.documentElement, document.body].forEach((element) => {
    if (!element) return;
    if (element.scrollLeft) element.scrollLeft = 0;
    if (element.scrollTop) element.scrollTop = 0;
  });
}

function stabilizeViewport() {
  resetDocumentScroll();
  resetMapScroll();
}

function mapViewportSizeChanged(rect) {
  return Math.abs(rect.width - state.viewportWidth) > 1
    || Math.abs(rect.height - state.viewportHeight) > 1;
}

function scheduleMapViewportFit() {
  if (isCatalogView()) return;
  if (state.viewportFitFrame) return;
  state.viewportFitFrame = window.requestAnimationFrame(() => {
    state.viewportFitFrame = 0;
    if (!state.data) return;
    const rect = els.mapViewport.getBoundingClientRect();
    if (mapViewportSizeChanged(rect)) refitMapView();
    placeAreaLabels();      // (the map may be back at the size it had, with names that were made while it was away)
  });
}

// Fit the whole map, unless a locate has just focused a spot: then keep that spot centred.
function refitMapView() {
  const focus = state.lastFocus;
  if (!focus || performance.now() - focus.at > 1500) {
    fitMap();
    return;
  }
  const rect = els.mapViewport.getBoundingClientRect();
  state.viewportWidth = rect.width;
  state.viewportHeight = rect.height;
  if (focus.spawns) fitMapToSpawns(focus.spawns);
  else focusSpawn(focus.spawn);
  state.lastFocus = focus;
}

function preventControlFocus(event) {
  event.preventDefault();
}

async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the old clipboard path.
  }
  return fallbackCopyText(text);
}

async function copyDetailValue(element, value) {
  const copied = await copyText(value);
  if (!copied) return;
  window.clearTimeout(element.copyResetTimer);
  element.dataset.value = value;
  element.textContent = "Copied";
  element.classList.add("copied");
  element.copyResetTimer = window.setTimeout(() => {
    element.classList.add("returning");
    window.setTimeout(() => {
      element.textContent = element.dataset.value || value;
      element.classList.remove("copied", "returning");
    }, 130);
  }, 650);
}

function renderMapBase() {
  const map = currentMap();
  if (!map) return;
  els.mapTiles.textContent = "";
  els.mapTiles.hidden = true;
  els.mapTiles.dataset.signature = "";
  state.tileMapId = map.id;
  const unavailable = map.availability === "awaiting_current_asset";
  els.mapWorld.classList.toggle("map-world--unavailable", unavailable);
  els.mapWorld.dataset.unavailableMessage = unavailable
    ? `${map.region_label || map.label} is listed, but the current game build does not include a verified map image yet.`
    : "";
  if (unavailable) {
    els.mapImage.hidden = true;
    els.mapImage.removeAttribute("src");
    return;
  }
  els.mapImage.hidden = false;
  els.mapImage.alt = `${map.label} map`;
  delete els.mapImage.dataset.usedFallback;
  els.mapImage.src = contentUrl(map.image);
  els.mapImage.onerror = () => {
    if (currentMap()?.id !== map.id) return;
    if (!map.fallback_image || els.mapImage.dataset.usedFallback === map.id) return;
    els.mapImage.dataset.usedFallback = map.id;
    els.mapImage.src = contentUrl(map.fallback_image);
  };
  scheduleMapTileDetail();
}

function renderTeamBuilder() {
  window.AniilogsTeamBuilder?.show({
    sidebar: els.teamSidebarContent,
    panel: els.teamPanel,
    loadAniilog: ensureAniilogData,
    contentUrl,
    dataUrl: TEAM_BUILDER_DATA_URL,
    pushAddress,
    // "Import from game": the signed-in player's own Holo-Battle Sim teams, sent by aLogs as species
    signedIn: () => Boolean(state.cloudSyncAuthenticated && authSessionToken()),
    simTeams: async () => {
      const response = await apiFetch("/leaderboard/characters/sim-teams");
      if (!response.ok) throw new Error(response.status === 401 ? "Sign in to import your teams from the game." : "Couldn't get your teams from the game right now.");
      return (await response.json()).teams || [];
    },
  });
}

// ---- Addresses and Back/Forward. Opening a section or an Aniimo is a navigation: it adds one history entry
// (pushState), after saving the scroll positions of the page being left in its own entry. Small changes (typing,
// filters, a form picked in the 3D viewer) only rewrite the current entry (replaceState). Back and Forward
// (popstate) put back the section, the Aniimo, the Team Builder tab and the scroll positions.
function rememberScrollPosition() {
  try {
    const index = els.catalogSidebarContent.querySelector(".catalog-index");
    const scroll = {
      page: window.scrollY,
      catalog: els.catalogPanel.scrollTop,
      team: els.teamPanel.scrollTop,
      sidebar: els.sidebar.scrollTop,
      index: index ? index.scrollTop : null,
    };
    window.history.replaceState({ ...(window.history.state || {}), scroll }, "", window.location.href);
  } catch {
    // Only the scroll position is lost.
  }
}

function restoreScrollPosition(scroll) {
  if (!scroll) return;
  const apply = () => {
    const index = els.catalogSidebarContent.querySelector(".catalog-index");
    if (index && Number.isFinite(scroll.index)) index.scrollTop = scroll.index;
    if (Number.isFinite(scroll.catalog)) els.catalogPanel.scrollTop = scroll.catalog;
    if (Number.isFinite(scroll.team)) els.teamPanel.scrollTop = scroll.team;
    if (Number.isFinite(scroll.sidebar)) els.sidebar.scrollTop = scroll.sidebar;
    if (Number.isFinite(scroll.page) && MOBILE_LAYOUT_QUERY.matches) window.scrollTo(0, scroll.page);
  };
  // After this render, and again once lazy content (the Aniilog data, the Team Builder) has filled in.
  window.requestAnimationFrame(() => window.requestAnimationFrame(apply));
  window.setTimeout(apply, 350);
}

function pushAddress(url, historyState = null) {
  const next = new URL(url, window.location.href);
  if (next.href === window.location.href) return;
  rememberScrollPosition();
  window.history.pushState(historyState, "", next);
}

function showWorkspaceView(view, { replace = false } = {}) {
  const url = new URL(window.location.href);
  if (view === "map") url.searchParams.delete("view");
  else url.searchParams.set("view", view);
  // The Aniimo and the Team Builder tab belong to their own sections, which put them back as they render.
  url.searchParams.delete("aniimo");
  url.searchParams.delete("tab");
  VIEW_MODEL_LINK?.apply(url, { open: false });
  if (replace) window.history.replaceState({ workspaceView: view }, "", url);
  else pushAddress(url, { workspaceView: view });
  setSidebarView(view);
}

// An Aniimo by form id ("1005100", "aniimo:1005100") or by name; false when the Aniilog is off.
// An Aniilog entry id ("aniimo:1005100", or "aniimo-special:1036100" for Lunara, Helion and their evolutions) or a
// bare form id, as the form id the address carries.
function aniimoFormIdFromKey(key) {
  return String(key || "").replace(/^aniimo(?:-special)?:/u, "").trim();
}

// The Aniilog entry id of a form ("aniimo:<form id>" until the data has loaded, then the entry's own id).
function aniilogEntryIdForForm(key) {
  const id = aniimoFormIdFromKey(key);
  if (!/^\d+$/u.test(id)) return key;
  const entry = (state.aniilogData?.entries || []).find((candidate) => String(candidate?.form_id) === id);
  return entry?.id || `aniimo:${id}`;
}

function selectAniimoFromAddress(key, { scrollIndex = false } = {}) {
  const id = aniimoFormIdFromKey(key);
  if (!id || !ENABLED_WORKSPACE_VIEWS.has("aniilog")) return false;
  if (!/^\d+$/u.test(id)) {
    state.pendingAniimoName = id;
    if (state.aniilogData) resolvePendingAniimoName();
    return true;
  }
  state.pendingAniimoName = "";
  state.catalogSelection.aniilog = aniilogEntryIdForForm(id);
  if (!state.aniilogData) return true;
  // One hidden by the list's search or filters would fall back to the first match: clear them for it.
  if (!catalogEntriesForView("aniilog").some((entry) => entry.id === state.catalogSelection.aniilog)) {
    clearCatalogFiltersForShortcut("aniilog");
  }
  if (scrollIndex) {
    const entryIndex = catalogEntriesForView("aniilog").findIndex((entry) => entry.id === state.catalogSelection.aniilog);
    if (entryIndex >= 0) state.catalogIndexScroll.aniilog = Math.max(0, entryIndex * CATALOG_INDEX_ROW_HEIGHT - CATALOG_INDEX_ROW_HEIGHT);
  }
  return true;
}

// ?aniimo=<name>: the Basic Form of the Aniimo with that name (or its first form); its id then goes in the address.
function resolvePendingAniimoName() {
  const wanted = String(state.pendingAniimoName || "").trim().toLowerCase();
  if (!wanted || !state.aniilogData) return;
  state.pendingAniimoName = "";
  const forms = (state.aniilogData.entries || []).filter((entry) => String(entry?.name || "").trim().toLowerCase() === wanted);
  const entry = forms.find((form) => aniilogFormKey(form.form_key) === "basic") || forms[0];
  if (entry) selectAniimoFromAddress(entry.form_id, { scrollIndex: true });
}

// The open Aniimo's address stays in the bar (replaceState: a form picked in the viewer isn't a new page).
function syncAniimoAddress(entry) {
  if (state.sidebarView !== "aniilog" || !entry?.form_id) return;
  const url = new URL(window.location.href);
  if (url.searchParams.get("aniimo") === String(entry.form_id)) return;
  url.searchParams.set("aniimo", String(entry.form_id));
  if (url.searchParams.get("view") !== "aniilog") url.searchParams.delete("view");
  window.history.replaceState(window.history.state, "", url);
}

// A control followed by the "take me there" link (aniimo-link.js) for an entry id ("aniimo:1005100") or form id.
function aniimoLinkPair(control, id, name) {
  return window.AniilogsAniimoLink?.inline(control, String(id || "").replace(/^aniimo(?:-special)?:/u, ""), name) || control;
}

// Opens an Aniimo's page in place, as one history entry. The "take me there" links (aniimo-link.js) use it too.
function openAniimoPage(key, { scrollIndex = true } = {}) {
  const id = aniimoFormIdFromKey(key);
  if (!id || !ENABLED_WORKSPACE_VIEWS.has("aniilog")) return false;
  const url = new URL(window.AniilogsAniimoLink?.url(id) || `/explorer/?aniimo=${encodeURIComponent(id)}`, window.location.href);
  const current = new URLSearchParams(window.location.search);
  // The aLogs app's own parameters stay with the visit.
  for (const name of ["embed", "uid", "theme"]) {
    if (current.has(name)) url.searchParams.set(name, current.get(name));
  }
  pushAddress(url, { workspaceView: "aniilog", aniimo: id });
  selectAniimoFromAddress(id, { scrollIndex });
  if (state.sidebarView === "aniilog") renderCatalogPreview();
  else setSidebarView("aniilog");
  window.requestAnimationFrame(() => {
    els.catalogPanel.scrollTo({ top: 0 });
    if (MOBILE_LAYOUT_QUERY.matches) window.scrollTo(0, 0);
  });
  return true;
}

function applyAddressFromHistory(event) {
  const params = new URLSearchParams(window.location.search);
  const key = String(params.get("aniimo") || "").trim();
  const requested = params.get("view") || (key ? "aniilog" : "map");
  const view = ENABLED_WORKSPACE_VIEWS.has(requested) ? requested : "map";
  if (view === "aniilog" && key) {
    selectAniimoFromAddress(key);
    // The 3D model as that address had it: open (with its look, gender, animation) or closed.
    const request = VIEW_MODEL_LINK?.parse(params);
    if (request) {
      applyViewModelRequest(aniimoFormIdFromKey(key), request);
      state.aniilogModelMode = request.open;
      if (request.open) state.aniilogShowcaseMode = false;
    }
  }
  if (view === "team") window.AniilogsTeamBuilder?.applyAddress?.();
  setSidebarView(view);
  restoreScrollPosition(event?.state?.scroll || null);
}

// Phones: a bottom tab bar replaces the top page links (the aLogs app shows its own tabs, so it has none): four tabs
// and More (/more-tab.js), which lists the rest of the top bar's pages (Item-log and Checklists open in place).
const BOTTOM_TABS = Object.freeze([
  ["map", "Map", "/explorer/", "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Zm0 0v14m6-12v14"],
  ["aniilog", "Aniilog", "/explorer/?view=aniilog", "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4Zm0 13a3 3 0 0 1 3-3h11"],
  ["leaderboards", "Boards", "/leaderboard/", "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4ZM7 6H4a3 3 0 0 0 3 4m10-4h3a3 3 0 0 1-3 4"],
  ["team", "Team", "/explorer/?view=team", "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 20a6 6 0 0 1 12 0m-2 0a6 6 0 0 1 10-4"],
]);
let bottomMoreTab = null;                                       // the More tab, once the bar is built (more-tab.js)

// ---- Back to search on phones, in every section. The search and filters sit above the results and details, so
// once they have scrolled away a round search button floats above the bottom tabs; it (or tapping the bottom tab you
// are already on) glides back and puts the cursor in the search box. Team Builder has no search, so it goes back to
// the team list.
const PHONE_CATALOG_QUERY = "(max-width: 760px)";

function catalogSearchShortcutTarget() {
  const view = state.sidebarView;
  let node = null;
  if (view === "aniilog" || view === "itemlog") node = els.catalogSidebarContent?.querySelector(".catalog-search");
  else if (view === "checklist") node = els.checklistFilterInput;
  // On the Try-Hard Guide it goes back to the contents instead.
  else if (view === "team") node = document.getElementById("guide-contents") || document.querySelector("#teamSidebarContent .team-sidebar-heading");
  else node = document.getElementById("searchInput");
  return node && node.getClientRects().length ? node : null;
}

function returnToCatalogSearch() {
  const input = catalogSearchShortcutTarget();
  if (!input) return false;
  (input.closest("label") || input).scrollIntoView({ behavior: "smooth", block: "center" });
  if (input.matches("input")) window.setTimeout(() => input.focus({ preventScroll: true }), 380);
  return true;
}

// On phones in Team Builder the floating button is a small menu instead (like an app's quick actions): back to the
// team list, Copy team link and Make share card. It stays up there, since those buttons are far up the page.
function teamQuickActions() {
  if (state.sidebarView !== "team" || !window.matchMedia(PHONE_CATALOG_QUERY).matches) return [];
  return window.AniilogsTeamBuilder?.quickActions?.() || [];
}

function closeQuickMenu() {
  const menu = document.getElementById("quickActionMenu");
  const button = document.getElementById("catalogSearchShortcut");
  if (menu) menu.hidden = true;
  button?.setAttribute("aria-expanded", "false");
  button?.classList.remove("is-open");
}

function openQuickMenu(actions) {
  const button = document.getElementById("catalogSearchShortcut");
  let menu = document.getElementById("quickActionMenu");
  if (!menu) {
    menu = document.createElement("div");
    menu.id = "quickActionMenu";
    menu.className = "quick-action-menu";
    menu.setAttribute("role", "menu");
    document.body.append(menu);
    document.addEventListener("pointerdown", (event) => {
      if (menu.hidden || menu.contains(event.target) || button?.contains(event.target)) return;
      closeQuickMenu();
    }, true);
  }
  menu.replaceChildren();
  const note = document.createElement("p");
  note.className = "quick-action-note";
  note.setAttribute("role", "status");
  const item = (label, icon, onClick, disabled = false) => {
    const node = document.createElement("button");
    node.type = "button";
    node.className = "quick-action";
    node.setAttribute("role", "menuitem");
    node.disabled = disabled;
    node.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${icon}"/></svg><span></span>`;
    node.querySelector("span").textContent = label;
    node.addEventListener("click", onClick);
    menu.append(node);
  };
  const icons = {
    top: "M12 19V5M5 12l7-7 7 7",
    link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
    card: "M4 5h16v14H4zM8 15l3-3 2 2 3-4 2 5M8.5 9.5h.01",
  };
  item("Back to team", icons.top, () => {
    closeQuickMenu();
    returnToCatalogSearch();
  });
  actions.forEach((action) => item(action.label, icons[action.id] || icons.card, async () => {
    if (action.id === "card") closeQuickMenu();
    const result = await action.run();
    if (typeof result === "string" && result) {
      note.textContent = result;
      window.setTimeout(closeQuickMenu, 1400);
    }
  }, action.disabled));
  menu.append(note);
  menu.hidden = false;
  button?.setAttribute("aria-expanded", "true");
  button?.classList.add("is-open");
}

function updateCatalogSearchShortcut() {
  const button = document.getElementById("catalogSearchShortcut");
  if (!button) return;
  const quick = teamQuickActions().length > 0;
  if (quick) {
    button.hidden = false;
    button.dataset.mode = "menu";
    button.setAttribute("aria-label", "Quick actions");
    button.setAttribute("aria-haspopup", "menu");
    button.title = "Quick actions";
    return;
  }
  button.removeAttribute("aria-haspopup");
  if (button.dataset.mode === "menu") closeQuickMenu();
  const input = catalogSearchShortcutTarget();
  let show = false;
  if (input && window.matchMedia(PHONE_CATALOG_QUERY).matches) {
    const rect = input.getBoundingClientRect();
    // The top bar scrolls away on phones, so only count it while it is on screen.
    const bar = Math.max(0, document.querySelector(".app-topbar")?.getBoundingClientRect().bottom || 0);
    show = rect.bottom < bar || rect.top > window.innerHeight;
  }
  button.hidden = !show;
  // An up arrow when it goes back to a heading (the Guide's contents, Team Builder's other pages), a magnifier for search.
  const contents = Boolean(input) && !input.matches("input");
  button.dataset.mode = contents ? "contents" : "search";
  button.setAttribute("aria-label", input?.id === "guide-contents" ? "Back to contents" : contents ? "Back to top" : "Back to search");
  button.title = button.getAttribute("aria-label");
}

function initCatalogSearchShortcut() {
  if (document.getElementById("catalogSearchShortcut")) return;
  const button = document.createElement("button");
  button.id = "catalogSearchShortcut";
  button.type = "button";
  button.className = "catalog-search-shortcut";
  button.hidden = true;
  button.setAttribute("aria-label", "Back to search");
  button.title = "Back to search";
  button.innerHTML = '<svg class="is-search" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg>'
    + '<svg class="is-contents" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>'
    + '<svg class="is-menu" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/></svg>'
    + '<svg class="is-close" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  button.addEventListener("click", () => {
    if (button.dataset.mode !== "menu") {
      returnToCatalogSearch();
      return;
    }
    if (button.classList.contains("is-open")) {
      closeQuickMenu();
      return;
    }
    const actions = teamQuickActions();
    if (actions.length) openQuickMenu(actions);
  });
  document.body.append(button);
  let frame = 0;
  const schedule = () => {
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      updateCatalogSearchShortcut();
    });
  };
  document.addEventListener("scroll", schedule, { capture: true, passive: true });
  window.addEventListener("resize", schedule);
}

function initBottomTabs() {
  if (document.getElementById("bottomTabs")) return;
  const nav = document.createElement("nav");
  nav.id = "bottomTabs";
  nav.className = "bottom-tabs";
  nav.setAttribute("aria-label", "Sections");
  BOTTOM_TABS.forEach(([view, label, href, path]) => {
    const link = document.createElement("a");
    link.href = href;
    link.dataset.view = view;
    link.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg><span></span>`;
    link.querySelector("span").textContent = label;
    link.addEventListener("click", (event) => {
      // Tapping the tab you are already on goes back to its search, as phone apps do.
      if ((view === state.sidebarView || (view === "map" && link.getAttribute("aria-current") === "page")) && returnToCatalogSearch()) {
        event.preventDefault();
        return;
      }
      openWorkspaceFromNavigation(event, view);
    });
    nav.append(link);
  });
  document.body.append(nav);
  bottomMoreTab = window.AniilogsMoreTab?.attach(nav, {
    onPick: (view, event) => {
      if (view === state.sidebarView && returnToCatalogSearch()) { event.preventDefault(); return; }
      openWorkspaceFromNavigation(event, view);
    },
  }) || null;
  syncBottomTabs();
}

function syncBottomTabs() {
  updateCatalogSearchShortcut();
  document.querySelectorAll("#bottomTabs a").forEach((link) => {
    const active = link.dataset.view === state.sidebarView || (link.dataset.view === "map" && !["aniilog", "itemlog", "checklist", "team"].includes(state.sidebarView));
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  bottomMoreTab?.setCurrent(state.sidebarView);
}

function openWorkspaceFromNavigation(event, view) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!ENABLED_WORKSPACE_VIEWS.has(view)) return;
  event.preventDefault();
  showWorkspaceView(view);
}

function renderMapSections() {
  els.mapSectionLayer.replaceChildren();
  els.mapSectionShortcutLayer.replaceChildren();
  const map = currentMap();
  const sections = Array.isArray(map?.map_sections) ? map.map_sections : [];
  const usableSections = sections.filter((section) => (
    Array.isArray(section?.polygon)
    && section.polygon.length >= 3
    && state.data.mapsById.has(section.target_map_id)
  ));
  usableSections.forEach((section) => {
    const points = section.polygon
      .map((point) => `${clamp(Number(point.x) * 100, 0, 100)}% ${clamp(Number(point.y) * 100, 0, 100)}%`);
    const link = document.createElement("button");
    link.type = "button";
    link.className = `map-section-link${section.kind === "underground" ? " map-section-link--underground" : ""}`;
    link.style.clipPath = `polygon(${points.join(", ")})`;
    link.setAttribute("aria-label", `Open ${section.label}`);
    link.title = section.label;
    const centroid = section.polygon.reduce(
      (total, point) => ({ x: total.x + Number(point.x), y: total.y + Number(point.y) }),
      { x: 0, y: 0 },
    );
    centroid.x /= section.polygon.length;
    centroid.y /= section.polygon.length;
    const label = document.createElement("span");
    label.className = `map-section-label${section.kind === "underground" ? " map-section-label--underground" : ""}`;
    label.dataset.normalizedX = String(clamp(centroid.x, 0, 1));
    label.dataset.normalizedY = String(clamp(centroid.y, 0, 1));
    label.textContent = section.label;
    const showLabel = () => label.classList.add("is-visible");
    const hideLabel = () => label.classList.remove("is-visible");
    link.addEventListener("pointerenter", showLabel);
    link.addEventListener("pointerleave", hideLabel);
    link.addEventListener("focus", showLabel);
    link.addEventListener("blur", hideLabel);
    link.addEventListener("click", () => switchMap(section.target_map_id));
    els.mapSectionLayer.append(link);
    els.mapSectionShortcutLayer.append(label);
  });
  els.mapSectionLayer.hidden = !usableSections.length;
  els.mapSectionShortcutLayer.hidden = !usableSections.length;
  syncMapSectionPositions();
}

function undergroundLayerForCurrentMap() {
  const map = currentMap();
  const sourceCrop = map?.transform?.source_crop;
  const sections = Array.isArray(map?.map_sections) ? map.map_sections : [];
  if (!sourceCrop || !sections.length) return null;
  const plans = sections.flatMap((section) => {
    const target = state.data?.mapsById?.get(section.target_map_id);
    const crop = target?.atlas_crop;
    if (!target?.image || !crop) return [];
    const layerNumber = Number(target.layer?.layer ?? section.layer);
    const duplicateLabel = sections.some((candidate) => (
      candidate !== section && candidate.label === section.label
    ));
    const label = duplicateLabel && Number.isFinite(layerNumber)
      ? `${section.label} · Layer ${layerNumber}`
      : section.label;
    return [{
      id: section.target_map_id,
      label,
      image: target.image,
      left: Number(crop.left) - Number(sourceCrop.left),
      top: Number(crop.top) - Number(sourceCrop.top),
      width: Number(target.width),
      height: Number(target.height),
    }];
  });
  return plans.length ? { defaultPlanId: "all", plans } : null;
}

function selectedUndergroundPlanIndex(layer = undergroundLayerForCurrentMap()) {
  if (!layer?.plans?.length) return -1;
  const selectedId = state.undergroundForegroundPlans.get(state.activeMapId) || layer.defaultPlanId;
  const modes = [{ id: "all", label: "All current interiors" }, ...layer.plans];
  const selectedIndex = modes.findIndex((plan) => plan.id === selectedId);
  return selectedIndex >= 0 ? selectedIndex : 0;
}

function updateUndergroundPlanOrdering() {
  const layer = undergroundLayerForCurrentMap();
  const modes = layer?.plans?.length
    ? [{ id: "all", label: "All current interiors" }, ...layer.plans]
    : [];
  const selectedIndex = selectedUndergroundPlanIndex(layer);
  const selectedMode = modes[selectedIndex];
  const showAll = selectedMode?.id === "all";
  els.mapUndergroundLayer.querySelectorAll(".map-underground-plan").forEach((planElement) => {
    const visible = showAll || planElement.dataset.planId === selectedMode?.id;
    planElement.classList.toggle("is-foreground", visible);
    planElement.hidden = !visible;
  });

  if (!selectedMode) return;
  state.undergroundForegroundPlans.set(state.activeMapId, selectedMode.id);
  els.undergroundPlanToggleLabel.textContent = selectedMode.id === "all" ? "All" : selectedMode.label;
  const nextIndex = (selectedIndex + 1) % modes.length;
  const label = `Showing ${selectedMode.label}. Switch to ${modes[nextIndex].label}`;
  els.undergroundPlanToggle.setAttribute("aria-label", label);
  els.undergroundPlanToggle.title = label;
}

function updateUndergroundMapLayerVisibility() {
  const layer = undergroundLayerForCurrentMap();
  const visible = Boolean(layer && state.undergroundLayerVisible);
  els.mapUndergroundLayer.hidden = !visible;
  els.undergroundLayerToggle.hidden = !layer;
  els.undergroundPlanToggle.hidden = !visible || (layer?.plans?.length || 0) < 2;
  els.undergroundLayerToggle.setAttribute("aria-pressed", String(visible));
  const label = visible ? "Hide interior maps" : "Show interior maps";
  els.undergroundLayerToggle.setAttribute("aria-label", label);
  els.undergroundLayerToggle.title = label;
  if (layer) {
    // the game's cave mark: only Breezy Plains has cave entrances among its pins, the button is on every map with
    // interior maps (on Whisperwake Isles it was an empty box)
    const caveIcon = state.data?.itemsById?.get("current-poi-10600")?.icon || INTERIOR_MAPS_ICON;
    els.undergroundLayerToggleIcon.src = contentUrl(caveIcon);
  }
}

function renderUndergroundMapLayer() {
  const layer = undergroundLayerForCurrentMap();
  els.mapUndergroundLayer.replaceChildren();
  if (layer) {
    const fragment = document.createDocumentFragment();
    layer.plans.forEach((plan) => {
      const planElement = document.createElement("div");
      planElement.className = "map-underground-plan";
      planElement.dataset.planId = plan.id;
      const image = document.createElement("img");
      image.className = "map-underground-tile";
      image.src = contentUrl(plan.image);
      image.alt = "";
      image.draggable = false;
      image.setAttribute("aria-hidden", "true");
      image.style.left = `${plan.left}px`;
      image.style.top = `${plan.top}px`;
      image.style.width = `${plan.width}px`;
      image.style.height = `${plan.height}px`;
      planElement.append(image);
      fragment.append(planElement);
    });
    els.mapUndergroundLayer.append(fragment);
    updateUndergroundPlanOrdering();
  }
  updateUndergroundMapLayerVisibility();
}

function updateMobileSelectionPanel() {
  const isMobile = MOBILE_LAYOUT_QUERY.matches;
  const minimized = isMobile && state.mobileSelectionMinimized;
  const hasSelection = state.selectedSpawnIndex !== null || state.locatedPoint !== null;
  els.mobileSelectionPanel.hidden = !isMobile || !hasSelection;
  els.mobileSelectionPanel.classList.toggle("is-minimized", minimized);
  els.mobileSelectionToggle.textContent = minimized ? "+" : "-";
  els.mobileSelectionToggle.setAttribute("aria-expanded", String(!minimized));
  const label = minimized ? "Expand selection" : "Minimize selection";
  els.mobileSelectionToggle.setAttribute("aria-label", label);
  els.mobileSelectionToggle.title = label;
}

function updateDesktopSelectionPanel() {
  const minimized = state.desktopSelectionMinimized;
  els.desktopSelectionPanel.classList.toggle("is-minimized", minimized);
  els.desktopSelectionToggle.textContent = minimized ? "+" : "−";
  els.desktopSelectionToggle.setAttribute("aria-expanded", String(!minimized));
  const label = minimized ? "Expand selection" : "Minimize selection";
  els.desktopSelectionToggle.setAttribute("aria-label", label);
  els.desktopSelectionToggle.title = label;
  window.requestAnimationFrame(applyDesktopSelectionFloatingPosition);
}

function clearDesktopSelectionFloatingStyles() {
  ["left", "top", "right", "bottom"].forEach((property) => {
    els.desktopSelectionPanel.style.removeProperty(property);
  });
  els.desktopSelectionPanel.classList.remove("is-dragging");
  state.desktopSelectionDrag = null;
}

function desktopSelectionFloatingMetrics() {
  const margin = 16;
  const surfaceWidth = els.mapSurface.clientWidth;
  const surfaceHeight = els.mapSurface.clientHeight;
  const panelWidth = els.desktopSelectionPanel.offsetWidth;
  const panelHeight = els.desktopSelectionPanel.offsetHeight;
  return {
    margin,
    surfaceWidth,
    surfaceHeight,
    panelWidth,
    panelHeight,
    travelX: Math.max(0, surfaceWidth - panelWidth - margin * 2),
    travelY: Math.max(0, surfaceHeight - panelHeight - margin * 2),
  };
}

function setDesktopSelectionAnchor(clientX, clientY) {
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) {
    state.desktopSelectionAnchor = null;
    return;
  }
  const surfaceRect = els.mapSurface.getBoundingClientRect();
  state.desktopSelectionAnchor = {
    x: clientX - surfaceRect.left,
    y: clientY - surfaceRect.top,
  };
}

function positionDesktopSelectionAtAnchor(anchor) {
  const metrics = desktopSelectionFloatingMetrics();
  const gap = 18;
  let left = anchor.x + gap;
  let top = anchor.y + gap;
  if (left + metrics.panelWidth + metrics.margin > metrics.surfaceWidth) {
    left = anchor.x - metrics.panelWidth - gap;
  }
  if (top + metrics.panelHeight + metrics.margin > metrics.surfaceHeight) {
    top = anchor.y - metrics.panelHeight - gap;
  }
  return positionDesktopSelectionFloatingPanel(left, top);
}

function positionDesktopSelectionFloatingPanel(left, top) {
  const metrics = desktopSelectionFloatingMetrics();
  const clampedLeft = Math.min(metrics.margin + metrics.travelX, Math.max(metrics.margin, left));
  const clampedTop = Math.min(metrics.margin + metrics.travelY, Math.max(metrics.margin, top));
  els.desktopSelectionPanel.style.left = `${Math.round(clampedLeft)}px`;
  els.desktopSelectionPanel.style.top = `${Math.round(clampedTop)}px`;
  els.desktopSelectionPanel.style.removeProperty("right");
  els.desktopSelectionPanel.style.removeProperty("bottom");
  return {
    x: metrics.travelX ? (clampedLeft - metrics.margin) / metrics.travelX : 0,
    y: metrics.travelY ? (clampedTop - metrics.margin) / metrics.travelY : 0,
  };
}

function applyDesktopSelectionFloatingPosition() {
  if (normalizeDesktopSelectionPlacement(state.preferences.mapSelectionPlacement) !== "floating") return;
  if (MOBILE_LAYOUT_QUERY.matches || els.desktopSelectionPanel.hidden || state.desktopSelectionDrag) return;
  const metrics = desktopSelectionFloatingMetrics();
  if (state.desktopSelectionAnchor) {
    positionDesktopSelectionAtAnchor(state.desktopSelectionAnchor);
    return;
  }
  const savedPosition = normalizeSelectionFloatingPosition(state.preferences.mapSelectionFloatingPosition);
  if (savedPosition) {
    positionDesktopSelectionFloatingPanel(
      metrics.margin + metrics.travelX * savedPosition.x,
      metrics.margin + metrics.travelY * savedPosition.y,
    );
    return;
  }
  positionDesktopSelectionFloatingPanel(
    metrics.margin + metrics.travelX,
    Math.min(62, metrics.margin + metrics.travelY),
  );
}

function startDesktopSelectionDrag(event) {
  if (normalizeDesktopSelectionPlacement(state.preferences.mapSelectionPlacement) !== "floating") return;
  if (event.button !== 0 || event.target.closest("button, a, input, select, textarea")) return;
  const panelRect = els.desktopSelectionPanel.getBoundingClientRect();
  const surfaceRect = els.mapSurface.getBoundingClientRect();
  state.desktopSelectionDrag = {
    pointerId: event.pointerId,
    offsetX: event.clientX - panelRect.left,
    offsetY: event.clientY - panelRect.top,
    surfaceLeft: surfaceRect.left,
    surfaceTop: surfaceRect.top,
    position: normalizeSelectionFloatingPosition(state.preferences.mapSelectionFloatingPosition),
  };
  state.desktopSelectionAnchor = null;
  els.desktopSelectionPanel.classList.add("is-dragging");
  event.currentTarget.setPointerCapture(event.pointerId);
  event.preventDefault();
}

function moveDesktopSelectionDrag(event) {
  const drag = state.desktopSelectionDrag;
  if (!drag || drag.pointerId !== event.pointerId) return;
  drag.position = positionDesktopSelectionFloatingPanel(
    event.clientX - drag.surfaceLeft - drag.offsetX,
    event.clientY - drag.surfaceTop - drag.offsetY,
  );
  event.preventDefault();
}

function finishDesktopSelectionDrag(event) {
  const drag = state.desktopSelectionDrag;
  if (!drag || drag.pointerId !== event.pointerId) return;
  state.desktopSelectionDrag = null;
  els.desktopSelectionPanel.classList.remove("is-dragging");
  if (drag.position) {
    state.preferences.mapSelectionFloatingPosition = normalizeSelectionFloatingPosition(drag.position);
    persistLocalTracking();
  }
  if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
    event.currentTarget.releasePointerCapture(event.pointerId);
  }
}

function syncDesktopSelectionPlacement() {
  const placement = normalizeDesktopSelectionPlacement(state.preferences.mapSelectionPlacement);
  const inSidebar = placement === "sidebar";
  const floating = placement === "floating";
  state.preferences.mapSelectionPlacement = placement;
  const target = inSidebar ? els.sidebar : els.mapSurface;
  if (els.desktopSelectionPanel.parentElement !== target) target.append(els.desktopSelectionPanel);
  els.desktopSelectionPanel.dataset.placement = placement;
  els.desktopSelectionPanel.classList.toggle("is-map-overlay", !inSidebar);
  els.desktopSelectionPanel.classList.toggle("is-sidebar-placement", inSidebar);
  els.desktopSelectionPanel.classList.toggle("is-floating-placement", floating);
  if (!floating) clearDesktopSelectionFloatingStyles();
  setDesktopSelectionVisible(state.selectedSpawnIndex !== null);
  updateDesktopSelectionPanel();
  if (floating) window.requestAnimationFrame(applyDesktopSelectionFloatingPosition);
}

function setMobileSelectionMinimized(minimized) {
  state.mobileSelectionMinimized = Boolean(minimized);
  updateMobileSelectionPanel();
}

function setDesktopSelectionMinimized(minimized) {
  state.desktopSelectionMinimized = Boolean(minimized);
  updateDesktopSelectionPanel();
}

function setDesktopSelectionVisible(visible) {
  els.desktopSelectionPanel.hidden = !visible || MOBILE_LAYOUT_QUERY.matches;
}

function dismissSelection() {
  if (state.selectedPin) state.selectedPin.classList.remove("selected");
  const reopenFold = spawnOpensLuminFold(state.selectedSpawnIndex) || spawnOpensLuminFold(state.locatedSpawnIndex);
  state.selectedPin = null;
  state.selectedSpawnIndex = null;
  state.locatedPoint = null;
  state.hoveredCanvasIndex = null;
  clearLocatedSpawn();
  if (reopenFold) refreshLuminFoldPins();
  hideCanvasTooltip();
  state.mobileSelectionMinimized = true;
  state.desktopSelectionMinimized = false;
  clearSelectionDetails("No marker selected");
  setDesktopSelectionVisible(false);
  updateMobileSelectionPanel();
  if (state.canvasMode) scheduleCanvasRender();
  renderLuminRoute();
}

function clearSelectionDetails(message) {
  [els.selectionDetail, els.mobileSelectionDetail].forEach((detail) => {
    detail.className = "selection empty";
    detail.textContent = message;
  });
  updateSelectionCatalogShortcuts(null, null);
  if (message !== "No marker selected") setDesktopSelectionVisible(true);
}

function selectionCatalogKind(spawn, item) {
  if (item?.is_aniimo) return "aniilog";
  if (spawn?.document_uid || spawn?.collectible_uid) return "itemlog";
  const itemId = String(item?.item_id || "");
  if (/^\d+$/.test(itemId)) return "itemlog";
  if (/^(?:alpha_egg:\d+|elite_egg_area:\d+)$/.test(itemId)) return "itemlog";
  return "";
}

function updateSelectionCatalogShortcuts(spawn, item) {
  const view = spawn && item ? selectionCatalogKind(spawn, item) : "";
  const label = view === "aniilog" ? "Open in Aniilog" : "Open in Item-log";
  [els.selectionCatalogShortcut, els.mobileSelectionCatalogShortcut].forEach((button) => {
    if (!button) return;
    button.hidden = !view;
    button.disabled = false;
    button.dataset.catalogView = view;
    button.textContent = view ? label : "";
    button.setAttribute("aria-label", view ? label : "");
    button.title = view ? label : "";
  });
}

function setSelectionCatalogShortcutBusy(busy) {
  [els.selectionCatalogShortcut, els.mobileSelectionCatalogShortcut].forEach((button) => {
    if (!button || button.hidden) return;
    button.disabled = Boolean(busy);
  });
}

function resolveAniilogEntryForSelection(item, entries) {
  const aniimoId = String(item?.aniimo_id || "");
  const speciesName = String(item?.species_name || "").trim();
  const formKey = aniilogFormKey(item?.form_key);
  const baseIds = new Set([aniimoId]);
  if (/^\d{7}$/.test(aniimoId)) baseIds.add(aniimoId.slice(0, 5));

  return entries.find((entry) => (
    baseIds.has(String(entry?.base_id || ""))
    && aniilogFormKey(entry?.form_key) === formKey
  )) || entries.find((entry) => String(entry?.form_id || "") === aniimoId)
    || entries.find((entry) => (
      baseIds.has(String(entry?.base_id || ""))
      && aniilogFormKey(entry?.form_key) === "basic"
    )) || entries.find((entry) => (
      speciesName
      && String(entry?.name || "").trim().toLowerCase() === speciesName.toLowerCase()
      && aniilogFormKey(entry?.form_key) === "basic"
    )) || null;
}

function normalizedEggLocation(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/\bwoods\b/g, "wood")
    .replace(/\bfields\b/g, "field")
    .replace(/[^a-z0-9]+/g, "");
}

function resolveItemlogEntryForSelection(spawn, item, entries) {
  const sourceItemId = String(spawn?.document_uid || spawn?.collectible_uid || "");
  if (/^\d+$/.test(sourceItemId)) {
    const sourceEntry = entries.find((entry) => entry?.id === `item:${sourceItemId}`);
    if (sourceEntry) return sourceEntry;
  }

  const itemId = String(item?.item_id || "");
  const alphaEggId = itemId.match(/^alpha_egg:(\d+)$/)?.[1] || "";
  const directId = /^\d+$/.test(itemId)
    ? `item:${itemId}`
    : (alphaEggId ? `item:${alphaEggId}` : "");
  if (directId) {
    const direct = entries.find((entry) => entry?.id === directId);
    if (direct) return direct;
  }

  if (itemId.startsWith("elite_egg_area:")) {
    const spawnLocations = [
      spawn?.large_area_name,
      spawn?.level_area_name,
      spawn?.area_name,
    ].map(normalizedEggLocation).filter(Boolean);
    const itemLocations = (Array.isArray(item?.area_names) ? item.area_names : [])
      .map(normalizedEggLocation)
      .filter(Boolean);
    const matchesLocation = (locations) => entries.find((entry) => (
      entry?.name === "Elite Egg"
      && locations.includes(normalizedEggLocation(entry?.egg_location))
    ));
    return matchesLocation(spawnLocations) || matchesLocation(itemLocations) || null;
  }
  return null;
}

function clearCatalogFiltersForShortcut(view) {
  state.catalogSearch[view] = "";
  state.catalogCategory[view] = "all";
  if (view === "aniilog") {
    ["classes", "elements", "homeland", "stages", "forms", "skillTags"].forEach((name) => aniilogFilterSet(name).clear());
    state.aniilogFilters.statRules = [];
    state.aniilogFilters.mobility = "any";
    state.aniilogFilters.exploration = "any";
    state.aniilogFilters.coreSkill = "any";
  } else {
    state.itemlogFilters.source = "all";
    state.itemlogFilters.park = "all";
    state.itemlogFilters.tier = "all";
  }
}

async function openSelectedMarkerCatalogEntry() {
  const spawn = Number.isInteger(state.selectedSpawnIndex)
    ? state.data?.spawns[state.selectedSpawnIndex]
    : null;
  const item = spawn ? state.data?.itemsById.get(spawn.item_id) : null;
  const view = selectionCatalogKind(spawn, item);
  if (!spawn || !item || !view) return;
  if (!ENABLED_WORKSPACE_VIEWS.has(view)) return;

  setSelectionCatalogShortcutBusy(true);
  const payload = view === "aniilog" ? await ensureAniilogData() : await ensureItemlogData();
  const entries = Array.isArray(payload?.entries) ? payload.entries : [];
  const entry = view === "aniilog"
    ? resolveAniilogEntryForSelection(item, entries)
    : resolveItemlogEntryForSelection(spawn, item, entries);
  if (!entry) {
    updateSelectionCatalogShortcuts(spawn, null);
    return;
  }

  clearCatalogFiltersForShortcut(view);
  // The Aniimo's own page, or the Item-log: either way one Back step returns to the map and this pin.
  if (view === "aniilog") {
    openAniimoPage(entry.id);
    return;
  }
  state.catalogSelection[view] = entry.id;
  const orderedEntries = catalogEntriesForView(view);
  const entryIndex = orderedEntries.findIndex((candidate) => candidate.id === entry.id);
  state.catalogIndexScroll[view] = Math.max(0, entryIndex * CATALOG_INDEX_ROW_HEIGHT - CATALOG_INDEX_ROW_HEIGHT);
  const url = new URL(window.location.href);
  url.searchParams.set("view", view);
  url.searchParams.delete("aniimo");
  VIEW_MODEL_LINK?.apply(url, { open: false });
  pushAddress(url, { workspaceView: view });
  setSidebarView(view);
  window.requestAnimationFrame(() => {
    els.catalogPanel.scrollTo({ top: 0, behavior: "smooth" });
  });
}

function scheduleMapTileDetail() {
  if (state.tileFrame) return;
  state.tileFrame = window.requestAnimationFrame(() => {
    state.tileFrame = 0;
    renderMapTileDetail();
  });
}

function renderMapTileDetail() {
  const map = currentMap();
  if (!map || state.tileMapId !== map.id) return;
  const tiles = map.tiles || [];
  if (!tiles.length || state.scale < MAP_TILE_DETAIL_SCALE) {
    els.mapTiles.hidden = true;
    return;
  }

  const viewport = els.mapViewport.getBoundingClientRect();
  const margin = 384;
  const left = (-state.panX) / state.scale - margin;
  const top = (-state.panY) / state.scale - margin;
  const right = (viewport.width - state.panX) / state.scale + margin;
  const bottom = (viewport.height - state.panY) / state.scale + margin;
  const visibleTiles = tiles.filter((tile) => (
    tile.left < right
    && tile.left + tile.width > left
    && tile.top < bottom
    && tile.top + tile.height > top
  ));
  const signature = `${map.id}:${visibleTiles.map((tile) => `${tile.left},${tile.top}`).join("|")}`;
  if (els.mapTiles.dataset.signature === signature) {
    els.mapTiles.hidden = false;
    return;
  }

  const fragment = document.createDocumentFragment();
  visibleTiles.forEach((tile) => {
    const image = document.createElement("img");
    image.className = "map-tile";
    image.alt = "";
    image.decoding = "async";
    image.draggable = false;
    image.loading = "eager";
    image.src = contentUrl(tile.image);
    image.style.left = `${tile.left}px`;
    image.style.top = `${tile.top}px`;
    image.style.width = `${tile.width}px`;
    image.style.height = `${tile.height}px`;
    fragment.append(image);
  });
  els.mapTiles.replaceChildren(fragment);
  els.mapTiles.dataset.signature = signature;
  els.mapTiles.hidden = false;
}

function resetMapScroll() {
  [els.mapPanel, els.mapViewport].forEach((element) => {
    if (!element) return;
    if (element.scrollLeft) element.scrollLeft = 0;
    if (element.scrollTop) element.scrollTop = 0;
  });
}

function currentMapView() {
  return {
    scale: state.scale,
    panX: state.panX,
    panY: state.panY,
  };
}

function restoreMapView(view) {
  state.scale = view.scale;
  state.panX = view.panX;
  state.panY = view.panY;
  stabilizeViewport();
  applyTransform();
}

function pinHitSize() {
  return MOBILE_LAYOUT_QUERY.matches ? 46 : 44;
}

// How wide the label at a pin may be: 180 px, and less on a map so narrow (a phone held upright) that neither side
// of a pin in its middle has that much room. styles.css reads it as --pin-label-max.
function pinLabelMaxWidth() {
  if (!(state.viewportWidth > 0)) return PIN_LABEL_MAX_WIDTH;
  return Math.max(96, Math.min(PIN_LABEL_MAX_WIDTH, Math.floor(state.viewportWidth / 2) - PIN_LABEL_REACH - 4));
}

// (on every move of the map, so it follows the map's size wherever that is measured; written only when it changes)
function syncPinLabelRoom() {
  const maxWidth = pinLabelMaxWidth();
  if (state.pinLabelMaxWidth === maxWidth) return;
  state.pinLabelMaxWidth = maxWidth;
  els.pinLayer.style.setProperty("--pin-label-max", `${maxWidth}px`);
}

function setPinScreenPosition(pin, spawn, labelMaxWidth = pinLabelMaxWidth()) {
  if (!spawn?.normalized) return;
  const map = currentMap();
  const hitSize = pinHitSize();
  const x = spawn.normalized.x * map.width * state.scale + state.panX - hitSize / 2;
  const y = spawn.normalized.y * map.height * state.scale + state.panY - hitSize / 2;
  pin.style.left = `${Math.round(x)}px`;
  pin.style.top = `${Math.round(y)}px`;
  // The label sits right of its pin. Where the map's right edge would cut it off, it sits left of the pin instead.
  // (Worked out from the numbers above; nothing is measured, so moving the map stays as cheap as it was.)
  const centre = x + hitSize / 2;
  pin.classList.toggle(
    "pin-label-left",
    state.viewportWidth > 0 && centre + PIN_LABEL_REACH + labelMaxWidth > state.viewportWidth,
  );
}

function syncDomPinPositions() {
  if (state.canvasMode) return;
  const labelMaxWidth = pinLabelMaxWidth();
  state.visibleEntries.forEach(({ spawn, index }) => {
    const pin = state.domPins.get(index);
    if (pin) setPinScreenPosition(pin, spawn, labelMaxWidth);
  });
}

function syncMapSectionPositions() {
  const map = currentMap();
  if (!map) return;
  els.mapSectionShortcutLayer.querySelectorAll(".map-section-label, .map-located-point").forEach((label) => {
    const normalizedX = Number(label.dataset.normalizedX);
    const normalizedY = Number(label.dataset.normalizedY);
    if (!Number.isFinite(normalizedX) || !Number.isFinite(normalizedY)) return;
    label.style.left = `${Math.round(normalizedX * map.width * state.scale + state.panX)}px`;
    label.style.top = `${Math.round(normalizedY * map.height * state.scale + state.panY)}px`;
  });
}

function applyTransform() {
  stabilizeViewport();
  els.mapWorld.style.transform = `matrix(${state.scale}, 0, 0, ${state.scale}, ${state.panX}, ${state.panY})`;
  els.mapWorld.style.setProperty("--map-inverse-scale", String(1 / (state.scale || 1)));
  syncPinLabelRoom();
  placeAreaLabels();
  scheduleMapTileDetail();
  if (state.canvasMode) {
    scheduleCanvasRender();
  } else {
    syncDomPinPositions();
  }
  syncMapSectionPositions();
}

function mapFitScale(rect = els.mapViewport.getBoundingClientRect()) {
  const map = currentMap();
  const width = map.width;
  const height = map.height;
  const padding = rect.width < 700 ? 24 : 56;
  return Math.min((rect.width - padding * 2) / width, (rect.height - padding * 2) / height);
}

function clampPan() {
  if (!state.data) return;
  const rect = els.mapViewport.getBoundingClientRect();
  const map = currentMap();
  const scaledWidth = map.width * state.scale;
  const scaledHeight = map.height * state.scale;

  if (scaledWidth <= rect.width) {
    state.panX = (rect.width - scaledWidth) / 2;
  } else {
    state.panX = clamp(state.panX, rect.width - scaledWidth - MAP_EDGE_MARGIN, MAP_EDGE_MARGIN);
  }

  if (scaledHeight <= rect.height) {
    state.panY = (rect.height - scaledHeight) / 2;
  } else {
    state.panY = clamp(state.panY, rect.height - scaledHeight - MAP_EDGE_MARGIN, MAP_EDGE_MARGIN);
  }
}

function fitMap() {
  if (!state.data || isCatalogView()) return;
  const rect = els.mapViewport.getBoundingClientRect();
  state.viewportWidth = rect.width;
  state.viewportHeight = rect.height;
  const map = currentMap();
  const width = map.width;
  const height = map.height;
  state.scale = clamp(mapFitScale(rect), MIN_SCALE, MAX_SCALE);
  state.panX = (rect.width - width * state.scale) / 2;
  state.panY = (rect.height - height * state.scale) / 2;
  applyTransform();
}

// The part of the map that holds all of these pins, with some room around them.
function fitMapToSpawns(spawns) {
  state.lastFocus = { spawns, at: performance.now() };
  const rect = els.mapViewport.getBoundingClientRect();
  const map = currentMap();
  const xs = spawns.map((spawn) => spawn.normalized.x * map.width);
  const ys = spawns.map((spawn) => spawn.normalized.y * map.height);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const room = 0.84;
  const fit = Math.min(rect.width * room / Math.max(right - left, 1), rect.height * room / Math.max(bottom - top, 1));
  state.scale = clamp(fit, mapFitScale(rect), 0.55);
  state.panX = rect.width / 2 - (left + right) / 2 * state.scale;
  state.panY = rect.height / 2 - (top + bottom) / 2 * state.scale;
  clampPan();
  applyTransform();
  if (window.matchMedia(PHONE_CATALOG_QUERY).matches && rect.top < 0) {
    els.mapViewport.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function zoomAt(clientX, clientY, nextScale) {
  const rect = els.mapViewport.getBoundingClientRect();
  const oldScale = state.scale;
  const mapX = (clientX - rect.left - state.panX) / oldScale;
  const mapY = (clientY - rect.top - state.panY) / oldScale;
  state.scale = clamp(nextScale, MIN_SCALE, MAX_SCALE);
  state.panX = clientX - rect.left - mapX * state.scale;
  state.panY = clientY - rect.top - mapY * state.scale;
  clampPan();
  applyTransform();
}

function eventTargetsPin(event) {
  return event.target instanceof Element && Boolean(event.target.closest(".pin, .map-section-link"));
}

function rememberActivePointer(event, fromPin = false) {
  const current = state.activePointers.get(event.pointerId);
  const pointer = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    pointerType: event.pointerType,
    fromPin: current?.fromPin ?? fromPin,
  };
  state.activePointers.set(event.pointerId, pointer);
  return pointer;
}

function activePointerPair() {
  const pointers = [...state.activePointers.values()];
  if (pointers.length < 2) return null;
  return [pointers[0], pointers[1]];
}

function pointerDistance(first, second) {
  return Math.hypot(second.x - first.x, second.y - first.y);
}

function pointerMidpoint(first, second) {
  return {
    x: (first.x + second.x) / 2,
    y: (first.y + second.y) / 2,
  };
}

function stopMapDrag() {
  state.dragging = false;
  state.dragStart = null;
  els.mapViewport.classList.remove("dragging");
}

function startMapDrag(pointer) {
  if (!pointer || pointer.fromPin) return;
  state.dragging = true;
  state.dragStart = {
    pointerId: pointer.id,
    x: pointer.x,
    y: pointer.y,
    panX: state.panX,
    panY: state.panY,
  };
  els.mapViewport.classList.add("dragging");
}

function beginPinch() {
  const pair = activePointerPair();
  if (!pair) return false;
  const [first, second] = pair;
  const distance = pointerDistance(first, second);
  if (distance <= 0) return false;
  const midpoint = pointerMidpoint(first, second);
  const anchor = screenToImagePoint(midpoint.x, midpoint.y);
  state.pinch = {
    pointerIds: [first.id, second.id],
    distance,
    scale: state.scale,
    anchor,
  };
  state.canvasPointerHit = null;
  state.suppressPinClickUntil = window.performance.now() + 320;
  stopMapDrag();
  hideCanvasTooltip();
  return true;
}

function pinchPointers() {
  if (!state.pinch) return null;
  const [firstId, secondId] = state.pinch.pointerIds;
  const first = state.activePointers.get(firstId);
  const second = state.activePointers.get(secondId);
  return first && second ? [first, second] : null;
}

function updatePinch() {
  const pair = pinchPointers();
  if (!pair || !state.pinch) return false;
  const [first, second] = pair;
  const distance = pointerDistance(first, second);
  if (distance <= 0) return true;
  const midpoint = pointerMidpoint(first, second);
  const rect = els.mapViewport.getBoundingClientRect();
  state.scale = clamp(state.pinch.scale * (distance / state.pinch.distance), MIN_SCALE, MAX_SCALE);
  state.panX = midpoint.x - rect.left - state.pinch.anchor.x * state.scale;
  state.panY = midpoint.y - rect.top - state.pinch.anchor.y * state.scale;
  clampPan();
  applyTransform();
  return true;
}

function releasePointerCapture(event) {
  if (els.mapViewport.hasPointerCapture(event.pointerId)) {
    els.mapViewport.releasePointerCapture(event.pointerId);
  }
}

function finishPointerInteraction(event, cancelled = false) {
  const pointer = state.activePointers.get(event.pointerId);
  const wasPinching = Boolean(state.pinch?.pointerIds.includes(event.pointerId));
  const canvasCandidate = state.canvasPointerHit?.pointerId === event.pointerId
    ? state.canvasPointerHit
    : null;
  state.activePointers.delete(event.pointerId);
  releasePointerCapture(event);

  if (state.activePointers.size >= 2) {
    beginPinch();
    return;
  }

  if (wasPinching) {
    state.pinch = null;
    state.canvasPointerHit = null;
    state.suppressPinClickUntil = window.performance.now() + 240;
    stopMapDrag();
    const [remainingPointer] = state.activePointers.values();
    if (!cancelled && remainingPointer) startMapDrag(remainingPointer);
    return;
  }

  if (canvasCandidate) {
    state.canvasPointerHit = null;
    if (!cancelled && Math.hypot(event.clientX - canvasCandidate.x, event.clientY - canvasCandidate.y) < 8) {
      selectSpawn(canvasCandidate.index, { clientX: event.clientX, clientY: event.clientY });
    }
    return;
  }

  if (state.dragStart?.pointerId === event.pointerId || pointer) {
    const { x, y } = state.dragStart || {};
    stopMapDrag();
    if (!cancelled && Math.hypot(event.clientX - x, event.clientY - y) < 8) tapLocatedPoint(event.clientX, event.clientY);
  }
}

function screenToImagePoint(clientX, clientY) {
  const rect = els.mapViewport.getBoundingClientRect();
  return {
    x: (clientX - rect.left - state.panX) / state.scale,
    y: (clientY - rect.top - state.panY) / state.scale,
  };
}

function imagePointToMap(point) {
  const map = currentMap();
  const transform = map.transform;
  const pointA = transform.point_a_position;
  const pointB = transform.point_b_position;
  const mapA = transform.map_a_position;
  const mapB = transform.map_b_position;
  const offset = transform.map_offset_ui || { x: 0, y: 0 };
  const localX = (point.x - mapA.x - offset.x) / (mapB.x - mapA.x);
  const localY = (-point.y - mapA.y - offset.y) / (mapB.y - mapA.y);
  return {
    x: pointA.x + localX * (pointB.x - pointA.x),
    y: pointA.y + localY * (pointB.y - pointA.y),
  };
}

function updateCoordinateReadout(event) {
  if (!state.data) return;
  const point = screenToImagePoint(event.clientX, event.clientY);
  const map = imagePointToMap(point);
  els.coordinateReadout.textContent = `X ${formatCoordinate(map.x)}, Y ${formatCoordinate(map.y)}`;
}

// What is typed in the map's or the checklist's search, as its parts ("wind; fire": multi-search.js)
function normalizedSearch(value) {
  return AniilogsSearch.parts(value.toLowerCase());
}

function searchHits(text, searches) {
  return AniilogsSearch.any(searches, (search) => text.includes(search));
}

function searchText(parts) {
  const values = [];
  const append = (value) => {
    if (value !== null && value !== undefined) {
      values.push(value.uid ? window.AniipediaI18n.searchAlias(value.text, value.uid) : window.AniipediaI18n.searchAlias(value));
    }
  };
  parts.forEach((part) => {
    if (Array.isArray(part)) {
      part.forEach(append);
    } else {
      append(part);
    }
  });
  return values.join(" ").toLowerCase();
}

// Icons load only when they come near the screen (a list can hold hundreds), except map pins and the map selection,
// which would otherwise pop in while panning.
function makeIcon(className, source) {
  const icon = document.createElement("img");
  icon.className = className;
  icon.alt = "";
  icon.draggable = false;
  icon.decoding = "async";
  if (!/(^|\s)(pin-|selection-|catalog-hero-icon|afp-form-icon|catalog-evolution-icon)/u.test(className)) icon.loading = "lazy";
  if (source) {
    icon.src = contentUrl(source);
    icon.addEventListener("error", () => {
      icon.removeAttribute("src");
      icon.classList.add("icon-missing");
    }, { once: true });
  } else {
    icon.classList.add("icon-missing");
  }
  return icon;
}

function specialBadgeSource(subject, fallback = null) {
  return subject?.special_badge_icon || fallback?.special_badge_icon || "";
}

function iconWithSpecialBadge(icon, subject, fallback = null, className = "") {
  const badgeSource = specialBadgeSource(subject, fallback);
  if (!badgeSource) return icon;
  const wrapper = document.createElement("span");
  wrapper.className = ["aniimo-badged-portrait", className].filter(Boolean).join(" ");
  wrapper.append(icon, makeIcon("aniimo-special-badge", badgeSource));
  return wrapper;
}

function itemPassesFilters(item) {
  if (!item) return false;
  return (state.data.itemIdsByMap.get(state.activeMapId) || new Set()).has(item.item_id);
}

function itemMatches(item) {
  if (!itemPassesFilters(item)) return false;
  if (!state.search.length) return true;
  return searchHits(item.search_text, state.search)
    || activeMapSpawnEntries(item.item_id).some(({ spawn }) => searchHits(spawn.search_text, state.search));
}

function itemSearchText(item) {
  return searchText([
    item.item_id,
    item.display_id,
    item.aniimo_id,
    item.species_name,
    item.aniilog_number,
    item.aniilog_number_label,
    item.official_no,
    aniimoListName(item),
    item.form_key,
    item.form_name,
    item.form_label,
    item.display_name,
    item.subtitle,
    item.list_subtitle,
    item.egg_location,
    item.spawn_maps,
    item.book_names,
    item.marker_names,
    item.document_groups,
    item.document_uids,
    item.collectible_groups,
    item.collectible_uids,
    item.misc_group,
    item.layer_id,
    item.inventory_label,
    item.reward_label,
    item.respawn_status,
    item.display_type_label,
    item.teleport_type,
    item.region_name,
    item.area_names,
    item.area_uids,
    item.source_item_ids,
    item.egg_item_ids,
    item.area_uid,
    item.area_name,
    item.description,
    item.coordinate_status,
    item.bonus_id,
    item.scene_object_id,
    item.pet_prototype_id,
    item.pet_prototype_ids,
    item.id_in_types,
  ]);
}

function itemDirectSearchText(item) {
  return searchText([
    item.item_id,
    item.display_name,
    item.subtitle,
    item.layer_id,
    item.inventory_label,
    item.display_type_label,
    item.misc_group,
  ]);
}

function spawnSearchText(spawn) {
  return searchText([
    spawn.item_id,
    spawn.source_item_id,
    spawn.aniimo_id,
    spawn.species_name,
    spawn.form_key,
    spawn.form_name,
    spawn.form_label,
    spawn.display_name,
    spawn.document_group,
    spawn.document_uid,
    spawn.collectible_group,
    spawn.collectible_uid,
    spawn.marker_type,
    spawn.layer_id,
    spawn.reward_label,
    spawn.respawn_status,
    spawn.teleport_type,
    spawn.region_name,
    spawn.area_uid,
    spawn.area_name,
    spawn.large_area_id,
    spawn.large_area_name,
    spawn.level_area_config_id,
    spawn.level_area_name,
    spawn.area_inferred_name,
    spawn.coordinate_key,
    spawn.id_in_type,
    spawn.pet_prototype_id,
    // a Bloom's families (release data): "Sherro" finds the Blooms whose families include it
    spawn.bloom_species,
    // a duel's pin has the person's name; the challenge's own ("Party Snack Master") finds it too
    (spawn.detail_rows || []).find((row) => row?.label === "Opponent")?.value,
    spawn.x,
    spawn.y,
  ]);
}

function spawnMatches(spawn) {
  if (!spawnOnActiveMap(spawn)) return false;
  if (!state.enabled.has(spawn.item_id)) return false;
  if (state.disabledSpawnIds.has(spawnSelectionId(spawn))) return false;
  const item = state.data.itemsById.get(spawn.item_id);
  if (!itemPassesFilters(item)) return false;
  if (!state.search.length) return true;
  return searchHits(item.search_text, state.search) || searchHits(spawn.search_text, state.search);
}

function clearLocatedSpawn() {
  state.locatedSpawnIndex = null;
}

function locatedSpawnEntry() {
  if (!Number.isInteger(state.locatedSpawnIndex)) return null;
  const spawn = state.data?.spawns[state.locatedSpawnIndex];
  if (!spawn || !spawnOnActiveMap(spawn)) {
    clearLocatedSpawn();
    return null;
  }
  return { spawn, index: state.locatedSpawnIndex };
}

function spawnSelectionId(spawn) {
  return [spawn.map_id, spawn.item_id, spawn.coordinate_key, spawn.display_name].join("::");
}

// The same without the pin's name: a game update can give a pin another name, and links shared before still have the old
// one. Map, item and place name exactly one pin.
function spawnPlaceId(selectionId) {
  return selectionId.split("::", 3).join("::");
}

function sharedPinSelectionForActiveMap() {
  if (!state.data) return null;
  const groups = [];
  activeMapItems().forEach((item) => {
    const selection = itemSelectionState(item.item_id);
    if (!selection.total || !selection.selected) return;
    if (selection.selected === selection.total) {
      groups.push([String(item.item_id)]);
      return;
    }
    const selectedIds = [];
    const excludedIds = [];
    selection.entries.forEach(({ spawn }) => {
      const id = spawnSelectionId(spawn);
      if (state.disabledSpawnIds.has(id)) excludedIds.push(id);
      else selectedIds.push(id);
    });
    groups.push(selectedIds.length <= excludedIds.length
      ? [String(item.item_id), "s", selectedIds]
      : [String(item.item_id), "x", excludedIds]);
  });
  if (!groups.length) return null;
  return {
    mapId: state.activeMapId,
    groups,
  };
}

// The pins in the address itself (?pins=v1.<base64url JSON>, read by parseSharedPinSelection): what Share copies when
// the short link can't be made. "" when they are too many for it.
function longSharedPinUrl(selection) {
  const bytes = new TextEncoder().encode(JSON.stringify(sharedPinPayload(selection)));
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  const value = `v${SHARED_PINS_VERSION}.${window.btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
  if (value.length > MAX_SHARED_PINS_PAYLOAD_LENGTH) return "";
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set(SHARED_PINS_PARAM, value);
  return url.href;
}

// Where the shared pins are, for the link's preview card: { count, points: [x, y, ...] } each 0..9999 across the map,
// at most MAX_PIN_LINK_POINTS of them (evenly picked when there are more)
function sharedPinPoints() {
  const points = [];
  let count = 0;
  activeMapItems().forEach((item) => {
    const selection = itemSelectionState(item.item_id);
    if (!selection.selected) return;
    selection.entries.forEach(({ spawn }) => {
      if (state.disabledSpawnIds.has(spawnSelectionId(spawn))) return;
      count += 1;
      const x = Number(spawn.normalized?.x); const y = Number(spawn.normalized?.y);
      if (Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= 1 && y >= 0 && y <= 1) points.push(Math.round(x * 9999), Math.round(y * 9999));
    });
  });
  const pairs = points.length / 2;
  if (pairs <= MAX_PIN_LINK_POINTS) return { count, points };
  const picked = [];
  for (let i = 0; i < MAX_PIN_LINK_POINTS; i += 1) {
    const at = Math.floor((i * pairs) / MAX_PIN_LINK_POINTS) * 2;
    picked.push(points[at], points[at + 1]);
  }
  return { count, points: picked };
}

// POST /api/map-links: the pins' short link (https://aniilogs.app/m/<code>); throws when it can't be made
async function createPinLink(selection) {
  if (!API_URL) throw new Error("The AniiLogs API is not configured.");
  const response = await fetch(`${API_URL}/map-links`, {
    method: "POST",
    credentials: "omit",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ version: SHARED_PINS_VERSION, selection: sharedPinPayload(selection), ...sharedPinPoints() }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !PIN_LINK_CODE_PATTERN.test(body?.code || "")) throw new Error(window.AniipediaI18n?.serverMessage(body, `Map links returned ${response.status}`) || body?.error || `Map links returned ${response.status}`);
  // the sharer's language when it isn't English: the link's Discord card is in it (src/link-language.js)
  const lang = window.AniipediaI18n?.locale;
  const language = lang && lang !== "en" && /^[a-z]{2}(?:-[A-Z]{2})?$/u.test(lang) ? `?lang=${lang}` : "";
  if (LINK_ORIGIN) return `${LINK_ORIGIN}/m/${body.code}${language}`;
  return /^https:\/\//u.test(String(body.url || "")) ? `${String(body.url)}${language}` : `${API_URL.replace(/\/api$/u, "")}/m/${body.code}${language}`;
}

function sharedPinPayload(selection) {
  return {
    m: selection.mapId,
    g: selection.groups,
  };
}

function setSharePinsNotice(message = "", tone = "info") {
  if (!els.sharePinsNotice) return;
  els.sharePinsNotice.textContent = message;
  els.sharePinsNotice.dataset.tone = tone;
  els.sharePinsNotice.hidden = !message;
}

// ?pinlink=<code>: a map pin link whose pins didn't fit the address (src/map-links.js)
async function loadRequestedPinLink() {
  if (!API_URL) {
    setSharePinsNotice("This pin link can't be loaded right now.", "error");
    return;
  }
  setSharePinsNotice("Loading shared pins…");
  try {
    const response = await fetch(`${API_URL}/map-links/${REQUESTED_PIN_LINK_CODE}`, {
      credentials: "omit",
      headers: { accept: "application/json" },
    });
    if (response.status === 404) {
      setSharePinsNotice("This pin link was not found.", "error");
      return;
    }
    if (!response.ok) throw new Error(`Map links returned ${response.status}`);
    const body = await response.json();
    const selection = normalizeSharedPinPayload(body?.selection);
    if (!selection) throw new Error("Shared pin data is invalid");
    state.pendingSharedPinSelection = selection;
    state.activeMapId = selection.mapId;
    setSharePinsNotice("Shared pins loaded.", "success");
  } catch (error) {
    console.error("Could not load a pin link", error);
    setSharePinsNotice("The shared pins could not be loaded. Please try again.", "error");
  }
}

async function loadRequestedShortShareSelection() {
  if (REQUESTED_PIN_LINK_CODE) {
    await loadRequestedPinLink();
    return;
  }
  if (!REQUESTED_SHORT_SHARE_ID) return;
  if (!SHARE_API_URL) {
    setSharePinsNotice("This short pin link cannot be loaded until the share service is configured.", "error");
    return;
  }
  setSharePinsNotice("Loading shared pins…");
  try {
    const response = await apiFetch(`/v1/shares/${REQUESTED_SHORT_SHARE_ID}`, {
      headers: { accept: "application/json" },
    });
    if (response.status === 410) {
      setSharePinsNotice("This shared pin link expired after 3 hours.", "error");
      return;
    }
    if (response.status === 404) {
      setSharePinsNotice("This shared pin link was not found.", "error");
      return;
    }
    if (!response.ok) throw new Error(`Share service returned ${response.status}`);
    const body = await response.json();
    const selection = normalizeSharedPinPayload(body?.selection);
    if (!selection) throw new Error("Shared pin data is invalid");
    state.pendingSharedPinSelection = selection;
    state.activeMapId = selection.mapId;
    setSharePinsNotice("Shared pins loaded. This link expires 3 hours after it was created.", "success");
  } catch (error) {
    console.error("Could not load short pin link", error);
    setSharePinsNotice("The shared pins could not be loaded. Please try again.", "error");
  }
}

function applySharedPinSelection(selection) {
  if (!selection || selection.mapId !== state.activeMapId || !state.data) return false;
  const mapItems = activeMapItems();
  if (!mapItems.length) return false;
  const itemsByShareId = new Map(mapItems.map((item) => [String(item.item_id), item]));
  const restoredLayers = new Set();
  state.enabled.clear();
  state.disabledSpawnIds.clear();

  selection.groups.forEach((group) => {
    const item = itemsByShareId.get(group.itemId);
    if (!item) return;
    const entries = activeMapSpawnEntries(item.item_id);
    if (!entries.length) return;
    const requestedPlaces = new Set(group.spawnIds.map(spawnPlaceId));
    const requested = ({ spawn }) => requestedPlaces.has(spawnPlaceId(spawnSelectionId(spawn)));
    const selectedEntries = group.mode === "s"
      ? entries.filter(requested)
      : group.mode === "x"
        ? entries.filter((entry) => !requested(entry))
        : entries;
    if (!selectedEntries.length) return;

    const selectedIds = new Set(selectedEntries.map(({ spawn }) => spawnSelectionId(spawn)));
    state.enabled.add(item.item_id);
    entries.forEach(({ spawn }) => {
      const id = spawnSelectionId(spawn);
      if (!selectedIds.has(id)) state.disabledSpawnIds.add(id);
    });
    restoredLayers.add(item.layer_id);
  });

  if (restoredLayers.size === 1) state.activeLayer = [...restoredLayers][0];
  state.pendingSharedPinSelection = null;
  return true;
}

function applyPendingSharedPinSelection() {
  if (!state.pendingSharedPinSelection) return false;
  return applySharedPinSelection(state.pendingSharedPinSelection);
}

function selectedPinCount() {
  if (!state.data) return 0;
  return [...state.enabled].reduce((total, itemId) => total + itemSelectionState(itemId).selected, 0);
}

function updateSharePinsButton() {
  if (!els.sharePinsButton) return;
  const count = selectedPinCount();
  els.sharePinsButton.disabled = state.sharePinsBusy || count === 0;
  els.sharePinsButton.title = count
    ? "Copy a link to these pins"
    : "Select at least one pin to create a link";
}

function setSharePinsFeedback(message, resetDelay = 2200, tone = "info") {
  if (!els.sharePinsButton || !els.sharePinsStatus) return;
  window.clearTimeout(state.sharePinsResetTimer);
  els.sharePinsButton.textContent = message;
  els.sharePinsStatus.textContent = message;
  setSharePinsNotice(message, tone);
  state.sharePinsResetTimer = window.setTimeout(() => {
    els.sharePinsButton.innerHTML = '<span>Share</span><svg class="share-pins-icon" aria-hidden="true" viewBox="0 0 24 24" focusable="false"><path d="M12 22s7-6.1 7-13A7 7 0 1 0 5 9c0 6.9 7 13 7 13Z"/><circle cx="12" cy="9" r="2.5"/></svg>';
    els.sharePinsStatus.textContent = "";
    setSharePinsNotice();
    updateSharePinsButton();
  }, resetDelay);
}

async function copySharedPinLink() {
  const selection = sharedPinSelectionForActiveMap();
  if (!selection) {
    setSharePinsFeedback("Select at least one pin", 1500);
    return;
  }
  state.sharePinsBusy = true;
  window.clearTimeout(state.sharePinsResetTimer);
  els.sharePinsButton.textContent = "Creating link…";
  els.sharePinsStatus.textContent = "Creating link";
  setSharePinsNotice("Creating a link…");
  updateSharePinsButton();
  try {
    // the short link; if it can't be made, the long one with the pins in it
    let link = "";
    try {
      link = await createPinLink(selection);
    } catch (error) {
      console.error("Could not create a short pin link", error);
    }
    const short = Boolean(link);
    if (!link) link = longSharedPinUrl(selection);
    if (!link) {
      setSharePinsFeedback("Too many pins for one link", 3500, "error");
      return;
    }
    const copied = await copyText(link);
    setSharePinsFeedback(copied ? (short ? "Link copied" : "Long link copied") : "Could not copy the link", 2600, copied ? "success" : "error");
  } finally {
    state.sharePinsBusy = false;
    updateSharePinsButton();
  }
}

function itemSelectionState(itemId) {
  const entries = activeMapSpawnEntries(itemId);
  const enabled = state.enabled.has(itemId);
  const selected = enabled
    ? entries.filter((entry) => !state.disabledSpawnIds.has(spawnSelectionId(entry.spawn))).length
    : 0;
  return { entries, enabled, selected, total: entries.length };
}

function setItemSelection(itemId, selectAll) {
  const entries = activeMapSpawnEntries(itemId);
  entries.forEach((entry) => state.disabledSpawnIds.delete(spawnSelectionId(entry.spawn)));
  if (selectAll) state.enabled.add(itemId);
  else state.enabled.delete(itemId);
}

function toggleWholeItem(itemId) {
  const selection = itemSelectionState(itemId);
  setItemSelection(itemId, selection.selected < selection.total || !selection.enabled);
}

function toggleIndividualSpawn(entry) {
  const { spawn } = entry;
  const selection = itemSelectionState(spawn.item_id);
  const selectedId = spawnSelectionId(spawn);
  const currentlySelected = selection.enabled && !state.disabledSpawnIds.has(selectedId);

  if (!selection.enabled) {
    state.enabled.add(spawn.item_id);
    selection.entries.forEach((sibling) => {
      const siblingId = spawnSelectionId(sibling.spawn);
      if (siblingId !== selectedId) state.disabledSpawnIds.add(siblingId);
    });
    state.disabledSpawnIds.delete(selectedId);
    return;
  }

  if (currentlySelected) state.disabledSpawnIds.add(selectedId);
  else state.disabledSpawnIds.delete(selectedId);

  const remaining = selection.entries.filter((sibling) => (
    !state.disabledSpawnIds.has(spawnSelectionId(sibling.spawn))
  )).length;
  if (remaining === 0) setItemSelection(spawn.item_id, false);
}

function deselectIndividualSpawn(entry) {
  const { spawn, index } = entry;
  clearLocatedSpawn();
  state.hoveredCanvasIndex = null;
  hideCanvasTooltip();
  if (state.enabled.has(spawn.item_id)) {
    state.disabledSpawnIds.add(spawnSelectionId(spawn));
    const remaining = activeMapSpawnEntries(spawn.item_id).filter((sibling) => (
      !state.disabledSpawnIds.has(spawnSelectionId(sibling.spawn))
    )).length;
    if (remaining === 0) setItemSelection(spawn.item_id, false);
  }
  if (state.selectedSpawnIndex === index) {
    dismissSelection();
  }
  refreshVisibility();
}

function visibleSpawnEntries() {
  const entries = [];
  for (const itemId of state.enabled) {
    const item = state.data.itemsById.get(itemId);
    if (!itemPassesFilters(item)) continue;
    const itemSpawns = activeMapSpawnEntries(itemId);
    const directSearchText = item.item_id.startsWith("misc:document_pickups:")
      ? item.direct_search_text
      : item.search_text;
    const itemMatchesSearch = searchHits(directSearchText, state.search);
    itemSpawns.forEach((entry) => {
      if (
        !state.disabledSpawnIds.has(spawnSelectionId(entry.spawn))
        && (state.preferences.showCollected || !spawnCollected(entry.spawn))
        && (itemMatchesSearch || searchHits(entry.spawn.search_text, state.search))
      ) {
        entries.push(entry);
      }
    });
  }
  const shown = foldLinkedLuminAmbers(entries);
  const locatedEntry = locatedSpawnEntry();
  if (locatedEntry && !shown.some((entry) => entry.index === locatedEntry.index)) {
    shown.push(locatedEntry);
  }
  shown.sort((a, b) => a.index - b.index);
  return shown;
}

// An event's Lumin Amber (LUMIN_LINKS: a collection run, Runaway Amber or Lumin Marking and the Amber it pays) folds
// into the event's pin, so each find reads as one Lumin: while the event's pin is on the map (its filter on, not hidden
// as collected or by the search), its Amber shows only once the event or the Amber is selected (or Located). With the
// event's pin not shown, the Amber shows as any other. The event pin carries a small Amber badge meanwhile
// (state.foldedLuminEvents: event spawn index -> its folded Amber's spawn).
const LUMIN_LINK_PARTNERS = (() => {
  const partners = new Map();
  const add = (a, b) => {
    if (!partners.has(a)) partners.set(a, new Set());
    partners.get(a).add(b);
  };
  Object.entries(LUMIN_LINKS).forEach(([id, linked]) => linked.forEach((other) => { add(id, other); add(other, id); }));
  return partners;
})();

// Links the map data carries (map_site_data.json's lumin_links, written by the map update with each game build: a
// Lumin puzzle and the Amber in its own game sandbox), added both ways to LUMIN_LINKS and LUMIN_LINK_PARTNERS.
function addLuminLinks(links) {
  if (!links || typeof links !== "object") return;
  const link = (a, b) => {
    if (!LUMIN_LINKS[a]) LUMIN_LINKS[a] = [];
    if (!LUMIN_LINKS[a].includes(b)) LUMIN_LINKS[a].push(b);
    if (!LUMIN_LINK_PARTNERS.has(a)) LUMIN_LINK_PARTNERS.set(a, new Set());
    LUMIN_LINK_PARTNERS.get(a).add(b);
  };
  Object.entries(links).forEach(([id, linked]) => {
    if (typeof id !== "string" || !Array.isArray(linked)) return;
    linked.filter((other) => typeof other === "string" && other && other !== id).forEach((other) => { link(id, other); link(other, id); });
  });
  luminLeftOutCache = new WeakMap();
}
const isFoldableLuminAmberId = (id) => id.startsWith("amber:overworld:") && LUMIN_LINK_PARTNERS.has(id);

function foldLinkedLuminAmbers(entries) {
  state.foldedLuminEvents = new Map();
  if (!LUMIN_LINK_PARTNERS.size) return entries;
  const byId = new Map();
  entries.forEach((entry) => {
    const id = spawnCompletionId(entry.spawn);
    if (id && LUMIN_LINK_PARTNERS.has(id)) byId.set(id, entry);
  });
  if (!byId.size) return entries;
  const open = new Set();
  [state.selectedSpawnIndex, state.locatedSpawnIndex].forEach((index) => {
    const spawn = Number.isInteger(index) ? state.data.spawns[index] : null;
    const id = spawn ? spawnCompletionId(spawn) : "";
    if (id) [id, ...(LUMIN_LINK_PARTNERS.get(id) || [])].forEach((openId) => open.add(openId));
  });
  const folded = new Set();
  byId.forEach((entry, id) => {
    if (!isFoldableLuminAmberId(id) || open.has(id)) return;
    const event = [...LUMIN_LINK_PARTNERS.get(id)].map((partner) => byId.get(partner))
      .find((candidate) => candidate && !isFoldableLuminAmberId(spawnCompletionId(candidate.spawn)));
    if (!event) return;
    folded.add(entry.index);
    if (!state.foldedLuminEvents.has(event.index)) state.foldedLuminEvents.set(event.index, entry.spawn);
  });
  return folded.size ? entries.filter((entry) => !folded.has(entry.index)) : entries;
}

// Whether selecting or leaving this spawn changes which Lumin Ambers are folded (it is one end of a Lumin link).
function spawnOpensLuminFold(index) {
  const spawn = Number.isInteger(index) ? state.data?.spawns[index] : null;
  return Boolean(spawn && LUMIN_LINK_PARTNERS.has(spawnCompletionId(spawn)));
}

// Redraw only the pins (not the filter list) after the selection opens or closes a folded Lumin Amber.
function refreshLuminFoldPins() {
  state.visibleEntries = visibleSpawnEntries();
  renderPins(state.visibleEntries);
}

function updateFilterCount() {
  if (!els.filterCount || !state.data) return;
  const activeItems = activeMapItems().filter((item) => item.layer_id === state.activeLayer);
  const selectedCount = activeItems.filter((item) => state.enabled.has(item.item_id)).length;
  els.filterCount.textContent = `${selectedCount} / ${activeItems.length}`;
}

function itemRowSubtitle(item) {
  if (item.source_kind === "current_field_boss_lumin_reward") {
    return "First-clear Lumin Amber rewards";
  }
  if (item.teleport_type === "nurture" || item.teleport_type === "vein_abundance") {
    return item.display_type_label || item.display_name;
  }
  const parts = item.subtitle
    ? [item.subtitle]
    : item.is_aniimo
      ? [aniimoListMeta(item)]
      : isEggItem(item)
        ? [item.region_name || item.area_name || item.display_type_label]
        : [item.display_type_label, item.region_name];
  return parts.filter(Boolean).join(" - ");
}

function itemRowName(item) {
  if (item.source_kind === "current_field_boss_lumin_reward") {
    return "Alpha & Omega first clears";
  }
  if (item.is_aniimo) return aniimoListName(item);
  if (item.teleport_type === "nurture" || item.teleport_type === "vein_abundance") {
    const spawn = activeMapSpawnEntries(item.item_id)[0]?.spawn;
    return areaShownName(spawn)
      || item.area_names?.find(Boolean)
      || item.region_name
      || item.display_name;
  }
  if (item.teleport_type === "bloom" || item.teleport_type === "sanctum") {
    const localizedName = window.AniipediaI18n.translate(item.display_name);
    return localizedName
      .replace(/^[^:：·・•]+[:：·・•]\s*/, "")
      .replace(/^[^-–—]+\s+[-–—]\s+/, "");
  }
  return item.display_name_uid ? window.AniipediaI18n.translateUid(item.display_name_uid, item.display_name) : item.display_name;
}

function uniqueIconSources(values) {
  return [...new Set(values.filter(Boolean))];
}

function createStackedItemIcon(sources) {
  const uniqueSources = uniqueIconSources(sources);
  if (uniqueSources.length < 2) return makeIcon("item-icon", uniqueSources[0] || "");
  const stack = document.createElement("span");
  stack.className = "item-icon-stack";
  uniqueSources.slice(0, 2).forEach((source) => {
    stack.append(makeIcon("item-icon-stacked", source));
  });
  return stack;
}

function itemIconVisual(item, expandable) {
  if (!expandable) return makeIcon("item-icon", item.icon);
  const spawnIcons = activeMapSpawnEntries(item.item_id).map(({ spawn }) => spawn.icon);
  const sources = uniqueIconSources(spawnIcons);
  return createStackedItemIcon(sources.length ? sources : [item.icon]);
}

function groupIconVisual(items) {
  return createStackedItemIcon(items.flatMap((item) => {
    const spawnIcons = uniqueIconSources(activeMapSpawnEntries(item.item_id).map(({ spawn }) => spawn.icon));
    return spawnIcons.length ? spawnIcons : [item.icon];
  }));
}

function collapseMapGroup(groupKey) {
  state.expandedMapGroups.delete(groupKey);
  renderItems();
  refreshVisibility();
  window.requestAnimationFrame(() => {
    const selector = `[data-map-group-key="${CSS.escape(groupKey)}"], [data-item-id="${CSS.escape(groupKey)}"]`;
    els.itemList.querySelector(selector)?.focus();
  });
}

function createMapChildrenContainer(groupKey, label) {
  const wrapper = document.createElement("div");
  wrapper.className = "map-item-children";
  const rail = document.createElement("button");
  rail.type = "button";
  rail.className = "map-group-collapse-rail";
  rail.setAttribute("aria-label", `Collapse ${label}`);
  rail.title = "Click the thread line to collapse";
  rail.addEventListener("mousedown", preventControlFocus);
  rail.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    collapseMapGroup(groupKey);
  });
  const list = document.createElement("div");
  list.className = "map-item-children-list";
  wrapper.append(rail, list);
  return { wrapper, list };
}

function itemHasSpawnChildren(item) {
  const count = activeMapSpawnEntries(item.item_id).length;
  return count > 1 || (Boolean(item.expand_spawns) && count > 0);
}

function createMapItemRow(item, { child = false, expandable = false } = {}) {
  const tier = itemTier(item);
  const row = document.createElement(expandable ? "div" : "button");
  if (expandable) {
    row.tabIndex = 0;
    row.setAttribute("role", "button");
  } else {
    row.type = "button";
  }
  row.className = [
    "item-row",
    child ? "map-group-child-row" : "",
    item.is_elite_egg ? "elite-egg" : "",
    item.is_alpha_egg ? "alpha-egg" : "",
    item.is_aniimo ? "aniimo-row" : "",
    tier ? `item-tier-${tier}` : "",
    isEggItem(item) && !item.spawn_count ? "unplaced" : "",
  ].filter(Boolean).join(" ");
  row.dataset.itemId = item.item_id;
  if (item.layer_id === "misc") row.dataset.miscGroup = miscGroupForItem(item);
  row.addEventListener("mousedown", preventControlFocus);
  row.addEventListener("click", (event) => {
    event.preventDefault();
    clearLocatedSpawn();
    toggleWholeItem(item.item_id);
    refreshVisibility();
  });
  if (expandable) {
    row.addEventListener("keydown", (event) => {
      if (event.target !== row || (event.key !== "Enter" && event.key !== " ")) return;
      event.preventDefault();
      toggleWholeItem(item.item_id);
      refreshVisibility();
    });
  }

  const icon = iconWithSpecialBadge(
    itemIconVisual(item, expandable),
    item,
    null,
    "item-icon-badge-frame",
  );
  const text = document.createElement("span");
  text.className = "item-text";
  const strong = document.createElement("strong");
  strong.textContent = itemRowName(item);
  const small = document.createElement("small");
  small.textContent = itemRowSubtitle(item);
  strong.title = strong.textContent;
  small.title = small.textContent;
  text.append(strong, small);

  const actions = document.createElement("span");
  actions.className = "item-row-actions";
  const count = document.createElement("span");
  count.className = "item-count";
  count.dataset.itemSelectionCount = "";
  actions.append(count);

  if (expandable) {
    const expanded = state.expandedMapGroups.has(item.item_id);
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "map-group-toggle";
    toggle.textContent = expanded ? "-" : "+";
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.setAttribute("aria-label", `${expanded ? "Collapse" : "Expand"} ${item.display_name}`);
    toggle.addEventListener("mousedown", preventControlFocus);
    toggle.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (expanded) state.expandedMapGroups.delete(item.item_id);
      else state.expandedMapGroups.add(item.item_id);
      renderItems();
      refreshVisibility();
    });
    actions.append(toggle);
  }

  row.append(icon, text, actions);
  return row;
}

// A chest row is named after its area, so chests in one area are numbered; other rows by their shared name.
function spawnSequenceKey(spawn) {
  return spawn.marker_type === "treasure_chest" ? areaDetailValue(spawn) || mapRegionForSpawn(spawn) : spawn.display_name;
}

function duplicateSpawnSequence(spawn, siblings = [], siblingIndex = 0) {
  const key = spawnSequenceKey(spawn);
  const matchingNames = siblings.filter((entry) => spawnSequenceKey(entry.spawn) === key);
  if (matchingNames.length < 2) return "";
  const duplicateIndex = matchingNames.findIndex((entry) => entry.index === siblings[siblingIndex]?.index);
  return String(Math.max(0, duplicateIndex) + 1);
}

// The game's text id of a pin's name: its own, or its list entry's where both have the same name.
function spawnNameUid(spawn) {
  if (spawn?.display_name_uid) return String(spawn.display_name_uid);
  const item = state.data?.itemsById?.get(spawn?.item_id);
  return item?.display_name_uid && item.display_name === spawn.display_name ? String(item.display_name_uid) : "";
}

function localizedSpawnTitle(spawn) {
  return window.AniipediaI18n.translateUid(spawnNameUid(spawn), String(spawn.display_name || ""));
}

function localizedTitleSuffix(title) {
  const text = String(title || "").trim();
  const punctuated = text.match(/^[^:\uFF1A\u00B7\u30FB\u2022]+[:\uFF1A\u00B7\u30FB\u2022]\s*(.+)$/);
  if (punctuated) return punctuated[1].trim();
  const dashed = text.match(/^[^-\u2013\u2014]+\s+[-\u2013\u2014]\s+(.+)$/);
  return dashed ? dashed[1].trim() : "";
}

function compactBossClearTitle(spawn) {
  const rawTitle = String(spawn.display_name || "").replace(/^Boss Clear:\s*/i, "");
  const match = rawTitle.match(/^(?:(Alpha|Omega)\s+Aniimo|Aniimo\s+(Alpha|Omega)):\s*(.+)$/i);
  if (!match) return window.AniipediaI18n.translate(rawTitle);
  const tier = match[1] || match[2];
  return `${window.AniipediaI18n.translate(tier)} ${window.AniipediaI18n.translate(match[3])}`;
}

function luminEventFamilyLabel(spawn) {
  const sourceType = String(spawn.reward_source_type || "").toLowerCase();
  return window.AniipediaI18n.translate(
    sourceType === "runaway_amber" ? "Runaway Amber" : "Lumin Collection",
  );
}

function spawnChildDisplayParts(spawn, siblings = [], siblingIndex = 0) {
  const sequence = duplicateSpawnSequence(spawn, siblings, siblingIndex);
  if (spawn.marker_type === "quest_lumen_seed" || spawn.marker_type === "field_boss_lumin_reward") {
    return { name: compactBossClearTitle(spawn), sequence, typeLabel: "" };
  }
  if (spawn.marker_type === "lumin_event") {
    const localizedTitle = localizedSpawnTitle(spawn);
    const suffix = localizedTitleSuffix(localizedTitle);
    return {
      name: suffix || localizedTitle,
      sequence,
      typeLabel: suffix ? luminEventFamilyLabel(spawn) : "",
    };
  }
  if (spawn.marker_type === "lumin_marking") {
    const localizedTitle = localizedSpawnTitle(spawn);
    const suffix = localizedTitleSuffix(localizedTitle);
    return {
      name: suffix || localizedTitle,
      sequence,
      typeLabel: suffix ? window.AniipediaI18n.translate("Lumin Marking") : "",
    };
  }
  if (spawn.marker_type === "lumin_amber") {
    return {
      name: window.AniipediaI18n.translate("Lumin Amber"),
      sequence,
      typeLabel: "",
    };
  }
  if (spawn.marker_type === "treasure_chest") {
    return {
      name: areaShownName(spawn) || mapRegionForSpawn(spawn),
      sequence,
      typeLabel: window.AniipediaI18n.translate(spawn.display_type_label || "Chest"),
    };
  }
  if (spawn.marker_type === "collectible_pickup") {
    const localizedTitle = localizedSpawnTitle(spawn);
    return {
      name: localizedTitle.replace(/^Spirit Dust:\s*/i, ""),
      sequence,
      typeLabel: "",
    };
  }
  if (spawn.marker_type !== "document_pickup") {
    return { name: localizedSpawnTitle(spawn), sequence, typeLabel: "" };
  }
  const title = String(spawn.display_name || "");
  const parenthetical = title.match(/\((?:Part\s+)?([IVX]+|\d+)\)$/i);
  if (parenthetical) return { name: `Note ${parenthetical[1]}`, sequence: "", typeLabel: "" };
  const trailing = title.match(/(?:Research|Tale)\s+([IVX]+|\d+)$/i);
  return { name: trailing ? `Note ${trailing[1]}` : title, sequence: "", typeLabel: "" };
}

function createSpawnChildRow(entry, siblings = [], siblingIndex = 0) {
  const { spawn, index } = entry;
  const item = state.data.itemsById.get(spawn.item_id);
  const row = document.createElement("button");
  row.type = "button";
  row.className = "item-spawn-child-row";
  row.dataset.spawnIndex = String(index);
  row.addEventListener("mousedown", preventControlFocus);
  row.addEventListener("click", (event) => {
    event.preventDefault();
    clearLocatedSpawn();
    toggleIndividualSpawn(entry);
    refreshVisibility();
  });

  const icon = CHEST_TIER_COLORS[spawn.chest_tier]
    ? chestGlyph(chestIconClasses("item-icon", spawn.chest_tier, isAncientChest(spawn)), spawn.icon || item?.icon)
    : iconWithSpecialBadge(
      makeIcon("item-icon", spawn.icon || item?.icon),
      spawn,
      item,
      "item-icon-badge-frame",
    );
  const text = document.createElement("span");
  text.className = "item-text";
  const strong = document.createElement("strong");
  const display = spawnChildDisplayParts(spawn, siblings, siblingIndex);
  strong.append(document.createTextNode(display.name));
  if (display.sequence) {
    const sequence = document.createElement("span");
    sequence.textContent = ` ${display.sequence}`;
    strong.append(sequence);
  }
  strong.title = spawn.display_name;
  const small = document.createElement("small");
  const area = spawn.marker_type === "treasure_chest" ? "" : areaShownName(spawn) || mapRegionForSpawn(spawn);
  small.textContent = [display.typeLabel, area].filter(Boolean).join(" \u2022 ");
  small.title = `${spawn.display_name} - ${small.textContent}`;
  text.append(strong, small);
  row.append(icon, text);
  return row;
}

function appendMapItemWithChildren(container, item, { child = false, allowExpansion = true } = {}) {
  const entries = activeMapSpawnEntries(item.item_id);
  const expandable = allowExpansion && itemHasSpawnChildren(item);
  container.append(createMapItemRow(item, { child, expandable }));
  if (!expandable || !state.expandedMapGroups.has(item.item_id)) return;
  const { wrapper, list } = createMapChildrenContainer(item.item_id, item.display_name);
  if (entries.some(({ spawn }) => CHEST_TIER_COLORS[spawn.chest_tier])) appendChestTierGroups(list, item, entries);
  else entries.forEach((entry, index) => list.append(createSpawnChildRow(entry, entries, index)));
  container.append(wrapper);
}

// The Chests filter opens into one group per tier, the same tabs as the Chests checklist (Basic, Exquisite,
// Magnificent, Ancient): each selects its chests together and opens with its own + into its chests, by area.
const CHEST_TIER_ORDER = Object.freeze({ blue: 0, purple: 1, gold: 2, red: 3 });

function chestIconClasses(base, tier, ancient) {
  return [base, "checklist-chest", `checklist-chest-${tier}`, ancient ? "checklist-chest-ancient" : ""]
    .filter(Boolean).join(" ");
}

function chestTierEntries(entries, tab) {
  return entries
    .filter(({ spawn }) => (
      tab.tier ? spawn.chest_tier === tab.tier && !isAncientChest(spawn) : isAncientChest(spawn)
    ))
    .sort((a, b) => (
      (CHEST_TIER_ORDER[a.spawn.chest_tier] ?? 9) - (CHEST_TIER_ORDER[b.spawn.chest_tier] ?? 9)
      || spawnSequenceKey(a.spawn).localeCompare(spawnSequenceKey(b.spawn))
      || (a.spawn.y - b.spawn.y)
      || (a.spawn.x - b.spawn.x)
    ));
}

function selectedSpawnCount(itemId, entries) {
  if (!state.enabled.has(itemId)) return 0;
  return entries.filter(({ spawn }) => !state.disabledSpawnIds.has(spawnSelectionId(spawn))).length;
}

// Select or clear some of an item's pins, leaving its other pins as they are.
function setSpawnEntriesSelection(itemId, entries, select) {
  const selection = itemSelectionState(itemId);
  const ids = entries.map(({ spawn }) => spawnSelectionId(spawn));
  if (select) {
    if (!selection.enabled) {
      state.enabled.add(itemId);
      selection.entries.forEach(({ spawn }) => state.disabledSpawnIds.add(spawnSelectionId(spawn)));
    }
    ids.forEach((id) => state.disabledSpawnIds.delete(id));
    return;
  }
  if (!selection.enabled) return;
  ids.forEach((id) => state.disabledSpawnIds.add(id));
  if (!selectedSpawnCount(itemId, selection.entries)) setItemSelection(itemId, false);
}

function appendChestTierGroups(list, item, entries) {
  CHEST_CHECKLIST_TABS.forEach((tab) => {
    const tierEntries = chestTierEntries(entries, tab);
    if (!tierEntries.length) return;
    const groupKey = `${item.item_id}#${tab.id}`;
    const label = window.AniipediaI18n.translate(tab.label);
    const expanded = state.expandedMapGroups.has(groupKey);
    const group = document.createElement("section");
    group.className = "map-item-group map-chest-tier-group";
    group.dataset.mapGroupKey = groupKey;

    const parent = document.createElement("div");
    parent.className = "map-group-row map-chest-tier-row";
    parent.dataset.mapGroupKey = groupKey;
    parent.dataset.chestTier = tab.id;
    parent.tabIndex = 0;
    parent.setAttribute("role", "button");
    const toggleSelection = () => {
      clearLocatedSpawn();
      setSpawnEntriesSelection(item.item_id, tierEntries, selectedSpawnCount(item.item_id, tierEntries) < tierEntries.length);
      refreshVisibility();
    };
    parent.addEventListener("mousedown", preventControlFocus);
    parent.addEventListener("click", (event) => {
      event.preventDefault();
      toggleSelection();
    });
    parent.addEventListener("keydown", (event) => {
      if (event.target !== parent || (event.key !== "Enter" && event.key !== " ")) return;
      event.preventDefault();
      toggleSelection();
    });

    const icon = chestGlyph(chestIconClasses("item-icon", tab.tier || "gold", !tab.tier), item.icon);
    const text = document.createElement("span");
    text.className = "item-text";
    const strong = document.createElement("strong");
    strong.textContent = label;
    const small = document.createElement("small");
    small.textContent = `${tierEntries.length} locations`;
    text.append(strong, small);
    const actions = document.createElement("span");
    actions.className = "item-row-actions";
    const count = document.createElement("span");
    count.className = "item-count";
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "map-group-toggle";
    toggle.textContent = expanded ? "-" : "+";
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.setAttribute("aria-label", `${expanded ? "Collapse" : "Expand"} ${label}`);
    toggle.addEventListener("mousedown", preventControlFocus);
    toggle.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (expanded) collapseMapGroup(groupKey);
      else {
        state.expandedMapGroups.add(groupKey);
        renderItems();
        refreshVisibility();
      }
    });
    actions.append(count, toggle);
    parent.append(icon, text, actions);
    group.append(parent);

    if (expanded) {
      const { wrapper, list: tierList } = createMapChildrenContainer(groupKey, label);
      tierEntries.forEach((entry, index) => tierList.append(createSpawnChildRow(entry, tierEntries, index)));
      group.append(wrapper);
    }
    list.append(group);
    state.renderedSpawnGroups.set(groupKey, { parent, itemId: item.item_id, entries: tierEntries, count });
  });
}

function mapItemsFullySelected(items) {
  return items.every((item) => {
    const selection = itemSelectionState(item.item_id);
    return selection.total > 0 && selection.selected === selection.total;
  });
}

function renderMapCollectionGroup(section, {
  groupKey,
  label,
  items,
  className = "",
  flattenSingleItem = false,
}) {
  if (!items.length) return;
  const expanded = state.expandedMapGroups.has(groupKey);
  const group = document.createElement("section");
  group.className = ["map-item-group", className].filter(Boolean).join(" ");
  group.dataset.mapGroupKey = groupKey;

  const parent = document.createElement("div");
  parent.className = ["map-group-row", className].filter(Boolean).join(" ");
  parent.dataset.mapGroupKey = groupKey;
  parent.tabIndex = 0;
  parent.setAttribute("role", "button");
  const toggleSelection = () => {
    clearLocatedSpawn();
    const selectAll = !mapItemsFullySelected(items);
    items.forEach((item) => setItemSelection(item.item_id, selectAll));
    refreshVisibility();
  };
  parent.addEventListener("mousedown", preventControlFocus);
  parent.addEventListener("click", (event) => {
    event.preventDefault();
    toggleSelection();
  });
  parent.addEventListener("keydown", (event) => {
    if (event.target !== parent || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    toggleSelection();
  });

  const icon = groupIconVisual(items);
  const text = document.createElement("span");
  text.className = "item-text";
  const strong = document.createElement("strong");
  strong.textContent = label;
  const small = document.createElement("small");
  const total = items.reduce((sum, item) => sum + activeMapSpawnEntries(item.item_id).length, 0);
  small.textContent = `${total} locations`;
  text.append(strong, small);
  const actions = document.createElement("span");
  actions.className = "item-row-actions";
  const count = document.createElement("span");
  count.className = "item-count";
  count.dataset.groupSelectionCount = "";
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "map-group-toggle";
  toggle.textContent = expanded ? "-" : "+";
  toggle.setAttribute("aria-expanded", String(expanded));
  toggle.setAttribute("aria-label", `${expanded ? "Collapse" : "Expand"} ${label}`);
  toggle.addEventListener("mousedown", preventControlFocus);
  toggle.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (expanded) collapseMapGroup(groupKey);
    else {
      state.expandedMapGroups.add(groupKey);
      renderItems();
      refreshVisibility();
    }
  });
  actions.append(count, toggle);
  parent.append(icon, text, actions);
  group.append(parent);

  if (expanded) {
    const { wrapper, list } = createMapChildrenContainer(groupKey, label);
    if (flattenSingleItem && items.length === 1) {
      const item = items[0];
      const entries = activeMapSpawnEntries(item.item_id);
      entries.forEach((entry, index) => list.append(createSpawnChildRow(entry, entries, index)));
    } else {
      items.forEach((item) => appendMapItemWithChildren(list, item, { child: true }));
    }
    group.append(wrapper);
  }
  section.append(group);
  state.renderedMapGroups.set(groupKey, { group, parent, items, label, count });
}

function luminGuideText(id, field) {
  const guide = state.checklistData?.lumin_guides?.find((entry) => entry.id === id);
  if (!guide) return "";
  return window.AniipediaI18n.translateUid(guide.localization_uids?.[field], guide[field] || "");
}

function appendLuminMapSource(section, { label, description, items, note = "" }) {
  if (!items.length) return;
  const group = document.createElement("section");
  group.className = "map-lumin-source";
  const heading = document.createElement("div");
  heading.className = "map-lumin-source-heading";
  const title = document.createElement("strong");
  title.textContent = window.AniipediaI18n.translate(label);
  const count = document.createElement("span");
  const total = items.reduce((sum, item) => sum + activeMapSpawnEntries(item.item_id).length, 0);
  count.textContent = `${total} ${total === 1 ? "location" : "locations"}`;
  heading.append(title, count);
  group.append(heading);
  if (description) {
    const detail = document.createElement("p");
    detail.textContent = description;
    group.append(detail);
  }
  if (note) {
    const caveat = document.createElement("small");
    caveat.textContent = note;
    group.append(caveat);
  }
  items.forEach((item) => appendMapItemWithChildren(group, item));
  section.append(group);
}

function renderLuminMapSources(section, layerItems) {
  const byType = (type) => layerItems.filter((item) => item.marker_type === type);
  appendLuminMapSource(section, {
    label: "Map-marked Lumin Amber",
    description: "Individual Amber pins from the current game map. These markers do not identify whether an Amber is guarded or part of an ecosystem challenge.",
    items: byType("lumin_amber"),
  });
  appendLuminMapSource(section, {
    label: "Lumin Collection & Runaway Amber",
    description: luminGuideText("lumin-collection", "description"),
    note: `${luminGuideText("runaway-amber", "description")} Runaway Amber is named on its individual map entry; the game files do not give it a separate marker type.`,
    items: byType("lumin_event"),
  });
  appendLuminMapSource(section, {
    label: "Lumin Markings",
    description: "Map-marked Lumin challenges with their own locations and completion state.",
    items: byType("lumin_marking"),
  });
  const bossItems = layerItems.filter((item) => item.source_kind === "current_field_boss_lumin_reward");
  const bossSpawns = bossItems.flatMap((item) => activeMapSpawnEntries(item.item_id).map(({ spawn }) => spawn));
  const alphaCount = bossSpawns.filter((spawn) => spawn.special_type === "Alpha").length;
  const omegaCount = bossSpawns.filter((spawn) => spawn.special_type === "Omega").length;
  appendLuminMapSource(section, {
    label: "Field boss first clears",
    description: "One Lumin Amber for the first clear of each verified field boss. These are one-time rewards, not repeatable drops.",
    note: `${alphaCount} Alpha · ${omegaCount} Omega`,
    items: bossItems,
  });

  const blessedDescription = luminGuideText("blessed-aniimo", "description");
  if (blessedDescription) {
    const blessed = document.createElement("aside");
    blessed.className = "map-lumin-source map-lumin-unplaced";
    const title = document.createElement("strong");
    title.textContent = luminGuideText("blessed-aniimo", "name") || "Blessed Aniimo";
    const detail = document.createElement("p");
    detail.textContent = blessedDescription;
    const note = document.createElement("small");
    // Each Blessed Aniimo is a fixed spot whose Amber is its reward (its sandbox, "赐福"): counted like the other kinds.
    const blessedCount = [...Object.values(LUMIN_AMBER_KINDS), ...Object.values(LUMIN_AMBER_KINDS_BY_KEY)]
      .filter(([amberKind]) => amberKind === "blessing").length;
    note.textContent = `${blessedCount} Ambers on Whisperwake Isles and Breezy Plains are a Blessed Aniimo's reward: their pins say "Blessing" under Lumin source and name the Aniimo.`;
    blessed.append(title, detail, note);
    section.append(blessed);
  }

  const otherGuides = ["guarded-amber", "ecosystem-amber"];
  otherGuides.forEach((id) => {
    const description = luminGuideText(id, "description");
    if (!description) return;
    const info = document.createElement("aside");
    info.className = "map-lumin-source map-lumin-unplaced";
    const title = document.createElement("strong");
    title.textContent = luminGuideText(id, "name");
    const detail = document.createElement("p");
    detail.textContent = description;
    const note = document.createElement("small");
    const kind = id === "guarded-amber" ? "guarded" : "blend_in";
    const count = [...Object.values(LUMIN_AMBER_KINDS), ...Object.values(LUMIN_AMBER_KINDS_BY_KEY)]
      .filter(([amberKind]) => amberKind === kind).length;
    note.textContent = `${count} Ambers on Whisperwake Isles and Breezy Plains are this kind: their pins say "${LUMIN_AMBER_KIND_LABELS[kind]}" under Lumin source.`;
    info.append(title, detail, note);
    section.append(info);
  });

  const recognized = new Set([
    ...byType("lumin_amber"),
    ...byType("lumin_event"),
    ...byType("lumin_marking"),
    ...bossItems,
  ]);
  layerItems.filter((item) => !recognized.has(item))
    .forEach((item) => appendMapItemWithChildren(section, item));
}

// What each Whisperwake Lumin Amber is and what makes it appear, by its scene record (a pin's source_record_id).
// Read from the game's scene data: an Amber's chest entity belongs to a level-design sandbox whose name gives its
// puzzle type (blend-in, Lumin collection, guarded, totem ruins, blessing, plain reward) and whose level items hold
// the details (a collection's count and time limit, the species a blend-in links you as, the guards).
const LUMIN_AMBER_KIND_LABELS = Object.freeze({
  blend_in: "Blend in",
  collection: "Lumin collection",
  guarded: "Guarded Amber",
  totem: "Totem ruins",
  blessing: "Blessing",
  puzzle: "Puzzle",
  free: "Free pickup",
  marking: "Lumin Marking",
  runaway: "Runaway Amber",
  migration: "Migration",
  help: "Help the Aniimo",
});
// Breezy Plains' Ambers, by coordinate_key (lumin-routes.js): not every pin there carries a record id.
const LUMIN_AMBER_KINDS_BY_KEY = window.ANIILOGS_LUMIN_KINDS || {};
const LUMIN_AMBER_KINDS = Object.freeze({
  "91049896": ["blend_in", "Twine as Bubbeep near the group, then talk to them; the Amber appears after."],
  "91052948": ["totem", "Solve the totem ruin puzzle here; the Amber appears when it's done."],
  "91053558": ["guarded", "Defeat the Aniimo guarding it (Shelly); the Amber is released after."],
  "91062381": ["totem", "Solve the totem ruin puzzle here; the Amber appears when it's done."],
  "91102468": ["puzzle", "Finish this spot's puzzle (involves Dewlop); the Amber appears after."],
  "91103745": ["blessing", "Find Blessed Bubbeep here and finish its event; the Amber is its reward."],
  "91117294": ["collection", "Start the timed run at its marker and collect 19 Lumin energy within 90 s; the Amber appears when you finish."],
  "91123960": ["blend_in", "Twine as Salabask near the group, then talk to them; the Amber appears after."],
  "91125434": ["totem", "Solve the totem ruin puzzle here; the Amber appears when it's done."],
  "91126628": ["totem", "Solve the totem ruin puzzle here; the Amber appears when it's done."],
  "91126975": ["guarded", "Defeat the Aniimo guarding it (Dewlop); the Amber is released after."],
  "91127909": ["guarded", "Defeat the Aniimo guarding it (Puffby); the Amber is released after."],
  "91128879": ["collection", "Collect the scattered Lumin energy; the Amber appears when you finish."],
  "91130755": ["collection", "Start the timed run at its marker and collect 12 Lumin energy within 100 s; the Amber appears when you finish."],
  "91150202": ["totem", "Solve the totem ruin puzzle here; the Amber appears when it's done."],
  "91168696": ["totem", "Solve the totem ruin puzzle here; the Amber appears when it's done."],
  "91193895": ["collection", "Start the timed run at its marker and collect 8 Lumin energy within 35 s; the Amber appears when you finish."],
  "91258720": ["guarded", "Defeat the Aniimo guarding it (Salabask); the Amber is released after."],
  "91309108": ["blessing", "Find Blessed Salabask here and finish its event; the Amber is its reward."],
  "91310360": ["blessing", "Find Blessed Sugarfish here and finish its event; the Amber is its reward."],
  "91324162": ["blend_in", "Twine as Puffby and join the group; the Amber appears after."],
  "91332947": ["blessing", "Find Blessed Popapus here and finish its event; the Amber is its reward."],
  "91342330": ["totem", "Solve the totem ruin puzzle here; the Amber appears when it's done."],
  "91346967": ["collection", "Start the timed run at its marker and collect 9 Lumin energy within 100 s; the Amber appears when you finish."],
  "91346975": ["collection", "Start the timed run at its marker and collect 9 Lumin energy within 40 s; the Amber appears when you finish."],
  "91346997": ["runaway", "Chase the Runaway Amber along its flight (25 s); it lands where this pin is."],
  "91354871": ["puzzle", "Defeat the Tressixes to open the real chest."],
  "91357542": ["guarded", "Defeat the Aniimo guarding it (Coinwisp); the Amber is released after."],
  "91357563": ["guarded", "Defeat the Aniimo guarding it (Reefish); the Amber is released after."],
  "91357579": ["guarded", "Defeat the Aniimo guarding it (Tressix, Stashix); the Amber is released after."],
  "91357592": ["guarded", "Defeat the Aniimo guarding it (Eko); the Amber is released after."],
  "91363818": ["collection", "Start the timed run at its marker and collect 8 Lumin energy within 35 s; this Amber waits up high near the end."],
  "91363980": ["collection", "Start the timed run at its marker and collect 8 Lumin energy within 99 s; the Amber appears when you finish."],
  "91364317": ["collection", "Start the timed run at its marker and collect 26 Lumin energy within 60 s; the Amber appears when you finish."],
  "91364872": ["collection", "Placed up high, but no Lumin collection or other event in the game starts it yet."],
  "91367314": ["totem", "Solve the totem ruin puzzle here; the Amber appears when it's done."],
  "91369843": ["totem", "Solve the totem ruin puzzle here; the Amber appears when it's done."],
  "91371046": ["collection", "Start the timed run at its marker and collect 14 Lumin energy within 90 s; the Amber appears when you finish."],
  "91371964": ["totem", "Solve the totem ruin puzzle here; the Amber appears when it's done."],
  "91381593": ["guarded", "Defeat the Aniimo guarding it (Eko); the Amber is released after."],
  "91392259": ["guarded", "Defeat the Aniimo guarding it (Sugarfish); the Amber is released after."],
  "91393436": ["guarded", "Defeat the Aniimo guarding it (Squarrel); the Amber is released after."],
  "91393901": ["guarded", "Defeat the Aniimo guarding it (Popapus); the Amber is released after."],
  "91399363": ["blend_in", "Twine as Prawnch near the group, then talk to them; the Amber appears after."],
  "91418260": ["puzzle", "Finish this spot's puzzle (involves Octopus at Work); the Amber appears after."],
  "91418724": ["blessing", "Find Blessed Jeglid here and finish its event; the Amber is its reward."],
  "91421131": ["totem", "Solve the totem ruin puzzle here; the Amber appears when it's done."],
  "91446661": ["totem", "Solve the totem ruin puzzle here; the Amber appears when it's done."],
  "91453985": ["blend_in", "Twine as Jarley and join the group; the Amber appears after."],
  "91469641": ["collection", "Start the timed run at its marker and collect 9 Lumin energy within 45 s; the Amber appears when you finish."],
  "91499127": ["free", "No puzzle here: reach it and open it."],
  "91506775": ["blessing", "Find Blessed Prawnch, Puzzled Prawnch here and finish its event; the Amber is its reward."],
  "91508291": ["free", "No puzzle here: reach it and open it."],
  "91513222": ["guarded", "Defeat the Aniimo guarding it (Sugarfish, Sugarslime); the Amber is released after."],
  "91514615": ["guarded", "Defeat the Aniimo guarding it (Prawnch, Jabster); the Amber is released after."],
  "91529069": ["blessing", "Find Blessed Hypnowl here and finish its event; the Amber is its reward."],
  "91530189": ["free", "No puzzle here: reach it and open it."],
  "91532100": ["collection", "Start the timed run at its marker and collect 17 Lumin energy within 50 s; the Amber appears when you finish."],
  "91532442": ["collection", "Collect the scattered Lumin energy; the Amber appears when you finish."],
  "91535345": ["collection", "Start the timed run at its marker and collect 11 Lumin energy within 45 s; the Amber appears when you finish."],
  "91548194": ["blessing", "Find the Blessed Tressix here and finish its event; the Amber is its reward."],
  "91558483": ["blessing", "Find the Blessed Reefish here and finish its event; the Amber is its reward."],
  "91559669": ["blessing", "Find the Blessed Tempecho here and finish its event; the Amber is its reward."],
  "91563057": ["blessing", "Find the Blessed Coinwisp here and finish its event; the Amber is its reward."],
  "91567937": ["blessing", "Find Blessed Eko here and finish its event; the Amber is its reward."],
  "91571077": ["free", "No puzzle here: reach it and open it."],
  "91594942": ["free", "No puzzle here: reach it and open it."],
  "91596448": ["blend_in", "Twine as Reefish and join the group; the Amber appears after."],
  "91599361": ["blend_in", "Twine as Tempecho and join the group; the Amber appears after."],
  "91600466": ["free", "No puzzle here: reach it and open it."],
  "91600476": ["free", "No puzzle here: reach it and open it."],
  "91600485": ["free", "No puzzle here: reach it and open it."],
  "91600500": ["free", "No puzzle here: reach it and open it."],
  "91600538": ["free", "No puzzle here: reach it and open it."],
  "91600540": ["free", "No puzzle here: reach it and open it."],
  "91626108": ["collection", "Start the timed run at its marker and collect 16 Lumin energy within 50 s; the Amber appears when you finish."],
  "91636875": ["blend_in", "Twine as Popapus and join the group; the Amber appears after."],
  "91641261": ["blessing", "Find the Blessed Coinwisp here and finish its event; the Amber is its reward."],
  "91653848": ["free", "No puzzle here: reach it and open it."],
  "91655618": ["totem", "Solve the totem ruin puzzle here; the Amber appears when it's done."],
  "91655721": ["totem", "Solve the totem ruin puzzle here; the Amber appears when it's done."],
  "91657063": ["totem", "Solve the totem ruin puzzle here; the Amber appears when it's done."],
  "91676657": ["blessing", "Find the Blessed Dewlop here and finish its event; the Amber is its reward."],
  "91679841": ["blessing", "Find the Blessed Cheekie here and finish its event; the Amber is its reward."],
  "91679901": ["free", "It lies under fragile ice: break the ice, then open it."],
  "91681721": ["free", "No puzzle here: reach it and open it."],
  "91682648": ["free", "No puzzle here: reach it and open it."],
  "91682873": ["collection", "Start the timed run at its marker and collect 7 Lumin energy within 31 s; the Amber appears when you finish."],
  "91684086": ["free", "No puzzle here: reach it and open it."],
  "91684472": ["guarded", "Defeat the Aniimo guarding it (Cheekie, Wavwal); the Amber is released after."],
  "91685182": ["free", "No puzzle here: reach it and open it."],
  "91693156": ["blessing", "Find the Blessed Stroop here and finish its event; the Amber is its reward."],
  "91698404": ["blessing", "Dig the Blessed Sugarfish out of the mound here; the Amber is its reward."],
  "91698712": ["blend_in", "Twine as Coinwisp and bury yourself in the sand with the group; the Amber appears after."],
  "91702037": ["blend_in", "Twine as Squarrel, bring a Toughnut and join the circle; the Amber appears after."],
  "91719316": ["free", "No puzzle here: reach it and open it."],
  "91719328": ["free", "No puzzle here: reach it and open it."],
  "91719332": ["free", "No puzzle here: reach it and open it."],
  "91719339": ["free", "No puzzle here: reach it and open it."],
  "91719348": ["free", "No puzzle here: reach it and open it."],
  "91719375": ["free", "No puzzle here: reach it and open it."],
  "91719396": ["free", "No puzzle here: reach it and open it."],
  "91719409": ["free", "No puzzle here: reach it and open it."],
  "91721635": ["totem", "Solve the totem ruin puzzle here; the Amber appears when it's done."],
  "91722324": ["totem", "Solve the totem ruin puzzle here; the Amber appears when it's done."],
  "91724914": ["help", "Help Squarrel find the missing Toughnuts; the Amber is your thanks."],
  "91731349": ["free", "No puzzle here: reach it and open it."],
  "91911169": ["help", "Help Jarley fire up the kiln; the Amber is your thanks."],
  "91926014": ["blessing", "Set the Blessed Jarley's jars upright; the Amber is its reward."],
  "91927014": ["blessing", "Help the Blessed Squarrel tidy up its crates; the Amber is its reward."],
});

function luminMapMetadata(spawn) {
  if (spawn.marker_type === "field_boss_lumin_reward") {
    return {
      source: `${spawn.special_type || "Field boss"} first clear`,
      guide: "One-time reward for the first defeat of this field boss.",
    };
  }
  if (spawn.marker_type === "lumin_event") {
    const runaway = /^Runaway Amber:/i.test(String(spawn.display_name || ""));
    return {
      source: runaway ? "Runaway Amber" : "Lumin Collection / event",
      guide: luminGuideText(runaway ? "runaway-amber" : "lumin-collection", "description"),
    };
  }
  if (spawn.marker_type === "lumin_amber") {
    const known = LUMIN_AMBER_KINDS[String(spawn.source_record_id || "")]
      || LUMIN_AMBER_KINDS_BY_KEY[String(spawn.coordinate_key || "")];
    if (known) {
      const [kind, how] = known;
      return {
        source: LUMIN_AMBER_KIND_LABELS[kind] || "Lumin Amber",
        guide: spawn.reward_of ? `${how} The in-game map marks the puzzle, not this Amber.` : how,
      };
    }
    // A Lumin puzzle's reward chest: the in-game map marks the puzzle (reward_of), not the Amber.
    if (spawn.in_game_map_mark === false && spawn.reward_of) {
      return {
        source: "Lumin puzzle reward",
        guide: "Appears when you finish the puzzle in its \"Reward of\" row. The in-game map marks that puzzle, not this Amber.",
      };
    }
    // Placed from the game's chest record; no in-game map mark points at it.
    if (spawn.in_game_map_mark === false) {
      return {
        source: "Amber without an in-game map marker",
        guide: "The in-game map does not mark this Amber; its position comes from the game's scene data.",
      };
    }
    return {
      source: "Map-marked Amber",
      guide: "The in-game map marks this Amber.",
    };
  }
  if (spawn.marker_type === "lumin_marking") {
    return { source: "Lumin Marking", guide: "Complete this map-marked Lumin challenge." };
  }
  return null;
}

const TELEPORT_GROUPS = [
  { id: "bloom", label: "Blooms" },
  { id: "bloom_branch", label: "Bloom Branches" },
  { id: "sanctum", label: "Sanctums" },
  { id: "branch", label: "Branches" },
  { id: "outpost", label: "Outposts" },
  { id: "rv_park", label: "RV Parks" },
  { id: "transporter", label: "Transporters" },
  { id: "nurture", label: "Nurture Sites" },
  { id: "vein_abundance", label: "Vein Abundance Sites" },
  { id: "vein_rift", label: "Vein Rifts" },
];

const FLAT_TELEPORT_GROUPS = new Set([
  "bloom",
  "bloom_branch",
  "sanctum",
  "rv_park",
  "transporter",
  "vein_abundance",
]);

const EGG_GROUPS = [
  { id: "elite", label: "Elite Eggs", className: "elite-egg" },
  { id: "alpha", label: "Alpha Eggs", className: "alpha-egg" },
];

function renderEggGroups(section, layerItems) {
  EGG_GROUPS.forEach(({ id, label, className }) => {
    const items = layerItems.filter((item) => eggKindForItem(item) === id);
    renderMapCollectionGroup(section, {
      groupKey: `egg-group:${id}`,
      label,
      items,
      className,
    });
  });
}

function createMiscGroupSection(label) {
  const collapsed = state.collapsedMiscGroups.has(label);
  const wrapper = document.createElement("section");
  wrapper.className = "misc-group-section";
  wrapper.dataset.miscGroup = label;

  const heading = document.createElement("button");
  heading.type = "button";
  heading.className = "misc-group-heading";
  heading.dataset.miscGroup = label;
  heading.setAttribute("aria-label", label);
  heading.setAttribute("aria-expanded", String(!collapsed));
  heading.addEventListener("mousedown", preventControlFocus);

  const marker = document.createElement("span");
  marker.className = "misc-group-heading-marker";
  marker.textContent = collapsed ? "+" : "−";
  const title = document.createElement("span");
  title.className = "misc-group-heading-title";
  title.textContent = label;
  heading.append(marker, title);

  const content = document.createElement("div");
  content.className = "misc-group-content";
  content.hidden = collapsed;

  heading.addEventListener("click", (event) => {
    event.preventDefault();
    const nextCollapsed = !state.collapsedMiscGroups.has(label);
    if (nextCollapsed) state.collapsedMiscGroups.add(label);
    else state.collapsedMiscGroups.delete(label);
    content.hidden = nextCollapsed;
    marker.textContent = nextCollapsed ? "+" : "−";
    heading.setAttribute("aria-expanded", String(!nextCollapsed));
  });

  wrapper.append(heading, content);
  return { wrapper, content };
}

function renderTeleportGroups(section, layerItems) {
  const grouped = new Set();
  TELEPORT_GROUPS.forEach(({ id, label }) => {
    const items = layerItems.filter((item) => item.teleport_type === id);
    items.forEach((item) => grouped.add(item.item_id));
    renderMapCollectionGroup(section, {
      groupKey: `teleport-group:${id}`,
      label,
      items,
      flattenSingleItem: FLAT_TELEPORT_GROUPS.has(id),
    });
  });
  const ungrouped = layerItems.filter((item) => !grouped.has(item.item_id));
  ungrouped.forEach((item) => appendMapItemWithChildren(section, item));
}

function refreshGroupedItemControls() {
  for (const row of els.itemList.querySelectorAll(".item-row")) {
    const item = state.data.itemsById.get(row.dataset.itemId);
    if (!item) continue;
    const selection = itemSelectionState(item.item_id);
    const full = selection.total > 0 && selection.selected === selection.total;
    const partial = selection.selected > 0 && !full;
    row.classList.toggle("enabled", full);
    row.classList.toggle("partially-enabled", partial);
    row.setAttribute("aria-pressed", partial ? "mixed" : String(full));
    const count = row.querySelector("[data-item-selection-count]");
    if (count) {
      count.textContent = partial
        ? `${selection.selected}/${selection.total}`
        : isEggItem(item) && !selection.total ? "No pin" : selection.total;
    }
  }

  for (const row of els.itemList.querySelectorAll(".item-spawn-child-row")) {
    const index = Number(row.dataset.spawnIndex);
    const spawn = state.data.spawns[index];
    const selected = spawn
      && state.enabled.has(spawn.item_id)
      && !state.disabledSpawnIds.has(spawnSelectionId(spawn));
    row.classList.toggle("enabled", Boolean(selected));
    row.setAttribute("aria-pressed", String(Boolean(selected)));
    if (spawn && state.search.length) {
      const item = state.data.itemsById.get(spawn.item_id);
      const parentMatches = item && searchHits(item.direct_search_text, state.search);
      row.hidden = !parentMatches && !searchHits(spawn.search_text, state.search);
    } else {
      row.hidden = false;
    }
  }

  state.renderedSpawnGroups.forEach(({ parent, itemId, entries, count }) => {
    const selected = selectedSpawnCount(itemId, entries);
    const full = entries.length > 0 && selected === entries.length;
    const partial = selected > 0 && !full;
    parent.classList.toggle("enabled", full);
    parent.classList.toggle("partially-enabled", partial);
    parent.setAttribute("aria-pressed", partial ? "mixed" : String(full));
    count.textContent = partial ? `${selected}/${entries.length}` : entries.length;
  });

  state.renderedMapGroups.forEach(({ group, parent, items, label, count }) => {
    const selections = items.map((item) => itemSelectionState(item.item_id));
    const total = selections.reduce((sum, selection) => sum + selection.total, 0);
    const selected = selections.reduce((sum, selection) => sum + selection.selected, 0);
    const full = total > 0 && selected === total;
    const partial = selected > 0 && !full;
    parent.classList.toggle("enabled", full);
    parent.classList.toggle("partially-enabled", partial);
    parent.setAttribute("aria-pressed", partial ? "mixed" : String(full));
    count.textContent = partial ? `${selected}/${total}` : total;
    const matches = !state.search.length
      || searchHits(searchText([label]), state.search)
      || items.some((item) => itemMatches(item));
    group.hidden = !matches;
  });
}

function refreshVisibility() {
  const visibleEntries = visibleSpawnEntries();
  state.visibleEntries = visibleEntries;
  renderPins(visibleEntries);

  for (const row of els.itemList.querySelectorAll(".item-row")) {
    const item = state.data.itemsById.get(row.dataset.itemId);
    row.hidden = !itemMatches(item);
  }
  refreshGroupedItemControls();

  for (const group of els.itemList.querySelectorAll(".misc-group-section")) {
    const visibleGroupRows = [...group.querySelectorAll(".item-row, .map-group-row")].some((row) => (
      !row.hidden && !row.closest(".map-item-group")?.hidden
    ));
    group.hidden = !visibleGroupRows;
  }

  for (const section of els.itemList.querySelectorAll(".layer-panel")) {
    const rows = [...section.querySelectorAll(".item-row, .map-group-row")];
    const visibleRows = rows.filter((row) => (
      !row.hidden && !row.closest(".map-item-group")?.hidden
    )).length;
    const tab = els.layerTabs.querySelector(`[data-layer-id="${section.dataset.layerId}"]`);
    section.hidden = section.dataset.layerId !== state.activeLayer;
    if (tab) {
      tab.hidden = state.search.length > 0 && visibleRows === 0;
      tab.setAttribute("aria-selected", String(section.dataset.layerId === state.activeLayer));
      tab.tabIndex = section.dataset.layerId === state.activeLayer ? 0 : -1;
    }
  }

  const activeTab = els.layerTabs.querySelector(`.layer-tab[data-layer-id="${state.activeLayer}"]`);
  if (activeTab?.hidden) {
    const nextTab = [...els.layerTabs.querySelectorAll(".layer-tab")].find((tab) => !tab.hidden);
    if (nextTab) {
      state.activeLayer = nextTab.dataset.layerId;
      refreshVisibility();
      return;
    }
  }

  updateFilterCount();
  updateSharePinsButton();
  stabilizeViewport();
}

function renderItems() {
  els.layerTabs.textContent = "";
  els.itemList.textContent = "";
  state.renderedMapGroups.clear();
  state.renderedSpawnGroups.clear();
  const mapItems = activeMapItems();
  const layers = state.data.layers?.length
    ? state.data.layers
    : [{ id: "items", label: "Items" }, { id: "aniimo", label: "Aniimo" }, { id: "eggs", label: "Eggs" }];
  const layersWithItems = layers.filter((layer) => mapItems.some((item) => item.layer_id === layer.id));
  if (!layersWithItems.some((layer) => layer.id === state.activeLayer)) {
    state.activeLayer = layersWithItems[0]?.id || "";
  }

  layersWithItems.forEach((layer) => {
    const layerItems = mapItems
      .filter((item) => item.layer_id === layer.id)
      .sort((a, b) => compareLayerItems(a, b, layer.id));

    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "layer-tab";
    tab.dataset.layerId = layer.id;
    tab.id = `layer-tab-${layer.id}`;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", `layer-panel-${layer.id}`);
    tab.setAttribute("aria-selected", String(layer.id === state.activeLayer));
    tab.tabIndex = layer.id === state.activeLayer ? 0 : -1;
    tab.addEventListener("click", () => {
      clearLocatedSpawn();
      state.activeLayer = layer.id;
      refreshVisibility();
    });
    tab.addEventListener("dblclick", (event) => {
      event.preventDefault();
      clearLocatedSpawn();
      state.activeLayer = layer.id;
      const selectableItems = layerItems.filter((item) => itemMatches(item));
      selectableItems.forEach((item) => setItemSelection(item.item_id, true));
      refreshVisibility();
    });
    const tabLabel = document.createElement("span");
    tabLabel.textContent = layer.label;
    tab.append(tabLabel);
    els.layerTabs.append(tab);

    const section = document.createElement("section");
    section.className = "layer-panel";
    section.dataset.layerId = layer.id;
    section.id = `layer-panel-${layer.id}`;
    section.setAttribute("role", "tabpanel");
    section.setAttribute("aria-labelledby", tab.id);
    section.hidden = layer.id !== state.activeLayer;

    if (layer.id === "eggs") {
      renderEggGroups(section, layerItems);
      els.itemList.append(section);
      return;
    }

    if (layer.id === "teleports") {
      renderTeleportGroups(section, layerItems);
      els.itemList.append(section);
      return;
    }

    if (layer.id === "ambers") {
      renderLuminMapSources(section, layerItems);
      els.itemList.append(section);
      return;
    }

    let previousMiscGroup = "";
    let miscGroupContent = null;
    layerItems.forEach((item) => {
      if (layer.id === "misc") {
        const miscGroup = miscGroupForItem(item);
        if (miscGroup !== previousMiscGroup) {
          const groupSection = createMiscGroupSection(miscGroup);
          section.append(groupSection.wrapper);
          miscGroupContent = groupSection.content;
          previousMiscGroup = miscGroup;
        }
      }

      appendMapItemWithChildren(miscGroupContent || section, item, {
        allowExpansion: layer.id !== "aniimo",
      });
    });

    els.itemList.append(section);
  });
  scheduleLayerTabFit();
}

// The filter tabs share their row in equal columns. A column is at least as wide as the longest tab's word, so no
// word is cut; a row too short for that takes fewer columns. ("アニモのタマゴ" lost its last letter in the 105px
// columns of a phone.) styles.css reads the width as --layer-tab-min. Measured right after the tabs are made, when
// their words are in the page's language, and again when the row comes on screen or changes size.
function fitLayerTabColumns() {
  const labels = [...els.layerTabs.querySelectorAll(".layer-tab:not([hidden]) > span:first-child")];
  // (the word's own width, not its box's: the box is as wide as the tab, and a cut word's box is narrower than the word)
  const range = document.createRange();
  const widest = Math.max(0, ...labels.map((label) => {
    range.selectNodeContents(label);
    return range.getBoundingClientRect().width;
  }));
  if (!widest) return; // not on screen (another view is open): the size watcher measures it when it is
  // What a tab has around its word (padding and border; a "1px" border is 0.67px on a screen scaled 150%), and the
  // column to the hundredth of a pixel: a word that fits its column today by less than a pixel keeps it.
  const around = labels[0].parentElement.getBoundingClientRect().width - labels[0].getBoundingClientRect().width;
  const min = `${Math.max(LAYER_TAB_MIN_WIDTH, Math.ceil((widest + around) * 100) / 100)}px`;
  if (els.layerTabs.style.getPropertyValue("--layer-tab-min") !== min) els.layerTabs.style.setProperty("--layer-tab-min", min);
}

function scheduleLayerTabFit() {
  if (state.layerTabFitTimer) return;
  // (a timer, not a frame: it runs once the tabs' words have been put into the page's language, also in a tab that is
  // not in front and draws no frames)
  state.layerTabFitTimer = window.setTimeout(() => {
    state.layerTabFitTimer = 0;
    fitLayerTabColumns();
  }, 0);
}

// A treasure chest's outline, by how it looks in the game (its model): Basic blue, Exquisite purple, Magnificent gold.
const CHEST_TIER_COLORS = Object.freeze({ blue: "#4da3ff", purple: "#b57cff", gold: "#f2c14e", red: "#ff4d4d" });
// Ancient chests (the old-style models) get a pearlescent outline instead: a soft hue on each side.
const CHEST_OUTLINE_OFFSETS = [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5], [1.1, 1.1], [-1.1, 1.1], [1.1, -1.1], [-1.1, -1.1]];
// Ancient chests: a rainbow edge running round the chest and a pearly sheen across its tier colour.
const CHEST_PEARL_COLORS = ["#ff4fd8", "#ffe14d", "#4dffb8", "#3fd9ff", "#9d6bff"];
const CHEST_PEARL_EDGE_SCALE = 1.24;
// The chest mark filled with its tier's colour (the mark is a mask over a block of colour), inside an element that
// carries the outline (white, or pearlescent for an Ancient chest).
function chestGlyph(className, source) {
  const glyph = document.createElement("span");
  glyph.className = `${className} chest-glyph`;
  glyph.setAttribute("aria-hidden", "true");
  if (source) glyph.style.setProperty("--chest-icon", `url("${contentUrl(source)}")`);
  const edge = document.createElement("span");
  edge.className = "chest-glyph-edge";             // the Ancient chest's rainbow edge (hidden on the others)
  const fill = document.createElement("span");
  fill.className = "chest-glyph-fill";
  glyph.append(edge, fill);
  return glyph;
}

function isAncientChest(subject) {
  return subject?.chest_style === "ancient"
    || /\(ancient\)/u.test(String(subject?.display_type_label || subject?.name || ""));
}

// A loaded icon filled with one colour (its shape kept), cached per icon and colour: a chest's outline on the canvas map.
const tintedIcons = new Map();
function tintedCanvasIcon(image, color) {
  const key = `${image.src}|${color}`;
  let tinted = tintedIcons.get(key);
  if (!tinted) {
    tinted = document.createElement("canvas");
    tinted.width = image.naturalWidth;
    tinted.height = image.naturalHeight;
    const context = tinted.getContext("2d");
    context.drawImage(image, 0, 0);
    context.globalCompositeOperation = "source-in";
    context.fillStyle = color;
    context.fillRect(0, 0, tinted.width, tinted.height);
    tintedIcons.set(key, tinted);
  }
  return tinted;
}

// An Ancient chest's layers on the canvas map, cached per icon: "edge" (the mark in a rainbow running round it, drawn
// larger behind the chest) and "sheen" (a white band across the mark, drawn over its tier colour).
const pearlLayers = new Map();
function pearlCanvasLayer(image, kind) {
  const key = `${image.src}|${kind}`;
  let layer = pearlLayers.get(key);
  if (!layer) {
    layer = document.createElement("canvas");
    const width = layer.width = image.naturalWidth;
    const height = layer.height = image.naturalHeight;
    const context = layer.getContext("2d");
    context.drawImage(image, 0, 0);
    context.globalCompositeOperation = "source-in";
    let paint;
    if (kind === "edge") {
      paint = context.createConicGradient
        ? context.createConicGradient(0, width / 2, height / 2)
        : context.createLinearGradient(0, 0, width, height);
      CHEST_PEARL_COLORS.concat(CHEST_PEARL_COLORS[0])
        .forEach((color, n, all) => paint.addColorStop(n / (all.length - 1), color));
    } else {
      paint = context.createLinearGradient(0, 0, width, height);
      paint.addColorStop(0.3, "rgba(255, 255, 255, 0)");
      paint.addColorStop(0.45, "rgba(255, 255, 255, 0.75)");
      paint.addColorStop(0.6, "rgba(255, 255, 255, 0)");
    }
    context.fillStyle = paint;
    context.fillRect(0, 0, width, height);
    pearlLayers.set(key, layer);
  }
  return layer;
}

function pinClassName(spawn) {
  return [
    "pin",
    spawn.marker_type === "elite_egg" ? "pin-elite-egg" : "",
    spawn.marker_type === "alpha_egg" ? "pin-alpha-egg" : "",
    spawn.marker_type === "aniimo_spawn" ? "pin-aniimo-spawn" : "",
    spawn.marker_type === "aniimo_spawn" && spawn.aniimo_id ? "pin-specific-aniimo" : "",
    // Alpha/Omega first-clear rewards show the boss Aniimo's portrait (release data), framed like the boss pin.
    spawn.marker_type === "field_boss_lumin_reward" && /(?:PlayerHead|PetHead)_/u.test(spawn.icon || "") ? "pin-specific-aniimo" : "",
    spawn.layer_id === "teleports" ? "pin-teleport" : "",
    spawn.layer_id === "ambers" ? "pin-amber" : "",
    CHEST_TIER_COLORS[spawn.chest_tier] ? `pin-chest pin-chest-${spawn.chest_tier}` : "",
    CHEST_TIER_COLORS[spawn.chest_tier] && isAncientChest(spawn) ? "pin-chest-ancient" : "",
    spawn.marker_type === "underground_entrance" ? "pin-underground" : "",
    spawn.marker_type === "physical_reward_source" ? "pin-physical-reward-source" : "",
    spawn.is_underground ? "pin-underground-marker" : "",
    spawnCollected(spawn) ? "pin-completed" : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function availabilityLabelForSpawn(spawn) {
  return typeof spawn?.availability?.label === "string" ? spawn.availability.label : "";
}

function isAstraMarkPointIcon(source) {
  return String(source || "").includes("/map-markpoint-3535596/")
    || String(source || "").includes("/map-markpoint-3528012/");
}

function createMarkerPin(entry) {
  const { spawn, index } = entry;
  const item = state.data.itemsById.get(spawn.item_id);
  if (!item) return null;
  const pin = document.createElement("button");
  pin.type = "button";
  pin.className = pinClassName(spawn);
  pin.dataset.spawnIndex = String(index);
  pin.style.setProperty("--pin-color", item.color);
  setPinScreenPosition(pin, spawn);
  pin.setAttribute(
    "aria-label",
    `${spawn.display_name} ${areaShownName(spawn) || mapRegionForSpawn(spawn) || regionDetailValue(spawn)} ${formatCoordinate(spawn.x)} ${formatCoordinate(spawn.y)}${spawn.is_underground ? " underground" : ""}${availabilityLabelForSpawn(spawn) ? ` ${availabilityLabelForSpawn(spawn)}` : ""}`,
  );

  const iconSource = spawn.icon || item.icon;
  if (!iconSource) pin.classList.add("pin-no-icon");
  if (isAstraMarkPointIcon(iconSource)) pin.classList.add("pin-astra-markpoint");
  const icon = CHEST_TIER_COLORS[spawn.chest_tier] ? chestGlyph("pin-icon", iconSource) : makeIcon("pin-icon", iconSource);
  const hoverIconSource = spawn.hover_icon || item.hover_icon;
  const hoverIcon = hoverIconSource ? makeIcon("pin-icon pin-icon-selected", hoverIconSource) : null;
  const undergroundBadge = spawn.is_underground && state.data.underground_badge_icon
    ? makeIcon("pin-underground-badge", state.data.underground_badge_icon)
    : null;
  const specialBadge = specialBadgeSource(spawn, item)
    ? makeIcon("aniimo-special-badge", specialBadgeSource(spawn, item))
    : null;
  const pinBody = document.createElement("span");
  pinBody.className = "pin-body";
  const label = document.createElement("span");
  label.className = "pin-label";
  label.setAttribute("data-i18n-skip", "");
  label.textContent = pinLabelText(spawn);
  pinBody.append(icon);
  if (hoverIcon) pinBody.append(hoverIcon);
  if (specialBadge) pinBody.append(specialBadge);
  const foldedAmber = state.foldedLuminEvents?.get(index);
  if (foldedAmber) {
    const amberIcon = foldedAmber.icon || state.data.itemsById.get(foldedAmber.item_id)?.icon;
    if (amberIcon) pinBody.append(makeIcon("pin-lumin-badge", amberIcon));
    pin.setAttribute("aria-label", `${pin.getAttribute("aria-label")}, gives a Lumin Amber (select to show it)`);
  }
  if (undergroundBadge) pinBody.append(undergroundBadge);
  if (spawnCollected(spawn)) {
    pinBody.append(createPinCompletionBadge());
  }
  pin.append(pinBody, label);
  pin.tabIndex = -1;
  pin.addEventListener("mousedown", preventControlFocus);
  pin.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    // Pointer activation is finalized by the viewport after pointer capture.
    // Keep this handler for keyboard and assistive-technology activation only.
    if (event.detail !== 0) return;
    if (window.performance.now() < state.suppressPinClickUntil) return;
    const view = currentMapView();
    const rect = pin.getBoundingClientRect();
    selectSpawn(index, { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 });
    restoreMapView(view);
  });
  if (state.selectedSpawnIndex === index) {
    pin.classList.add("selected");
    state.selectedPin = pin;
  }
  return pin;
}

function pinSizeFor(spawn) {
  const baseSize = MOBILE_LAYOUT_QUERY.matches ? 26 : 30;
  if (spawn.source_kind === "current_aniimo_scene_entity" && !spawn.icon) return 12;
  if (isEggMarker(spawn)) return baseSize + 2;
  if (spawn.marker_type === "underground_entrance") return MOBILE_LAYOUT_QUERY.matches ? 20 : 22;
  if (spawn.marker_type === "physical_reward_source") return baseSize + 2;
  return baseSize;
}

function canvasIcon(source) {
  if (!source) return null;
  let image = state.iconImages.get(source);
  if (!image) {
    image = new Image();
    image.decoding = "async";
    image.addEventListener("load", scheduleCanvasIconRefresh);
    image.src = contentUrl(source);
    state.iconImages.set(source, image);
  }
  return image.complete && image.naturalWidth ? image : null;
}

function scheduleCanvasIconRefresh() {
  if (state.canvasIconLoadTimer) return;
  state.canvasIconLoadTimer = window.setTimeout(() => {
    state.canvasIconLoadTimer = 0;
    scheduleCanvasRender();
  }, 120);
}

function buildCanvasHitGrid(entries) {
  const map = currentMap();
  const grid = new Map();
  entries.forEach((entry) => {
    const { spawn } = entry;
    if (!spawn.normalized) return;
    const x = spawn.normalized.x * map.width;
    const y = spawn.normalized.y * map.height;
    const key = `${Math.floor(x / CANVAS_HIT_CELL_SIZE)}:${Math.floor(y / CANVAS_HIT_CELL_SIZE)}`;
    const bucket = grid.get(key) || [];
    bucket.push({ entry, x, y });
    grid.set(key, bucket);
  });
  state.canvasHitGrid = grid;
}

// The pin at this place on the map: the nearest, or `preferred` (a pin's index) wherever that one is within reach.
function findCanvasHit(clientX, clientY, preferred = null) {
  if (!state.canvasMode) return null;
  const point = screenToImagePoint(clientX, clientY);
  const hitRadius = pinHitSize() / 2 / state.scale;
  const cellRadius = Math.ceil(hitRadius / CANVAS_HIT_CELL_SIZE);
  const minCellX = Math.floor(point.x / CANVAS_HIT_CELL_SIZE) - cellRadius;
  const maxCellX = Math.floor(point.x / CANVAS_HIT_CELL_SIZE) + cellRadius;
  const minCellY = Math.floor(point.y / CANVAS_HIT_CELL_SIZE) - cellRadius;
  const maxCellY = Math.floor(point.y / CANVAS_HIT_CELL_SIZE) + cellRadius;
  const maxDistance = hitRadius * hitRadius;
  let closest = null;
  let closestDistance = maxDistance;
  let preferredHit = null;

  for (let cellY = minCellY; cellY <= maxCellY; cellY += 1) {
    for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
      const bucket = state.canvasHitGrid.get(`${cellX}:${cellY}`) || [];
      bucket.forEach((candidate) => {
        const dx = point.x - candidate.x;
        const dy = point.y - candidate.y;
        const distance = dx * dx + dy * dy;
        if (distance < maxDistance && candidate.entry.index === preferred) preferredHit = candidate.entry;
        if (distance < closestDistance) {
          closestDistance = distance;
          closest = candidate.entry;
        }
      });
    }
  }
  return preferredHit || closest;
}

// The pin a right click means. Where several lie under the pointer it is the chosen one, whose card is open, not
// whichever is drawn on top (a gold chest in Blitzwood stands right over a blue one).
function pinUnderPointer(event) {
  const chosen = state.selectedSpawnIndex;
  const indexOf = (element) => Number(element.closest?.(".pin")?.dataset.spawnIndex ?? NaN);
  const top = event.target instanceof Element ? indexOf(event.target) : NaN;
  const hit = findCanvasHit(event.clientX, event.clientY, chosen);
  if (!Number.isInteger(top) || (hit && hit.index === chosen)) return hit;
  const chosenIsThere = document.elementsFromPoint(event.clientX, event.clientY).some((element) => indexOf(element) === chosen);
  const index = chosenIsThere ? chosen : top;
  return { spawn: state.data?.spawns[index], index };
}

// The label at a pin: its name, its area, where it is, and when it is there, in the page's language. The name is the
// one the pin's card shows. The label is put together here because the page's translator looks a text up as a whole:
// "Azure Grass (Sea of Flowers) -120, 691" matched nothing and stayed English in every language. The elements that
// show it are marked data-i18n-skip, so the translator leaves the finished text alone.
function pinLabelText(spawn) {
  const i18n = window.AniipediaI18n;
  const name = localizedSpawnTitle(spawn);
  const areaLabel = areaShownName(spawn) || mapRegionForSpawn(spawn) || regionDetailValue(spawn);
  const availabilityLabel = availabilityLabelForSpawn(spawn);
  // (a no-break space, so the two numbers stay on one line where the label wraps)
  const place = `${Math.round(spawn.x)},\u00a0${Math.round(spawn.y)}`;
  return `${areaLabel ? `${name} (${i18n.translate(areaLabel)})` : name} ${place}${availabilityLabel ? ` - ${i18n.translate(availabilityLabel)}` : ""}`;
}

function hideCanvasTooltip() {
  els.pinTooltip.hidden = true;
}

function updateCanvasHover(event) {
  if (!state.canvasMode) {
    hideCanvasTooltip();
    return;
  }
  const hit = findCanvasHit(event.clientX, event.clientY);
  const nextIndex = hit?.index ?? null;
  if (nextIndex !== state.hoveredCanvasIndex) {
    state.hoveredCanvasIndex = nextIndex;
    scheduleCanvasRender();
  }
  if (!hit) {
    hideCanvasTooltip();
    return;
  }

  const rect = els.mapViewport.getBoundingClientRect();
  const { spawn } = hit;
  const text = pinLabelText(spawn);
  if (els.pinTooltip.textContent !== text) els.pinTooltip.textContent = text;
  els.pinTooltip.style.left = `${clamp(event.clientX - rect.left + 14, 4, Math.max(4, rect.width - 220))}px`;
  els.pinTooltip.style.top = `${clamp(event.clientY - rect.top + 14, 4, Math.max(4, rect.height - 46))}px`;
  els.pinTooltip.hidden = false;
}

function scheduleCanvasRender() {
  if (!state.canvasMode || state.canvasFrame) return;
  state.canvasFrame = window.requestAnimationFrame(() => {
    state.canvasFrame = 0;
    renderCanvasPins();
  });
}

// A small picture in a dark circle at a pin's corner, around this middle.
function drawCanvasBadge(context, picture, x, y, edge) {
  context.save();
  context.beginPath();
  context.arc(x, y, 9, 0, Math.PI * 2);
  context.fillStyle = "rgba(52, 57, 67, 0.96)";
  context.fill();
  context.strokeStyle = edge;
  context.lineWidth = 1;
  context.stroke();
  context.restore();
  context.drawImage(picture, x - 7, y - 7, 14, 14);
}

function renderCanvasPins() {
  if (!state.canvasMode) return;
  const canvas = els.pinCanvas;
  const viewport = els.mapViewport.getBoundingClientRect();
  const width = Math.max(1, Math.round(viewport.width));
  const height = Math.max(1, Math.round(viewport.height));
  const pixelBudget = 12_000_000;
  const pixelRatio = Math.min(
    window.devicePixelRatio || 1,
    3,
    Math.max(1, Math.sqrt(pixelBudget / (width * height))),
  );
  const pixelWidth = Math.round(width * pixelRatio);
  const pixelHeight = Math.round(height * pixelRatio);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  canvas.hidden = false;
  const context = canvas.getContext("2d", { alpha: true });
  if (!context) return;
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.imageSmoothingQuality = "high";
  context.clearRect(0, 0, width, height);

  const map = currentMap();
  const screenPadding = 28;
  state.canvasEntries.forEach((entry) => {
    const { spawn, index } = entry;
    if (!spawn.normalized) return;
    const x = spawn.normalized.x * map.width * state.scale + state.panX;
    const y = spawn.normalized.y * map.height * state.scale + state.panY;
    const size = pinSizeFor(spawn);
    if (x < -screenPadding || x > width + screenPadding || y < -screenPadding || y > height + screenPadding) return;

    const item = state.data.itemsById.get(spawn.item_id);
    const defaultIconSource = spawn.icon || item?.icon;
    const hoverIconSource = spawn.hover_icon || item?.hover_icon;
    const icon = canvasIcon(index === state.hoveredCanvasIndex && hoverIconSource ? hoverIconSource : defaultIconSource);
    const chestColor = CHEST_TIER_COLORS[spawn.chest_tier];
    if (icon && chestColor) {
      // the chest mark filled with its tier's colour and outlined white (an Ancient chest: a rainbow edge behind it
      // and a pearly sheen over it)
      const iconSize = size * 0.8;
      const left = x - iconSize / 2;
      const top = y - iconSize / 2;
      if (isAncientChest(spawn)) {
        // (the rainbow edge is the chest's full size, so the chest inside it is drawn smaller: same size as the others)
        const innerSize = iconSize / CHEST_PEARL_EDGE_SCALE;
        context.drawImage(pearlCanvasLayer(icon, "edge"), left, top, iconSize, iconSize);
        context.drawImage(tintedCanvasIcon(icon, chestColor), x - innerSize / 2, y - innerSize / 2, innerSize, innerSize);
        context.drawImage(pearlCanvasLayer(icon, "sheen"), x - innerSize / 2, y - innerSize / 2, innerSize, innerSize);
      } else {
        CHEST_OUTLINE_OFFSETS.forEach(([dx, dy]) => context.drawImage(
          tintedCanvasIcon(icon, "#ffffff"), left + dx, top + dy, iconSize, iconSize));
        context.drawImage(tintedCanvasIcon(icon, chestColor), left, top, iconSize, iconSize);
      }
    } else if (icon) {
      if (isAstraMarkPointIcon(defaultIconSource)) {
        const radius = Math.max(5, size * 0.19);
        context.save();
        context.beginPath();
        context.roundRect(x - size / 2, y - size / 2, size, size, radius);
        context.fillStyle = "rgba(20, 27, 48, 0.96)";
        context.fill();
        context.strokeStyle = "rgba(83, 92, 124, 0.92)";
        context.lineWidth = 1;
        context.stroke();
        context.restore();
        const iconSize = size * 0.72;
        context.drawImage(icon, x - iconSize / 2, y - iconSize / 2, iconSize, iconSize);
      } else {
        context.drawImage(icon, x - size / 2, y - size / 2, size, size);
      }
    } else {
      context.beginPath();
      context.fillStyle = item?.color || "#7fc6b2";
      context.arc(x, y, Math.max(6, size / 3), 0, Math.PI * 2);
      context.fill();
    }

    if (spawn.is_underground && state.data.underground_badge_icon) {
      const badge = canvasIcon(state.data.underground_badge_icon);
      // (where .pin-underground-badge sits on a pin that is an element)
      if (badge) drawCanvasBadge(context, badge, x + size / 2 - 5, y - size / 2 + 5, "rgba(176, 181, 191, 0.92)");
    }
    const specialBadge = canvasIcon(specialBadgeSource(spawn, item));
    if (specialBadge) {
      context.drawImage(specialBadge, x + size / 2 - 15, y - size / 2 - 3, 18, 18);
    }
    const foldedAmber = state.foldedLuminEvents?.get(index);
    const amberBadge = foldedAmber
      ? canvasIcon(foldedAmber.icon || state.data.itemsById.get(foldedAmber.item_id)?.icon) : null;
    if (amberBadge) drawCanvasBadge(context, amberBadge, x - size / 2 + 5, y - size / 2 + 5, "rgba(255, 206, 110, 0.95)");
    if (spawnCollected(spawn)) {
      const badgeRadius = Math.max(5, Math.min(6.5, size * 0.2));
      const badgeX = x + size * 0.34;
      const badgeY = y + size * 0.34;
      context.save();
      context.beginPath();
      context.fillStyle = "#2c8c75";
      context.arc(badgeX, badgeY, badgeRadius, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = "rgba(224, 255, 246, 0.95)";
      context.lineWidth = 1;
      context.stroke();
      context.beginPath();
      context.strokeStyle = "#ffffff";
      context.lineCap = "round";
      context.lineJoin = "round";
      context.lineWidth = 1.6;
      context.moveTo(badgeX - badgeRadius * 0.45, badgeY);
      context.lineTo(badgeX - badgeRadius * 0.1, badgeY + badgeRadius * 0.32);
      context.lineTo(badgeX + badgeRadius * 0.48, badgeY - badgeRadius * 0.36);
      context.stroke();
      context.restore();
    }
    if (index === state.selectedSpawnIndex || index === state.hoveredCanvasIndex) {
      context.beginPath();
      context.strokeStyle = index === state.selectedSpawnIndex ? "#f6f9ff" : "rgba(246, 249, 255, 0.72)";
      context.lineWidth = index === state.selectedSpawnIndex ? 2.5 : 1.5;
      context.arc(x, y, size / 2 + 3, 0, Math.PI * 2);
      context.stroke();
    }
  });
}

function renderPins(entries) {
  state.selectedPin = null;
  state.domPins.clear();
  if (entries.length > PIN_CANVAS_THRESHOLD) {
    state.canvasMode = true;
    state.canvasEntries = entries;
    buildCanvasHitGrid(entries);
    els.pinLayer.replaceChildren();
    els.pinLayer.hidden = true;
    els.pinCanvas.hidden = false;
    scheduleCanvasRender();
    return;
  }

  state.canvasMode = false;
  state.canvasEntries = [];
  state.canvasHitGrid = new Map();
  state.hoveredCanvasIndex = null;
  hideCanvasTooltip();
  els.pinCanvas.hidden = true;
  els.pinLayer.hidden = false;
  const fragment = document.createDocumentFragment();
  entries.forEach((entry) => {
    const pin = createMarkerPin(entry);
    if (pin) {
      state.domPins.set(entry.index, pin);
      fragment.append(pin);
    }
  });
  els.pinLayer.replaceChildren(fragment);
}

function selectSpawn(index, anchor = null) {
  const spawn = state.data.spawns[index];
  if (!spawn) return;
  const item = state.data.itemsById.get(spawn.item_id);
  if (!item) return;
  const selectionChanged = state.selectedSpawnIndex !== index;
  if (state.selectedPin) {
    state.selectedPin.classList.remove("selected");
  }
  const previousIndex = state.selectedSpawnIndex;
  state.selectedSpawnIndex = index;
  state.locatedPoint = null;
  if (selectionChanged && (spawnOpensLuminFold(previousIndex) || spawnOpensLuminFold(index))) refreshLuminFoldPins();
  const pin = state.domPins.get(index) || null;
  if (pin) pin.classList.add("selected");
  state.selectedPin = pin;
  if (state.canvasMode) scheduleCanvasRender();
  renderSelectionDetail(els.selectionDetail, spawn, item);
  renderSelectionDetail(els.mobileSelectionDetail, spawn, item);
  updateSelectionCatalogShortcuts(spawn, item);
  if (selectionChanged) {
    state.desktopSelectionMinimized = normalizeSelectionDefaultState(
      state.preferences.mapSelectionDefaultState,
    ) === "minimized";
    if (normalizeDesktopSelectionPlacement(state.preferences.mapSelectionPlacement) === "floating") {
      setDesktopSelectionAnchor(Number(anchor?.clientX), Number(anchor?.clientY));
    }
  }
  setDesktopSelectionVisible(true);
  updateDesktopSelectionPanel();
  setMobileSelectionMinimized(true);
  renderLuminRoute();
}

function refreshSelectionDetails() {
  if (!Number.isInteger(state.selectedSpawnIndex)) return;
  const spawn = state.data?.spawns[state.selectedSpawnIndex];
  const item = spawn ? state.data.itemsById.get(spawn.item_id) : null;
  if (!spawn || !item) return;
  setDesktopSelectionVisible(true);
  renderSelectionDetail(els.selectionDetail, spawn, item);
  renderSelectionDetail(els.mobileSelectionDetail, spawn, item);
  updateSelectionCatalogShortcuts(spawn, item);
}

// Release data can attach extra label/value rows to a marker (for example challenge tiers and unlocks).
function spawnDetailRows(spawn) {
  if (!Array.isArray(spawn?.detail_rows)) return [];
  return spawn.detail_rows
    .filter((row) => typeof row?.label === "string" && typeof row?.value === "string")
    // Developer-overlay rows say what they are: "Tier 3 (Unverified)".
    .map((row) => [DEVELOPER_AVAILABILITY[row.availability] ? `${row.label} (${DEVELOPER_AVAILABILITY[row.availability]})` : row.label,
      row.value]);
}

// Compact title-row coordinates shown when the selection panel is minimized.
// How high a pin lies. English has one word for that and for an Aniimo's height (explorer.height, "身長"), so this one
// is asked for by its id: by its English it would get the Aniimo's.
function mapHeightLabel() {
  const i18n = window.AniipediaI18n;
  return i18n.locale === "en" ? "Height" : i18n.t("explorer.map_height");
}

function selectionMinimizedCoordinates(coordinates) {
  const minimizedCoordinates = document.createElement("div");
  minimizedCoordinates.className = "selection-minimized-coordinates";
  coordinates.forEach(([label, value, copyable]) => {
    const coordinate = document.createElement(copyable ? "button" : "div");
    coordinate.className = "selection-minimized-coordinate";
    if (copyable) {
      coordinate.type = "button";
      coordinate.classList.add("copyable-detail");
      coordinate.setAttribute("aria-label", `Copy ${label} coordinate ${value}`);
      coordinate.title = `Copy ${label}`;
    } else {
      coordinate.classList.add("is-static");
    }
    const coordinateLabel = document.createElement("span");
    coordinateLabel.className = "selection-minimized-coordinate-label";
    coordinateLabel.textContent = label;
    const coordinateValue = document.createElement("strong");
    coordinateValue.className = "selection-minimized-coordinate-value";
    coordinateValue.textContent = value;
    if (copyable) {
      coordinate.addEventListener("click", () => copyDetailValue(coordinateValue, value));
    }
    coordinate.append(coordinateLabel, coordinateValue);
    minimizedCoordinates.append(coordinate);
  });
  return minimizedCoordinates;
}

// Rows are [label, value, copyValue]; a copy value makes the value click-to-copy (X and Y separately).
function appendDetailGridRows(grid, rows) {
  rows.forEach(([label, value, copyValue]) => {
    const left = document.createElement("span");
    left.textContent = label;
    const right = document.createElement("span");
    right.className = "detail-value";
    right.textContent = value || "";
    if (copyValue) {
      right.classList.add("copyable-detail");
      right.tabIndex = 0;
      right.setAttribute("role", "button");
      right.setAttribute("aria-label", `Copy ${label} coordinate ${copyValue}`);
      right.title = `Copy ${label}`;
      right.addEventListener("click", () => copyDetailValue(right, copyValue));
      right.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        copyDetailValue(right, copyValue);
      });
    }
    grid.append(left, right);
  });
}

// A located spot without a marker of its own still gets a selection with copyable X and Y.
function renderPointSelectionDetail(detail, point) {
  detail.className = "selection";
  detail.replaceChildren();
  const title = document.createElement("div");
  title.className = "selection-title";
  const titleText = document.createElement("div");
  titleText.className = "selection-title-copy";
  const name = document.createElement("strong");
  name.className = "selection-name";
  name.textContent = point.label || "Location";
  titleText.append(name);
  const subtitleText = [point.place || point.marker?.label, point.region].filter(Boolean).join(" - ");
  if (subtitleText) {
    const subtitle = document.createElement("small");
    subtitle.className = "selection-subtitle";
    subtitle.textContent = subtitleText;
    titleText.append(subtitle);
  }
  const x = formatCoordinate(point.x);
  const y = formatCoordinate(point.y);
  title.append(
    makeIcon("selection-portrait", point.icon || ""),
    titleText,
    selectionMinimizedCoordinates([["X", x, true], ["Y", y, true]]),
  );

  const grid = document.createElement("div");
  grid.className = "detail-grid";
  appendDetailGridRows(grid, [
    ["X", x, x],
    ["Y", y, y],
    point.map_label ? ["Map", point.map_label] : null,
  ].filter((row) => row && row[1]));
  detail.append(title, grid);
}

// The "take me there" link for an Aniimo on the map (its pin, list row or tracking card): the matching Aniilog form
// once the Aniilog data is in, until then the species by name. null for anything that isn't an Aniimo.
function mapItemAniimoLink(item, name) {
  if (!item?.is_aniimo || !ENABLED_WORKSPACE_VIEWS.has("aniilog")) return null;
  const entry = state.aniilogData ? resolveAniilogEntryForSelection(item, state.aniilogData.entries || []) : null;
  const key = entry?.form_id || String(item.species_name || "").trim();
  return key ? window.AniilogsAniimoLink?.create(key, name || entry?.name || key) || null : null;
}

function renderSelectionDetail(detail, spawn, item) {
  detail.className = "selection";
  detail.replaceChildren();

  const title = document.createElement("div");
  title.className = "selection-title";
  const icon = iconWithSpecialBadge(
    makeIcon(
      item.is_aniimo ? "selection-portrait selection-aniimo-portrait" : "selection-portrait",
      spawn.icon || item.icon,
    ),
    spawn,
    item,
    "selection-icon-badge-frame",
  );
  const titleText = document.createElement("div");
  titleText.className = "selection-title-copy";
  const strong = document.createElement("strong");
  strong.className = "selection-name copyable-detail";
  strong.textContent = spawn.display_name;
  const nameUid = spawnNameUid(spawn);
  if (nameUid) strong.dataset.textId = nameUid;
  strong.tabIndex = 0;
  strong.setAttribute("role", "button");
  strong.setAttribute("aria-label", `Copy name ${spawn.display_name}`);
  strong.title = "Copy name";
  strong.addEventListener("click", () => copyDetailValue(strong, spawn.display_name));
  strong.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    copyDetailValue(strong, spawn.display_name);
  });
  const small = document.createElement("small");
  small.className = "selection-subtitle";
  const aniimoLink = mapItemAniimoLink(item, spawn.display_name);
  const normalizedSelectionName = ` ${String(spawn.display_name || "")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;
  const normalizedFormLabel = String(spawn.form_label || "")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  const subtitleFormLabel = normalizedFormLabel
    && !normalizedSelectionName.includes(` ${normalizedFormLabel} `)
    ? spawn.form_label
    : "";
  const subtitle = [
    subtitleFormLabel,
    areaShownName(spawn) || mapRegionForSpawn(spawn) || markerTypeLabel(spawn.marker_type),
  ].filter(Boolean).join(" - ");
  if (subtitle) {
    const subtitleText = document.createElement("span");
    subtitleText.className = "selection-subtitle-text";
    subtitleText.textContent = spawn.is_underground ? `${subtitle},` : subtitle;
    small.append(subtitleText);
  }
  if (spawn.is_underground) {
    const underground = document.createElement("span");
    underground.className = "selection-underground";
    if (state.data.underground_badge_icon) {
      underground.append(makeIcon("selection-underground-icon", state.data.underground_badge_icon));
    }
    underground.append(document.createTextNode("Underground"));
    small.append(underground);
  }
  if (aniimoLink) {
    const nameLine = document.createElement("span");
    nameLine.className = "aniimo-link-inline selection-name-line";
    nameLine.append(strong, aniimoLink);
    titleText.append(nameLine, small);
  } else {
    titleText.append(strong, small);
  }
  const availabilityBadge = developerAvailabilityBadge(spawn.availability, spawn.availability_note);
  if (availabilityBadge) titleText.append(availabilityBadge);

  const minimizedCoordinates = selectionMinimizedCoordinates([
    ["X", formatCoordinate(spawn.x), true],
    ["Y", formatCoordinate(spawn.y), true],
    [mapHeightLabel(), formatNumber(spawn.height_y, 2), false],
  ]);
  title.append(icon, titleText, minimizedCoordinates);

  const luminMetadata = luminMapMetadata(spawn);
  // The game's own words about the place (with their text id), then how a Lumin find is done where they don't say it.
  const described = spawn.description ? spawn : item;
  const descriptionText = String(described.description || luminMetadata?.guide || "").trim();
  const description = document.createElement("p");
  description.className = "selection-description";
  description.textContent = descriptionText;
  description.hidden = !descriptionText;
  if (described.description && described.description_uid) description.dataset.textId = described.description_uid;
  const guide = document.createElement("p");
  guide.className = "selection-description";
  guide.textContent = spawn.marker_type === "lumin_event" && described.description ? luminMetadata?.guide || "" : "";

  const grid = document.createElement("div");
  grid.className = "detail-grid";
  const typeLabel = spawn.display_type_label || item.display_type_label || markerTypeLabel(spawn.marker_type);
  const trackable = isTrackableOverworldItem(spawn, item);
  const areaValue = areaShownName(spawn);
  const formValue = spawn.form_label || item.form_label;
  const regionValue = regionDetailValue(spawn);
  const gateRows = luminGateRows(spawn);
  // The new Time of day row says the same as the older "Only appears at in-game ..." row.
  const detailRows = gateRows.some(([label]) => label === "Time of day")
    ? spawnDetailRows(spawn).filter(([label, value]) => !(label === "Unlock" && /^Only appears at in-game/u.test(value)))
    : spawnDetailRows(spawn);
  const rows = [
    ["Type", typeLabel],
    ...detailRows,
    ...gateRows,
    luminMetadata ? ["Lumin source", luminMetadata.source] : null,
    luminRouteFor(spawn) ? ["Route", luminRouteSummary(luminRouteFor(spawn))] : null,
    spawn.marker_type === "field_boss_lumin_reward" ? ["Reward", `${spawn.reward_amount || 1} Lumin Amber (first clear)`] : null,
    spawn.document_group ? ["Series", spawn.document_group] : null,
    spawn.collectible_group ? ["Series", spawn.collectible_group] : null,
    formValue ? ["Form", formValue] : null,
    spawn.spawn_mechanism ? ["Trigger", spawn.spawn_mechanism] : null,
    ["X", formatCoordinate(spawn.x), formatCoordinate(spawn.x)],
    ["Y", formatCoordinate(spawn.y), formatCoordinate(spawn.y)],
    [mapHeightLabel(), formatNumber(spawn.height_y, 2)],
    areaValue ? ["Area", areaValue] : null,
    regionValue ? ["Region", regionValue] : null,
  ].filter((row) => row && row[1]);
  appendDetailGridRows(grid, rows);

  detail.append(title, description, ...(guide.textContent ? [guide] : []), grid);
  if (state.sidebarView !== "map") {
    const locate = document.createElement("button");
    locate.type = "button";
    locate.textContent = "Locate";
    locate.addEventListener("click", () => focusSpawn(spawn));
    detail.append(locate);
  }

  if (trackable) {
    const trackingId = trackingIdForSpawn(spawn);
    const track = document.createElement("button");
    track.type = "button";
    track.className = "track-selection-button";
    if (state.tracking.has(trackingId)) {
      track.textContent = "Open Tracking";
      track.addEventListener("click", () => setSidebarView("tracking"));
    } else {
      track.textContent = respawnSecondsForSpawn(spawn, item) ? "Track Respawn" : "Save to Tracking";
      track.addEventListener("click", () => {
        addTrackingForSpawn(spawn, item);
      });
    }
    detail.append(track);
  }
}

function focusSpawn(spawn) {
  // Remembered so a view switch that would re-fit the whole map re-centres here instead.
  state.lastFocus = { spawn, at: performance.now() };
  const rect = els.mapViewport.getBoundingClientRect();
  const locateScale = clamp(mapFitScale(rect) * 3.5, MIN_SCALE, 0.55);
  const map = currentMap();
  state.scale = Math.max(state.scale, locateScale);
  state.panX = rect.width / 2 - spawn.normalized.x * map.width * state.scale;
  state.panY = rect.height / 2 - spawn.normalized.y * map.height * state.scale;
  clampPan();
  applyTransform();
  // On phones the map sits above the lists; bring it back on screen when something below is picked.
  if (window.matchMedia(PHONE_CATALOG_QUERY).matches && rect.top < 0) {
    els.mapViewport.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

// Map marks that give a Lumin Amber but are not Ambers themselves (Morphling's Memory: one on the first clear, see
// ANIILOGS_MORPHLING_LUMIN) are listed in the Lumin section, with a small Amber badge on the pin, in the list and in
// the selection box (the special badge every view already draws).
// Of the Themed Puzzles only Blessed Wisptis gives a Lumin (the Amber beside it, linked); that pin carries the badge too.
const LUMIN_SECTION_ITEM_IDS = new Set(["current-poi-10402"]);
const LUMIN_BADGE_PIN_KEYS = new Set(["CURRENT_N774_11_1328_83"]);
const LUMIN_BADGE_ICON = "assets/map-runtime-3528012/UI_Icon_MarkPoint_MythicalAnimals.png";
function moveToLuminSection(subject) {
  if (LUMIN_SECTION_ITEM_IDS.has(subject?.item_id)) subject.layer_id = "ambers";
  if (LUMIN_SECTION_ITEM_IDS.has(subject?.item_id) || LUMIN_BADGE_PIN_KEYS.has(subject?.coordinate_key)) {
    subject.special_badge_icon = subject.special_badge_icon || LUMIN_BADGE_ICON;
  }
}

// Which maps of the index the map list offers. Withheld maps and the Egg Heist island maps stay out. An Egg Heist
// Sanctum layout ("procedural-<scene id>") is a bare picture from an old build, so it stays out too until its entry
// says its picture and pins were checked against the game's current files (visibility "reviewed").
function mapIsListed(map) {
  return Boolean(
    map
    && map.visibility !== "withheld"
    && !HIDDEN_MAP_IDS.has(String(map.id || ""))
    && (!String(map.id || "").startsWith("procedural-") || map.visibility === "reviewed")
    && !["3004", "3005"].some((sceneId) => (map.scene_ids || []).map(String).includes(sceneId))
  );
}

function prepareData(data) {
  const sourceItems = Array.isArray(data.items) ? data.items : [];
  const sourceSpawns = Array.isArray(data.spawns) ? data.spawns : [];
  data.hiddenCounts = {
    items: sourceItems.filter((item) => TEMPORARILY_HIDDEN_ITEM_IDS.has(item.item_id)).length,
    spawns: sourceSpawns.filter((spawn) => TEMPORARILY_HIDDEN_ITEM_IDS.has(spawn.item_id)).length,
  };
  data.items = sourceItems.filter((item) => !TEMPORARILY_HIDDEN_ITEM_IDS.has(item.item_id));
  data.spawns = sourceSpawns.filter((spawn) => !TEMPORARILY_HIDDEN_ITEM_IDS.has(spawn.item_id));
  data.maps = (Array.isArray(data.maps) && data.maps.length ? data.maps : [data.map]).filter(mapIsListed);
  if (!data.maps.length) throw new Error("No reviewed non-procedural maps are available.");
  data.maps.forEach((map, index) => {
    map.id = map.id || (index === 0 ? "country-of-time" : `map-${index + 1}`);
    map.label = map.label || map.id;
    map.group = map.group || "Current maps";
    if (map.availability === "awaiting_current_asset") {
      map.width = Number(map.width) || 1200;
      map.height = Number(map.height) || 800;
    }
  });
  data.mapsById = new Map(data.maps.map((map) => [map.id, map]));
  data.map = data.maps[0];
  if (!data.mapsById.has(state.activeMapId)) {
    state.activeMapId = data.maps.find((map) => map.availability !== "awaiting_current_asset")?.id || data.maps[0].id;
  }
  data.itemsById = new Map();
  data.spawnsByItemId = new Map();
  data.itemIdsByMap = new Map(data.maps.map((map) => [map.id, new Set()]));
  data.items.forEach((item) => {
    item.layer_id = item.layer_id || (isEggItem(item) ? "eggs" : "items");
    moveToLuminSection(item);
  });
  data.items.sort(compareItems);
  data.items.forEach((item, index) => {
    item.layer_id = item.layer_id || (isEggItem(item) ? "eggs" : "items");
    item.color = itemColor(item, index);
    item.search_text = itemSearchText(item);
    item.direct_search_text = itemDirectSearchText(item);
    data.itemsById.set(item.item_id, item);
  });
  data.spawns.sort((a, b) => {
    const nameCompare = a.display_name.localeCompare(b.display_name);
    if (nameCompare !== 0) return nameCompare;
    return a.coordinate_key.localeCompare(b.coordinate_key);
  });
  data.spawns.forEach((spawn, index) => {
    spawn.map_id = spawn.map_id || data.map.id;
    moveToLuminSection(spawn);
    spawn.search_text = spawnSearchText(spawn);
    if (!data.spawnsByItemId.has(spawn.item_id)) {
      data.spawnsByItemId.set(spawn.item_id, []);
    }
    data.spawnsByItemId.get(spawn.item_id).push({ spawn, index });
    if (!data.itemIdsByMap.has(spawn.map_id)) {
      data.itemIdsByMap.set(spawn.map_id, new Set());
    }
    data.itemIdsByMap.get(spawn.map_id).add(spawn.item_id);
  });
  return data;
}

function datasetForMap(mapId) {
  const cached = state.mapDataCache.get(mapId);
  if (cached) return cached;
  if (!state.legacyDataset) return null;

  const spawns = state.legacyDataset.spawns.filter((spawn) => spawn.map_id === mapId);
  const itemIds = new Set(spawns.map((spawn) => spawn.item_id));
  return {
    items: state.legacyDataset.items.filter((item) => itemIds.has(item.item_id)),
    spawns,
  };
}

// The map overlay (dev/map/overlay.json) holds records for every map; each record names its map_id.
function mapDatasetWithDeveloperOverlay(mapId, dataset, overlay) {
  const records = (overlay?.records || []).filter((record) => record.map_id === mapId);
  if (!records.length) return dataset;
  return {
    ...dataset,
    items: applyDeveloperOverlay(dataset?.items || [], records.filter((record) => record.target === "items")),
    spawns: applyDeveloperOverlay(dataset?.spawns || [], records.filter((record) => record.target === "spawns")),
  };
}

function useMapDataset(mapId, dataset) {
  if (!state.bootstrap || state.activeMapId !== mapId) return;
  if (developerContentAllowed()) {
    void loadDeveloperOverlay("map").then((overlay) => {
      if (!overlay || !developerContentAllowed() || state.activeMapId !== mapId) return;
      const merged = mapDatasetWithDeveloperOverlay(mapId, dataset, overlay);
      if (merged !== dataset) useMapDatasetNow(mapId, merged);
    });
  }
  useMapDatasetNow(mapId, dataset);
}

// Pins in the public map data that aren't in the game yet, by source_record_id: hidden from the public map and shown
// to Developer Mode as Unreleased (not counted).
const UNRELEASED_MAP_RECORDS = Object.freeze({
  // Rosy Mirelands' up-high Lumin Amber: placed in the scene, but no collection or other event starts it yet.
  "91364872": "No event in the game starts this Amber yet",
});
function withUnreleasedMapRecords(spawns) {
  const developer = developerContentAllowed();
  return spawns.flatMap((spawn) => {
    const note = UNRELEASED_MAP_RECORDS[String(spawn?.source_record_id ?? "")];
    if (!note) return [spawn];
    return developer ? [{ ...spawn, availability: "unreleased", availability_note: note }] : [];
  });
}

// Limited-time event pins carry `event_ends_at` (ISO time, UTC: the event's end on the last server, from the game's
// event table). Once it has passed the pin leaves the map by itself, and so does an item whose every pin is an
// event pin (the data gives that item the same field). A missing or unreadable time never hides anything.
function mapEventHasEnded(record, now = Date.now()) {
  const endsAt = Date.parse(typeof record?.event_ends_at === "string" ? record.event_ends_at : "");
  return Number.isFinite(endsAt) && endsAt <= now;
}
// A pin of an event that runs in set weeks (Vein Abundance: one week, and again in the Prismana Carnival week) also
// carries `event_windows`, [{starts_at, ends_at}] (ISO, UTC: from the first server's start to the last server's end).
// It shows only inside one of them: not before its week, not between two of its weeks. No readable window: no effect.
function mapEventIsOutsideWindows(record, now = Date.now()) {
  const windows = (Array.isArray(record?.event_windows) ? record.event_windows : [])
    .map((window) => [Date.parse(String(window?.starts_at ?? "")), Date.parse(String(window?.ends_at ?? ""))])
    .filter(([startsAt, endsAt]) => Number.isFinite(startsAt) && Number.isFinite(endsAt));
  return windows.length > 0 && !windows.some(([startsAt, endsAt]) => startsAt <= now && now < endsAt);
}
function withoutEndedMapEvents(records, now = Date.now()) {
  return records.filter((record) => !mapEventHasEnded(record, now) && !mapEventIsOutsideWindows(record, now));
}

// What a map shows of its file. Every way a map opens goes through here, also the second time, when its file is
// already loaded: otherwise ended events and pins that aren't in the game yet come back.
function shownMapRecords(dataset, now = Date.now()) {
  return {
    items: withoutEndedMapEvents(dataset?.items || [], now),
    spawns: withUnreleasedMapRecords(withoutEndedMapEvents(dataset?.spawns || [], now)),
  };
}

function useMapDatasetNow(mapId, dataset) {
  if (!state.bootstrap || state.activeMapId !== mapId) return;
  state.data = prepareData({ ...state.bootstrap, ...shownMapRecords(dataset) });
  state.mapAreas = Array.isArray(dataset?.areas) ? dataset.areas : [];
  renderAreaBorders();
  renderLuminRoute();
  // Section and underground controls can now resolve marker artwork from the
  // loaded map shard. Re-render them after the async dataset replaces the
  // bootstrap-only shell.
  renderMapSections();
  updateUndergroundMapLayerVisibility();
  applyPendingSharedPinSelection();
  renderItems();
  refreshVisibility();
  updateMapMeta();
  applyPendingAniilogLocate(true);
  applyPendingItemlogLocate(true);
  applyPendingBossLocate(true);
  applyPendingPointLocate();
}

async function loadMapData(mapId, token) {
  const cached = datasetForMap(mapId);
  if (cached) {
    if (token === state.mapLoadToken && mapId === state.activeMapId) {
      state.loadingMapId = null;
      useMapDataset(mapId, cached);
    }
    return;
  }

  const map = state.data?.mapsById.get(mapId);
  if (!map?.data_url) return;
  state.loadingMapId = mapId;
  state.mapLoadError = null;
  updateMapMeta();

  try {
    const response = await fetch(contentUrl(map.data_url));
    if (!response.ok) throw new Error(`Could not load marker data for ${map.label}`);
    const dataset = await response.json();
    state.mapDataCache.set(mapId, dataset);
    migratePinCompletionIds(dataset.spawns);
    if (token !== state.mapLoadToken || mapId !== state.activeMapId) return;
    state.loadingMapId = null;
    useMapDataset(mapId, dataset);
  } catch (error) {
    if (token !== state.mapLoadToken || mapId !== state.activeMapId) return;
    state.loadingMapId = null;
    state.mapLoadError = error;
    updateMapMeta();
    clearSelectionDetails("The map loaded, but its marker data could not be loaded.");
    console.error(error);
  }
}

function updateMapTabs() {
  const select = els.mapTabs.querySelector("select.map-select");
  // the list under the map choices goes with the open map: it is filled again when that changes
  if (select && select.dataset.listFor !== mapListKey()) fillMapSelect(select);
  if (isSanctumMap(currentMap())) state.lastSanctumMapId = state.activeMapId;
  if (select && select.value !== state.activeMapId) select.value = state.activeMapId;
  state.mapPicker?.refresh();
}

function updateMapOverlayState() {
  const map = currentMap();
  const parent = map?.parent_map_id ? state.data?.mapsById.get(map.parent_map_id) : null;
  const open = Boolean(parent);
  els.mapSurface.classList.toggle("has-map-overlay", open);
  els.mapOverlayHeader.hidden = !open;
  if (!open) {
    els.mapOverlayTitle.textContent = "";
    els.mapOverlayBackButton.dataset.parentMapId = "";
    return;
  }
  els.mapOverlayTitle.textContent = map.label;
  els.mapOverlayBackButton.textContent = `← Back to ${parent.label}`;
  els.mapOverlayBackButton.dataset.parentMapId = parent.id;
}

function openMapOverlay(mapId) {
  const map = state.data?.mapsById.get(mapId);
  if (!map?.parent_map_id) return;
  switchMap(mapId);
}

// The map list offers the worlds and one more choice, "Sanctums", for every layout of Operation: Egg Heist's Lost
// Sanctum (a "procedural-<scene id>" map, listed once reviewed: mapIsListed). Under them comes the list that goes with
// the open map: its world's areas, or the Sanctum layouts.
const SANCTUMS_CHOICE = "@sanctums";

function isSanctumMap(map) {
  return String(map?.id || "").startsWith("procedural-");
}

// Which layout "Sanctums" opens: the one last looked at, else the first.
function sanctumChoiceTarget(layouts, lastMapId) {
  return (layouts.find((map) => map.id === lastMapId) || layouts[0])?.id || "";
}

// What the list under the map choices is for: the Sanctum layouts, or a world (its areas).
function mapListKey() {
  const map = currentMap();
  return isSanctumMap(map) ? SANCTUMS_CHOICE : String(map?.parent_map_id || map?.id || "");
}

function openMapChoice(value) {
  if (value !== SANCTUMS_CHOICE) {
    switchMap(value);
    return;
  }
  const target = sanctumChoiceTarget(state.data.maps.filter(isSanctumMap), state.lastSanctumMapId);
  if (target) switchMap(target);
  else updateMapTabs();
}

function fillMapSelect(select) {
  const optionFor = (map) => {
    const option = document.createElement("option");
    option.value = map.id;
    option.textContent = map.label;
    option.title = map.source_evidence || map.label;
    return option;
  };
  const choices = state.data.maps.filter((map) => !map.parent_map_id && !map.layer);
  const sanctums = choices.filter(isSanctumMap);
  const groups = new Map();
  choices.filter((map) => !isSanctumMap(map)).forEach((map) => {
    if (!groups.has(map.group)) groups.set(map.group, []);
    groups.get(map.group).push(map);
  });
  const nodes = [];
  groups.forEach((maps, groupName) => {
    // one kind of map (the worlds): plain choices, no heading
    if (groups.size === 1) {
      nodes.push(...maps.map(optionFor));
      return;
    }
    const group = document.createElement("optgroup");
    group.label = `${groupName} (${maps.length})`;
    group.append(...maps.map(optionFor));
    nodes.push(group);
  });
  if (sanctums.length) {
    const option = document.createElement("option");
    option.value = SANCTUMS_CHOICE;
    option.textContent = "Sanctums";
    // typing a layout's name or number finds this choice too
    option.dataset.search = sanctums.map((map) => map.label).join(" ");
    nodes.push(option);
  }
  const activeMap = currentMap();
  if (isSanctumMap(activeMap) && sanctums.length) {
    const layouts = document.createElement("optgroup");
    layouts.label = `Sanctums (${sanctums.length})`;
    layouts.append(...sanctums.map(optionFor));
    nodes.push(layouts);
  } else {
    const activeParentId = activeMap?.parent_map_id || activeMap?.id;
    const parent = state.data.mapsById.get(activeParentId);
    const childMaps = state.data.maps.filter((map) => (
      map.parent_map_id === activeParentId
      && map.availability !== "awaiting_current_asset"
    ));
    if (parent && childMaps.length) {
      const areas = document.createElement("optgroup");
      areas.label = `${parent.label} areas (${childMaps.length})`;
      areas.append(...childMaps.map(optionFor));
      nodes.push(areas);
    }
  }
  select.replaceChildren(...nodes);
  select.dataset.listFor = mapListKey();
}

function renderMapTabs() {
  const field = document.createElement("label");
  field.className = "map-select-field";
  const label = document.createElement("span");
  label.className = "map-select-label";
  label.textContent = "Map";
  const select = document.createElement("select");
  select.className = "map-select";
  select.setAttribute("aria-label", "Map");
  fillMapSelect(select);
  select.addEventListener("change", () => openMapChoice(select.value));
  field.append(label, select);
  els.mapTabs.replaceChildren(field);
  // Type to filter the maps (group names match too); the select stays underneath and fires "change".
  state.mapPicker = window.AniilogsPicker?.makeCombobox(select, { placeholder: "Type a map name", emptyText: "No map matches" }) || null;
  updateMapTabs();
}

function headerCatalogCount(key, fallback) {
  if (key === "items") {
    const publicItemCount = Number(state.itemlogData?.totals?.named_items);
    if (Number.isFinite(publicItemCount) && publicItemCount >= 0) return Math.round(publicItemCount);
  }
  const value = Number(state.data?.catalog_counts?.[key]);
  return Number.isFinite(value) && value >= 0 ? Math.round(value) : fallback;
}

// each part its own text node, so the page language finds it (one long " - " list would not be looked up whole)
function setMapMetaParts(parts) {
  els.mapMeta.replaceChildren(...parts.flatMap((part, index) => (index ? [" - ", part] : [part])));
}

function updateMapMeta() {
  const map = currentMap();
  if (state.bootstrap?.data_quality?.provisional) {
    const build = state.bootstrap.data_quality.package_version || "current";
    const regionCount = state.data.maps.filter((candidate) => !candidate.parent_map_id && !candidate.layer).length;
    const currentNodeCount = Number(map.counts?.spawns || 0);
    const currentMapAniimoForms = Number(map.counts?.aniimo || 0);
    const currentChecklistEntries = Number(state.bootstrap.catalog_counts?.checklist_entries);
    const parts = [
      `Build ${build} map audit`,
      `${regionCount} current regions`,
      `${map.width} × ${map.height}`,
      currentNodeCount > 0 ? `${currentNodeCount} audited map nodes` : "No audited map nodes for this view",
      currentMapAniimoForms > 0 ? `${currentMapAniimoForms} current Aniimo forms on this map` : null,
      "Aniilog numbering withheld pending current-build verification",
      Number.isFinite(currentChecklistEntries) ? `${currentChecklistEntries} current checklist entries` : null,
      "current POIs, items, and exact Aniimo scene entities",
      "unresolved overlays withheld",
    ].filter(Boolean);
    if (state.loadingMapId === map.id) parts.push("Loading map");
    if (state.mapLoadError) parts.push("Map data unavailable");
    setMapMetaParts(parts);
    return;
  }
  const counts = map.counts || state.data.counts || {};
  const hiddenCounts = state.data?.hiddenCounts || { items: 0, spawns: 0 };
  const parts = [
    `${Math.max(0, (counts.spawns || 0) - hiddenCounts.spawns)} markers`,
    `${headerCatalogCount("items", Math.max(0, (counts.collectable_items || 0) - hiddenCounts.items))} items`,
    `${headerCatalogCount("aniimo", counts.aniimo || 0)} Aniimo forms`,
    `${headerCatalogCount("eggs", counts.eggs ?? counts.elite_eggs ?? 0)} eggs`,
    `${counts.teleports || 0} teleports`,
    `${headerCatalogCount("lumens", counts.ambers || 0)} Lumin Amber`,
    `${counts.misc || 0} misc`,
  ];
  if (state.loadingMapId === map.id) parts.push("Loading markers");
  if (state.mapLoadError) parts.push("Marker data unavailable");
  setMapMetaParts(parts);
}

function scheduleMapDataLoad(mapId, token) {
  let queued = false;
  const load = () => {
    if (token !== state.mapLoadToken || mapId !== state.activeMapId) return;
    void loadMapData(mapId, token);
  };
  const queueAfterFirstPaint = () => {
    if (queued || token !== state.mapLoadToken || mapId !== state.activeMapId) return;
    queued = true;
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if ("requestIdleCallback" in window) {
          window.requestIdleCallback(load, { timeout: 750 });
        } else {
          window.setTimeout(load, 150);
        }
      });
    });
  };

  if (els.mapImage.complete && els.mapImage.naturalWidth) {
    queueAfterFirstPaint();
  } else {
    els.mapImage.addEventListener("load", queueAfterFirstPaint, { once: true });
    // Preserve marker availability if a preview fails or is unusually slow.
    window.setTimeout(queueAfterFirstPaint, 2500);
  }
}

function switchMap(mapId, preserveSharedPins = false) {
  if (!state.data.mapsById.has(mapId)) return;
  const loadToken = ++state.mapLoadToken;
  const targetMap = state.data.mapsById.get(mapId);
  state.activeMapId = mapId;
  state.mapLoadError = null;
  const dataset = datasetForMap(mapId);
  state.loadingMapId = dataset || !targetMap?.data_url ? null : mapId;
  state.data = prepareData({ ...state.bootstrap, ...shownMapRecords(dataset) });
  state.mapAreas = Array.isArray(dataset?.areas) ? dataset.areas : [];
  renderAreaBorders();
  renderLuminRoute();
  if (dataset) applyPendingSharedPinSelection();
  updateMapTabs();
  const url = new URL(window.location.href);
  if (mapId === state.data.maps[0].id) {
    url.searchParams.delete("map");
  } else {
    url.searchParams.set("map", mapId);
  }
  if (!preserveSharedPins) {
    url.searchParams.delete(SHARED_PINS_PARAM);
    url.searchParams.delete(SHORT_SHARE_PARAM);
    url.searchParams.delete(PIN_LINK_PARAM);
  }
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  state.selectedPin = null;
  state.selectedSpawnIndex = null;
  clearLocatedSpawn();
  clearSelectionDetails("No marker selected");
  setDesktopSelectionVisible(false);
  setMobileSelectionMinimized(true);
  els.coordinateReadout.textContent = "X 0, Y 0";
  const map = currentMap();
  updateMapOverlayState();
  renderMapBase();
  renderUndergroundMapLayer();
  renderMapSections();
  els.mapWorld.style.width = `${map.width}px`;
  els.mapWorld.style.height = `${map.height}px`;
  renderItems();
  refreshVisibility();
  updateMapMeta();
  fitMap();
  if (dataset) {
    applyPendingAniilogLocate(true);
    applyPendingItemlogLocate(true);
    applyPendingBossLocate(true);
    applyPendingPointLocate();
  }
  if (!dataset) scheduleMapDataLoad(mapId, loadToken);
}

function bindEvents() {
  window.addEventListener("scroll", resetDocumentScroll, { passive: true });
  window.addEventListener("scroll", scheduleMobileCatalogStickyIdentity, { passive: true });
  els.catalogPanel.addEventListener("scroll", scheduleMobileCatalogStickyIdentity, { passive: true });
  els.mapViewport.addEventListener("scroll", resetMapScroll, { passive: true });
  els.mapOverlayBackButton.addEventListener("click", () => {
    const parentMapId = els.mapOverlayBackButton.dataset.parentMapId;
    if (parentMapId) switchMap(parentMapId);
  });
  els.mobileSelectionToggle.addEventListener("click", () => {
    setMobileSelectionMinimized(!state.mobileSelectionMinimized);
  });
  els.desktopSelectionToggle.addEventListener("click", () => {
    setDesktopSelectionMinimized(!state.desktopSelectionMinimized);
  });
  const desktopSelectionHeading = els.desktopSelectionPanel.querySelector(".panel-heading");
  desktopSelectionHeading.addEventListener("pointerdown", startDesktopSelectionDrag);
  desktopSelectionHeading.addEventListener("pointermove", moveDesktopSelectionDrag);
  desktopSelectionHeading.addEventListener("pointerup", finishDesktopSelectionDrag);
  desktopSelectionHeading.addEventListener("pointercancel", finishDesktopSelectionDrag);
  desktopSelectionHeading.addEventListener("lostpointercapture", finishDesktopSelectionDrag);
  els.selectionCatalogShortcut.addEventListener("click", openSelectedMarkerCatalogEntry);
  els.selectionCloseButton.addEventListener("click", dismissSelection);
  els.mobileSelectionCatalogShortcut.addEventListener("click", openSelectedMarkerCatalogEntry);
  els.mobileSelectionCloseButton.addEventListener("click", dismissSelection);
  MOBILE_LAYOUT_QUERY.addEventListener("change", () => {
    if (state.selectedSpawnIndex === null) state.mobileSelectionMinimized = true;
    syncDesktopSelectionPlacement();
    updateMobileSelectionPanel();
    scheduleMobileCatalogStickyIdentity();
    window.requestAnimationFrame(fitMap);
  });
  els.sidebarCollapseButton.addEventListener("click", () => setDesktopSidebarCollapsed(true));
  els.sidebarRestoreButton.addEventListener("click", () => setDesktopSidebarCollapsed(false));
  DESKTOP_SIDEBAR_QUERY.addEventListener("change", (event) => {
    if (!event.matches) setDesktopSidebarCollapsed(false);
  });
  els.mapWorkspaceTab.addEventListener("click", () => showWorkspaceView("map"));
  els.trackingWorkspaceTab.addEventListener("click", () => showWorkspaceView("tracking"));
  els.aniilogWorkspaceTab.addEventListener("click", () => showWorkspaceView("aniilog"));
  els.itemlogWorkspaceTab.addEventListener("click", () => showWorkspaceView("itemlog"));
  els.teamWorkspaceTab.addEventListener("click", () => showWorkspaceView("team"));
  els.topNavMap?.addEventListener("click", (event) => openWorkspaceFromNavigation(event, "map"));
  els.topNavAniilog?.addEventListener("click", (event) => openWorkspaceFromNavigation(event, "aniilog"));
  els.topNavItemlog?.addEventListener("click", (event) => openWorkspaceFromNavigation(event, "itemlog"));
  els.topNavChecklist?.addEventListener("click", (event) => openWorkspaceFromNavigation(event, "checklist"));
  window.addEventListener("popstate", applyAddressFromHistory);
  window.AniilogsAniimoLink?.setNavigator((key) => openAniimoPage(key));
  els.appVersion.addEventListener("click", openChangelog);
  els.settingsButton.addEventListener("click", openSettings);
  els.topbarDeveloperButton.addEventListener("click", () => {
    els.topbarAccountMenu.open = false;
    state.settingsActiveTab = "developer";
    if (state.settingsOpen) renderSettings();
    else openSettings();
  });
  els.topbarLogoutButton.addEventListener("click", () => void logoutCloudAccount());
  els.settingsCloseButton.addEventListener("click", closeSettings);
  els.settingsOverlay.addEventListener("click", (event) => {
    if (event.target === els.settingsOverlay) closeSettings();
  });
  els.changelogCloseButton.addEventListener("click", closeChangelog);
  els.changelogOverlay.addEventListener("click", (event) => {
    if (event.target === els.changelogOverlay) closeChangelog();
  });
  els.workspaceTabs.addEventListener("keydown", (event) => {
    if (!new Set(["ArrowLeft", "ArrowRight", "Home", "End"]).has(event.key)) return;
    const tabs = [...els.workspaceTabs.querySelectorAll(".workspace-tab:not([disabled]):not([hidden])")];
    const currentIndex = Math.max(0, tabs.findIndex((tab) => tab.dataset.workspaceView === state.sidebarView));
    let nextIndex = currentIndex;
    if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % tabs.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = tabs.length - 1;
    event.preventDefault();
    showWorkspaceView(tabs[nextIndex].dataset.workspaceView, { replace: true });
    tabs[nextIndex].focus();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.settingsOpen) closeSettings();
    if (event.key === "Escape" && state.changelogOpen) closeChangelog();
    if (
      event.key === "Escape"
      && !state.settingsOpen
      && !state.changelogOpen
      && state.selectedSpawnIndex !== null
    ) {
      dismissSelection();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    updateTrackingCountdowns();
    void refreshCloudProgress();
  });
  els.showAreaBordersInput.checked = areaBordersEnabled();
  els.showAreaBordersInput.addEventListener("change", () => {
    try {
      window.localStorage.setItem(AREA_BORDERS_STORAGE_KEY, els.showAreaBordersInput.checked ? "1" : "0");
    } catch {
      // Private windows: the toggle still works for this page view.
    }
    renderAreaBorders();
  });
  // A language file that comes after the map: the areas' names by their text ids, and their new lengths.
  window.addEventListener("aniilogs:i18nready", () => {
    renderAreaBorders();
    refreshSelectionDetails();
  });
  els.showCollectedInput.checked = Boolean(state.preferences.showCollected);
  els.showCollectedInput.addEventListener("change", () => {
    state.preferences.showCollected = els.showCollectedInput.checked;
    persistLocalTracking();
    refreshVisibility();
  });
  els.searchInput.addEventListener("input", () => {
    clearLocatedSpawn();
    state.search = normalizedSearch(els.searchInput.value);
    renderItems();
    refreshVisibility();
  });
  let checklistTyping = 0;
  els.checklistFilterInput.addEventListener("input", () => {
    // (a word half the finds hold redraws a thousand rows: once the typing pauses)
    window.clearTimeout(checklistTyping);
    checklistTyping = window.setTimeout(() => {
      state.checklistSearch = normalizedSearch(els.checklistFilterInput.value);
      changeChecklistView();
    }, 150);
  });
  els.selectAllButton.addEventListener("click", () => {
    clearLocatedSpawn();
    activeMapItems().forEach((item) => setItemSelection(item.item_id, true));
    refreshVisibility();
  });
  els.selectNoneButton.addEventListener("click", () => {
    showLocatedPoints([]);
    clearLocatedSpawn();
    state.enabled.clear();
    refreshVisibility();
  });
  els.sharePinsButton.addEventListener("click", copySharedPinLink);
  els.zoomInButton.addEventListener("click", () => {
    const rect = els.mapViewport.getBoundingClientRect();
    zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, state.scale * 1.25);
  });
  els.zoomOutButton.addEventListener("click", () => {
    const rect = els.mapViewport.getBoundingClientRect();
    zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, state.scale / 1.25);
  });
  els.fitButton.addEventListener("click", fitMap);
  els.undergroundLayerToggle.addEventListener("click", () => {
    if (!undergroundLayerForCurrentMap()) return;
    state.undergroundLayerVisible = !state.undergroundLayerVisible;
    if (state.undergroundLayerVisible) {
      const layer = undergroundLayerForCurrentMap();
      if (!state.undergroundForegroundPlans.has(state.activeMapId)) {
        state.undergroundForegroundPlans.set(state.activeMapId, layer.defaultPlanId);
      }
      updateUndergroundPlanOrdering();
    }
    updateUndergroundMapLayerVisibility();
  });
  els.undergroundPlanToggle.addEventListener("click", () => {
    const layer = undergroundLayerForCurrentMap();
    if (!layer?.plans?.length) return;
    const modes = [{ id: "all", label: "All current interiors" }, ...layer.plans];
    const nextIndex = (selectedUndergroundPlanIndex(layer) + 1) % modes.length;
    state.undergroundForegroundPlans.set(state.activeMapId, modes[nextIndex].id);
    updateUndergroundPlanOrdering();
  });
  els.mapViewport.addEventListener("wheel", (event) => {
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.12 : 0.88;
    zoomAt(event.clientX, event.clientY, state.scale * factor);
  }, { passive: false });
  els.mapViewport.addEventListener("contextmenu", (event) => {
    const entry = pinUnderPointer(event);
    if (!entry?.spawn) return;
    event.preventDefault();
    event.stopPropagation();
    if (!toggleSpawnCollected(entry)) deselectIndividualSpawn(entry);
  });
  els.mapViewport.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    // Linked area polygons are ordinary controls. Pointer capture would move
    // the matching pointerup onto the viewport and swallow their click.
    if (event.target instanceof Element && event.target.closest(".map-section-link")) return;
    const pointer = rememberActivePointer(event, eventTargetsPin(event));
    els.mapViewport.setPointerCapture(event.pointerId);

    if (state.activePointers.size >= 2) {
      if (beginPinch()) event.preventDefault();
      return;
    }

    if (pointer.fromPin) {
      const pin = event.target instanceof Element ? event.target.closest(".pin") : null;
      const index = Number(pin?.dataset.spawnIndex);
      if (Number.isInteger(index)) {
        state.canvasPointerHit = {
          pointerId: event.pointerId,
          index,
          x: event.clientX,
          y: event.clientY,
        };
      }
      return;
    }
    const canvasHit = findCanvasHit(event.clientX, event.clientY);
    if (canvasHit) {
      state.canvasPointerHit = {
        pointerId: event.pointerId,
        index: canvasHit.index,
        x: event.clientX,
        y: event.clientY,
      };
      return;
    }
    startMapDrag(pointer);
  });
  els.mapViewport.addEventListener("pointermove", (event) => {
    if (state.activePointers.has(event.pointerId)) rememberActivePointer(event);
    updateCoordinateReadout(event);

    if (state.pinch && updatePinch()) {
      event.preventDefault();
      return;
    }

    if (event.pointerType === "mouse" && !state.dragging) updateCanvasHover(event);
    if (!state.dragging || state.dragStart?.pointerId !== event.pointerId) return;
    state.panX = state.dragStart.panX + event.clientX - state.dragStart.x;
    state.panY = state.dragStart.panY + event.clientY - state.dragStart.y;
    clampPan();
    applyTransform();
  });
  els.mapViewport.addEventListener("pointerup", (event) => {
    if (!state.activePointers.has(event.pointerId)) return;
    rememberActivePointer(event);
    finishPointerInteraction(event);
  });
  els.mapViewport.addEventListener("pointercancel", (event) => {
    if (!state.activePointers.has(event.pointerId)) return;
    finishPointerInteraction(event, true);
  });
  els.mapViewport.addEventListener("lostpointercapture", (event) => {
    if (!state.activePointers.has(event.pointerId)) return;
    finishPointerInteraction(event, true);
  });
  els.mapViewport.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "mouse" || state.dragging || state.pinch) return;
    if (state.hoveredCanvasIndex !== null) {
      state.hoveredCanvasIndex = null;
      scheduleCanvasRender();
    }
    hideCanvasTooltip();
  });
  if ("ResizeObserver" in window) {
    state.viewportResizeObserver = new ResizeObserver(scheduleMapViewportFit);
    state.viewportResizeObserver.observe(els.mapViewport);
    new ResizeObserver(scheduleLayerTabFit).observe(els.layerTabs);
  }
  document.fonts?.ready.then(scheduleLayerTabFit);
  window.addEventListener("resize", scheduleMapViewportFit, { passive: true });
  window.addEventListener("resize", scheduleMobileCatalogStickyIdentity, { passive: true });
  window.addEventListener("resize", applyDesktopSelectionFloatingPosition, { passive: true });
  const refreshPinGeometry = () => {
    if (state.data) applyTransform();
  };
  if (typeof MOBILE_LAYOUT_QUERY.addEventListener === "function") {
    MOBILE_LAYOUT_QUERY.addEventListener("change", refreshPinGeometry);
  } else if (typeof MOBILE_LAYOUT_QUERY.addListener === "function") {
    MOBILE_LAYOUT_QUERY.addListener(refreshPinGeometry);
  }
}

// The heart a friendship level is drawn with. The pictures are numbered from 2, so number 5 is level 4.
const FRIENDSHIP_LEVELS = { 2: "New Friend", 3: "Good Friend", 4: "Close Friend", 5: "Trusted Friend", 6: "Best Friend", 7: "Soulmate" };

function appendGameRichText(element, value) {
  const source = String(value || "").replace(/<sprite name="UI_Img_Likability_([2-7])">/gu, (_, picture) => (
    `${picture - 1} (${window.AniipediaI18n?.translate(FRIENDSHIP_LEVELS[picture]) || FRIENDSHIP_LEVELS[picture]})`));
  const tokenPattern = /<style=([A-Za-z0-9_]+)>|<\/style>|<link="[^"]*">|<\/link>|<(u|b|i)>|<\/(u|b|i)>|<color=#[0-9A-Fa-f]{3,8}>|<\/color>/gu;
  const stack = [element];
  let cursor = 0;
  for (const match of source.matchAll(tokenPattern)) {
    stack.at(-1).append(document.createTextNode(source.slice(cursor, match.index)));
    if (match[1]) {
      const span = document.createElement("span");
      span.className = `game-rich-text game-rich-text--${match[1].toLowerCase().replaceAll("_", "-")}`;
      stack.at(-1).append(span);
      stack.push(span);
    } else if (match[2]) {
      const inline = document.createElement(match[2] === "b" ? "strong" : match[2] === "i" ? "em" : "u");
      stack.at(-1).append(inline);
      stack.push(inline);
    } else if (match[0].startsWith("<color=")) {
      const span = document.createElement("span");
      span.className = "game-rich-text game-rich-text--color";
      stack.at(-1).append(span);
      stack.push(span);
    } else if (match[0] === "</style>" && stack.length > 1) {
      stack.pop();
    } else if ((match[3] || match[0] === "</color>") && stack.length > 1) {
      stack.pop();
    }
    cursor = match.index + match[0].length;
  }
  stack.at(-1).append(document.createTextNode(source.slice(cursor)));
}

// ---- Respawns: the bell in the top bar and its panel. "Ready to collect" lists the tracked respawning nodes whose
// timer has run out (grouped by map and area), "Upcoming" the ones still counting down, and "Not started" tracked
// nodes whose timer isn't running. Collected restarts a node's timer (the same as Reset in Tracking). The data is the
// Tracking list, which syncs per character; Interactive Map's Completed and respawn module can feed it later through
// window.AniilogsRespawns (same shape: { queue() -> {ready, upcoming, idle}, collect(id), subscribe(fn) }).

function respawnQueue() {
  const provided = window.AniilogsRespawns?.queue?.();
  if (provided) return provided;
  const now = Date.now();
  const ready = [];
  const upcoming = [];
  const idle = [];
  for (const entry of state.tracking.values()) {
    if (!entry.respawn_seconds) continue;
    const readyAt = trackingReadyAt(entry);
    const row = { ...entry, readyAt };
    if (!readyAt) idle.push(row);
    else if (readyAt <= now) ready.push(row);
    else upcoming.push(row);
  }
  ready.sort((left, right) => left.readyAt - right.readyAt);
  upcoming.sort((left, right) => left.readyAt - right.readyAt);
  idle.sort((left, right) => String(left.display_name).localeCompare(String(right.display_name)));
  return { ready, upcoming, idle };
}

function collectRespawn(id) {
  if (window.AniilogsRespawns?.collect) {
    window.AniilogsRespawns.collect(id);
    return;
  }
  updateTrackingStarted(id, new Date().toISOString());
}

// Opens the map on a tracked node: the spawn with the same tracking id, once that map's data is loaded.
function locateRespawn(entry) {
  closeRespawnPanel();
  setSidebarView("map");
  if (entry.map_id !== state.activeMapId) switchMap(entry.map_id);
  let tries = 0;
  const attempt = () => {
    const spawn = datasetForMap(entry.map_id)?.spawns?.find((candidate) => trackingIdForSpawn(candidate) === entry.id);
    if (spawn?.normalized) {
      locateMapPoint({ map_id: entry.map_id, normalized: spawn.normalized, label: entry.display_name, x: entry.x, y: entry.y });
    } else if ((tries += 1) < 40) {
      window.setTimeout(attempt, 150);
    }
  };
  attempt();
}

function respawnRow(entry, kind) {
  const row = document.createElement("article");
  row.className = `respawn-row is-${kind}`;
  const icon = makeIcon("respawn-icon", entry.icon);
  icon.alt = "";
  const copy = document.createElement("div");
  copy.className = "respawn-copy";
  const name = document.createElement("strong");
  name.textContent = entry.display_name;
  if (entry.source === "ocr" || entry.source === "meter") {
    const via = document.createElement("span");
    via.className = "respawn-via";
    via.textContent = entry.source === "meter" ? "via aLogs meter" : "via aLogs";
    name.append(" ", via);
  }
  const detail = document.createElement("small");
  const now = Date.now();
  const timing = kind === "ready"
    ? `ready ${formatCountdown(Math.max(0, now - entry.readyAt) / 1000)} ago`
    : kind === "upcoming"
      ? `in ${formatCountdown(Math.max(0, entry.readyAt - now) / 1000)}`
      : `respawns ${entry.respawn_label || formatRespawnDuration(entry.respawn_seconds)} after collecting`;
  detail.textContent = [entry.area_name || entry.map_label, timing].filter(Boolean).join(" · ");
  if (kind === "upcoming") detail.dataset.respawnReadyAt = String(entry.readyAt);
  copy.append(name, detail);
  const actions = document.createElement("div");
  actions.className = "respawn-actions";
  const locate = document.createElement("button");
  locate.type = "button";
  locate.className = "respawn-locate";
  locate.textContent = "⌖";
  locate.title = `Locate ${entry.display_name} on the map`;
  locate.setAttribute("aria-label", locate.title);
  locate.addEventListener("click", () => locateRespawn(entry));
  actions.append(locate);
  if (kind !== "upcoming") {
    const collect = document.createElement("button");
    collect.type = "button";
    collect.className = "respawn-collect";
    collect.textContent = kind === "ready" ? "Collected" : "Start timer";
    collect.title = kind === "ready" ? "Mark it collected: its respawn timer starts again" : "Start its respawn timer now";
    collect.addEventListener("click", () => {
      collectRespawn(entry.id);
      renderRespawnPanel();
    });
    actions.append(collect);
  }
  row.append(icon, copy, actions);
  return row;
}

function renderRespawnGroups(list, rows, kind) {
  const groups = new Map();
  rows.forEach((row) => {
    const key = row.map_label || row.map_id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  });
  for (const [map, entries] of groups) {
    const heading = document.createElement("h6");
    heading.textContent = map;
    list.append(heading, ...entries.map((entry) => respawnRow(entry, kind)));
  }
}

function renderRespawnPanel() {
  const panel = document.getElementById("respawnPanel");
  updateRespawnBell();
  if (!panel || panel.hidden) return;
  const { ready, upcoming, idle } = respawnQueue();
  const mapFilter = state.respawnMapFilter || "all";
  const keep = (row) => mapFilter === "all" || row.map_id === mapFilter;
  panel.replaceChildren();
  const header = document.createElement("header");
  const title = document.createElement("h3");
  title.textContent = "Respawns";
  const who = document.createElement("small");
  who.textContent = ACTIVE_CHARACTER ? `Character UID ${ACTIVE_CHARACTER}` : (state.cloudSyncAuthenticated ? cloudSyncStatus() : "Saved in this browser");
  const all = document.createElement("button");
  all.type = "button";
  all.className = "respawn-collect-all";
  all.textContent = "Mark all collected";
  all.disabled = !ready.filter(keep).length;
  all.addEventListener("click", () => {
    ready.filter(keep).forEach((row) => collectRespawn(row.id));
    renderRespawnPanel();
  });
  const close = document.createElement("button");
  close.type = "button";
  close.className = "respawn-close";
  close.textContent = "×";
  close.setAttribute("aria-label", "Close respawns");
  close.addEventListener("click", closeRespawnPanel);
  header.append(title, who, all, close);
  const filters = document.createElement("div");
  filters.className = "respawn-filters";
  const maps = [...new Map([...ready, ...upcoming, ...idle].map((row) => [row.map_id, row.map_label || row.map_id]))];
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Map");
  [["all", "All maps"], ...maps].forEach(([value, label]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    option.selected = value === mapFilter;
    select.append(option);
  });
  select.addEventListener("change", () => {
    state.respawnMapFilter = select.value;
    renderRespawnPanel();
  });
  filters.append(select);
  const list = document.createElement("div");
  list.className = "respawn-list";
  const sections = [["Ready to collect", ready.filter(keep), "ready"], ["Upcoming", upcoming.filter(keep), "upcoming"], ["Not started", idle.filter(keep), "idle"]];
  if (sections.every(([, rows]) => !rows.length)) {
    const empty = document.createElement("div");
    empty.className = "respawn-empty";
    const strong = document.createElement("strong");
    strong.textContent = "Nothing to collect right now.";
    const help = document.createElement("p");
    help.textContent = "Track a respawning node on the map (select it, then Track) and it shows up here when it's back.";
    const open = document.createElement("button");
    open.type = "button";
    open.textContent = "Open the map";
    open.addEventListener("click", () => {
      closeRespawnPanel();
      setSidebarView("map");
    });
    empty.append(strong, help, open);
    list.append(empty);
  }
  sections.forEach(([label, rows, kind]) => {
    if (!rows.length) return;
    const heading = document.createElement("h5");
    heading.textContent = `${label} · ${rows.length}`;
    list.append(heading);
    renderRespawnGroups(list, rows, kind);
  });
  const footer = document.createElement("footer");
  footer.textContent = "Timers start when you collect. Respawn times come from the game files; some aren't confirmed in game yet.";
  panel.append(header, filters, list, footer);
}

function updateRespawnBell() {
  const bell = document.getElementById("respawnBellButton");
  if (!bell) return;
  const ready = respawnQueue().ready.length;
  const count = bell.querySelector(".respawn-bell-count");
  count.textContent = ready > 99 ? "99+" : String(ready);
  count.hidden = !ready;
  bell.setAttribute("aria-label", ready ? `Respawns: ${ready} ready to collect` : "Respawns");
  if (state.sidebarView === "checklist" && state.checklistData) renderChecklistHubStatus();
  // Upcoming countdowns tick while the panel is open.
  document.querySelectorAll("#respawnPanel [data-respawn-ready-at]").forEach((node) => {
    const remaining = Math.max(0, Number(node.dataset.respawnReadyAt) - Date.now());
    if (!remaining) {
      renderRespawnPanel();
      return;
    }
    node.textContent = node.textContent.replace(/in .+$/u, `in ${formatCountdown(remaining / 1000)}`);
  });
}

function openRespawnPanel() {
  const panel = document.getElementById("respawnPanel");
  const bell = document.getElementById("respawnBellButton");
  if (!panel || !bell) return;
  panel.hidden = false;
  bell.setAttribute("aria-expanded", "true");
  renderRespawnPanel();
}

function closeRespawnPanel() {
  const panel = document.getElementById("respawnPanel");
  const bell = document.getElementById("respawnBellButton");
  if (panel) panel.hidden = true;
  bell?.setAttribute("aria-expanded", "false");
}

function initRespawnBell() {
  const actions = document.querySelector(".app-topbar-actions");
  if (!actions || document.getElementById("respawnBellButton")) return;
  const bell = document.createElement("button");
  bell.id = "respawnBellButton";
  bell.type = "button";
  bell.className = "respawn-bell";
  bell.setAttribute("aria-haspopup", "dialog");
  bell.setAttribute("aria-controls", "respawnPanel");
  bell.setAttribute("aria-expanded", "false");
  bell.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg><span class="respawn-bell-count" hidden></span>';
  bell.addEventListener("click", () => {
    if (document.getElementById("respawnPanel")?.hidden === false) closeRespawnPanel();
    else openRespawnPanel();
  });
  const panel = document.createElement("aside");
  panel.id = "respawnPanel";
  panel.className = "respawn-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Respawns");
  panel.hidden = true;
  const settings = document.getElementById("settingsButton");
  actions.insertBefore(bell, settings || actions.firstChild);
  document.body.append(panel);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) closeRespawnPanel();
  });
  document.addEventListener("pointerdown", (event) => {
    if (!panel.hidden && !panel.contains(event.target) && !bell.contains(event.target)) closeRespawnPanel();
  });
  window.AniilogsRespawns?.subscribe?.(renderRespawnPanel);
  window.setInterval(updateRespawnBell, TRACKING_TICK_MS);
  window.addEventListener("storage", followOtherTabs);
  updateRespawnBell();
}

async function init() {
  loadLocalTracking();
  initRespawnBell();
  initBottomTabs();
  initCatalogSearchShortcut();
  await hydrateCloudProgress();
  applyThemePreference();
  syncDesktopSelectionPlacement();
  try {
    await window.AniipediaI18n.load(shownLanguage());
  } catch (error) {
    // English for this visit only: the picked language stays saved
    console.error(error);
    await window.AniipediaI18n.load("en");
  }
  window.AniipediaI18n.start();
  if (ENABLED_WORKSPACE_VIEWS.has("aniilog")) {
    els.topNavAniilog.href = "/explorer/?view=aniilog";
    els.topNavAniilog.classList.remove("nav-disabled");
    els.topNavAniilog.removeAttribute("aria-disabled");
    els.topNavAniilog.removeAttribute("title");
    els.aniilogWorkspaceTab.disabled = false;
  }
  bindEvents();
  if (!CONTENT_AVAILABLE) {
    els.appVersion.textContent = `${APP_VERSION} · UI preview`;
    els.contentUnavailable.hidden = false;
    els.mapWorld.hidden = true;
    document.querySelector(".map-toolbar").hidden = true;
    document.querySelector(".map-readout-cluster").hidden = true;
    const field = document.createElement("label");
    field.className = "map-select-field";
    field.innerHTML = '<span class="map-select-label">Map</span><select class="map-select" aria-label="Map" disabled><option>Awaiting reviewed snapshot</option></select>';
    els.mapTabs.replaceChildren(field);
    els.filterCount.textContent = "Unavailable";
    els.itemList.innerHTML = '<div class="content-unavailable-sidebar">Map markers and filters will return with the reviewed snapshot.</div>';
    [els.searchInput, els.selectAllButton, els.selectNoneButton, els.showCollectedInput, els.showAreaBordersInput, els.sharePinsButton,
      els.mapWorkspaceTab, els.trackingWorkspaceTab].forEach((control) => {
      control.disabled = true;
    });
    els.topNavItemlog.removeAttribute("href");
    els.topNavItemlog.classList.add("nav-disabled");
    els.topNavItemlog.setAttribute("aria-disabled", "true");
    els.topNavItemlog.title = "Awaiting an audited current-build snapshot";
    updateWorkspaceTabs();
    renderSettings();
    if (REQUESTED_SETTINGS_OPEN) openSettings();
    return;
  }
  await loadRequestedShortShareSelection();
  const checklistRequest = ENABLED_WORKSPACE_VIEWS.has("checklist")
    ? fetch(CHECKLIST_URL)
      .then(async (response) => {
        if (!response.ok) throw new Error(`Could not load ${CHECKLIST_URL}`);
        const checklist = await response.json();
        if (!Array.isArray(checklist?.entries) || !Array.isArray(checklist?.categories)) {
          throw new Error("Checklist data has an invalid format");
        }
        state.checklistData = checklist;
        migrateChecklistCompletionIds(checklist);
        state.checklistLoadError = "";
      })
      .catch((error) => {
        state.checklistData = null;
        state.checklistLoadError = error instanceof Error ? error.message : String(error);
      })
    : Promise.resolve();
  const response = await fetch(DATA_URL);
  if (!response.ok) {
    throw new Error(`Could not load ${DATA_URL}`);
  }
  const loaded = await response.json();
  addLuminLinks(loaded.lumin_links);
  if (
    (Array.isArray(loaded.items) && loaded.items.length > 0)
    || (Array.isArray(loaded.spawns) && loaded.spawns.length > 0)
  ) {
    state.legacyDataset = {
      items: Array.isArray(loaded.items) ? loaded.items : [],
      spawns: Array.isArray(loaded.spawns) ? loaded.spawns : [],
    };
  }
  state.bootstrap = {
    ...loaded,
    items: [],
    spawns: [],
  };
  state.data = prepareData(state.bootstrap);
  await checklistRequest;
  els.appVersion.textContent = APP_VERSION;
  updateWorkspaceTabs();
  updateMobileSelectionPanel();
  renderTracking();
  renderChecklist();
  renderSettings();
  renderMapTabs();
  switchMap(state.activeMapId, Boolean(state.pendingSharedPinSelection || REQUESTED_SHORT_SHARE_ID || REQUESTED_PIN_LINK_CODE));
  if (REQUESTED_SETTINGS_OPEN) {
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete("settings");
    window.history.replaceState(null, "", cleanUrl);
    if (REQUESTED_SETTINGS_TAB === "desktop") state.settingsActiveTab = "desktop";
    openSettings();
  }
  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(preloadAniilogData, { timeout: 1500 });
  } else {
    window.setTimeout(preloadAniilogData, 400);
  }
}

init().catch((error) => {
  els.mapMeta.textContent = "Load failed";
  clearSelectionDetails(error.message);
  console.error(error);
});
