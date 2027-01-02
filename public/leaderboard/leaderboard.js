// game-audit: unaudited Challenge Score from bossrush_grade_data, Interlink and Holo-Battle Sim rules
(() => {
  const siteConfig = window.ANIILOGS_CONFIG || {};
  const API_URL = String(siteConfig.apiUrl || siteConfig.shareApiUrl || "").replace(/\/+$/u, "");
  const AUTH_SESSION_STORAGE_KEY = "aniilogs:auth:session:v1";
  const PREFERENCES_KEY = "aniilogs:explorer:preferences:v1";
  const ROWS_KEY = "aniilogs:leaderboard:rows:v1";
  const PAGE_SIZE = 50;

  // Boards per mode: which records they rank, what they can be ranked by, and which filters apply.
  const BOARDS = Object.freeze({
    // Interlink runs weekly (a new week starts Wednesday 20:00 UTC) with three bosses (left, center, right).
    // Per Boss: a week's three boards; Season Ladder: a split's (or a whole season's) weeks added up.
    interlink: [
      { kind: "interlink_boss", label: "Per Boss", custom: "boss", sorts: [], fields: [] },
      // each player's best on the week's three bosses, added up (the API's week)
      { kind: "interlink_week", label: "Week Total", custom: "week", sorts: [], fields: [] },
      { kind: "interlink_ladder", label: "Season Ladder", custom: "season", sorts: [], fields: [] },
      // Per Aniimo: each player's best Avg DPS with that Aniimo as their main (the owner, 29 Nov)
      { kind: "interlink_aniimo", label: "Per Aniimo", custom: "aniimo", sorts: [], fields: [] },
      // Teams (developer only until Aniimo has guilds; the owner, 2 Dec): Speed and Execution points
      { kind: "interlink_teams", label: "Teams", custom: "teams", dev: true, sorts: [], fields: [] },
    ],
    sim: [
      // one board per trial and difficulty, read from the Victory screen ("Battle time 00:08:22 Training of Water - Hard")
      // and, as the game's own leaderboard tabs them, one Training Style (from aLogs' setup read)
      { kind: "sim_run", label: "Trials", sorts: ["clear_time_s", "player", "style", "party_size", "played_at"], fields: ["trial", "difficulty", "style", "party", "buff"] },
    ],
    // From the desktop meter: the Rank Info screen (season standing) and each match's end screen (Matches)
    eggheist: [
      { kind: "eggheist_season", label: "Season standings", sorts: ["standing", "score", "stars", "player", "cycle", "played_at"], fields: ["cycle"] },
      // each match, from the game's end screen; best loot per player unless "every run"
      { kind: "eggheist_match", label: "Matches", sorts: ["score", "difficulty", "cleared", "clear_time_s", "player", "cycle", "played_at"], fields: ["cycle", "difficulty", "cleared"] },
      // every Aniimo by the matches a player got out of with it as their main (the owner, 30 Dec)
      { kind: "eggheist_aniimo", label: "Per Aniimo", custom: "egg", sorts: [], fields: ["cycle", "difficulty"] },
      { kind: "eggheist_pvp", label: "PvP (coming soon)", soon: true },
    ],
  });
  // What the summary line calls each sort ("sorted by Season")
  const SORT_LABELS = Object.freeze({
    standing: "Rank", score: "Score", team_dps: "Team DPS", clear_time_s: "Fastest time", stars: "Stars", meter_dps: "Meter DPS", floors: "Floors",
    p_dps: "Avg DPS", p_break: "BREAK", p_taken: "Damage taken", p_heal: "Healing", defeats: "Total Defeats",
    difficulty: "Difficulty", player: "Player", played_at: "Date", cycle: "Season", cleared: "Outcome", style: "Training Style", party_size: "Party size",
  });
  // Sorts that start A–Z / smallest first (the API's natural order); the rest start highest or newest first.
  const ASCENDING_SORTS = new Set(["clear_time_s", "player", "style", "party_size"]);
  // Table columns per board; `sort` makes the header clickable (sorted by the API: the boards are paged). The board's
  // first sort is its ranking; the other columns re-order the same rows (each player's best).
  const COLUMNS = Object.freeze({
    eggheist_season: [
      { label: "Rank", sort: "standing", value: (e) => e.seasonRank?.name || (e.seasonRank?.tier ? `Tier ${e.seasonRank.tier}` : "—") },
      // Egg Emperor is the top rank: its points are maxed out (it counts stars instead)
      { label: "Rank points", sort: "score", value: (e) => (e.seasonRank?.tier === 7 ? "MAX" : number(e.score)) },
      // Stars only exist at the top rank (Egg Emperor)
      { label: "Emperor stars", sort: "stars", value: (e) => (e.seasonRank?.tier === 7 || e.stars ? number(e.stars) : "—") },
      { label: "Season", sort: "cycle", value: (e) => e.cycle || "—" },
      { label: "Last updated", sort: "played_at", value: (e) => date(e.playedAt || e.submittedAt) },
    ],
    eggheist_match: [
      { label: "Loot", sort: "score", value: (e) => number(e.score) },
      { label: "Difficulty", sort: "difficulty", value: (e) => e.difficulty || "—" },
      { label: "Outcome", sort: "cleared", value: (e) => (e.cleared === true ? "Extracted" : e.cleared === false ? "Failed" : "—") },
      { label: "Time", sort: "clear_time_s", value: (e) => duration(e.clearTimeS) },
      { label: "Total Defeats", info: "defeats", value: (e) => number(e.defeats) },
      { label: "Season", sort: "cycle", value: (e) => e.cycle || "—" },
      { label: "Last updated", sort: "played_at", value: (e) => date(e.playedAt || e.submittedAt) },
    ],
    // The owner, 2 Dec: livelier Sim boards. The battle time against the board's record, the team (head icons, the MVP
    // marked, the swap-in from the Training Details screen, the Core), the style, each gizmo series and the time spent on
    // each level (simCells below). The trial is the board's own (its banner); Difficulty stays for "Any difficulty".
    sim_run: [
      { label: "Battle time", sort: "clear_time_s", value: (e) => duration(e.clearTimeS), cell: (e) => simCells.time(e) },
      { label: "Team", value: (e) => (e.extra?.setup?.team || []).map((t) => t.name).join(", "), cell: (e) => simCells.team(e) },
      { label: "Difficulty", value: (e) => e.difficulty || "—", className: "lb-hide-sm" },
      { label: "Style", sort: "style", value: (e) => e.extra?.setup?.style || "—", cell: (e) => simCells.style(e) },
      // each gizmo series with its count; runs from before the setup was read: their buff count
      { label: "Gizmos", value: (e) => gizmoSeries(e.extra?.setup) || number(e.buffs?.length), cell: (e) => simCells.gizmos(e) },
      { label: "Splits", value: () => "", cell: (e) => simCells.splits(e), className: "lb-hide-sm" },
      { label: "Last updated", sort: "played_at", value: (e) => date(e.playedAt || e.submittedAt) },
    ],
  });

  const $ = (selector) => document.querySelector(selector);
  const els = {
    gate: $("[data-gate]"), gateTitle: $("[data-gate-title]"), gateDetail: $("[data-gate-detail]"),
    board: $("[data-board]"), badge: $("[data-preview-badge]"), filters: $("[data-filters]"),
    boardTabs: $("[data-board-tabs]"), summary: $("[data-summary]"),
    head: $("[data-head]"), rows: $("[data-rows]"), prev: $("[data-prev]"), next: $("[data-next]"), page: $("[data-page]"),
    login: $("[data-login]"),
    barMain: $("[data-bar-main]"), barExtra: $("[data-bar-extra]"), barMore: $("[data-bar-more]"), moreButton: $("[data-more-button]"), moreCount: $("[data-more-count]"),
    after: $("[data-after]"), serverPick: $("[data-server-pick]"), serverSeg: $("[data-server-seg]"), unlinked: $("[data-unlinked]"), rowsPick: $("[data-rows-pick]"),
    partyPick: $("[data-party-pick]"), partySeg: $("[data-party-seg]"),
    interlink: $("[data-interlink]"), tableWrap: $("[data-table-wrap]"),
  };
  const state = {
    mode: "interlink", kind: "interlink_boss", sort: "", order: "", offset: 0, server: "",
    // Interlink: the week shown, the board opened with "View all", the ladder of the boards, the boss a phone shows
    // (0 left, 1 center, 2 right), the Week Total's sorted column, and the Season Ladder's season, split ("all": the whole season) and order
    week: "", viewBoss: "", viewLadder: "score", slot: 1, weekSort: "total", weekOrder: "", pair: false, season: "", split: "", rank: "score", rankOrder: "",
    // the team ladders' rows: "teams" (one row per run, its players together) or "players" (one row each), every board
    rows: "teams",
    // more weeks than one: "all", "season-<number>" or "split-<id>" (Per Boss, Per Aniimo), and one side of the three
    // bosses: "left", "center" or "right" (Season Ladder, Per Aniimo)
    range: "", side: "",
    // Holo-Battle Sim: one training's whole board ("View all"), or the season's three trainings side by side
    simAll: false,
    status: null, facets: null, total: 0, expanded: new Set(), requestId: 0, push: false,
  };

  // ---------------------------------------------------------------- helpers
  function sessionToken() {
    try { return String(window.localStorage.getItem(AUTH_SESSION_STORAGE_KEY) || ""); } catch { return ""; }
  }
  // the Teams / Players choice, kept for the next visit (a page that can't store it starts on Teams)
  function storedRows() {
    try { return window.localStorage.getItem(ROWS_KEY) === "players" ? "players" : "teams"; } catch { return "teams"; }
  }
  function storeRows(value) {
    try { window.localStorage.setItem(ROWS_KEY, value); } catch { /* the choice lasts for this page only */ }
  }
  // Boards only developer accounts with Developer mode on see (the Teams board, until Aniimo has guilds)
  function devBoards() {
    return Boolean(state.status?.canModerate) && developerModeOn();
  }
  function developerModeOn() {
    try { return Boolean(JSON.parse(window.localStorage.getItem(PREFERENCES_KEY) || "{}").developerMode); } catch { return false; }
  }
  async function apiFetch(path, options = {}) {
    const headers = new Headers(options.headers || {});
    const token = sessionToken();
    if (token) headers.set("authorization", `Bearer ${token}`);
    return fetch(`${API_URL}${path}`, { ...options, credentials: "omit", headers });
  }
  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === "class") node.className = value;
      else if (key === "text") node.textContent = value;
      else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? "" : String(value));
    }
    for (const child of children.flat()) if (child !== null && child !== undefined) node.append(child);
    return node;
  }
  // facts with " · " between them, each a text of its own: the translator splits one long text only so many times, and
  // leaves the last parts of a two-boss fight's line in English
  function dotted(parts) {
    return parts.filter(Boolean).flatMap((part, index) => (index ? [" · ", part] : [part]));
  }
  // A name linked to its owner's public profile (only profiles their owners made public carry an id). A claimed
  // character shows its UID on hover: names can look alike (or use lookalike letters), UIDs can't.
  // character: set when name is the player's Discord name (they picked it under Show me by): the Discord logo goes
  // before it and the character that played stays on hover.
  function profileName(name, profileId, props = {}, uid = null, character = null) {
    const title = [character ? `Discord name · character ${character}` : "", uid ? `UID ${uid}` : "", profileId ? "Open their profile" : ""]
      .filter(Boolean).join(" · ") || null;
    const label = character ? shownName(name, "discord") : null;
    if (!profileId) return el("span", { ...props, title, text: label ? null : name }, label);
    return el("a", { ...props, href: `/?profile=${encodeURIComponent(profileId)}`, title, text: label ? null : name }, label);
  }
  // a player's name as they chose to be shown (site-sidebar.js draws the Discord logo)
  function shownName(text, nameSource) {
    return window.AniiSite?.playerName(text, nameSource) || document.createTextNode(String(text || ""));
  }
  // a board row's name: its Discord name when its player picked that, else the character's
  function rowName(entry, props = {}) {
    const uid = entry.uid || entry.seenUid || null;
    const name = entry.discordName ? profileName(entry.discordName, entry.profileId, props, uid, entry.player)
      : profileName(entry.player, entry.profileId, props, uid);
    return entry.own ? ownName(name) : name;
  }
  // The visitor's own name: on a coloured pill, and "You" is all it says on hover (the owner, 1 Jan)
  function ownName(node) {
    node.classList.add("is-you");
    for (const inner of node.querySelectorAll("[title]")) inner.removeAttribute("title");
    node.title = "You";
    return node;
  }
  // A claimed player's badge: a filled blue seal with a white tick, after the name. It differs from the run's green
  // check (proof-viewer.js) in shape as well as colour: this one is about who the player is, that one about the run.
  const CLAIMED_TEXT = "Claimed: this run is tied to this player's own UID.";
  const UNCLAIMED_TEXT = "From a teammate's run. Not claimed: no UID was recorded for this player with the run.";
  // an unclaimed teammate whose UID a run recorded (a copy, a note, their player card seen by a teammate)
  const SEEN_UID_TEXT = "From a teammate's run. Not claimed yet: a UID was recorded with the run, but this player hasn't linked it in aLogs.";
  const unclaimedText = (entry) => (entry.seenUid ? SEEN_UID_TEXT : UNCLAIMED_TEXT);
  const SEAL = Array.from({ length: 24 }, (_, i) => {          // a 12-point scalloped seal, rounded by its own stroke
    const angle = (i * Math.PI) / 12 - Math.PI / 2;
    const radius = i % 2 ? 9.6 : 11;
    return `${(12 + radius * Math.cos(angle)).toFixed(2)},${(12 + radius * Math.sin(angle)).toFixed(2)}`;
  }).join(" ");
  function claimedBadge() {
    const badge = el("span", { class: "lb-claimed", role: "img", title: CLAIMED_TEXT, "aria-label": CLAIMED_TEXT });
    badge.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><polygon points="${SEAL}" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`
      + '<path d="M7.6 12.4l3 3 5.8-6.2" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    return badge;
  }
  // Marks after a name, in this order: the blue badge when the player is claimed, an app user without a
  // character name, a name that looks like a claimed one. An unclaimed player gets no mark: their line is softer and
  // says why on hover (nameLine).
  function nameMarks(entry) {
    return [
      entry.unclaimed ? null : claimedBadge(),
      // shown with "Show unlinked": an app user whose character name was never read (no UID to show either)
      !entry.unclaimed && !entry.uid && state.unlinked && entry.player === "Pathfinder" ? el("span", { class: "lb-mark", title: "An aLogs user whose app hasn't read their character's name yet.", text: "no character" }) : null,
      entry.lookalike ? el("span", { class: "lb-mark lb-lookalike", title: "This name looks like a claimed player's name but isn't theirs. Only the UID tells players apart.", text: "≈" }) : null,
    ];
  }
  // One player's line: the name (cut with "…" only when it alone is too long), then its marks and `extra` (their own
  // copy's pictures), which never wrap away from it. An unclaimed player's line is marked is-unclaimed.
  // The player's small profile picture comes first (the owner, 30 Dec); plainName is for where a big one stands beside it.
  function nameLine(entry, ...extra) {
    const line = plainName(entry, ...extra);
    line.prepend(miniPicture(entry));
    return line;
  }
  function plainName(entry, ...extra) {
    return el("span", { class: entry.unclaimed ? "lb-who-name is-unclaimed" : "lb-who-name",
      title: entry.unclaimed ? unclaimedText(entry) : null },
      fullTitle(rowName(entry, { class: "lb-name" })), ...nameMarks(entry), ...extra);
  }
  // a name that may be cut with "…" keeps all of it on hover: the shown name first in its title
  function fullTitle(node) {
    if (node.classList.contains("is-you")) return node;
    const shown = node.textContent.trim();
    if (shown && !String(node.title || "").startsWith(shown)) node.title = [shown, node.title].filter(Boolean).join(" · ");
    return node;
  }
  // 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st, 101st, 111th, ...: a place said in running text
  function ordinal(n) {
    const value = Math.trunc(Number(n));
    const teen = Math.abs(value) % 100;
    const suffix = teen >= 11 && teen <= 13 ? "th" : ["th", "st", "nd", "rd"][Math.abs(value) % 10] || "th";
    return `${value}${suffix}`;
  }
  function number(value) {
    return value === null || value === undefined ? "—" : Number(value).toLocaleString(window.AniipediaI18n?.intlLocale);
  }
  function duration(seconds) {
    if (seconds === null || seconds === undefined) return "—";
    const total = Math.round(Number(seconds));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = String(total % 60).padStart(2, "0");
    return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}` : `${minutes}:${secs}`;
  }
  function date(unix) {
    return unix ? new Date(unix * 1000).toLocaleDateString(window.AniipediaI18n?.intlLocale, { year: "numeric", month: "short", day: "numeric" }) : "—";
  }
  function board() {
    return BOARDS[state.mode].find((item) => item.kind === state.kind) || BOARDS[state.mode][0];
  }

  // ---------------------------------------------------------------- URL state
  function readUrl() {
    const params = new URLSearchParams(window.location.search);
    if (Object.hasOwn(BOARDS, params.get("mode") || "")) state.mode = params.get("mode");
    const kind = params.get("kind");
    if (BOARDS[state.mode].some((item) => item.kind === kind && !item.soon)) state.kind = kind;   // a "coming soon" ladder isn't a board yet
    else state.kind = BOARDS[state.mode][0].kind;
    state.sort = params.get("sort") || "";
    state.order = params.get("order") || "";
    state.offset = Math.max(0, Number.parseInt(params.get("offset") || "0", 10) || 0);
    state.week = params.get("week") || ""; state.viewBoss = params.get("boss") || ""; state.viewLadder = ladderOf(params.get("ladder")).id;
    state.range = /^(?:all|(?:season|split)-\d{1,6})$/u.test(params.get("range") || "") ? params.get("range") : "";
    if (state.range) state.week = "";                            // several weeks or one, never both
    state.side = /^(?:left|center|right)(?:-2)?$/u.test(params.get("side") || "") ? params.get("side") : "";
    state.pair = params.get("bosses") === "2" || state.viewBoss.endsWith("-2");
    // "View all": its ladder flipped, or listed by when the rows were submitted (newest or oldest first)
    state.viewOrder = state.viewBoss && ["asc", "desc", "submitted", "submitted_asc"].includes(state.order) ? state.order : "";
    state.season = params.get("season") || ""; state.split = params.get("split") || "";
    state.ladderView = params.get("view") === "points" ? "points" : "";           // the Season Ladder: game score or Points
    state.teamMetric = params.get("metric") === "execution" ? "execution" : "speed";
    state.rows = ["teams", "players"].includes(params.get("rows")) ? params.get("rows") : storedRows();
    state.players = ["1", "2", "3", "4"].includes(params.get("players")) ? params.get("players") : "";   // the Party filter
    // the Season Ladder's sorted column (?rank=, so ?rank=stars from older links still works) and ?order=
    state.rank = Object.hasOwn(SEASON_SORTS, params.get("rank") || "") ? params.get("rank") : "score";
    state.rankOrder = board().custom === "season" && ["asc", "desc"].includes(state.order) ? state.order : "";
    state.server = params.get("server") || "";
    state.aniimo = ["aniimo", "egg"].includes(board().custom) ? (params.get("aniimo") || "").slice(0, 40) : "";
    state.aniimoBoss = board().custom === "aniimo" ? (params.get("boss") || "") : "";
    state.aniimoSort = board().custom === "aniimo" && ["damage", "points"].includes(params.get("rank")) ? params.get("rank") : "";
    state.unlinked = params.get("unlinked") === "1"; els.unlinked.checked = state.unlinked;
    state.simAll = state.mode === "sim" && ["trial", "style", "party", "buff", "player", "sort", "best", "hidden", "offset"].some((name) => params.has(name));
    if (state.mode === "sim" && !params.has("trial")) state.simSeason = params.get("cycle") || "";
    for (const name of ["cycle", "boss", "level", "difficulty", "trial", "style", "party", "buff", "player"]) {
      const field = els.filters.elements[name];
      if (field && params.get(name)) field.dataset.pending = params.get(name);
      if (field && field.tagName === "INPUT") field.value = params.get(name) || "";
    }
    els.filters.elements.cleared.checked = params.get("cleared") === "1";
    els.filters.elements.best.checked = params.get("best") === "0";
    els.filters.elements.hidden.checked = params.get("hidden") === "1";
  }
  function query() {
    const params = new URLSearchParams({ mode: state.mode, kind: state.kind });
    if (state.server) params.set("server", state.server);              // every board: one game server, or all
    if (state.unlinked) params.set("unlinked", "1");                   // every board: everyone's records, not only linked players
    if (board().custom === "boss") {
      if (state.range) params.set("range", state.range);
      else if (state.week) params.set("week", state.week);
      if (state.range && state.pair && !state.viewBoss.endsWith("-2")) params.set("bosses", "2");      // the center's list (kindPick)
      if (state.rows === "players") params.set("rows", "players");      // Teams is the default
      if (state.players) params.set("players", state.players);         // the Party filter: hides rows, places stay
      if (state.viewBoss) {
        params.set("boss", state.viewBoss);
        params.set("ladder", state.viewLadder);
        if (state.viewOrder) params.set("order", state.viewOrder);
        if (state.offset) params.set("offset", String(state.offset));
      } else if (state.viewLadder !== "score") params.set("ladder", state.viewLadder);
      return params;
    }
    if (board().custom === "week") {
      if (state.week) params.set("week", state.week);
      return params;
    }
    if (board().custom === "aniimo") {
      if (state.aniimo) params.set("aniimo", state.aniimo);
      if (state.range) params.set("range", state.range);
      else if (state.week) params.set("week", state.week);
      if (state.side) params.set("side", state.side);
      if (state.aniimoBoss) params.set("boss", state.aniimoBoss);
      if (state.aniimoSort) params.set("rank", state.aniimoSort);
      if (state.players) params.set("players", state.players);
      if (state.aniimoSort === "points" && state.season) params.set("season", state.season);
      if (state.aniimoSort === "points" && state.split) params.set("split", state.split);
      return params;
    }
    if (board().custom === "egg") {
      if (state.aniimo) params.set("aniimo", state.aniimo);
      for (const name of board().fields) if (els.filters.elements[name].value) params.set(name, els.filters.elements[name].value);
      return params;
    }
    if (board().custom === "teams") {
      if (state.season) params.set("season", state.season);
      if (state.split) params.set("split", state.split);
      if (state.teamMetric === "execution") params.set("metric", "execution");
      return params;
    }
    if (board().custom === "season") {
      if (state.season) params.set("season", state.season);
      if (state.split) params.set("split", state.split);
      if (state.side) params.set("side", state.side);
      if (state.ladderView) params.set("view", state.ladderView);
      if (state.rank !== "score") params.set("rank", state.rank);
      if (state.rankOrder) params.set("order", state.rankOrder);
      return params;
    }
    if (state.sort) params.set("sort", state.sort);
    if (state.order) params.set("order", state.order);
    const fields = board().fields;
    for (const name of ["cycle", "boss", "level", "difficulty", "trial", "style", "party", "buff"]) {
      let value = els.filters.elements[name]?.value;
      if (name === "trial" && state.mode === "sim" && !state.simAll) continue;      // the three trainings side by side
      if (name === "trial") value = String(value || "").split("|").pop();   // "<season>|<stage>|<element>": the API takes the element
      if (value && fields.includes(name)) params.set(name, value);
    }
    const season = fields.includes("trial") ? String(els.filters.elements.trial.value || "").split("|")[0] : "";
    if (season) params.set("cycle", season);                             // Sim: each season its own boards
    const player = els.filters.elements.player.value.trim();
    if (player) params.set("player", player);
    if (fields.includes("cleared") && els.filters.elements.cleared.checked) params.set("cleared", "1");
    if (els.filters.elements.best.checked) params.set("best", "0");
    if (state.status?.canModerate && els.filters.elements.hidden.checked) params.set("hidden", "1");
    if (state.offset) params.set("offset", String(state.offset));
    return params;
  }
  // Switching game mode, board, week or "View all" is a navigation (state.push: a new history entry, after the page
  // being left saves its scroll position in its own entry); sorting, filters and paging only rewrite the entry.
  // The browser's Back and Forward (popstate below) bring the board back.
  function writeUrl() {
    const url = new URL(window.location.href);
    url.search = query().toString();
    // a run open from the address (openRunFromUrl) stays in it until its viewer closes, so the address can be shared
    for (const [key, value] of Object.entries(state.openRun || {})) if (value) url.searchParams.set(key, value);
    const push = state.push && url.href !== window.location.href;
    state.push = false;
    if (push) {
      window.history.replaceState({ ...(window.history.state || {}), scroll: window.scrollY }, "", window.location.href);
      window.history.pushState(null, "", url);
    } else {
      window.history.replaceState(window.history.state, "", url);
    }
  }

  // ---------------------------------------------------------------- the bar over the boards
  // Every choice is a row of buttons (the owner: no drop-downs in awkward places), each group with a line after it. On a
  // phone the bar keeps the choices of the board itself; server, team size and the rest are behind "Filters".
  const ICONS = Object.freeze({
    trophy: '<path d="M7 4h10v4a5 5 0 0 1-10 0zM7 5H3a4 4 0 0 0 4 5M17 5h4a4 4 0 0 1-4 5M12 13v4M8 20h8M10 17h4"/>',
    star: '<path d="m12 3 2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.8 6.4 20l1.3-6.2L3 9.5l6.300-.7z" fill="currentColor"/>',
    clock: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>',
    team: '<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M2 20c0-4 3-6 6-6s6 2 6 6M14 14c4-1 8 1 8 6"/>',
    left: '<path d="m15 5-7 7 7 7"/>', right: '<path d="m9 5 7 7-7 7"/>',
    calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  });
  function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("class", "lb-ico"); svg.setAttribute("aria-hidden", "true");
    svg.innerHTML = ICONS[name];
    return svg;
  }
  // the buttons of one choice: [value, text or nodes, title, off]. off: it has nothing to show here; the button stays,
  // dimmed, so the bar never moves under the pointer (the owner, 30 Dec)
  function putSeg(box, items, current, pick) {
    keepFocus(box, () => box.replaceChildren(...items.map(([value, content, title, off]) => el("button", { type: "button", "data-value": value,
      "aria-pressed": String(value === current), title, disabled: Boolean(off), onclick: () => { if (value !== current) pick(value); } }, content))));
    return box;
  }
  function seg(label, items, current, pick) {
    return putSeg(el("div", { class: "lb-seg", role: "group", "aria-label": label, "data-seg": label }), items, current, pick);
  }
  function group(label, ...nodes) {
    return el("div", { class: "lb-g" }, label ? el("small", { text: label }) : null, ...nodes);
  }
  // draws `draw` and gives the keyboard focus back to the same button (its group and value)
  function keepFocus(box, draw) {
    const held = box.contains(document.activeElement) ? document.activeElement : null;
    const own = held?.dataset.value ?? null;
    const of = held?.closest("[data-seg]")?.dataset.seg;
    draw();
    if (own === null) return;
    const same = [...box.querySelectorAll("[data-value]")].find((node) => node.dataset.value === own && node.closest("[data-seg]")?.dataset.seg === of);
    same?.focus({ preventScroll: true });
  }
  function drawBar(main, extra = []) {
    keepFocus(els.barMain, () => els.barMain.replaceChildren(...main.filter(Boolean)));
    keepFocus(els.barExtra, () => els.barExtra.replaceChildren(...extra.filter(Boolean)));
    countFilters();
  }
  function drawServers() {
    const servers = state.servers || [];
    els.serverPick.hidden = !servers.length;
    putSeg(els.serverSeg, [["", "All"], ...servers.map((name) => [name, String(name).replace(/^Aniimo-/u, ""), name])],
      servers.includes(state.server) ? state.server : "", (value) => { state.server = value; state.offset = 0; drawServers(); void loadEntries(); });
  }
  // how many filters are set, on the phone's Filters button
  function countFilters() {
    const form = els.filters.hidden ? 0 : ["style", "party", "buff", "player"].filter((name) => els.filters.elements[name]?.value).length
      + ["cleared", "best"].filter((name) => els.filters.elements[name].checked).length;
    const own = [state.server, state.unlinked, !els.partyPick.hidden && state.players, ["aniimo", "season"].includes(board().custom) && state.side, board().custom === "aniimo" && state.aniimoBoss].filter(Boolean).length;
    els.moreCount.textContent = form + own ? String(form + own) : "";
  }
  // The time a board covers: Week, Split, Season or All, then the one shown between two arrows. value: a week's id,
  // "split-<id>", "season-<number>" or "all"; kinds: which of the four this board has.
  const PERIODS = Object.freeze({ week: "Week", split: "Split", season: "Season", all: "All" });
  const periodKind = (value) => (value === "all" ? "all" : /^(split|season)-/u.exec(value)?.[1] || "week");
  function periodLists(seasons, weeks) {
    const now = Date.now() / 1000;
    const ordered = [...(seasons || [])].sort((a, b) => a.start - b.start || a.season - b.season);
    const name = (season) => season.label || `Season ${season.season}`;
    return {
      week: [...(weeks || [])].filter((week) => week.start <= now || week.shown).sort((a, b) => a.start - b.start)
        .map((week) => ({ id: String(week.id), start: week.start, text: weekDays(week), note: weekAgo(week) })),
      split: ordered.flatMap((season) => [...season.splits].sort((a, b) => a.start - b.start)
        .map((split) => ({ id: `split-${split.id}`, start: split.start, end: split.end, text: dotted([name(season), split.label]), note: weekDays(split) }))),
      season: ordered.map((season) => ({ id: `season-${season.season}`, start: Math.min(...season.splits.map((split) => split.start)), end: Math.max(...season.splits.map((split) => split.end)), text: name(season),
        note: weekDays({ start: Math.min(...season.splits.map((split) => split.start)), end: Math.max(...season.splits.map((split) => split.end)) }) })),
      all: [{ id: "all", start: 0, text: "All seasons", note: "" }],
    };
  }
  function periodPick(value, { kinds, seasons, weeks, off = {} }, pick) {
    const lists = periodLists(seasons, weeks);
    const kind = periodKind(value);
    const at = lists[kind].findIndex((item) => item.id === value);
    const here = lists[kind][at];
    // where the visitor is: the shown week, or the newest day so far of the shown split or season
    if (kind !== "all" && here) state.periodAt = here.end ? Math.max(here.start, Math.min(here.end, Date.now() / 1000)) : here.start;
    // another kind of period: the one the visitor is in (from All: where they were, else the newest)
    const into = (next) => (state.periodAt == null ? null : [...lists[next]].reverse().find((item) => item.start <= state.periodAt)) || lists[next].at(-1);
    const step = (by, name, label) => {
      const other = lists[kind][at + by];
      return el("button", { type: "button", class: "lb-step", "data-value": name, "aria-label": label, disabled: !other, onclick: () => pick(other.id) }, icon(name));
    };
    const differ = kind === "week" && here && SERVER_HOURS[state.server] == null && here.start >= SERVER_WEEKS_FROM;
    // the box keeps the width of the longest text any of its periods has, so nothing beside it moves on a switch
    const longest = (field) => kinds.flatMap((id) => lists[id].map((item) => item[field]).map((text) => [].concat(text).join("")).sort((a, b) => b.length - a.length).slice(0, 3));
    const room = [...longest("text").map((text) => el("b", { class: "lb-room", "aria-hidden": "true", text })), ...longest("note").map((text) => el("small", { class: "lb-room", "aria-hidden": "true", text }))];
    return el("div", { class: "lb-g lb-period" },
      kinds.length > 1 ? seg("Period", kinds.map((id) => [id, PERIODS[id], off[id], Boolean(off[id])]), kind, (next) => pick(into(next)?.id || "all")) : null,
      el("div", { class: "lb-stepper", "data-seg": "step" }, step(-1, "left", "Earlier"),
        el("span", { class: "lb-when-shown", title: differ ? "Each server opens and closes a week at its own time. Pick your server for its days." : null }, icon("calendar"),
          el("span", {}, el("b", {}, here?.text || value), here?.note ? el("small", { text: here.note }) : null, ...room)),
        step(1, "right", "Later")));
  }
  // The ladders as one row of buttons over the boards (it scrolls sideways where it doesn't fit)
  const LADDER_ICONS = Object.freeze({ score: "trophy", stars: "star", clear: "clock", teamDps: "team", dps: "dps", break: "break", heal: "heal" });
  function ladderChips(current, pick, ids = null, extra = []) {
    const mark = (id) => (Object.hasOwn(ICONS, LADDER_ICONS[id]) ? icon(LADDER_ICONS[id]) : el("img", { class: "lb-role", src: contentUrl(`assets/game-icons/${LADDER_ICONS[id]}.png`), alt: "" }));
    const row = el("div", { class: "lb-lads", role: "group", "aria-label": "Rank by", "data-seg": "ladder" }, ...LADDERS.filter((item) => !ids || ids.includes(item.id)).map((item) =>
      el("button", { type: "button", class: item.id === "dps" ? "lb-lad is-first-own" : "lb-lad", "data-value": item.id, "aria-pressed": String(item.id === current), title: item.label,
        onclick: () => pick(item.id) }, mark(item.id), el("span", { text: item.chip || item.short || item.label }))), ...extra);
    const more = () => { row.classList.toggle("has-more", row.scrollWidth - row.clientWidth - row.scrollLeft > 4); };
    row.addEventListener("scroll", more, { passive: true });
    window.requestAnimationFrame(() => {
      const on = row.querySelector("[aria-pressed='true']");
      if (on && on.offsetLeft + on.offsetWidth > row.clientWidth) row.scrollLeft = on.offsetLeft - 40;
      more();
    });
    return row;
  }
  // What the marks, the stars and the figures mean, once under the boards: closed until pressed
  function aboutBoards(updated, ...nodes) {
    els.after.replaceChildren(el("details", { class: "lb-about" }, el("summary", {}, el("span", { text: "About these boards" })), el("div", { class: "lb-about-body" }, ...nodes)),
      ...(updated === undefined ? [] : [updatedLine(updated)]));
  }

  // Egg Heist's bar: the season, and a match's difficulty; the pickers behind them stay the form's own (query, writeUrl)
  // The season has "All" at the far right ("all" in the address) and starts on the newest one (newestSeason).
  function formSeg(label, name, all) {
    const field = els.filters.elements[name];
    const current = field.dataset.pending ?? field.value;
    const options = [...field.options].filter((option) => option.value);
    if (!options.length) return null;
    return group(label, seg(label, name === "cycle" ? options.map((option) => [option.value, option.value === ALL ? all : option.value]) : [["", all], ...options.map((option) => [option.value, option.text])], current, (value) => {
      delete field.dataset.pending; field.value = value; state.offset = 0; renderControls(); void loadEntries();
    }));
  }
  const ALL = "all";
  // no season in the address, or one without records: the newest season the mode has records from
  function newestSeason() {
    const field = els.filters.elements.cycle;
    const seasons = [...field.options].map((option) => option.value).filter((value) => value && value !== ALL);
    if (!field.value && seasons.length) field.value = seasons.sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1);
  }
  // Back and Forward inside Egg Heist: the season and difficulty of the address, whose lists are filled already
  function eggFromUrl() {
    for (const name of ["cycle", "difficulty"]) {
      const field = els.filters.elements[name];
      const wanted = field.dataset.pending || "";
      field.value = [...field.options].some((option) => option.value === wanted) ? wanted : "";
      delete field.dataset.pending;
    }
    newestSeason();
  }
  // what the page asks the API: the address's own choices, without "all" (the API's way to say it is no season)
  function apiQuery() {
    const params = query();
    if (params.get("cycle") === ALL) params.delete("cycle");
    return params;
  }
  function eggBar() {
    drawBar([formSeg("Season", "cycle", "All"), board().fields.includes("difficulty") ? formSeg("Difficulty", "difficulty", "Any") : null]);
    els.after.replaceChildren();
  }
  // Holo-Battle Sim's bar: the season, its stage (when it has more than one) and the difficulty
  function simBar() {
    const seasons = state.facets?.mode === "sim" ? state.facets.simRules?.seasons : null;
    if (!seasons?.length) return;
    const f = els.filters.elements;
    const [seasonId, stageId, element] = f.trial.value.split("|");
    const season = seasons.find((item) => String(item.season) === seasonId);
    if (!season) return;
    const go = (nextSeason, stage, difficulty) => {
      const one = nextSeason.elements.includes(element) ? element : nextSeason.elements[0];
      f.trial.value = `${nextSeason.season}|${stage.id}|${one}`;
      if (difficulty) f.difficulty.value = difficulty;
      state.simSeason = String(nextSeason.season); state.offset = 0;
      fillSimPickers();
      renderControls();
      void loadEntries();
    };
    const stage = season.stages.find((item) => item.id === stageId) || season.stages[0];
    // every difficulty any season has, the ones this stage lacks dimmed; a season's stages stand at the bar's end
    const every = [...new Set(seasons.flatMap((item) => item.stages.flatMap((one) => one.difficulties)))];
    drawBar([group("Season", seg("Season", seasons.map((item) => [String(item.season), item.label || `Season ${item.season}`]), seasonId, (value) => { const next = seasons.find((item) => String(item.season) === value); go(next, next.stages[0]); })),
      group("Difficulty", seg("Difficulty", every.map((name) => [name, name, null, !stage.difficulties.includes(name)]), f.difficulty.value, (value) => go(season, stage, value))),
      season.stages.length > 1 ? el("div", { class: "lb-g lb-bar-last" }, seg("Stage", season.stages.map((item) => [item.id, item.label]), stage.id, (value) => go(season, season.stages.find((item) => item.id === value)))) : null]);
    els.after.replaceChildren();
    const trial = (one) => { state.push = true; state.simAll = true; state.offset = 0; f.trial.value = `${season.season}|${stage.id}|${one}`; renderControls(); void loadEntries(); };
    if (state.simAll) els.interlink.replaceChildren(el("div", { class: "lb-crumbs" },
      el("button", { type: "button", class: "lb-btn lb-back", onclick: () => { state.push = true; state.simAll = false; state.offset = 0; state.sort = ""; state.order = ""; clearForm(); renderControls(); void loadEntries(); } }, icon("left"), el("span", { text: "All trials" })),
      seg("Trial", season.elements.map((one) => [one, one]), element, trial)));
  }
  function clearForm() {
    const f = els.filters.elements;
    for (const name of ["style", "party", "buff", "player"]) { f[name].value = ""; delete f[name].dataset.pending; pickers.get(f[name])?.refresh(); }
    for (const name of ["cleared", "best", "hidden"]) f[name].checked = false;
  }
  // The season's trainings side by side, as the Interlink's three bosses: each with its boss, the best five and the way
  // to all of them (the whole table with its filters).
  async function loadSim(requestId) {
    writeUrl();
    els.tableWrap.hidden = true;
    const seasons = state.facets?.simRules?.seasons || [];
    const f = els.filters.elements;
    const [seasonId, stageId] = f.trial.value.split("|");
    const season = seasons.find((item) => String(item.season) === seasonId);
    const stage = simStageOf(seasonId, stageId);
    if (!season || !stage) { els.summary.textContent = "The leaderboard could not be loaded."; return; }
    const difficulty = f.difficulty.value;
    const ask = (element) => {
      const params = new URLSearchParams({ mode: "sim", kind: "sim_run", trial: element, difficulty, cycle: seasonId, limit: String(BOARD_ROWS) });
      if (state.server) params.set("server", state.server);
      if (state.unlinked) params.set("unlinked", "1");
      return apiFetch(`/leaderboard/entries?${params}`).then((response) => (response.ok ? response.json() : null));
    };
    const [results] = await Promise.all([Promise.all(season.elements.map(ask)), loadSimArt()]);
    if (requestId !== state.requestId) return;
    els.summary.textContent = "";
    if (!season.elements.includes(state.simShown)) state.simShown = season.elements[0];
    const boards = season.elements.map((element, index) => {
      const result = results[index];
      const art = (simArt.trials[seasonId]?.[element] || []).find((row) => row.difficulty === difficulty) || null;
      const count = result?.total || 0;
      const picture = art?.poster ? el("img", { src: simArtUrl("boss", art.poster), alt: "", decoding: "async" }) : null;
      picture?.addEventListener("error", () => picture.remove(), { once: true });
      const plural = count === 1 ? "" : "s";
      return el("article", { class: "lb-boss is-sim", "data-element": element, "data-shown": String(element === state.simShown) },
        el("div", { class: "lb-stage" }, art?.backdrop ? el("img", { class: "lb-backdrop", src: simArtUrl("backdrop", art.backdrop), alt: "", decoding: "async" }) : null, el("span", { class: "lb-ghost", "aria-hidden": "true", "data-i18n-skip": "", text: element }), picture ? el("span", { class: "lb-pic is-poster", "aria-hidden": "true" }, picture) : null,
          el("div", { class: "lb-stage-text" }, el("small", { class: "lb-slot", text: stage.label }), el("h2", { text: stage.name.replace("{element}", element) }), art?.level ? el("small", { class: "lb-lv", text: `Lv ${art.level}` }) : null),
          el("span", { class: "lb-cap", text: countText(count, "player", "players") })),
        count ? el("ol", { class: "lb-rows" }, result.entries.map(simRow)) : el("p", { class: "lb-empty", text: "No records match these filters yet." }),
        count ? el("button", { type: "button", class: "lb-more", text: `View all ${number(count)} player${plural} →`, onclick: () => { state.push = true; state.simAll = true; state.offset = 0; f.trial.value = `${season.season}|${stage.id}|${element}`; renderControls(); void loadEntries(); } }) : null);
    });
    const tabs = el("div", { class: "lb-slot-switch", role: "tablist", "aria-label": "Trial" }, season.elements.map((element) => el("button", { type: "button", role: "tab", "data-element": element, "aria-selected": String(element === state.simShown),
      onclick: () => {
        state.simShown = element;
        for (const node of els.interlink.querySelectorAll(".lb-boss")) node.dataset.shown = String(node.dataset.element === element);
        for (const node of tabs.children) node.setAttribute("aria-selected", String(node.dataset.element === element));
      } }, el("span", { text: element }))));
    els.interlink.replaceChildren(tabs, el("div", { class: "lb-bosses" }, boards));
    aboutBoards(undefined, el("p", { class: "lb-note", text: "Each player's fastest Victory. View all has the whole team, gizmos and splits of every run." }));
  }
  // the player's picture and name, then their team: the MVP big, the others small beside it (the owner, 30 Dec)
  function simRow(entry) {
    const team = simSetupOf(entry).team || [];
    const style = simSetupOf(entry).style;
    const mvp = simMvp(entry) || team[0];
    return el("li", { class: entry.own ? "lb-row lb-solo lb-sim-row is-own" : "lb-row lb-solo lb-sim-row", "data-place": String(entry.rank) },
      entry.hasEvidence ? el("button", { type: "button", class: "lb-open", title: "Open the run", "aria-label": "Open the run",
        onclick: () => { void proofViewer.open(entry.submissionId, null, null, { link: { run: entry.submissionId, ladder: "simClear" } }); } }) : null,
      el("span", { class: "lb-rk", text: String(entry.rank) }), playerPicture(entry),
      el("span", { class: "lb-who" }, plainName(entry)),
      el("span", { class: "lb-sim-team" }, mvp ? simHead(mvp.name, "lb-face is-main", mvp.form) : null,
        el("span", { class: "lb-sim-rest" }, team.filter((member) => member !== mvp).slice(0, 4).map((member) => simHead(member.name, "lb-face", member.form)))),
      el("span", { class: "lb-figs" }, el("b", { class: "lb-val", text: duration(entry.clearTimeS) }), style ? el("span", { class: "lb-row-rest", text: style }) : null));
  }

  // ---------------------------------------------------------------- pictures
  // An Aniimo cut out of its film (the content store's aniimo-art, by the form's id: the one its head icon belongs to);
  // its head icon until then, or when there is no such picture
  function artId(name) {
    const head = simArt.icons[name];
    if (!head) return null;
    simArt.ids ||= new Map(Object.entries(simArt.forms).map(([id, path]) => [path, id]));
    return simArt.ids.get(head) || null;
  }
  const bareName = (name) => String(name || "").replace(/^(Alpha|Omega) /u, "");
  function artPicture(name, size = "large", props = {}) {
    const id = artId(name);
    const head = simArt.icons[name];
    if (!head) return null;
    const picture = el("img", { alt: "", decoding: "async", title: name, ...props, src: contentUrl(id ? `assets/aniimo-art/${size}/${id}.webp` : head) });
    if (id) picture.addEventListener("error", () => { picture.src = contentUrl(head); }, { once: true });
    return picture;
  }
  // A player's picture on the podium, as their profile page shows it to visitors: round, the head of the Aniimo they
  // picked, else of the one they earn the most AniiPoints with (this season's points, asked once), else of the board's
  // Aniimo, else their name's first letter; around it the avatar frame their character wears in the game
  const mostUsed = { asked: null, of: new Map() };
  function askMostUsed() {
    mostUsed.asked ||= apiFetch("/leaderboard/interlink/points").then(async (response) => {
      for (const entry of (response.ok ? await response.json() : {}).standings || []) if (entry.profileId && entry.mains?.length) mostUsed.of.set(entry.profileId, entry.mains[0].name);
    }).catch(() => { mostUsed.asked = null; });
    return mostUsed.asked;
  }
  async function loadPictures(rows) {
    if (rows.slice(0, PODIUM).every((row) => !row.profileId || row.picture || row.mains?.length)) return;
    await askMostUsed();
  }
  function playerPicture(entry, board, className = "lb-avatar") {
    const gameAvatar = /^avatar:(\d+)$/u.exec(entry.picture || "")?.[1];        // one of the game's avatars, picked in place of an Aniimo
    const own = (gameAvatar && `assets/profile/looks/avatar-${gameAvatar}.webp`) || simArt.forms[entry.picture] || simArt.icons[entry.mains?.[0]?.name || mostUsed.of.get(entry.profileId)];
    const letter = el("span", { class: "lb-aniimo-letters", "data-i18n-skip": "", text: [...String(entry.discordName || entry.player || entry.name || "?")][0].toUpperCase() });
    const inside = el("span", { class: "lb-avatar-face" }, letter);
    const show = (head) => {
      const picture = el("img", { alt: "", decoding: "async", src: contentUrl(head) });
      picture.addEventListener("error", () => picture.replaceWith(letter), { once: true });
      inside.replaceChildren(picture);
    };
    if (own || simArt.icons[board]) show(own || simArt.icons[board]);
    // none picked: the board doesn't wait for their most used Aniimo. The circle stays empty until it is known.
    else if (entry.profileId && !entry.mains) {
      letter.hidden = true;
      void Promise.all([askMostUsed(), loadSimArt()]).then(() => {
        const head = simArt.forms[entry.picture] || simArt.icons[mostUsed.of.get(entry.profileId)];
        letter.hidden = false;
        if (head) show(head);
      });
    }
    const holder = el("span", { class: className, "aria-hidden": "true" }, inside);
    if (Number.isInteger(entry.frame)) {
      const frame = el("img", { class: "lb-avatar-frame", alt: "" });
      frame.addEventListener("load", () => { holder.classList.add("has-frame"); holder.append(frame); }, { once: true });
      frame.src = contentUrl(`assets/profile/worn/frame-${entry.frame}.webp`);     // one the site doesn't have yet: none
    }
    return holder;
  }
  // the same picture, small, before a name in a row
  const miniPicture = (entry) => playerPicture(entry, null, "lb-mini");
  // An Aniimo's head as the game's Party screen shows it, cut out and never in a circle or a frame: that is how a
  // player's profile picture looks (the owner, 30 Dec). From the sheet of the Party screen's heads (its first tile of a
  // name is the basic form); a newer Aniimo the sheet doesn't have: its own icon, which is cut out as well.
  function headPicture(name) {
    const at = simArt.heads?.at.get(bareName(name));
    if (at === undefined) return simArt.icons[name] ? el("img", { src: contentUrl(simArt.icons[name]), alt: "", decoding: "async" }) : null;
    const { cols, rows } = simArt.heads;
    const tile = el("span", { class: "lb-head-tile" });
    tile.style.backgroundImage = `url("${contentUrl("assets/party-heads/heads.webp")}")`;
    tile.style.backgroundSize = `${cols * 100}% ${rows * 100}%`;
    tile.style.backgroundPosition = `${((at % cols) / (cols - 1)) * 100}% ${(Math.floor(at / cols) / (rows - 1)) * 100}%`;
    return tile;
  }
  // the small picture of an Aniimo
  function face(name, className = "lb-face") {
    return el("span", { class: className, title: name || null }, headPicture(name) || el("span", { class: "lb-aniimo-letters", text: String(name || "?").slice(0, 2) }));
  }

  // ---------------------------------------------------------------- filters
  function fillSelect(select, options, emptyLabel) {
    const pending = select.dataset.pending ?? select.value;
    select.replaceChildren(el("option", { value: "", text: emptyLabel }));
    for (const option of options) select.append(el("option", { value: option.value, text: option.label }));
    if ([...select.options].some((option) => option.value === pending)) select.value = pending;
    delete select.dataset.pending;
    const picker = pickers.get(select);
    if (picker) { picker.input.placeholder = emptyLabel; picker.refresh(); }
  }
  // The long or growing lists (week or season, boss, trial, rogue buff) get the site's type-to-filter box
  // (/explorer/aniimo-picker.js). The select stays the source of truth: a pick sets it and fires "change", and code
  // that fills or sets one calls its picker's refresh().
  const pickers = new Map();
  function enhanceFilters() {
    for (const name of ["boss", "buff"]) {
      const select = els.filters.elements[name];
      const picker = window.AniilogsPicker?.makeCombobox(select, { placeholder: select.options[0]?.text || "Type to filter", emptyText: "No matches" });
      if (picker) pickers.set(select, picker);
    }
  }
  function renderControls() {
    $("[data-mode-note]").hidden = state.mode !== "eggheist" || Boolean(board().custom);
    $("[data-cycle-label]").textContent = state.mode === "eggheist" ? "Season" : "Week";
    document.querySelectorAll("[data-mode-tab]").forEach((tab) => {
      tab.setAttribute("aria-selected", String(tab.dataset.modeTab === state.mode));
    });
    const pickBoard = (kind) => {
      if (state.kind === kind) return;
      state.push = true;
      state.kind = kind;
      state.sort = "";
      state.order = "";
      state.offset = 0;
      state.viewBoss = "";
      state.expanded.clear();
      els.after.replaceChildren();
      renderControls();
      void loadEntries();
    };
    els.boardTabs.replaceChildren(...BOARDS[state.mode].filter((item) => !item.dev || devBoards()).map((item) => el("button", {
      type: "button", role: "tab", "aria-selected": String(item.kind === state.kind), "data-kind": item.kind, disabled: Boolean(item.soon),
      onclick: () => pickBoard(item.kind),
    }, item.label, item.dev ? el("span", { class: "lb-wip is-dev", text: "DEV" }) : null)));
    els.boardTabs.hidden = BOARDS[state.mode].length < 2;
    const custom = board().custom;
    if (state.kind !== "sim_run" || !state.simAll) simShowcase.hide();
    els.filters.hidden = Boolean(custom) || (state.kind === "sim_run" && !state.simAll);
    els.interlink.hidden = !custom && state.kind !== "sim_run";
    els.tableWrap.hidden = false;
    for (const node of [els.prev, els.next, els.page]) node.hidden = Boolean(custom) || (state.kind === "sim_run" && !state.simAll);
    if (custom !== "boss") showRowsPick();          // Season Ladder and the other modes: no Show switch
    els.partyPick.hidden = custom !== "boss" && custom !== "aniimo";   // the Party filter: Interlink's boss and Aniimo boards
    putSeg(els.partySeg, [["", "Any"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"]], state.players, (value) => { state.players = value; state.offset = 0; void loadEntries(); });
    drawServers();
    if (custom) { countFilters(); return; }
    if (state.mode === "eggheist") eggBar(); else simBar();
    const sorts = board().sorts;
    if (!sorts.includes(state.sort)) { state.sort = sorts[0]; state.order = ""; }
    const clearedLabel = els.filters.querySelector("[data-cleared-label]");
    if (clearedLabel) clearedLabel.textContent = state.kind === "eggheist_match" ? "Extractions only" : "Kills only";
    for (const label of els.filters.querySelectorAll("[data-field]")) {
      label.hidden = !board().fields.includes(label.dataset.field);
    }
    // these are buttons in the bar (simBar, eggBar)
    for (const name of ["cycle", "trial", "difficulty"]) els.filters.querySelector(`[data-field="${name}"]`).hidden = true;
    for (const node of document.querySelectorAll("[data-mod-only]")) node.hidden = !state.status?.canModerate;
    countFilters();
  }
  async function loadFacets() {
    const response = await apiFetch(`/leaderboard/facets?mode=${state.mode}`);
    if (!response.ok) return;
    const facets = await response.json();
    state.facets = facets;
    // the game servers this mode has records from (records from older apps have none and show under "All servers")
    const servers = facets.servers || [];
    state.servers = servers.map((row) => row.value);
    drawServers();
    const f = els.filters.elements;
    const seasonMode = state.mode === "eggheist";
    fillSelect(f.cycle, facets.cycles.map((row) => ({ value: row.value, label: seasonMode ? `Season ${row.value}` : `Cycle ${row.value}` }))
      .concat(seasonMode && facets.cycles.length ? [{ value: ALL, label: "All seasons" }] : []), seasonMode ? "All seasons" : "All weeks");
    if (seasonMode) newestSeason();
    fillSelect(f.boss, facets.bosses.map((row) => ({ value: row.id, label: row.name || row.id })), "All bosses");
    fillSelect(f.level, facets.levels.map((row) => ({ value: row.value, label: `Lv ${row.value}` })), "Any");
    if (f.difficulty) fillSelect(f.difficulty, (facets.difficulties || []).map((row) => ({ value: row.value, label: row.value })), "Any difficulty");
    fillSelect(f.party, facets.partySizes.map((row) => ({ value: row.value, label: row.value === 1 ? "Solo" : `${row.value} players` })), "Any size");
    fillSelect(f.buff, (facets.buffs || []).map((row) => ({ value: row.name, label: `${row.name} (${row.count})` })), "Any buff");
    const styleCounts = new Map((facets.styles || []).map((row) => [row.value, row.count]));
    fillSelect(f.style, (facets.simRules?.styles || []).map((name) => ({ value: name, label: styleCounts.has(name) ? `${name} (${styleCounts.get(name)})` : name })), "Any style");
    fillSimPickers();
  }
  // Holo-Battle Sim: one board per season, stage and difficulty. The Trial picker lists the game's stages from the API's
  // rules, newest season first and grouped (Season 2 · Training: Earth / Lightning / Dark Training; Season 1 · Basic
  // Training: Training of Grass / Water / Fire; Season 1 · Elemental Crucible: Crucible of …), each option's value
  // "<season>|<stage>|<element>"; Difficulty lists that stage's difficulties (the hardest one with runs, unless one was
  // picked).
  function fillSimPickers() {
    const f = els.filters.elements;
    const seasons = state.facets?.simRules?.seasons;
    if (state.mode !== "sim" || !seasons?.length) return;
    const pendingElement = f.trial.dataset.pending;
    const pendingLevel = f.difficulty.dataset.pending;
    const pendingSeason = new URLSearchParams(window.location.search).get("cycle");
    const season = pendingElement && (seasons.find((item) => String(item.season) === pendingSeason && item.elements.includes(pendingElement))
      || seasons.find((item) => item.elements.includes(pendingElement)));
    const stage = season && (season.stages.find((item) => item.difficulties.includes(pendingLevel)) || season.stages[0]);
    const chosen = season ? `${season.season}|${stage.id}|${pendingElement}` : f.trial.value;
    f.trial.replaceChildren(...seasons.flatMap((item) => item.stages.map((stage) => el("optgroup", { label: `${item.label || `Season ${item.season}`} · ${stage.label}` },
      item.elements.map((element) => el("option", { value: `${item.season}|${stage.id}|${element}`,
        text: `${stage.name.replace("{element}", element)}${stage.alias ? ` (${stage.alias.replace("{element}", element)})` : ""}` }))))));
    f.trial.value = [...f.trial.options].some((option) => option.value === chosen) ? chosen : f.trial.options[0].value;
    delete f.trial.dataset.pending;
    if (!pendingElement && state.simSeason && !state.simAll) {
      const own = [...f.trial.options].find((option) => option.value.startsWith(`${state.simSeason}|`));
      if (own && !f.trial.value.startsWith(`${state.simSeason}|`)) f.trial.value = own.value;
    }
    const [seasonId, stageId, element] = f.trial.value.split("|");
    const levels = simStageOf(seasonId, stageId).difficulties;
    const withRuns = (state.facets.trials || []).filter((row) => String(row.season) === seasonId && row.trial === element && levels.includes(row.difficulty))
      .map((row) => row.difficulty);
    const level = pendingLevel ?? f.difficulty.value;
    f.difficulty.replaceChildren(...levels.map((name) => el("option", { value: name, text: name })));
    f.difficulty.value = levels.includes(level) ? level : [...levels].reverse().find((name) => withRuns.includes(name)) || levels.at(-1);
    delete f.difficulty.dataset.pending;
  }
  function simStageOf(seasonId, stageId) {
    return state.facets?.simRules?.seasons?.find((item) => String(item.season) === seasonId)?.stages.find((item) => item.id === stageId) || null;
  }
  // the board's name for the summary: "Earth Training - Trial"
  function simBoardName() {
    const f = els.filters.elements;
    const [seasonId, stageId, element] = String(f.trial.value || "").split("|");
    const stage = simStageOf(seasonId, stageId);
    return stage && element ? `${stage.name.replace("{element}", element)}${f.difficulty.value ? ` - ${f.difficulty.value}` : ""}` : "";
  }

  // ---------------------------------------------------------------- Holo-Battle Sim: banner, podium, cells
  // The owner, 2 Dec. The art comes from the game's files, exported on a developer's PC and stored by the API
  // (/api/sim-art/..., src/index.js): each difficulty's boss poster and backdrop (index/trial-art: the game's own table of
  // difficulty names, levels and posters), and each Aniimo's card portrait (index/cards) for the top three's MVPs. The
  // team column uses the Aniilog's head icons (/api/aniimo/icons: by name, and each form's by its Aniilog id). Anything
  // missing just isn't drawn.
  const simArt = { loaded: null, cards: {}, trials: {}, icons: {}, forms: {}, heads: null };
  const simArtUrl = (kind, name) => `${API_URL}/sim-art/${kind}/${encodeURIComponent(name)}.webp`;
  const SIM_FORM = /^\d{5,9}$/u;
  async function loadSimArt() {
    if (!simArt.loaded) {
      const grab = async (url) => { try { const r = await fetch(url); return r.ok ? r.json() : null; } catch { return null; } };
      simArt.loaded = Promise.all([grab(`${API_URL}/sim-art/index/cards.json`), grab(`${API_URL}/sim-art/index/trial-art.json`), grab(`${API_URL}/aniimo/icons`), grab(contentUrl("data/party_heads.json"))])
        .then(([cards, trials, icons, heads]) => {
          if (heads?.names) simArt.heads = { cols: heads.cols, rows: Math.ceil((heads.names.length + 1) / heads.cols), at: new Map(heads.names.map((name, index) => [name, index]).reverse()) };
          simArt.cards = cards || {}; simArt.trials = trials || {}; simArt.icons = icons?.icons || {}; simArt.forms = icons?.forms || {};
        });
    }
    return simArt.loaded;
  }
  // A run's setup, its team made whole from its Training Details party (aLogs 0.1.39+) when a Victory card wasn't read
  // (5 Dec: an MVP card another Aniimo's art fitted as well, left out): the party's fighters missing from the team are
  // added, marked fromParty. Card 0 is the MVP card, and a card that's read is marked MVP when it's card 0; so a team
  // with no MVP whose one missing Aniimo is found is missing its MVP. What the run stored isn't changed.
  const simSetups = new WeakMap();
  function simFilled(setup) {
    const team = Array.isArray(setup.team) ? setup.team : [];
    const party = (setup.prep?.party || []).filter((member) => member?.name && !member.swap);
    const left = team.map((member) => member.name);
    const missing = party.filter((member) => { const at = left.indexOf(member.name); if (at < 0) return true; left.splice(at, 1); return false; });
    if (!missing.length || team.length + missing.length > 4) return setup;
    const mvp = missing.length === 1 && !team.some((member) => member.mvp);
    // its form, when staff read it off the Victory picture (the API's formsRead)
    const read = [...(setup.formsRead || [])];
    const formOf = (name) => { const at = read.findIndex((item) => item.name === name); return at < 0 ? null : read.splice(at, 1)[0].form; };
    const added = missing.map((member) => {
      const form = formOf(member.name);
      return { name: member.name, fromParty: true, ...(form ? { form } : {}), ...(mvp ? { mvp: true } : {}) };
    });
    return { ...setup, team: mvp ? [...added, ...team] : [...team, ...added] };
  }
  const simSetupOf = (e) => {
    const setup = e.extra?.setup;
    if (!setup || typeof setup !== "object") return {};
    if (!simSetups.has(setup)) simSetups.set(setup, simFilled(setup));
    return simSetups.get(setup);
  };
  const simMvp = (e) => (simSetupOf(e).team || []).find((t) => t.mvp) || null;
  // the Training Details screen's party (aLogs 0.1.39+): the one that didn't fight is the swap-in
  const simSwap = (e) => (simSetupOf(e).prep?.party || []).find((t) => t.swap) || null;
  // form: the key of the Victory card's art (aLogs 0.1.39 B8+), the form the Aniimo was in: its own Sim head icon; when
  // that isn't stored (a new Aniimo before anyone exports the Sim art), the form's own Aniilog icon (a card key is the
  // game's prototype id: 10673 is the Aniilog's 1067300, 1067301 is itself); then the species' (base form) head
  const simFormIcon = (form) => { const key = String(form); return simArt.forms[key.length === 5 ? `${key}00` : key] || null; };
  const simHead = (name, className = "sim-head", form = null) => {
    const box = el("span", { class: className, title: name || null });
    const base = () => (headPicture(name) || el("span", { class: "lb-aniimo-letters", text: String(name || "?").slice(0, 2) }));
    if (SIM_FORM.test(String(form || ""))) {
      const img = el("img", { src: simArtUrl("head", form), alt: "", decoding: "async" });
      img.addEventListener("error", () => {
        const own = simFormIcon(form);               // a "PlayerHead" one has a circle drawn in: the bare head instead
        if (!own || own.includes("PlayerHead")) { img.replaceWith(base()); return; }
        const ownImg = el("img", { src: contentUrl(own), alt: "", decoding: "async" });
        ownImg.addEventListener("error", () => ownImg.replaceWith(base()), { once: true });
        img.replaceWith(ownImg);
      }, { once: true });
      box.append(img);
    } else box.append(base());
    return box;
  };
  const simCells = {
    record: null,
    time(e) {
      const best = simCells.record;
      const gap = best && e.clearTimeS > best ? `+${duration(e.clearTimeS - best)}` : "record";
      return [el("b", { class: "sim-time", text: duration(e.clearTimeS) }), el("small", { class: "lb-sub", text: best ? gap : "" }),
        best ? el("span", { class: "sim-bar", title: "Against the board's record" }, el("i", { style: "width:" + Math.round(100 * best / Math.max(best, e.clearTimeS)) + "%" })) : null];
    },
    team(e) {
      const setup = simSetupOf(e);
      const team = [...(setup.team || [])].sort((a, b) => (b.mvp ? 1 : 0) - (a.mvp ? 1 : 0));
      const swap = simSwap(e);
      return el("span", { class: "sim-team" },
        ...team.map((t) => {
          const head = simHead(t.name, t.mvp ? "sim-head is-mvp" : "sim-head", t.form);
          head.title = `${t.name}${t.level ? ` · Lv ${t.level}` : ""}${t.mvp ? " · MVP" : ""}${t.fromParty ? " · from the Training Details screen" : ""}`;
          return head;
        }),
        swap ? Object.assign(simHead(swap.name, "sim-head is-swap"), { title: `${swap.name} · the swap-in` })
          : el("span", { class: "sim-head is-empty", title: "The swap-in Aniimo: read from the Training Details screen by newer aLogs" }, "⇄"),
        setup.core ? el("span", { class: "sim-core", title: "Core", text: setup.core }) : null);
    },
    style(e) {
      const style = simSetupOf(e).style;     // the alpha's, never the one picked at the start (prep.style)
      return el("span", { class: `sim-style${style ? ` is-${style.toLowerCase()}` : ""}`, text: style || "—" });
    },
    gizmos(e) {
      const rows = simSetupOf(e).gizmos || [];
      if (!rows.length) return el("span", { class: "lb-sub", text: e.buffs?.length ? `${number(e.buffs.length)} buffs` : "—" });
      return el("span", { class: "sim-gizmos" }, ...rows.map((row) => el("span", {}, row.series, row.count == null ? null : el("b", { text: String(row.count) }))));
    },
    splits(e) {
      const visit = e.extra?.stages?.visits?.[0];
      const levels = visit?.levels || [];
      if (levels.length < 2) return el("span", { class: "lb-sub", text: "—" });
      const spans = levels.map((level, i) => level.t - (i ? levels[i - 1].t : visit.enteredAt));
      const most = Math.max(...spans, 1);
      const fightIn = (i) => (visit.fights || []).some((f) => f.t > (i ? levels[i - 1].t : visit.enteredAt) && f.t <= levels[i].t + 1);
      return el("span", { class: "sim-splits", title: "Time on each level; red: a level with a fight" },
        ...spans.map((span, i) => el("i", { class: fightIn(i) ? "is-fight" : null, style: "height:" + Math.max(3, Math.round(24 * span / most)) + "px",
          title: `Level ${levels[i].n}: ${duration(Math.round(span))}` })));
    },
    // a phone's second line (leaderboard.css shows it below 760px)
    line(e) {
      const setup = simSetupOf(e);
      const best = simCells.record;
      return el("td", { class: "lb-phone-line", text: [setup.style, simMvp(e) ? `MVP ${simMvp(e).name}` : "", best && e.clearTimeS > best ? `+${duration(e.clearTimeS - best)}` : best ? "record" : ""].filter(Boolean).join(" · ") });
    },
  };
  // The banner (the trial, its difficulty's boss over its scenery, the record, median, players and favourite style) and
  // the podium (the top three, each with their MVP's card art) above a Sim board sorted by battle time
  const simShowcase = {
    node: null,
    async prepare(result) {
      await loadSimArt();
      const ranked = !result.order || result.order === "asc";
      simCells.record = result.sort === "clear_time_s" && ranked && result.offset === 0 && result.entries.length ? result.entries[0].clearTimeS
        : (result.entries.length ? Math.min(...result.entries.map((e) => e.clearTimeS).filter(Number.isFinite)) : null);
    },
    hide() { if (this.node) this.node.hidden = true; },
    render(result) {
      if (!this.node) { this.node = el("div", { class: "sim-showcase" }); els.tableWrap.before(this.node); }
      const f = els.filters.elements;
      const [seasonId, stageId, element] = String(f.trial.value || "").split("|");
      const stage = simStageOf(seasonId, stageId);
      const difficulty = f.difficulty.value;
      const entries = result.entries || [];
      if (!element || !entries.length) { this.node.hidden = true; return; }
      const art = (simArt.trials[seasonId]?.[element] || []).find((row) => row.difficulty === difficulty) || null;
      const times = entries.map((e) => e.clearTimeS).filter(Number.isFinite).sort((a, b) => a - b);
      const styles = new Map();
      for (const e of entries) { const s = simSetupOf(e).style; if (s) styles.set(s, (styles.get(s) || 0) + 1); }
      const favourite = [...styles].sort((a, b) => b[1] - a[1])[0]?.[0] || "—";
      const stat = (value, label) => el("div", { class: "sim-stat" }, el("b", { text: value }), el("span", { text: label }));
      const banner = el("div", { class: `sim-banner is-${element.toLowerCase()}`,
        style: art?.backdrop ? "--sim-bg:url(\"" + simArtUrl("backdrop", art.backdrop) + "\")" : null },
        art?.poster ? el("img", { class: "sim-boss", src: simArtUrl("boss", art.poster), alt: "", decoding: "async" }) : null,
        el("div", { class: "sim-kicker" }, dotted([(state.facets?.simRules?.seasons || []).find((item) => String(item.season) === String(seasonId))?.label || `Season ${seasonId}`, stage?.label, difficulty || "Any difficulty", difficulty && art?.level ? `Lv ${art.level}` : ""])),
        el("div", { class: "sim-title", text: stage ? stage.name.replace("{element}", element) : element }),
        el("div", { class: "sim-stats" }, stat(times.length ? duration(times[0]) : "—", "Record"),
          stat(times.length ? duration(times[(times.length - 1) >> 1]) : "—", "Median clear"),
          stat(number(result.total), result.bestPerPlayer === false ? "Runs" : "Players cleared"), stat(favourite, "Most used style")),
        art?.poster ? el("div", { class: "sim-bossline", text: "Final boss on this difficulty" }) : null);
      const podium = result.sort === "clear_time_s" && (!result.order || result.order === "asc") && result.offset === 0
        ? el("div", { class: "sim-podium" }, ...entries.slice(0, 3).map((e, i) => {
          const mvp = simMvp(e);
          const card = mvp && (SIM_FORM.test(String(mvp.form || "")) ? mvp.form : simArt.cards[mvp.name]);
          const gap = i && simCells.record ? `+${duration(e.clearTimeS - simCells.record)} behind the record` : "The record";
          return el("div", { class: `sim-card is-${["gold", "silver", "bronze"][i]}` },
            card ? el("span", { class: "sim-card-art", style: "background-image:url(\"" + simArtUrl("card", card) + "\")" }) : null,
            el("span", { class: "sim-medal", text: String(e.rank) }),
            el("div", { class: "sim-card-who" }, playerName(e)),
            el("div", { class: "sim-card-time", text: duration(e.clearTimeS) }),
            el("div", { class: "sim-card-gap", text: `${gap} · ${date(e.playedAt || e.submittedAt)}` }),
            simCells.team(e), simCells.style(e),
            mvp ? el("div", { class: "sim-card-mvp", text: `MVP · ${mvp.name}` }) : null);
        }))
        : null;
      this.node.replaceChildren(banner, ...(podium ? [podium] : []));
      this.node.hidden = false;
    },
  };

  // ---------------------------------------------------------------- table
  // A column header: a sort button (▲/▼ and aria-sort while the table is sorted by it) when the column sorts, plain
  // text otherwise, with its (i) explanation if it has one.
  function headCell(label, { sortable = false, active = false, order = "desc", onSort = null, info = null, className = null } = {}) {
    if (!sortable) {
      return info ? el("th", { scope: "col", class: className }, el("span", { class: "lb-th-info" }, el("span", { text: label }), info))
        : el("th", { scope: "col", class: className, text: label });
    }
    return el("th", { scope: "col", class: className, "aria-sort": active ? (order === "asc" ? "ascending" : "descending") : null },
      el("button", { type: "button", class: active ? "lb-sort is-active" : "lb-sort", title: `Sort by ${label}`,
        text: label + (active ? (order === "asc" ? " ▲" : " ▼") : ""), onclick: onSort }), info);
  }
  function renderHead() {
    const columns = COLUMNS[state.kind];
    const headers = [el("th", { scope: "col", text: "#" })];
    for (const column of [{ label: "Player", sort: "player" }, ...columns]) {
      const active = state.sort === column.sort;
      headers.push(headCell(column.label, {
        sortable: Boolean(column.sort) && board().sorts.includes(column.sort), active, order: currentOrder(), className: column.className || null,
        info: column.info ? infoButton(column.info) : null,
        onSort: () => {
          if (active) state.order = currentOrder() === "asc" ? "desc" : "asc";
          else { state.sort = column.sort; state.order = ""; }
          state.offset = 0;
          renderControls();
          void loadEntries();
        },
      }));
    }
    els.head.replaceChildren(el("tr", {}, headers));
  }
  function currentOrder() {
    if (state.order) return state.order;
    return ASCENDING_SORTS.has(state.sort) ? "asc" : "desc";
  }
  function gizmoSeries(setup) {
    return (setup?.gizmos || []).map((row) => (row.count == null ? row.series : `${row.series} ${row.count}`)).join(" · ");
  }
  // a picked gizmo and its rarity, each a text of its own (their names are the game's)
  const gizmoText = (item) => [item.name, ...(item.rarity ? [" (", item.rarity, ")"] : [])];
  // a Holo-Battle Sim run's setup, as aLogs read it from the Victory screen and the gizmo row: text only
  function simSetup(setup) {
    if (!setup) return null;
    const facts = [["Training Style", setup.style], ["Core", setup.core], ["Alpha Transformation", setup.transform],
      ["Coins", setup.coins == null ? null : number(setup.coins)], ["Gizmos", dotted((setup.gizmos || []).map((row) => el("span", {}, row.series, row.count == null ? null : ` ${row.count}`)))]].filter(([, value]) => value?.length);
    const shares = [["damage", "Damage"], ["taken", "Damage taken"], ["healing", "Healing"]]
      .filter(([key]) => setup.mvpShares?.[key] != null).map(([key, label]) => `${label} ${number(setup.mvpShares[key])}%`);
    const picked = (setup.gizmos || []).some((row) => row.picked?.length)
      ? (setup.gizmos || []).filter((row) => row.picked?.length).map((row) => el("li", {}, el("strong", { text: `${row.series}: ` }),
        row.picked.flatMap((item, index) => [index ? ", " : null, ...gizmoText(item)])))
      : (setup.picked || []).map((item) => el("li", {}, dotted([item.series, el("span", {}, gizmoText(item))])));
    return el("div", { class: "lb-setup" },
      el("strong", { text: "Setup" }),
      setup.team?.length ? el("ol", { class: "lb-setup-team" }, setup.team.map((member) => el("li", {},
        el("span", { text: `${member.name}${member.level ? ` Lv ${member.level}` : ""}` }),
        // the run records only the name (read from the result screen): the Aniilog finds the Aniimo by it
        member.name ? window.AniilogsAniimoLink?.create(member.name, member.name) : null,
        member.mvp ? el("span", { class: "lb-mark lb-mvp", text: "MVP" }) : null))) : null,
      shares.length ? el("p", { class: "lb-facts", text: `MVP share: ${shares.join(" · ")}` }) : null,
      facts.length ? el("dl", { class: "lb-setup-facts" }, facts.flatMap(([label, value]) => [el("dt", { text: label }), el("dd", {}, value)])) : null,
      picked.length ? el("details", { class: "lb-setup-picked" }, el("summary", { text: "Picked gizmos" }), el("ul", {}, picked)) : null);
  }
  function detailRow(entry, span) {
    const parts = [];
    if (entry.players?.length) {
      const rows = entry.players.map((player) => el("tr", {},
        el("td", {}, player.ai ? null : miniPicture(player), profileName(player.name || "—", player.profileId, {}, player.ai ? null : player.uid || null), player.ai ? el("span", { class: "lb-ai", text: "AI" }) : null,
          player.lookalike ? el("span", { class: "lb-mark lb-lookalike", title: "This name looks like a claimed player's name. Only the UID tells players apart.", text: "≈" }) : null),
        el("td", { text: player.stat ? `${player.stat}: ${number(player.value)}` : "—" }),
        el("td", { text: number(player.avgDps) }),
        el("td", { text: number(player.breakValue) }),
        el("td", { text: number(player.damageTaken) }),
        el("td", { text: number(player.heal) })));
      parts.push(el("table", { class: "lb-players" },
        el("thead", {}, el("tr", {}, ["Player", "Highlight", "Avg DPS", "BREAK", "Damage taken", "Healing"].map((text) => el("th", { text })))),
        el("tbody", {}, rows)));
    }
    const setup = simSetup(entry.extra?.setup ? simSetupOf(entry) : null);
    if (setup) parts.push(setup);
    const teams = partyPanel({ lineup: entry.extra?.lineup });         // each player's team (the buffs are below)
    if (teams) parts.push(teams);
    if (entry.buffs?.length) {
      parts.push(el("div", { class: "lb-buffs" }, el("strong", { text: "Rogue buffs" }),
        el("ol", {}, entry.buffs.map((buff) => el("li", { text: `${buff.floor ? `F${buff.floor} · ` : ""}${buff.name}${buff.level ? ` Lv ${buff.level}` : ""}` })))));
    }
    const facts = [];
    if (entry.meterDps !== null && entry.meterDps !== undefined) facts.push(`Meter DPS ${number(entry.meterDps)}`);
    if (entry.meterDamage) facts.push(`meter damage ${number(entry.meterDamage)}`);
    if (entry.status === "hidden") facts.push(entry.hiddenReason === "held" ? "held run: counts nowhere, only you see it"
      : entry.extra?.autoHidden === "party" ? "hidden: its Party screen shows another party"
      : entry.extra?.autoHidden === "check" ? "hidden: held for review by the run checks"
      : entry.extra?.autoHidden === "clip" ? "not counted yet: waiting for the clip of its fight, which aLogs sends"
      : `hidden by a moderator${entry.hiddenReason ? `: ${entry.hiddenReason}` : ""}`);
    if (facts.length) parts.push(el("p", { class: "lb-facts", text: facts.join(" · ") }));
    const actions = [];
    if (entry.hasEvidence) {
      actions.push(el("button", { type: "button", class: "secondary-button", text: "View screenshot", onclick: (event) => showEvidence(entry, event.currentTarget) }));
    }
    if (state.status?.canModerate) {
      if (entry.status === "hidden") actions.push(el("button", { type: "button", class: "secondary-button", text: "Unhide", onclick: () => moderate(entry, "visible") }));
      else {
        for (const reason of ["cheated", "invalid"]) {
          actions.push(el("button", { type: "button", class: "secondary-button", text: reason === "cheated" ? "Hide: cheated" : "Hide: invalid", onclick: () => {
            if (window.confirm(`Hide this run as ${reason}? It leaves every board, ladder and profile, with its team's other copies. Staff can show it again.`)) void moderate(entry, "hidden", reason);
          } }));
        }
      }
    }
    if (actions.length) parts.push(el("div", { class: "lb-actions" }, actions));
    if (!parts.length) parts.push(el("p", { class: "lb-facts", text: "No further details were recorded for this entry." }));
    return el("tr", { class: "lb-detail" }, el("td", { colspan: span }, parts));
  }
  // View all's phone layout (leaderboard.css shows it, not the table, from 1200px down): put in, or taken out
  function showStack(node = null) {
    els.tableWrap.querySelector(".lb-stack")?.remove();
    els.tableWrap.classList.toggle("has-stack", Boolean(node));
    if (node) els.tableWrap.append(node);
  }
  function renderRows(entries) {
    showStack();
    const columns = COLUMNS[state.kind];
    const span = columns.length + 2;
    const rows = [];
    for (const entry of entries) {
      const open = state.expanded.has(entry.submissionId);
      const cells = [
        el("td", { class: "lb-rank", text: String(entry.rank) }),
        el("td", { class: entry.unclaimed ? "lb-player is-unclaimed" : "lb-player", title: entry.unclaimed ? unclaimedText(entry) : null }, miniPicture(entry), (entry.own ? ownName : (node) => node)(el("button", {
          type: "button", class: "lb-expand", "aria-expanded": String(open), text: entry.discordName ? null : entry.player || "—",
          title: [entry.discordName ? `Discord name · character ${entry.player}` : "", entry.uid || entry.seenUid ? `UID ${entry.uid || entry.seenUid}` : ""].filter(Boolean).join(" · ") || null,
          onclick: () => {
            if (state.expanded.has(entry.submissionId)) state.expanded.delete(entry.submissionId);
            else state.expanded.add(entry.submissionId);
            renderRows(entries);
          },
        }, entry.discordName ? shownName(entry.discordName, "discord") : null)), ...nameMarks(entry),
        entry.hasEvidence ? proofButton(entry.submissionId) : null,
        // a Sim row's place on its board (a row per player): its short link, as Interlink rows have (share.js)
        state.kind === "sim_run" && !els.filters.elements.best.checked ? share?.button({ run: entry.submissionId, ladder: "simClear" }) || null : null,
        entry.profileId ? profileName("View profile", entry.profileId, { class: "lb-character" }) : null),
        ...columns.map((column) => (column.cell ? el("td", { class: column.className || null }, column.cell(entry))
          : el("td", { class: column.className || null, text: column.value(entry) }))),
        state.kind === "sim_run" ? simCells.line(entry) : null,
      ];
      rows.push(el("tr", { class: [entry.own ? "is-own" : "", entry.status === "hidden" ? "is-hidden" : ""].join(" ").trim() || null }, cells));
      if (open) rows.push(detailRow(entry, span));
    }
    if (!rows.length) rows.push(el("tr", {}, el("td", { colspan: span, class: "lb-empty", text: "No records match these filters yet." })));
    els.rows.replaceChildren(...rows);
  }
  // ---------------------------------------------------------------- Interlink weeks and seasons
  // The game's challenge-rating star, drawn for the boards (not the game's art).
  function starIcon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("class", "lb-star"); svg.setAttribute("aria-hidden", "true");
    svg.innerHTML = '<circle cx="12" cy="12" r="11" fill="#f2c230" stroke="#c98e12" stroke-width="1.5"/>'
      + '<path d="M12 5.2l1.95 4.1 4.5.55-3.3 3.1.85 4.45L12 15.2l-4 2.2.85-4.45-3.3-3.1 4.5-.55z" fill="#7a4b00"/>';
    return svg;
  }
  function stars(value) {
    return el("span", { class: "lb-stars" }, starIcon(), el("span", { text: number(value) }));
  }
  // When a week ran, said the way people do: "this week" while it runs, then "last week", "2 weeks ago", ... counted
  // in whole weeks since it ended, so a week that ended stops calling itself "this week" even before the next one is known.
  function weekAgo(week, now = Date.now() / 1000) {
    if (!week) return "this week";
    week = serverWeek(week);
    if (now < week.start) return "upcoming";
    if (now <= week.end) return "this week";
    const weeks = Math.max(1, Math.ceil((now - week.end) / (7 * 86400)));
    return weeks === 1 ? "last week" : `${weeks} weeks ago`;
  }
  // The proof viewer is shared with My runs (/proof-viewer.js, loaded first)
  const proofViewer = window.AniilogsProof;
  const proofButton = (...args) => proofViewer.button(...args);
  const partyPanel = (details) => proofViewer.partyPanel(details);
  const checkBadge = (check) => proofViewer.checkBadge(check);
  // How the game's Challenge Score adds up (bossrush_grade_data in the game files, checked against recorded runs).
  // Explanations behind the (i) next to a column name, in a popover (one shared element per explanation)
  const INFO = Object.freeze({
    defeats: {
      title: "What Total Defeats counts",
      points: [
        "Opponents you beat in battles during the match: the guard and elite Aniimo you actually fight.",
        "Not the regular monsters you sneak past or hit out in the open, and not times you were knocked out.",
        "It's the game's own number from the end screen (the Chinese original says \u201ctotal defeated\u201d).",
      ],
    },
  });
  function infoButton(key) {
    const id = `lbInfo-${key}`;
    if (!document.getElementById(id)) {
      const info = INFO[key];
      document.body.append(el("div", { id, class: "lb-info-pop", popover: "auto" },
        el("strong", { text: info.title }), el("ul", {}, ...info.points.map((text) => el("li", { text })))));
    }
    return el("button", { type: "button", class: "lb-info", popovertarget: id, "aria-label": INFO[key].title, text: "i",
      onclick: (event) => event.stopPropagation() });
  }
  // ---------------------------------------------------------------- Interlink: Per Boss and Season Ladder
  // What a boss board can rank by (the API's ?ladder=). Each is a separate best, with the run behind it as its proof.
  const LADDERS = [
    { id: "score", label: "Score", proof: "score", value: (e) => number(e.score) },
    { id: "stars", label: "Stars", proof: "score", value: (e) => number(e.score) },
    { id: "clear", label: "Fastest clear", short: "Time", chip: "Fastest", proof: "clear", value: (e, boss) => clearText(e, boss) },
    { id: "teamDps", label: "Team DPS", proof: "teamDps", value: (e) => number(e.teamDps) },
    { id: "dps", label: "Avg DPS (one player)", short: "Avg DPS", proof: "dps", value: (e) => number(e.avgDps) },
    { id: "break", label: "BREAK damage (one player)", short: "BREAK", proof: "break", value: (e) => number(e.breakValue) },
    { id: "heal", label: "Healing (one player)", short: "Healing", proof: "heal", value: (e) => number(e.heal) },
  ];
  function ladderOf(id) {
    return LADDERS.find((ladder) => ladder.id === id) || LADDERS[0];
  }
  const BOARD_ROWS = 5;                                   // a boss board's top rows; "View all" pages the rest
  const FULL_ROWS = 25;
  const SLOT_CLASSES = ["is-left", "is-center", "is-right"];
  const SIDES = Object.freeze([["left", "Left"], ["center", "Center"], ["right", "Right"]]);
  // Over several weeks the center is two lists, against one boss and against two in one run (the API's sides "center"
  // and "center-2"), whose scores go more than twice as high: one board with two buttons for which (kindPick; the owner, 28 Dec).
  function kindName(slot, two) {
    return `${slot} - ${two ? "2 bosses" : "1 boss"}`;
  }
  // a side by its id: with its number of bosses where the period lists it both ways
  function sideText(id, sides) {
    const [side, two] = id.split("-");
    const name = SIDES.find(([one]) => one === side)[1];
    return sides.includes(side) && sides.includes(`${side}-2`) ? kindName(name, Boolean(two)) : name;
  }
  // whether a week belongs to a range ("season-2", "split-5"; "": every week)
  function rangeWeeks(range) {
    const [kind, id] = String(range).split("-");
    return (week) => (kind === "season" ? String(week.season) === id : kind === "split" ? String(Math.floor(Number(week.id) / 1000)) === id : true);
  }
  // How a run ended, with its battle clock: "Boss Killed" ("Both Killed" on a two-boss board), "Early Exit" (every
  // star, the leader ended it) or "Timed Out" (a quit run - invalid - is on no board); "Menu proof" when there's no
  // clock. Runs from before outcomes were kept go by their clear time. An "unconfirmed" run - a two-boss center that
  // ended under the clock without every star - shows its time alone: until a live run shows how the two bosses' stars
  // add up, the site can't say if it was a kill.
  function clearText(entry, boss = null) {
    const time = entry.runTimeS ?? entry.clearTimeS;
    if (entry.outcome === "unconfirmed") return duration(time);
    const killed = (entry.fight?.boss || boss)?.second ? "Both Killed" : "Boss Killed";
    const ending = entry.outcome === "ended-early" ? "Early Exit" : entry.outcome === "cleared" ? killed
      : entry.outcome === "time-up" ? "Timed Out" : entry.clearTimeS != null ? killed : time != null ? "Timed Out" : null;
    if (!ending) return "Menu proof";                 // sent from the game's menu (its best), not a result screen
    return time == null ? ending : `${ending}: ${duration(time)}`;
  }
  function shortDate(unix) {
    return new Date(unix * 1000).toLocaleDateString(window.AniipediaI18n?.intlLocale, { month: "short", day: "numeric" });
  }
  // An Interlink week opens and closes at another time on each server: the API's start is the first one's (Asia) and its
  // end the last one's (Americas). In every week since week 3000 Europe is 8 hours and Americas 12 hours after Asia, at
  // both ends (bossrush_cycle_data begDayTime/endDayTime); earlier weeks had other gaps and keep their one window. With a
  // server chosen, its own days; without one, the whole window and a line that says the days differ (weekNav).
  const SERVER_WEEKS_FROM = 1790193600;
  const SERVER_HOURS = Object.freeze({ "Aniimo-Apac": 0, "Aniimo-Europe": 8, "Aniimo-Americas": 12 });
  function serverWeek(week, server = state.server) {
    const hours = SERVER_HOURS[server];
    if (hours == null || !week || week.start < SERVER_WEEKS_FROM) return week;
    return { ...week, start: week.start + hours * 3600, end: week.end - (12 - hours) * 3600 };
  }
  function weekDays(week) {
    const own = serverWeek(week);
    const [start, end] = [own.start, own.end].map((unix) => new Date(unix * 1000));
    // within a month the month once, as the language says it ("Dec 23 – 28", "23.–28. Dez."): it fits the phone's picker
    return start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()
      ? new Intl.DateTimeFormat(window.AniipediaI18n?.intlLocale, { month: "short", day: "numeric" }).formatRange(start, end)
      : `${shortDate(own.start)} – ${shortDate(own.end)}`;
  }
  // A two-boss fight (weeks 4003-4005's center: the second boss comes when the first dies, in the same run) is named by
  // both bosses: "Alpha Blazen + Omega Tucking", on its tab "Blazen + Tucking".
  function bossName(boss) {
    return boss.second ? `${boss.name} + ${boss.second.name}` : boss.name;
  }
  function bossTab(boss) {
    const short = (name) => String(name).replace(/^(Alpha|Omega) /u, "");
    return boss.second ? `${short(boss.name)} + ${short(boss.second.name)}` : short(boss.name);
  }
  // The rules line over a week's boards. Live runs on the two-boss Center (week 4003) confirmed its cap (40) and earned
  // all 40 stars with the second boss still up at the clock's end, so a kill's stars are only said for the other
  // fights; the two-boss fight gets one sentence of its own. slots: rules.slots; bosses: the week's boards.
  function rulesLine(caps, clear, slots, bosses) {
    const pairs = bosses.filter((boss) => boss.second && boss.slotIndex != null);
    const paired = (slot) => pairs.some((boss) => boss.slotIndex === slot);
    const slotName = (slot) => slots[slot] || `boss ${slot + 1}`;
    const parts = [];
    if (caps.length) parts.push({ label: "Max stars ", text: caps.join(" / ") });
    const kills = clear.map((value, slot) => ({ value, slot })).filter(({ slot }) => !paired(slot));
    if (kills.length && !pairs.length) parts.push({ text: `A kill is ${new Set(clear).size === 1 ? clear[0] : clear.join(" / ")} stars` });
    else if (kills.length && new Set(kills.map((kill) => kill.value)).size === 1) {
      parts.push({ text: `A kill is ${kills[0].value} stars on the ${kills.map((kill) => slotName(kill.slot)).join(" and ")}` });
    } else if (kills.length) parts.push({ text: `A kill is ${kills.map((kill) => `${kill.value} stars on the ${slotName(kill.slot)}`).join(", ")}` });
    for (const boss of pairs) {
      parts.push({ pair: true, text: `The ${boss.slot || slotName(boss.slotIndex)} is two bosses in one run: ${boss.name}, then ${boss.second.name}.` });
    }
    return parts;
  }
  function weekRange(week) {
    return `Week of ${weekDays(week)}`;
  }
  // When the newest run on these boards reached AniiLogs
  function agoText(unix) {
    const minutes = Math.max(0, Math.round((Date.now() / 1000 - unix) / 60));
    return minutes < 1 ? "just now" : minutes < 60 ? `${minutes} min ago`
      : minutes < 1440 ? `${Math.round(minutes / 60)} h ago` : `${Math.round(minutes / 1440)} d ago`;
  }
  function updatedLine(unix) {
    if (!unix) return el("p", { class: "lb-updated" }, el("i", { "aria-hidden": "true" }), "No runs sent yet");
    const when = new Date(unix * 1000).toLocaleString(window.AniipediaI18n?.intlLocale, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
    return el("p", { class: "lb-updated", title: "When the newest run on these boards reached AniiLogs" },
      el("i", { "aria-hidden": "true" }), `Updated ${when} (${agoText(unix)})`);
  }
  // A player's own "last updated": when their best run on this board (or their newest best, for totals) reached AniiLogs.
  function playerUpdated(unix, label = "Updated ") {
    if (!unix) return null;
    const at = new Date(unix * 1000);
    return el("time", { class: "lb-when", datetime: at.toISOString(), title: `New best sent ${at.toLocaleString(window.AniipediaI18n?.intlLocale)} (${agoText(unix)})`,
      text: `${label}${at.toLocaleString(window.AniipediaI18n?.intlLocale, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` });
  }
  // the run a row shows on a ladder, and the link to that place: a place over several weeks has none of its own, the row
  // links to its week's board (fightLink)
  function runOf(entry, ladder) {
    const proofId = entry.proofIds?.[ladder.proof] || entry.proofId;
    return { proofId, link: proofId && !entry.fight ? { run: proofId, ladder: ladder.id, player: ONE_PLAYER_COLUMNS.includes(ladder.id) ? entry.player : undefined } : null };
  }
  // How a board row's run ended, with its proof pictures beside it: [Solo / Duo / Trio tag, text, pictures, link]. The
  // link (share.js) is the row's place on this ladder: a one-player ladder's is the player's own row.
  function resultLine(entry, ladder, boss = null) {
    const { proofId, link } = runOf(entry, ladder);
    return [share?.tag(entry.realPlayers) || null, clearText(entry, boss),
      proofButton(proofId, rowCheck(entry, ladder), entry.menuProofId, link ? { link: { ...link, realPlayers: entry.realPlayers } } : {}),
      (link && share?.button(link)) || null];
  }
  // Which boss and week a row over several weeks is from (the API's fight, its week in its own server's days): a link to
  // that boss's board of that week, on the same ladder.
  function fightLink(entry, ladder) {
    if (!entry.fight) return null;
    const { boss, week, cycle } = entry.fight;
    const href = new URLSearchParams({ mode: "interlink", kind: "interlink_boss", week: cycle, boss: boss.id, ladder: ladder.id });
    if (state.server) href.set("server", state.server);
    if (state.unlinked) href.set("unlinked", "1");
    return el("a", { class: "lb-boss-link lb-of-week", title: "Open this boss's board for that week", href: `?${href}` },
      el("span", { text: bossName(boss) }), el("small", { class: "lb-sub", text: `${shortDate(week.start)} – ${shortDate(week.end)}` }));
  }
  const share = window.AniilogsShare;
  // A board row's badge: its run's check, or "invalid" when the row has no proof pictures at all
  function rowCheck(entry, ladder) {
    return Object.keys(entry.proofIds || {}).length ? entry.checks?.[ladder.proof] || entry.checks?.score : "invalid";
  }
  // a table's player cell (View all, Season Ladder): the name line, then the run's check
  function playerName(entry, check = null) {
    return nameLine(entry, checkBadge(check));
  }
  // The center's title over several weeks: a menu of its two lists. The boards hold both, so a choice only swaps them; in
  // View all it opens the other list.
  // the center's two lists, as a pair of buttons beside its title: 1 boss on the left, 2 bosses on the right
  function kindPick(boss) {
    const two = boss.bosses === 2;
    const pick = (event) => {
      const pair = event.currentTarget.dataset.bossCount === "2";
      if (pair === (state.viewBoss ? state.viewBoss.endsWith("-2") : state.pair)) return;      // the choice, not the list still showing
      state.pair = pair;
      if (state.viewBoss) {
        for (const button of event.currentTarget.parentElement.children) button.setAttribute("aria-pressed", String(button === event.currentTarget));
        state.viewBoss = `${boss.id.split("-")[0]}${pair ? "-2" : ""}`; state.offset = 0;
        void loadEntries().then(() => { if (document.activeElement === document.body) focusKind(); });
        return;
      }
      for (const node of els.interlink.querySelectorAll("[data-bosses]")) node.hidden = kindHidden(Number(node.dataset.bosses));
      focusKind();                                               // the same button, on the board now showing
      writeUrl();
      showRowsPick();
    };
    return el("div", { class: "lb-seg lb-kind", role: "group", "aria-label": "Bosses in one run" }, ...[["1", "1 boss"], ["2", "2 bosses"]].map(([count, text]) =>
      el("button", { type: "button", "data-boss-count": count, "aria-pressed": String((count === "2") === two), text, onclick: pick })));
  }
  function focusKind() {
    els.interlink.querySelector(":is(.lb-boss:not([hidden]), .lb-slim) .lb-kind [aria-pressed='true']")?.focus({ preventScroll: true });
  }
  function kindHidden(bosses) {
    return Boolean(bosses) && (bosses === 2) !== state.pair;
  }
  function boardName(boss) {
    return boss.bosses ? kindName(boss.slot, boss.bosses === 2) : bossName(boss);
  }
  // The Aniimo that stand on a board's stage: its boss, both of a two-boss fight, over several weeks the leader's
  const BOSS_ANIIMO = Object.freeze({ Tucking: "Tuckin" });       // two of the game's own texts for one Aniimo
  function stageNames(boss) {
    const shown = boss.entries?.[0]?.fight?.boss || boss;
    return [shown.name, shown.second?.name].filter(Boolean).flatMap((name) => String(name).split(" + ")).map(bareName).map((name) => BOSS_ANIIMO[name] || name);
  }
  function stagePicture(names) {
    const pictures = names.map((name) => artPicture(name)).filter(Boolean);
    return pictures.length ? el("span", { class: pictures.length > 1 ? "lb-pic is-duo" : "lb-pic", "aria-hidden": "true" }, pictures) : null;
  }
  function countText(count, one, many) {
    return `${number(count)} ${count === 1 ? one : many}`;
  }
  // A board's stage: the boss big over its side's colour, its name, the week's effect and mechanic, the stars to earn
  // and how many are on the board. className: the board's own ("lb-stage") or the flat one over View all ("lb-slim").
  function stageHead(boss, className, teams) {
    const names = stageNames(boss);
    const count = teams ? countText(boss.teams, "team", "teams") : countText(boss.total, "player", "players");
    return el("div", { class: `${className} ${SLOT_CLASSES[boss.slotIndex] || ""}` },
      names.slice(0, 2).map((name, index) => el("span", { class: index ? "lb-ghost is-second" : "lb-ghost", "aria-hidden": "true", "data-i18n-skip": "", text: name })), stagePicture(names),
      el("div", { class: "lb-stage-text" },
        boss.bosses || boss.name === boss.slot ? null : el("small", { class: "lb-slot", text: boss.slot || "Boss" }),
        el("h2", {}, boss.bosses ? boss.slot : bossName(boss)),
        weekBuffLine(boss.weekBuffs), boss.bosses ? kindPick(boss) : null),
      el("span", { class: "lb-cap" }, boss.starCap ? [el("span", { title: "Max stars" }, stars(boss.starCap)), " · "] : null, el("span", { text: count })));
  }
  // Under a board's boss: its effect and arena mechanic that week (the API's weekBuffs), each with its icon and, on
  // hover or a tap, the game's full text (buff-info.js), as the Per Aniimo rows show them
  const WEEK_BUFF_NOTES = Object.freeze({ effect: "This boss's effect that week.", mechanic: "This boss's arena mechanic that week." });
  function weekBuffLine(weekBuffs) {
    const buffs = window.AniilogsBuffs;
    const items = ["effect", "mechanic"].filter((kind) => weekBuffs?.[kind]?.name).map((kind) => {
      const buff = weekBuffs[kind];
      const desc = buff.desc || buff.short || "";
      const tag = el("i", { text: kind === "effect" ? "Effect" : "Mechanic" });
      if (!buffs) return el("span", { class: "lb-week-buff", title: `${desc}${desc ? "\n\n" : ""}${WEEK_BUFF_NOTES[kind]}` }, el("span", { text: buff.name }), tag);
      const node = buffs.label(buff.name, { kind, desc, note: WEEK_BUFF_NOTES[kind], className: "lb-week-buff" });
      node.append(tag);
      node.title ||= WEEK_BUFF_NOTES[kind];
      return node;
    });
    return items.length ? el("div", { class: "lb-week-buffs" }, items) : null;
  }
  // A range the site doesn't know (an old link, a wrong one): the board as it opens by itself, as for an unknown week
  function unknownRange(response) {
    if (response.status !== 404 || !state.range) return false;
    state.range = ""; state.viewBoss = ""; state.aniimoBoss = ""; state.offset = 0;
    void loadEntries();
    return true;
  }
  function failed() {
    showStack();
    els.summary.textContent = "The leaderboard could not be loaded.";
    els.interlink.replaceChildren();
    els.tableWrap.hidden = true;
    state.fullTeams = false;
    showRowsPick();
  }

  // Per Boss: the week's three boards, each with its own ladder menu. A row: the place, then one line per player on
  // the left, and on the right the ladder's figure over the stars, how the run ended and the run's icons (rowFigures).
  // Team ladders rank runs: one Interlink run sent by each of its players is one result, its players sharing a row and
  // its place (Teams), or one row each with that place (Players). Avg DPS, BREAK and healing are one player's own.
  const TEAM_LADDERS = ["score", "stars", "clear", "teamDps"];
  // the Teams / Players switch: on team ladders, once the API sends team rows (boss.teams)
  function hasTeams(boss, ladder) {
    return TEAM_LADDERS.includes(ladder.id) && boss.teams !== undefined;
  }
  function teamView(boss, ladder) {
    return hasTeams(boss, ladder) && state.rows === "teams";
  }
  // a board's entries as its team rows: the players of one row are next to each other and share `team`
  function teamsOf(entries) {
    const teams = [];
    for (const entry of entries) {
      if (teams.length && teams[teams.length - 1][0].team === entry.team) teams[teams.length - 1].push(entry);
      else teams.push([entry]);
    }
    return teams;
  }
  // when the first of a team's copies reached AniiLogs ("Submitted")
  function teamUpdated(members) {
    const times = members.map((entry) => entry.updatedAt).filter(Boolean);
    return times.length ? Math.min(...times) : null;
  }
  // Every copy of a team row's run that came with pictures: the lead's is on the row's result line; a player whose
  // pictures are another copy (their own app's) gets that copy's button by their name. A copy is shown once (a
  // teammate credited from someone's copy has that copy's pictures). entry -> proof id, or null
  function copyProofs(members, ladder) {
    const proofOf = (entry) => entry.proofIds?.[ladder.proof] || entry.proofId || null;
    const seen = new Set([proofOf(members[0])].filter(Boolean));
    return new Map(members.map((entry) => {
      const id = proofOf(entry);
      if (!id || seen.has(id)) return [entry, null];
      seen.add(id);
      return [entry, id];
    }));
  }
  function memberProof(entry, proofs, ladder) {
    return proofs.get(entry) ? proofButton(proofs.get(entry), rowCheck(entry, ladder)) : null;
  }
  // A team row's seats, each { kind, seat, entry }: its players ("player"), the players on the run who are ranked with
  // another run ("also", the API's lead.also), the run's players known only by the name read off the screen
  // ("unlinked", lead.unlinked: unranked, sent only in the Teams view without Show unlinked) and the run's bots ("bot",
  // lead.bots, the API's one bot rule). The API sends a seat (1-4, the run's 1P-4P) only when it knows it. In seat order
  // when every line has one; otherwise the players, then the also-players, then the unlinked, then the bots, as the API
  // lists them.
  const seatOf = (value) => ([1, 2, 3, 4].includes(value) ? value : null);
  function teamSeats(members) {
    const lead = members[0];
    const items = [
      ...members.map((entry) => ({ kind: "player", seat: seatOf(entry.seat), entry })),
      ...(Array.isArray(lead?.also) ? lead.also : []).map((entry) => ({ kind: "also", seat: seatOf(entry?.seat), entry })),
      ...(Array.isArray(lead?.unlinked) ? lead.unlinked : []).filter((entry) => entry && typeof entry === "object")
        .map((entry) => ({ kind: "unlinked", seat: seatOf(entry.seat), entry })),
      ...(Array.isArray(lead?.bots) ? lead.bots : []).map((bot) => ({ kind: "bot", seat: seatOf(bot?.seat),
        entry: { name: String((typeof bot === "string" ? bot : bot?.name) || "") } })),
    ];
    if (items.every((item) => item.seat)) items.sort((a, b) => a.seat - b.seat);
    return items;
  }
  // The game's seat mark left of a name on a team row: 1P-4P, or "Ai" for a bot in place of its number (the game's own
  // pictures, from the content store; never in this repository). Until a picture loads, or when it can't, its text in
  // the same spot: "1P" ... "4P", and the "AI" pill for a bot. No seat: the same empty space, so the names line up.
  const SEAT_PICTURES = Object.freeze({ 1: "1p", 2: "2p", 3: "3p", 4: "4p", ai: "ai" });
  function contentUrl(path) {
    const base = String(siteConfig.contentBaseUrl || "").replace(/\/+$/u, "");
    if (!base) return "";
    const url = new URL(`${base}/${path}`, window.location.href);
    if (siteConfig.contentRevision) url.searchParams.set("v", String(siteConfig.contentRevision));
    return url.toString();
  }
  function seatMark(seat, bot = false) {
    const box = el("span", { class: "lb-seat" });
    const label = bot ? "AI" : seat ? `${seat}P` : "";
    if (!label) return box;
    const fallback = () => box.replaceChildren(bot ? botPill() : el("span", { class: "lb-seat-text", text: label }));
    const src = contentUrl(`assets/ui/position/${SEAT_PICTURES[bot ? "ai" : seat]}.png`);
    if (!src) { fallback(); return box; }
    const picture = el("img", { src, alt: label, width: bot ? 93 : 90, height: bot ? 87 : 85, decoding: "async", title: bot ? BOT_TEXT : null });
    picture.addEventListener("error", fallback, { once: true });
    box.append(picture);
    return box;
  }
  // One line per seat (teamSeats), each starting with its mark: a player's name line with their own copy's pictures; an
  // also-player's name in italics with their place, "Name (1st)" (a link when they have a public profile); a bot's
  // name, plain softer text, never a link; an unlinked player's name in the unclaimed style (softer, its reason on
  // hover), never a link, no place, "Unknown player" when the copies didn't agree on the name. Bots, also-players and
  // unlinked players are never claimed and never "you".
  const BOT_TEXT = "A bot the game added to fill the team.";
  const UNKNOWN_PLAYER = "Unknown player";
  // an also-player's place behind the name and in its tooltip: "(2nd)" is English only, so the other languages get a
  // text with the bare number ("(1st)" has its own translation)
  function alsoPlace(rank, english = (window.AniipediaI18n?.locale || "en") === "en") {
    if (english || Number(rank) === 1) return [`(${ordinal(rank)})`, `Ranked ${ordinal(rank)} with another run.`];
    return [`(place ${rank})`, `Ranked in place ${rank} with another run.`];
  }
  function seatLine(item, extra = []) {
    const mark = seatMark(item.seat, item.kind === "bot");
    if (item.kind === "bot") return el("span", { class: "lb-who-name lb-bot", title: BOT_TEXT }, mark, fullTitle(el("span", { class: "lb-name", text: item.entry.name })));
    if (item.kind === "unlinked") {
      return el("span", { class: "lb-who-name is-unclaimed lb-unlinked-line", title: UNCLAIMED_TEXT }, mark, miniPicture(item.entry),
        fullTitle(el("span", { class: "lb-name", text: item.entry.player ? String(item.entry.player) : UNKNOWN_PLAYER })));
    }
    if (item.kind === "also") {
      const other = item.entry;
      const [place, title] = alsoPlace(other.rank);
      const name = other.discordName ? profileName(other.discordName, other.profileId, { class: "lb-name" }, null, other.player)
        : profileName(other.player || "Pathfinder", other.profileId, { class: "lb-name" }, other.seenUid || null);
      return el("span", { class: "lb-who-name lb-also-line", title }, mark, miniPicture(other), fullTitle(name),
        el("span", { class: "lb-also-place", text: place }));
    }
    const line = nameLine(item.entry, ...extra);
    line.prepend(mark);
    return line;
  }
  function botPill() {
    return el("span", { class: "lb-ai", title: BOT_TEXT, text: "AI" });
  }
  // View all's result cell: how the run ended, its one check badge and its proof pictures
  function teamResult(lead, ladder, boss) {
    const [tag, text, proof, link] = resultLine(lead, ladder, boss);
    return [tag, text, checkBadge(rowCheck(lead, ladder)), proof, link];
  }
  // How a run ended, in a word: its time in green for a kill, "Timed Out", "Early Exit: 1:40"; all of it on hover
  function runEnd(entry, boss) {
    const text = clearText(entry, boss);
    const killed = /^(?:Boss|Both) Killed/u.test(text);
    return el("span", { class: killed ? "lb-end is-kill" : "lb-end", title: text,
      text: killed ? duration(entry.runTimeS ?? entry.clearTimeS) : text.startsWith("Timed Out") ? "Timed Out" : text });
  }
  // One of a team's four places on a row: the player's main Aniimo with the name under it (the game's seat mark until
  // the main is known, its Ai mark for a bot). The rest of the team is in the run, which a click on the row opens.
  function seatCell(item) {
    const line = seatLine(item);
    const mark = line.querySelector(".lb-seat");
    mark?.remove();
    const main = item.kind === "bot" ? null : item.entry.main;
    return el("span", { class: "lb-seat4" }, main ? face(main, "lb-face is-main") : el("span", { class: "lb-face is-seat" }, mark), line);
  }
  // A board's row. The whole row opens its run (pictures, Battle Data, every player's party, the link to this place);
  // a name with a public profile stays a link of its own.
  function openRow(entry, ladder) {
    const { proofId, link } = runOf(entry, ladder);
    if (!proofId) return null;
    return el("button", { type: "button", class: "lb-open", title: "Open the run", "aria-label": "Open the run",
      onclick: () => { void proofViewer.open(proofId, rowCheck(entry, ladder), entry.menuProofId, link ? { link: { ...link, realPlayers: entry.realPlayers } } : {}); } });
  }
  function rowFigure(entry, ladder, boss) {
    return el("b", { class: "lb-val" }, ladder.id === "stars" ? stars(entry.stars) : ladder.id === "clear" ? duration(entry.runTimeS ?? entry.clearTimeS) : ladder.value(entry, boss));
  }
  function rowRest(entry, ladder, boss) {
    return el("span", { class: "lb-row-rest" }, share?.tag(entry.realPlayers) || null, ladder.id === "score" ? null : el("span", { title: "Score", text: number(entry.score) }),
      ladder.id === "stars" ? null : stars(entry.stars), ladder.id === "clear" ? null : runEnd(entry, boss), checkBadge(rowCheck(entry, ladder)));
  }
  // A team's four names stand whole on one line (the owner, 1 Jan: never cut, never wrapped). A long one takes room from
  // its neighbours (leaderboard.css); only when all four together are too long do that row's names get smaller.
  const fitter = typeof ResizeObserver === "function" ? new ResizeObserver((changes) => changes.forEach(({ target }) => fitNames(target))) : null;
  function fitted(row) {
    fitter?.observe(row);
    return row;
  }
  function fitNames(row) {
    const width = row.clientWidth;
    if (!width || row.dataset.fitted === String(width)) return;      // not shown, or only its height changed
    row.dataset.fitted = String(width);
    row.style.removeProperty("--fit");
    for (let fit = 0.95; fit >= 0.5 && row.scrollWidth > width; fit -= 0.05) row.style.setProperty("--fit", fit.toFixed(2));
  }
  function teamRow(members, ladder, boss) {
    const lead = members[0];
    return el("li", { class: members.some((entry) => entry.own) ? "lb-row lb-team is-own" : "lb-row lb-team", "data-place": String(lead.rank) },
      openRow(lead, ladder), el("span", { class: "lb-rk", text: String(lead.rank) }), rowFigure(lead, ladder, boss), rowRest(lead, ladder, boss),
      fitted(el("span", { class: "lb-four" }, ...teamSeats(members).map(seatCell))), fightLink(lead, ladder));
  }
  function playerRow(entry, ladder, boss) {
    return el("li", { class: entry.own ? "lb-row lb-solo is-own" : "lb-row lb-solo", "data-place": String(entry.rank) },
      openRow(entry, ladder), el("span", { class: "lb-rk", text: String(entry.rank) }),
      entry.main ? face(entry.main, "lb-face is-main") : el("span", { class: "lb-face is-seat" }, seatMark(seatOf(entry.seat))),
      el("span", { class: "lb-who" }, nameLine(entry), entry.main ? el("small", { text: entry.main }) : null, fightLink(entry, ladder)),
      el("span", { class: "lb-figs" }, rowFigure(entry, ladder, boss), rowRest(entry, ladder, boss)));
  }
  // The page's one Teams / Players switch (beside Server and Show unlinked): it changes every board on the page, or
  // View all's table. The control stays in place while the boards reload, so keyboard focus stays on the pressed button.
  function setRows(value) {
    if (state.rows === value) return;
    state.rows = value;
    storeRows(value);
    showRowsPick();
    state.offset = 0;
    void loadEntries();
  }
  // Always in its place on Per Boss (the owner, 30 Dec: a control that comes and goes moves the bar), and pressable where
  // it changes something: a Per Boss page (or View all) with at least one board on a team ladder
  // (Score, Stars, Fastest clear, Team DPS) that has team rows. Boards mark that with data-teams; View all with
  // state.fullTeams. Only boards on screen count: a phone shows one boss at a time (the Left / Center / Right tabs).
  // Called after every draw of a board, when the boss tab changes and when the page crosses the phone width.
  function showRowsPick() {
    const interlink = board().custom === "boss" && !els.interlink.hidden;
    const shown = [...els.interlink.querySelectorAll(".lb-boss[data-teams]")].some((node) => node.offsetParent !== null);
    const applies = interlink && (state.viewBoss ? Boolean(state.fullTeams) : shown);
    els.rowsPick.hidden = board().custom !== "boss";
    els.rowsPick.title = applies ? "Teams: one row per run, its players together. Players: one row each." : "Here every row is one player: solo runs, or a ladder of each player's own figure.";
    for (const button of els.rowsPick.querySelectorAll("[data-rows-choice]")) {
      button.disabled = !applies;
      button.setAttribute("aria-pressed", String(button.dataset.rowsChoice === (applies ? state.rows : "players")));
    }
  }

  // Over several weeks: what makes some of them differ on this board, said where it decides who leads: the stars there
  // were (the API's starCaps), on the stars ladder.
  function rangeNote(boss, ladder) {
    const text = ladder.id === "stars" && boss.starCaps ? `The earliest of these weeks had at most ${boss.starCaps[0]} stars here, the later ones ${boss.starCaps[1]}.` : "";
    return text ? el("p", { class: "lb-note lb-range-note", text }) : null;
  }
  // Per Boss: a stage per side, the boss big in front, the best five below it and the way to all of them. One ladder
  // for the three (ladderChips).
  function bossBoard(boss, cycleId = state.week) {
    const ladder = ladderOf(state.viewLadder);
    const teams = teamView(boss, ladder);
    const rows = teams ? teamsOf(boss.entries).map((members) => teamRow(members, ladder, boss)) : boss.entries.map((entry) => playerRow(entry, ladder, boss));
    const count = teams ? boss.teams : boss.total;
    // whole phrases, so each language words them its own way (localization.js)
    const plural = count === 1 ? "" : "s";
    const viewAll = teams ? `View all ${number(count)} team${plural} →` : `View all ${number(count)} player${plural} →`;
    return el("article", { class: `lb-boss ${SLOT_CLASSES[boss.slotIndex] || ""}`, "data-board-id": boss.id, "data-week": cycleId,
      "data-bosses": boss.bosses || null, hidden: kindHidden(boss.bosses) ? "" : null,
      "data-shown": String(boss.slotIndex == null || boss.slotIndex === state.slot),
      "data-teams": hasTeams(boss, ladder) && boss.total ? "" : null },      // the page's Show switch applies (nothing to switch on an empty board)
    stageHead(boss, "lb-stage", teams),
    rangeNote(boss, ladder),
    rows.length ? el("ol", { class: "lb-rows" }, rows)
      : el("p", { class: "lb-empty", text: boss.bosses === 2 && !boss.weeks ? "No weeks with two bosses in this period yet."
        : state.players ? "No runs of this party size on this board." : state.range ? "No runs on this ladder yet." : "No runs on this boss yet." }),
    boss.total ? el("button", { type: "button", class: "lb-more", text: viewAll,
      onclick: () => {
        state.push = true;
        if (!state.range) { state.returnWeek = state.week; state.week = cycleId; }     // back from "View all" returns to this page
        state.viewBoss = boss.id; state.viewOrder = ""; state.offset = 0; void loadEntries();
      } }) : null);
  }
  function showSlot() {
    for (const node of els.interlink.querySelectorAll(".lb-boss")) {
      node.dataset.shown = String(!SLOT_CLASSES.some((name) => node.classList.contains(name)) || node.classList.contains(SLOT_CLASSES[state.slot]));
    }
    for (const button of els.interlink.querySelectorAll("[data-slot-index]")) {
      button.setAttribute("aria-selected", String(Number(button.dataset.slotIndex) === state.slot));
    }
    showRowsPick();
  }
  // the one-board width (leaderboard.css: one boss at a time from 900px down): which boards are on screen changes
  window.matchMedia?.("(max-width: 900px)").addEventListener?.("change", () => showRowsPick());
  // The time the boards cover: one week (the default), or the best of a split, a season or every season. A range's name
  // is its option's text, so the page says it the same way everywhere.
  function rangeOptions(seasons) {
    return [...(seasons || [])].sort((a, b) => b.end - a.end).flatMap((season) => [
      ...[...season.splits].reverse().map((split) => [`split-${split.id}`, `${season.label || `Season ${season.season}`} · ${split.label} (${weekDays(split)})`]),
      [`season-${season.season}`, `${season.label || `Season ${season.season}`} · whole season`],
    ]);
  }
  function rangeName(data) {
    return data.range.id === "all" ? "All seasons" : rangeOptions(data.seasons).find(([id]) => id === data.range.id)?.[1] || "";
  }
  // one side of the three bosses, or all of them (Season Ladder, Per Aniimo): the sides the period has (the API's)
  function sideGroup(sides = SIDES.map(([id]) => id), change = null) {
    const [side] = state.side.split("-");
    const go = (value) => { state.side = value; change?.(); void loadEntries(); };
    // the center's weeks with two bosses in one run are a choice of their own
    const items = [...SIDES.map(([id, label]) => [id, label, null, !sides.some((one) => one.split("-")[0] === id)]), ["center-2", "2 bosses", "Center - 2 bosses", !sides.includes("center-2")]];
    return group("Bosses", seg("Bosses", [["", "All"], ...items], items.some(([id, , , off]) => id === state.side && !off) ? state.side : side, go));
  }
  // the bar of Per Boss and of its View all: the time shown. A board opened with View all stays on its side.
  function bossBar(data) {
    const slot = data.bosses[0]?.slotIndex ?? 1;
    drawBar([periodPick(data.range ? data.range.id : data.cycle.id, { kinds: board().custom === "week" ? ["week"] : ["week", "split", "season", "all"], seasons: data.seasons,
      weeks: data.weeks.map((week) => (week.id === data.cycle?.id ? { ...week, shown: true } : week)) }, (value) => {
      const range = periodKind(value) !== "week";
      state.push = true;
      state.range = range ? value : ""; state.week = range ? "" : value; state.offset = 0;
      if (state.viewBoss) {
        const week = data.weeks.find((one) => String(one.id) === value);
        state.viewBoss = range ? SIDES[slot][0] : week?.bosses?.[slot]?.id || "";
        delete state.returnWeek;
      }
      void loadEntries();
    })]);
  }
  // the three boards' pictures: which one a phone shows, or which one View all shows
  function slotSwitch(bosses, current, pick, className = "lb-slot-switch") {
    return el("div", { class: className, role: "tablist", "aria-label": "Boss" }, ...bosses.map((boss) => el("button", {
      type: "button", role: "tab", "data-slot-index": boss.slotIndex, "aria-selected": String(boss.slotIndex === current),
      class: SLOT_CLASSES[boss.slotIndex], onclick: () => pick(boss) },
    artPicture(stageNames(boss)[0], "small", { title: null }), el("span", {}, boss.slot, boss.bosses || boss.name === boss.slot ? null : el("small", { text: bossTab(boss) })))));
  }
  // What the game's own boss screen says about this week and the ones to come (the API's advice): closed until pressed,
  // one week at a time. Its Aniimo pictures load when it is first opened.
  const brief = { open: false, week: "" };
  function weekBrief(data) {
    const weeks = data.weeks.filter((week) => data.advice?.weeks?.[week.id]);
    if (!weeks.length) return null;
    const body = el("div", { class: "lb-brief-body" });
    const list = (label, names) => (names.length ? el("div", { class: "lb-brief-fact" }, el("dt", { text: label }),
      el("dd", {}, names.map((name) => el("span", { class: "lb-brief-tag", text: name })))) : null);
    const buffs = (label, names, kind) => (names.length ? el("p", { class: "lb-brief-buffs" }, el("b", { text: label }),
      names.map((name) => (window.AniilogsBuffs ? window.AniilogsBuffs.label(name, { kind, desc: data.advice.buffs?.[name] || "", className: "lb-week-buff" })
        : el("span", { text: name })))) : null);
    const draw = () => {
      const shown = weeks.find((week) => week.id === brief.week) || weeks.find((week) => week.id === data.cycle.id) || weeks[0];
      const advice = data.advice.weeks[shown.id];
      body.replaceChildren(
        el("div", { class: "lb-brief-weeks", role: "group", "aria-label": "Week" }, weeks.map((week) => el("button", { type: "button",
          "aria-pressed": String(week === shown), text: weekDays(week), onclick: () => { brief.week = week.id; draw(); } }))),
        el("div", { class: "lb-brief-bosses" }, shown.bosses.map((boss, slot) => {
          const tips = advice.bosses[slot];
          return tips ? el("section", { class: SLOT_CLASSES[slot] }, el("div", { class: "lb-slot", text: data.rules?.slots?.[slot] || "Boss" }),
            el("h4", { text: bossName(boss) }),
            el("dl", {}, list("Recommended Elements", tips.elements), list("Tips", tips.tips),
              el("div", { class: "lb-brief-fact" }, el("dt", { text: "Lucky Aniimo" }),
                el("dd", {}, el("span", { class: "lb-brief-lucky" }, aniimoIcon(tips.lucky, simArt.icons?.[tips.lucky], "lb-aniimo-icon is-small"), el("span", { text: tips.lucky })))))) : null;
        })),
        el("p", { class: "lb-note", text: "Defeat the Alpha with its Lucky Aniimo for 10,000 Credits." }),
        buffs(advice.offers.length > 1 ? "Blessings" : "Blessing", advice.offers, "offering"), buffs("Assist", advice.assists, "assist"));
    };
    const box = el("details", { class: "lb-brief" }, el("summary", { text: "This week in the game: tips, Lucky Aniimo and buffs" }), body);
    const fill = () => { draw(); if (!simArt.loaded) void loadSimArt().then(() => { if (box.isConnected) draw(); }); };
    box.addEventListener("toggle", () => { brief.open = box.open; if (box.open && !body.childElementCount) fill(); });
    if (brief.open) { fill(); box.open = true; }
    return box;
  }
  // the marks on the boards' rows, said once beside the week menu
  function marksLegend() {
    return el("p", { class: "lb-marks-legend" }, el("span", {}, claimedBadge(), " claimed player"),
      el("span", {}, seatMark(null, true), " a bot"),
      el("span", {}, el("span", { class: "lb-legend-also", text: "Name (1st)" }), " ranked with another run"),
      el("span", {}, checkBadge("verified"), " verified run"));
  }
  function renderPerBoss(data) {
    const range = data.range;
    // a picture per side: the center's two lists share theirs
    const slotted = data.bosses.filter((boss, index) => boss.slotIndex != null && data.bosses.findIndex((one) => one.slotIndex === boss.slotIndex) === index);
    const rules = rulesLine(data.rules?.starCaps || [], data.rules?.clearStars || [], data.rules?.slots || [], slotted);
    bossBar(data);
    keepFocus(els.interlink, () => els.interlink.replaceChildren(
      ladderChips(state.viewLadder, (id) => { if (id !== state.viewLadder) { state.viewLadder = id; void loadEntries(); } }),
      slotSwitch(slotted, state.slot, (boss) => { state.slot = boss.slotIndex; showSlot(); }),
      el("div", { class: "lb-bosses" }, data.bosses.map((boss) => bossBoard(boss, range ? range.id : data.cycle.id))),
      ...[range ? null : weekBrief(data)].filter(Boolean)));
    aboutBoards(data.updatedAt, marksLegend(),
      el("p", { class: "lb-rules" },
        ...rules.filter((part) => !part.pair).map((part) => (part.label
          ? el("span", {}, el("b", { text: part.label }), part.text) : el("span", { text: part.text }))),
        el("span", { text: range ? "Each player's best on each side, whichever boss stood there" : "Best run per player per boss" }),
        range ? el("span", { text: "Runs without proof pictures aren't listed" }) : null,
        // a two-boss fight's sentence, on a line of its own
        ...rules.filter((part) => part.pair).map((part) => el("span", { class: "lb-pair-note", text: part.text }))),
      range ? null : el("p", { class: "lb-note", text: "Each server opens and closes a week at its own time. Pick your server for its days." }),
      el("p", { class: "lb-note", text: "Only what the result screens show: score, stars, clear time, team DPS and each player's Avg DPS, BREAK damage and healing." }),
      el("p", { class: "lb-note lb-check-legend" }, checkBadge("verified"), " auto verified: another player's copy of the run or its pictures confirm it · ",
        checkBadge({ by: "staff" }), " verified by staff · ", checkBadge({ by: "claude" }), " checked and corrected by Claude · ",
        checkBadge("pending"), " its check hasn't run yet · ",
        ...(range ? ["no badge: not confirmed by either"] : [checkBadge("invalid"), " sent without proof pictures · no badge: not confirmed by either"])));
    els.tableWrap.hidden = true;
    els.summary.textContent = "";
    showRowsPick();
  }

  // Week Total: each player's best on the week's three bosses and their sum, from the same answer as the boards. A
  // figure opens its run, a header sorts by its column.
  function renderWeek(data) {
    bossBar(data);
    showStack();
    const bosses = data.cycle.bosses.map((boss, slotIndex) => ({ ...boss, slotIndex, slot: data.rules?.slots?.[slotIndex] || "Boss" }));
    const person = (entry) => `${entry.uid || entry.seenUid || ""}|${entry.player}`;
    const runs = new Map(data.bosses.map((boss) => [boss.id, new Map(boss.entries.map((entry) => [person(entry), entry]))]));
    const columns = [...bosses.map((boss) => ({ id: boss.id, boss, value: (entry) => entry.scores?.[boss.id] ?? null })),
      { id: "stars", label: "Stars", value: (entry) => entry.stars }, { id: "total", label: "Total", value: (entry) => entry.total }];
    const sorted = columns.find((column) => column.id === state.weekSort) || columns.at(-1);
    const order = state.weekOrder || "desc";
    els.interlink.replaceChildren();
    els.head.replaceChildren(el("tr", {}, el("th", { scope: "col", text: "#" }), el("th", { scope: "col", text: "Player" }), columns.map((column) => {
      const cell = headCell(column.boss ? column.boss.slot : column.label, { sortable: true, active: column === sorted, order, className: column.boss ? `lb-week-boss ${SLOT_CLASSES[column.boss.slotIndex]}` : "lb-week-sum",
        onSort: () => { state.weekOrder = column === sorted && order === "desc" ? "asc" : ""; state.weekSort = column.id; renderWeek(data); } });
      if (column.boss) cell.prepend(el("span", { class: "lb-week-art" }, artPicture(stageNames(column.boss)[0], "small", { title: null }), el("small", { text: bossTab(column.boss) })));
      return cell;
    })));
    const shown = window.AniilogsTableSort.sortRows(data.week || [], sorted.value, order);
    const score = LADDERS[0];
    els.rows.replaceChildren(...(shown.length ? shown.map((entry) => el("tr", { class: entry.own ? "is-own" : null, "data-place": String(entry.rank) },
      el("td", { class: "lb-rank", text: String(entry.rank) }), el("td", { class: "lb-player" }, playerName(entry)),
      columns.map((column) => {
        if (!column.boss) return el("td", { class: `lb-week-sum${column === sorted ? " is-ranked" : ""}`, "data-col": column.id }, column.id === "stars" ? stars(entry.stars) : number(entry.total));
        const value = column.value(entry);
        const run = runs.get(column.id)?.get(person(entry));
        const { proofId, link } = run ? runOf(run, score) : {};
        const inside = [run?.main ? face(run.main) : null, el("b", { text: number(value) })];
        return el("td", { class: `lb-week-boss ${SLOT_CLASSES[column.boss.slotIndex]}${column === sorted ? " is-ranked" : ""}` }, value == null ? "–" : proofId
          ? el("button", { type: "button", class: "lb-week-run", title: "Open the run", onclick: () => { void proofViewer.open(proofId, rowCheck(run, score), run.menuProofId, link ? { link: { ...link, realPlayers: run.realPlayers } } : {}); } }, inside)
          : el("span", { class: "lb-week-run" }, inside));
      }))) : [el("tr", {}, el("td", { colspan: "7", class: "lb-empty", text: "No runs in this week yet." }))]));
    els.tableWrap.hidden = false;
    els.summary.textContent = countText((data.week || []).length, "player", "players");
    aboutBoards(data.updatedAt, el("p", { class: "lb-note", text: "Each player's best score on each of the week's three bosses, added together." }));
  }

  // "View all": one board, every player, paged, with every figure; a figure's column header ranks the board by it
  // (the API's ?ladder=, clicked again ?order= the other way round). Who sent it and when only show. The columns come
  // in two groups: each player's own figures (Avg DPS, BREAK, healing) beside their name, then the run's shared figures
  // (score, stars, time, team DPS, when it was sent) after a soft divider. Both views use this order, so the columns
  // don't move when Teams / Players is switched.
  const FULL_COLUMNS = [
    { id: "dps", label: "Avg DPS", value: (e) => number(e.avgDps) },
    { id: "break", label: "BREAK", value: (e) => number(e.breakValue) },
    { id: "heal", label: "Healing", value: (e) => number(e.heal) },
    { id: "score", label: "Score", shared: "start", value: (e) => number(e.score) },
    { id: "stars", label: "Stars", shared: true, value: (e) => stars(e.stars) },
    { id: "clear", label: "Time", shared: true, value: (e, boss) => clearText(e, boss) },
    { id: "teamDps", label: "Team DPS", shared: true, value: (e) => number(e.teamDps) },
    { id: "fight", label: "Boss · week", shared: true, value: (e, boss, ladder) => fightLink(e, ladder) || "—" },     // over several weeks only
    { id: "date", label: "Submitted", shared: true, value: (e) => playerUpdated(e.updatedAt, "") || "—" },     // when this best reached the site
  ];
  function renderFull(data) {
    const boss = data.bosses[0];
    const ladder = ladderOf(state.viewLadder);
    const back = () => {
      if (state.returnWeek !== undefined) { if (!state.range) state.week = state.returnWeek; delete state.returnWeek; }
      state.push = true;
      state.viewBoss = ""; state.offset = 0; void loadEntries();
    };
    if (!boss) { back(); return; }
    // the columns stay in place; the ranked one is highlighted, and on phones the figures it isn't ranked by beyond
    // score, stars and time fold away
    const columns = FULL_COLUMNS.filter((column) => column.id !== "fight" || data.range);
    const natural = ladder.id === "clear" ? "asc" : "desc";
    // sorted by Submitted: the rows by when they reached the site (the API's order=submitted / submitted_asc), each
    // keeping its place on the ladder (the # column)
    const submitted = state.viewOrder.startsWith("submitted");
    const order = submitted ? natural : state.viewOrder || natural;
    // what a column header does (and the phone's Sort by): a ladder ranks by it, again the other way round; Submitted
    // lists newest first, again oldest first
    const sortBy = (id, flip = true) => {
      if (id === "date") state.viewOrder = flip && state.viewOrder === "submitted" ? "submitted_asc" : "submitted";
      else if (flip && id === ladder.id && !submitted) state.viewOrder = order === "asc" ? "desc" : "asc";
      else { state.viewLadder = id; state.viewOrder = ""; }
      if (state.viewOrder === (state.viewLadder === "clear" ? "asc" : "desc")) state.viewOrder = "";
      state.offset = 0;
      void loadEntries();
    };
    const ranked = (column) => [column.id === ladder.id ? "is-ranked" : "", fold(column, ladder), column.shared === "start" ? "lb-shared-start" : "", column.shared ? "" : "lb-own-fig"]
      .join(" ").trim() || null;
    const teams = teamView(boss, ladder);
    // the three boards beside "back": the same side of another week, or over several weeks, keeps its place
    const others = data.range ? SIDES.map(([id, slot], slotIndex) => ({ id, slot, slotIndex, bosses: 1, entries: slotIndex === boss.slotIndex ? boss.entries : [] }))
      : data.cycle.bosses.map((one, slotIndex) => ({ ...one, slotIndex, slot: data.rules?.slots?.[slotIndex] || "Boss" }));
    bossBar(data);
    const submittedChip = el("button", { type: "button", class: "lb-lad is-first-own", "data-value": "date", "aria-pressed": String(submitted), onclick: () => sortBy("date") }, icon("calendar"), el("span", { text: "Submitted" }));
    keepFocus(els.interlink, () => els.interlink.replaceChildren(
      el("div", { class: "lb-crumbs" }, el("button", { type: "button", class: "lb-btn lb-back", onclick: back }, icon("left"), el("span", { text: "All three bosses" })),
        slotSwitch(others, boss.slotIndex, (one) => { if (one.slotIndex !== boss.slotIndex) { state.push = true; state.slot = one.slotIndex; state.viewBoss = one.id; state.offset = 0; void loadEntries(); } }, "lb-slot-picks")),
      stageHead(boss, "lb-slim", teams), ...[rangeNote(boss, ladder)].filter(Boolean),
      ladderChips(submitted ? "" : ladder.id, (id) => sortBy(id), null, [submittedChip])));
    aboutBoards(data.updatedAt, marksLegend());
    state.fullTeams = hasTeams(boss, ladder) && Boolean(boss.total);       // the page's Show switch applies
    showRowsPick();
    els.head.replaceChildren(el("tr", {}, el("th", { scope: "col", text: "#" }), el("th", { scope: "col", text: "Player" }),
      columns.map((column) => headCell(column.label, {
        sortable: column.id === "date" || LADDERS.some((item) => item.id === column.id),
        active: column.id === "date" ? submitted : column.id === ladder.id && !submitted,
        order: column.id === "date" ? (state.viewOrder === "submitted_asc" ? "asc" : "desc") : order, className: ranked(column),
        onSort: () => sortBy(column.id),
      }))));
    const playerRow = (entry) => el("tr", { class: entry.own ? "is-own" : null },
      el("td", { class: "lb-rank", text: String(entry.rank) }),
      el("td", { class: "lb-player" }, el("span", { class: "lb-player-main" }, entry.main ? face(entry.main) : null, playerName(entry, rowCheck(entry, ladder)))),
      columns.map((column) => el("td", { class: ranked(column) },
        column.id === "clear" ? el("span", { class: "lb-result" }, ...resultLine(entry, ladder, boss)) : column.value(entry, boss, ladder))));
    // Teams: one block of rows per team row, one row per seat (teamSeats: its players, the players ranked with another
    // run as "Name (1st)", its bots), each with its mark and that player's own Avg DPS, BREAK and healing ("—" for a bot:
    // the API sends no bot figures; an also-player's are this run's, when the API passes them). The place and the run's
    // shared figures are one cell each for the block (rowspan), after the divider, so the faint lines between its
    // players stop at the divider and a stronger line closes the block. Hover and the own-team colour light the block.
    const teamRows = (members) => {
      const lead = members[0];
      const items = teamSeats(members);
      const span = items.length > 1 ? String(items.length) : null;
      const shared = { ...lead, updatedAt: teamUpdated(members) };
      const own = members.some((entry) => entry.own);
      const proofs = copyProofs(members, ladder);
      const block = [];
      const hover = (on) => () => { for (const row of block) row.classList.toggle("is-hover", on); };
      items.forEach((item, index) => {
        const row = el("tr", { class: ["lb-team-row", index ? "" : "lb-team-first", index === items.length - 1 ? "lb-team-last" : "", own ? "is-own" : ""]
          .filter(Boolean).join(" "), onmouseenter: hover(true), onmouseleave: hover(false) },
        index ? null : el("td", { class: "lb-rank", rowspan: span, text: String(lead.rank) }),
        el("td", { class: "lb-player" }, withMain(seatLine(item, item.kind === "player" ? [memberProof(item.entry, proofs, ladder)] : []), item)),
        columns.map((column) => {
          if (!column.shared) return el("td", { class: ranked(column) }, item.kind === "bot" ? "—" : column.value(item.entry, boss));
          if (index) return null;
          return el("td", { class: ranked(column), rowspan: span },
            column.id === "clear" ? el("span", { class: "lb-result" }, ...teamResult(lead, ladder, boss)) : column.value(shared, boss, ladder));
        }));
        block.push(row);
      });
      return block;
    };
    const shown = teams ? teamsOf(boss.entries) : boss.entries;
    els.rows.replaceChildren(...(shown.length ? shown.flatMap((item) => (teams ? teamRows(item) : [playerRow(item)]))
      : [el("tr", {}, el("td", { colspan: String(columns.length + 2), class: "lb-empty", text: "No runs on this ladder yet." }))]));
    showStack(fullStack({ boss, ladder, teams, shown }));
    els.tableWrap.hidden = false;
    // Teams pages by team rows
    const count = teams ? boss.teams : boss.total;
    const first = count ? state.offset + 1 : 0;
    const last = state.offset + shown.length;
    els.page.textContent = count ? `${first}–${last} of ${number(count)}` : "";
    for (const node of [els.prev, els.next, els.page]) node.hidden = count <= FULL_ROWS;
    els.prev.disabled = state.offset <= 0;
    els.next.disabled = last >= count;
    const players = `${number(boss.total)} player${boss.total === 1 ? "" : "s"}`;
    els.summary.replaceChildren(...dotted([boardName(boss), data.range ? rangeName(data) : "", `ranked by ${ladder.label}`, order === natural ? "" : "(reversed)",
      submitted ? (state.viewOrder === "submitted" ? "newest submitted first" : "oldest submitted first") : "",
      teams ? `${number(boss.teams)} team${boss.teams === 1 ? "" : "s"}` : "", players]));
  }
  // a seat's line in View all: the player's main Aniimo in the place of the seat mark, once it is known
  function withMain(line, item) {
    if (item.kind !== "bot" && item.entry.main) line.querySelector(".lb-seat")?.replaceWith(face(item.entry.main));
    return line;
  }
  // View all on a phone (1200px and under, where the regrouped table no longer fits without scrolling): a block per team (or per player
  // in the Players view), no sideways scrolling. Left: the place, then one line per seat (mark, name, claimed check)
  // with that player's Avg DPS, BREAK and healing in three narrow columns, named once above the first block. Right,
  // after the same column line: the run's score and stars on one line, its team DPS, how it ended, when it was submitted,
  // then its icons (the Solo / Duo / Trio tag first, so the outcome never wraps). The ladders' buttons above do what
  // the headers do. A tap on a block opens its run. On a phone (640px) each player's three figures are only there, not in
  // the list (the owner, 1 Jan), but for the one the list is ranked by.
  function fullStack({ boss, ladder, teams, shown }) {
    const figure = (id, entry) => el("span", { class: id === ladder.id ? "lb-stack-num is-ranked" : "lb-stack-num" }, entry ? FULL_COLUMNS.find((column) => column.id === id).value(entry, boss) : "—");
    const line = (name, entry) => el("div", { class: "lb-stack-line" }, name, ...["dps", "break", "heal"].map((id) => figure(id, entry)));
    const run = (lead, updatedAt) => {
      const [tag, text, proof, link] = resultLine(lead, ladder, boss);
      return el("div", { class: "lb-stack-run" },
        el("span", { class: "lb-stack-score" }, el("b", { text: number(lead.score) }), stars(lead.stars)),
        el("span", { class: "lb-stack-teamdps" }, el("small", { text: "Team DPS " }), number(lead.teamDps)),
        el("span", { class: "lb-stack-outcome", text }),
        fightLink(lead, ladder),
        el("span", { class: "lb-stack-when" }, playerUpdated(updatedAt, "") || "—"),
        el("span", { class: "lb-stack-icons" }, tag, checkBadge(rowCheck(lead, ladder)), proof, link));
    };
    const block = (rank, own, lines, lead, updatedAt) => el("li", { class: own ? "lb-stack-team is-own" : "lb-stack-team", "data-place": String(rank) },
      openRow(lead, ladder), el("span", { class: "lb-stack-rank", text: String(rank) }), el("div", { class: "lb-stack-players" }, lines), run(lead, updatedAt));
    const blocks = shown.map((item) => {
      if (!teams) return block(item.rank, item.own, [line(nameLine(item), item)], item, item.updatedAt);
      // a line is only the mark, the name and its check here: a teammate's own copy's pictures are in the table's view
      return block(item[0].rank, item.some((entry) => entry.own), teamSeats(item).map((seat) => line(withMain(seatLine(seat), seat), seat.kind === "bot" ? null : seat.entry)),
      item[0], teamUpdated(item));
    });
    const head = (id, text) => el("span", { class: id === ladder.id ? "is-ranked" : null, text });
    return el("div", { class: ONE_PLAYER_COLUMNS.includes(ladder.id) ? "lb-stack has-figure" : "lb-stack" },
      blocks.length ? el("div", { class: "lb-stack-head", "aria-hidden": "true" }, el("span", { text: "#" }),
        el("div", { class: "lb-stack-line" }, el("span", { text: teams ? "Team" : "Player" }), head("dps", "Avg DPS"), head("break", "Break"), head("heal", "Healing")),
        el("span", { class: "lb-stack-runhead", text: "Run" })) : null,
      blocks.length ? el("ol", { class: "lb-stack-list" }, blocks) : el("p", { class: "lb-empty", text: "No runs on this ladder yet." }));
  }
  const ONE_PLAYER_COLUMNS = ["dps", "break", "heal"];     // a player's own figures: one cell each in a team's rows
  function fold(column, ladder) {
    return column.id !== ladder.id && !["score", "stars", "clear", "fight", "date"].includes(column.id) ? "lb-hide-sm" : "";
  }

  // Season Ladder: each player's best on each boss of each week, added up over a split (stars reset each split) or a season.
  function splitOf(seasons, cycle) {
    const season = seasons.find((item) => item.season === cycle.season);
    return season?.splits.find((split) => split.start <= cycle.start && cycle.start <= split.end)?.id ?? null;
  }
  // The Season Ladder's columns and how a header click sorts them. The whole list comes in one answer, so it's sorted
  // here; the API ranks it (the # column) by combined score, or by total stars when that's the sort (?sort=stars).
  const SEASON_SORTS = Object.freeze({
    player: { label: "Player", natural: "asc", value: (e) => e.discordName || e.player || "" },
    score: { label: "Combined score", natural: "desc", value: (e) => Number(e.total) || 0 },
    stars: { label: "Total stars", natural: "desc", value: (e) => Number(e.stars) || 0 },
    weeks: { label: "Weeks", natural: "desc", value: (e) => Number(e.weeks) || 0, small: true },
    bestWeek: { label: "Best week", natural: "desc", value: (e) => Number(e.bestWeek) || 0, small: true },
  });
  function seasonOrder() {
    return state.rankOrder || SEASON_SORTS[state.rank].natural;
  }
  function renderSeason(data) {
    showStack();
    state.seasonData = data;
    const now = Date.now() / 1000;
    const played = data.weeks.filter((week) => week.start <= now).length;
    drawBar([seasonPeriod(data, ["split", "season", "all"]), ladderViewSwitch()], [sideGroup(data.sides)]);
    els.interlink.replaceChildren();
    aboutBoards(data.updatedAt, el("p", { class: "lb-rules" }, el("span", { text: state.side ? "Only the side you picked: your best run there each week, every week added up."
      : "Each week: your best run on the left, center and right boss, added together; then every week added up." }),
    data.season === "all" ? null : el("span", { text: "Stars reset when a split starts, so the current split shows first." })));
    const most = Math.max(1, ...data.standings.map((entry) => Number(entry.stars) || 0));
    const order = seasonOrder();
    const cellClass = (key) => [state.rank === key ? "is-ranked" : "", SEASON_SORTS[key].small && state.rank !== key ? "lb-hide-sm" : ""]
      .join(" ").trim() || null;
    els.head.replaceChildren(el("tr", {}, el("th", { scope: "col", text: "#" }), Object.entries(SEASON_SORTS).map(([key, column]) => headCell(column.label, {
      sortable: true, active: state.rank === key, order, className: key === "player" ? null : cellClass(key),
      onSort: () => {
        const before = state.rank === "stars";
        if (state.rank === key) state.rankOrder = order === "asc" ? "desc" : "asc";
        else { state.rank = key; state.rankOrder = ""; }
        if (state.rankOrder === SEASON_SORTS[state.rank].natural) state.rankOrder = "";
        // the # column follows stars or score, which the API ranks; any other sort is only a new order of this list
        if ((state.rank === "stars") !== before || !state.seasonData) void loadEntries();
        else { writeUrl(); renderSeason(state.seasonData); }
      },
    }))));
    const shown = window.AniilogsTableSort.sortRows(data.standings, SEASON_SORTS[state.rank].value, order);
    els.rows.replaceChildren(...(shown.length ? shown.map((entry) => {
      const bar = el("i");
      bar.style.width = `${Math.round((Number(entry.stars) || 0) / most * 100)}%`;
      return el("tr", { class: entry.own ? "is-own" : null, "data-place": String(entry.rank) },
        el("td", { class: "lb-rank", text: String(entry.rank) }),
        el("td", { class: state.rank === "player" ? "lb-player is-ranked" : "lb-player" }, playerName(entry), playerUpdated(entry.updatedAt),
          el("span", { class: "lb-bar", "aria-hidden": "true" }, bar)),
        el("td", { class: cellClass("score"), text: number(entry.total) }),
        el("td", { class: cellClass("stars") }, stars(entry.stars)),
        el("td", { class: cellClass("weeks"), text: data.season === "all" ? number(entry.weeks) : `${number(entry.weeks)} / ${number(played)}` }),
        el("td", { class: cellClass("bestWeek"), text: number(entry.bestWeek) }));
    }) : [el("tr", {}, el("td", { colspan: "6", class: "lb-empty", text: "No scores in this split yet." }))]));
    els.tableWrap.hidden = false;
    els.summary.textContent = countText(data.standings.length, "player", "players");
  }

  // the period of a board that adds up a season or a split (data.season, data.split)
  // AniiPoints count within one season: a week and all seasons stay in the bar, dimmed
  const POINTS_OFF = "AniiPoints are counted per split or season.";
  function seasonPeriod(data, kinds, off = {}) {
    const value = data.season === "all" ? "all" : data.split == null ? `season-${data.season}` : `split-${data.split}`;
    return periodPick(value, { kinds, seasons: data.seasons, weeks: state.weekList, off }, (next) => {
      const [kind, id] = next.split("-");
      const season = kind === "split" ? (data.seasons || []).find((item) => item.splits.some((split) => String(split.id) === id))?.season : id;
      state.season = kind === "all" ? "all" : String(season); state.split = kind === "split" ? id : "all";
      void loadEntries();
    });
  }

  async function loadInterlink(requestId) {
    const ask = new URLSearchParams();
    if (state.server) ask.set("server", state.server);
    if (state.unlinked) ask.set("unlinked", "1");
    const get = async (params) => {
      const response = await apiFetch(`/leaderboard/interlink?${params}`);
      return response.ok ? response.json() : null;
    };
    if (board().custom === "season") {
      if (state.ladderView === "points" && state.season === "all") { state.season = ""; state.split = ""; }   // AniiPoints run per season
      if (!state.season) {                                   // nothing picked: the current week's season and split
        const now = await get(new URLSearchParams([...ask, ["limit", "1"]]));
        if (requestId !== state.requestId) return;
        if (!now) { failed(); return; }
        state.season = String(now.cycle.season ?? "");
        // Points run per season (the owner, 2 Dec: splits are a filter); the game score starts on the current split
        state.split = state.ladderView === "points" ? "all" : String(splitOf(now.seasons || [], now.cycle) ?? "all");
      }
      ask.set("season", state.season);
      ask.set("split", state.split || "all");
      if (state.side) ask.set("side", state.side);
      if (state.ladderView === "points") {
        if (state.split === "all" || !state.split) ask.delete("split");
        const response = await apiFetch(`/leaderboard/interlink/points?${ask}`);
        if (requestId !== state.requestId) return;
        if (!response.ok) { failed(); return; }
        const data = await response.json();
        if (requestId !== state.requestId) return;
        writeUrl();
        await loadPictures(data.standings || []);
        if (requestId !== state.requestId) return;
        renderSeasonPoints(data);
        return;
      }
      if (state.rank === "stars") ask.set("sort", "stars");
      const data = await get(ask);
      if (requestId !== state.requestId) return;
      if (!data) { failed(); return; }
      writeUrl();
      renderSeason(data);
      return;
    }
    // the plain page (no week picked): this week's boards - or the coming week's, between weeks - and last week's as long
    // as nobody has a run in it
    const newest = !state.viewBoss && !state.week && !state.range;
    if (state.range && board().custom === "boss") ask.set("range", state.range);
    else if (state.week) ask.set("cycle", state.week);
    if (state.viewBoss) {
      ask.set("boss", state.viewBoss);
      ask.set("ladder", state.viewLadder);
      if (state.viewOrder) ask.set("order", state.viewOrder);
      ask.set("limit", String(FULL_ROWS));
      ask.set("offset", String(state.offset));
    } else if (board().custom === "week") {
      ask.set("ladder", "score");
      ask.set("limit", "100");
    } else {
      ask.set("ladder", state.viewLadder);
      ask.set("limit", String(BOARD_ROWS));
    }
    if (board().custom === "week") state.players = "";
    else if (state.rows === "teams") ask.set("rows", "teams");       // limit and offset count team rows
    if (state.players) ask.set("players", state.players);       // the Party filter: rows hidden, places kept
    const response = await apiFetch(`/leaderboard/interlink?${ask}`);
    if (requestId !== state.requestId || unknownRange(response)) return;
    const data = response.ok ? await response.json() : null;
    if (requestId !== state.requestId) return;
    if (!data) { failed(); return; }
    if (!newest) {
      if (!data.range) state.week = data.cycle.id;
      writeUrl();
      if (board().custom === "week") renderWeek(data);
      else if (state.viewBoss) renderFull(data);
      else renderPerBoss(data);
      return;
    }
    const now = Date.now() / 1000;
    const ordered = [...data.weeks].sort((a, b) => a.start - b.start);
    const top = ordered.find((week) => week.start <= now && now <= week.end) || ordered.find((week) => week.start > now) || data.cycle;
    const prev = ordered[ordered.findIndex((week) => week.id === top.id) - 1] || null;
    const weekData = (id) => (id === data.cycle.id ? data : get(new URLSearchParams([...ask, ["cycle", id]])));
    let shown = await weekData(top.id);
    if (shown && prev && !shown.bosses.some((boss) => boss.total)) shown = await weekData(prev.id) || shown;
    if (requestId !== state.requestId) return;
    if (!shown) { failed(); return; }
    writeUrl();
    if (board().custom === "week") renderWeek(shown); else renderPerBoss(shown);
  }

  // ---------------------------------------------------------------- Points and Parses (WIP)
  // The owner, 2 Dec (src/interlink-rating.js works them out; /guides/?guide=rating explains):
  // on each fight (a week's boss, per team size) your best run gets a Parse (the share of the others' bests you beat)
  // and points (your part and the team's score: 120 at most; the middle fight counts double); players are ranked by their points and show their
  // average Parse. The Season Ladder's Points view, Per Aniimo's Points (each Aniimo its own field), and the developer
  // Teams board (Speed and Execution) all draw from here.
  const PARSE_TIERS = Object.freeze([[100, "gold"], [99, "pink"], [95, "orange"], [75, "purple"], [50, "blue"], [25, "green"], [0, "grey"]]);
  const parseTier = (parse) => (Number.isFinite(parse) ? PARSE_TIERS.find(([floor]) => parse >= floor)[1] : "none");
  const points1 = (value) => (Number(value) || 0).toLocaleString(window.AniipediaI18n?.intlLocale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const parseBadge = (parse, title = null) => el("span", { class: `lb-parse is-${parseTier(parse)}`, title, text: Number.isFinite(parse) ? String(parse) : "–" });
  // Game score or Points, on the Season Ladder
  function ladderViewSwitch() {
    // switching opens each view on its own default: Points the whole season, the game score the current split
    const go = (view) => { if (state.ladderView === view) return; state.push = true; state.ladderView = view; state.split = ""; state.season = ""; void loadEntries(); };
    return group("Rank by", seg("Rank by", [["", [icon("trophy"), el("span", { text: "Game score" })]],
      ["points", [icon("star"), el("span", { text: "AniiPoints" }), el("span", { class: "lb-wip", text: "WIP" })], "AniiPoints and Parses (work in progress)"]], state.ladderView, go));
  }
  // One fight's chip: its Parse, coloured; the boss, week, points and figure on hover; a click opens the run
  function fightChip(fight, figure) {
    // several lines in one title: put into the language here, part by part (translate gives the English back without one)
    const i18n = window.AniipediaI18n;
    const say = (text) => i18n?.translate(text) ?? text;
    const points = (values) => i18n?.format("{points} points · {figure}", values) ?? `${values.points} points · ${values.figure}`;
    const boss = fight.boss?.name || "Boss";
    const title = () => [
      `${say(boss)} · ${fight.week ? weekDays(fight.week) : say(`Week ${fight.cycle}`)}${fight.slot === 1 ? ` ${say("(middle: counts double)")}` : ""}`,
      [fight.main, fight.partySize ? (fight.partySize === 4 ? "team of 4" : fight.partySize === 1 ? "Solo" : `team of ${fight.partySize}`) : ""].filter(Boolean).map(say).join(" · "),
      points({ points: points1(fight.points), figure: figure.map(say).join(" · ") }),
      say(`Parse ${fight.parse}: beat or tied ${fight.parse}% of ${number(Math.max(0, fight.players - 1))} other${fight.players === 2 ? "" : "s"}`),
      say("Click to open the run"),
    ].filter(Boolean).join("\n");
    const chip = el("button", { type: "button", class: `lb-parse is-${parseTier(fight.parse)}${fight.slot === 1 ? " is-middle" : ""}`, "data-i18n-skip": "",
      text: String(fight.parse), onclick: () => { void proofViewer.open(fight.submissionId); } });
    const name = () => {
      chip.title = title();
      chip.setAttribute("aria-label", say(`${boss}: Parse ${fight.parse}, ${points1(fight.points)} points`));
    };
    name();
    if (i18n && i18n.locale !== "en") void i18n.ready?.then(name);      // a language still loading: again once it's there
    return chip;
  }
  // The fights grouped by week (left, middle, right)
  function fightWeeks(fights, figure) {
    const weeks = new Map();
    for (const fight of fights || []) {
      const key = fight.cycle;
      if (!weeks.has(key)) weeks.set(key, []);
      weeks.get(key).push(fight);
    }
    return el("span", { class: "lb-parse-list" }, ...[...weeks.values()].map((list) => el("span", { class: "lb-parse-week" },
      ...list.sort((a, b) => a.slot - b.slot).map((fight) => fightChip(fight, figure(fight))))));
  }
  // The points table: rows { rank, who cell, points, avgParse, played, fights }; figure(fight) is the chip's figure
  function renderPointsRows(data, { who, figure, empty, extra = null }) {
    els.head.replaceChildren(el("tr", {}, ["#", extra?.label ? extra.label : "Player", "AniiPoints ▼", "Avg Parse", "Fights", "Each week (left · middle · right)"]
      .map((text, index) => el("th", { scope: "col", class: index === 5 ? "lb-hide-sm" : null, text }))));
    const rows = (data.standings || []).map((entry) => el("tr", { class: entry.own ? "is-own lb-points-row" : "lb-points-row" },
      el("td", { class: "lb-rank", text: String(entry.rank) }),
      el("td", { class: "lb-player" }, who(entry), entry.provisional ? el("span", { class: "lb-when", text: `Provisional: ${number(entry.provisional)} of ${number(data.trustedRuns)} runs`,
        title: "Too few runs so far to say much about this player" }) : null),
      el("td", { class: "lb-dps is-ranked lb-points" }, el("span", { text: points1(entry.points) })),
      el("td", {}, parseBadge(entry.avgParse, "The average of this player's Parses on the fights they played (the middle fight counts double)")),
      el("td", { text: `${number(entry.played)} of ${number(data.fights)}` }),
      el("td", { class: "lb-hide-sm" }, fightWeeks(entry.fights, figure)),
      phoneLine(`Avg Parse ${entry.avgParse}`, `${number(entry.played)} of ${number(data.fights)} fights`, extra?.line ? extra.line(entry) : "")));
    els.rows.replaceChildren(...(rows.length ? rows : [el("tr", {}, el("td", { colspan: "6", class: "lb-empty", text: empty }))]));
    els.tableWrap.hidden = false;
    return rows.length;
  }
  // what the run was scored on, and the kill
  const PART_FIGURES = Object.freeze({ caused: (value) => `${value} damage caused per second`, teamDps: (value) => `team DPS ${value} (support)`,
    healPerS: (value) => `${value} Healing per second` });
  const fightFigure = (fight) => [PART_FIGURES[fight.measure]?.(number(fight.value)) || `Avg DPS ${number(fight.avgDps)}`,
    `team score ${number(fight.score)}`, fight.killTimeS != null ? `killed in ${duration(fight.killTimeS)}` : "no kill"];
  function pointsRules(text) {
    return el("p", { class: "lb-rules lb-points-rules" }, el("span", { class: "lb-wip", text: "WIP" }), el("span", { text }), pointsGuide());
  }
  const pointsGuide = () => el("a", { class: "lb-guide-link", href: "/guides/?guide=rating", text: "How AniiPoints work" });

  // The podium: the first three of a board that ranks one player or one Aniimo (AniiPoints, Per Aniimo; the owner,
  // 29 Dec), each with their Aniimo big on their step. The rest of the board is the list below, from the fourth on.
  // Fewer than three: their own steps, nothing in the empty places. An item: { rank, own, art, faces, value, name,
  // lines, open, label }.
  function podium(items) {
    if (!items.length) return null;
    return el("ol", { class: "lb-podium", "data-count": String(items.length) }, items.map((item, index) => el("li", { class: item.own ? "lb-pil is-own" : "lb-pil", "data-step": String(index + 1), "data-place": String(item.rank) },
      item.open ? el("button", { type: "button", class: "lb-open", title: item.label, "aria-label": item.label, onclick: item.open }) : null,
      el("span", { class: "lb-pod-art", "aria-hidden": "true" }, item.art),
      el("div", { class: "lb-step-box" }, el("span", { class: "lb-rk", text: String(item.rank) }), el("b", { class: "lb-pod-value" }, item.value), el("span", { class: "lb-pod-name" }, item.name),
        mainFaces(item.faces || []), ...(item.lines || []).filter(Boolean)))));
  }
  const PODIUM = 3;
  // an Aniimo on the podium: all of it on a wide screen, its head where the podium is a plain list (a phone)
  const aniimoArt = (name) => [artPicture(name), face(name, "lb-face is-main lb-pod-head")];
  // The list under the podium, from the fourth place on: a row each, every figure in its column. heads: the columns'
  // names; an item: { rank, own, title, label, open, art, name, line, note, more, value }.
  function podiumList(heads, items, className = "lb-list") {
    if (!items.length) return null;
    const cells = ([name, line, note, more, value], art = null) => [art, el("span", { class: "lb-line-name" }, name), el("span", { class: "lb-line-who" }, line), el("span", { class: "lb-line-note" }, note),
      el("span", { class: "lb-line-more" }, more), el("span", { class: "lb-pod-value" }, value)];
    return el("ol", { class: className }, el("li", { class: "lb-line is-head", "aria-hidden": "true" }, el("span", { class: "lb-rk", text: "#" }), ...cells(heads)),
      items.map((item) => el("li", { class: item.own ? "lb-line is-own" : "lb-line", title: item.title }, item.open ? el("button", { type: "button", class: "lb-open", "aria-label": item.label, onclick: item.open }) : null,
        el("span", { class: "lb-rk", text: String(item.rank) }), ...cells([item.name, item.line, item.note, item.more, item.value], item.art))));
  }
  // the "Best player" of an Aniimo's row: the small picture and the name, without the marks
  const bestPlayer = (entry) => el("span", { class: "lb-who-name" }, miniPicture(entry), rowName(entry, { class: "lb-name" }));
  function pointsPodium(data) {
    const top = (data.standings || []).slice(0, PODIUM);
    return podium(top.map((entry) => ({ rank: entry.rank, own: entry.own, art: playerPicture(entry, data.aniimo?.name), faces: (entry.mains || []).map((main) => main.name),
      value: points1(entry.points), name: plainName(entry), lines: [
        el("span", { class: "lb-pod-line" }, parseBadge(entry.avgParse, "The average of this player's Parses on the fights they played (the middle fight counts double)"), el("small", { text: `${number(entry.played)} of ${number(data.fights)} fights` })),
        entry.provisional ? el("small", { class: "lb-pod-note", text: `Provisional: ${number(entry.provisional)} of ${number(data.trustedRuns)} runs` }) : null,
        el("span", { class: "lb-pod-weeks" }, fightWeeks(entry.fights, fightFigure))] })));
  }
  // the points list from the fourth place on (nothing under a podium that holds everyone)
  function pointsList(data, options) {
    const all = data.standings || [];
    const count = renderPointsRows({ ...data, standings: all.length > PODIUM ? all.slice(PODIUM) : [] }, options);
    els.tableWrap.hidden = Boolean(all.length) && !count;
    return all.length;
  }
  // the Aniimo a player scored with, best first: four faces, how many more there are, all of them by name on hover
  function mainFaces(names) {
    return names.length ? el("span", { class: "lb-faces", title: names.join(", ") }, names.slice(0, 4).map((name) => face(name)), names.length > 4 ? el("small", { text: `+${names.length - 4}` }) : null) : null;
  }
  // a player's name with the Aniimo they scored most with
  function pointsName(entry) {
    return el("span", { class: "lb-player-main" }, playerName(entry), mainFaces((entry.mains || []).map((main) => main.name)));
  }
  function renderSeasonPoints(data) {
    showStack();
    drawBar([seasonPeriod(data, ["split", "season", "all"], { all: POINTS_OFF }), ladderViewSwitch()], [sideGroup(data.sides)]);
    els.interlink.replaceChildren(...[pointsPodium(data)].filter(Boolean));
    aboutBoards(data.updatedAt, pointsRules(`Each fight gives up to 120 points: up to 60 for your part (the damage you caused, BREAK included) and up to 60 for the team's score, where a fast kill scores most. Players with fewer than ${number(data.trustedRuns)} runs are provisional. Points add up over the ${number(data.fights)} fights (the middle fight counts double; ${number(data.maxPoints)} at most); the average Parse is shown, not ranked by.`));
    const most = (entry) => entry.mains?.[0] ? `best Aniimo ${entry.mains[0].name}` : "";
    const count = pointsList(data, { who: pointsName, figure: fightFigure,
      empty: "No Interlink runs in this split yet.", extra: { line: most } });
    els.summary.replaceChildren(`${number(count)} player${count === 1 ? "" : "s"} · AniiPoints (WIP)`, " ", pointsGuide());
  }
  // Per Aniimo's Points: one Aniimo's own field
  function renderAniimoPoints(data) {
    showStack();
    const picker = aniimoBar(data);
    els.interlink.replaceChildren(aniimoHead(data, (data.standings || []).length, picker), ...[pointsPodium(data)].filter(Boolean));
    aboutBoards(data.updatedAt, pointsRules(`Only runs where ${data.aniimo?.name || "this Aniimo"} was the player's main (their lead on the Party screen), compared with each other: their part in the fight and the team's score, up to 120 AniiPoints. AniiPoints add up over the season's fights.`));
    const count = pointsList(data, { who: (entry) => playerName(entry), figure: fightFigure,
      empty: "No runs with this Aniimo as main in this split yet." });
    els.summary.replaceChildren(`${data.aniimo?.name || "Aniimo"} · ${number(count)} player${count === 1 ? "" : "s"} · AniiPoints (WIP)`, " ", pointsGuide());
  }
  // ---------------------------------------------------------------- Teams (developer only)
  async function loadTeams(requestId) {
    const ask = new URLSearchParams();
    if (state.season) ask.set("season", state.season);
    if (state.split && state.split !== "all") ask.set("split", state.split);
    if (state.teamMetric === "execution") ask.set("metric", "execution");
    const response = await apiFetch(`/leaderboard/interlink/teams?${ask}`);
    if (requestId !== state.requestId) return;
    if (!response.ok) { failed(); return; }
    const data = await response.json();
    if (requestId !== state.requestId) return;
    state.season = data.season == null ? "" : String(data.season);
    writeUrl();
    renderTeams(data);
  }
  function renderTeams(data) {
    showStack();
    const speed = data.metric !== "execution";
    const go = (metric) => { state.teamMetric = metric; void loadEntries(); };
    drawBar([seasonPeriod(data, ["split", "season"])]);
    els.after.replaceChildren();
    els.interlink.replaceChildren(
      el("div", { class: "lb-subbar" },
        el("div", { class: "lb-rank-switch", role: "group", "aria-label": "Ranked by" }, el("span", { text: "Ranked by" }),
          el("button", { type: "button", class: speed ? "is-on" : null, "aria-pressed": String(speed), text: "Speed", onclick: () => go("speed") }),
          el("button", { type: "button", class: speed ? null : "is-on", "aria-pressed": String(!speed), text: "Execution", onclick: () => go("execution") })),
        updatedLine(data.updatedAt)),
      el("p", { class: "lb-rules lb-points-rules" }, el("span", { class: "lb-wip is-dev", text: "DEV" }),
        el("span", { text: speed ? "Developer preview, not public until Aniimo has guilds. The same players together are one team: on each cleared fight the fastest kill gets 120 AniiPoints; AniiPoints add up over the season."
          : "Developer preview, not public until Aniimo has guilds. On each cleared fight, the team that took the least damage (every Battle Data card added up) gets 120 AniiPoints." })));
    const count = renderPointsRows(data, { who: (entry) => el("span", { class: "lb-team-members", text: (entry.team || []).join(" · ") }),
      figure: (fight) => (speed ? `kill ${duration(fight.killTimeS)}` : `damage taken ${number(fight.damageTaken)}`),
      empty: "No cleared team runs in this split yet.", extra: { label: "Team" } });
    els.summary.textContent = `${number(count)} team${count === 1 ? "" : "s"} · ${speed ? "Speed" : "Execution"} (developer preview)`;
  }

  // ---------------------------------------------------------------- Per Aniimo
  // With no Aniimo picked, the overview (the owner, 29 Nov): one row per Aniimo, ranked by the best Avg DPS of a run it
  // was a main on, across every week and boss; a click opens that Aniimo's details. The details: one Aniimo's board (/api/leaderboard/interlink/aniimo): each player's best Avg DPS on a run where that Aniimo was
  // their main (their lead on the Party screen). A row: the player, their Avg DPS (the game's Battle Data figure, for
  // their whole team), the boss and week, the buffs the party picked, that boss's fixed buffs that week, every player's
  // main in seat order (theirs marked) and their own team. A click on the row opens the run.
  // The weeks it covers: the ones picked, else the running season's. The default stays out of the address and of
  // state.range, so it doesn't follow the visitor to Per Boss, and an address without a period is always the current season.
  const aniimoRange = () => state.range || (state.week ? "" : state.seasonNow || "");
  async function loadAniimo(requestId) {
    if (!state.weekList) {
      const response = await apiFetch("/leaderboard/interlink?limit=1");
      if (requestId !== state.requestId) return;
      const first = response.ok ? await response.json() : {};
      state.weekList = first.weeks || []; state.seasonList = first.seasons || [];
      state.seasonNow = state.seasonList.some((item) => item.season === first.cycle?.season) ? `season-${first.cycle.season}` : "";
    }
    const range = aniimoRange();
    const ask = new URLSearchParams();
    if (state.aniimo) ask.set("aniimo", state.aniimo);
    if (range) ask.set("range", range);
    else if (state.week) ask.set("cycle", state.week);
    if (state.side) ask.set("side", state.side);
    if (state.aniimoBoss) ask.set("boss", state.aniimoBoss);
    if (state.aniimoSort) ask.set("rank", state.aniimoSort);
    if (state.players) ask.set("party", state.players);
    if (state.server) ask.set("server", state.server);
    if (state.unlinked) ask.set("unlinked", "1");
    if (state.aniimo && state.aniimoSort === "points") {
      const points = new URLSearchParams({ aniimo: state.aniimo });
      if (state.season) points.set("season", state.season);
      if (state.split && state.split !== "all") points.set("split", state.split);
      if (state.side) points.set("side", state.side);
      if (state.players) points.set("party", state.players);
      if (state.server) points.set("server", state.server);
      if (state.unlinked) points.set("unlinked", "1");
      const response = await apiFetch(`/leaderboard/interlink/points?${points}`);
      if (requestId !== state.requestId) return;
      if (!response.ok) { failed(); return; }
      const data = await response.json();
      if (requestId !== state.requestId) return;
      state.season = data.season == null ? "" : String(data.season);
      writeUrl();
      await loadPictures(data.standings || []);
      if (requestId !== state.requestId) return;
      renderAniimoPoints(data);
      return;
    }
    const response = await apiFetch(`/leaderboard/interlink/aniimo?${ask}`);
    if (requestId !== state.requestId || unknownRange(response)) return;
    if (!response.ok) { failed(); return; }
    const data = await response.json();
    if (requestId !== state.requestId) return;
    writeUrl();
    if (state.aniimo) await loadPictures(data.entries || []);
    if (requestId !== state.requestId) return;
    if (state.aniimo) renderAniimo(data); else renderAniimoOverview(data);
  }
  // the Aniimo picker (a search box): "All Aniimo" is the overview, a name its details
  function aniimoPicker(data) {
    // the week, boss and Rank by stay as they are between the overview and an Aniimo's details
    const go = (name) => { state.push = true; state.aniimo = name; void loadEntries(); };
    const pick = el("select", { "aria-label": "Aniimo", onchange: (event) => go(event.target.value) },
      el("option", { value: "", text: "All Aniimo" }),
      ...[...(data.mains || [])].sort((a, b) => a.name.localeCompare(b.name))
        .map((main) => el("option", { value: main.name, text: `${main.name} (${number(main.players)})` })));
    pick.value = data.aniimo?.name || "";
    return { pick, go, ready: () => window.AniilogsPicker?.makeCombobox(pick, { placeholder: "Search an Aniimo", emptyText: "No matches" })?.refresh() };
  }
  // The Per Aniimo filters, on the overview and the details alike: the week, the boss, and Rank by (Avg DPS, or Total
  // damage: the player's Avg DPS x the fight's time, the result screen's Total Damage Dealt; the owner, 29 Nov)
  function aniimoBar(data) {
    const picker = aniimoPicker(data);
    const points = Boolean(state.aniimo) && state.aniimoSort === "points";
    const rankBy = (sort) => { state.aniimoSort = sort; void loadEntries(); };
    const rank = group("Rank by", seg("Rank by", [["", "Avg DPS"],
      ["damage", "Total damage", "The player's total damage in the fight: their Avg DPS x the fight's time (the result screen's Total Damage Dealt)"],
      // Points (WIP): this Aniimo's players by points over the season, within that Aniimo
      ...(state.aniimo ? [["points", [el("span", { text: "AniiPoints" }), el("span", { class: "lb-wip", text: "WIP" })], "This Aniimo's players ranked by AniiPoints over the season (work in progress)"]] : [])],
    points ? "points" : data.rank === "damage" ? "damage" : "", rankBy));
    const weeks = [...(state.weekList || [])].sort((a, b) => b.start - a.start);
    const inRange = rangeWeeks(aniimoRange());
    const [sideId, two] = state.side.split("-");
    const slot = SIDES.findIndex(([id]) => id === sideId);
    // each fight once, by the name of its week: a boss alone and the same boss in a pair are two (the API's fight).
    // Weeks that haven't started have no runs to show.
    const bosses = new Map();
    for (const week of weeks) {
      if (state.week ? week.id !== state.week : week.start > Date.now() / 1000 || !inRange(week)) continue;
      for (const boss of slot < 0 ? week.bosses || [] : [week.bosses?.[slot]].filter((one) => one && (state.week || Boolean(one.second) === Boolean(two)))) if (!bosses.has(boss.fight || boss.id)) bosses.set(boss.fight || boss.id, bossName(boss));
    }
    const pickBoss = el("select", { "aria-label": "Boss", onchange: (event) => { state.aniimoBoss = event.target.value; void loadEntries(); } },
      el("option", { value: "", text: "All bosses" }),
      ...[...bosses].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => el("option", { value: id, text: name })));
    pickBoss.value = state.aniimoBoss;
    pickBoss.disabled = points;
    const period = points ? seasonPeriod(data, ["week", "split", "season", "all"], { week: POINTS_OFF, all: POINTS_OFF }) : periodPick(aniimoRange() || state.week || "all", { kinds: ["week", "split", "season", "all"], seasons: state.seasonList, weeks }, (value) => {
      const kind = periodKind(value);
      state.week = kind === "week" ? value : ""; state.range = kind === "week" ? "" : value;
      state.aniimoBoss = ""; void loadEntries();
    });
    drawBar([period, rank], [sideGroup(data.sides, () => { state.aniimoBoss = ""; }), group("Boss", pickBoss), el("div", { class: "lb-g lb-aniimo-pick" }, el("small", { text: "Aniimo" }), picker.pick)]);
    picker.ready();
    return picker;
  }
  // over one Aniimo's board: back to all of them, the Aniimo, how many players
  function aniimoHead(data, count, picker) {
    const name = data.aniimo?.name || "Aniimo";
    return el("div", { class: "lb-slim is-aniimo" }, el("button", { type: "button", class: "lb-btn lb-aniimo-back", onclick: () => picker.go("") }, icon("left"), el("span", { text: "All Aniimo" })),
      stagePicture([name]), el("div", { class: "lb-stage-text" }, el("small", { class: "lb-slot", text: "As main Aniimo" }), el("h2", { text: name })), el("span", { class: "lb-cap", text: countText(count, "player", "players") }));
  }
  // A row's second line on a phone (the owner, 2 Dec: each listing as slim as a leaderboard list): the rest of the row's
  // figures are hidden there and this short line stands in for them; on wider screens it isn't shown (leaderboard.css)
  function phoneLine(...parts) {
    return el("td", { class: "lb-phone-line" }, dotted(parts));
  }
  // a figure's name, shown before it on a phone, where Per Aniimo's rows are cards (leaderboard.css, data-label)
  function labelledCell(cell, label) {
    cell.dataset.label = label;
    return cell;
  }
  // the kill time (a cleared run's), and the player's total damage (Avg DPS x the fight's time)
  function killCell(entry) {
    return el("td", { class: "lb-kill", text: Number.isFinite(entry.killTimeS) ? duration(entry.killTimeS) : "—",
      title: Number.isFinite(entry.killTimeS) ? null : "Not cleared, or no time read" });
  }
  function damageCell(entry, ranked) {
    return el("td", { class: `lb-dps${ranked ? " is-ranked" : ""}`, text: entry.totalDamage ? number(entry.totalDamage) : "—",
      title: "The player's Avg DPS x the fight's time: the result screen's Total Damage Dealt" });
  }
  function renderAniimoOverview(data) {
    showStack();
    const picker = aniimoBar(data);
    const byDamage = data.rank === "damage";
    const scope = state.aniimoBoss ? "on this boss" : !["", "all"].includes(aniimoRange()) || state.side ? "on the fights picked here" : state.week ? "that week" : "across every week and boss";
    const list = data.overview || [];
    const figure = (entry) => (byDamage ? (entry.totalDamage ? number(entry.totalDamage) : "—") : number(entry.avgDps));
    // the rest of a row's figures on hover: the other figure, the kill time, the runs
    const facts = (entry) => [byDamage ? `Avg DPS ${number(entry.avgDps)}` : entry.totalDamage ? `Total damage ${number(entry.totalDamage)}` : "",
      Number.isFinite(entry.killTimeS) ? `Kill time ${duration(entry.killTimeS)}` : "", countText(entry.runs, "run", "runs")].filter(Boolean).join(" · ");
    const fight = (entry) => [entry.boss?.name, entry.week ? weekDays(entry.week) : ""];
    els.interlink.replaceChildren(...[podium(list.slice(0, PODIUM).map((entry) => ({ rank: entry.rank, own: entry.own, art: aniimoArt(entry.name), value: figure(entry), name: el("b", { text: entry.name }),
      label: `Open ${entry.name}`, open: () => picker.go(entry.name),
      lines: [el("span", { class: "lb-pod-line" }, playerName(entry)), el("small", { class: "lb-pod-note", text: fight(entry).filter(Boolean).join(" · ") }),
        el("small", { text: countText(entry.players, "player", "players") })] }))),
    podiumList(["Aniimo", "Best player", "Boss · week", "Players", byDamage ? "Total damage" : "Avg DPS"], list.slice(PODIUM).map((entry) => ({ rank: entry.rank, own: entry.own, title: facts(entry),
      label: `Open ${entry.name}`, open: () => picker.go(entry.name), art: face(entry.name, "lb-face is-main"), name: el("b", { text: entry.name }),
      line: bestPlayer(entry), note: dotted(fight(entry)), more: countText(entry.players, "player", "players"), value: figure(entry) }))),
    list.length ? null : el("p", { class: "lb-empty", text: "No Interlink runs yet." })].filter(Boolean));
    els.tableWrap.hidden = true;
    els.summary.textContent = `${number(list.length)} Aniimo`;
    aboutBoards(data.updatedAt, el("p", { class: "lb-rules" },
      el("span", { text: byDamage ? `Every Aniimo, ranked by the most total damage a player dealt on a run where it was their main, ${scope}. Ties go to the higher Avg DPS.`
        : `Every Aniimo, ranked by the best Avg DPS of a run where it was the player's main, ${scope}.` }),
      el("span", { text: "Click an Aniimo to see its players, bosses, buffs and team comps." })));
  }
  // Egg Heist per Aniimo: the matches got out of with an Aniimo as main, every Aniimo or one Aniimo's players
  async function loadEggAniimo(requestId) {
    const ask = apiQuery();
    ask.delete("mode"); ask.delete("kind");
    const response = await apiFetch(`/leaderboard/eggheist/aniimo?${ask}`);
    if (requestId !== state.requestId) return;
    if (!response.ok) { els.summary.textContent = "The leaderboard could not be loaded."; els.interlink.replaceChildren(); els.tableWrap.hidden = true; return; }
    const data = await response.json();
    if (data.aniimo) await loadPictures(data.entries || []);
    if (requestId !== state.requestId) return;
    writeUrl();
    renderEggAniimo(data);
  }
  function renderEggAniimo(data) {
    showStack();
    els.tableWrap.hidden = true;
    const picker = aniimoPicker(data);
    drawBar([formSeg("Season", "cycle", "All"), formSeg("Difficulty", "difficulty", "Any")], [el("div", { class: "lb-g lb-aniimo-pick" }, el("small", { text: "Aniimo" }), picker.pick)]);
    picker.ready();
    const one = data.aniimo;
    const list = (one ? data.entries : data.overview) || [];
    const matches = (entry) => dotted([`${number(entry.extractions)} of ${countText(entry.matches, "match", "matches")}`, `${Math.round((100 * entry.extractions) / entry.matches)}%`]);
    const loot = (entry) => (entry.bestLoot === null ? "—" : number(entry.bestLoot));
    const open = (entry) => (one ? entry.submissionId ? { label: "Open the run", open: () => { void proofViewer.open(entry.submissionId); } } : {} : { label: `Open ${entry.name}`, open: () => picker.go(entry.name) });
    const players = (entry) => countText(entry.players, "player", "players");
    els.interlink.replaceChildren(...[one ? aniimoHead(data, data.total, picker) : null,
      podium(list.slice(0, PODIUM).map((entry) => ({ rank: entry.rank, own: entry.own, ...open(entry), value: number(entry.extractions),
        art: one ? playerPicture(entry, one.name) : aniimoArt(entry.name), name: one ? plainName(entry) : el("b", { text: entry.name }),
        lines: [el("small", { class: "lb-pod-note" }, matches(entry)), el("small", {}, one ? ["Best loot", " ", loot(entry)] : playerName(entry)), one ? null : el("small", { text: players(entry) })] }))),
      podiumList([one ? "Player" : "Aniimo", one ? "" : "Best player", "Matches", one ? "Best loot" : "Players", "Safe extractions"], list.slice(PODIUM).map((entry) => ({ rank: entry.rank, own: entry.own, ...open(entry),
        art: one ? null : face(entry.name, "lb-face is-main"), name: one ? playerName(entry) : el("b", { text: entry.name }), line: one ? null : bestPlayer(entry),
        note: matches(entry), more: one ? loot(entry) : players(entry), value: number(entry.extractions) })), one ? "lb-list is-eggs is-players" : "lb-list is-eggs"),
      list.length ? null : el("p", { class: "lb-empty", text: "No Egg Heist matches with a known main Aniimo here yet." })].filter(Boolean));
    els.summary.textContent = one ? `${one.name} · ${countText(data.total, "player", "players")}` : `${number(list.length)} Aniimo`;
    aboutBoards(data.updatedAt, el("p", { class: "lb-rules" },
      el("span", { text: one ? "Each player's safe extractions with this Aniimo as their main (their lead on the Party screen)." : "Every Aniimo, ranked by the safe extractions players made with it as their main (their lead on the Party screen)." }),
      el("span", { text: "Ties go to the higher share of matches extracted. Matches whose outcome or party wasn't read aren't counted." })));
  }
  function aniimoIcon(name, icon, className = "lb-aniimo-icon") {
    const box = el("span", { class: className, title: name || null });
    const head = headPicture(name);
    if (head) { box.append(head); return box; }
    const letters = el("span", { class: "lb-aniimo-letters", text: String(name || "?").slice(0, 2) });
    if (!icon) { box.append(letters); return box; }
    const picture = el("img", { src: contentUrl(icon), alt: "", decoding: "async" });
    picture.addEventListener("error", () => box.replaceChildren(letters));
    box.append(picture);
    return box;
  }
  function renderAniimo(data) {
    showStack();
    const icons = new Map([...(data.mains || []).map((main) => [main.name, main.icon]), ...Object.entries(data.icons || {})]);
    const picker = aniimoBar(data);
    const byDamage = data.rank === "damage";
    const entries = data.entries || [];
    els.interlink.replaceChildren(aniimoHead(data, data.total ?? entries.length, picker), ...[podium(entries.slice(0, PODIUM).map((entry) => ({ rank: entry.rank, own: entry.own,
      art: playerPicture(entry, data.aniimo?.name), faces: (entry.party || []).filter((name) => name !== data.aniimo?.name), value: byDamage ? (entry.totalDamage ? number(entry.totalDamage) : "—") : number(entry.avgDps), name: plainName(entry),
      label: "Open the run", open: () => { void proofViewer.open(entry.submissionId); },
      lines: [el("small", { class: "lb-pod-note", text: [entry.boss?.name, entry.week ? weekDays(entry.week) : ""].filter(Boolean).join(" · ") }),
        Number.isFinite(entry.killTimeS) ? el("span", { class: "lb-end is-kill", title: "Kill time", text: duration(entry.killTimeS) }) : null] })))].filter(Boolean));
    aboutBoards(data.updatedAt, el("p", { class: "lb-rules" },
      el("span", { text: byDamage ? "Each player's most total damage (Avg DPS x the fight's time) on a run where this Aniimo was their main (their lead on the Party screen). Ties go to the higher Avg DPS."
        : "Each player's best Avg DPS on a run where this Aniimo was their main (their lead on the Party screen)." }),
      el("span", { text: "Avg DPS is the game's Battle Data figure for the player's whole team." })));
    // the game's words: the team is the players, a player's party is their Aniimo
    els.head.replaceChildren(el("tr", {}, ["#", "Player", `Avg DPS${byDamage ? "" : " ▼"}`, `Total damage${byDamage ? " ▼" : ""}`, "Kill time", "Boss · week", "Buffs", "Party", "Team"]
      .map((text) => el("th", { scope: "col", text }))));
    const weekLabel = (entry) => (entry.week ? weekDays(entry.week) : `Week ${entry.cycle}`);
    // a buff chip: its icon and name, its kind after it, and its full text on hover or a tap (buff-info.js)
    const buffChip = (name, kind, { level = null, id = null, desc = "", note = "" } = {}) => {
      const buffs = window.AniilogsBuffs;
      const tag = el("i", { text: { picked: "Blessing", season: "Season Buff", effect: "Effect", mechanic: "Mechanic" }[kind] });
      if (!buffs) {
        return el("span", { class: `lb-buff-chip is-${kind}`, title: `${desc}${desc ? "\n\n" : ""}${note}` },
          el("span", { text: `${name}${level ? ` Lv ${level}` : ""}` }), tag);
      }
      const chip = buffs.label(name, { level, id, kind: kind === "picked" ? null : kind, desc, note, className: `lb-buff-chip is-${kind}` });
      chip.append(tag);
      return chip;
    };
    const partyIcons = (names, size = "is-small") => el("span", { class: "lb-party-icons" }, ...(names || []).map((name) => aniimoIcon(name, icons.get(name), `lb-aniimo-icon ${size}`)));
    const rows = entries.slice(PODIUM).map((entry) => {
      // hovering (or tapping) a buff shows its full description (the game's text, numbers filled in)
      const lists = (window.AniilogsBuffs?.groups(entry.buffs || []) || [{ id: "picked", note: "", buffs: entry.buffs || [] }]).map((group) => group.buffs.map((buff) => buffChip(buff.name, group.id,
        { level: buff.level, id: buff.id ?? null, desc: buff.desc || "", note: group.note })));
      const fixed = ["effect", "mechanic"].filter((kind) => entry.weekBuffs?.[kind]?.name).map((kind) => buffChip(entry.weekBuffs[kind].name, kind,
        { desc: entry.weekBuffs[kind].desc || entry.weekBuffs[kind].short || "", note: WEEK_BUFF_NOTES[kind] }));
      // the party as pictures (each Aniimo's name on hover), to keep the rows narrow
      const party = el("span", { class: "lb-team-list", title: (entry.party || []).join(", ") || null }, partyIcons(entry.party, ""));
      // every player of the team: their name, their main (marked) and the rest of their party
      // two columns: seats 1-2 on the left, 3-4 on the right; the row's own player highlighted
      const team = el("span", { class: "lb-aniimo-team" }, ...(entry.team || []).map((seat) => el("span", { class: seat.self ? "lb-team-seat is-self" : "lb-team-seat",
        title: seat.self ? "This player" : null },
        el("span", { class: "lb-team-who" }, el("b", { text: seat.ai ? "AI" : seat.name || "Player" })),
        seat.party?.length ? partyIcons(seat.party) : seat.main ? partyIcons([seat.main]) : el("small", { class: "lb-sub", text: "Party not read" }))));
      return el("tr", { class: entry.own ? "is-own lb-aniimo-row" : "lb-aniimo-row", tabindex: "0",
        title: "Open the run", onclick: (event) => { if (!event.target.closest("a, button")) void proofViewer.open(entry.submissionId); },
        onkeydown: (event) => { if (event.key === "Enter") void proofViewer.open(entry.submissionId); } },
        el("td", { class: "lb-rank", text: String(entry.rank) }),
        // the player, and a shortcut to the run's details (pictures, Battle Data, every player's party, buffs, breaks)
        el("td", { class: "lb-player" }, playerName(entry), el("button", { type: "button", class: "lb-run-button", text: "View run",
          title: "Open this run's details", onclick: () => { void proofViewer.open(entry.submissionId); } })),
        el("td", { class: `lb-dps${byDamage ? "" : " is-ranked"}` }, el("span", { text: number(entry.avgDps) }),
          entry.teamDps ? el("small", { class: "lb-sub", text: `Team ${number(entry.teamDps)}`, title: "The team's Avg DPS (Battle Data)" }) : null),
        labelledCell(damageCell(entry, byDamage), "Total damage"),
        labelledCell(killCell(entry), "Kill time"),
        // the boss and week open that boss's board for that week (Per Boss, its Avg DPS ladder)
        el("td", {}, entry.boss?.id && entry.cycle
          ? el("a", { class: "lb-boss-link", title: "Open this boss's board for that week",
            href: `?${new URLSearchParams({ mode: "interlink", kind: "interlink_boss", week: String(entry.cycle), boss: entry.boss.id, ladder: "dps" })}` },
          el("span", { text: entry.boss.name || "—" }), el("small", { class: "lb-sub", text: weekLabel(entry) }), entry.playedAt ? el("small", { class: "lb-sub", text: `Played ${date(entry.playedAt)}` }) : null)
          : [el("span", { text: entry.boss?.name || "—" }), el("small", { class: "lb-sub", text: weekLabel(entry) }), entry.playedAt ? el("small", { class: "lb-sub", text: `Played ${date(entry.playedAt)}` }) : null]),
        el("td", { class: "lb-buff-cell" }, lists.filter((list) => list.length).map((list) => el("span", { class: "lb-buff-list" }, ...list)), fixed.length ? el("span", { class: "lb-buff-list" }, ...fixed) : null),
        el("td", { "data-label": "Party" }, party),
        el("td", { "data-label": "Team" }, team),
        phoneLine(entry.boss?.name || "", weekLabel(entry), Number.isFinite(entry.killTimeS) ? `killed in ${duration(entry.killTimeS)}` : ""),
        );
    });
    els.rows.replaceChildren(...(rows.length ? rows : [el("tr", {}, el("td", { colspan: "9", class: "lb-empty",
      text: data.aniimo ? "No runs with this Aniimo as main yet." : "No Interlink runs yet." }))]));
    els.tableWrap.hidden = Boolean(entries.length) && !rows.length;
    els.summary.textContent = data.aniimo ? `${data.aniimo.name} · ${number(data.total)} player${data.total === 1 ? "" : "s"}` : "";
  }

  async function loadEntries() {
    const requestId = ++state.requestId;
    els.rows.closest("table")?.classList.toggle("is-aniimo", board().custom === "aniimo");   // its own phone layout
    els.rows.closest("table")?.classList.toggle("is-points", board().custom === "teams"
      || (board().custom === "season" && state.ladderView === "points") || (board().custom === "aniimo" && state.aniimoSort === "points"));   // so have the points lists
    if (board().custom === "aniimo") {
      renderControls();
      els.summary.textContent = "Loading…";
      await loadSimArt();                                    // the Aniimo's pictures
      if (requestId !== state.requestId) return;
      await loadAniimo(requestId);
      return;
    }
    if (board().custom === "egg") {
      renderControls();
      els.summary.textContent = "Loading…";
      await loadSimArt();
      if (requestId !== state.requestId) return;
      await loadEggAniimo(requestId);
      return;
    }
    if (board().custom === "teams") {
      renderControls();
      els.summary.textContent = "Loading…";
      await loadTeams(requestId);
      return;
    }
    if (board().custom) {
      renderControls();
      els.summary.textContent = "Loading…";
      await loadSimArt();
      if (requestId !== state.requestId) return;
      await loadInterlink(requestId);
      return;
    }
    if (state.kind === "sim_run" && !state.simAll) {
      els.summary.textContent = "Loading…";
      await loadSim(requestId);
      return;
    }
    writeUrl();
    renderHead();
    els.summary.textContent = "Loading…";
    const params = apiQuery();
    params.set("limit", String(PAGE_SIZE));
    const response = await apiFetch(`/leaderboard/entries?${params}`);
    if (requestId !== state.requestId) return;
    if (!response.ok) {
      els.summary.textContent = "The leaderboard could not be loaded.";
      els.rows.replaceChildren();
      return;
    }
    const result = await response.json();
    state.total = result.total;
    if (state.kind === "sim_run") await simShowcase.prepare(result);
    if (requestId !== state.requestId) return;
    els.rows.closest("table")?.classList.toggle("is-sim", state.kind === "sim_run");
    renderRows(result.entries);
    if (state.kind === "sim_run") simShowcase.render(result); else simShowcase.hide();
    const first = result.total ? result.offset + 1 : 0;
    const last = result.offset + result.entries.length;
    const simBoard = state.kind === "sim_run" ? simBoardName() : "";
    // ranked by the board's own measure, or sorted by another column (a board can name a measure its own way: Egg
    // Heist matches call their score "Loot"); "(reversed)" when a header was clicked twice
    const sortName = (state.kind === "eggheist_match" && result.sort === "score" ? "Loot" : SORT_LABELS[result.sort]) || result.sort;
    const reversed = result.order && result.order !== (ASCENDING_SORTS.has(result.sort) ? "asc" : "desc") ? " (reversed)" : "";
    const sortedBy = result.sort === board().sorts[0] && !reversed
      ? (simBoard ? "fastest Victory first" : `ranked by ${sortName}`)
      : `${result.sort === board().sorts[0] ? "ranked" : "sorted"} by ${sortName}${reversed}`;
    els.summary.textContent = `${simBoard || board().label} · ${sortedBy} · ${result.bestPerPlayer ? "best per player" : "every run"} · ${number(result.total)} record${result.total === 1 ? "" : "s"}`;
    // when the newest run on this board reached AniiLogs, as on the Interlink boards (only once the API sends it)
    if ("updatedAt" in result && result.updatedAt) els.summary.append(` · ${updatedLine(result.updatedAt).textContent}`);
    els.page.textContent = result.total ? `${first}–${last} of ${number(result.total)}` : "";
    els.prev.disabled = state.offset <= 0;
    els.next.disabled = last >= result.total;
  }

  // ---------------------------------------------------------------- row actions
  async function showEvidence(entry, button) {
    button.disabled = true;
    try {
      const response = await apiFetch(`/leaderboard/submissions/${entry.submissionId}/evidence`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      button.replaceWith(el("img", { class: "lb-evidence", src: dataUrl, alt: "Result screenshot submitted with this record" }));
    } catch {
      button.disabled = false;
      button.textContent = "Screenshot unavailable";
    }
  }
  async function moderate(entry, status, reason) {
    const response = await apiFetch(`/leaderboard/submissions/${entry.submissionId}`, {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(reason ? { status, reason } : { status }),
    });
    if (!response.ok) window.alert("Could not update this record.");
    void loadEntries();
  }

  // ---------------------------------------------------------------- events
  document.querySelectorAll("[data-mode-tab]").forEach((tab) => {
    tab.addEventListener("click", async () => {
      if (state.mode === tab.dataset.modeTab) return;
      state.push = true;
      state.mode = tab.dataset.modeTab;
      state.kind = BOARDS[state.mode][0].kind;
      state.simAll = false;
      state.aniimo = "";
      els.after.replaceChildren();
      state.sort = "";
      state.order = "";
      state.offset = 0;
      state.expanded.clear();
      renderControls();
      await loadFacets();
      if (state.mode !== tab.dataset.modeTab) return;      // already on another tab: that one draws
      renderControls();                                    // the bar's seasons and difficulties are this mode's now
      void loadEntries();
    });
  });
  let searchTimer = 0;
  const onFilter = (target) => {
    if (target === els.filters.elements.trial) fillSimPickers();   // that trial's own difficulties
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      state.offset = 0;
      void loadEntries();
    }, target.type === "search" ? 300 : 0);
  };
  enhanceFilters();
  // typing in a picker's box only filters its list; the pick itself arrives as the select's "change"
  els.filters.addEventListener("input", (event) => { if (!event.target.classList.contains("aniimo-picker-input")) onFilter(event.target); });
  els.filters.addEventListener("change", (event) => { if (pickers.has(event.target)) onFilter(event.target); });
  els.filters.addEventListener("submit", (event) => event.preventDefault());
  els.unlinked.addEventListener("change", () => { state.unlinked = els.unlinked.checked; state.offset = 0; void loadEntries(); });
  els.moreButton.addEventListener("click", () => {
    const open = els.moreButton.getAttribute("aria-expanded") !== "true";
    els.moreButton.setAttribute("aria-expanded", String(open));
    els.barMore.classList.toggle("is-open", open);
  });
  for (const button of els.rowsPick.querySelectorAll("[data-rows-choice]")) button.addEventListener("click", () => setRows(button.dataset.rowsChoice));
  // a board opened with "View all" pages by FULL_ROWS, the record boards by PAGE_SIZE
  const pageSize = () => (board().custom ? FULL_ROWS : PAGE_SIZE);
  els.prev.addEventListener("click", () => {
    state.offset = Math.max(0, state.offset - pageSize());
    void loadEntries();
  });
  els.next.addEventListener("click", () => {
    state.offset += pageSize();
    void loadEntries();
  });

  // Back/Forward: the board in the address, then the scroll position it was left at.
  window.addEventListener("popstate", async (event) => {
    if (els.board.hidden) return;
    const mode = state.mode;
    state.push = false;
    delete state.returnWeek;
    state.expanded.clear();
    readUrl();
    renderControls();
    if (state.mode !== mode) await loadFacets();
    else if (state.mode === "eggheist") eggFromUrl();
    renderControls();
    await loadEntries();
    const scroll = Number(event.state?.scroll);
    if (Number.isFinite(scroll)) window.requestAnimationFrame(() => window.scrollTo(0, scroll));
  });

  // ---------------------------------------------------------------- access gate
  function gate(title, detail, link) {
    els.gate.hidden = false;
    els.board.hidden = true;
    els.gateTitle.textContent = title;
    els.gateDetail.replaceChildren(detail, link ? el("a", { href: link.href, text: link.text }) : "");
  }
  // A link to one run: /leaderboard/?run=<submission id> (any copy of a team run), as a placement's short link sends
  // (with week, boss, ladder, rows and offset for the board behind it, and link: its code) and notifications do
  // (&tab=comments). The viewer opens on load, on the tab `tab` names (an unknown one is ignored); its link button
  // copies that place on `ladder` (Score when none). run, tab and link stay in the address while it's open (writeUrl)
  // and leave it, without a reload, when it closes. A run that isn't there shows "This run isn't available".
  function openRunFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const runId = params.get("run") || "";
    if (!/^[A-Za-z0-9_-]{8,40}$/u.test(runId)) return;
    const tab = ["comments"].includes(params.get("tab")) ? params.get("tab") : "";
    const ladder = ladderOf(params.get("ladder")).id;
    const code = /^[23456789abcdefghjkmnpqrstuvwxyz]{5}$/u.test(params.get("link") || "") ? params.get("link") : "";
    state.openRun = { run: runId, tab, link: code };
    void proofViewer.open(runId, null, null, { ...(tab ? { tab } : {}), link: { run: runId, ladder, code } });
    // closed (×, Esc, a click outside, or another page's code): seen as its open attribute going, which also works where
    // the close event is held back (a page in the background)
    const dialog = document.querySelector("dialog.lb-proof-dialog");
    if (!dialog) return;
    const watch = new MutationObserver(() => {
      if (dialog.open) return;
      watch.disconnect();
      state.openRun = null;
      const url = new URL(window.location.href);
      for (const key of ["run", "tab", "link"]) url.searchParams.delete(key);
      window.history.replaceState(window.history.state, "", url);
    });
    watch.observe(dialog, { attributes: true, attributeFilter: ["open"] });
  }
  async function start() {
    if (!API_URL) return gate("Leaderboards are unavailable.", "The AniiLogs API is not configured for this page.");
    // the top bar (site-chrome.js) finishes a returning Discord sign-in and shows the account first
    await window.AniilogsChrome?.ready;
    openRunFromUrl();
    let status;
    try {
      status = await (await apiFetch("/leaderboard/status")).json();
    } catch {
      return gate("Leaderboards are temporarily unavailable.", "The account service could not be reached. Try again shortly.");
    }
    state.status = status;
    proofViewer.allowDelete({ any: Boolean(status.canDeleteRuns), onDeleted: () => { void loadEntries(); } });   // the owner
    proofViewer.allowModerate({ on: Boolean(status.canModerate), onChanged: () => { void loadEntries(); } });   // staff
    if (!status.public) {
      if (!status.authenticated) return gate("Leaderboards are in developer preview.", "Sign in with a developer account to preview them. ", { href: els.login.href, text: "Sign in with Discord" });
      if (!status.canRead) return gate("Leaderboards are in developer preview.", "They will open to everyone once they are ready.");
      if (!developerModeOn()) return gate("Developer mode is off.", "Turn on Developer mode in Settings to preview leaderboards. ", { href: "/explorer/?settings=1", text: "Open settings" });
      els.badge.hidden = false;
    }
    els.gate.hidden = true;
    els.board.hidden = false;
    readUrl();
    renderControls();
    await loadFacets();
    renderControls();
    void loadEntries();
  }

  void start();
})();
