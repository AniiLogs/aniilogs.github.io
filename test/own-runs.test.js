// A player's own runs for the record aLogs keeps on their PC: GET /api/leaderboard/characters/runs. Every player, UID
// and run here is made up.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import worker from "../src/index.js";

const ORIGIN = "https://aniilogs.app";
const API = "https://api.aniilogs.example";
const PATH = "/api/leaderboard/characters/runs";
const BOSS = { id: "80000100", name: "Omega Tucking", level: 60 };

async function tokenHash(token) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return Buffer.from(digest).toString("base64url");
}

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  const dir = resolve(import.meta.dirname, "..", "migrations");
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) sqlite.exec(readFileSync(resolve(dir, file), "utf8"));
  const statement = (sql, values = []) => ({
    async first() { return sqlite.prepare(sql).get(...values) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...values) }; },
    async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }; },
  });
  const DB = {
    prepare(sql) { return { ...statement(sql), bind: (...values) => statement(sql, values) }; },
    async batch(statements) { return Promise.all(statements.map((item) => item.run())); },
  };
  const ASSETS = { fetch: async () => new Response("Not found", { status: 404 }) };
  return { env: { DB, ASSETS, PUBLIC_SITE_ORIGIN: ORIGIN, LEADERBOARD_PUBLIC: "true" }, sqlite };
}

function call(env, path, { session, token, method = "GET", body } = {}) {
  const headers = new Headers();
  if (session) { headers.set("authorization", `Bearer ${session}`); headers.set("origin", ORIGIN); }
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (body !== undefined) headers.set("content-type", "application/json");
  return worker.fetch(new Request(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
}

// (a week from 4000 on: 20 stars left and right, 40 in the middle)
const WEEK = { id: "4001", bosses: ["80000901", "80000902", "80000903"].map((id) => ({ id, name: "Somebody" })) };
let nextId = 0;
async function player(env, sqlite, name) {
  nextId += 1;
  const discordId = String(500000000000000000n + BigInt(nextId));
  const session = `p${String(nextId).padStart(3, "0")}`.padEnd(48, "y");
  const now = Math.floor(Date.now() / 1000);
  sqlite.prepare("INSERT INTO users VALUES (?, ?, ?, NULL, ?, ?)").run(discordId, name.toLowerCase(), name, now, now);
  sqlite.prepare("INSERT INTO profiles (discord_id, display_name, bio, is_public, public_id, created_at, updated_at) VALUES (?, ?, NULL, 1, ?, ?, ?)")
    .run(discordId, name, `pub${nextId}`, now, now);
  sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)").run(await tokenHash(session), discordId, now, now + 3600);
  const { token } = await (await call(env, "/api/leaderboard/tokens", { session, method: "POST", body: { label: "PC" } })).json();
  const who = { name, token, session, discordId };
  who.gameUid = await character(env, who, name);
  return who;
}
async function character(env, who, name) {
  nextId += 1;
  const gameUid = String(303000000000 + nextId);
  assert.ok((await call(env, "/api/leaderboard/characters", { token: who.token, method: "POST", body: { gameUid, name } })).status < 300);
  return gameUid;
}

async function send(env, who, record) {
  const response = await call(env, "/api/leaderboard/submissions", { token: who.token, method: "POST", body: { gameUid: who.gameUid, ...record } });
  assert.ok([200, 201].includes(response.status), `${record.clientRunId}: ${response.status} ${await response.clone().text()}`);
}
const interlink = (id, at, more = {}) => ({ kind: "interlink_run", clientRunId: id, cycle: "3005", boss: BOSS, score: 30000, stars: 15, clearTimeS: 170.5,
  cleared: true, teamDps: 30000, playedAt: 1792700000 + at, players: [], extra: {}, ...more });
const runs = async (env, who, uid = who.gameUid, more = "") => {
  const response = await call(env, `${PATH}?uid=${uid}${more}`, { token: who.token });
  assert.equal(response.status, 200, await response.clone().text());
  return response.json();
};

test("an Interlink run with what the record shows of it, and no team mate's UID", async () => {
  const { env, sqlite } = await setup();
  const briar = await player(env, sqlite, "Briar");
  const ansel = await player(env, sqlite, "Ansel");
  await send(env, briar, interlink("20261026_201320_Omega_Tucking", 0, {
    players: [{ name: "Ansel", stat: "Damage", value: 900000, avgDps: 9000, breakValue: 12, damageTaken: 300, heal: 0, uid: ansel.gameUid },
      { name: "Briar", self: true, stat: "Break", value: 800, avgDps: 21000, breakValue: 800, damageTaken: 100, heal: 5 }],
    extra: { starCap: 20, timeLimitS: 180, trackedFromStart: true, endedByLeader: true, instanceId: "secret-instance", lineup: [
      { slot: 0, name: "Ansel", aniimo: "Celestis", aniimoLevel: 60, cp: 41000, team: [{ aniimo: "Celestis" }] },
      { slot: 1, name: "Briar", self: true, aniimo: "Somniwing", aniimoLevel: 60, cp: 42000, team: [{ aniimo: "Somniwing", cp: 42000 }, { aniimo: "Wavwal" }] }] } }));
  sqlite.prepare("UPDATE leaderboard_submissions SET evidence_key = 'evidence/x.jpg', battle_evidence_key = 'evidence/y.jpg'").run();
  const { runs: [run, ...others], next } = await runs(env, briar);
  assert.deepEqual([others.length, next], [0, null]);
  const { lineup, players, ...rest } = run;
  assert.deepEqual(rest, { id: rest.id, clientRunId: "20261026_201320_Omega_Tucking", kind: "interlink_run", at: 1792700000, week: "3005",
    boss: { id: "80000100", name: "Omega Tucking", level: 60 }, second: null, trial: null, difficulty: null, timeS: 170.5, timeLimitS: 180, cleared: true,
    score: 30000, stars: 15, starCap: 20, endedByLeader: true, fromStart: true, teamDps: 30000, damage: null, team: ["Somniwing", "Wavwal"],
    pictures: ["result", "battle"], link: `https://aniilogs.app/leaderboard/?mode=interlink&run=${rest.id}` });
  assert.deepEqual(players.map((p) => [p.name, p.self, p.ai, p.stat, p.value, p.avgDps, p.breakValue, p.damageTaken, p.heal]),
    [["Ansel", false, false, "Damage", 900000, 9000, 12, 300, 0], ["Briar", true, false, "Break", 800, 21000, 800, 100, 5]]);
  assert.deepEqual(lineup.map((p) => [p.slot, p.name, p.self === true, p.aniimo, p.cp]), [[0, "Ansel", false, "Celestis", 41000], [1, "Briar", true, "Somniwing", 42000]]);
  const text = JSON.stringify(run);
  assert.ok(!text.includes(ansel.gameUid) && !text.includes("secret-instance") && !text.includes("evidence/"), text);
});

test("a Holo-Battle Sim run is named as aLogs' own list names it", async () => {
  const { env, sqlite } = await setup();
  const briar = await player(env, sqlite, "Briar");
  await send(env, briar, { kind: "sim_run", clientRunId: `sim-${briar.gameUid}-1792700500`, cycle: "2", trial: "Earth", difficulty: "Trial", clearTimeS: 301.25, cleared: true,
    playedAt: 1792700500, players: [], extra: { trial: "Earth Training", element: "Earth", setup: { team: [{ name: "Turbo", level: 60, mvp: true }, { name: "Wavwal", nickname: "Wally", level: 60 }] } } });
  const { runs: [run] } = await runs(env, briar);
  assert.deepEqual([run.kind, run.trial, run.difficulty, run.timeS, run.cleared, run.at, run.team, run.boss, run.week, run.players, run.lineup, run.pictures],
    ["sim_run", "Earth Training", "Trial", 301.25, true, 1792700500, ["Turbo", "Wavwal"], null, null, [], [], []]);
  assert.equal(run.link, `https://aniilogs.app/leaderboard/?mode=sim&run=${run.id}`);
});

test("only this account's runs of the character asked for; never without a sign-in", async () => {
  const { env, sqlite } = await setup();
  const briar = await player(env, sqlite, "Briar");
  const ansel = await player(env, sqlite, "Ansel");
  const second = await character(env, briar, "Bramble");
  await send(env, briar, interlink("20261026_201320_A", 0));
  await send(env, briar, interlink("20261026_211320_B", 3600, { gameUid: second }));
  await send(env, ansel, interlink("20261026_221320_C", 7200));
  const ids = async (who, uid) => (await runs(env, who, uid)).runs.map((run) => run.clientRunId);
  assert.deepEqual(await ids(briar), ["20261026_201320_A"]);
  assert.deepEqual(await ids(briar, second), ["20261026_211320_B"]);
  assert.deepEqual(await ids(briar, ansel.gameUid), []);
  assert.equal((await call(env, `${PATH}?uid=${briar.gameUid}`)).status, 401);
  assert.equal((await call(env, `${PATH}?uid=${briar.gameUid}`, { token: "alb_nobody" })).status, 401);
  for (const uid of ["", "12ab", "1' OR '1'='1"]) assert.equal((await call(env, `${PATH}?uid=${encodeURIComponent(uid)}`, { token: briar.token })).status, 400);
  // the site's own pages may ask too; nobody keeps the answer
  const page = await call(env, `${PATH}?uid=${briar.gameUid}`, { session: briar.session });
  assert.deepEqual([page.status, page.headers.get("cache-control")], [200, "no-store"]);
});

test("a run left early is in it, a hidden one and other kinds of records aren't", async () => {
  const { env, sqlite } = await setup();
  const briar = await player(env, sqlite, "Briar");
  await send(env, briar, interlink("20261026_201320_Left", 0, { clearTimeS: 40, stars: 2, cleared: false, extra: { trackedFromStart: false } }));
  await send(env, briar, interlink("20261026_211320_Hidden", 3600));
  await send(env, briar, { ...interlink("best-3005-80000100", 7200), kind: "interlink_best" });
  sqlite.prepare("UPDATE leaderboard_submissions SET status = 'hidden' WHERE client_run_id = '20261026_211320_Hidden'").run();
  assert.equal(sqlite.prepare("SELECT outcome FROM leaderboard_submissions WHERE client_run_id = '20261026_201320_Left'").get().outcome, "invalid");
  const { runs: list } = await runs(env, briar);
  assert.deepEqual(list.map((run) => [run.clientRunId, run.cleared, run.fromStart, run.endedByLeader]), [["20261026_201320_Left", false, false, false]]);
});

test("page by page: every run once, newest first, also among runs of the same second", async () => {
  const { env, sqlite } = await setup();
  const briar = await player(env, sqlite, "Briar");
  await send(env, briar, interlink("20261026_201320_First", 0));
  const row = sqlite.prepare("SELECT * FROM leaderboard_submissions").get();
  const names = Object.keys(row);
  const insert = sqlite.prepare(`INSERT INTO leaderboard_submissions (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`);
  // 449 in all: three to a second, so that a page ends in the middle of one, and some whose time was never sent (their
  // arrival counts)
  for (let n = 1; n < 449; n += 1) {
    const at = n % 50 === 0 ? null : 1792700000 + Math.floor(n / 3) * 60;
    insert.run(...Object.values({ ...row, submission_id: `run-${String((n * 7919) % 100000).padStart(6, "0")}`, client_run_id: `copy-${n}`, played_at: at, created_at: 1792700000 + n }));
  }
  const seen = [];
  let before = "";
  for (let page = 0; page < 5; page += 1) {
    const answer = await runs(env, briar, briar.gameUid, before && `&before=${encodeURIComponent(before)}`);
    seen.push(...answer.runs);
    before = answer.next;
    if (!before) { assert.deepEqual([page, answer.runs.length], [2, 49]); break; }
    assert.equal(answer.runs.length, 200);
  }
  assert.deepEqual([seen[199].at, seen[399].at], [seen[200].at, seen[400].at], "both pages end inside a second");
  assert.equal(new Set(seen.map((run) => run.id)).size, 449);
  assert.ok(seen.every((run, i) => !i || run.at < seen[i - 1].at || (run.at === seen[i - 1].at && run.id < seen[i - 1].id)));
  assert.equal((await call(env, `${PATH}?uid=${briar.gameUid}&before=nonsense`, { token: briar.token })).status, 400);
});

// (Interlink's four cards in seat order, and the Party screen's entries: a lead, its CP and the team)
const CARDS = ["Ansel", "Briar", "Cleo", "Dorian"].map((name, i) => ({ name, stat: "Damage", value: 1000 + i, avgDps: 9000 + i, breakValue: 90 + i, damageTaken: 30 + i, heal: i, ...(name === "Briar" ? { self: true } : {}) }));
const PARTY = [["Ansel", "Celestis", 41000], ["Briar", "Somniwing", 42000], ["Cleo", "Turbo", 43000], ["Dorian", "Wavwal", 44000]]
  .map(([name, aniimo, cp], slot) => ({ slot, name, aniimo, cp, ...(name === "Briar" ? { self: true } : {}), team: [{ aniimo }, { aniimo: `${name}'s second` }] }));
const shown = (run) => run.lineup.map((entry) => [entry.name, entry.aniimo, entry.cp]);

test("everybody keeps their own Aniimo: older aLogs put the party's names on the wrong slots, or sent the lobby before", async () => {
  const { env, sqlite } = await setup();
  const briar = await player(env, sqlite, "Briar");
  const right = [["Ansel", "Celestis", 41000], ["Briar", "Somniwing", 42000], ["Cleo", "Turbo", 43000], ["Dorian", "Wavwal", 44000]];
  const own = ["Somniwing", "Briar's second"];
  await send(env, briar, interlink("20261026_200000_Right", 0, { players: CARDS, extra: { lineup: PARTY } }));
  const named = (order) => PARTY.map((entry, slot) => ({ ...entry, name: order[slot] }));
  await send(env, briar, interlink("20261026_201000_Swapped", 600, { players: CARDS, extra: { lineup: named(["Briar", "Ansel", "Cleo", "Dorian"]) } }));
  const lobby = ["Uma", "Vito", "Wren", "Xeno"].map((name, slot) => ({ slot, name, aniimo: "Boulderan", cp: 1, ...(slot === 1 ? { self: true } : {}), team: [{ aniimo: "Boulderan" }] }));
  await send(env, briar, interlink("20261026_202000_Lobby", 1200, { players: CARDS, extra: { lineup: lobby } }));
  // no card marked as the player's: theirs is the one with their name, wherever the Party screen's mark went with it
  const unmarkedCards = CARDS.map(({ self: _self, ...card }) => card);
  await send(env, briar, interlink("20261026_203000_Unmarked", 1800, { players: unmarkedCards, extra: { lineup: PARTY } }));
  const astray = named(["Briar", "Ansel", "Cleo", "Dorian"]).map(({ self: _self, ...entry }) => ({ ...entry, ...(entry.name === "Briar" ? { self: true } : {}) }));
  await send(env, briar, interlink("20261026_204000_Astray", 2400, { players: unmarkedCards, extra: { lineup: astray } }));
  // the lobby before, with one name read on two of its players
  const doubled = lobby.map((entry, slot) => (slot < 2 ? { ...entry, name: "Briar" } : entry));
  await send(env, briar, interlink("20261026_205000_Doubled", 3000, { players: CARDS, extra: { lineup: doubled } }));
  const [twice, away, unmarked, stale, swapped, plain] = (await runs(env, briar)).runs;
  assert.deepEqual([shown(plain), plain.team], [right, own]);
  assert.deepEqual([shown(swapped), swapped.team], [right, own]);
  assert.deepEqual([shown(stale), stale.team], [CARDS.map((card) => [card.name, null, null]), []]);
  assert.deepEqual([shown(unmarked), unmarked.team], [right, own]);
  assert.deepEqual([shown(away), away.team], [right, own]);
  assert.deepEqual([shown(twice), twice.team], [CARDS.map((card) => [card.name, null, null]), []]);
  // somebody with another name since: the site can't mark their card itself, and the Party's mark stands on another's seat
  const renamed = await player(env, sqlite, "Quillon");
  await send(env, renamed, interlink("20261026_210000_Renamed", 3600, { players: unmarkedCards, extra: { lineup: astray } }));
  const [since] = (await runs(env, renamed)).runs;
  assert.deepEqual([shown(since), since.players.some((card) => card.self), since.team], [right, false, own]);
});

test("a team mate's name put right by their own copy is the same in both lists", async () => {
  const { env, sqlite } = await setup();
  const briar = await player(env, sqlite, "Briar");
  const ansel = await player(env, sqlite, "Ansel");
  sqlite.prepare("UPDATE game_characters SET verified_at = 1").run();
  const misread = (list) => list.map((entry) => (entry.name === "Ansel" ? { ...entry, name: "Anzell" } : entry));
  await send(env, briar, interlink("20261026_200000_Same", 0, { players: misread(CARDS), extra: { instanceId: "inst-1", lineup: misread(PARTY) } }));
  const theirs = (list) => list.map(({ self: _self, ...entry }) => ({ ...entry, ...(entry.name === "Ansel" ? { self: true } : {}) }));
  await send(env, ansel, interlink("20261026_200001_Same", 1, { players: theirs(CARDS), extra: { instanceId: "inst-1", lineup: theirs(PARTY) } }));
  const { runs: [run] } = await runs(env, briar);
  assert.deepEqual(run.players.map((entry) => entry.name), run.lineup.map((entry) => entry.name));
  assert.deepEqual(shown(run)[0], [run.players[0].name, "Celestis", 41000]);
  assert.equal(run.players[0].name, "Ansel");
});

test("a name that isn't settled is still the same in both lists", async () => {
  const { env, sqlite } = await setup();
  const briar = await player(env, sqlite, "Briar");
  await send(env, briar, interlink("20261026_200000_Open", 0, { players: CARDS, extra: { lineup: PARTY } }));
  sqlite.prepare("UPDATE leaderboard_submissions SET players_json = json_set(players_json, '$[2].unsettled', json('true'))").run();
  assert.deepEqual(shown((await runs(env, briar)).runs[0])[2], ["Cleo", "Turbo", 43000]);
});

test("fewer than four cards: each name stays with its own Aniimo, in both lists", async () => {
  const { env, sqlite } = await setup();
  const briar = await player(env, sqlite, "Briar");
  const three = CARDS.slice(0, 3), [ansel, own, cleo] = PARTY;
  // the Party in another order than the cards
  await send(env, briar, interlink("20261026_200000_Order", 0, { players: three, extra: { lineup: [cleo, ansel, own].map((entry, slot) => ({ ...entry, slot })) } }));
  // a name read twice in the Party goes to nobody
  await send(env, briar, interlink("20261026_201000_Twice", 600, { players: three, extra: { lineup: [ansel, own, { ...cleo, name: "Ansel" }] } }));
  // a name put right on its card since
  await send(env, briar, interlink("20261026_202000_Since", 1200, { players: three.map((card) => (card.name === "Ansel" ? { ...card, name: "Anzel" } : card)), extra: { lineup: [{ ...ansel, name: "Anzel" }, own, cleo] } }));
  sqlite.prepare("UPDATE leaderboard_submissions SET players_json = json_set(players_json, '$[0].name', 'Ansel') WHERE client_run_id = '20261026_202000_Since'").run();
  // one player's card missing and another's slot: neither gets the other's
  await send(env, briar, interlink("20261026_202500_Missing", 1500, { players: three, extra: { lineup: [ansel, own, { ...PARTY[3], slot: 2 }] } }));
  sqlite.prepare("UPDATE leaderboard_submissions SET players_json = json_set(players_json, '$[2].name', 'Cleo') WHERE client_run_id = '20261026_202500_Missing'").run();
  // no Party read, and a name that isn't settled: the mains off the picture
  await send(env, briar, interlink("20261026_203000_Mains", 1800, { players: three }));
  const mains = { v: 1, at: 1, cards: PARTY.slice(0, 3).map((entry, card) => ({ card, name: entry.aniimo })) };
  sqlite.prepare("UPDATE leaderboard_submissions SET players_json = json_set(players_json, '$[2].unsettled', json('true')), extra_json = json_set(COALESCE(extra_json, '{}'), '$.mains', json(?)) WHERE client_run_id = '20261026_203000_Mains'").run(JSON.stringify(mains));
  const [pictures, missing, since, twice, order] = (await runs(env, briar)).runs.map((run) => Object.fromEntries(shown(run).filter(([name]) => name).map(([name, aniimo, cp]) => [name, [aniimo, cp]])));
  const right = { Ansel: ["Celestis", 41000], Briar: ["Somniwing", 42000], Cleo: ["Turbo", 43000] };
  assert.deepEqual([order, since], [right, right]);
  assert.deepEqual([twice.Briar, twice.Ansel?.[0] === "Turbo"], [["Somniwing", 42000], false]);
  assert.deepEqual([missing.Ansel, missing.Briar, missing.Cleo?.[0] ?? null], [right.Ansel, right.Briar, null]);
  assert.deepEqual(pictures, { Ansel: ["Celestis", null], Briar: ["Somniwing", null], Cleo: ["Turbo", null] });
});

test("what the run's own pictures showed goes before what aLogs read: a lead off the Party picture, a main off Battle Data", async () => {
  const { env, sqlite } = await setup();
  const briar = await player(env, sqlite, "Briar");
  await send(env, briar, interlink("20261026_200000_Pictures", 0, { players: CARDS, extra: { lineup: PARTY } }));
  const put = (path, value) => sqlite.prepare(`UPDATE leaderboard_submissions SET extra_json = json_set(extra_json, '$.${path}', json(?))`).run(JSON.stringify(value));
  put("leads", { v: 1, at: 1, cards: [{ card: 0, name: "Emberpup", sent: "Celestis" }] });
  put("mains", { v: 1, at: 1, cards: [{ card: 0, name: "Emberpup" }, { card: 3, name: "Besauce" }] });
  const { runs: [run] } = await runs(env, briar);
  assert.deepEqual(shown(run), [["Ansel", "Emberpup", 41000], ["Briar", "Somniwing", 42000], ["Cleo", "Turbo", 43000], ["Dorian", "Besauce", null]]);
  assert.deepEqual(run.lineup[0].team, [{ aniimo: "Emberpup" }, { aniimo: "Ansel's second" }]);
});

test("what older aLogs didn't send and the site knows: the week's stars, and the mains off the Battle Data picture", async () => {
  const { env, sqlite } = await setup();
  const briar = await player(env, sqlite, "Briar");
  await send(env, briar, interlink("20261026_200000_Time", 0, { stars: 6, clearTimeS: 180, cleared: false, players: CARDS }));
  await send(env, briar, interlink("20261026_201000_Unknown", 600, { boss: { id: "1", name: "Somebody", level: 1 }, cycle: "9999" }));
  sqlite.prepare("INSERT INTO interlink_cycles (id, season, start_at, end_at, bosses_json, updated_by, updated_at) VALUES (?, 4, 1, 2, ?, 'x', 1)").run(WEEK.id, JSON.stringify(WEEK.bosses));
  const caps = [["3005", "80000107"], ...WEEK.bosses.slice(0, 2).map((boss) => [WEEK.id, boss.id])];
  for (const [n, [cycle, id]] of caps.entries()) await send(env, briar, interlink(`20261026_21000${n}_Cap`, 1200 + n, { cycle, boss: { id, name: "Somebody", level: 60 } }));
  const mains = { v: 1, at: 1, cards: PARTY.map((entry, card) => ({ card, name: entry.aniimo })) };
  sqlite.prepare("UPDATE leaderboard_submissions SET extra_json = json_set(COALESCE(extra_json, '{}'), '$.mains', json(?)) WHERE client_run_id = '20261026_200000_Time'").run(JSON.stringify(mains));
  const [centre, side, before, unknown, time] = (await runs(env, briar)).runs;
  assert.deepEqual([before.starCap, side.starCap, centre.starCap], [30, 20, 40]);
  assert.deepEqual([time.starCap, unknown.starCap, unknown.lineup], [15, null, []]);
  assert.deepEqual(shown(time), PARTY.map((entry) => [entry.name, entry.aniimo, null]));
  assert.deepEqual(time.team, []);
});
