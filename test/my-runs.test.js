import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFileSync(resolve(import.meta.dirname, "..", path), "utf8").replaceAll("\r\n", "\n");
const home = read("public/index.html");
const boards = read("public/leaderboard/index.html");
const app = read("public/app.js") + read("public/profile.js");
const runs = read("public/profile-runs.js");
const context = { window: {}, URLSearchParams };
vm.runInNewContext(runs.split("const RUNS_SIZE_KEY")[0], context);
const history = context.window.AniiRunHistory;
const plain = (value) => JSON.parse(JSON.stringify(value));
const viewer = read("public/proof-viewer.js");
const viewerStyles = read("public/proof-viewer.css");
const leaderboard = read("public/leaderboard/leaderboard.js");

test("My runs: one proof viewer, shared by the leaderboards and the profile, loaded before either page's script", () => {
  for (const [page, script] of [[home, "/app.js"], [boards, "/leaderboard/leaderboard.js"]]) {
    const shared = page.indexOf('<script src="/proof-viewer.js');
    assert.ok(shared > 0 && shared < page.indexOf(`<script src="${script}`), script);
    assert.match(page, /<link rel="stylesheet" href="\/proof-viewer\.css\?v=/u);
  }
  assert.match(viewer, /window\.AniilogsProof = Object\.freeze\(\{ open: openProof, button: proofButton, checkBadge, partyPanel, allowDelete, allowModerate, readLeads, totalDamage \}\)/u);
  // the viewer opens on a click only, never when the pointer passes over the icon; its check badge sits after the tabs
  assert.doesNotMatch(viewer, /pointerenter|HOVER_OPEN_MS|hoverTimer/u);
  assert.match(viewerStyles, /\.lb-proof-tabs \.lb-check \{[^}]*margin-left: 2px;/u);
  // the menu picture beside the run's, and a menu best's run beside it
  assert.match(viewer, /label: "Menu"/u);
  assert.match(viewer, /details\.runProof/u);
  // which fight the run is, over the pictures, from the API's fight; every page loads this version of the viewer
  assert.match(viewer, /const fight = fightLine\(details\.fight \|\| run\?\.fight\);/u);
  for (const page of [home, boards]) {
    assert.match(page, /<link rel="stylesheet" href="\/proof-viewer\.css\?v=0.2.21-second-check">/u);
    // its Comments tab (comments.js) loads just before it
    assert.match(page, /<script src="\/party-portraits\.js\?v=0\.1\.3-store-leads" defer><\/script>\s*<script src="\/comments\.js\?v=0\.1\.2-bell" defer><\/script>\s*<script src="\/proof-viewer\.js\?v=0.2.37-lost-sim-runs" defer><\/script>/u);
  }
  // the leaderboards use it rather than a copy of their own
  assert.doesNotMatch(leaderboard, /async function openProof/u);
  assert.match(leaderboard, /const proofViewer = window\.AniilogsProof;/u);
});

test("the viewer's Fight tab (staff only): one tab for all the fight's pictures, each opened full size on a click", () => {
  // the fight pictures the API lists (for staff alone) go together into one "Fight" tab with a count, after the others
  assert.match(viewer, /\? "Fight" : "Proof file",\s+fight: fights\.map/u);
  assert.match(viewer, /class: "lb-fight-count"/u);
  // the note, the strip of buttons with the time into the fight, the alt text, a click to open and a way back
  assert.match(viewer, /moments of the fight, each taken right after the biggest hit of that part\. The numbers are this player's own hits\./u);
  assert.match(viewer, /`Fight picture \$\{i \+ 1\} of \$\{shots\.length\}`/u);
  assert.match(viewer, /class: "lb-fight-shot", title: "Open full size", onclick: \(\) => single\(i\)/u);
  assert.match(viewer, /text: "← Back to all"/u);
  assert.doesNotMatch(viewer, /mouseover|mouseenter|pointerover/u);
  // the pictures come through the signed-in fetch (the API answers staff only)
  assert.match(viewer, /const load = \(img, shot\) => proofImage\(picture\.id, shot\.shot\)/u);
  for (const rule of ["lb-fight-note", "lb-fight-strip", "lb-fight-shot", "lb-fight-time"]) assert.match(viewerStyles, new RegExp(`\\.${rule} \\{`, "u"));
  // the fight log: the tab also for a log alone, its figures, a note, the download through the signed-in fetch
  assert.match(viewer, /\["Game clock against real time", clockRate\]/u);
  assert.match(viewer, /text: "Download the fight log"/u);
  assert.match(viewer, /const shot = options\.shot \|\| "fightlog";/u);
  assert.match(viewer, /await apiFetch\(`\/leaderboard\/submissions\/\$\{encodeURIComponent\(id\)\}\/evidence\?shot=\$\{shot\}`\)/u);
  assert.match(viewerStyles, /\.lb-fight-log-figure dd \{[^}]*font-variant-numeric: tabular-nums;/u);
  // the proof file (issue 129): the same tab once the pictures are gone, its summary and a download of the file
  assert.match(viewer, /fights\.length \|\| list\.fightLog \|\| simLogs\.length \|\| list\.record \?/u);
  assert.match(viewer, /picture\.record \? proofRecordPanel\(picture\.id, picture\.record\) : null/u);
  assert.match(viewer, /text: "Download the proof file"/u);
  assert.match(viewer, /evidence\?shot=record`\)/u);
  assert.match(viewer, /const download = stats && log\.download !== false \?/u);
  // a Holo-Battle Sim run: the run's levels, the pictures under their level and boss, each fight's log with its own download
  assert.match(viewer, /picture\.fight\.some\(\(shot\) => Number\.isInteger\(shot\.of\) \|\| Number\.isInteger\(shot\.level\)\)\) \{ simFightPanel\(body, picture, current, clips\); return; \}/u);
  assert.match(viewer, /name: fight\?\.name \|\| `Fight \$\{of\}`/u);
  assert.match(viewer, /fightLogPanel\(picture\.id, log, \{ shot: `fightlog\$\{log\.n\}`, title: `\$\{title\(group\)\} log` \}\)/u);
  assert.match(viewerStyles, /\.lb-sim-title \{/u);
  // the clips of the fight: the same tab, muted, through the signed-in fetch
  assert.match(viewer, /proofImage\(picture\.id, `clip\$\{clip\.n\}`\)/u);
  assert.match(viewer, /video\.muted = true;/u);
});

test("Run History: the server counts, sorts and pages; 20, 30 or 50 a page, remembered; a stale answer never replaces a newer one", () => {
  assert.deepEqual(plain(history.PAGE_SIZES), [20, 30, 50]);
  assert.match(runs, /window\.localStorage\.setItem\(RUNS_SIZE_KEY/u);
  assert.match(runs, /if \(request !== runsNow\.request\) return;/u);
  // your own profile, or a visitor on a profile whose runs are public (the server decides; the same list)
  assert.match(runs, /historyPath = publicId \? `\/profiles\/\$\{encodeURIComponent\(publicId\)\}\/history` : "\/profile\/history";/u);
  // what the page asks to sort by, the API knows
  const api = read("src/index.js");
  for (const sort of new Set(history.SORTS.map(([name]) => name))) assert.match(api, new RegExp(`\\b${sort}\\b`, "u"));
  assert.deepEqual(plain(history.pageNumbers(1, 1)), [1]);
  assert.deepEqual(plain(history.pageNumbers(1, 7)), [1, 2, 0, 7]);
  assert.deepEqual(plain(history.pageNumbers(4, 7)), [1, 0, 3, 4, 5, 0, 7]);
});

test("Run History: old links keep working: a season part's best runs, and one run", () => {
  assert.deepEqual(plain(history.fromAddress("?view=profile&history=1&split=4&best=1&label=Season+1.1", "")), { split: "4", best: true, label: "Season 1.1", open: "" });
  assert.deepEqual(plain(history.fromAddress("?profile=abc&history=1", "#run-lb_12-x")), { split: "", best: false, label: "", open: "lb_12-x" });
  assert.deepEqual(plain(history.fromAddress("?history=1&split=x&best=1&label=y", "#run-<b>")), { split: "", best: false, label: "", open: "" });
});

test("Run History: the way back, and the card's links after it, drop a season part's best runs", () => {
  const code = app.slice(app.indexOf("const historyLink = "), app.indexOf("const shortDate = "));
  const link = (search, on) => new Function("window", "RUNS_ADDRESS", "URLSearchParams", `${code}; return historyLink(${on});`)(
    { location: { search } }, ["split", "best", "label"], URLSearchParams);
  assert.match(app, /const RUNS_ADDRESS = \["split", "best", "label"\];/u);
  assert.equal(link("?view=profile&history=1&split=4&best=1&label=Season+1.1", false), "/?view=profile");
  assert.equal(link("?profile=abc&split=4&best=1&label=x", true), "/?profile=abc&history=1");
});

test("Run History: the headings over a wide list sort; pressed again they turn the order round", () => {
  const at = (sort, order) => history.SORTS.findIndex(([one, two]) => one === sort && two === order);
  for (const [, , key] of history.HEADINGS.filter(([, , sort]) => sort)) {
    const first = history.sortBy(key, at("result", "asc"));
    const again = history.sortBy(key, first);
    assert.deepEqual([history.SORTS[first][0], history.SORTS[again][0], history.sortBy(key, again)], [key, key, first], key);
    assert.notEqual(history.SORTS[first][1], history.SORTS[again][1], key);
  }
  assert.deepEqual([history.sortBy("played", 0), history.sortBy("dps", 0), history.sortBy("dps", at("dps", "desc"))], [at("played", "asc"), at("dps", "desc"), at("dps", "asc")]);
  // each names a column the rows have
  const styles = read("public/profile-runs.css");
  for (const [, place] of history.HEADINGS) assert.ok(styles.includes(`grid-area: ${place};`) || place === "fight", place);
});

test("Run History: the address keeps the picked season part, with or without its best runs only", () => {
  const code = runs.slice(runs.indexOf("function runsAddress() {"), runs.indexOf("function pickRuns("));
  const address = (search, now) => {
    let shown = "";
    const window = { location: { search }, history: { replaceState: (_state, _title, to) => { shown = to; } } };
    new Function("window", "RUNS_ADDRESS", "runsNow", "URLSearchParams", `${code}; runsAddress();`)(window, ["split", "best", "label"], now, URLSearchParams);
    return shown;
  };
  const seasons = [{ value: "4", label: "Season 1.1" }, { value: "5", label: "Season 2.0" }];
  assert.equal(address("?profile=abc&history=1&split=4&best=1&label=Season+1.1", { split: "5", best: true, filters: { seasons } }), "/?profile=abc&history=1&split=5&best=1&label=Season+2.0");
  assert.equal(address("?profile=abc&history=1&split=4", { split: "4", best: false, label: "Season 1.1", filters: null, open: "r1" }), "/?profile=abc&history=1&split=4&label=Season+1.1#run-r1");
  assert.equal(address("?profile=abc&history=1&split=4&best=1&label=x", { split: "", best: true, filters: { seasons } }), "/?profile=abc&history=1");
  // the season card's two links open these
  assert.match(app, /\[\[`Best runs of \$\{part\.label\}`, true\], \["All its runs", false\]\]/u);
});

test("Run History: when a pick can't be loaded, nothing of the last one stays under its name, and the same page can be asked for again", () => {
  const failed = /\} catch \{\n( {4}if \(request !== runsNow\.request\) return;[\s\S]*?)\n {2}\} finally/u.exec(runs.replace(/\r\n/gu, "\n").slice(runs.replace(/\r\n/gu, "\n").indexOf("async function loadRuns()")))[1];
  const parts = Object.fromEntries(["totals", "list", "pager", "status"].map((name) => [name, { children: ["old"], replaceChildren(...children) { this.children = children; } }]));
  const asked = [];
  const element = (_tag, _style, text) => ({ text, addEventListener(_event, run) { this.run = run; } });
  new Function("request", "runsNow", "runsPart", "element", "loadRuns", "status", failed)(3, { request: 3, page: 2 }, (name) => parts[name], element, () => { asked.push("again"); return Promise.resolve(); }, parts.status);
  assert.deepEqual([parts.totals.children, parts.pager.children, parts.list.children.map(({ text }) => text)], [[], [], ["Try again"]]);
  assert.equal(parts.status.textContent, "The runs couldn't be loaded right now.");
  parts.list.children[0].run();
  assert.deepEqual(asked, ["again"]);
  // the button's word is in the catalogue of an area the page loads
  assert.equal(JSON.parse(read("public/i18n/en/runs.json"))["runs.try_again"], "Try again");
});

test("Run History: the filters are drawn again only when they changed, so an open one stays open", () => {
  assert.match(runs, /if \(drawn !== runsNow\.drawn\) \{ Object\.assign\(runsNow, \{ filters: answer\.filters, drawn \}\); drawRunsControls\(\); \}/u);
  // the days are asked for by the browser's time zone, and its offset today for a zone the server doesn't know
  assert.match(runs, /tz: String\(-new Date\(\)\.getTimezoneOffset\(\)\),\s+zone: Intl\.DateTimeFormat\(\)\.resolvedOptions\(\)\.timeZone \|\| ""/u);
});

test("Run History: a server that doesn't count the totals leaves no made-up 0", () => {
  const code = /function drawRunsTotals\([^]*?\n\}\n/u.exec(runs)[0];
  const drawn = (totals) => {
    let shown = null;
    new Function("runsPart", "runTiles", "runTile", "numberFormat", "totals", `${code}; drawRunsTotals(totals);`)(
      () => ({ replaceChildren: (...nodes) => { shown = nodes; } }), (...tiles) => tiles, (value, label) => `${label} ${value}`, { format: String }, totals);
    return shown.flat();
  };
  assert.deepEqual(drawn(undefined), []);
  assert.deepEqual(drawn({ runs: 42, cleared: 13, best: 5, teamDps: 46000 }), ["Runs 42", "Cleared 13", "Best runs 5", "Best team DPS 46000"]);
});

test("Run History: an Egg Heist season says its number once", () => {
  const code = /function runUnder\([^]*?\n\}\n/u.exec(runs)[0];
  const name = /const seasonName = .*/u.exec(app)[0];
  const under = (cycle) => new Function("weekSpan", "run", `${name}\n${code}; return runUnder(run);`)(() => "", { mode: "eggheist", kind: "eggheist_season", rank: { name: "Egg Emperor" }, cycle });
  assert.deepEqual([under("S1"), under("2"), under(null)], [["Egg Emperor", "Season 1"], ["Egg Emperor", "Season 2"], ["Egg Emperor", ""]]);
});

test("Run History: a pressed button that is gone hands the keyboard to the line over the list; another run's address opens that run", () => {
  assert.match(runs, /status\.tabIndex = -1;/u);
  assert.equal(runs.match(/runsPart\("status"\)\.focus\(\{ preventScroll: true \}\)/gu).length, 2);
  assert.match(runs, /window\.addEventListener\("hashchange", \(\) => \{[^]*?pickRuns\(\{ \.\.\.RUNS_ALL, open: asked, find: asked \}\);/u);
});

test("Run History: how a run ended; an ending nobody knows isn't a clear or a loss", () => {
  const ending = (run) => plain(history.ending(run));
  assert.deepEqual(ending({ kind: "interlink_run", mode: "interlink", outcome: "cleared" }), ["won", "Cleared"]);
  assert.deepEqual(ending({ kind: "interlink_run", mode: "interlink", outcome: "ended-early" }), ["won", "Cleared"]);
  assert.deepEqual(ending({ kind: "interlink_run", mode: "interlink", outcome: "time-up" }), ["lost", "Time up"]);
  assert.deepEqual(ending({ kind: "interlink_run", mode: "interlink", outcome: "invalid" }), ["lost", "Quit"]);
  assert.deepEqual(ending({ kind: "interlink_run", mode: "interlink", outcome: null }), ["", "Finished"]);
  assert.deepEqual(ending({ kind: "interlink_best", mode: "interlink" }), ["", "Menu best"]);
  assert.deepEqual(ending({ kind: "eggheist_match", mode: "eggheist", cleared: null }), ["", "Finished"]);
  assert.deepEqual(ending({ kind: "eggheist_match", mode: "eggheist", cleared: false }), ["lost", "Failed"]);
  assert.deepEqual(ending({ kind: "sim_run", mode: "sim" }), ["won", "Cleared"]);
  assert.deepEqual(ending({ kind: "sim_run", mode: "sim", outcome: "failed", cleared: false }), ["lost", "Defeat"]);
});

test("Run History: a player's numbers go with what that player brought, by name, else by seat", () => {
  const names = (run) => history.party(run).map((line) => [line.name ?? null, line.entry?.aniimo ?? null]);
  const players = [{ name: "B", avgDps: 30 }, { name: "A", avgDps: 10 }];
  assert.deepEqual(plain(names({ players, lineup: [{ name: "A", aniimo: "Celestis" }, { name: "B", aniimo: "Azuki" }] })), [["B", "Azuki"], ["A", "Celestis"]]);
  // a name read on one side only: the seat
  assert.deepEqual(plain(names({ players: [{ name: null, avgDps: 30 }, { name: "A", avgDps: 10 }], lineup: [{ name: "C", aniimo: "Azuki" }, { name: "A", aniimo: "Celestis" }] })), [["C", "Azuki"], ["A", "Celestis"]]);
  // two different names are two players, whatever the seat
  assert.deepEqual(plain(names({ players: [{ name: "B", avgDps: 30 }], lineup: [{ name: "A", aniimo: "Celestis" }] })), [["B", null]]);
  // a seat nobody read before it: the others keep their own seat
  assert.deepEqual(plain(names({ players: [{ name: null, avgDps: null }, { name: null, avgDps: 10 }], lineup: [{ name: "C", aniimo: "Azuki" }, { name: "A", aniimo: "Celestis" }] })), [["A", "Celestis"]]);
  assert.deepEqual(plain(names({ players: [], lineup: [{ name: "A", aniimo: "Celestis" }] })), [["A", "Celestis"]]);
  // beside the main Aniimo only the others: aLogs sends it as the first of the team
  assert.deepEqual(plain(history.companions({ aniimo: "Glameep", team: [{ aniimo: "Glameep" }, { aniimo: "Sherro" }, { aniimo: "Glameep" }] })), ["Sherro", "Glameep"]);
  assert.deepEqual(plain([history.companions({ team: [{ aniimo: "Sherro" }, {}] }), history.companions({ aniimo: "Glameep" }), history.companions(null)]), [["Sherro"], [], []]);
  // the same rule as the run viewer's: a player's Avg DPS / the team's, none without the team's figure or above it
  assert.deepEqual(plain(history.shares([{ avgDps: 30 }, { avgDps: 10 }], 40)), [75, 25]);
  assert.deepEqual(plain(history.shares([{ avgDps: 30 }, { avgDps: null }], 60)), [50, null]);
  assert.deepEqual(plain(history.shares([{ avgDps: 40.1 }, { avgDps: 400 }], 40)), [100, null]);
  assert.deepEqual(plain(history.shares([{ avgDps: 30 }, { avgDps: 0 }], null)), [null, null]);
});

test("My runs' switch: in Edit profile, private by default, off the Custom list, sent as runsPublic", () => {
  assert.match(home, /<select name="runsPublic" data-profile-runs-public>\s*<option value="private">Private: only me<\/option>\s*<option value="public">Public: on my public profile<\/option>/u);
  assert.doesNotMatch(home, /<input type="checkbox" value="history">/u);
  assert.match(app, /runsPublic: profileRunsPublic\.value === "public",/u);
  assert.match(app, /profileRunsPublic\.disabled = !shown;/u);
  // visitors get the same list (when the profile shows it), a season part's best runs from the Interlink card
  assert.match(app, /showRuns\(\{ publicId, .*allowed: !parts \|\| parts\.includes\("history"\) \}\);/u);
  assert.match(runs, /if \(!allowed\) \{ drawRunsFrame\(name\); runsPage\.append\(element\("p", "", "This player keeps their runs private\."\)\); return; \}/u);
});

test("the Interlink card: the current season part, its weeks as a tree (week > boss > runs), earlier parts linking to their best runs", () => {
  assert.match(app, /function renderInterlink\(boards, \{ publicId = null, runsOpen = false \} = \{\}\)/u);
  assert.match(app, /const parts = boards\.interlinkParts;/u);
  assert.match(app, /next\.set\("best", "1"\);/u);
  // a visitor's boss lines open to runs only when the profile shows its runs
  assert.match(app, /runsOpen: !publicId \|\| \(Array\.isArray\(overview\.parts\) && overview\.parts\.includes\("history"\)\)/u);
  assert.match(app, /new URLSearchParams\(\{ page: "1", limit: "50", mode: "interlink", boss: boss\.id, cycle: week\.cycle \}\)/u);
});

test("every row that opens on the profile shows whether it is open: a turning chevron, aria-expanded, an accent bar", () => {
  const styles = read("public/styles.css");
  assert.match(app, /const sync = \(\) => summary\.setAttribute\("aria-expanded", String\(details\.open\)\);/u);
  // the Interlink weeks and bosses use it; a run on Run History says it the same way
  assert.match(app, /details\.append\(summary\);\s*disclosure\(details\);\s*const bosses/u);
  assert.match(app, /inner\.append\(head, holder\);\s*disclosure\(inner\);/u);
  assert.match(styles, /\.disclosure\[open\] > summary \.disclosure-chevron \{ transform: rotate\(90deg\);/u);
  assert.match(styles, /\.disclosure\[open\] > summary \{[^}]*box-shadow: inset 3px 0 0 var\(--teal\);/u);
  assert.match(runs, /row\.setAttribute\("aria-expanded", String\(open\)\);/u);
});

test("the viewer sends a Party picture's reading to be stored only when signed in and not yet stored; a staff pass reads the rest", () => {
  assert.match(viewer, /const store = shown\.leadsRead \|\| !sessionToken\(\) \|\| leadsRefused \? null :/u);
  assert.match(viewer, /\/leaderboard\/submissions\/\$\{encodeURIComponent\(runId\)\}\/leads`/u);
  assert.match(viewer, /if \(response\?\.status === 401 \|\| response\?\.status === 403\) leadsRefused = true;/u);
  assert.match(viewer, /apiFetch\(`\/admin\/lead-reads\?limit=/u);
  assert.match(viewer, /allowDelete, allowModerate, readLeads, totalDamage \}\);/u);
});

test("Battle Data: everyone's Total Damage, the result screen's own number when it showed it, else an estimate marked ≈", () => {
  // one rule, the run viewer's (proof-viewer.js totalDamage), as the page runs it; app.js uses it by window.AniilogsProof
  const start = viewer.indexOf('  const RESULT_TOTAL_DAMAGE = "Total Damage Dealt";');
  const end = viewer.indexOf("  // The run check's badge");
  assert.ok(start > 0 && end > start);
  const totalDamage = new Function(`${viewer.slice(start, end)}; return totalDamage;`)();
  const battleTotalDamage = (player, run) => {
    const damage = totalDamage(player, run.clearTimeS);
    return damage && { value: damage.value, exact: damage.exact };
  };
  assert.match(app, /const battleTotalDamage = \(player, run\) => window\.AniilogsProof\?\.totalDamage\(player, run\?\.clearTimeS\) \?\? null;/u);
  assert.doesNotMatch(app, /RESULT_TOTAL_DAMAGE/u);
  const run = { clearTimeS: 95 };
  // the card's highlight is Total Damage Dealt: the game's number, exact (not Avg DPS x time)
  assert.deepEqual(battleTotalDamage({ name: "MinMax", stat: "Total Damage Dealt", value: 2457849, avgDps: 25913 }, run), { value: 2457849, exact: true });
  // another highlight, or none: Avg DPS x the fight's time, an estimate
  assert.deepEqual(battleTotalDamage({ name: "Alpha", stat: "Total BREAK Damage", value: 99999, avgDps: 12000 }, run), { value: 1140000, exact: false });
  assert.deepEqual(battleTotalDamage({ name: "Beta", avgDps: 0 }, run), { value: 0, exact: false });
  // no Avg DPS or no time read: no figure
  assert.equal(battleTotalDamage({ name: "Gamma", avgDps: null }, run), null);
  assert.equal(battleTotalDamage({ name: "Delta", avgDps: 5000 }, { clearTimeS: null }), null);
  assert.equal(battleTotalDamage({ name: "Delta", avgDps: 5000 }, { clearTimeS: 0 }), null);
  // a Total Damage Dealt highlight with no number read falls back to the estimate
  assert.deepEqual(battleTotalDamage({ stat: "Total Damage Dealt", value: null, avgDps: 100 }, run), { value: 9500, exact: false });
  // the column, after Avg DPS, labelled for the phone's cards; the estimate carries "≈" and says how it's worked out
  assert.match(runs, /\["Avg DPS", "Total Damage", "BREAK", "Damage Taken", "Healing"\]/u);
  assert.match(runs, /\$\{damage\.exact \? "" : "≈ "\}\$\{numberFormat\.format\(damage\.value\)\}/u);
  assert.match(viewer, /estimate: "Estimated: the player's Avg DPS x the fight's time\. The result screen didn't show this player's Total Damage Dealt"/u);
  assert.equal(totalDamage({ avgDps: 10 }, 3).tip, "Estimated: the player's Avg DPS x the fight's time. The result screen didn't show this player's Total Damage Dealt");
  // the run viewer's table (Battle Data tab, the leaderboards' and the profile's): a Total Damage column after Avg DPS,
  // from the fight's time; labelled for the phone's blocks
  assert.match(viewer, /\["Player", "Main Aniimo", "With", \.\.\.\(dps \? \["Avg DPS", "Total Damage"\] : \[\]\), \.\.\.\(figures \? \["BREAK", "Damage Taken", "Healing"\] : \[\]\)\]/u);
  assert.match(viewer, /cell\("Total Damage", damage/u);
  // the player's share beside their Avg DPS, no label, a quieter shade (the owner, 14 Dec): "83,935 (53.8%)", explained on
  // hover and to screen readers
  assert.match(viewer, /text: ` \(\$\{\(Math\.min\(1, p\.avgDps \/ teamDps\) \* 100\)\.toLocaleString\(window\.AniipediaI18n\?\.intlLocale, \{ minimumFractionDigits: 1, maximumFractionDigits: 1 \}\)\}%\)` \}/u);
  assert.match(viewer, /"aria-label": "Damage %: the player's share of the team's damage \(their Avg DPS \/ the team's\)"/u);
  assert.doesNotMatch(viewer, /` · (Damage|DMG) /u);
  // darker than the soft ink on the dark themes; the soft ink itself on a light one (readable either way)
  assert.match(viewerStyles, /\.lb-party-share \{ margin-left: 0\.25em; color: color-mix\(in srgb, var\(--ink-soft\) 78%, rgb\(var\(--panel-rgb\)\)\); font-weight: 400; \}/u);
  assert.match(viewerStyles, /:root\[data-color-mode="light"\] \.lb-party-share \{ color: var\(--ink-soft\); \}/u);
  assert.equal(JSON.parse(read("public/i18n/en/runs.json"))["runs.damage_value"], undefined);
  assert.match(viewer, /\(totalDamage\(p, details\.fight\?\.time\)\)/u);
  assert.match(viewerStyles, /\.lb-party-grid\.has-dps \{ grid-template-columns: [^}]*minmax\(6\.5rem, auto\) minmax\(7rem, auto\); \}/u);
  // in every language
  for (const language of ["en", "de-DE", "es-ES", "fr-FR", "id-ID", "ja", "ko", "pt-PT", "ru-RU", "th-TH", "vi-VN", "zh-CN", "zh-TW"]) {
    const texts = JSON.parse(read(`public/i18n/${language}/home.json`));
    for (const id of ["home.total_damage", "home.the_result_screen_s_total_damage_dealt", "home.estimated_the_player_s_avg_dps_x"]) assert.ok(texts[id], `${language} ${id}`);
  }
});

test("Battle History: a hidden run's pictures are fetched with the sign-in, so its owner sees them", async () => {
  const code = app.slice(app.indexOf("async function loadHiddenPicture("), app.indexOf("async function fetchHistory("));
  assert.match(runs, /if \(run\.hidden\) void loadHiddenPicture\(picture\); else picture\.src = picture\.dataset\.src;/u);
  const run = async (ok) => {
    const asked = [];
    const events = [];
    const picture = { dataset: { src: "https://api.example/api/leaderboard/submissions/x/evidence?shot=gizmo1" }, dispatchEvent: (event) => events.push(event.type) };
    const load = new Function("API_URL", "apiFetch", "URL", `${code}; return loadHiddenPicture;`)(
      "https://api.example/api", async (path) => { asked.push(path); return { ok, status: 403, blob: async () => ({}) }; }, { createObjectURL: () => "blob:1" });
    await load(picture);
    return { asked, src: picture.src, events };
  };
  assert.deepEqual(await run(true), { asked: ["/leaderboard/submissions/x/evidence?shot=gizmo1"], src: "blob:1", events: [] });
  assert.deepEqual((await run(false)).events, ["error"]);
});

test("Run History has a link of its own, unless only its owner sees the list", () => {
  const profile = read("public/profile.js");
  // seen by visitors: public, My runs open, the card not hidden (publicBattleHistory in src/index.js)
  assert.match(profile, /const runsSeen = Boolean\(overview\.profile\?\.publicId && overview\.profile\.runsPublic\) && !overview\.layout\?\.hidden\?\.includes\("history"\);/u);
  assert.match(profile, /const shared = id && \(!HISTORY_VIEW \|\| runsSeen\);\s+const address = profileHref\(\{ \.\.\.\(shared \? \{ profile: id \} : \{ view: "profile" \}\), \.\.\.kept \}\);/u);
  assert.match(runs, /if \(runsNow\.publicId \|\| runsNow\.isPublic\) head\.append\(runsShare\(\)\);/u);
  const source = /function runsShareUrl\(\) \{[\s\S]*?\n\}/u.exec(runs)[0];
  const url = (search, hash = "") => vm.runInNewContext(`${source}; runsShareUrl()`, { URLSearchParams, RUNS_ADDRESS: ["split", "best", "label"], window: { location: { origin: "https://aniilogs.app", search, hash } } });
  assert.equal(url("?embed=app&uid=5&profile=abcdefgh12&history=1&as=visitor"), "https://aniilogs.app/?profile=abcdefgh12&history=1");
  assert.equal(url("?profile=abcdefgh12&history=1&split=5&best=1", "#run-x1"), "https://aniilogs.app/?profile=abcdefgh12&history=1&split=5&best=1#run-x1");
});
