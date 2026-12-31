import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import worker, { cleanCharacterStats } from "../src/index.js";

const ORIGIN = "https://aniilogs.github.io";
const IDS = { owner: "111111111111111111", other: "222222222222222222" };
const SESSIONS = { owner: "o".repeat(48), other: "x".repeat(48) };
async function tokenHash(token) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return Buffer.from(digest).toString("base64url");
}

// A D1-shaped wrapper over in-memory SQLite with every migration applied (as in leaderboard.test.js).
async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  const dir = resolve(import.meta.dirname, "..", "migrations");
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) sqlite.exec(readFileSync(resolve(dir, file), "utf8"));
  const statement = (sql, values = []) => ({
    async first() { return sqlite.prepare(sql).get(...values) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...values) }; },
    async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }; },
  });
  const DB = { prepare: (sql) => ({ ...statement(sql), bind: (...values) => statement(sql, values) }), async batch(list) { return Promise.all(list.map((s) => s.run())); } };
  const now = Math.floor(Date.now() / 1000);
  for (const [key, discordId] of Object.entries(IDS)) {
    sqlite.prepare("INSERT INTO users VALUES (?, ?, ?, NULL, ?, ?)").run(discordId, key, `${key} name`, now, now);
    sqlite.prepare("INSERT INTO profiles (discord_id, display_name, bio, is_public, created_at, updated_at) VALUES (?, ?, NULL, 0, ?, ?)").run(discordId, `${key} name`, now, now);
    sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)").run(await tokenHash(SESSIONS[key]), discordId, now, now + 3600);
  }
  sqlite.prepare("INSERT INTO game_characters (game_uid, discord_id, character_name, source, linked_at, last_seen_at) VALUES (?, ?, ?, 'meter', ?, ?)")
    .run("300000000042", IDS.owner, "MinMax", now, now);
  const objects = new Map();
  const EVIDENCE = {
    objects,
    async put(key, body) { objects.set(key, new Uint8Array(await new Response(body).arrayBuffer())); },
    async get(key) { return objects.has(key) ? { body: objects.get(key) } : null; },
    async delete(key) { objects.delete(key); },
  };
  const env = { DB, EVIDENCE, PUBLIC_SITE_ORIGIN: ORIGIN, LEADERBOARD_PUBLIC: "true", SESSION_SECRET: "s".repeat(40) };
  return { env, sqlite, objects };
}

const site = (env, path, { session, method = "GET", body } = {}) => {
  const headers = new Headers({ origin: ORIGIN });
  if (session) headers.set("authorization", `Bearer ${session}`);
  if (body) headers.set("content-type", "application/json");
  return worker.fetch(new Request(`https://api.aniilogs.example${path}`, { method, headers, body: body && JSON.stringify(body) }), env);
};
async function appToken(env, session) {
  return (await (await site(env, "/api/leaderboard/tokens", { session, method: "POST", body: { label: "PC" } })).json()).token;
}
// the app: its own origin, its desktop token
function app(env, token, path, body) {
  return worker.fetch(new Request(`https://api.aniilogs.example${path}`, {
    method: "POST", body: JSON.stringify(body),
    headers: { authorization: `Bearer ${token}`, origin: "http://tauri.localhost", "content-type": "application/json" },
  }), env);
}
const STATS = { aniimoPoint: 206, sparklingAniimo: 77, stylePoints: 6115, prismanaAniimo: 27 };

test("stats are whole numbers in range, the four known ones only", () => {
  assert.deepEqual(cleanCharacterStats({ ...STATS, extra: 5 }), STATS);
  assert.deepEqual(cleanCharacterStats({ stylePoints: 3850 }), { stylePoints: 3850 });
  assert.equal(cleanCharacterStats({ aniimoPoint: 1.5 }), null);
  assert.equal(cleanCharacterStats({ aniimoPoint: -1 }), null);
  assert.equal(cleanCharacterStats({ aniimoPoint: "206" }), null);
  assert.equal(cleanCharacterStats({}), null);
  assert.equal(cleanCharacterStats(null), null);
});

test("the meter's Profile screen numbers go on the profile, for a proven character of this account only", async () => {
  const { env, sqlite } = await setup();
  const token = await appToken(env, SESSIONS.owner);
  // linked but not proven yet: refused
  assert.equal((await app(env, token, "/api/leaderboard/characters/stats", { gameUid: "300000000042", stats: STATS })).status, 409);
  sqlite.prepare("UPDATE game_characters SET verified_at = 1 WHERE game_uid = ?").run("300000000042");
  const sent = await app(env, token, "/api/leaderboard/characters/stats", { gameUid: "300000000042", stats: STATS });
  assert.equal(sent.status, 200);
  assert.equal((await app(env, token, "/api/leaderboard/characters/stats", { gameUid: "300000000042", stats: { aniimoPoint: 2.5 } })).status, 400);
  // someone else's character: refused
  const other = await appToken(env, SESSIONS.other);
  assert.equal((await app(env, other, "/api/leaderboard/characters/stats", { gameUid: "300000000042", stats: STATS })).status, 409);
  const own = await (await site(env, "/api/profile/overview", { session: SESSIONS.owner })).json();
  assert.deepEqual({ ...own.gameStats, seenAt: undefined }, { ...STATS, seenAt: undefined });
  assert.ok(own.gameStats.seenAt > 0);
  // a public profile shows them too
  sqlite.prepare("UPDATE profiles SET is_public = 1, public_id = 'pub12345' WHERE discord_id = ?").run(IDS.owner);
  const shown = await (await site(env, "/api/profiles/pub12345")).json();
  assert.equal(shown.gameStats.stylePoints, 6115);
});

test("the character's level (from the EXP card) is kept beside the Profile numbers and shown with the character", async () => {
  const { env, sqlite } = await setup();
  const token = await appToken(env, SESSIONS.owner);
  sqlite.prepare("UPDATE game_characters SET verified_at = 1 WHERE game_uid = ?").run("300000000042");
  const send = (stats) => app(env, token, "/api/leaderboard/characters/stats", { gameUid: "300000000042", stats });
  assert.equal((await send(STATS)).status, 200);
  assert.equal((await send({ level: 64 })).status, 200);
  assert.equal((await send({ level: 0 })).status, 400);
  assert.equal((await send({ level: 201 })).status, 400);
  const own = await (await site(env, "/api/profile/overview", { session: SESSIONS.owner })).json();
  assert.equal(own.gameStats.stylePoints, 6115);                  // the level didn't replace the Profile numbers
  assert.equal(own.characters[0].level, 64);
  assert.equal((await send({ ...STATS, stylePoints: 7000 })).status, 200);
  sqlite.prepare("UPDATE profiles SET is_public = 1, public_id = 'pub12345' WHERE discord_id = ?").run(IDS.owner);
  const shown = await (await site(env, "/api/profiles/pub12345")).json();
  assert.equal(shown.gameStats.stylePoints, 7000);
  assert.deepEqual(shown.characters, [{ name: "MinMax", level: 64 }]);    // and neither replaced the level
});

test("the EXP card's progress into the level (exp of expNeeded) goes with the level, only as a pair, and resets with a new level", async () => {
  const { env, sqlite } = await setup();
  const token = await appToken(env, SESSIONS.owner);
  sqlite.prepare("UPDATE game_characters SET verified_at = 1 WHERE game_uid = ?").run("300000000042");
  const send = (stats) => app(env, token, "/api/leaderboard/characters/stats", { gameUid: "300000000042", stats });
  const own = async () => (await (await site(env, "/api/profile/overview", { session: SESSIONS.owner })).json()).characters[0];
  assert.equal((await send({ level: 64, exp: 5085, expNeeded: 80000, server: "Aniimo-Americas" })).status, 200);
  assert.deepEqual([(await own()).level, (await own()).exp, (await own()).expNeeded], [64, 5085, 80000]);
  assert.equal((await send({ level: 64, exp: 90000, expNeeded: 80000 })).status, 400);    // more than the level needs
  assert.equal((await send({ level: 64, exp: 0, expNeeded: 0 })).status, 400);
  assert.equal((await send({ level: 64, exp: -1, expNeeded: 80000 })).status, 400);
  assert.equal((await send({ level: 64, exp: 5.5, expNeeded: 80000 })).status, 400);
  assert.equal((await send({ level: 64, exp: 6000 })).status, 200);                       // a lone one is dropped
  assert.equal((await own()).exp, 5085);
  assert.equal((await send({ level: 64, exp: 7000, expNeeded: 80000 })).status, 200);     // EXP went up
  assert.equal((await own()).exp, 7000);
  assert.equal((await send({ level: 65 })).status, 200);                                  // a new level without its EXP
  assert.deepEqual([(await own()).level, (await own()).exp, (await own()).expNeeded], [65, undefined, undefined]);
  assert.equal((await send({ level: 65, exp: 100, expNeeded: 82000 })).status, 200);
  sqlite.prepare("UPDATE profiles SET is_public = 1, public_id = 'pub12345' WHERE discord_id = ?").run(IDS.owner);
  const shown = await (await site(env, "/api/profiles/pub12345")).json();
  assert.deepEqual(shown.characters, [{ name: "MinMax", level: 65, exp: 100, expNeeded: 82000, server: "Aniimo-Americas" }]);
});

test("the character's gender and server go beside it too; only female/male and a plain server name", async () => {
  const { env, sqlite } = await setup();
  const token = await appToken(env, SESSIONS.owner);
  sqlite.prepare("UPDATE game_characters SET verified_at = 1 WHERE game_uid = ?").run("300000000042");
  const send = (stats) => app(env, token, "/api/leaderboard/characters/stats", { gameUid: "300000000042", stats });
  assert.equal((await send({ ...STATS, gender: "female", server: "Aniimo-Americas" })).status, 200);
  assert.equal((await send({ level: 64, server: "Aniimo-Americas" })).status, 200);
  assert.equal((await send({ gender: "other" })).status, 400);
  assert.equal((await send({ server: "<b>x</b>" })).status, 400);
  assert.equal((await send({ server: "x".repeat(41) })).status, 400);
  const own = await (await site(env, "/api/profile/overview", { session: SESSIONS.owner })).json();
  assert.deepEqual({ ...own.characters[0], lastSeenAt: undefined },
    { gameUid: "300000000042", name: "MinMax", lastSeenAt: undefined, level: 64, gender: "female", server: "Aniimo-Americas" });
  sqlite.prepare("UPDATE profiles SET is_public = 1, public_id = 'pub12345' WHERE discord_id = ?").run(IDS.owner);
  const shown = await (await site(env, "/api/profiles/pub12345")).json();
  assert.deepEqual(shown.characters, [{ name: "MinMax", level: 64, gender: "female", server: "Aniimo-Americas" }]);
});

test("Online / AFK from the app shows on the profile for 5 minutes; offline, stale or unproven shows nothing", async () => {
  const { env, sqlite } = await setup();
  const token = await appToken(env, SESSIONS.owner);
  const send = (state, gameUid = "300000000042") => app(env, token, "/api/leaderboard/characters/presence", { gameUid, state });
  const presence = async () => (await (await site(env, "/api/profile/overview", { session: SESSIONS.owner })).json()).presence;
  assert.equal((await send("online")).status, 409);                // not proven yet
  sqlite.prepare("UPDATE game_characters SET verified_at = 1 WHERE game_uid = ?").run("300000000042");
  assert.equal(await presence(), "offline");                        // a character, never heard from
  assert.equal((await send("online")).status, 200);
  assert.equal(await presence(), "online");
  assert.equal((await send("afk")).status, 200);
  assert.equal(await presence(), "afk");
  assert.equal((await send("asleep")).status, 400);
  const other = await appToken(env, SESSIONS.other);
  assert.equal((await app(env, other, "/api/leaderboard/characters/presence", { gameUid: "300000000042", state: "offline" })).status, 409);
  assert.equal(await presence(), "afk");                            // someone else can't change it
  sqlite.prepare("UPDATE profiles SET is_public = 1, public_id = 'pub12345' WHERE discord_id = ?").run(IDS.owner);
  assert.equal((await (await site(env, "/api/profiles/pub12345")).json()).presence, "afk");
  sqlite.prepare("UPDATE game_characters SET presence_at = presence_at - 301").run();
  assert.equal(await presence(), "offline");                        // not heard from in 5 minutes
  await send("online");
  await send("offline");
  assert.equal(await presence(), "offline");
  // the owner turns it off (Edit profile): no status anywhere, and nothing sent afterwards is kept
  await send("online");
  const off = await site(env, "/api/profile", { session: SESSIONS.owner, method: "PATCH", body: { displayName: "owner name", showPresence: false } });
  assert.equal((await off.json()).profile.showPresence, false);
  assert.equal(await presence(), null);
  assert.equal((await (await site(env, "/api/profiles/pub12345")).json()).presence, null);
  assert.equal((await (await send("online")).json()).shown, false);
  assert.equal(sqlite.prepare("SELECT presence_state FROM game_characters").get().presence_state, null);
  await site(env, "/api/profile", { session: SESSIONS.owner, method: "PATCH", body: { displayName: "owner name", showPresence: true } });
  sqlite.prepare("DELETE FROM game_characters").run();
  assert.equal(await presence(), null);                              // no character: no status at all
});

test("the site and the app share Show my online status and the theme, through the account", async () => {
  const { env, sqlite } = await setup();
  const token = await appToken(env, SESSIONS.owner);
  const prefs = async (body) => (await (body
    ? await app(env, token, "/api/account/preferences", body)
    : await worker.fetch(new Request("https://api.aniilogs.example/api/account/preferences", {
      headers: { authorization: `Bearer ${token}`, origin: "http://tauri.localhost" } }), env)).json());
  const defaults = await prefs();
  assert.deepEqual({ ...defaults, visibility: undefined, publicParts: undefined },
    { showPresence: true, theme: null, nameShown: "game", language: null, aniilog: {}, visibility: undefined, publicParts: undefined,
      runsPublic: false, findableByName: false, listedInSearch: true });   // defaults
  assert.ok(["public", "private"].includes(defaults.visibility));
  sqlite.prepare("UPDATE game_characters SET verified_at = 1, presence_state = 'online', presence_at = ? WHERE game_uid = ?")
    .run(Math.floor(Date.now() / 1000), "300000000042");
  assert.equal((await prefs({ showPresence: false })).showPresence, false);        // from the app
  assert.equal(sqlite.prepare("SELECT presence_state FROM game_characters").get().presence_state, null);
  assert.equal((await (await site(env, "/api/profile", { session: SESSIONS.owner })).json()).profile.showPresence, false);
  await site(env, "/api/profile", { session: SESSIONS.owner, method: "PATCH", body: { displayName: "owner name", showPresence: true } });
  assert.equal((await prefs()).showPresence, true);                                // changed on the site: the app sees it
  // the theme: set on the site, read by the app; Custom keeps its colours
  const fromSite = await site(env, "/api/account/preferences", { session: SESSIONS.owner, method: "POST", body: { theme: { id: "pawney" } } });
  assert.equal(fromSite.status, 200);
  assert.deepEqual((await prefs()).theme, { id: "pawney" });
  const custom = { id: "custom", custom: { surface: "#101820", accent: "#FF8800" } };
  assert.deepEqual((await prefs({ theme: custom })).theme, custom);
  assert.equal((await prefs()).showPresence, true);                                // the theme left the other alone
  for (const theme of [{ id: "Bad Id" }, { id: "custom", custom: { surface: "red" } }, "pawney"]) {
    assert.equal((await app(env, token, "/api/account/preferences", { theme })).status, 400);
  }
  assert.equal((await app(env, token, "/api/account/preferences", { showPresence: "no" })).status, 400);
  const response = await app(env, token, "/api/account/preferences", { theme: { id: "meadow" } });
  assert.equal(response.headers.get("access-control-allow-origin"), "*");          // the app's own origin may call it
});

test("the account keeps how an Aniimo's page is shown: stats as a chart or bars, damage as a chart or a table, PvE or PvP", async () => {
  const { env } = await setup();
  const prefs = async (body) => site(env, "/api/account/preferences", { session: SESSIONS.owner, ...(body ? { method: "POST", body } : {}) });
  assert.deepEqual((await (await prefs()).json()).aniilog, {});                    // nothing chosen yet
  assert.deepEqual((await (await prefs({ aniilog: { matchupView: "table" } })).json()).aniilog, { matchupView: "table" });
  assert.deepEqual((await (await prefs({ aniilog: { matchupMode: "pvp" } })).json()).aniilog, { matchupView: "table", matchupMode: "pvp" });
  assert.equal((await (await prefs({ aniilog: { statView: "bars" } })).json()).aniilog.statView, "bars");
  await prefs({ theme: { id: "meadow" } });
  const kept = await (await prefs()).json();
  assert.deepEqual([kept.aniilog, kept.theme], [{ statView: "bars", matchupView: "table", matchupMode: "pvp" }, { id: "meadow" }]);   // each leaves the other alone
  for (const aniilog of ["table", null, [], {}, { matchupView: "pie" }, { statView: "table" }, { matchupView: "chart", other: 1 }]) {
    assert.equal((await prefs({ aniilog })).status, 400, JSON.stringify(aniilog));
  }
  assert.deepEqual((await (await prefs()).json()).aniilog, { statView: "bars", matchupView: "table", matchupMode: "pvp" });
  // a press that changes nothing writes nothing: a changed profile has the boards worked out again
  const version = async () => (await env.DB.prepare("SELECT version FROM board_version").first()).version;
  const before = await version();
  await prefs({ aniilog: { statView: "bars" } });
  assert.equal(await version(), before);
  await prefs({ aniilog: { statView: "chart" } });
  assert.notEqual(await version(), before);
});

test("the app sets who can see the profile (General Settings › Account), the same setting as Edit profile", async () => {
  const { env } = await setup();
  const token = await appToken(env, SESSIONS.owner);
  const fromApp = async () => (await worker.fetch(new Request("https://api.aniilogs.example/api/account/preferences", {
    headers: { authorization: `Bearer ${token}`, origin: "http://tauri.localhost" } }), env)).json();
  const set = async (body) => app(env, token, "/api/account/preferences", body);
  const onSite = async () => (await (await site(env, "/api/profile", { session: SESSIONS.owner })).json()).profile;

  assert.equal((await set({ visibility: "private" })).status, 200);
  assert.equal((await fromApp()).visibility, "private");
  assert.equal((await onSite()).visibility, "private");                            // the site's Edit profile sees it
  assert.equal((await onSite()).publicId, null);

  const custom = await (await set({ visibility: "custom", publicParts: ["standings", "photos", "history"] })).json();
  assert.equal(custom.visibility, "custom");
  assert.deepEqual(custom.publicParts, ["standings", "photos"]);                  // My runs keeps its own switch
  const site1 = await onSite();
  assert.equal(site1.visibility, "custom");
  assert.ok(site1.publicId);                                                       // public enough to get a link
  assert.equal(site1.runsPublic, false);

  await site(env, "/api/profile", { session: SESSIONS.owner, method: "PATCH", body: { displayName: "owner name", visibility: "public" } });
  const back = await fromApp();
  assert.equal(back.visibility, "public");                                         // changed on the site: the app sees it
  assert.equal((await set({ visibility: "private" })).status, 200);
  await set({ visibility: "public" });
  assert.equal((await onSite()).publicId, site1.publicId);                         // the link stays the same
  assert.equal((await fromApp()).showPresence, true);                              // the rest left alone

  // Edit profile's other switches, both ways: My runs, found by display name, search engines, Show me by
  const switches = await (await set({ runsPublic: true, findableByName: true, listedInSearch: false, nameShown: "discord" })).json();
  assert.deepEqual([switches.runsPublic, switches.findableByName, switches.listedInSearch, switches.nameShown], [true, true, false, "discord"]);
  const site2 = await onSite();
  assert.deepEqual([site2.runsPublic, site2.findableByName, site2.listedInSearch, site2.nameShown], [true, true, false, "discord"]);
  await site(env, "/api/profile", { session: SESSIONS.owner, method: "PATCH",
    body: { displayName: "owner name", runsPublic: false, findableByName: false, listedInSearch: true, nameShown: "game" } });
  const app2 = await fromApp();
  assert.deepEqual([app2.runsPublic, app2.findableByName, app2.listedInSearch, app2.nameShown], [false, false, true, "game"]);

  for (const body of [{ visibility: "hidden" }, { visibility: "custom", publicParts: "standings" }, { visibility: "custom", publicParts: ["everything"] },
    { runsPublic: "yes" }, { findableByName: 1 }, { listedInSearch: null }]) {
    assert.equal((await set(body)).status, 400, JSON.stringify(body));
  }
});

test("the display language follows the account: set on the site, read and changed by the app", async () => {
  const { env } = await setup();
  const token = await appToken(env, SESSIONS.owner);
  const fromApp = async () => (await worker.fetch(new Request("https://api.aniilogs.example/api/account/preferences", {
    headers: { authorization: `Bearer ${token}`, origin: "http://tauri.localhost" } }), env)).json();
  assert.equal((await fromApp()).language, null);                                  // nothing picked yet
  const picked = await site(env, "/api/account/preferences", { session: SESSIONS.owner, method: "POST", body: { language: "de-DE" } });
  assert.equal(picked.status, 200);
  assert.equal((await fromApp()).language, "de-DE");                               // the app sees the site's choice
  assert.equal((await (await app(env, token, "/api/account/preferences", { language: "ja" })).json()).language, "ja");
  const onSite = await (await site(env, "/api/account/preferences", { session: SESSIONS.owner })).json();
  assert.equal(onSite.language, "ja");                                             // and the site the app's
  assert.equal(onSite.nameShown, "game");                                          // the language left the rest alone
  for (const language of ["de", "xx-XX", "", 3, null]) {
    assert.equal((await app(env, token, "/api/account/preferences", { language })).status, 400, String(language));
  }
  assert.equal((await fromApp()).language, "ja");
  const put = await worker.fetch(new Request("https://api.aniilogs.example/api/account/preferences", {
    method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "application/json", origin: "http://tauri.localhost" },
    body: JSON.stringify({ language: "ko" }) }), env);
  assert.equal((await put.json()).language, "ko");                                 // PUT does the same as POST
});

test("the Profiles page's directory: public profiles only by name, private players online only counted", async () => {
  const { env, sqlite } = await setup();
  const directory = async () => (await (await site(env, "/api/profiles/directory")).json());
  assert.deepEqual(await directory(), { recent: [], online: { players: [], others: 0 }, counts: { online: 0, joinedThisWeek: 2 } });
  const now = Math.floor(Date.now() / 1000);
  sqlite.prepare("UPDATE game_characters SET verified_at = 1, presence_state = 'online', presence_at = ?").run(now);
  sqlite.prepare("INSERT INTO game_characters (game_uid, discord_id, character_name, source, linked_at, last_seen_at, verified_at, presence_state, presence_at) VALUES (?, ?, ?, 'meter', ?, ?, 1, 'afk', ?)")
    .run("302000200001", IDS.other, "Hidden", now, now, now);
  assert.deepEqual((await directory()).online, { players: [], others: 2 });            // both private: a count, no names
  sqlite.prepare("UPDATE profiles SET is_public = 1, public_id = 'pub12345' WHERE discord_id = ?").run(IDS.owner);
  const open = await directory();
  assert.deepEqual(open.recent.map((row) => [row.publicId, row.name]), [["pub12345", "MinMax"]]);   // the character, not the display name
  assert.deepEqual(open.online, { players: [{ publicId: "pub12345", name: "MinMax", state: "online" }], others: 1 });
  sqlite.prepare("UPDATE profiles SET findable_by_name = 1 WHERE discord_id = ?").run(IDS.owner);
  assert.equal((await directory()).recent[0].name, "owner name");                     // opted in: the display name
  sqlite.prepare("UPDATE game_characters SET presence_at = presence_at - 301").run();
  assert.deepEqual((await directory()).online, { players: [], others: 0 });            // nothing heard for 5 minutes
  assert.equal(JSON.stringify(await directory()).includes(IDS.owner), false);
});

test("Recently joined leaves out a public profile with no name to show (no character read, no Discord name picked)", async () => {
  const { env, sqlite } = await setup();
  const directory = async () => (await (await site(env, "/api/profiles/directory")).json());
  sqlite.prepare("DELETE FROM game_characters WHERE discord_id = ?").run(IDS.other);
  sqlite.prepare("UPDATE profiles SET is_public = 1, public_id = 'pub12345' WHERE discord_id = ?").run(IDS.owner);
  sqlite.prepare("UPDATE profiles SET is_public = 1, public_id = 'pub67890' WHERE discord_id = ?").run(IDS.other);
  const open = await directory();
  assert.deepEqual(open.recent.map((row) => row.publicId), ["pub12345"]);            // never a "Pathfinder" row
  assert.equal(open.counts.joinedThisWeek, 2);                                         // still counted
  const now = Math.floor(Date.now() / 1000);
  sqlite.prepare("INSERT INTO game_characters (game_uid, discord_id, character_name, source, linked_at, last_seen_at) VALUES (?, ?, ?, 'meter', ?, ?)")
    .run("302000200001", IDS.other, "OtherChar", now, now);
  assert.deepEqual((await directory()).recent.map((row) => row.name).sort(), ["MinMax", "OtherChar"]);   // listed once named
});

test("the sidebar's counts: everyone online (listed or only counted) and accounts made in the last 7 days", async () => {
  const { env, sqlite } = await setup();
  const directory = async () => (await (await site(env, "/api/profiles/directory")).json());
  const now = Math.floor(Date.now() / 1000);
  sqlite.prepare("UPDATE profiles SET created_at = ? WHERE discord_id = ?").run(now - 8 * 86400, IDS.other);   // joined last week
  sqlite.prepare("UPDATE game_characters SET presence_state = 'online', presence_at = ?").run(now);
  sqlite.prepare("INSERT INTO game_characters (game_uid, discord_id, character_name, source, linked_at, last_seen_at, presence_state, presence_at) VALUES (?, ?, ?, 'meter', ?, ?, 'afk', ?)")
    .run("302000200001", IDS.other, "Hidden", now, now, now);
  assert.deepEqual((await directory()).counts, { online: 2, joinedThisWeek: 1 });     // both private: only counted
  sqlite.prepare("UPDATE profiles SET is_public = 1, public_id = 'pub12345' WHERE discord_id = ?").run(IDS.owner);
  const open = await directory();
  assert.deepEqual([open.counts, open.online.players.length, open.online.others], [{ online: 2, joinedThisWeek: 1 }, 1, 1]);
  sqlite.prepare("UPDATE game_characters SET presence_at = presence_at - 301").run();
  assert.equal((await directory()).counts.online, 0);
});

test("Show me by: the in-game name by default, the Discord name only for a player who picks it", async () => {
  const { env, sqlite } = await setup();
  const now = Math.floor(Date.now() / 1000);
  sqlite.prepare("UPDATE users SET discord_global_name = ?, discord_username = ? WHERE discord_id = ?").run("Owner On Discord", "owner_handle", IDS.owner);
  sqlite.prepare("UPDATE users SET discord_global_name = ?, discord_username = ? WHERE discord_id = ?").run("Other On Discord", "other_handle", IDS.other);
  sqlite.prepare("UPDATE profiles SET is_public = 1, public_id = 'pub12345' WHERE discord_id = ?").run(IDS.owner);
  sqlite.prepare("INSERT INTO game_characters (game_uid, discord_id, character_name, source, linked_at, last_seen_at) VALUES (?, ?, ?, 'meter', ?, ?)")
    .run("302000200001", IDS.other, "OtherChar", now, now);
  sqlite.prepare("UPDATE profiles SET is_public = 1, public_id = 'pub67890' WHERE discord_id = ?").run(IDS.other);
  const everywhere = async () => JSON.stringify([
    await (await site(env, "/api/profiles/directory")).json(),
    await (await site(env, "/api/profiles/pub12345")).json(),
    await (await site(env, "/api/profiles/pub67890")).json(),
    await (await site(env, "/api/profiles/search?q=minmax")).json(),
    await (await site(env, "/api/profiles/search?q=otherchar")).json(),
    await (await site(env, "/api/profiles/search?q=discord")).json(),
    await (await site(env, "/api/profiles/300000000042")).json(),
  ]);
  // the default: the in-game name, and no Discord name is ever sent
  assert.equal((await (await site(env, "/api/profile", { session: SESSIONS.owner })).json()).profile.nameShown, "game");
  let shown = await everywhere();
  for (const secret of ["On Discord", "_handle", '"nameSource"']) assert.equal(shown.includes(secret), false, secret);
  assert.equal((await (await site(env, "/api/profiles/pub12345")).json()).profile.displayName, "MinMax");
  assert.deepEqual((await (await site(env, "/api/profiles/search?q=discord")).json()).results, []);   // not searchable either
  // a bad choice is refused
  const save = (body) => site(env, "/api/profile", { session: SESSIONS.owner, method: "PATCH", body: { displayName: "owner name", ...body } });
  assert.equal((await save({ nameShown: "username" })).status, 400);
  assert.equal((await site(env, "/api/account/preferences", { session: SESSIONS.owner, method: "POST", body: { nameShown: true } })).status, 400);
  // picked in Edit profile: the Discord name with its mark, on the profile, the directory, the search and the owner's own page
  assert.equal((await (await save({ nameShown: "discord" })).json()).profile.nameShown, "discord");
  const profile = (await (await site(env, "/api/profiles/pub12345")).json()).profile;
  assert.deepEqual([profile.displayName, profile.nameSource], ["Owner On Discord", "discord"]);
  const directory = await (await site(env, "/api/profiles/directory")).json();
  assert.deepEqual(directory.recent.map((row) => [row.name, row.nameSource || null]).sort(), [["OtherChar", null], ["Owner On Discord", "discord"]]);
  const byCharacter = (await (await site(env, "/api/profiles/search?q=minmax")).json()).results[0];
  assert.deepEqual([byCharacter.displayName, byCharacter.nameSource, byCharacter.characters.map((c) => c.name)], ["Owner On Discord", "discord", ["MinMax"]]);
  assert.deepEqual((await (await site(env, "/api/profiles/search?q=discord")).json()).results.map((row) => row.publicId), ["pub12345"]);
  const own = (await (await site(env, "/api/profile/overview", { session: SESSIONS.owner })).json()).profile;
  assert.deepEqual([own.displayName, own.nameSource], ["Owner On Discord", "discord"]);
  // the other player never picked it: their Discord name never leaves the server
  shown = await everywhere();
  assert.equal(shown.includes("Other On Discord"), false);
  assert.equal(shown.includes("_handle"), false);
  // back to the in-game name (from the app's preferences this time): gone everywhere
  assert.equal((await (await site(env, "/api/account/preferences", { session: SESSIONS.owner, method: "POST", body: { nameShown: "game" } })).json()).nameShown, "game");
  assert.equal((await everywhere()).includes("On Discord"), false);
  assert.equal(JSON.parse(sqlite.prepare("SELECT preferences_json FROM profiles WHERE discord_id = ?").get(IDS.owner).preferences_json).nameShown, undefined);
});

test("the owner arranges the profile's cards; a card added later shows up without a server change", async () => {
  const { env, sqlite } = await setup();
  const layout = (body, session = SESSIONS.owner) => site(env, "/api/profile/layout", { session, method: "PUT", body });
  const overview = async () => (await (await site(env, "/api/profile/overview", { session: SESSIONS.owner })).json());
  assert.deepEqual((await overview()).layout, { order: [], hidden: [] });                // the site's default
  assert.equal((await layout({ order: ["sim", "interlink"], hidden: ["photos"] }, "")).status, 401);
  const saved = await layout({ order: ["sim", "interlink", "fake-new-card", "sim"], hidden: ["photos"] });
  assert.deepEqual((await saved.json()).layout, { order: ["sim", "interlink", "fake-new-card"], hidden: ["photos"] });
  assert.deepEqual((await overview()).layout, { order: ["sim", "interlink", "fake-new-card"], hidden: ["photos"] });
  // a card's width and max height ride along; bad sizes are refused
  const sized = await layout({ order: ["sim"], hidden: [], widths: { sim: 3 }, heights: { interlink: "tall" } });
  assert.deepEqual((await sized.json()).layout, { order: ["sim"], hidden: [], widths: { sim: 3 }, heights: { interlink: "tall" } });
  assert.equal((await layout({ order: [], hidden: [], widths: { sim: 4 } })).status, 400);
  assert.equal((await layout({ order: [], hidden: [], heights: { sim: "huge" } })).status, 400);
  await layout({ order: ["sim", "interlink", "fake-new-card"], hidden: ["photos"] });
  assert.equal((await layout({ order: ["Bad Id"] })).status, 400);
  assert.equal((await layout({ order: "sim" })).status, 400);
  // the public view shows the owner's arrangement; "own" only for the owner
  sqlite.prepare("UPDATE profiles SET is_public = 1, public_id = 'pub12345' WHERE discord_id = ?").run(IDS.owner);
  const asOwner = await (await site(env, "/api/profiles/pub12345", { session: SESSIONS.owner })).json();
  const asOther = await (await site(env, "/api/profiles/pub12345", { session: SESSIONS.other })).json();
  assert.equal(asOwner.own, true);
  assert.equal(asOther.own, undefined);
  assert.deepEqual(asOther.layout.hidden, ["photos"]);
  assert.equal((await overview()).profile.publicId, "pub12345");
  // the theme kept beside it; Reset puts the default back
  await site(env, "/api/account/preferences", { session: SESSIONS.owner, method: "POST", body: { theme: { id: "pawney" } } });
  assert.deepEqual((await (await layout({ order: [], hidden: [] })).json()).layout, { order: [], hidden: [] });
  assert.deepEqual((await overview()).layout, { order: [], hidden: [] });
  assert.equal(JSON.parse(sqlite.prepare("SELECT preferences_json FROM profiles WHERE discord_id = ?").get(IDS.owner).preferences_json).theme.id, "pawney");
});

test("the title, avatar frame and badges the character wears: kept beside the numbers, a bad one left out", async () => {
  const { env, sqlite } = await setup();
  const token = await appToken(env, SESSIONS.owner);
  sqlite.prepare("UPDATE game_characters SET verified_at = 1 WHERE game_uid = ?").run("300000000042");
  const send = async (stats) => (await app(env, token, "/api/leaderboard/characters/stats", { gameUid: "300000000042", stats })).status;
  const own = async () => (await site(env, "/api/profile/overview", { session: SESSIONS.owner })).json();
  assert.equal(await send({ ...STATS, level: 64, gender: "female" }), 200);
  assert.equal((await own()).worn, null);
  assert.equal(await send({ titles: [1001, 1002], headFrame: 38, shownBadges: [101004, 0, 0, 101021] }), 200);
  const worn = { titles: [1001, 1002], gender: "female", headFrame: 38, shownBadges: [101004, 101021] };
  let page = await own();
  assert.deepEqual(page.worn, worn);
  assert.equal(page.gameStats.stylePoints, 6115);                                      // the numbers stayed
  assert.equal(page.gameStats.titles, undefined);
  // a bad title: the frame beside it still counts, and the title from before stays
  assert.equal(await send({ titles: ["x"], headFrame: 5 }), 200);
  assert.deepEqual((await own()).worn, { ...worn, headFrame: 5 });
  assert.equal(await send({ titles: ["x"] }), 400);                                    // nothing left to keep
  // taken off again
  assert.equal(await send({ titles: [], headFrame: 1, shownBadges: [0, 0, 0, 0] }), 200);
  assert.equal((await own()).worn, null);

  // visitors: with "About me, characters and badges"
  assert.equal(await send({ titles: [1001, 1002], headFrame: 38, shownBadges: [101004, 0, 0, 101021] }), 200);
  const visitor = async (parts) => {
    sqlite.prepare("UPDATE profiles SET is_public = 1, public_id = 'pub12345', preferences_json = ? WHERE discord_id = ?")
      .run(parts ? JSON.stringify({ visibility: { mode: "custom", parts } }) : null, IDS.owner);
    return (await site(env, "/api/profiles/pub12345")).json();
  };
  assert.deepEqual((await visitor()).worn, worn);
  page = await visitor(["collection"]);
  assert.equal(page.worn, null);
  // and the numbers come without what belongs to the characters
  assert.deepEqual({ ...page.gameStats, seenAt: undefined }, { ...STATS, seenAt: undefined });
  page = await visitor(["about"]);
  assert.deepEqual([page.worn, page.gameStats], [worn, null]);
});

test("how much the Profile numbers grew goes wherever the numbers go", async () => {
  const { env, sqlite } = await setup();
  const token = await appToken(env, SESSIONS.owner);
  sqlite.prepare("UPDATE game_characters SET verified_at = 1 WHERE game_uid = ?").run("300000000042");
  const send = async (stats) => (await app(env, token, "/api/leaderboard/characters/stats", { gameUid: "300000000042", stats })).status;
  const own = async () => (await (await site(env, "/api/profile/overview", { session: SESSIONS.owner })).json()).gameStats;
  assert.equal(await send(STATS), 200);
  assert.equal((await own()).growth, undefined);
  sqlite.prepare("UPDATE character_numbers SET day = day - 3").run();
  assert.equal(await send({ ...STATS, sparklingAniimo: 80, level: 64 }), 200);
  const { growth } = await own();
  assert.equal(growth.sparklingAniimo, 3);
  assert.deepEqual(Object.keys(growth).sort(), ["since", "sparklingAniimo"]);
  const visitor = async (parts) => {
    sqlite.prepare("UPDATE profiles SET is_public = 1, public_id = 'pub12345', preferences_json = ? WHERE discord_id = ?")
      .run(JSON.stringify({ visibility: { mode: "custom", parts } }), IDS.owner);
    return (await (await site(env, "/api/profiles/pub12345")).json()).gameStats;
  };
  assert.deepEqual((await visitor(["collection"])).growth, growth);
  assert.equal(await visitor(["about"]), null);
  // without the day's rows the numbers are still saved and shown
  sqlite.exec("DROP TABLE character_numbers");
  assert.equal(await send({ ...STATS, sparklingAniimo: 81 }), 200);
  assert.equal((await own()).sparklingAniimo, 81);
});
