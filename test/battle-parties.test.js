// The player's own Battle Parties and the training of their own Aniimo from the desktop app (migration 0060, aLogs issue
// 546): POST and GET /api/leaderboard/characters/battle-parties and /aniimo, and the teams of their own runs
// (/run-teams). Every player, UID and team here is made up.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import worker from "../src/index.js";

const ORIGIN = "https://aniilogs.github.io";
const API = "https://api.aniilogs.example";
const RELEASE = "3535596";
const ENTRIES = [
  { form_id: "9000101", name: "Samplepup", form_key: "highland", form_label: "Highland Form", aniilog_number: "#900" },
  { form_id: "9000100", name: "Samplepup", form_key: "basic", form_label: "Basic Form", aniilog_number: "#900" },
  { form_id: "9000300", name: "Lunafox", form_key: "snowy", form_label: "Snowy Form", aniilog_number: "#901" },
];
function contentOf(entries) {
  const bytes = new TextEncoder().encode(JSON.stringify({ entries }));
  const has = (key) => key === `releases/${RELEASE}/data/aniilog_data.json`;
  return { async get(key) { return has(key) ? { body: bytes, size: bytes.length, httpEtag: "\"t\"", writeHttpMetadata() {} } : null; },
    async head(key) { return has(key) ? { size: bytes.length, httpEtag: "\"t\"" } : null; } };
}

async function tokenHash(token) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return Buffer.from(digest).toString("base64url");
}

async function setup(extraEnv = {}) {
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
  const env = { DB, ASSETS, PUBLIC_SITE_ORIGIN: ORIGIN, LEADERBOARD_PUBLIC: "true", CONTENT: contentOf(ENTRIES), CONTENT_RELEASE_ENABLED: "true", ...extraEnv };
  return { env, sqlite };
}

function call(env, path, { session, token, method = "GET", body } = {}) {
  const headers = new Headers();
  if (session) { headers.set("authorization", `Bearer ${session}`); headers.set("origin", ORIGIN); }
  if (token) headers.set("authorization", `Bearer ${token}`);
  let payload;
  if (body !== undefined) { headers.set("content-type", "application/json"); payload = JSON.stringify(body); }
  return worker.fetch(new Request(`${API}${path}`, { method, headers, body: payload }), env);
}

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
  const made = await call(env, "/api/leaderboard/tokens", { session, method: "POST", body: { label: "PC" } });
  const { token } = await made.json();
  const gameUid = String(303000000000 + nextId);
  assert.ok((await call(env, "/api/leaderboard/characters", { token, method: "POST", body: { gameUid, name } })).status < 300);
  return { name, token, session, gameUid, discordId, profileId: `pub${nextId}` };
}

const path = "/api/leaderboard/characters/battle-parties";
const PARTY = { name: "My party", aniimo: ["Samplepup · Highland Form", "samplepup", "", null] };
const count = (sqlite) => sqlite.prepare("SELECT COUNT(*) AS n FROM battle_parties").get().n;

test("the app sends its own Battle Parties; kept are public forms, and only that account reads them back", async () => {
  const { env, sqlite } = await setup();
  const briar = await player(env, sqlite, "Briar");
  const ansel = await player(env, sqlite, "Ansel");
  const post = (who, parties) => call(env, path, { token: who.token, method: "POST", body: { gameUid: who.gameUid, parties } });
  const mine = async (who) => (await (await call(env, path, { session: who.session })).json()).parties;
  const sent = [PARTY, { name: "Second", aniimo: ["Lunafox", "Lunafox · Snowy Form", "Lunafox · Basic Form", "Nobody · Basic Form"] },
    { name: "Nobody known", aniimo: [null, "Nobody", "", null] }];
  assert.deepEqual(await (await post(briar, sent)).json(), { ok: true, kept: 2 });
  assert.deepEqual((await mine(briar)).map((p) => [p.gameUid, p.character, p.name, p.forms]), [
    [briar.gameUid, "Briar", "My party", ["9000101", "9000100", "", null]],   // a name alone is the basic form
    [briar.gameUid, "Briar", "Second", ["9000300", "9000300", null, null]],   // a form the Aniilog doesn't have: not known
  ]);
  assert.deepEqual(await mine(ansel), []);
  assert.equal((await call(env, path)).status, 401);
  // a newer list replaces the old one; names in one clean line of at most 40 letters
  await post(briar, [{ ...PARTY, name: "  Grün\u202e\n\u0007 チーム  " }, { ...PARTY, name: `<b>${"🦊".repeat(50)}` }]);
  assert.deepEqual((await mine(briar)).map((p) => p.name), ["Grün チーム", `<b>${"🦊".repeat(37)}`]);
  // each one's CP, where it is known and somebody known stands there; the form without the word "Form" too
  await post(briar, [{ ...PARTY, cp: [321, null, null, 45] }, { name: "", aniimo: ["Samplepup · Highland", "Samplepup · Basic"] }]);
  assert.deepEqual((await mine(briar)).map((p) => [p.forms, p.cp]), [[["9000101", "9000100", "", null], [321, null, null, null]], [["9000101", "9000100"], []]]);
  await post(briar, []);
  assert.deepEqual(await mine(briar), []);
});

test("gone with the unlinked character and with the account", async () => {
  const { env, sqlite } = await setup();
  const briar = await player(env, sqlite, "Briar");
  const post = () => call(env, path, { token: briar.token, method: "POST", body: { gameUid: briar.gameUid, parties: [PARTY] } });
  assert.equal((await post()).status, 200);
  assert.equal((await call(env, `/api/leaderboard/characters/${briar.gameUid}`, { session: briar.session, method: "DELETE" })).status, 200);
  assert.equal(count(sqlite), 0);
  await call(env, "/api/leaderboard/characters", { token: briar.token, method: "POST", body: { gameUid: briar.gameUid, name: "Briar" } });
  assert.equal((await post()).status, 200);
  assert.equal(count(sqlite), 1);
  assert.equal((await call(env, "/api/account", { session: briar.session, method: "DELETE", body: { confirmation: "DELETE" } })).status, 200);
  assert.equal(count(sqlite), 0);
});

test("refused: from the browser, for another account's character, malformed, or while the forms can't be read", async () => {
  const { env, sqlite } = await setup();
  const briar = await player(env, sqlite, "Briar");
  const ansel = await player(env, sqlite, "Ansel");
  const post = async (body, auth = { token: briar.token }, at = env) => (await call(at, path, { ...auth, method: "POST", body })).status;
  const own = (parties) => ({ gameUid: briar.gameUid, parties });
  assert.equal(await post(own([PARTY]), { session: briar.session }), 403);
  assert.equal(await post({ gameUid: ansel.gameUid, parties: [PARTY] }), 404);
  assert.equal(await post({ gameUid: "12ab", parties: [PARTY] }), 400);
  assert.equal(await post(own([{ ...PARTY, aniimo: ["a", "b", "c", "d", "e"] }])), 400);
  assert.equal(await post(own([{ ...PARTY, aniimo: ["x".repeat(81)] }])), 400);
  assert.equal(await post(own([{ aniimo: ["Samplepup"] }])), 400);
  assert.equal(await post(own(Array(17).fill(PARTY))), 400);
  assert.equal(await post(own([{ ...PARTY, cp: ["321"] }])), 400);
  assert.equal(await post(own([PARTY]), { token: briar.token }, { ...env, CONTENT: contentOf([]) }), 503);
  assert.equal(count(sqlite), 0);
});

const aniimoPath = "/api/leaderboard/characters/aniimo";
const BUILD = { aniimo: "Samplepup · Highland", at: 1700000000, party: true, level: 12, cp: 345, gender: "f", star: [1, 0], perfect: true, personality: "INTJ",
  potential: [1, 2, 3, 4, 5, 6], stats: [900, 40, 30, 20, 10, 5], skills: ["ui_skillicon_made_up_1", null], skill_ids: ["10300001", null], ultimate: "ui_skillicon_made_up_9", trait: "ui_feature_made_up_1", grade: 2, core_up: false,
  item: { icon: "ui_item_900001", quality: 5, level: 15 } };

test("the training of the player's own Aniimo: what isn't right is left out, and only they read it back", async () => {
  const { env, sqlite } = await setup();
  const briar = await player(env, sqlite, "Briar");
  const ansel = await player(env, sqlite, "Ansel");
  const post = (aniimo, auth = { token: briar.token }, gameUid = briar.gameUid) => call(env, aniimoPath, { ...auth, method: "POST", body: { gameUid, aniimo } });
  const mine = async (who) => (await (await call(env, aniimoPath, { session: who.session })).json()).characters;
  const bare = { aniimo: "Lunafox", at: 1700000001, level: 3, cp: 20 };
  const answer = await post([{ ...BUILD, called: "not kept", item: { ...BUILD.item, note: "not kept" } }, bare, { ...bare, aniimo: "Nobody · Basic" }, { ...bare, cp: "20" }, { ...bare, level: undefined }, null,
    { ...bare, item: null, gender: "", potential: [1, 2, 3, 4, 5, 21], personality: "XXXX", stats: [1, 2, 3], star: [1], skills: ["../x", null], skill_ids: ["x", null], trait: "../x", grade: 9, ultimate: "<b>", perfect: 1, party: "yes", core_up: null }]);
  assert.deepEqual(await answer.json(), { ok: true, kept: 3 });
  const { aniimo: _name, ...kept } = BUILD;
  const [{ gameUid, character, aniimo }, ...others] = await mine(briar);
  assert.deepEqual([gameUid, character, others.length], [briar.gameUid, "Briar", 0]);
  assert.deepEqual(aniimo, [{ form: "9000101", ...kept }, { form: "9000300", at: 1700000001, level: 3, cp: 20 }, { form: "9000300", at: 1700000001, level: 3, cp: 20, gender: "", item: null }]);
  assert.deepEqual(await mine(ansel), []);
  assert.equal((await call(env, aniimoPath)).status, 401);
  assert.equal((await post([bare], { session: briar.session })).status, 403);
  assert.equal((await post([bare], { token: briar.token }, ansel.gameUid)).status, 404);
  assert.equal((await post(Array(401).fill(bare))).status, 400);
  assert.equal((await post(Array(400).fill(BUILD))).status, 200);   // the longest list there is still fits
  // gone with the unlinked character, and with the account
  const rows = () => sqlite.prepare("SELECT COUNT(*) AS n FROM own_aniimo").get().n;
  assert.equal(rows(), 1);
  await call(env, `/api/leaderboard/characters/${briar.gameUid}`, { session: briar.session, method: "DELETE" });
  assert.equal(rows(), 0);
  // (a PC whose clock is ahead: read now at the latest, never left out)
  assert.deepEqual(await (await post([{ ...bare, at: 4000000000 }], { token: ansel.token }, ansel.gameUid)).json(), { ok: true, kept: 1 });
  assert.ok((await mine(ansel))[0].aniimo[0].at <= Date.now() / 1000);
  assert.equal((await call(env, "/api/account", { session: ansel.session, method: "DELETE", body: { confirmation: "DELETE" } })).status, 200);
  assert.equal(rows(), 0);
});

test("the app gets its own lists back by the names it sent, for a PC that hasn't read them yet", async () => {
  const { env, sqlite } = await setup();
  const briar = await player(env, sqlite, "Briar");
  const ansel = await player(env, sqlite, "Ansel");
  const back = async (who, at = path, place = env) => call(place, at, { token: who.token });
  await call(env, path, { token: briar.token, method: "POST", body: { gameUid: briar.gameUid, parties: [{ ...PARTY, cp: [321, 45, null, null] }] } });
  await call(env, aniimoPath, { token: briar.token, method: "POST", body: { gameUid: briar.gameUid, aniimo: [BUILD] } });
  const [party] = (await (await back(briar)).json()).parties;
  assert.deepEqual([party.gameUid, party.name, party.aniimo, party.cp], [briar.gameUid, "My party", ["Samplepup · Highland Form", "Samplepup · Basic Form", "", null], [321, 45, null, null]]);
  const [{ gameUid, aniimo }] = (await (await back(briar, aniimoPath)).json()).characters;
  assert.deepEqual([gameUid, aniimo], [briar.gameUid, [{ form: "9000101", ...BUILD, aniimo: "Samplepup · Highland Form" }]]);
  // sent as they came back, nothing changes
  assert.deepEqual(await (await call(env, aniimoPath, { token: briar.token, method: "POST", body: { gameUid, aniimo: aniimo.map(({ form, ...build }) => build) } })).json(), { ok: true, kept: 1 });
  assert.deepEqual((await (await back(briar, aniimoPath)).json()).characters[0].aniimo, aniimo);
  // another account's stay theirs; the browser gets no names; without the names the app asks again later
  assert.deepEqual([(await (await back(ansel)).json()).parties, (await (await back(ansel, aniimoPath)).json()).characters], [[], []]);
  assert.ok(!("aniimo" in (await (await call(env, path, { session: briar.session })).json()).parties[0]));
  for (const at of [path, aniimoPath]) assert.equal((await back(briar, at, { ...env, CONTENT: contentOf([]) })).status, 503);
});

test("the last different teams out of the player's own runs, the main one first", async () => {
  const { env, sqlite } = await setup();
  const briar = await player(env, sqlite, "Briar");
  const ansel = await player(env, sqlite, "Ansel");
  let count = 0;
  const run = (who, kind, extra, more = {}) => {
    count += 1;
    const row = { submission_id: `run-${count}-made-up`, discord_id: who.discordId, game_uid: who.gameUid, mode: kind === "sim_run" ? "sim" : "interlink", kind, client_run_id: `client-${count}`, created_at: 1700000000 + count,
      players_json: "[]", extra_json: JSON.stringify(extra), status: "visible", ...more };
    const given = new Set(Object.keys(row));   // and whatever else the table wants
    for (const { name, notnull, dflt_value: preset, type } of sqlite.prepare("PRAGMA table_info(leaderboard_submissions)").all()) if (notnull && preset === null && !given.has(name)) row[name] = type === "TEXT" ? "" : 0;
    sqlite.prepare(`INSERT INTO leaderboard_submissions (${Object.keys(row).join()}) VALUES (${Object.keys(row).map(() => "?").join()})`).run(...Object.values(row));
  };
  const lineup = [{ slot: 0, name: "Briar", self: true, aniimo: "Lunafox", aniimoLevel: 60, cp: 2000, team: [{ aniimo: "Samplepup", aniimoLevel: 50, cp: 1500 }, { aniimo: "Lunafox", aniimoLevel: 60, cp: 2000 }] },
    { slot: 1, name: "Somebody", aniimo: "Samplepup", team: [{ aniimo: "Samplepup" }] }];
  run(briar, "interlink_run", { lineup }, { boss_name: "Made-up Alpha", boss_level: 60 });
  run(briar, "sim_run", { trial: "Made-up Trial", setup: { team: [{ name: "Samplepup", level: 40, form: "9000101" }, { name: "Nobody" }], prep: { party: [{ slot: 1, name: "Samplepup", cp: 900 }] } } }, { difficulty: "Hard" });
  run(briar, "interlink_run", { lineup }, { boss_name: "Another Alpha", boss_level: 70 });   // the same team again: listed once, as the newest
  run(briar, "sim_run", { setup: { team: [{ name: "Lunafox" }] } }, { status: "hidden" });
  run(ansel, "sim_run", { setup: { team: [{ name: "Lunafox" }] } });
  const { teams } = await (await call(env, "/api/leaderboard/characters/run-teams", { session: briar.session })).json();
  assert.deepEqual(teams.map(({ mode, boss, trial, level, difficulty, gameUid }) => [mode, boss ?? trial, level ?? difficulty, gameUid]),
    [["interlink", "Another Alpha", 70, briar.gameUid], ["holosim", "Made-up Trial", "Hard", briar.gameUid]]);
  assert.deepEqual(teams[0].aniimo, [{ form: "9000300", sure: true, level: 60, cp: 2000 }, { form: "9000100", sure: false, level: 50, cp: 1500 }]);   // two forms are called Samplepup
  assert.deepEqual(teams[1].aniimo, [{ form: "9000101", sure: true, level: 40, cp: 900 }, null]);
  assert.equal((await call(env, "/api/leaderboard/characters/run-teams")).status, 401);
});
