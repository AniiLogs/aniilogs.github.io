import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

const read = (path) => readFileSync(resolve(import.meta.dirname, "..", path), "utf8").replaceAll("\r\n", "\n");
const home = read("public/index.html");
const boards = read("public/leaderboard/index.html");
const app = read("public/app.js") + read("public/profile.js");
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
    assert.match(page, /<link rel="stylesheet" href="\/proof-viewer\.css\?v=0.2.18-larger-pages">/u);
    // its Comments tab (comments.js) loads just before it
    assert.match(page, /<script src="\/party-portraits\.js\?v=0\.1\.3-store-leads" defer><\/script>\s*<script src="\/comments\.js\?v=0\.1\.0-languages" defer><\/script>\s*<script src="\/proof-viewer\.js\?v=0.2.32-game-words" defer><\/script>/u);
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

test("My runs: search, mode filter, 20/30/50 per page (remembered), numbered pages, proof column, on your profile", () => {
  assert.match(home, /data-history-search/u);
  assert.match(home, /<select data-history-page-size><option value="20">20<\/option><option value="30">30<\/option><option value="50">50<\/option><\/select>/u);
  assert.match(home, /<th scope="col" data-myruns-sort="mode">Mode<\/th><th scope="col" data-myruns-sort="fight">Fight<\/th><th scope="col" data-myruns-sort="played" aria-sort="descending">Played<\/th><th scope="col" data-myruns-sort="result">Result<\/th><th scope="col" data-myruns-sort="party">Party<\/th><th scope="col">Proof<\/th>/u);
  assert.match(app, /const MY_RUNS_PAGE_SIZES = \[20, 30, 50\];/u);
  assert.match(app, /window\.localStorage\.setItem\(MY_RUNS_PAGE_SIZE_KEY/u);
  assert.match(app, /const MY_RUNS_SEARCH_WAIT_MS = 250;/u);
  assert.match(app, /new URLSearchParams\(\{ page: String\(myRuns\.page\), limit: String\(myRuns\.pageSize\)/u);
  // your own profile, or a visitor on a profile whose runs are public (the server decides; the same list)
  assert.match(app, /historyPath = publicId \? `\/profiles\/\$\{encodeURIComponent\(publicId\)\}\/history` : "\/profile\/history";/u);
  // each teammate's Battle Data figures, and the proof viewer's button with the menu picture
  assert.match(app, /\["DPS", player\.avgDps\], \["Total Damage", damage\?\.value, damage\], \["BREAK", player\.breakValue\], \["Taken", player\.damageTaken\], \["Heal", player\.heal\]/u);
  assert.match(app, /window\.AniilogsProof\.button\(run\.submissionId, run\.check, run\.menuProofId \|\| null\)/u);
  // a stale answer never replaces a newer search's
  assert.match(app, /if \(request !== myRuns\.request\) return;/u);
});

test("My runs' switch: in Edit profile, private by default, off the Custom list, sent as runsPublic", () => {
  assert.match(home, /<select name="runsPublic" data-profile-runs-public>\s*<option value="private">Private: only me<\/option>\s*<option value="public">Public: on my public profile<\/option>/u);
  assert.doesNotMatch(home, /<input type="checkbox" value="history">/u);
  assert.match(app, /runsPublic: profileRunsPublic\.value === "public",/u);
  assert.match(app, /profileRunsPublic\.disabled = !shown;/u);
  // visitors get the same list (when the profile shows it), a season part's best runs from the Interlink card
  assert.match(app, /startMyRuns\(publicId\);/u);
  assert.match(app, /params\.set\("split", myRuns\.scope\.split\);/u);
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
  // the Interlink weeks and bosses and the Battle History runs all use it
  assert.match(app, /details\.append\(summary\);\s*disclosure\(details\);\s*const bosses/u);
  assert.match(app, /inner\.append\(head, holder\);\s*disclosure\(inner\);/u);
  assert.match(app, /summary\.append\(title, numbers, chips\);\s*details\.append\(summary\);\s*disclosure\(details\);/u);
  assert.match(styles, /\.disclosure\[open\] > summary \.disclosure-chevron \{ transform: rotate\(90deg\);/u);
  assert.match(styles, /\.disclosure\[open\] > summary \{[^}]*box-shadow: inset 3px 0 0 var\(--teal\);/u);
  // a run's party: a block per player, the lead not repeated among the team chips
  assert.match(app, /if \(leadAt >= 0\) team\.splice\(leadAt, 1\);/u);
  assert.doesNotMatch(app, /"Team: "/u);
  // Battle Data in a narrow card: labelled figures, no sideways scroll
  assert.match(styles, /@container \(max-width: 459px\) \{\s*\.history-party, \.history-party tbody, \.history-party tr \{ display: block; \}/u);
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
  assert.match(app, /\["Avg DPS", "Total Damage", "BREAK", "Damage Taken", "Healing"\]/u);
  assert.match(app, /number\(player\.avgDps, "Avg DPS"\), total\(\), number\(player\.breakValue, "BREAK"\)/u);
  assert.match(app, /cell\.dataset\.label = "Total Damage";/u);
  assert.match(app, /\$\{damage\.exact \? "" : "≈ "\}\$\{numberFormat\.format\(damage\.value\)\}/u);
  assert.match(viewer, /estimate: "Estimated: the player's Avg DPS x the fight's time\. The result screen didn't show this player's Total Damage Dealt"/u);
  assert.equal(totalDamage({ avgDps: 10 }, 3).tip, "Estimated: the player's Avg DPS x the fight's time. The result screen didn't show this player's Total Damage Dealt");
  // the run viewer's table (Battle Data tab, the leaderboards' and the profile's): a Total Damage column after Avg DPS,
  // from the fight's time; labelled for the phone's blocks
  assert.match(viewer, /\["Player", "Main Aniimo", "With", \.\.\.\(dps \? \["Avg DPS", "Total Damage"\] : \[\]\), \.\.\.\(figures \? \["BREAK", "Damage Taken", "Healing"\] : \[\]\)\]/u);
  assert.match(viewer, /cell\("Total Damage", damage/u);
  // the player's share beside their Avg DPS, no label, a quieter shade (the owner, 14 Dec): "83,935 (53.8%)", explained on
  // hover and to screen readers
  assert.match(viewer, /text: ` \(\$\{\(Math\.min\(1, p\.avgDps \/ teamDps\) \* 100\)\.toFixed\(1\)\}%\)` \}/u);
  assert.match(viewer, /"aria-label": "Damage %: the player's share of the team's damage \(their Avg DPS \/ the team's\)"/u);
  assert.doesNotMatch(viewer, /` · (Damage|DMG) /u);
  // darker than the soft ink on the dark themes; the soft ink itself on a light one (readable either way)
  assert.match(viewerStyles, /\.lb-party-share \{ margin-left: 0\.25em; color: color-mix\(in srgb, var\(--ink-soft\) 78%, rgb\(var\(--panel-rgb\)\)\); font-weight: 400; \}/u);
  assert.match(viewerStyles, /:root\[data-color-mode="light"\] \.lb-party-share \{ color: var\(--ink-soft\); \}/u);
  assert.equal(JSON.parse(read("public/i18n/en/runs.json"))["runs.damage_value"], undefined);
  assert.match(viewer, /\(totalDamage\(p, details\.fight\?\.time\)\)/u);
  assert.match(viewerStyles, /\.lb-party-grid\.has-dps \{ grid-template-columns: [^}]*minmax\(6\.5rem, auto\) minmax\(7rem, auto\); \}/u);
  // the runs list's Party cell too, beside DPS, the same figure and mark
  assert.match(app, /\["DPS", player\.avgDps\], \["Total Damage", damage\?\.value, damage\], \["BREAK", player\.breakValue\]/u);
  assert.match(app, /document\.createTextNode\(` \$\{estimate \? "≈ " : ""\}\$\{numberFormat\.format\(value\)\}`\)/u);
  // five figures on a narrow card: three a line
  assert.match(read("public/styles.css"), /\.history-party tr \{ display: grid; grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/u);
  // in every language
  for (const language of ["en", "de-DE", "es-ES", "fr-FR", "id-ID", "ja", "ko", "pt-PT", "ru-RU", "th-TH", "vi-VN", "zh-CN", "zh-TW"]) {
    const texts = JSON.parse(read(`public/i18n/${language}/home.json`));
    for (const id of ["home.total_damage", "home.the_result_screen_s_total_damage_dealt", "home.estimated_the_player_s_avg_dps_x"]) assert.ok(texts[id], `${language} ${id}`);
  }
});

test("Battle History: a hidden run's pictures are fetched with the sign-in, so its owner sees them", async () => {
  const code = app.slice(app.indexOf("async function loadHiddenPicture("), app.indexOf("function historyRow("));
  assert.match(app, /if \(run\.hidden\) loadHiddenPicture\(picture\);\n\s+else picture\.src = picture\.dataset\.src;/u);
  const run = async (ok) => {
    const asked = [];
    const link = {};
    const events = [];
    const picture = { dataset: { src: "https://api.example/api/leaderboard/submissions/x/evidence?shot=gizmo1" }, closest: () => link, dispatchEvent: (event) => events.push(event.type) };
    const load = new Function("API_URL", "apiFetch", "URL", `${code}; return loadHiddenPicture;`)(
      "https://api.example/api", async (path) => { asked.push(path); return { ok, status: 403, blob: async () => ({}) }; }, { createObjectURL: () => "blob:1" });
    await load(picture);
    return { asked, src: picture.src, href: link.href, events };
  };
  assert.deepEqual(await run(true), { asked: ["/leaderboard/submissions/x/evidence?shot=gizmo1"], src: "blob:1", href: "blob:1", events: [] });
  assert.deepEqual((await run(false)).events, ["error"]);
});
