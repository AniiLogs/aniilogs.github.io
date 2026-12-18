// Holo-Battle Sim teams as species from the desktop app (migration 0047, aLogs issue 427): POST and GET
// /api/leaderboard/characters/sim-teams. Every player, UID and team here is made up.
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

const path = "/api/leaderboard/characters/sim-teams";
const TEAM = { levelId: 26, trial: "Training of Water", level: 40, aniimo: ["Turbo", "Wavwal", null, "Somniwing"] };

test("the app sends its own Sim teams as species; only that account reads them back, for its linked characters", async () => {
  const { env, sqlite } = await setup();
  const briar = await player(env, sqlite, "Briar");
  const ansel = await player(env, sqlite, "Ansel");
  const post = (who, body) => call(env, path, { token: who.token, method: "POST", body });
  assert.deepEqual(await (await post(briar, { gameUid: briar.gameUid, teams: [TEAM, { levelId: 23, aniimo: [null, null] }] })).json(), { ok: true, kept: 1 });
  const mine = await (await call(env, path, { session: briar.session })).json();
  assert.deepEqual(mine.teams.map((t) => [t.gameUid, t.name, t.levelId, t.trial, t.level, t.aniimo]),
    [[briar.gameUid, "Briar", 26, "Training of Water", 40, ["Turbo", "Wavwal", null, "Somniwing"]]]);
  assert.deepEqual((await (await call(env, path, { session: ansel.session })).json()).teams, []);   // nobody else's
  assert.equal((await call(env, path)).status, 401);
  // a newer list replaces the old one
  await post(briar, { gameUid: briar.gameUid, teams: [{ ...TEAM, levelId: 27, aniimo: ["Turbo"] }] });
  assert.deepEqual((await (await call(env, path, { session: briar.session })).json()).teams.map((t) => t.levelId), [27]);
  // gone with the account
  assert.equal((await call(env, "/api/account", { session: briar.session, method: "DELETE", body: { confirmation: "DELETE" } })).status, 200);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM sim_teams").get().n, 0);
});

test("refused: from the browser, for another account's character, or malformed", async () => {
  const { env, sqlite } = await setup();
  const briar = await player(env, sqlite, "Briar");
  const ansel = await player(env, sqlite, "Ansel");
  const post = (body, auth = { token: briar.token }) => call(env, path, { ...auth, method: "POST", body });
  assert.equal((await post({ gameUid: briar.gameUid, teams: [TEAM] }, { session: briar.session })).status, 403);
  assert.equal((await post({ gameUid: ansel.gameUid, teams: [TEAM] })).status, 404);
  assert.equal((await post({ gameUid: "12ab", teams: [TEAM] })).status, 400);
  assert.equal((await post({ gameUid: briar.gameUid, teams: [{ ...TEAM, aniimo: ["a", "b", "c", "d", "e", "f"] }] })).status, 400);
  assert.equal((await post({ gameUid: briar.gameUid, teams: [{ ...TEAM, aniimo: ["x".repeat(41)] }] })).status, 400);
  assert.equal((await post({ gameUid: briar.gameUid, teams: [{ ...TEAM, levelId: "x" }] })).status, 400);
  assert.equal((await post({ gameUid: briar.gameUid, teams: Array.from({ length: 61 }, (_, i) => ({ ...TEAM, levelId: i + 1 })) })).status, 400);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM sim_teams").get().n, 0);
});
