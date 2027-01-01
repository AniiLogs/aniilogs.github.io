// game-audit: 4238634 2026-12-29 (no new facts: endings and modes as src/index.js names them)
// Run History: every run aLogs captured for a player, on a page of its own (/?view=profile&history=1 and
// /?profile=<id>&history=1), and the newest few on the profile's "Latest runs" card. A tab per mode, the totals of what is
// picked, a search and filters, the runs by day, and each opens in place: result, Battle Data, pictures.
// ?split=<part>&best=1&label=<name> opens a season part's best runs, #run-<id> the page a run is on with it open.
// The server counts, sorts and pages (src/run-totals.js). Loaded after profile.js and shares its names.

const AniiRunHistory = (() => {
  const PAGE_SIZES = [20, 30, 50];
  const MODES = Object.freeze({ interlink: "Interlink", sim: "Sim", eggheist: "Egg Heist", menu: "Menu bests" });
  const SORTS = Object.freeze([["played", "desc", "Newest first"], ["played", "asc", "Oldest first"], ["result", "desc", "Highest score"],
    ["result", "asc", "Lowest score"], ["dps", "desc", "Highest team DPS"], ["dps", "asc", "Lowest team DPS"], ["fight", "asc", "Fight, A to Z"], ["fight", "desc", "Fight, Z to A"]]);
  // The headings over a wide list: [text, its place, what it sorts by]. Pressed again it turns the order round.
  const HEADINGS = Object.freeze([["Played", "when", "played"], ["Fight", "fight", "fight"], ["Party", "leads"], ["Ended", "end"], ["Result", "value", "result"], ["Time", "time"], ["Team DPS", "dps", "dps"]]);
  const sortBy = (key, now) => {
    const first = SORTS.findIndex(([sort]) => sort === key);
    return first === now ? SORTS.findLastIndex(([sort]) => sort === key) : first;
  };
  // How a run ended: [look, words]. A run its leader ended early had every star: cleared (its chip says how). An ending
  // the server isn't sure of has none.
  function ending(run) {
    if (run.kind === "interlink_best") return ["", "Menu best"];
    if (run.kind === "eggheist_season") return ["", "Season rank"];
    if (run.mode === "eggheist") return run.cleared == null ? ["", "Finished"] : run.cleared ? ["won", "Extracted"] : ["lost", "Failed"];
    if (run.mode === "sim") return run.outcome === "failed" ? ["lost", "Defeat"] : run.cleared === false ? ["", "Finished"] : ["won", "Cleared"];
    const known = { cleared: ["won", "Cleared"], "ended-early": ["won", "Cleared"], "time-up": ["lost", "Time up"], invalid: ["lost", "Quit"], unconfirmed: ["", "Finished"] };
    return known[run.outcome] || (run.cleared ? ["won", "Cleared"] : ["", "Finished"]);
  }
  // The party, a line for each player: what the run's cards say and what they went in with (the lineup), by name; one
  // without a name on either side by its seat
  function party(run) {
    // the seat each had, before the ones nobody read go
    const players = (run.players || []).map((player, seat) => ({ player, seat })).filter(({ player }) => player && (player.name || player.avgDps != null));
    const lineup = run.lineup || [];
    if (!players.length) return lineup.filter((entry) => entry?.name || entry?.aniimo).map((entry) => ({ name: entry.name, ai: entry.ai, self: entry.self, entry }));
    const taken = new Set();
    const lines = players.map(({ player }) => {
      const entry = player.name ? lineup.find((seat) => seat?.name === player.name && !taken.has(seat)) : null;
      taken.add(entry);
      return { ...player, entry: entry || null };
    });
    lines.forEach((line, index) => {
      const seat = lineup[players[index].seat];
      if (line.entry || !seat || taken.has(seat) || (line.name && seat.name)) return;
      taken.add(seat);
      Object.assign(line, { entry: seat, name: line.name || seat.name });
    });
    return lines;
  }
  // the Aniimo beside a player's main one, by name: aLogs lists the main one in the team too, and it isn't repeated
  function companions(entry) {
    const names = (entry?.team || []).map((member) => member?.aniimo).filter(Boolean);
    const lead = names.indexOf(entry?.aniimo);
    return names.filter((_, index) => index !== lead);
  }
  // each player's share of the team's damage, in percent, as in the run viewer and on the boards: their Avg DPS / the
  // team's. More than the team's is a misread figure and has none
  function shares(lines, teamDps) {
    return lines.map(({ avgDps }) => (teamDps > 0 && avgDps > 0 && avgDps <= teamDps * 1.005 ? Math.min(1, avgDps / teamDps) * 100 : null));
  }
  // 1 … 4 5 6 … 12, with 0 for a gap
  function pageNumbers(page, pages) {
    const near = [...new Set([1, page - 1, page, page + 1, pages].filter((n) => n >= 1 && n <= pages))].sort((a, b) => a - b);
    return near.flatMap((n, index) => (index && n - near[index - 1] > 1 ? [0, n] : [n]));
  }
  // what the page starts with, from its address
  function fromAddress(search, hash) {
    const params = new URLSearchParams(search);
    const split = /^\d{1,4}$/u.test(params.get("split") || "") ? params.get("split") : "";
    return { split, best: Boolean(split) && params.get("best") === "1", label: split ? String(params.get("label") || "").slice(0, 40) : "",
      open: /^#run-([A-Za-z0-9_-]{1,80})$/u.exec(hash || "")?.[1] || "" };
  }
  return { PAGE_SIZES, MODES, SORTS, HEADINGS, sortBy, ending, party, companions, shares, pageNumbers, fromAddress };
})();
window.AniiRunHistory = AniiRunHistory;

const RUNS_SIZE_KEY = "aniilogs:my-runs:page-size:v1";
const RUNS_SEARCH_WAIT_MS = 250;
const runsPage = document.querySelector("[data-run-history]");
if (HISTORY_VIEW) document.body.classList.add("profile-history-view");

// ---------------------------------------------------------------- a run's row
const RUN_SIGNS = { won: "M9.5 17.5 4 12l1.7-1.7 3.8 3.8L18.3 5.3 20 7Z", lost: "M5 6.4 6.4 5 12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12Z",
  best: "m12 3 2.7 5.6 6.1.8-4.5 4.2 1.2 6L12 16.7 6.5 19.6l1.2-6L3.2 9.4l6.1-.8Z", go: "m9 5 7 7-7 7-1.4-1.4L13.2 12 7.6 6.4Z" };
function runSign(name) {
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("class", `rh-sign is-${name}`);
  path.setAttribute("fill", "currentColor");
  path.setAttribute("d", RUN_SIGNS[name]);
  icon.append(path);
  return icon;
}
const runClock = (run) => (run.clearTimeS > 0 ? clockTime(run.clearTimeS) : "–");
const runDate = (run, options) => (run.playedAt ? new Date(run.playedAt * 1000).toLocaleString(window.AniipediaI18n?.intlLocale, options) : "");
const RUN_HOUR = { hour: "numeric", minute: "2-digit" };
function runTitle(run) {
  if (run.mode === "sim") return run.trialName || "Holo-Battle Sim";
  return run.mode === "eggheist" ? "Egg Heist" : historyTitle(run);
}
function runUnder(run) {
  if (run.mode === "sim") return ["Sim", run.difficulty];
  if (run.mode === "eggheist") return [run.rank?.name, run.kind === "eggheist_season" ? run.seasonLabel || seasonName(run.cycle) : ""];
  return ["Interlink", weekSpan(run.week)];
}
const runValue = (run) => (run.mode === "sim" ? (run.floors != null ? `${run.floors} floors` : "")
  : run.score == null ? "" : `${numberFormat.format(run.score)} ${run.kind === "eggheist_season" ? "rank points" : "pts"}`);
// the Aniimo each player led with, as faces: only where the list is wide
function runLeads(run) {
  const list = element("span", "rh-leads");
  list.setAttribute("aria-hidden", "true");
  const leads = (run.lineup || []).map((entry) => entry?.aniimo).filter(Boolean);
  if (leads.length) void aniimoByName().then((icons) => {
    for (const name of leads) if (icons.get(name)) list.append(aniimoFace(icons.get(name)));
  });
  return list;
}
let namedAniimo = null;
function aniimoByName() {
  namedAniimo ||= aniimoForms().then((forms) => {                     // profile-page.js; a species' first form
    const icons = new Map();
    for (const { name, path } of forms.values()) if (path && !icons.has(name)) icons.set(name, path);
    return icons;
  });
  return namedAniimo;
}
// day: under a day's heading the time alone, else the date too. tag: a button that opens it, or a link to it
function runRow(run, tag, { day = false } = {}) {
  const row = element(tag, "rh-run");
  const when = element("span", "rh-when");
  if (!day) when.append(element("span", "", runDate(run, { month: "short", day: "numeric" })), " ");
  when.append(element("span", "", runDate(run, RUN_HOUR)));
  const words = element("span", "rh-fight");
  const under = element("small");
  under.append(...facts(runUnder(run)));
  words.append(element("strong", "", runTitle(run)), under);
  if (!day && run.playedAt) {                                          // on a phone, where the date has no column: the day, for an Interlink run instead of its week
    const on = element("small", "rh-on");
    on.append(...facts([...(run.mode === "interlink" ? ["Interlink"] : runUnder(run)), shortDate(run.playedAt)]));
    under.className = "rh-off";
    words.append(on);
  }
  const [look, text] = AniiRunHistory.ending(run);
  const end = element("span", `rh-end${look ? ` is-${look}` : ""}`);
  if (look) end.append(runSign(look));
  end.append(element("span", "", text));
  if (run.best) {
    const mark = element("span", "rh-best");
    mark.title = "Personal Best: this player's best of this boss and week";
    mark.append(runSign("best"), element("span", "", "PB"));
    end.append(mark);
  }
  const value = element("span", "rh-value");
  value.append(element("b", "", runValue(run)));
  if (run.mode === "interlink" && run.stars != null) value.append(interlinkStars(run.stars));
  const timed = run.kind === "interlink_run" || run.kind === "sim_run";
  const dps = element("span", "rh-dps");
  if (run.teamDps > 0) dps.append(element("b", "", numberFormat.format(Math.round(run.teamDps))), " ", element("small", "", "DPS"));
  row.append(when, runFace(run), words, runLeads(run), end, value, element("span", "rh-time", timed ? runClock(run) : ""), dps, runSign("go"));
  return row;
}

// ---------------------------------------------------------------- an opened run
function runTile(value, label, extra = null) {
  const tile = element("li");
  const strong = element("strong");
  strong.append(...[].concat(value));
  tile.append(strong, element("small", "", label));
  if (extra) tile.append(extra);
  return tile;
}
function runTiles(...tiles) {
  const list = element("ul", "pp-tiles");
  list.append(...tiles.filter(Boolean));
  return list;
}
function runResultTiles(run) {
  const count = (value) => numberFormat.format(value);
  if (run.mode === "sim") return runTiles(runTile(runClock(run), "Time"), run.floors != null && runTile(count(run.floors), "Floors"), run.difficulty && runTile(run.difficulty, "Difficulty"));
  if (run.mode === "eggheist") return runTiles(run.score != null && runTile(count(run.score), run.kind === "eggheist_season" ? "Rank points" : "Score"), run.rank?.name && runTile(run.rank.name, "Rank"));
  return runTiles(run.stars != null && runTile(count(run.stars), "Stars"), run.score != null && runTile(count(run.score), "Score"), run.kind === "interlink_run" && runTile(runClock(run), "Time"));
}
function runPlayer(line, index, run) {
  const name = element("span", "rh-player");
  let who = document.createTextNode(line.name || `Player ${index + 1}`);
  if (line.profileId && !line.ai && line.name) {
    who = element("a", "", line.name);
    who.href = profileHref({ profile: line.profileId });
  }
  const strong = element("strong");
  if (line.name) strong.dataset.i18nSkip = "";
  strong.append(who);
  name.append(strong);
  if (line.ai) name.append(element("span", "history-chip is-ai", "AI"));
  if (line.self && run.credited) name.append(element("span", "history-chip is-self", "captured it"));
  return name;
}
function runMain(entry) {
  const cell = element("span", "rh-main");
  if (!entry?.aniimo) return cell;
  const face = element("span", "pp-face");
  face.hidden = true;
  void aniimoByName().then((icons) => { if (icons.get(entry.aniimo)) face.replaceWith(aniimoFace(icons.get(entry.aniimo))); });
  const words = element("span");
  const name = element("b");
  name.append(aniimoNameLink(entry.aniimo));                      // profile.js: the name is the link to its Aniilog page
  words.append(name);
  const more = [Number.isInteger(entry.aniimoLevel) ? `Lv ${entry.aniimoLevel}` : "", Number.isInteger(entry.cp) ? `CP ${numberFormat.format(entry.cp)}` : ""].filter(Boolean);
  if (more.length) words.append(element("small", "", more.join(" · ")));
  cell.append(face, words);
  return cell;
}
// Battle Data: each player's numbers beside what they went in with. A number nobody read is "–", never 0.
function runBattle(run) {
  const lines = AniiRunHistory.party(run);
  if (!lines.length) return [element("p", "history-empty", run.kind === "interlink_best" ? "Not on the menu" : "No party read for this run.")];
  const share = AniiRunHistory.shares(lines, run.teamDps);
  const read = lines.some((line) => ["avgDps", "breakValue", "damageTaken", "heal"].some((key) => line[key] != null));
  const mains = lines.some((line) => line.entry?.aniimo);
  const table = element("ul", `rh-battle${read ? "" : " is-names"}`);
  const head = element("li", "rh-battle-head");
  head.setAttribute("aria-hidden", "true");
  head.append(...["Player", "Main Aniimo", "With", ...(read ? ["Avg DPS", "Total Damage", "BREAK", "Damage Taken", "Healing"] : [])].map((label) => element("span", "", label)));
  if (mains || read) table.append(head);
  lines.forEach((line, index) => {
    const item = element("li");
    const cell = (label, value, node = null) => {
      const box = element("span", "rh-cell");
      box.append(element("small", "rh-label", label), node || element("b", "", value == null ? "–" : numberFormat.format(Math.round(value))));
      return box;
    };
    const team = element("span", "rh-with");
    const others = AniiRunHistory.companions(line.entry);
    if (others.length) team.append(element("small", "rh-label", "With"), ...others.flatMap((name, at) => [at ? ", " : "", aniimoNameLink(name)]));
    item.append(runPlayer(line, index, run), runMain(line.entry), team);
    if (read) {
      const dps = cell("Avg DPS", line.avgDps);
      if (share[index] != null) dps.append(" ", element("small", "", `${share[index].toLocaleString(window.AniipediaI18n?.intlLocale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`));
      const damage = battleTotalDamage(line, run);                     // profile.js
      const total = cell("Total Damage", null, element("b", "", damage ? `${damage.exact ? "" : "≈ "}${numberFormat.format(damage.value)}` : "–"));
      if (damage) total.title = damage.tip;
      item.append(dps, total, cell("BREAK", line.breakValue), cell("Damage Taken", line.damageTaken), cell("Healing", line.heal));
    }
    table.append(item);
  });
  const nodes = [element("h4", "", read ? "Battle Data" : "Party"), table];
  const extra = element("p", "rh-extra");
  const add = (label, ...value) => { const box = element("span"); box.append(element("b", "", label), " ", ...value); extra.append(box); };
  if (run.teamDps > 0) add("Team avg DPS", numberFormat.format(Math.round(run.teamDps)));
  const buffGroups = run.mode === "interlink" && window.AniilogsBuffs ? window.AniilogsBuffs.groups(run.buffs || []) : run.buffs?.length ? [{ label: "Buffs", buffs: run.buffs }] : [];
  for (const group of buffGroups) add(group.label, ...facts(group.buffs.map((buff) => {
    const name = element("span", "", buff.name);
    return Number.isInteger(buff.level) ? `${name.textContent} Lv ${buff.level}` : name;
  })));
  if (extra.childElementCount) nodes.push(extra);
  return nodes;
}
// The pictures, small; each opens in the run viewer (proof-viewer.js)
function runPictures(run) {
  if (run.proofPrunedAt) return [element("p", "history-empty", "The pictures of this run are no longer kept (it isn't a best; pictures of other runs are kept 90 days). Its numbers stay.")];
  const gizmos = Number(run.gizmoShots) || 0;
  const shots = [["summary", "Result", run.hasEvidence], ["battle", run.kind === "eggheist_match" ? "Rank summary" : "Battle Data", run.hasBattleEvidence],
    ["party", "Party", run.hasPartyScreen], ["gizmo1", "Gizmos", gizmos > 0]].filter(([, , has]) => has);
  if (!shots.length) return [element("p", "history-empty", "No pictures with this run.")];
  const box = element("section");
  const list = element("ul", "rh-pictures");
  for (const [shot, label] of shots) {
    const item = element("li");
    const button = element("button");
    const picture = element("img");
    button.type = "button";
    picture.alt = "";
    picture.loading = "lazy";
    picture.decoding = "async";
    picture.addEventListener("error", () => { item.remove(); box.hidden = !list.childElementCount; }, { once: true });
    picture.dataset.src = `${API_URL}/leaderboard/submissions/${encodeURIComponent(run.submissionId)}/evidence${shot === "summary" ? "" : `?shot=${shot}`}`;
    // a hidden run's pictures are its sender's and staff's only: asked for with the sign-in, which an img can't send
    if (run.hidden) void loadHiddenPicture(picture); else picture.src = picture.dataset.src;
    button.append(picture, element("span", "", label));
    button.addEventListener("click", () => window.AniilogsProof?.open(run.submissionId, run.check, run.menuProofId || null, { shot }));
    item.append(button);
    list.append(item);
  }
  box.append(element("h4", "", "Pictures"), list);
  return [box];
}
function runActions(run) {
  const row = element("div", "rh-actions");
  const note = element("span", "rh-note");
  note.setAttribute("role", "status");
  // anyone can open a run's link but a hidden one's, or one that is on no board
  if (!run.hidden && !["invalid", "failed"].includes(run.outcome) && /_(?:run|match)$/u.test(run.kind)) {
    const copy = element("button", "profile-tool-button", "Copy link");
    copy.type = "button";
    copy.addEventListener("click", async () => {
      const link = `${window.location.origin}/leaderboard/?run=${encodeURIComponent(run.submissionId)}`;
      try { await navigator.clipboard.writeText(link); note.textContent = "Link copied"; } catch { note.textContent = link; }
    });
    const talk = element("button", "profile-tool-button", "Comments");
    talk.type = "button";
    talk.addEventListener("click", () => window.AniilogsProof?.open(run.submissionId, run.check, run.menuProofId || null, { tab: "comments" }));
    row.append(copy, talk, note);
  }
  return row;
}
function runDetails(run) {
  const box = element("div", "rh-details");
  box.id = `run-details-${run.submissionId}`;
  if (run.playedAt) box.append(element("p", "rh-played", runDate(run, { weekday: "short", month: "short", day: "numeric", year: "numeric", ...RUN_HOUR })));
  const chips = element("p", "history-chips");
  chips.append(...historyChips(run));
  if (chips.childElementCount) box.append(chips);
  const result = runResultTiles(run);
  if (result.childElementCount) box.append(element("h4", "", "Result"), result);
  box.append(...runBattle(run), ...runPictures(run), runActions(run));
  return box;
}

// ---------------------------------------------------------------- the page
const runsNow = { path: "", publicId: "", isPublic: false, started: false, mode: "", split: "", label: "", best: false, boss: "", cycle: "", q: "", sort: 0, page: 1, size: 20,
  open: "", find: "", filters: null, drawn: "", request: 0, timer: 0, more: false };
function runsSize() {
  try {
    const saved = Number(window.localStorage.getItem(RUNS_SIZE_KEY));
    return AniiRunHistory.PAGE_SIZES.includes(saved) ? saved : 20;
  } catch { return 20; }
}
const runsWhoSees = (isPublic) => (isPublic ? "Public: visitors to your profile see this list too" : "Private: only you see this list. Change it in Edit profile.");
const runsPart = (name) => runsPage.querySelector(`[data-rh-${name}]`);
// ?split, label and best are the season part that is picked; #run-<id> is the open run
function runsAddress() {
  const next = new URLSearchParams(window.location.search);
  for (const key of RUNS_ADDRESS) next.delete(key);
  if (runsNow.split) {
    next.set("split", runsNow.split);
    if (runsNow.best) next.set("best", "1");
    const label = runsNow.filters?.seasons?.find((item) => item.value === runsNow.split)?.label || runsNow.label;
    if (label) next.set("label", label);
  }
  window.history.replaceState(null, "", `/?${next}${runsNow.open ? `#run-${runsNow.open}` : ""}`);
}
const RUNS_ALL = Object.freeze({ q: "", mode: "", split: "", boss: "", cycle: "", best: false });
function pickRuns(values) {
  Object.assign(runsNow, { page: 1, open: "", find: "" }, values);
  runsAddress();
  drawRunsControls();
  void loadRuns();
}
function runsSelect(name, label, options, value, put) {
  const field = element("label", "rh-field");
  const select = element("select");
  select.name = name;
  for (const [id, text] of options) {
    const option = element("option", "", text);
    option.value = id;
    option.selected = String(id) === String(value);
    select.append(option);
  }
  select.addEventListener("change", () => put(select.value));
  field.append(element("span", "", label), select);
  return field;
}
// what the page looks like before the first answer: the way back, the title, who sees it, the search
function drawRunsFrame(name) {
  const back = element("a", "rh-back");
  back.href = historyLink(false);
  const who = element("span", "", name);
  if (name) who.dataset.i18nSkip = ""; else who.textContent = "Back to the profile";
  back.append(runSign("go"), who);
  const title = element("h2", "", "Run History");
  title.id = "run-history-title";
  const head = element("div", "rh-head");
  head.append(title);
  runsPage.replaceChildren(back, head);
  return head;
}
// The link of what the page shows, for anyone: without what only this window has (?embed=app, ?as=visitor)
function runsShareUrl() {
  const now = new URLSearchParams(window.location.search);
  const kept = new URLSearchParams();
  for (const key of ["profile", "history", ...RUNS_ADDRESS]) if (now.has(key)) kept.set(key, now.get(key));
  return `${window.location.origin}/?${kept}${window.location.hash}`;
}
function runsShare() {
  const share = element("div", "rh-share");
  const button = element("button", "profile-tool-button", "Copy link");
  button.type = "button";
  const url = element("span", "rh-share-url");
  url.dataset.i18nSkip = "";
  url.hidden = true;
  const note = element("span", "rh-share-note");
  note.setAttribute("role", "status");
  button.addEventListener("click", () => { url.textContent = runsShareUrl(); void copyLink(url, note); });
  share.append(note, button, url);
  return share;
}
function drawRunsPage(name) {
  const head = drawRunsFrame(name);
  if (runsNow.publicId || runsNow.isPublic) head.append(runsShare());    // a list only its owner sees has no link
  const note = element("p", "rh-note", runsNow.publicId
    ? "Every run aLogs captured for this player, newest first, including runs a teammate's app captured with them in the party."
    : runsWhoSees(runsNow.isPublic));
  const part = (tag, id, className) => { const node = element(tag, className); node.dataset[`rh${id[0].toUpperCase()}${id.slice(1)}`] = ""; return node; };
  const modes = part("div", "modes", "rh-modes");
  modes.hidden = true;                                                 // until the first answer says which modes there are
  modes.setAttribute("role", "group");
  modes.setAttribute("aria-label", "Mode");
  const search = element("label", "rh-field rh-search");
  const input = element("input");
  input.type = "search";
  input.placeholder = "Boss, teammate, mode or date";
  input.autocomplete = "off";
  input.maxLength = 200;
  input.setAttribute("enterkeyhint", "search");
  input.addEventListener("input", () => {
    clearTimeout(runsNow.timer);
    runsNow.timer = setTimeout(() => { Object.assign(runsNow, { q: input.value.trim(), page: 1, open: "", find: "" }); runsAddress(); void loadRuns(); }, RUNS_SEARCH_WAIT_MS);
  });
  search.append(element("span", "", "Search"), input);
  const more = part("button", "more", "profile-tool-button rh-more");
  more.type = "button";
  more.hidden = true;
  more.setAttribute("aria-controls", "run-history-filters");
  more.append(element("span", "", "Filters"), element("b", "rh-picked"));
  more.addEventListener("click", () => { runsNow.more = !runsNow.more; drawRunsControls(); });
  const filters = part("div", "filters", "rh-filters");
  filters.id = "run-history-filters";
  const tools = element("div", "rh-tools");
  tools.append(search, more, filters);
  const status = part("p", "status", "rh-status");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.tabIndex = -1;                                                // where the keyboard goes on when the button it pressed is gone
  const pager = part("nav", "pager", "rh-pager");
  pager.setAttribute("aria-label", "Pages");
  const scope = part("p", "scope", "rh-scope");
  scope.hidden = true;
  runsPage.append(note, modes, part("div", "totals", "rh-totals"), scope, tools, status, part("div", "list", "rh-list"), pager);
  drawRunsControls();
}
function drawRunsControls() {
  const { filters, mode, more } = runsNow;
  if (!filters) return;
  const modes = [["", "All"], ...Object.entries(AniiRunHistory.MODES).filter(([id]) => filters.modes.some((item) => item.value === id && item.count))];
  runsPart("modes").hidden = modes.length < 3;
  runsPart("modes").replaceChildren(...modes.map(([id, label]) => {
    const button = element("button", "", label);
    button.type = "button";
    button.dataset.mode = id;
    button.setAttribute("aria-pressed", String(id === mode));
    button.addEventListener("click", () => {
      pickRuns({ mode: id, boss: "", cycle: "", split: "", best: false });
      runsPart("modes").querySelector(`[data-mode="${id}"]`).focus();
    });
    return button;
  }));
  // seasons, weeks and bosses are Holo-Battle Interlink's
  const interlink = !mode || mode === "interlink" || mode === "menu";
  const fields = [];
  const put = (key) => (value) => { pickRuns({ [key]: value }); runsPart("filters").querySelector(`select[name="${key}"]`)?.focus(); };
  const counted = (text, count) => `${inLanguage(text)} (${numberFormat.format(count)})`;
  if (interlink && filters.seasons?.length) fields.push(runsSelect("split", "Season", [["", "All seasons"], ...filters.seasons.map(({ value, label, count }) => [value, counted(label, count)])],
    runsNow.split, (value) => { pickRuns({ split: value, cycle: "" }); runsPart("filters").querySelector('select[name="split"]')?.focus(); }));
  if (interlink && filters.weeks?.length) fields.push(runsSelect("cycle", "Week", [["", "All weeks"], ...filters.weeks.map((week) => [week.value, counted(weekSpan(week) || `Week ${week.value}`, week.count)])], runsNow.cycle, put("cycle")));
  if (interlink && filters.bosses?.length) fields.push(runsSelect("boss", "Boss", [["", "All bosses"], ...filters.bosses.map(({ id, name, count }) => [id, counted(name || id, count)])], runsNow.boss, put("boss")));
  fields.push(runsSelect("sort", "Sort by", AniiRunHistory.SORTS.map(([, , label], index) => [index, label]), runsNow.sort, (value) => put("sort")(Number(value))));
  fields.push(runsSelect("size", "Per page", AniiRunHistory.PAGE_SIZES.map((size) => [size, String(size)]), runsNow.size, (value) => {
    try { window.localStorage.setItem(RUNS_SIZE_KEY, value); } catch { /* not remembered */ }
    put("size")(Number(value));
  }));
  if (interlink && mode !== "menu") {
    const only = element("label", "rh-only");
    const box = element("input");
    box.type = "checkbox";
    box.name = "best";
    box.checked = runsNow.best;
    box.addEventListener("change", () => { pickRuns({ best: box.checked }); runsPart("filters").querySelector('[name="best"]')?.focus(); });
    only.append(box, element("span", "", "Best runs only"));
    fields.push(only);
  }
  runsPart("filters").replaceChildren(...fields);
  runsPart("filters").classList.toggle("is-open", more);
  runsPart("more").setAttribute("aria-expanded", String(more));
  const picked = [runsNow.split, runsNow.cycle, runsNow.boss, runsNow.best].filter(Boolean).length;
  runsPart("more").querySelector("b").textContent = picked ? String(picked) : "";
  // best runs: what these are, and the way back to all of them
  const scope = runsPart("scope");
  scope.hidden = !runsNow.best;
  if (!runsNow.best) return;
  const season = filters.seasons?.find((item) => item.value === runsNow.split)?.label || runsNow.label;
  const all = element("button", "", "Show all runs");
  all.type = "button";
  all.addEventListener("click", () => { pickRuns({ split: "", best: false }); runsPart("status").focus({ preventScroll: true }); });
  scope.replaceChildren(element("strong", "", runsNow.split && season ? `Best runs of ${season}` : "Best runs"), " ",
    element("span", "", "(each boss's best of each week, as the season total counts them) ·"), " ", all);
}
function drawRunsTotals(totals) {
  if (!totals) { runsPart("totals").replaceChildren(); return; }       // a server that doesn't count them: no numbers, not 0
  const { runs = 0, cleared = 0, best = 0, teamDps = null } = totals;
  const count = (value) => numberFormat.format(value);
  runsPart("totals").replaceChildren(runTiles(runTile(count(runs), "Runs"), runTile(count(cleared), "Cleared"), runTile(count(best), "Best runs"),
    runTile(teamDps > 0 ? count(Math.round(teamDps)) : "–", "Best team DPS")));
}
function runItem(run, day) {
  const item = element("li");
  item.id = `run-${run.submissionId}`;
  const row = runRow(run, "button", { day });
  row.type = "button";
  const show = (open) => {
    item.classList.toggle("is-open", open);
    row.setAttribute("aria-expanded", String(open));
    const details = item.querySelector(":scope > .rh-details");
    if (!open) { details?.remove(); row.removeAttribute("aria-controls"); return; }
    if (details) return;
    item.append(runDetails(run));
    row.setAttribute("aria-controls", `run-details-${run.submissionId}`);
  };
  item.showRun = show;
  row.addEventListener("click", () => {
    const open = !item.classList.contains("is-open");
    for (const other of runsPart("list").querySelectorAll("li.is-open")) if (other !== item) other.showRun(false);
    show(open);
    runsNow.open = open ? run.submissionId : "";
    runsAddress();
    // one closed above it: the row stays in sight
    if (open && item.getBoundingClientRect().top < 70) item.scrollIntoView({ block: "start", behavior: "instant" });
  });
  item.append(row);
  show(run.submissionId === runsNow.open);
  return item;
}
// the headings over the columns, where the list is wide (profile-runs.css)
function runHeadings() {
  const row = element("div", "rh-heads");
  const { SORTS, HEADINGS, sortBy } = AniiRunHistory;
  const [sort, order] = SORTS[runsNow.sort];
  row.append(...HEADINGS.map(([label, place, key]) => {
    const head = element(key ? "button" : "span", `is-${place}`, label);
    if (!key) return head;
    const next = sortBy(key, runsNow.sort);
    head.type = "button";
    head.dataset.sort = key;
    head.title = SORTS[next][2];
    head.setAttribute("aria-pressed", String(key === sort));
    if (key === sort) head.dataset.order = order;
    head.addEventListener("click", () => pickRuns({ sort: next }));
    return head;
  }));
  return row;
}
function drawRunsList(answer) {
  const byDay = AniiRunHistory.SORTS[runsNow.sort][0] === "played";
  const held = document.activeElement?.closest(".rh-heads") ? document.activeElement.dataset.sort : "";
  const nodes = answer.runs.length ? [runHeadings()] : [];
  let day = null;
  let list = null;
  for (const run of answer.runs) {
    if (!list || (byDay && run.day !== day)) {
      day = run.day;
      if (byDay && day) {
        const head = element("h3", "rh-day");
        const { runs = 0, cleared = 0 } = answer.days?.[day] || {};
        head.append(element("span", "", new Date(`${day}T12:00:00`).toLocaleDateString(window.AniipediaI18n?.intlLocale, { weekday: "short", month: "short", day: "numeric", year: "numeric" })),
          element("small", "", `${runs} run${runs === 1 ? "" : "s"}, ${cleared} cleared`));
        nodes.push(head);
      }
      list = element("ul", "rh-runs");
      nodes.push(list);
    }
    list.append(runItem(run, byDay));
  }
  runsPart("list").replaceChildren(...nodes);
  if (held) runsPart("list").querySelector(`[data-sort="${held}"]`)?.focus({ preventScroll: true });
}
function drawRunsPager(page, pages) {
  const pager = runsPart("pager");
  pager.hidden = pages <= 1;
  const go = (label, target, off = false) => {
    const button = element("button", "", label);
    button.type = "button";
    button.disabled = off;
    if (target === page && !off) button.setAttribute("aria-current", "page");
    button.addEventListener("click", () => {
      if (target === page) return;
      Object.assign(runsNow, { page: target, open: "", find: "" });
      runsAddress();
      void loadRuns().then(() => {
        runsPart("status").focus({ preventScroll: true });
        runsPart("status").scrollIntoView({ block: "start", behavior: "instant" });
      });
    });
    return button;
  };
  pager.replaceChildren(go("Previous", page - 1, page <= 1),
    ...AniiRunHistory.pageNumbers(page, pages).map((n) => (n ? go(String(n), n) : element("span", "", "…"))), go("Next", page + 1, page >= pages));
}
async function loadRuns() {
  const [sort, order] = AniiRunHistory.SORTS[runsNow.sort];
  // the days are this browser's: by its time zone, or by today's offset where the server doesn't know that zone
  const params = new URLSearchParams({ page: String(runsNow.page), limit: String(runsNow.size), tz: String(-new Date().getTimezoneOffset()),
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone || "", sort, order });
  for (const key of ["mode", "split", "boss", "cycle"]) if (runsNow[key]) params.set(key, runsNow[key]);
  if (runsNow.best) params.set("best", "1");
  if (runsNow.find) params.set("run", runsNow.find);
  if (window.AniilogsSearch.parts(runsNow.q).length) params.set("q", searchInEnglish(runsNow.q, (runsNow.filters?.bosses || []).map((boss) => boss.name).filter(Boolean), inLanguage));
  const request = ++runsNow.request;
  const status = runsPart("status");
  runsPage.classList.add("is-loading");
  if (!runsNow.filters) status.textContent = "Loading…";
  try {
    const answer = await fetchHistory(params);
    if (request !== runsNow.request) return;             // a newer pick is on its way
    const total = Number(answer.total) || 0;
    const pages = Number(answer.pages) || 1;
    if (!answer.runs.length && total && runsNow.page > pages) { runsNow.page = pages; void loadRuns(); return; }       // the list got shorter
    runsNow.page = Number(answer.page) || 1;
    // drawn again only when they changed: an open list or the keyboard's place in them stays
    const drawn = answer.filters ? JSON.stringify(answer.filters) : runsNow.drawn;
    if (drawn !== runsNow.drawn) { Object.assign(runsNow, { filters: answer.filters, drawn }); drawRunsControls(); }
    const picked = ["mode", "split", "boss", "cycle", "best", "q"].some((key) => params.has(key));
    const nothing = !answer.runs.length && !picked;
    for (const name of ["totals", "filters", "more"]) runsPart(name).hidden = nothing;
    runsPage.querySelector(".rh-search").hidden = nothing;
    drawRunsTotals(answer.totals);
    drawRunsList(answer);
    drawRunsPager(runsNow.page, pages);
    const first = (runsNow.page - 1) * (Number(answer.pageSize) || runsNow.size) + 1;
    status.textContent = answer.runs.length
      ? `${numberFormat.format(first)}–${numberFormat.format(first + answer.runs.length - 1)} of ${numberFormat.format(total)} run${total === 1 ? "" : "s"}`
      : nothing ? "No runs captured yet. aLogs adds every run it sees here." : "No runs match these filters.";
    if (!answer.runs.length && picked) {
      const clear = element("button", "profile-tool-button", "Clear the filters");
      clear.type = "button";
      clear.addEventListener("click", () => { runsPage.querySelector(".rh-search input").value = ""; pickRuns(RUNS_ALL); });
      runsPart("list").replaceChildren(clear);
    }
    if (runsNow.find) document.getElementById(`run-${runsNow.find}`)?.scrollIntoView({ block: "start", behavior: "instant" });
    runsNow.find = "";
  } catch {
    if (request !== runsNow.request) return;
    // nothing of the last pick stays under the new one's name; the page asked for can be asked for again
    for (const name of ["totals", "pager"]) runsPart(name).replaceChildren();
    const again = element("button", "profile-tool-button", "Try again");
    again.type = "button";
    again.addEventListener("click", () => void loadRuns());
    runsPart("list").replaceChildren(again);
    status.textContent = "The runs couldn't be loaded right now.";
  } finally {
    if (request === runsNow.request) runsPage.classList.remove("is-loading");
  }
}

// ---------------------------------------------------------------- the card on the profile
const RUNS_ON_CARD = 5;                              // Overview shows the first three (profile-runs.css)
async function loadLatestRuns() {
  const body = overviewBody("history");
  if (!body.childElementCount) body.replaceChildren(element("p", "", "Loading…"));
  try {
    const { runs = [], filters } = await fetchHistory(new URLSearchParams({ limit: String(RUNS_ON_CARD) }));
    const link = (run = null) => {
      const { pathname, search } = new URL(historyLink(true), window.location.origin);
      return `${pathname}${AniiProfileTabs.address(search, "overview")}${run ? `#run-${run.submissionId}` : ""}`;
    };
    const list = element("ul", "rh-runs is-card");
    list.append(...runs.map((run) => {
      const item = element("li");
      const row = runRow(run, "a");
      row.href = link(run);
      item.append(row);
      return item;
    }));
    const total = (filters?.modes || []).filter((mode) => mode.value !== "menu").reduce((sum, mode) => sum + mode.count, 0);
    const all = element("a", "profile-tool-button rh-all", total > 1 ? `Run History, all ${numberFormat.format(total)} runs` : "Run History");
    all.href = link();
    body.replaceChildren(...(runs.length ? [list, all] : [element("p", "", "No runs captured yet. aLogs adds every run it sees here.")]));
    window.hideEmptyRuns?.(!runs.length);            // profile-page.js
  } catch {
    body.replaceChildren(element("p", "", "The runs couldn't be loaded right now."));
  }
}
// profile.js, once the profile is here. allowed: this visitor may see the runs
function showRuns({ publicId, name, isPublic, allowed }) {
  historyPath = publicId ? `/profiles/${encodeURIComponent(publicId)}/history` : "/profile/history";
  Object.assign(runsNow, { publicId, isPublic });
  if (HISTORY_VIEW) {
    runsPage.hidden = false;
    if (!allowed) { drawRunsFrame(name); runsPage.append(element("p", "", "This player keeps their runs private.")); return; }
    if (runsNow.started) return;
    const { split, best, label, open } = AniiRunHistory.fromAddress(window.location.search, window.location.hash);
    Object.assign(runsNow, { started: true, split, best, label, open, find: open, size: runsSize() });
    drawRunsPage(name);
    void loadRuns();
    // another run's address put into this page: that run, whatever was picked
    window.addEventListener("hashchange", () => {
      const { open: asked } = AniiRunHistory.fromAddress("", window.location.hash);
      if (!asked || asked === runsNow.open) return;
      runsPage.querySelector(".rh-search input").value = "";
      pickRuns({ ...RUNS_ALL, open: asked, find: asked });
    });
    return;
  }
  // the owner reads on their card who else sees it
  const card = profileOverview.querySelector('[data-overview-panel="history"]');
  card.querySelector("[data-history-visibility]")?.remove();
  if (!allowed) return;
  if (!publicId) {
    const note = element("p", "history-visibility", runsWhoSees(isPublic));
    note.dataset.historyVisibility = "";
    card.querySelector("h3").after(note);
  }
  void loadLatestRuns();
}
