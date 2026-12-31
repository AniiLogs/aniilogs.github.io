// The player's own Battle Parties from the desktop app (migration 0060, aLogs issue 546): POST and GET
// /api/leaderboard/characters/battle-parties. Every player, UID and team here is made up.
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
  assert.equal(await post(own([PARTY]), { token: briar.token }, { ...env, CONTENT: contentOf([]) }), 503);
  assert.equal(count(sqlite), 0);
});
