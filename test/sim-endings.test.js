// How a Holo-Battle Sim run ended, off its own end screen (reader/src/ending.rs, simEnding in src/index.js): a lost run is on no
// board and counts nowhere, and its player sees it as failed. Every picture, player and run here is made up.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { blank, png } from "./made-up-art.js";
import worker from "../src/index.js";
import { ENDING_READER_VERSION, pictureReader } from "../src/picture-reader.js";

const MODULE = new WebAssembly.Module(readFileSync(resolve(import.meta.dirname, "..", "src", "picture-reader.wasm")));
const ORIGIN = "https://aniilogs.app";
const API = "https://api.aniilogs.example";
const STAFF = "500000000000000001";

// an end screen in its window: a dark room, the panel's white stripe, the bar with its bright letters ("MVP"), the title
function endScreen(bar, w = 1280, h = 720, panel = [250, 250, 252], title = bar === GOLD ? [250, 225, 150] : [235, 235, 240]) {
  const screen = blank(w, h, [40, 44, 70, 255]);
  const u = Math.min(w, (h * 16) / 9);
  const fill = (x0, y0, x1, y1, colour) => {
    for (let y = Math.round((h - (u * 9) / 16) / 2 + (y0 * u * 9) / 16); y < (h - (u * 9) / 16) / 2 + (y1 * u * 9) / 16; y += 1) {
      for (let x = Math.round(w / 2 + (x0 - 0.5) * u); x < w / 2 + (x1 - 0.5) * u; x += 1) screen.data.set(colour, (y * w + x) * 4);
    }
  };
  fill(0.12, 0.2, 0.133, 0.85, panel);
  fill(0.32, 0.25, 0.45, 0.31, bar);
  fill(0.34, 0.2563, 0.37, 0.269, [250, 250, 245]);
  fill(0.48, 0.15, 0.525, 0.18, title);
  return png(screen);
}
const GOLD = [232, 190, 122];
const BLUE = [98, 108, 122];
const WON = endScreen(GOLD);
const LOST = endScreen(BLUE);
const FADING = endScreen(GOLD.map((v, i) => Math.round((v + BLUE[i]) / 2)));

test("an end screen's bar tells a win from a loss, in every window, without any art; anything else says nothing", async () => {
  const reader = await pictureReader(MODULE, []);
  for (const [w, h] of [[1280, 720], [1920, 1080], [2560, 1080], [1280, 536], [1600, 1200]]) {
    assert.deepEqual([GOLD, BLUE].map((bar) => reader.ending(endScreen(bar, w, h)).result), ["won", "lost"], `${w} x ${h}`);
  }
  assert.deepEqual(reader.ending(LOST), { result: "lost", stripe: 1, gold: -19 });
  assert.equal(reader.ending(FADING).result, null);
  assert.equal(reader.ending(endScreen(BLUE, 1280, 720, undefined, [250, 225, 150])).result, null);  // a win whose bar isn't there yet
  assert.equal(reader.ending(endScreen(BLUE, 1280, 720, [40, 44, 70])).result, null);                // no end screen
  assert.equal(reader.ending(png(blank(1280, 720, [255, 255, 255, 255]))).result, null);             // white all over
  assert.equal(reader.ending(new Uint8Array([1, 2, 3])), null);                                      // no picture
});

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  const dir = resolve(import.meta.dirname, "..", "migrations");
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) sqlite.exec(readFileSync(resolve(dir, file), "utf8"));
  const statement = (sql, values = []) => ({
    async first() { return sqlite.prepare(sql).get(...values) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...values) }; },
    async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }; },
  });
  const DB = { prepare: (sql) => ({ ...statement(sql), bind: (...values) => statement(sql, values) }), batch: (list) => Promise.all(list.map((item) => item.run())) };
  const files = new Map();
  const EVIDENCE = {
    async put(key, body) { files.set(key, new Uint8Array(await new Response(body).arrayBuffer())); },
    async get(key) { const bytes = files.get(key); return bytes ? { body: bytes, async arrayBuffer() { return bytes.slice().buffer; } } : null; },
    async delete(key) { files.delete(key); },
  };
  const env = { DB, EVIDENCE, ASSETS: { fetch: async () => new Response("", { status: 404 }) }, PICTURE_READER: MODULE, PUBLIC_SITE_ORIGIN: ORIGIN, LEADERBOARD_PUBLIC: "true", ADMIN_DISCORD_IDS: STAFF };
  const call = async (path, { as, method = "GET", body, form } = {}) => {
    const headers = new Headers();
    if (as) { headers.set("authorization", `Bearer ${as}`); headers.set("origin", ORIGIN); }
    if (body) headers.set("content-type", "application/json");
    const response = await worker.fetch(new Request(`${API}${path}`, { method, headers, body: form || (body && JSON.stringify(body)) }), env);
    assert.ok(response.ok, `${path}: ${response.status} ${await response.clone().text()}`);
    return response.json();
  };
  const player = async (n, name) => {
    const discordId = String(500000000000000000n + BigInt(n));
    const session = `s${n}`.padEnd(48, "x");
    const hash = Buffer.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(session)))).toString("base64url");
    const now = Math.floor(Date.now() / 1000);
    sqlite.prepare("INSERT INTO users VALUES (?, ?, ?, NULL, ?, ?)").run(discordId, name.toLowerCase(), name, now, now);
    sqlite.prepare("INSERT INTO profiles (discord_id, display_name, bio, is_public, public_id, created_at, updated_at) VALUES (?, ?, NULL, 1, ?, ?, ?)").run(discordId, name, `madeup0${n}`, now, now);
    sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)").run(hash, discordId, now, now + 3600);
    const { token } = await call("/api/leaderboard/tokens", { as: session, method: "POST", body: { label: "PC" } });
    const gameUid = String(303000000000 + n);
    await call("/api/leaderboard/characters", { as: token, method: "POST", body: { gameUid, name } });
    return { session, token, gameUid, publicId: `madeup0${n}` };
  };
  // a run as the app sends it: cleared, whatever its picture shows
  const send = (who, id, clearTimeS, { full = null, crop = full, extra = {}, cleared = true } = {}) => {
    const form = new FormData();
    form.set("submission", JSON.stringify({ kind: "sim_run", clientRunId: id, gameUid: who.gameUid, trial: "Lightning Training", difficulty: "Trial", clearTimeS, cleared,
      partySize: 1, playedAt: 1795000000 + clearTimeS, extra }));
    if (crop) form.set("evidence", new Blob([crop], { type: "image/png" }), "result.png");
    if (full) form.set("evidence_full", new Blob([full], { type: "image/png" }), "full.png");
    return call("/api/leaderboard/submissions?link=1", { as: who.token, method: "POST", form });
  };
  const board = async (more = "") => (await call(`/api/leaderboard/entries?kind=sim_run${more}`)).entries.map((entry) => entry.submissionId);
  const row = (id) => { const found = sqlite.prepare("SELECT cleared, outcome, status, extra_json AS extra FROM leaderboard_submissions WHERE submission_id = ?").get(id);
    return { cleared: found.cleared, outcome: found.outcome, status: found.status, read: JSON.parse(found.extra || "{}").endingRead }; };
  const history = async (who) => (await call("/api/profile/history", { as: who.session })).runs;
  const catchUp = () => call("/api/admin/pictures/read", { as: staff.session, method: "POST", body: { max: 5 } });
  const staff = await player(1, "Staff");
  return { sqlite, env, call, player, send, board, row, history, catchUp, staff };
}

test("a lost run is stored, on no board and in no count, and only its player sees it, as failed; a won one is untouched", async () => {
  const { sqlite, call, player, send, board, row, history } = await setup();
  const aster = await player(2, "Aster");
  const briar = await player(3, "Briar");
  const won = await send(aster, "w1", 700, { full: WON });
  assert.deepEqual(won.standing, { best: true, position: 1, of: 1, counts: "players" });
  assert.deepEqual([row(won.submissionId).cleared, row(won.submissionId).outcome, row(won.submissionId).read.result, row(won.submissionId).read.v], [1, null, "won", ENDING_READER_VERSION]);
  // faster than anyone, and lost
  const lost = await send(briar, "l1", 500, { full: LOST });
  assert.deepEqual([lost.standing, lost.link], [undefined, `${ORIGIN}/leaderboard/?mode=sim&run=${lost.submissionId}`]);
  const { read, ...stored } = row(lost.submissionId);
  assert.deepEqual(stored, { cleared: 0, outcome: "invalid", status: "visible" });
  assert.deepEqual([read.result, read.sent], ["lost", 1]);
  // a player's own best stays their win, and the loss tells no standing either
  const worse = await send(aster, "l2", 400, { full: LOST });
  assert.equal(worse.standing, undefined);
  for (const more of ["", "&best=0", "&unlinked=1&best=0", "&sort=player", "&sort=cleared&best=0", "&cleared=1"]) assert.deepEqual(await board(more), [won.submissionId], more);
  assert.deepEqual(await board("&mine=1&best=0"), [won.submissionId]);
  const facets = await call("/api/leaderboard/facets?mode=sim");
  assert.deepEqual([facets.kinds, facets.difficulties, facets.trials.map((trial) => trial.count)], [[{ value: "sim_run", count: 1 }], [{ value: "Trial", count: 1 }], [1]]);
  // the profiles: a place and a trophy for the win alone
  const [first, second] = await Promise.all([aster, briar].map((who) => call("/api/profile/overview", { as: who.session })));
  assert.deepEqual([first, second].map((profile) => (profile.leaderboards?.sim_run || []).map((entry) => entry.submissionId)), [[won.submissionId], []]);
  assert.deepEqual([first, second].map((profile) => (profile.trophies || []).filter((trophy) => trophy.mode === "sim").map((trophy) => trophy.value)), [[700], []]);
  // the player's own history has it, as failed; the list for aLogs says it isn't cleared; the run viewer says it too
  assert.deepEqual((await history(briar)).map((run) => [run.submissionId, run.outcome, run.cleared, run.clearTimeS]), [[lost.submissionId, "failed", false, 500]]);
  assert.deepEqual((await history(aster)).map((run) => [run.outcome, run.cleared]), [[null, true], ["failed", false]]);
  // Run History: a loss is a run and no clear, in the totals and on its day, and by result it stands below a slower win
  const page = await call("/api/profile/history?page=1&sort=result", { as: aster.session });
  assert.deepEqual([page.totals.runs, page.totals.cleared, Object.values(page.days).reduce((sum, day) => sum + day.cleared, 0)], [2, 1, 1]);
  assert.deepEqual(page.runs.map((run) => run.outcome), [null, "failed"]);
  assert.deepEqual((await call("/api/profile/history?page=1&sort=result&order=asc", { as: aster.session })).runs.map((run) => run.outcome), ["failed", null]);
  // (a visitor of the open list doesn't)
  sqlite.prepare("UPDATE profiles SET preferences_json = ?").run(JSON.stringify({ runsPublic: true }));
  assert.deepEqual((await call(`/api/profiles/${aster.publicId}/history`)).runs.map((run) => run.submissionId), [won.submissionId]);
  assert.deepEqual((await call(`/api/leaderboard/characters/runs?uid=${briar.gameUid}`, { as: briar.token })).runs.map((run) => [run.cleared, run.timeS]), [[false, 500]]);
  assert.equal((await call(`/api/leaderboard/submissions/${lost.submissionId}/evidence?shot=list`)).fight.failed, true);
  assert.equal((await call(`/api/leaderboard/submissions/${won.submissionId}/evidence?shot=list`)).fight.failed, undefined);
  // the reader's own notes stay on the server
  assert.doesNotMatch(JSON.stringify(await call("/api/leaderboard/entries?kind=sim_run")), /endingRead/u);
});

test("not sure, or no picture: the run stands as sent; the app can't set the reading; the crop is read when there is no whole screen", async () => {
  const { player, send, board, row } = await setup();
  const who = await player(2, "Cobalt");
  const fading = await send(who, "f", 600, { full: FADING, extra: { endingRead: { v: 99, result: "lost" } } });
  const bare = await send(who, "n", 610, { extra: { endingRead: { v: 99, result: "lost" } } });
  const crop = await send(who, "c", 620, { crop: LOST });
  assert.deepEqual([fading, bare, crop].map((run) => [row(run.submissionId).cleared, row(run.submissionId).read?.result]), [[1, null], [1, undefined], [0, "lost"]]);
  assert.equal(row(fading.submissionId).read.v, ENDING_READER_VERSION);
  assert.deepEqual(await board("&best=0"), [fading.submissionId, bare.submissionId]);
});

test("a run sent again: a loss stands until a new picture shows a win", async () => {
  const { player, send, board, row } = await setup();
  const who = await player(2, "Dorian");
  const { submissionId } = await send(who, "r", 600, { full: LOST });
  const state = () => [row(submissionId).cleared, row(submissionId).outcome, row(submissionId).read.result];
  assert.equal((await send(who, "r", 600)).standing, undefined);                                     // without a picture
  assert.deepEqual(state(), [0, "invalid", "lost"]);
  await send(who, "r", 600, { full: FADING });                                                       // one that says nothing
  assert.deepEqual(state(), [0, "invalid", null]);
  assert.deepEqual((await send(who, "r", 600, { full: WON })).standing, { best: true, position: 1, of: 1, counts: "players" });
  assert.deepEqual(state(), [1, null, "won"]);
  await send(who, "r", 600, { full: LOST });
  assert.deepEqual(state(), [0, "invalid", "lost"]);
  assert.deepEqual(await board(), []);
});

test("a win sent while nothing can be read comes back once it is", async () => {
  const { env, player, send, board, row, catchUp } = await setup();
  const who = await player(2, "Dune");
  const { submissionId } = await send(who, "r", 600, { full: LOST });
  env.PICTURE_READER = null;
  await send(who, "r", 600, { full: WON });
  assert.deepEqual([row(submissionId).cleared, row(submissionId).read], [0, { sent: 1 }]);
  env.PICTURE_READER = MODULE;
  await catchUp();
  assert.deepEqual([row(submissionId).cleared, row(submissionId).outcome, await board()], [1, null, [submissionId]]);
});

test("a picture that says nothing doesn't end it: the other one is read, and a reader that didn't start gets another turn", async () => {
  const { sqlite, env, call, player, send, board, row, catchUp, staff } = await setup();
  const who = await player(2, "Garnet");
  const state = (id) => [row(id).cleared, row(id).read?.result, row(id).read?.v];
  const LOSS = [0, "lost", ENDING_READER_VERSION];
  // a broken whole picture beside the small one
  assert.deepEqual(state((await send(who, "b", 600, { full: new Uint8Array([1, 2, 3]), crop: LOST })).submissionId), LOSS);
  // the whole picture is stored unread; then the small one comes alone and isn't sure
  env.PICTURE_READER = null;
  const levels = [1, 2, 3, 9].map((n, i) => ({ n, of: 9, t: 1795000040 + i * 40 }));                 // (a counter that skipped)
  const extra = { stages: { of: 9, visits: [{ enteredAt: 1795000000, leftAt: 1795000170, fromStart: true, levels, areas: [], fights: [], reads: { made: 50, counter: 48 } }] } };
  const { submissionId } = await send(who, "s", 500, { full: LOST, extra });
  const flags = (id) => JSON.parse(sqlite.prepare("SELECT verify_json AS v FROM leaderboard_submissions WHERE submission_id = ?").get(id).v).reviewOnly?.flags.length;
  assert.equal(flags(submissionId), 1);
  env.PICTURE_READER = MODULE;
  await send(who, "s", 500, { crop: FADING });
  assert.deepEqual([state(submissionId), await board()], [[1, undefined, undefined], [submissionId]]);
  env.PICTURE_READER = new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 2, 7, 1, 1, 97, 1, 98, 0, 0]));
  await catchUp();
  assert.deepEqual(state(submissionId), [1, undefined, undefined]);
  env.PICTURE_READER = MODULE;
  await catchUp();
  assert.deepEqual([state(submissionId), await board()], [LOSS, []]);
  // and nobody has to look at the levels of a lost run, not after a recount either
  assert.equal(flags(submissionId), undefined);
  const won = (await send(who, "w", 700, { full: WON, extra })).submissionId;
  assert.equal((await call("/api/admin/sim-levels", { as: staff.session, method: "POST", body: { apply: true } })).flags, 0);
  assert.deepEqual([submissionId, won].map(flags), [undefined, 1]);
});

test("stored runs are read once, the newest first; a loss is one whatever staff said; the kept answers are renewed", async () => {
  const { sqlite, env, call, player, send, board, row, catchUp, staff } = await setup();
  const who = await player(2, "Ember");
  env.PICTURE_READER = null;                                                                         // as before this reading
  const ids = {};
  for (const [name, time, picture] of [["won", 700, WON], ["lost", 600, LOST], ["confirmed", 500, LOST], ["hidden", 400, LOST], ["gone", 300, LOST], ["newest", 200, LOST]]) {
    ids[name] = (await send(who, name, time, { full: picture })).submissionId;
    sqlite.prepare("UPDATE leaderboard_submissions SET created_at = ? WHERE submission_id = ?").run(Math.floor(Date.now() / 1000) - time, ids[name]);
  }
  sqlite.prepare("UPDATE leaderboard_submissions SET verify_state = 'confirmed' WHERE submission_id = ?").run(ids.confirmed);
  await call(`/api/leaderboard/submissions/${ids.hidden}`, { as: staff.session, method: "PATCH", body: { status: "hidden", reason: "cheated" } });
  sqlite.prepare("UPDATE leaderboard_submissions SET extra_json = json_set(extra_json, '$.proofFull.evidence', 'missing') WHERE submission_id = ?").run(ids.gone);
  assert.deepEqual(await board("&best=0&sort=clear_time_s&order=asc"), [ids.newest, ids.gone, ids.confirmed, ids.lost, ids.won]);
  assert.equal((await catchUp()).endings, 0);
  env.PICTURE_READER = MODULE;
  const version = () => sqlite.prepare("SELECT version FROM board_version").get().version;
  const before = version();
  assert.equal((await catchUp()).endings, 5);
  assert.ok(version() > before);
  assert.deepEqual([row(ids.newest).outcome, row(ids.lost).outcome, row(ids.won).read], ["invalid", "invalid", { sent: 1 }]);     // the oldest waits
  assert.equal((await catchUp()).endings, 1);
  assert.equal((await catchUp()).endings, 0);
  assert.deepEqual(["won", "lost", "newest", "gone", "confirmed", "hidden"].map((name) => { const { cleared, outcome, status, read } = row(ids[name]); return [cleared, outcome, status, read.result]; }), [
    [1, null, "visible", "won"], [0, "invalid", "visible", "lost"], [0, "invalid", "visible", "lost"], [1, null, "visible", null],
    [0, "invalid", "visible", "lost"], [0, "invalid", "hidden", "lost"]]);
  assert.deepEqual(await board("&best=0&sort=clear_time_s&order=asc"), [ids.gone, ids.won]);
  // shown again by staff, a lost run is still on no board
  await call(`/api/leaderboard/submissions/${ids.hidden}`, { as: staff.session, method: "PATCH", body: { status: "visible" } });
  assert.deepEqual([row(ids.hidden).status, await board("&best=0&sort=clear_time_s&order=asc")], ["visible", [ids.gone, ids.won]]);
  // a later version that finds a win gives back what the app sent
  sqlite.prepare("UPDATE leaderboard_submissions SET extra_json = json_set(extra_json, '$.endingRead.v', 0, '$.proofFull.evidence', (SELECT json_extract(w.extra_json, '$.proofFull.evidence') FROM leaderboard_submissions w WHERE w.submission_id = ?)) WHERE submission_id = ?").run(ids.won, ids.lost);
  await catchUp();
  assert.deepEqual([row(ids.lost).cleared, row(ids.lost).outcome, row(ids.lost).read.result, row(ids.lost).read.sent], [1, null, "won", 1]);
});

test("after a deploy the stored runs follow by themselves, ten a turn, beside what the site is asked for", async (t) => {
  const { env, call, player, send, board } = await setup();
  const who = await player(2, "Fenwick");
  env.PICTURE_READER = null;
  for (let i = 0; i < 12; i += 1) await send(who, `r${i}`, 600 + i, { full: LOST });
  assert.equal((await board("&best=0")).length, 12);
  env.PICTURE_READER = MODULE;
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
  const visit = async () => {
    const later = [];
    const response = await worker.fetch(new Request(`${API}/api/leaderboard/facets?mode=sim`), env, { waitUntil: (promise) => later.push(promise) });
    let done = false;
    Promise.all(later).then(() => { done = true; });
    while (!done) { t.mock.timers.tick(500); await new Promise((resolve) => { setImmediate(resolve); }); }
    return (await response.json()).kinds[0]?.count ?? 0;
  };
  assert.equal(await visit(), 12);                                                                   // the answer didn't wait
  assert.equal((await board("&best=0")).length, 2);
  t.mock.timers.tick(60000);
  await visit();
  assert.deepEqual(await board("&best=0"), []);
  assert.equal(await call("/api/leaderboard/facets?mode=sim").then((facets) => facets.kinds.length), 0);
});

test("My runs and the run's viewer say Defeat, in the game's own words, with the time", () => {
  const page = readFileSync(resolve(import.meta.dirname, "..", "public", "profile.js"), "utf8");
  const part = page.slice(page.indexOf("function historyNumbers("), page.indexOf("// Battle Data's Total Damage"));
  const { historyNumbers, historyChips } = new Function("clockTime", "numberFormat", "element", `${part}; return { historyNumbers, historyChips };`)(
    (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`, { format: String }, (_tag, cls, text) => ({ cls, text }));
  const lost = { mode: "sim", kind: "sim_run", outcome: "failed", cleared: false, clearTimeS: 605 };
  assert.equal(historyNumbers(lost), "10:05");
  assert.deepEqual(historyChips(lost), [{ cls: "history-chip is-invalid", text: "Defeat", title: "This run was lost: it's on no board." }]);
  assert.deepEqual([historyNumbers({ ...lost, outcome: null, cleared: true }), historyChips({ ...lost, outcome: null, cleared: true })], ["cleared in 10:05", []]);
  assert.deepEqual(historyChips({ ...lost, newBests: ["time"] }).map((chip) => chip.text), ["Defeat"]);       // a loss is nobody's best
  const word = (language) => JSON.parse(readFileSync(resolve(import.meta.dirname, "..", "public", "i18n", language, "common.json"), "utf8"))["common.defeat"];
  assert.deepEqual(["en", "de-DE", "es-ES", "fr-FR", "id-ID", "ja", "ko", "pt-PT", "ru-RU", "th-TH", "vi-VN", "zh-CN", "zh-TW"].map(word),
    ["Defeat", "Niederlage", "Derrota", "Défaite", "Kalah", "失敗", "실패", "Derrota", "Поражение", "พ่ายแพ้", "Bại Trận", "失败", "失敗"]);
});
