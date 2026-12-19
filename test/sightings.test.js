// Players seen on the game's Profile screen (migration 0046, aLogs issue 407): POST /api/leaderboard/characters/sightings
// and the seats they credit. Every player and UID here is made up.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import worker from "../src/index.js";

const ORIGIN = "https://aniilogs.github.io";
const API = "https://api.aniilogs.example";
const BOSS = { id: "80000100", name: "Omega Tucking", level: 60 };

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
  const env = { DB, ASSETS, PUBLIC_SITE_ORIGIN: ORIGIN, LEADERBOARD_PUBLIC: "true", ...extraEnv };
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

// one copy of a run: cards in seat order, the sender marked self
async function send(env, who, id, { cards, instanceId = "inst-1", score = 30000, at = 0 }) {
  const players = cards.map(([name, avgDps]) => ({ name, ai: false, ...(name === who.name ? { self: true } : {}), ...(avgDps ? { avgDps } : {}) }));
  const response = await call(env, "/api/leaderboard/submissions", { token: who.token, method: "POST", body: {
    kind: "interlink_run", clientRunId: id, cycle: "3005", boss: BOSS, score, stars: 30, clearTimeS: 170, cleared: true, teamDps: 30000,
    gameUid: who.gameUid, playedAt: 1792700000 + at, players, extra: { instanceId, lineup: cards.map(([name], slot) => ({ slot, name })) } } });
  assert.ok([200, 201].includes(response.status), `sent ${id}: ${response.status}`);
}
const verify = (sqlite, who) => sqlite.prepare("UPDATE game_characters SET verified_at = 1 WHERE game_uid = ?").run(who.gameUid);
const stored = (sqlite, clientRunId) => JSON.parse(sqlite.prepare("SELECT players_json AS p FROM leaderboard_submissions WHERE client_run_id = ?").get(clientRunId).p);
const seatOf = (players, uid) => players.findIndex((slot) => slot?.uid === uid && slot.confirmed === true);

async function team() {
  const { env, sqlite } = await setup();
  const p = {};
  for (const name of ["Briar", "Ansel", "Corin"]) p[name] = await player(env, sqlite, name);
  return { env, sqlite, p };
}
const CARDS = [["Briar", 9000], ["Ansel", 8000], ["Corin", 7000], ["Delph", 6000]];
const sight = (env, who, sightings) => call(env, "/api/leaderboard/characters/sightings", { token: who.token, method: "POST", body: { sightings } });
const now = () => Math.floor(Date.now() / 1000);
const STRANGER = "303000999001";      // Delph, who never used aLogs

test("a teammate seen on a Profile by the run's sender: their seat gets the UID, before or after the run is sent", async () => {
  const { env, sqlite, p } = await team();
  await send(env, p.Briar, "before", { cards: CARDS });
  assert.equal(seatOf(stored(sqlite, "before"), STRANGER), -1);                       // a name alone claims nothing
  const answer = await sight(env, p.Briar, [{ gameUid: STRANGER, name: "Delph", seenAt: now() - 60 }]);
  assert.equal(answer.status, 200);
  assert.deepEqual(await answer.json(), { ok: true, kept: 1 });
  assert.equal(seatOf(stored(sqlite, "before"), STRANGER), 3);                        // the earlier run, settled again
  await send(env, p.Briar, "after", { cards: CARDS, instanceId: "inst-2", score: 20000, at: 900 });
  assert.equal(seatOf(stored(sqlite, "after"), STRANGER), 3);
  // shown (owner, 17 Dec): the board gives the unclaimed teammate's row the UID, which claims nothing; who saw it never
  const board = await (await call(env, `/api/leaderboard/interlink?cycle=3005&boss=${BOSS.id}&ladder=score&rows=teams&unlinked=1`)).json();
  const rowsOf = (answer) => JSON.stringify(answer);
  assert.equal(rowsOf(board).includes(`"seenUid":"${STRANGER}"`), true);
  assert.equal(rowsOf(board).includes(`"uid":"${STRANGER}"`), false);
  // once Delph links that character, the runs are theirs
  const delph = await player(env, sqlite, "Delph");
  sqlite.prepare("UPDATE game_characters SET game_uid = ? WHERE game_uid = ?").run(STRANGER, delph.gameUid);
  const history = await (await call(env, "/api/profile/history", { session: delph.session })).json();
  assert.equal(history.runs.length, 2);
});

test("not from someone outside the run, not after 30 days, not when the name was seen with two UIDs", async () => {
  const { env, sqlite, p } = await team();
  await send(env, p.Briar, "run", { cards: CARDS });
  assert.equal((await sight(env, p.Corin, [{ gameUid: STRANGER, name: "Delph", seenAt: now() }])).status, 200);
  assert.equal(seatOf(stored(sqlite, "run"), STRANGER), -1);                          // Corin sent no copy of this run
  sqlite.prepare("DELETE FROM player_sightings").run();
  await sight(env, p.Briar, [{ gameUid: STRANGER, name: "Delph", seenAt: now() }]);
  sqlite.prepare("UPDATE player_sightings SET first_seen_at = first_seen_at + 31 * 86400, last_seen_at = last_seen_at + 31 * 86400").run();
  await send(env, p.Briar, "run-2", { cards: CARDS, instanceId: "inst-2", score: 20000, at: 900 });
  assert.equal(seatOf(stored(sqlite, "run-2"), STRANGER), -1);                        // seen over 30 days from the run
  sqlite.prepare("DELETE FROM player_sightings").run();
  await sight(env, p.Briar, [{ gameUid: STRANGER, name: "Delph", seenAt: now() }, { gameUid: "303000999002", name: "Delph", seenAt: now() }]);
  await send(env, p.Briar, "run-3", { cards: CARDS, instanceId: "inst-3", score: 21000, at: 1800 });
  assert.equal(stored(sqlite, "run-3")[3].uid ?? null, null);                            // two UIDs for one name: neither
});

test("a misread UID that is another player's proven character under another name links nothing", async () => {
  const { env, sqlite, p } = await team();
  verify(sqlite, p.Corin);
  sqlite.prepare("INSERT OR IGNORE INTO character_names (game_uid, character_name, skeleton, verified, first_seen_at, last_seen_at) VALUES (?, 'Corin', 'corin', 1, 1, 1)").run(p.Corin.gameUid);
  await sight(env, p.Briar, [{ gameUid: p.Corin.gameUid, name: "Delph", seenAt: now() }]);
  await send(env, p.Briar, "run", { cards: CARDS });
  assert.equal(stored(sqlite, "run")[3].uid ?? null, null);
});

test("the request: desktop token only, own characters skipped, bad entries refused, deleted with the account", async () => {
  const { env, sqlite, p } = await team();
  assert.equal((await call(env, "/api/leaderboard/characters/sightings", { session: p.Briar.session, method: "POST",
    body: { sightings: [{ gameUid: STRANGER, name: "Delph", seenAt: now() }] } })).status, 403);
  assert.deepEqual(await (await sight(env, p.Briar, [{ gameUid: p.Briar.gameUid, name: "Briar", seenAt: now() }])).json(), { ok: true, kept: 0 });
  assert.equal((await sight(env, p.Briar, [])).status, 400);
  assert.equal((await sight(env, p.Briar, [{ gameUid: "12ab", name: "Delph", seenAt: now() }])).status, 400);
  assert.equal((await sight(env, p.Briar, [{ gameUid: STRANGER, name: "Delph", seenAt: now() - 40 * 86400 }])).status, 400);
  assert.equal((await sight(env, p.Briar, Array.from({ length: 11 }, () => ({ gameUid: STRANGER, name: "Delph", seenAt: now() })))).status, 400);
  await sight(env, p.Briar, [{ gameUid: STRANGER, name: "Delph", seenAt: now() - 100 }]);
  await sight(env, p.Briar, [{ gameUid: STRANGER, name: "Delph", seenAt: now() }]);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM player_sightings").get().n, 1);
  assert.equal((await call(env, "/api/account", { session: p.Briar.session, method: "DELETE", body: { confirmation: "DELETE" } })).status, 200);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM player_sightings").get().n, 0);
});

test("a name in a run's Party lineup shows the UID it is known by, Egg Heist included; a name with two UIDs none", async () => {
  const { env, sqlite, p } = await team();
  await sight(env, p.Briar, [{ gameUid: STRANGER, name: "Delph", seenAt: now() }]);
  await sight(env, p.Ansel, [{ gameUid: "303000999002", name: "Twin", seenAt: now() }]);
  await sight(env, p.Corin, [{ gameUid: "303000999003", name: "Twin", seenAt: now() }]);
  const lineup = [{ slot: 0, name: "Briar", self: true }, { slot: 1, name: "delph" }, { slot: 2, name: "Twin" }, { slot: 3, name: "Ansel" }];
  const sent = await call(env, "/api/leaderboard/submissions", { token: p.Briar.token, method: "POST", body: {
    kind: "eggheist_match", clientRunId: "egg-1", cycle: "S2", score: 20000, clearTimeS: 224, cleared: true, difficulty: "Normal", defeats: 1,
    gameUid: p.Briar.gameUid, playedAt: now(), extra: { lineup } } });
  assert.equal(sent.status, 201, await sent.clone().text());
  const [entry] = (await (await call(env, "/api/leaderboard/entries?kind=eggheist_match")).json()).entries;
  const uids = Object.fromEntries(entry.extra.lineup.map((item) => [item.name, item.uid ?? null]));
  assert.equal(uids.delph, STRANGER);                 // the card Briar saw, case ignored
  assert.equal(uids.Twin, null);                      // seen with two UIDs: neither
  assert.equal(uids.Briar, null);                     // the sender's own slot: the row already says who sent it
  sqlite.prepare("UPDATE character_names SET verified = 1 WHERE game_uid = ?").run(p.Ansel.gameUid);
  const [again] = (await (await call(env, "/api/leaderboard/entries?kind=eggheist_match")).json()).entries;
  assert.equal(again.extra.lineup.find((item) => item.name === "Ansel").uid, p.Ansel.gameUid);   // a name its player proved
});
