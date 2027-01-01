// The Per Boss boards' rows (public/leaderboard/leaderboard.js and .css): one line per player, the result on the right,
// a blue badge for claimed players, places said 1st / 2nd, bots on a team row marked AI. Made-up names only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFileSync(resolve(import.meta.dirname, "..", "public", path), "utf8");
const boards = read("leaderboard/leaderboard.js");
const css = read("leaderboard/leaderboard.css");

// the page's own ordinal(), taken out of the page script and run as it is
function loadOrdinal() {
  // either line ending: a Windows checkout has CRLF in the working copy
  const found = /function ordinal\(n\) \{[\s\S]*?\r?\n  \}\r?\n/u.exec(boards);
  assert.ok(found, "ordinal() is in the page script");
  return vm.runInNewContext(`(${found[0]})`);
}

test("ordinal: 1st, 2nd, 3rd, 4th, and the teens with th", () => {
  const ordinal = loadOrdinal();
  const cases = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th", 11: "11th", 12: "12th", 13: "13th", 21: "21st", 22: "22nd", 23: "23rd",
    101: "101st", 111: "111th", 112: "112th", 10: "10th", 100: "100th", 113: "113th", 1011: "1011th", 1021: "1021st" };
  for (const [n, said] of Object.entries(cases)) assert.equal(ordinal(Number(n)), said, n);
  assert.equal(ordinal("3"), "3rd");                                         // a rank sent as text
});

test("a team row: the players ranked with another run are lines in their seats, \"Name (1st)\" in italics; no \"place N\"", () => {
  assert.match(boards, /el\("span", \{ class: "lb-who-name lb-also-line", title \}, mark, miniPicture\(other\), fullTitle\(name\),\s*el\("span", \{ class: "lb-also-place", text: place \}\)\)/u);
  assert.match(boards, /const \[place, title\] = alsoPlace\(other\.rank\);/u);
  assert.match(boards, /el\("span", \{ class: "lb-four" \}, \.\.\.teamSeats\(members\)\.map\(seatCell\)\)\), fightLink\(lead, ladder\)\);/u);     // no "Also on this run" under the boards' names
  // "(place 2)" is only what the other languages translate from: alsoPlace below
  assert.equal(boards.split("(place ${").length, 2);
  assert.match(css, /\.lb-also-line > \.lb-name, \.lb-also-place, \.lb-legend-also \{ color: color-mix\(in srgb, var\(--text\) 62%, transparent\); font-style: italic;/u);
});

test("seats: lines in seat order only when every line has one; else players, also-players, bots; the mark column always there", () => {
  assert.match(boards, /\.\.\.members\.map\(\(entry\) => \(\{ kind: "player", seat: seatOf\(entry\.seat\), entry \}\)\),\s*\.\.\.\(Array\.isArray\(lead\?\.also\) \? lead\.also : \[\]\)\.map\(\(entry\) => \(\{ kind: "also"/u);
  assert.match(boards, /if \(items\.every\(\(item\) => item\.seat\)\) items\.sort\(\(a, b\) => a\.seat - b\.seat\);/u);
  // the game's pictures come from the content store (never this repository), with their text in the same spot otherwise
  assert.match(boards, /const SEAT_PICTURES = Object\.freeze\(\{ 1: "1p", 2: "2p", 3: "3p", 4: "4p", ai: "ai" \}\);/u);
  assert.match(boards, /contentUrl\(`assets\/ui\/position\/\$\{SEAT_PICTURES\[bot \? "ai" : seat\]\}\.png`\)/u);
  assert.match(boards, /picture\.addEventListener\("error", fallback, \{ once: true \}\);/u);
  assert.match(boards, /box\.replaceChildren\(bot \? botPill\(\) : el\("span", \{ class: "lb-seat-text", text: label \}\)\)/u);
  assert.match(boards, /el\("img", \{ src, alt: label, width: bot \? 93 : 90, height: bot \? 87 : 85, decoding: "async"/u);
  assert.doesNotMatch(boards, /loading: "lazy"/u);
  assert.match(css, /\.lb-seat \{ display: inline-grid; flex: none; place-items: center; width: 1\.65rem;/u);
});

test("a claimed player gets the blue badge after the name; an unclaimed one no pill, a softer line that says why", () => {
  assert.match(boards, /const CLAIMED_TEXT = "Claimed: this run is tied to this player's own UID\.";/u);
  assert.match(boards, /el\("span", \{ class: "lb-claimed", role: "img", title: CLAIMED_TEXT, "aria-label": CLAIMED_TEXT \}\)/u);
  assert.match(boards, /return \[\s*entry\.unclaimed \? null : claimedBadge\(\),/u);
  assert.doesNotMatch(boards, /text: "unclaimed"/u);                         // the old grey pill is gone
  assert.match(boards, /class: entry\.unclaimed \? "lb-who-name is-unclaimed" : "lb-who-name",\s*title: entry\.unclaimed \? unclaimedText\(entry\) : null/u);
  assert.match(boards, /const UNCLAIMED_TEXT = "From a teammate's run\. Not claimed: no UID was recorded for this player with the run\.";/u);
  // the tables use the same marks: the claimed badge and the softer unclaimed name there too
  assert.match(boards, /class: entry\.unclaimed \? "lb-player is-unclaimed" : "lb-player", title: entry\.unclaimed \? unclaimedText\(entry\) : null/u);
  // an unclaimed teammate with a UID from the run (a player card seen by a teammate): the UID on hover, still not claimed
  assert.match(boards, /const unclaimedText = \(entry\) => \(entry\.seenUid \? SEEN_UID_TEXT : UNCLAIMED_TEXT\);/u);
  assert.match(boards, /const uid = entry\.uid \|\| entry\.seenUid \|\| null;/u);
  assert.match(css, /\.lb-claimed \{[^}]*color: #2b7de9;/u);
  assert.match(css, /\.is-unclaimed \.lb-name, \.lb-player\.is-unclaimed \.lb-expand \{ color: color-mix\(in srgb, var\(--text\) 62%, transparent\);/u);
  // one line per player, its marks never wrapping away; only the name is cut
  assert.match(css, /\.lb-who-name \{ display: flex; flex-wrap: nowrap;/u);
  assert.match(css, /\.lb-who-name > \.lb-name \{ flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; \}/u);
  assert.doesNotMatch(boards, /lb-sep|lb-team-names/u);                      // no "·" between names any more
});

test("a row: place, the figure and the run's others, the team's four mains with names under it; a click opens the run", () => {
  assert.match(css, /\.lb-team \{ grid-template-columns: 2rem auto minmax\(0, 1fr\);/u);
  assert.match(css, /\.lb-four \{ display: grid; grid-column: 1 \/ -1; grid-template-columns: repeat\(4, minmax\(max-content, 1fr\)\);/u);
  assert.match(boards, /openRow\(lead, ladder\), el\("span", \{ class: "lb-rk", text: String\(lead\.rank\) \}\), rowFigure\(lead, ladder, boss\), rowRest\(lead, ladder, boss\),/u);
  // the picture is the player's main; the seat mark stays until it is known, and for a bot
  assert.match(boards, /const main = item\.kind === "bot" \? null : item\.entry\.main;/u);
  assert.match(boards, /main \? face\(main, "lb-face is-main"\) : el\("span", \{ class: "lb-face is-seat" \}, mark\)/u);
  // the whole row opens the viewer, with this place's link; a name's own link stays above it
  assert.match(boards, /class: "lb-open", title: "Open the run"/u);
  assert.match(css, /\.lb-row a, [^{]*\{ position: relative; z-index: 2; \}/u);
});

test("the podium: AniiPoints and Per Aniimo, the first three, the list from the fourth on; plain rows on a phone", () => {
  assert.match(boards, /const PODIUM = 3;/u);
  assert.match(boards, /if \(!items\.length\) return null;/u);
  // a player stands there with their profile's picture, an Aniimo with its own
  assert.equal(boards.match(/art: playerPicture\(entry, data\.aniimo\?\.name\)/gu)?.length, 2);
  assert.match(boards, /art: aniimoArt\(entry\.name\), value: figure\(entry\)/u);
  assert.equal(boards.match(/podium\((?:top|list|entries)/gu)?.length, 4);
  // the owner, 30 Dec: under it a list, on both Per Aniimo boards
  assert.equal(boards.match(/list\.slice\(PODIUM\)\.map/gu)?.length, 2);
  assert.doesNotMatch(boards + css, /lb-card/u);
  assert.match(boards, /standings: all\.length > PODIUM \? all\.slice\(PODIUM\) : \[\]/u);
  assert.match(css, /\.lb-podium\[data-count="1"\]/u);
  assert.match(css, /\.lb-podium\[data-count="2"\]/u);
  // the owner, 30 Dec: on a phone a list, no cards but the bosses' own
  const phone = css.slice(css.lastIndexOf("@media (max-width: 760px)"));
  assert.match(phone, /\.lb-podium, \.lb-podium\[data-count\], \.lb-list \{ display: grid; grid-template-columns: minmax\(0, 1fr\); gap: 0;/u);
  assert.match(phone, /\.sim-showcase \.sim-podium \{ display: none; \}/u);
});

test("an Aniimo's head is bare; only a player's profile picture is round", () => {
  for (const name of ["lb-face", "lb-aniimo-icon", "sim-head", "lb-head-tile"]) assert.doesNotMatch(css, new RegExp(`\\.${name}[^{}]*\\{[^}]*border-radius: 50%`, "u"), name);
  assert.match(css, /\.lb-avatar-face \{[^}]*border-radius: 50%/u);
  // the small one before every player's name, and none beside a big one (the owner, 30 Dec)
  assert.match(boards, /const line = plainName\(entry, \.\.\.extra\);\s*line\.prepend\(miniPicture\(entry\)\);/u);
  assert.equal(boards.match(/line: (?:one \? null : )?bestPlayer\(entry\)/gu)?.length, 2);
  // Holo-Battle Sim: the player's picture and name, then the team, the MVP big and the others small
  assert.match(boards, /playerPicture\(entry\),\s*el\("span", \{ class: "lb-who" \}, plainName\(entry\)\),\s*el\("span", \{ class: "lb-sim-team" \}, mvp \? simHead\(mvp\.name, "lb-face is-main", mvp\.form\) : null,/u);
  // after another mode's tab is pressed the bar is drawn again, with that mode's own seasons and difficulties
  assert.match(boards, /await loadFacets\(\);\s*if \(state\.mode !== tab\.dataset\.modeTab\) return;[^\n]*\s*renderControls\(\);/u);
});

test("the bar keeps its place: a choice that doesn't apply is dimmed, not taken away", () => {
  assert.match(boards, /els\.rowsPick\.hidden = board\(\)\.custom !== "boss";/u);
  assert.match(boards, /button\.disabled = !applies;/u);
  assert.match(boards, /class: "lb-room", "aria-hidden": "true"/u);
  assert.doesNotMatch(boards, /lb-stepper is-all/u);
});

test("a team row lists its run's bots in their seats: the Ai mark, plain softer text, never a link, never claimed or you", () => {
  assert.match(boards, /const BOT_TEXT = "A bot the game added to fill the team\.";/u);
  assert.match(boards, /if \(item\.kind === "bot"\) return el\("span", \{ class: "lb-who-name lb-bot", title: BOT_TEXT \}, mark, fullTitle\(el\("span", \{ class: "lb-name", text: item\.entry\.name \}\)\)\);/u);
  assert.match(boards, /const mark = seatMark\(item\.seat, item\.kind === "bot"\);/u);
  assert.match(boards, /el\("span", \{ class: "lb-ai", title: BOT_TEXT, text: "AI" \}\)/u);           // the text in the Ai picture's place
  assert.match(boards, /\.\.\.\(Array\.isArray\(lead\?\.bots\) \? lead\.bots : \[\]\)/u);             // an older answer without bots: as before
  // the Players view's rows have none: one name line each
  assert.match(boards, /el\("span", \{ class: "lb-who" \}, nameLine\(entry\), entry\.main \? el\("small", \{ text: entry\.main \}\) : null, fightLink\(entry, ladder\)\),/u);
  assert.match(css, /\.lb-bot \.lb-name \{ color: color-mix\(in srgb, var\(--text\) 62%, transparent\);/u);
  // the legend: the blue badge, the Ai mark, the italic form, the green check
  assert.match(boards, /claimedBadge\(\), " claimed player"\),\s*el\("span", \{\}, seatMark\(null, true\), " a bot"\),\s*el\("span", \{\}, el\("span", \{ class: "lb-legend-also", text: "Name \(1st\)" \}\), " ranked with another run"\),\s*el\("span", \{\}, checkBadge\("verified"\), " verified run"\)/u);
});

test("the boards page is wider on a wide screen and starts right of the docked sidebar, which keeps its usual place", () => {
  assert.match(css, /:root \{ --lb-page-width: min\(1560px, 94vw\); \}/u);
  assert.match(css, /@media \(min-width: 1644px\) \{\s*:root \{ --lb-page-start: calc\(\(100vw \/ var\(--ui-scale, 1\) - 1180px\) \/ 2\); --lb-page-width: min\(1560px, 100vw \/ var\(--ui-scale, 1\) - var\(--lb-page-start\) - 32px\); \}\s*\.lb-main \{ margin-left: var\(--lb-page-start\); margin-right: auto; \}/u);
  assert.doesNotMatch(css, /site-sidebar\.is-docked/u);                   // the sidebar's place is site-sidebar.css's alone
  const page = read("leaderboard/index.html");
  assert.match(page, /leaderboard\.css\?v=[^"]+"/u);
  assert.match(page, /leaderboard\.js\?v=[^"]+"/u);
});

// the page's own teamSeats(), taken out of the page script and run as it is
function loadTeamSeats() {
  const seat = /const seatOf = \(value\) => [^\n]*\r?\n/u.exec(boards);
  const seats = /function teamSeats\(members\) \{[\s\S]*?\r?\n  \}\r?\n/u.exec(boards);
  assert.ok(seat && seats, "teamSeats() is in the page script");
  return vm.runInNewContext(`${seat[0]}(${seats[0]})`);
}

test("a team row lists its unlinked team-mates: a seat line each, in seat order with the others, or after the also-players", () => {
  const load = loadTeamSeats();
  const teamSeats = (members) => JSON.parse(JSON.stringify(load(members)));       // out of the vm's realm
  const lead = { player: "Alpha", seat: 1, unlinked: [{ player: "Gamma", seat: 3, avgDps: 7000 }, { player: null, seat: 4 }],
    also: [{ player: "Beta", rank: 1, seat: 2 }] };
  assert.deepEqual(teamSeats([lead]).map((item) => [item.kind, item.seat, "player" in item.entry ? item.entry.player : item.entry.name]),
    [["player", 1, "Alpha"], ["also", 2, "Beta"], ["unlinked", 3, "Gamma"], ["unlinked", 4, null]]);
  // a line without a seat: the players, the also-players, the unlinked, then the bots, as the API lists them
  const unseated = { player: "Alpha", unlinked: [{ player: "Gamma" }], also: [{ player: "Beta", rank: 1 }], bots: [{ name: "Flora" }] };
  assert.deepEqual(teamSeats([unseated]).map((item) => item.kind), ["player", "also", "unlinked", "bot"]);
  // an older answer without the list: as before
  assert.deepEqual(teamSeats([{ player: "Alpha" }]).map((item) => item.kind), ["player"]);
});

test("an unlinked team-mate's line: the seat mark, the softer unclaimed name and its tip, \"Unknown player\" without a name; no check, place or link", () => {
  const line = boards.slice(boards.indexOf('if (item.kind === "unlinked") {'), boards.indexOf('if (item.kind === "also") {'));
  assert.match(line, /el\("span", \{ class: "lb-who-name is-unclaimed lb-unlinked-line", title: UNCLAIMED_TEXT \}, mark, miniPicture\(item\.entry\),\s*fullTitle\(el\("span", \{ class: "lb-name", text: item\.entry\.player \? String\(item\.entry\.player\) : UNKNOWN_PLAYER \}\)\)\);/u);
  assert.match(boards, /const UNKNOWN_PLAYER = "Unknown player";/u);
  // a plain name span: never profileName (a link), claimedBadge, "you" or a place
  assert.doesNotMatch(line, /profileName|claimedBadge|nameMarks|ordinal|lb-also-place|lb-you/u);
  // its mark is a seat's, never the Ai one
  assert.match(boards, /const mark = seatMark\(item\.seat, item\.kind === "bot"\);/u);
  // the grey comes from the existing unclaimed style
  assert.match(css, /\.is-unclaimed \.lb-name, \.lb-player\.is-unclaimed \.lb-expand \{ color: color-mix\(in srgb, var\(--text\) 62%, transparent\);/u);
  // View all and the phone stack: this run's figures on its line (only a bot's are "—")
  assert.match(boards, /item\.kind === "bot" \? "—" : column\.value\(item\.entry, boss\)/u);
  assert.match(boards, /line\(withMain\(seatLine\(seat\), seat\), seat\.kind === "bot" \? null : seat\.entry\)/u);
  // the Show unlinked tip says they are still listed without it
  assert.match(read("leaderboard/index.html"), /Without it, a team row still lists its unlinked teammates, softer and unranked\./u);
});

test("View all, Teams: one block per team, a row per seat; the place and the run's figures merged after a divider; lines end there", () => {
  // the columns: each player's own figures beside the name, then the run's shared ones from the divider on
  const columns = boards.slice(boards.indexOf("const FULL_COLUMNS = ["), boards.indexOf("function renderFull(data)"));
  assert.deepEqual([...columns.matchAll(/\{ id: "(\w+)"/gu)].map((m) => m[1]), ["dps", "break", "heal", "score", "stars", "clear", "teamDps", "fight", "date"]);
  assert.match(boards, /FULL_COLUMNS\.filter\(\(column\) => column\.id !== "fight" \|\| data\.range\)/u);     // boss and week: over several weeks only
  assert.match(columns, /\{ id: "score", label: "Score", shared: "start",/u);
  assert.match(boards, /column\.shared === "start" \? "lb-shared-start" : ""/u);
  // a row per seat, marks and bots included ("—" for a bot's figures); the shared cells only in the block's first row
  const rows = boards.slice(boards.indexOf("const teamRows = (members) => {"), boards.indexOf("const shown = teams ? teamsOf(boss.entries) : boss.entries;"));
  assert.match(rows, /const items = teamSeats\(members\);/u);
  assert.match(rows, /withMain\(seatLine\(item, item\.kind === "player" \? \[memberProof\(item\.entry, proofs, ladder\)\] : \[\]\), item\)/u);
  assert.match(rows, /if \(!column\.shared\) return el\("td", \{ class: ranked\(column\) \}, item\.kind === "bot" \? "—" : column\.value\(item\.entry, boss\)\);/u);
  assert.match(rows, /if \(index\) return null;\s*return el\("td", \{ class: ranked\(column\), rowspan: span \},/u);
  // the block's classes and its hover covering every row of it
  assert.match(rows, /\["lb-team-row", index \? "" : "lb-team-first", index === items\.length - 1 \? "lb-team-last" : "", own \? "is-own" : ""\]/u);
  assert.match(rows, /for \(const row of block\) row\.classList\.toggle\("is-hover", on\);/u);
  assert.doesNotMatch(boards, /Also on this run|alsoLine/u);                  // the also-players are seat lines now
  assert.match(css, /\.lb-table \.lb-shared-start \{ border-left: 1px solid/u);
  assert.match(css, /\.lb-table tr\.lb-team-row\.lb-team-last td, \.lb-table tr\.lb-team-row td\[rowspan\] \{ border-bottom: 2px solid var\(--line\); \}/u);
  assert.match(css, /\.lb-table tr\.lb-team-row td\[rowspan\] \{ vertical-align: middle; \}/u);
  assert.match(css, /\.lb-table tbody tr\.lb-team-row\.is-hover \{ background:/u);
  assert.match(css, /\.lb-table \.lb-result \{ flex-wrap: nowrap; \}/u);
  assert.doesNotMatch(css, /\.lb-also \{|\.lb-table \.lb-also/u);
});

test("Submitted: a column and a button of View all; it sorts newest first, again oldest first, places kept", () => {
  assert.match(boards, /\{ id: "date", label: "Submitted", shared: true,/u);
  assert.match(boards, /if \(id === "date"\) state\.viewOrder = flip && state\.viewOrder === "submitted" \? "submitted_asc" : "submitted";/u);
  assert.match(boards, /sortable: column\.id === "date" \|\| LADDERS\.some\(\(item\) => item\.id === column\.id\),/u);
  // the request: View all asks the API for that order (ask.set("order", state.viewOrder)), and a link keeps it
  assert.match(boards, /\["asc", "desc", "submitted", "submitted_asc"\]\.includes\(state\.order\)/u);
  assert.match(boards, /if \(state\.viewOrder\) ask\.set\("order", state\.viewOrder\);/u);
  // the Sim and Egg Heist tables keep their own "Last updated" (when the run was played)
  assert.equal(boards.match(/label: "Last updated", sort: "played_at"/gu)?.length, 3);
});

test("View all on a phone: a block per team, the run's values stacked on the right, the ladders' buttons doing what the headers do", () => {
  assert.match(boards, /showStack\(fullStack\(\{ boss, ladder, teams, shown \}\)\);/u);
  assert.match(boards, /ladderChips\(submitted \? "" : ladder\.id, \(id\) => sortBy\(id\), null, \[submittedChip\]\)/u);
  // top to bottom: score and stars on one line, team DPS, the outcome, when it was submitted, then the tag and icons
  assert.match(boards, /el\("span", \{ class: "lb-stack-score" \}, el\("b", \{ text: number\(lead\.score\) \}\), stars\(lead\.stars\)\),\s*el\("span", \{ class: "lb-stack-teamdps" \}[^\n]*\n\s*el\("span", \{ class: "lb-stack-outcome", text \}\),\s*fightLink\(lead, ladder\),\s*el\("span", \{ class: "lb-stack-when" \}[^\n]*\n\s*el\("span", \{ class: "lb-stack-icons" \}, tag, checkBadge\(rowCheck\(lead, ladder\)\), proof, link\)\)/u);
  // on a phone each player's figures are in the run, a tap away: the list keeps only the one it is ranked by
  assert.match(boards, /openRow\(lead, ladder\), el\("span", \{ class: "lb-stack-rank"/u);
  assert.match(css, /\.lb-stack-num:not\(\.is-ranked\), \.lb-stack-head \.lb-stack-line > span:not\(:first-child, \.is-ranked\) \{ display: none; \}/u);
  // the table hides for the stack from 1200px down; names keep their full text on hover; the list always fits its frame, down to a 360px screen:
  assert.match(css, /@media \(max-width: 1200px\) \{\s*\.lb-table-wrap\.has-stack \.lb-table \{ display: none; \}/u);
  assert.match(boards, /function fullTitle\(node\)/u);
  assert.match(css, /\.lb-stack \{[^}]*grid-template-columns: minmax\(0, 1fr\);[^}]*\}/u);
  assert.doesNotMatch(css, /\.lb-stack \{[^}]*min-width/u);
  // the column lines: before Avg DPS, BREAK, Healing and the run, the same strength, through the labels
  assert.match(css, /--stack-line: 1px solid color-mix\(in srgb, var\(--line\) 68%, transparent\);/u);
  assert.match(css, /\.lb-stack-runhead \{ padding-right: 0\.1rem; border-left: var\(--stack-line\);/u);
  assert.match(css, /\.lb-stack-run \{[^}]*border-left: var\(--stack-line\);/u);
  assert.match(css, /\.lb-table \.lb-own-fig \{ border-left: 1px solid color-mix\(in srgb, var\(--line\) 68%, transparent\);/u);
  // thumb-sized buttons on phones
  assert.match(css, /\.lb-stack-icons > \.lb-proof, \.lb-stack-icons > \.lb-link \{ width: 28px; height: 28px;/u);
});

test("three stages side by side, one at a time from 900px down; View all stacks from 1200px down", () => {
  assert.match(css, /@media \(max-width: 900px\) \{\s*\.lb-bosses \{ grid-template-columns: minmax\(0, 1fr\); \}\s*\.lb-boss\[data-shown="false"\] \{ display: none; \}\s*\.lb-slot-switch \{ display: grid; \}/u);
  assert.match(boards, /window\.matchMedia\?\.\("\(max-width: 900px\)"\)\.addEventListener\?\.\("change", \(\) => showRowsPick\(\)\);/u);
});

test("an also-player's place: 2nd in English, the bare number for the other languages' own texts", () => {
  const alsoPlace = new Function("window", `${/function ordinal\(n\) \{[\s\S]*?\r?\n  \}\r?\n/u.exec(boards)[0]}${/function alsoPlace\([\s\S]*?\r?\n  \}\r?\n/u.exec(boards)[0]}; return alsoPlace;`)({});
  assert.deepEqual(alsoPlace(2, true), ["(2nd)", "Ranked 2nd with another run."]);
  assert.deepEqual(alsoPlace(1, false), ["(1st)", "Ranked 1st with another run."]);
  assert.deepEqual(alsoPlace(12, false), ["(place 12)", "Ranked in place 12 with another run."]);
});

test("season filters start on the current season, with All last and its own value in the address", () => {
  // Egg Heist: the newest season with records; "all" stays in the address and never reaches the API
  assert.match(boards, /if \(!field\.value && seasons\.length\) field\.value = seasons\.sort\(.*numeric: true.*\)\.at\(-1\);/u);
  assert.match(boards, /\.concat\(seasonMode && facets\.cycles\.length \? \[\{ value: ALL, label: "All seasons" \}\] : \[\]\)/u);
  assert.match(boards, /if \(params\.get\("cycle"\) === ALL\) params\.delete\("cycle"\);/u);
  assert.match(boards, /const params = apiQuery\(\);\s*params\.set\("limit"/u);
  assert.match(boards, /else if \(state\.mode === "eggheist"\) eggFromUrl\(\);/u);        // Back and Forward inside the mode
  // Interlink, Per Aniimo: the running season unless the address names a week, a range or all
  assert.match(boards, /const aniimoRange = \(\) => state\.range \|\| \(state\.week \? "" : state\.seasonNow \|\| ""\);/u);
  assert.match(boards, /const PERIODS = Object\.freeze\(\{ week: "Week", split: "Split", season: "Season", all: "All" \}\);/u);
});

test("the visitor's own name stands on the coloured pill and says \"You\" on hover, in every language; no tag beside it", () => {
  assert.match(boards, /return entry\.own \? ownName\(name\) : name;/u);
  assert.match(boards, /node\.classList\.add\("is-you"\);[^]{0,120}removeAttribute\("title"\);\s*node\.title = "You";/u);
  assert.match(boards, /\(entry\.own \? ownName : \(node\) => node\)\(el\("button", \{\s*type: "button", class: "lb-expand"/u);
  assert.doesNotMatch(boards + css, /lb-you|is-own-name/u);
  assert.match(css, /\.lb-main \.is-you \{[^}]*background: var\(--accent-2\); color: var\(--on-highlight\);/u);
});

test("names on the cards are whole and on one line: a long one takes room from its neighbours, a row of long ones gets smaller", () => {
  assert.match(css, /\.lb-four \{[^}]*grid-template-columns: repeat\(4, minmax\(max-content, 1fr\)\);/u);
  assert.match(css, /\.lb-seat4 > \.lb-who-name \{[^}]*font-size: calc\(0\.78rem \* var\(--fit, 1\)\);/u);
  assert.match(css, /\.lb-who-name > \.lb-name \{[^}]*white-space: nowrap; \}/u);
  assert.doesNotMatch(css, /line-clamp/u);
  assert.match(boards, /fitted\(el\("span", \{ class: "lb-four" \}, \.\.\.teamSeats\(members\)\.map\(seatCell\)\)\)/u);
});
